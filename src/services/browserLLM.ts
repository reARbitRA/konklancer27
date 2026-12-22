import { Capacitor } from '@capacitor/core';
import { AIAnalysis, FreelanceJob } from '../types';
import {
  ActiveCustomLLM,
  getOrderedVaultCandidates,
  readStoredCustomLLM,
  switchActiveKeyOrModel,
} from '../utils/customLLMClient';
import { categoryPromptList } from '../../shared/taxonomy';
import { parseJsonLooseShared, stripReasoningBlocks } from '../../shared/artifactExtractor';
import { apiFetch } from '../utils/apiFetch';

export interface DiscoveredClientModel {
  id: string;
  name: string;
  isFree: boolean;
  contextLength?: number;
  description?: string;
}

export interface ClientDiagnosticStep {
  id: 'url' | 'models' | 'chat' | 'json';
  title: string;
  status: 'pass' | 'warn' | 'fail' | 'skipped';
  latencyMs: number;
  httpStatus?: number;
  summary: string;
  detail?: string;
}

export interface ClientDiagnosticReport {
  ok: boolean;
  transport: 'browser_direct' | 'server_relay';
  detectedProvider: string;
  resolvedEndpoint: string;
  resolvedModel: string;
  totalLatencyMs: number;
  discoveredModelsCount: number;
  freeModelsCount: number;
  sampleModels: DiscoveredClientModel[];
  replyPreview?: string;
  resolvedIps?: string[];
  ssrfBlocked?: boolean;
  corsSuspected?: boolean;
  diagnosisCode:
    | 'HEALTHY'
    | 'PARTIAL_NO_JSON_MODE'
    | 'AUTH_ERROR'
    | 'MODEL_NOT_FOUND'
    | 'RATE_LIMITED'
    | 'TIMEOUT'
    | 'CORS_OR_NETWORK'
    | 'NETWORK_ERROR'
    | 'BAD_ENDPOINT';
  diagnosisSummary: string;
  remediation: string[];
  steps: ClientDiagnosticStep[];
}

const PROVIDER_DEFAULTS: Record<string, { endpoint: string; defaultModel: string }> = {
  arena: {
    endpoint: 'https://api.arena.ai/v1',
    defaultModel: 'arena-auto',
  },
  openrouter: {
    endpoint: 'https://openrouter.ai/api/v1',
    defaultModel: 'openrouter/free',
  },
  groq: {
    endpoint: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
  },
  gemini: {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-4-hydrogen',
  },
  openai: {
    endpoint: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
  },
  ollama: {
    endpoint: 'http://localhost:11434/v1',
    defaultModel: 'llama3.2',
  },
  custom: {
    endpoint: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
  },
};

export function hasConfiguredBrowserKey(): boolean {
  return Boolean(readStoredCustomLLM()?.apiKey?.trim());
}

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isStandaloneClientMode(): boolean {
  if (isNativeAndroidApp()) return true;
  if (typeof window === 'undefined') return false;
  const proto = window.location.protocol;
  if (proto === 'file:' || proto === 'content:' || !window.location.host) return true;
  const host = window.location.hostname || '';
  if (host.endsWith('.github.io') || host.endsWith('.pages.dev') || host.endsWith('.netlify.app')) {
    return true;
  }
  return Boolean((window as any).__KONKLANCER_STANDALONE__);
}

/** Direct browser-to-provider request with timeout, cancellation, and automatic /api/llm/relay fallback on browser CORS/network errors. */
async function smartFetchLLM(
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string },
  timeoutMs = 120_000,
  callerSignal?: AbortSignal,
  allowRelayFallback = true,
): Promise<Response> {
  if (callerSignal?.aborted) {
    throw callerSignal.reason instanceof Error
      ? callerSignal.reason
      : new DOMException('درخواست لغو شد.', 'AbortError');
  }

  const timeoutSignal =
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(timeoutMs)
      : undefined;

  let signal: AbortSignal | undefined = timeoutSignal || callerSignal;
  if (timeoutSignal && callerSignal) {
    if (typeof (AbortSignal as any).any === 'function') {
      signal = (AbortSignal as any).any([timeoutSignal, callerSignal]);
    } else {
      const controller = new AbortController();
      const abortFrom = (src: AbortSignal) => controller.abort(src.reason);
      timeoutSignal.addEventListener('abort', () => abortFrom(timeoutSignal), { once: true });
      callerSignal.addEventListener('abort', () => abortFrom(callerSignal), { once: true });
      signal = controller.signal;
    }
  }

  try {
    return await fetch(url, {
      method: init.method || 'GET',
      headers: init.headers || {},
      ...(init.body !== undefined ? { body: init.body } : {}),
      ...(signal ? { signal } : {}),
    });
  } catch (err) {
    const isAbortOrTimeout =
      err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
    const canUseRelay =
      allowRelayFallback &&
      !isAbortOrTimeout &&
      isNetworkFailure(err) &&
      typeof window !== 'undefined' &&
      !isStandaloneClientMode() &&
      /^https:\/\//i.test(url);

    if (!canUseRelay) throw err;

    const relayRes = await apiFetch('/api/llm/relay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      ...(signal ? { signal } : {}),
      body: JSON.stringify({
        target_url: url,
        req_method: init.method || 'GET',
        req_headers: init.headers || {},
        ...(init.body !== undefined ? { req_body: init.body } : {}),
      }),
    });

    const relayData: any = await relayRes.json().catch(() => ({}));
    if (typeof relayData?.status === 'number' && relayData.status > 0) {
      const responseHeaders = new Headers();
      if (relayData.headers && typeof relayData.headers === 'object') {
        for (const [k, v] of Object.entries(relayData.headers)) {
          const lk = k.toLowerCase();
          if (lk === 'content-encoding' || lk === 'content-length' || lk === 'transfer-encoding') continue;
          if (v !== undefined && v !== null) responseHeaders.set(k, String(v));
        }
      }
      const noBody = relayData.status === 204 || relayData.status === 304;
      return new Response(noBody ? null : String(relayData.bodyText ?? ''), {
        status: relayData.status,
        headers: responseHeaders,
      });
    }

    throw new Error(
      relayData?.error ||
        `اتصال مستقیم مرورگر مسدود شد و رله سرور نیز در دسترس نبود (HTTP ${relayRes.status}).`,
    );
  }
}

export function detectProviderClient(endpoint?: string, explicitProvider?: string, apiKey?: string): string {
  const ep = (endpoint || '').trim().toLowerCase();
  const key = (apiKey || '').trim();
  const prov = (explicitProvider || '').trim().toLowerCase();
  if (key.startsWith('AIza')) return 'gemini';
  if (key.startsWith('gsk_')) return 'groq';
  if (key.startsWith('sk-or-')) return 'openrouter';
  if (prov && prov !== 'custom' && prov !== 'auto') return prov;
  if (ep.includes('generativelanguage.googleapis.com')) return 'gemini';
  if (ep.includes('api.arena.ai')) return 'arena';
  if (ep.includes('openrouter.ai')) return 'openrouter';
  if (ep.includes('api.groq.com')) return 'groq';
  if (ep.includes('api.openai.com')) return 'openai';
  if (ep.includes(':11434') || ep.includes('ollama')) return 'ollama';
  if (ep) return prov && prov !== 'auto' ? prov : 'custom';
  return prov && prov !== 'auto' ? prov : 'openrouter';
}

export function normalizeEndpointBaseClient(endpoint: string): string {
  let clean = (endpoint || '').trim().replace(/\/+$/, '');
  if (clean.endsWith('/chat/completions')) clean = clean.slice(0, -'/chat/completions'.length);
  if (clean.endsWith('/models')) clean = clean.slice(0, -'/models'.length);
  return clean;
}

const RETIRED_GEMINI_CLIENT_MODELS = new Set([
  'gemini-pro',
  'gemini-flash',
  'gemini-1.0-pro',
  'gemini-1.5-flash',
  'gemini-1.5-flash-8b',
  'gemini-1.5-pro',
  'gemini-2.0-flash',
  'gemini-2.0-flash-exp',
  'gemini-2.0-flash-lite',
  'gemini-2.0-flash-thinking',
  'gemini-2.0-pro',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro',
]);

function isRetiredGeminiClientModel(modelId: string): boolean {
  const lower = modelId.trim().replace(/^models\//, '').toLowerCase();
  return (
    RETIRED_GEMINI_CLIENT_MODELS.has(lower) ||
    lower.startsWith('gemini-1.') ||
    lower.startsWith('gemini-2.0-') ||
    lower.startsWith('gemini-2.5-flash-lite')
  );
}

function normalizeGeminiClientModel(rawModel: string): string {
  const clean = rawModel.trim().replace(/^models\//, '');
  if (!clean || clean.includes('/') || clean.includes(':free') || !clean.startsWith('gemini')) {
    return PROVIDER_DEFAULTS.gemini.defaultModel;
  }
  if (isRetiredGeminiClientModel(clean)) {
    return clean.toLowerCase().includes('lite') ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen';
  }
  return clean;
}

function isKeylessClientEndpoint(endpoint?: string, provider?: string): boolean {
  const ep = (endpoint || '').toLowerCase();
  const prov = (provider || '').toLowerCase();
  return prov === 'ollama' || ep.includes(':11434') || ep.includes('oai.endpoints.kepler.ai.cloud.ovh.net');
}

export function resolveClientLLMConfig(raw?: Partial<ActiveCustomLLM> | null): ActiveCustomLLM | null {
  const hasRawSource = Boolean(raw && (raw.apiKey?.trim() || isKeylessClientEndpoint(raw.endpoint, raw.provider)));
  const source = hasRawSource ? raw : readStoredCustomLLM();
  const rawKey = (source?.apiKey || '').trim();
  const isOllama = source?.provider === 'ollama' || (source?.endpoint || '').includes(':11434');
  const isKeyless = isKeylessClientEndpoint(source?.endpoint, source?.provider);
  if (!source || (!rawKey && !isKeyless)) return null;

  const provider = detectProviderClient(source.endpoint, source.provider, rawKey);
  const defaults = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS.custom;
  let endpoint = normalizeEndpointBaseClient(source.endpoint || '') || defaults.endpoint;
  const epLower = endpoint.toLowerCase();

  if (
    provider === 'gemini' &&
    (epLower.includes('openrouter.ai') ||
      epLower.includes('api.groq.com') ||
      epLower.includes('api.openai.com') ||
      epLower.includes('api.arena.ai'))
  ) {
    endpoint = defaults.endpoint;
  } else if (
    provider === 'arena' &&
    (epLower.includes('openrouter.ai') ||
      epLower.includes('api.groq.com') ||
      epLower.includes('googleapis.com') ||
      epLower.includes('api.openai.com'))
  ) {
    endpoint = defaults.endpoint;
  } else if (
    provider === 'groq' &&
    (epLower.includes('openrouter.ai') || epLower.includes('googleapis.com') || epLower.includes('api.arena.ai'))
  ) {
    endpoint = defaults.endpoint;
  } else if (
    provider === 'openrouter' &&
    (epLower.includes('api.groq.com') || epLower.includes('googleapis.com') || epLower.includes('api.arena.ai'))
  ) {
    endpoint = defaults.endpoint;
  }

  let model = (source.model || defaults.defaultModel).trim();
  if (provider === 'openrouter' && model.includes('gemini-2.0-')) {
    model = defaults.defaultModel;
  }
  if (provider === 'gemini') {
    model = normalizeGeminiClientModel(model);
  } else if (provider === 'arena') {
    if (!model || model.includes(':free') || model.startsWith('openrouter/') || model.startsWith('gemini-')) {
      model = defaults.defaultModel;
    }
  } else if (provider === 'groq') {
    if (!model || model.includes(':free') || model.startsWith('openrouter/') || model.startsWith('meta-llama/') || model.startsWith('gemini-')) {
      model = defaults.defaultModel;
    }
  }

  return {
    id: source.id,
    label: source.label,
    provider,
    endpoint,
    apiKey: rawKey || (isOllama ? 'ollama' : 'no-key'),
    model: model || defaults.defaultModel,
  };
}

export function parseJsonLooseClient<T = unknown>(raw: string): T | null {
  return parseJsonLooseShared<T>(raw);
}

async function safeReadError(res: Response): Promise<string> {
  try {
    const data: any = await res.json();
    return data?.error?.message || data?.message || JSON.stringify(data).slice(0, 220);
  } catch {
    try {
      return (await res.text()).slice(0, 220);
    } catch {
      return `HTTP ${res.status}`;
    }
  }
}

function shouldSkipResponseFormatClient(modelId: string, provider?: string): boolean {
  const lower = (modelId || '').toLowerCase();
  if (lower.endsWith(':free') || lower === 'openrouter/free') return true;
  if (lower.includes('claude') || lower.includes('anthropic')) return true;
  if (provider === 'arena' && lower === 'arena-auto') return true;
  return false;
}

function isJsonFormatErrorClient(detail: string): boolean {
  if (!detail) return false;
  return /response_format|output_config|additionalproperties|json_object|json_schema|structured|schema|format|json|support/i.test(
    detail,
  );
}

function isModelAccessDeniedClient(detail: string): boolean {
  if (!detail) return false;
  return /model\s+(not\s+allowed|not\s+found|is\s+not\s+available|does\s+not\s+exist|access|disabled|restricted|forbidden)|not\s+allowed\s+for\s+this\s+workspace|does\s+not\s+have\s+access\s+to\s+model|model_not_found|permission.*model/i.test(
    detail,
  );
}

function isLikelyChatModelClient(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  return !/(^|[-_/])(whisper|embed|embedding|embeddings|tts|speech|audio|realtime|transcribe|image|imagen|dall-e|moderation|rerank|guard|vision-only|flux|sdxl|veo|sora)([-_/]|$)/i.test(
    lower,
  );
}

function isNetworkFailure(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /failed to fetch|networkerror|load failed|fetch failed|econnrefused|enotfound/i.test(msg);
}

async function executeSingleKeyCall(
  cfg: ActiveCustomLLM,
  opts: {
    prompt: string;
    systemPrompt?: string;
    json?: boolean;
    maxTokens?: number;
    temperature?: number;
    signal?: AbortSignal;
    disableFallback?: boolean;
    allowRelayFallback?: boolean;
  },
): Promise<{ text: string; model: string; provider: string; keyLabel?: string }> {
  const maxTokens = opts.maxTokens ?? 4096;
  const temperature = opts.temperature ?? 0.35;

  if (cfg.provider === 'gemini') {
    const geminiBase = normalizeEndpointBaseClient(cfg.endpoint) || PROVIDER_DEFAULTS.gemini.endpoint;
    const primaryModel = normalizeGeminiClientModel(cfg.model);
    const geminiCandidates = opts.disableFallback
      ? [primaryModel]
      : Array.from(new Set([primaryModel, 'gemini-4-hydrogen', 'gemini-3.5-flash-lite']));

    let lastGeminiErr: Error | null = null;
    for (let i = 0; i < geminiCandidates.length; i++) {
      const cleanModel = geminiCandidates[i];
      const isLast = i === geminiCandidates.length - 1;
      const url = `${geminiBase}/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
      let useJsonMime = Boolean(opts.json);

      for (let attempt = 0; attempt < 2; attempt++) {
        const body: Record<string, unknown> = {
          contents: [{ role: 'user', parts: [{ text: opts.prompt }] }],
          generationConfig: {
            maxOutputTokens: Math.max(maxTokens, 512),
            ...(opts.temperature !== undefined ? { temperature } : {}),
            ...(useJsonMime ? { responseMimeType: 'application/json' } : {}),
          },
        };
        if (opts.systemPrompt) {
          body.systemInstruction = { parts: [{ text: opts.systemPrompt }] };
        }

        let res: Response;
        try {
          res = await smartFetchLLM(
            url,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            },
            120_000,
            opts.signal,
            opts.allowRelayFallback !== false,
          );
        } catch (err) {
          throw err instanceof Error ? err : new Error(String(err));
        }

        if (!res.ok) {
          const detail = await safeReadError(res);
          if (
            res.status === 400 &&
            useJsonMime &&
            (detail.toLowerCase().includes('responsemimetype') || detail.toLowerCase().includes('json'))
          ) {
            useJsonMime = false;
            continue;
          }
          const err: any = new Error(`خطای Gemini (${res.status}): ${detail}`);
          err.status = res.status;
          if (res.status === 401 || res.status === 403) throw err;
          lastGeminiErr = err;
          if ((res.status === 429 || res.status === 404 || res.status >= 500) && !isLast) {
            break; // try next Gemini fallback model
          }
          throw err;
        }

        let data: any;
        try {
          data = await res.json();
        } catch {
          throw new Error('پاسخ Gemini در قالب JSON معتبر نبود (احتمالاً آدرس Endpoint نادرست است).');
        }
        const candidate = data?.candidates?.[0];
        const blockReason = data?.promptFeedback?.blockReason;
        const finishReason = candidate?.finishReason;
        const parts: any[] = candidate?.content?.parts || [];
        const text = parts
          .filter((p) => typeof p?.text === 'string' && !p?.thought)
          .map((p) => p.text)
          .join('')
          .trim();

        if (!text) {
          const reasonMsg = blockReason
            ? `پاسخ توسط فیلتر ایمنی Gemini مسدود شد (${blockReason}).`
            : finishReason === 'SAFETY' || finishReason === 'RECITATION'
              ? `پاسخ متنی توسط مدل Gemini متوقف شد (${finishReason}).`
              : 'پاسخ متنی از مدل Gemini دریافت نشد.';
          const err = new Error(reasonMsg);
          lastGeminiErr = err;
          if (!isLast && !blockReason) break;
          throw err;
        }
        return { text, model: cleanModel, provider: 'gemini', keyLabel: cfg.label };
      }
    }
    throw lastGeminiErr || new Error('خطا در فراخوانی Gemini');
  }

  const base = normalizeEndpointBaseClient(cfg.endpoint);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (cfg.apiKey && cfg.apiKey !== 'no-key' && cfg.apiKey !== 'ollama') {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  }
  if (cfg.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://konklancer.app';
    headers['X-Title'] = 'KonkLancer Studio';
  }

  const messages: Array<{ role: string; content: string }> = [];
  if (opts.systemPrompt) {
    messages.push({ role: 'system', content: opts.systemPrompt });
  }
  messages.push({
    role: 'user',
    content: opts.json
      ? `${opts.prompt}\n\n[خروجی را حتماً و فقط به شکل یک شیء JSON معتبر بدون توضیحات اضافی بنویسید]`
      : opts.prompt,
  });

  const modelCandidates =
    opts.disableFallback
      ? [cfg.model]
      : cfg.provider === 'openrouter' && (cfg.model.endsWith(':free') || cfg.model === 'openrouter/free')
        ? Array.from(
            new Set([
              cfg.model,
              'openrouter/free',
              'meta-llama/llama-3.3-70b-instruct:free',
              'deepseek/deepseek-r1:free',
              'deepseek/deepseek-chat:free',
              'qwen/qwen3-coder:free',
            ]),
          )
        : [cfg.model];

  let lastErr: Error | null = null;
  let didDiscoverModels = false;
  const triedModels = new Set<string>();
  const discoveredHint: string[] = [];

  for (let mIdx = 0; mIdx < modelCandidates.length; mIdx++) {
    const candidateModel = modelCandidates[mIdx];
    triedModels.add(candidateModel);
    const isLastCandidate = mIdx === modelCandidates.length - 1;
    const isReasoning = /r1|reason|qwq|o1|o3|thinking/i.test(candidateModel);
    const effectiveMaxTokens = Math.max(maxTokens, isReasoning ? 4096 : 1024);

    let sendResponseFormat =
      Boolean(opts.json) && !shouldSkipResponseFormatClient(candidateModel, cfg.provider);

    for (let attempt = 0; attempt < 2; attempt++) {
      let res: Response;
      try {
        res = await smartFetchLLM(
          `${base}/chat/completions`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              model: candidateModel,
              messages,
              max_tokens: effectiveMaxTokens,
              temperature,
              ...(sendResponseFormat ? { response_format: { type: 'json_object' } } : {}),
            }),
          },
          120_000,
          opts.signal,
          opts.allowRelayFallback !== false,
        );
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          throw err;
        }
        if (isNetworkFailure(err)) {
          throw err instanceof Error ? err : new Error(String(err));
        }
        lastErr = err instanceof Error ? err : new Error(String(err));
        if (!isLastCandidate) break;
        throw lastErr;
      }

      if (!res.ok) {
        const detail = await safeReadError(res);
        // Automatic 400 response_format recovery (incl. Anthropic output_config.format.schema)
        if (res.status === 400 && sendResponseFormat && isJsonFormatErrorClient(detail)) {
          sendResponseFormat = false;
          continue;
        }
        const modelDenied =
          res.status === 403 && !opts.disableFallback && isModelAccessDeniedClient(detail);
        if (modelDenied) {
          if (!didDiscoverModels) {
            didDiscoverModels = true;
            try {
              const mRes = await smartFetchLLM(
                `${base}/models`,
                { method: 'GET', headers: cfg.apiKey && cfg.apiKey !== 'no-key' && cfg.apiKey !== 'ollama' ? { Authorization: `Bearer ${cfg.apiKey}` } : {} },
                15_000,
                opts.signal,
                opts.allowRelayFallback !== false,
              );
              if (mRes.ok) {
                const mData: any = await mRes.json().catch(() => null);
                const rawList: any[] = mData?.data || (Array.isArray(mData) ? mData : []);
                const extras = rawList
                  .map((m: any) => (typeof m === 'string' ? m : m?.id || m?.name || ''))
                  .filter((id: string) => id && !triedModels.has(id) && !modelCandidates.includes(id) && isLikelyChatModelClient(id))
                  .slice(0, 5);
                discoveredHint.push(...extras);
                modelCandidates.push(...extras);
              }
            } catch {
              // surface clear message below
            }
          }
          const hint = discoveredHint.length
            ? ` مدل‌های مجاز کشف‌شده: ${discoveredHint.slice(0, 4).join(', ')}.`
            : '';
          const err: any = new Error(
            `مدل «${candidateModel}» برای این Workspace مجاز نیست (403): ${detail}.${hint}`,
          );
          err.status = res.status;
          lastErr = err;
          if (mIdx < modelCandidates.length - 1) {
            break;
          }
          throw err;
        }
        const err: any = new Error(`خطای سرویس هوش مصنوعی (${res.status}): ${detail}`);
        err.status = res.status;
        if (res.status === 401 || res.status === 403) {
          throw err;
        }
        lastErr = err;
        if ((res.status === 429 || res.status === 404 || res.status >= 500) && !isLastCandidate) {
          break;
        }
        throw err;
      }

      let data: any;
      try {
        data = await res.json();
      } catch {
        throw new Error('پاسخ سرویس هوش مصنوعی در قالب JSON معتبر نبود (بررسی کنید Base URL به API ختم شود).');
      }
      const rawMsg = data?.choices?.[0]?.message;
      let text =
        typeof rawMsg?.content === 'string'
          ? rawMsg.content.trim()
          : Array.isArray(rawMsg?.content)
            ? rawMsg.content
                .map((p: any) => (typeof p === 'string' ? p : p?.text || ''))
                .join('')
                .trim()
            : '';

      if (!text && typeof rawMsg?.reasoning === 'string' && rawMsg.reasoning.trim() && !opts.json) {
        text = rawMsg.reasoning.trim();
      }

      if (text) {
        text = stripReasoningBlocks(text);
      }

      if (!text) {
        const err = new Error('پاسخ خالی از مدل هوش مصنوعی دریافت شد.');
        lastErr = err;
        if (!isLastCandidate) break;
        throw err;
      }

      return { text, model: data?.model || candidateModel, provider: cfg.provider, keyLabel: cfg.label };
    }
  }

  throw lastErr || new Error('درخواست مستقیم به provider ناموفق بود.');
}

async function callServerAIFallback(opts: {
  prompt: string;
  systemPrompt?: string;
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}): Promise<{ text: string; model: string; provider: string; keyLabel?: string }> {
  let res: Response;
  try {
    res = await apiFetch('/api/ai/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: opts.signal,
      body: JSON.stringify({
        prompt: opts.prompt,
        systemPrompt: opts.systemPrompt,
        json: Boolean(opts.json),
        maxTokens: opts.maxTokens,
        temperature: opts.temperature,
      }),
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    throw new Error('ارتباط با سرور هوش مصنوعی برقرار نشد. لطفاً وضعیت شبکه یا کلید شخصی خود را بررسی کنید.');
  }
  const data: any = await res.json().catch(() => ({}));
  if (res.status === 401) {
    throw new Error(
      data?.error ||
        'سرور نیازمند توکن API است (KONKLANCER_API_TOKEN). توکن را در بخش تنظیمات وارد کنید.',
    );
  }
  if (!res.ok || !data?.success || !data?.text) {
    throw new Error(
      data?.error ||
        'کلید هوش مصنوعی تنظیم نشده است. از سوییچر مدل یا تنظیمات، کلید شخصی خود را روی همین دستگاه وارد کنید.',
    );
  }
  return {
    text: String(data.text),
    model: String(data.model || 'server-ai'),
    provider: String(data.provider || 'server'),
  };
}

/** Direct provider calls using the selected device profile, with seamless server AI fallback when no browser key is stored. */
export async function callBrowserLLM(opts: {
  prompt: string;
  systemPrompt?: string;
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
  overrideConfig?: Partial<ActiveCustomLLM>;
  signal?: AbortSignal;
  disableFallback?: boolean;
}): Promise<{ text: string; model: string; provider: string; keyLabel?: string }> {
  if (opts.signal?.aborted) {
    throw opts.signal.reason instanceof Error
      ? opts.signal.reason
      : new DOMException('درخواست لغو شد.', 'AbortError');
  }

  const candidates = opts.disableFallback && opts.overrideConfig
    ? [resolveClientLLMConfig(opts.overrideConfig)].filter((candidate): candidate is ActiveCustomLLM => Boolean(candidate))
    : getOrderedVaultCandidates(opts.overrideConfig)
        .map((candidate) => resolveClientLLMConfig(candidate))
        .filter((candidate): candidate is ActiveCustomLLM => Boolean(candidate));

  if (candidates.length === 0) {
    if (!opts.overrideConfig && !isStandaloneClientMode() && typeof window !== 'undefined') {
      return callServerAIFallback(opts);
    }
    throw new Error('کلید هوش مصنوعی تنظیم نشده است. از سوییچر مدل یا تنظیمات، کلید شخصی خود را روی همین دستگاه وارد کنید.');
  }

  let lastError: Error | null = null;
  for (let index = 0; index < candidates.length; index += 1) {
    if (opts.signal?.aborted) {
      throw opts.signal.reason instanceof Error
        ? opts.signal.reason
        : new DOMException('درخواست لغو شد.', 'AbortError');
    }
    const config = candidates[index];
    try {
      const result = await executeSingleKeyCall(config, opts);
      if (index > 0 && config.id && !opts.overrideConfig) switchActiveKeyOrModel(config.id);
      return result;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error;
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw lastError || new Error('درخواست مستقیم به provider ناموفق بود.');
}

export async function scanModelsDirect(raw: Partial<ActiveCustomLLM>): Promise<{
  success: boolean;
  models: DiscoveredClientModel[];
  defaultModel?: string;
  detectedProvider?: string;
  endpoint?: string;
  latencyMs?: number;
  error?: string;
}> {
  const cfg = resolveClientLLMConfig(raw);
  if (!cfg) {
    return { success: false, models: [], error: 'لطفاً ابتدا کلید API معتبر وارد کنید.' };
  }

  const start = Date.now();
  try {
    if (cfg.provider === 'gemini') {
      const geminiBase = normalizeEndpointBaseClient(cfg.endpoint) || PROVIDER_DEFAULTS.gemini.endpoint;
      const res = await smartFetchLLM(
        `${geminiBase}/models?key=${encodeURIComponent(cfg.apiKey)}`,
        { method: 'GET' },
        15_000,
      );
      if (!res.ok) {
        const detail = await safeReadError(res);
        return { success: false, models: [], error: `خطای کلید Gemini (${res.status}): ${detail}` };
      }
      const data: any = await res.json();
      const models: DiscoveredClientModel[] = (data.models || [])
        .filter(
          (m: any) =>
            (m.supportedGenerationMethods || []).includes('generateContent') &&
            !isRetiredGeminiClientModel(String(m.name || '')),
        )
        .map((m: any) => {
          const id = String(m.name || '').replace(/^models\//, '');
          const isFree =
            id.includes('flash') ||
            id.includes('lite') ||
            id.includes('hydrogen') ||
            id.includes('gemma');
          return {
            id,
            name: `${m.displayName || id}${isFree ? ' [رایگان / Free]' : ''}`,
            isFree,
            contextLength: m.inputTokenLimit,
            description: m.description,
          };
        })
        .sort((a: DiscoveredClientModel, b: DiscoveredClientModel) => Number(b.isFree) - Number(a.isFree));

      const preferred =
        models.find((m) => m.id === 'gemini-4-hydrogen') ||
        models.find((m) => m.id === 'gemini-3.5-flash-lite') ||
        models.find((m) => m.isFree) ||
        models[0];

      return {
        success: true,
        models,
        defaultModel: preferred?.id || PROVIDER_DEFAULTS.gemini.defaultModel,
        detectedProvider: 'gemini',
        endpoint: geminiBase,
        latencyMs: Date.now() - start,
      };
    }

    const headers: Record<string, string> = {};
    if (cfg.apiKey && cfg.apiKey !== 'no-key' && cfg.apiKey !== 'ollama') {
      headers.Authorization = `Bearer ${cfg.apiKey}`;
    }

    const res = await smartFetchLLM(
      `${normalizeEndpointBaseClient(cfg.endpoint)}/models`,
      { method: 'GET', headers },
      15_000,
    );
    if (!res.ok) {
      const detail = await safeReadError(res);
      return { success: false, models: [], error: `خطا در دریافت لیست مدل‌ها (${res.status}): ${detail}` };
    }

    let data: any;
    try {
      data = await res.json();
    } catch {
      return { success: false, models: [], error: 'پاسخ /models در قالب JSON معتبر نبود؛ نشانی Base URL را بررسی کنید.' };
    }
    const rawList: any[] = data?.data || (Array.isArray(data) ? data : []);
    const isOpenRouter = cfg.provider === 'openrouter';
    const isGroq = cfg.provider === 'groq';
    const isArena = cfg.provider === 'arena';

    const models: DiscoveredClientModel[] = rawList
      .map((m: any) => {
        const id = typeof m === 'string' ? m : m?.id || m?.name || '';
        const promptPrice = String(m?.pricing?.prompt ?? '1');
        const completionPrice = String(m?.pricing?.completion ?? '1');
        const isFree = isOpenRouter
          ? (promptPrice === '0' && completionPrice === '0') || String(id).endsWith(':free') || id === 'openrouter/free'
          : isGroq;
        return {
          id,
          name: `${m?.name || id}${isFree ? ' [رایگان / Free]' : ''}`,
          isFree,
          contextLength: m?.context_length || m?.context_window,
          description: m?.description,
        };
      })
      .filter((m) => Boolean(m.id))
      .sort((a, b) => Number(b.isFree) - Number(a.isFree));

    const preferred =
      (isArena ? models.find((m) => m.id === 'arena-auto') : undefined) ||
      models.find((m) => m.isFree && m.id.includes('llama-3.3-70b')) ||
      models.find((m) => m.isFree && m.id.includes('deepseek')) ||
      models.find((m) => m.isFree && m.id.includes('qwen')) ||
      models.find((m) => m.isFree) ||
      models[0];

    return {
      success: true,
      models,
      defaultModel: preferred?.id || cfg.model,
      detectedProvider: cfg.provider,
      endpoint: cfg.endpoint,
      latencyMs: Date.now() - start,
    };
  } catch (err: any) {
    return {
      success: false,
      models: [],
      error: `عدم ارتباط با سرویس (${err?.message || err}).`,
    };
  }
}

export async function testConnectionDirect(raw: Partial<ActiveCustomLLM>): Promise<{
  success: boolean;
  latencyMs: number;
  model: string;
  provider: string;
  reply: string;
}> {
  const start = Date.now();
  const res = await callBrowserLLM({
    prompt: 'فقط بنویس: اتصال برقرار شد',
    maxTokens: 256,
    temperature: 0.1,
    overrideConfig: raw,
  });
  return {
    success: true,
    latencyMs: Date.now() - start,
    model: res.model,
    provider: res.provider,
    reply: res.text,
  };
}

/**
 * Interactive multi-stage browser-direct network diagnostic for custom LLM endpoints.
 * Pinpoints URL, CORS/network reachability, /models discovery, inference, and JSON compatibility.
 */
export async function runClientEndpointDiagnostic(input: {
  endpoint: string;
  apiKey?: string;
  model?: string;
  provider?: string;
  runChatTest?: boolean;
  runJsonTest?: boolean;
}): Promise<ClientDiagnosticReport> {
  const totalStart = Date.now();
  const steps: ClientDiagnosticStep[] = [];
  const rawEndpoint = normalizeEndpointBaseClient(input.endpoint || '');
  const detectedProvider = detectProviderClient(rawEndpoint, input.provider, input.apiKey);
  const defaults = PROVIDER_DEFAULTS[detectedProvider] || PROVIDER_DEFAULTS.custom;
  const resolvedEndpoint = rawEndpoint || defaults.endpoint;
  const apiKey = (input.apiKey || '').trim();
  let resolvedModel = (input.model || '').trim() || defaults.defaultModel;

  // Stage 1: URL & protocol check
  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(resolvedEndpoint);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error(`پروتکل ${parsedUrl.protocol} پشتیبانی نمی‌شود.`);
    }
    const isMixedContent =
      typeof window !== 'undefined' &&
      window.location?.protocol === 'https:' &&
      parsedUrl.protocol === 'http:' &&
      !['localhost', '127.0.0.1'].includes(parsedUrl.hostname);

    steps.push({
      id: 'url',
      title: 'اعتبارسنجی آدرس و پروتکل',
      status: isMixedContent ? 'warn' : 'pass',
      latencyMs: 0,
      summary: isMixedContent
        ? `هشدار Mixed Content: صفحه با HTTPS باز شده اما آدرس مقصد HTTP است (${resolvedEndpoint})`
        : `آدرس معتبر (${detectedProvider}) → ${resolvedEndpoint}`,
    });
  } catch (err: any) {
    steps.push({
      id: 'url',
      title: 'اعتبارسنجی آدرس و پروتکل',
      status: 'fail',
      latencyMs: 0,
      summary: err?.message || 'فرمت URL نامعتبر است',
    });
    return {
      ok: false,
      transport: 'browser_direct',
      detectedProvider,
      resolvedEndpoint,
      resolvedModel,
      totalLatencyMs: Date.now() - totalStart,
      discoveredModelsCount: 0,
      freeModelsCount: 0,
      sampleModels: [],
      diagnosisCode: 'BAD_ENDPOINT',
      diagnosisSummary: 'نشانی Endpoint واردشده معتبر نیست.',
      remediation: ['نشانی را با http:// یا https:// و فرمت کامل بنویسید (مثال: https://api.deepseek.com/v1).'],
      steps,
    };
  }

  // Stage 2: /models discovery
  const modelsStart = Date.now();
  let sampleModels: DiscoveredClientModel[] = [];
  let discoveredModelsCount = 0;
  let freeModelsCount = 0;

  try {
    const modelsUrl =
      detectedProvider === 'gemini'
        ? `${resolvedEndpoint}/models${apiKey ? `?key=${encodeURIComponent(apiKey)}` : ''}`
        : `${resolvedEndpoint}/models`;
    const headers: Record<string, string> = {};
    if (detectedProvider !== 'gemini' && apiKey && apiKey !== 'no-key' && apiKey !== 'ollama') {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const mRes = await smartFetchLLM(modelsUrl, { method: 'GET', headers }, 12_000, undefined, false);
    const mLatency = Date.now() - modelsStart;

    if (!mRes.ok) {
      const detail = await safeReadError(mRes);
      const isAuth = mRes.status === 401 || mRes.status === 403;
      steps.push({
        id: 'models',
        title: 'دسترسی‌پذیری شبکه و لیست مدل‌ها (/models)',
        status: isAuth ? 'fail' : 'warn',
        latencyMs: mLatency,
        httpStatus: mRes.status,
        summary: `HTTP ${mRes.status} از ${modelsUrl.split('?')[0]}`,
        detail: detail || undefined,
      });
      if (isAuth && input.runChatTest === false) {
        return {
          ok: false,
          transport: 'browser_direct',
          detectedProvider,
          resolvedEndpoint,
          resolvedModel,
          totalLatencyMs: Date.now() - totalStart,
          discoveredModelsCount: 0,
          freeModelsCount: 0,
          sampleModels: [],
          diagnosisCode: 'AUTH_ERROR',
          diagnosisSummary: `کلید API رد شد (HTTP ${mRes.status}).`,
          remediation: ['صحت کلید API و هدر احراز هویت را بررسی کنید.'],
          steps,
        };
      }
    } else {
      let data: any;
      try {
        data = await mRes.json();
      } catch {
        data = null;
      }
      if (!data) {
        steps.push({
          id: 'models',
          title: 'دسترسی‌پذیری شبکه و لیست مدل‌ها (/models)',
          status: 'warn',
          latencyMs: mLatency,
          httpStatus: mRes.status,
          summary: 'پاسخ /models JSON معتبر نبود (ممکن است آدرس به صفحه وب اشاره کند).',
        });
      } else {
        if (detectedProvider === 'gemini') {
          sampleModels = (data?.models || [])
            .filter(
              (m: any) =>
                (m.supportedGenerationMethods || []).includes('generateContent') &&
                !isRetiredGeminiClientModel(String(m.name || '')),
            )
            .map((m: any) => {
              const id = String(m.name || '').replace(/^models\//, '');
              const isFree = id.includes('flash') || id.includes('lite') || id.includes('hydrogen') || id.includes('gemma');
              return { id, name: `${m.displayName || id}${isFree ? ' [Free]' : ''}`, isFree, contextLength: m.inputTokenLimit };
            })
            .filter((m: DiscoveredClientModel) => Boolean(m.id));
        } else {
          const rawList: any[] = data?.data || (Array.isArray(data) ? data : []);
          sampleModels = rawList
            .map((m: any) => {
              const id = typeof m === 'string' ? m : m?.id || m?.name || '';
              const isFree =
                detectedProvider === 'openrouter'
                  ? String(m?.pricing?.prompt ?? '1') === '0' || String(id).endsWith(':free') || id === 'openrouter/free'
                  : detectedProvider === 'groq';
              return { id, name: `${m?.name || id}${isFree ? ' [Free]' : ''}`, isFree, contextLength: m?.context_length || m?.context_window };
            })
            .filter((m) => Boolean(m.id))
            .sort((a, b) => Number(b.isFree) - Number(a.isFree));
        }

        discoveredModelsCount = sampleModels.length;
        freeModelsCount = sampleModels.filter((m) => m.isFree).length;
        if (!input.model && sampleModels.length > 0) {
          resolvedModel = (
            (detectedProvider === 'arena' ? sampleModels.find((m) => m.id === 'arena-auto') : undefined) ||
            sampleModels.find((m) => m.id === 'gemini-4-hydrogen') ||
            sampleModels.find((m) => m.id === 'gemini-3.5-flash-lite') ||
            sampleModels.find((m) => m.isFree) ||
            sampleModels[0]
          ).id;
        }
      }

      steps.push({
        id: 'models',
        title: 'دسترسی‌پذیری شبکه و لیست مدل‌ها (/models)',
        status: 'pass',
        latencyMs: mLatency,
        httpStatus: mRes.status,
        summary: `${discoveredModelsCount} مدل کشف شد (${freeModelsCount} رایگان)`,
      });
    }
  } catch (err: any) {
    const mLatency = Date.now() - modelsStart;
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    const corsLikely = isNetworkFailure(err) && !timedOut;
    steps.push({
      id: 'models',
      title: 'دسترسی‌پذیری شبکه و لیست مدل‌ها (/models)',
      status: 'fail',
      latencyMs: mLatency,
      summary: timedOut
        ? 'Timeout در اتصال از مرورگر'
        : corsLikely
          ? 'مرورگر نتوانست متصل شود (احتمال CORS یا فیلترینگ/DNS)'
          : err?.message || 'خطای شبکه',
      detail: err?.message || String(err),
    });
    return {
      ok: false,
      transport: 'browser_direct',
      detectedProvider,
      resolvedEndpoint,
      resolvedModel,
      totalLatencyMs: Date.now() - totalStart,
      discoveredModelsCount: 0,
      freeModelsCount: 0,
      sampleModels: [],
      corsSuspected: corsLikely,
      diagnosisCode: timedOut ? 'TIMEOUT' : corsLikely ? 'CORS_OR_NETWORK' : 'NETWORK_ERROR',
      diagnosisSummary: timedOut
        ? 'درخواست از مرورگر به Endpoint با وقفه زمانی مواجه شد.'
        : 'اتصال مستقیم مرورگر مسدود شد (CORS یا عدم دسترسی شبکه).',
      remediation: corsLikely
        ? [
            'حالت تست «رله سرور» یا «تست دوگانه» را امتحان کنید تا مشخص شود سرور بدون مشکل CORS به این Endpoint می‌رسد یا خیر.',
            'اگر سرور اختصاصی (vLLM / LM Studio / Ollama) دارید، هدر Access-Control-Allow-Origin: * را فعال کنید.',
          ]
        : ['پورت، فایروال و در دسترس بودن سرور را بررسی کنید.'],
      steps,
    };
  }

  // Stage 3: Live Chat Completion
  let replyPreview = '';
  if (input.runChatTest !== false) {
    const chatStart = Date.now();
    try {
      const chatRes = await executeSingleKeyCall(
        {
          provider: detectedProvider,
          endpoint: resolvedEndpoint,
          apiKey: apiKey || (detectedProvider === 'ollama' ? 'ollama' : 'no-key'),
          model: resolvedModel,
        },
        {
          prompt: 'Reply strictly with: OK',
          maxTokens: 64,
          temperature: 0.1,
          disableFallback: true,
          allowRelayFallback: false,
        },
      );
      replyPreview = chatRes.text.slice(0, 120);
      resolvedModel = chatRes.model || resolvedModel;
      steps.push({
        id: 'chat',
        title: 'تست زنده استنتاج (Chat Completion)',
        status: 'pass',
        latencyMs: Date.now() - chatStart,
        httpStatus: 200,
        summary: `مدل ${resolvedModel} پاسخ داد: "${replyPreview}"`,
      });
    } catch (err: any) {
      const chatLatency = Date.now() - chatStart;
      const status = err?.status;
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      const corsLikely = isNetworkFailure(err) && !timedOut;
      steps.push({
        id: 'chat',
        title: 'تست زنده استنتاج (Chat Completion)',
        status: 'fail',
        latencyMs: chatLatency,
        httpStatus: status,
        summary: err?.message || 'خطا در تست استنتاج',
      });
      const diagnosisCode =
        status === 401 || status === 403
          ? 'AUTH_ERROR'
          : status === 429
            ? 'RATE_LIMITED'
            : status === 404
              ? 'MODEL_NOT_FOUND'
              : timedOut
                ? 'TIMEOUT'
                : corsLikely
                  ? 'CORS_OR_NETWORK'
                  : 'NETWORK_ERROR';
      return {
        ok: false,
        transport: 'browser_direct',
        detectedProvider,
        resolvedEndpoint,
        resolvedModel,
        totalLatencyMs: Date.now() - totalStart,
        discoveredModelsCount,
        freeModelsCount,
        sampleModels: sampleModels.slice(0, 25),
        corsSuspected: corsLikely,
        diagnosisCode,
        diagnosisSummary: err?.message || 'استنتاج ناموفق بود.',
        remediation:
          diagnosisCode === 'MODEL_NOT_FOUND' && sampleModels.length > 0
            ? [`شناسه مدل "${resolvedModel}" در این سرور پیدا نشد؛ یکی از مدل‌های کشف‌شده مثل "${sampleModels[0].id}" را انتخاب کنید.`]
            : ['کلید API، نام مدل، یا سیاست CORS سرور مقصد را بررسی کنید.'],
        steps,
      };
    }
  } else {
    steps.push({
      id: 'chat',
      title: 'تست زنده استنتاج (Chat Completion)',
      status: 'skipped',
      latencyMs: 0,
      summary: 'رد شد',
    });
  }

  // Stage 4: JSON Mode test
  let jsonSupported = true;
  if (input.runJsonTest !== false && input.runChatTest !== false) {
    const jsonStart = Date.now();
    try {
      const jsonRes = await executeSingleKeyCall(
        {
          provider: detectedProvider,
          endpoint: resolvedEndpoint,
          apiKey: apiKey || (detectedProvider === 'ollama' ? 'ollama' : 'no-key'),
          model: resolvedModel,
        },
        {
          prompt: 'Return JSON only: {"status":"ok"}',
          json: true,
          maxTokens: 64,
          temperature: 0,
          disableFallback: true,
          allowRelayFallback: false,
        },
      );
      const parsed = parseJsonLooseClient(jsonRes.text);
      if (parsed && typeof parsed === 'object') {
        steps.push({
          id: 'json',
          title: 'سازگاری خروجی ساختاریافته (JSON Mode)',
          status: 'pass',
          latencyMs: Date.now() - jsonStart,
          httpStatus: 200,
          summary: 'خروجی JSON معتبر دریافت و پارس شد.',
        });
      } else {
        jsonSupported = false;
        steps.push({
          id: 'json',
          title: 'سازگاری خروجی ساختاریافته (JSON Mode)',
          status: 'warn',
          latencyMs: Date.now() - jsonStart,
          httpStatus: 200,
          summary: 'پاسخ برگشت ولی JSON خالص نبود (موتور بازیابی خودکار از آن پشتیبانی می‌کند).',
          detail: jsonRes.text.slice(0, 120),
        });
      }
    } catch (err: any) {
      jsonSupported = false;
      steps.push({
        id: 'json',
        title: 'سازگاری خروجی ساختاریافته (JSON Mode)',
        status: 'warn',
        latencyMs: Date.now() - jsonStart,
        summary: 'حالت JSON بومی پشتیبانی نشد؛ سیستم از بازیابی خودکار متنی استفاده می‌کند.',
        detail: err?.message,
      });
    }
  } else {
    steps.push({
      id: 'json',
      title: 'سازگاری خروجی ساختاریافته (JSON Mode)',
      status: 'skipped',
      latencyMs: 0,
      summary: 'رد شد',
    });
  }

  return {
    ok: true,
    transport: 'browser_direct',
    detectedProvider,
    resolvedEndpoint,
    resolvedModel,
    totalLatencyMs: Date.now() - totalStart,
    discoveredModelsCount,
    freeModelsCount,
    sampleModels: sampleModels.slice(0, 25),
    replyPreview,
    diagnosisCode: jsonSupported ? 'HEALTHY' : 'PARTIAL_NO_JSON_MODE',
    diagnosisSummary: jsonSupported
      ? `اتصال مستقیم مرورگر به ${resolvedEndpoint} (${resolvedModel}) کاملاً سالم است.`
      : 'اتصال و استنتاج سالم است؛ خروجی JSON از طریق پارس انعطاف‌پذیر برنامه پشتیبانی می‌شود.',
    remediation: [],
    steps,
  };
}

export async function analyzeJobDirect(job: FreelanceJob): Promise<AIAnalysis & { model: string }> {
  const baseBudget = job.budget || job.avgBid || 3500000;
  const competitiveDefault = Math.round(baseBudget * 0.84);
  const anchorDefault = Math.round(baseBudget * 0.96);
  const fastTrackDefault = Math.round(baseBudget * 1.12);

  const prompt = `شما معمار ارشد سیستم‌های نرم‌افزاری، هوش مصنوعی و استراتژیست ارشد برنده شدن پروژه‌های فریلنسری هستید.
پروژه زیر از پلتفرم "${job.platform || 'فریلنسری'}" را به شکل عمیق، فنی، تجاری و غیرکلیشه‌ای کالبدشکافی کنید:

عنوان: ${job.title}
دسته‌بندی: ${job.category} | تگ‌ها: ${(job.tags || []).join(', ') || 'ندارد'}
توضیحات کامل کارفرما:
${job.description}

اطلاعات رقابتی بازار:
- بودجه اعلامی کارفرما: ${job.budgetFormatted || job.budget || 'نامشخص / توافقی'}
- تعداد پیشنهادهای ثبت‌شده تا الان: ${job.proposalsCount}
- میانگین پیشنهاد رقبا: ${job.avgBid ? job.avgBid.toLocaleString('fa-IR') + ' تومان' : 'نامشخص'}
- امتیاز/سابقه کارفرما: ${job.clientRating || '—'} (${job.clientReviews || 0} نظر)

مأموریت شما:
۱. بهترین زبان برنامه‌نویسی، معماری و کتابخانه‌های روز (Cutting-edge & Battle-tested) متناسب با همین پروژه را انتخاب کنید و دلیل فنی برتری‌اش را بنویسید.
۲. ۲ تا ۳ ریسک یا چالش پنهان در متن کارفرما (موارد مرزی، باگ‌های رایج، محدودیت API/شبکه، یا ابهام نیازمندی) و راه‌حل مهندسی دقیق هرکدام را کشف کنید.
۳. استراتژی قیمت‌گذاری ۳ سطحی (رقابتی برای نرخ برد بالا، استاندارد لنگر، و تحویل فوری VIP) را با توجه به رقابت (${job.proposalsCount} پیشنهاد) محاسبه کنید.
۴. فهرست دقیق اقلام قابل تحویل (Deliverables) + ۲ تا ۳ سؤال هوشمندانه برای ارسال به کارفرما جهت اثبات تسلط و شروع گفتگو طراحی کنید.

خروجی را دقیقاً در قالب یک شیء JSON معتبر برگردانید (اعداد قیمت به تومان و عدد صحیح باشند):
{
  "automatabilityScore": 92,
  "recommendedBid": ${competitiveDefault},
  "suggestedDuration": "۶ ساعت کاری (تحویل ۱ روزه)",
  "technicalStack": ["Python 3.11", "FastAPI", "Pydantic v2", "Pytest"],
  "recommendedArchitecture": "توضیح ۲ تا ۳ خطی دقیق درباره معماری برگزیده (مثلاً Clean Modular Architecture، جداسازی لایه سرویس و آداپتور، مدیریت خطا و تست‌پذیری کامل) و علت انتخاب این استک",
  "feasibilityReason": "تحلیل عمیق فنی و اقتصادی درباره نقاط قوت اتوماسیون پروژه، بهینگی هزینه و نحوه تحویل بی‌نقص در یک مرحله",
  "riskLevel": "low",
  "winProbability": "۸۸٪",
  "suggestedKicker": "جمله قلاب خط اول پروپوزال که مستقیماً روی یک چالش ظریف فنی در همین پروژه دست بگذارد",
  "hiddenRisks": [
    { "risk": "نام ریسک پنهان واقعی در این پروژه", "mitigation": "راه‌حل مهندسی دقیق برای پیشگیری" },
    { "risk": "ریسک دوم مرتبط با داده/API/مقیاس", "mitigation": "الگوی دفاعی و تست مشخص" }
  ],
  "deliverablesChecklist": [
    "مستند معماری و نقشه راه فنی (SRS)",
    "سورس‌کد ماژولار کامل با تایپ‌بندی و لاگینگ",
    "سوئیت تست خودکار و راه‌اندازی فوری",
    "راهنمای استقرار و بهره‌برداری فارسی"
  ],
  "clientQuestions": [
    "سؤال دقیق و فنی اول که نشان دهد کار را از الان معماری کرده‌اید؟",
    "سؤال دوم درباره یک جزییات کلیدی خروجی یا محدودیت محیط اجرا؟"
  ],
  "pricingStrategy": {
    "competitiveBid": ${competitiveDefault},
    "anchorBid": ${anchorDefault},
    "fastTrackBid": ${fastTrackDefault},
    "reasoning": "علت عددی انتخاب این بازه بر اساس بودجه کارفرما و تعداد رقبا"
  }
}`;

  const llm = await callBrowserLLM({ prompt, json: true, maxTokens: 2800, temperature: 0.25 });
  const parsed = parseJsonLooseClient<any>(llm.text) ?? {};
  const recommendedBid = Number(parsed.recommendedBid) || competitiveDefault;

  const hiddenRisks = Array.isArray(parsed.hiddenRisks)
    ? parsed.hiddenRisks
        .filter((r: any) => r && (r.risk || r.mitigation))
        .map((r: any) => ({ risk: String(r.risk || ''), mitigation: String(r.mitigation || '') }))
    : undefined;

  const deliverablesChecklist = Array.isArray(parsed.deliverablesChecklist)
    ? parsed.deliverablesChecklist.map((d: any) => String(d)).filter(Boolean)
    : undefined;

  const clientQuestions = Array.isArray(parsed.clientQuestions)
    ? parsed.clientQuestions.map((q: any) => String(q)).filter(Boolean)
    : undefined;

  const pricingStrategy =
    parsed.pricingStrategy && typeof parsed.pricingStrategy === 'object'
      ? {
          competitiveBid: Number(parsed.pricingStrategy.competitiveBid) || recommendedBid,
          anchorBid: Number(parsed.pricingStrategy.anchorBid) || anchorDefault,
          fastTrackBid: Number(parsed.pricingStrategy.fastTrackBid) || fastTrackDefault,
          reasoning: String(parsed.pricingStrategy.reasoning || ''),
        }
      : {
          competitiveBid: recommendedBid,
          anchorBid: anchorDefault,
          fastTrackBid: fastTrackDefault,
          reasoning: 'محاسبه‌شده بر اساس سقف بودجه کارفرما و سطح رقابت فعلی پروژه.',
        };

  return {
    model: llm.model,
    automatabilityScore: Math.max(0, Math.min(100, Number(parsed.automatabilityScore) || 90)),
    recommendedBid,
    recommendedBidFormatted: `${recommendedBid.toLocaleString('fa-IR')} تومان`,
    suggestedDuration: parsed.suggestedDuration || '۱ الی ۲ روز کاری',
    technicalStack: Array.isArray(parsed.technicalStack) && parsed.technicalStack.length > 0
      ? parsed.technicalStack.map(String)
      : ['Python 3.11', 'Modular Architecture', 'Automated Tests'],
    feasibilityReason:
      parsed.feasibilityReason || 'پروژه کاملاً دیجیتال بوده و با معماری ماژولار، تست خودکار و مستندات مهندسی قابل تحویل یک‌ضرب است.',
    riskLevel: parsed.riskLevel === 'high' || parsed.riskLevel === 'medium' ? parsed.riskLevel : 'low',
    winProbability: parsed.winProbability || '۸۵٪',
    suggestedKicker: parsed.suggestedKicker || 'ارسال پیش‌طرح معماری و ساختار دقیق خروجی همزمان با ثبت پیشنهاد',
    recommendedArchitecture: parsed.recommendedArchitecture ? String(parsed.recommendedArchitecture) : undefined,
    hiddenRisks,
    deliverablesChecklist,
    clientQuestions,
    pricingStrategy,
  };
}

export type ProposalTone = 'friendly_expert' | 'architect_consultative' | 'direct_urgent' | 'technical_detailed';

export interface GenerateProposalOptions {
  includeArchitecturePreview?: boolean;
  includeDiscoveryQuestion?: boolean;
  includeDeliverablesList?: boolean;
  customHighlight?: string;
  deliveryTime?: string;
}

export async function generateProposalDirect(
  job: FreelanceJob,
  tone: ProposalTone | string,
  budget: number,
  options?: GenerateProposalOptions,
): Promise<{
  proposal: string;
  proposedPrice: number;
  deliveryTime: string;
  model: string;
  hookSentence?: string;
  followUpMessage?: string;
  whyThisWins?: string;
}> {
  const targetPrice = budget || job.aiAnalysis?.recommendedBid || (job.budget ? Math.round(job.budget * 0.84) : 3500000);
  const toneInstructionsMap: Record<string, string> = {
    friendly_expert: 'لحن: متخصص ارشد با تجربه واقعی پروداکشن، محترمانه، شفاف، متواضع ولی قاطع در کیفیت؛ طوری که کارفرما حس کند یک همکار فنی مطمئن پیدا کرده است.',
    architect_consultative: 'لحن: معمار راهکار (Solution Architect)؛ شروع با تشخیص دقیق یک نکته/ریسک پنهان فنی و ارائه نقشه راه کوتاه ۲-۳ فازی قبل از شروع کار.',
    direct_urgent: 'لحن: بسیار موجز، نتیجه‌گرا و سریع؛ متمرکز بر آماده بودن زیرساخت، شروع فوری و تحویل تست‌شده در کمترین زمان.',
    technical_detailed: 'لحن: دقیق و مهندسی؛ ذکر صریح بهترین زبان و کتابخانه‌ها، مدیریت خطاها، تست خودکار و مستندات تحویل بدون باگ.',
  };

  const analysisContext = job.aiAnalysis
    ? `
داده‌های تحلیل هوشمند قبلی این پروژه (حتماً از نکات کلیدی آن استفاده کنید):
- استک پیشنهادی: ${job.aiAnalysis.technicalStack.join(', ')}
- معماری برگزیده: ${job.aiAnalysis.recommendedArchitecture || job.aiAnalysis.feasibilityReason}
- قلاب طلایی پیشنهادی: ${job.aiAnalysis.suggestedKicker}
${job.aiAnalysis.hiddenRisks?.length ? `- ریسک‌های کشف‌شده:\n${job.aiAnalysis.hiddenRisks.map((r) => `  * ${r.risk} ← راه‌حل: ${r.mitigation}`).join('\n')}` : ''}
${job.aiAnalysis.clientQuestions?.length ? `- پرسش‌های کلیدی:\n${job.aiAnalysis.clientQuestions.map((q) => `  * ${q}`).join('\n')}` : ''}`
    : '';

  const opts = {
    includeArchitecturePreview: options?.includeArchitecturePreview ?? true,
    includeDiscoveryQuestion: options?.includeDiscoveryQuestion ?? true,
    includeDeliverablesList: options?.includeDeliverablesList ?? true,
    customHighlight: options?.customHighlight?.trim() || '',
    deliveryTime: options?.deliveryTime?.trim() || job.aiAnalysis?.suggestedDuration || '۱ الی ۲ روز کاری',
  };

  const prompt = `شما برترین استراتژیست جذب پروژه و مجری فنی تراز اول در پونیشا و کارلانسر هستید که پروپوزال‌هایش بالاترین نرخ تبدیل (Conversion Rate) به چت و استخدام را دارد.

مشخصات پروژه کارفرما:
- عنوان: ${job.title}
- پلتفرم: ${job.platform || 'فریلنسری'} | بودجه کارفرما: ${job.budgetFormatted || 'متغیر'} | رقابت فعلی: ${job.proposalsCount} پیشنهاد
- شرح پروژه:
${job.description}
${analysisContext}

پارامترهای پیشنهاد شما:
- مبلغ پیشنهادی: ${targetPrice.toLocaleString('fa-IR')} تومان
- زمان تحویل هدف: ${opts.deliveryTime}
- ${toneInstructionsMap[tone] || toneInstructionsMap.friendly_expert}
${opts.customHighlight ? `- نکته/مزیت اختصاصی مجری برای برجسته‌سازی: ${opts.customHighlight}` : ''}

اصول نگارش حرفه‌ای، طبیعی و انسانی (غیرکلیشه‌ای):
۱. **لحن کاملاً طبیعی و گفت‌وگویی**: مثل یک مهندس ارشد که مستقیم با مدیر فنی یا کارفرما چت می‌کند بنویس؛ خشک، کتابی، تبلیغاتی و پرطمطراق نباشد.
۲. **بدون تیترهای تکراری و قالبی**: هرگز از تیترهای کلیشه‌ای مثل «معماری پیشنهادی»، «نقشه راه»، «آنچه تحویل می‌گیرید»، «چرا من» استفاده نکن. متن باید به‌صورت ۲ تا ۳ پاراگراف کوتاه و روان (حداکثر ۱۳۰ تا ۱۸۰ کلمه) باشد.
۳. **شروع مستقیم با درک واقعی پروژه**: جمله اول باید مستقیم به هسته مشکلِ همین پروژه اشاره کند (بدون «سلام وقت بخیر پروژه شما را با دقت خواندم»، «با کمال میل»، «تضمین ۱۰۰٪»).
۴. ${opts.includeArchitecturePreview ? '**اشاره کوتاه و کاربردی به راه‌حل**: در ۱ تا ۲ جمله ساده و دقیق بگو چطور پیاده‌سازی می‌کنی که بدون باگ و قابل نگهداری باشد.' : '**تمرکز بر نتیجه کسب‌وکار**: در ۱ تا ۲ جمله بگو خروجی نهایی چه ارزش عملی برای کارفرما دارد.'}
۵. ${opts.includeDeliverablesList ? '**خروجی مشخص و شفاف**: در ۲ یا ۳ بولت کوتاه بنویس دقیقاً چه چیزی تحویل می‌گیرد.' : '**زمان‌بندی شفاف**: دقیقاً بگو تحویل چقدر زمان می‌برد.'}
۶. ${opts.includeDiscoveryQuestion ? '**سؤال پایانی هوشمندانه**: با یک سؤال کوتاه، واقعی و مربوط به جزئیات همین پروژه تمام کن تا کارفرما جواب بدهد.' : '**دعوت کوتاه به گفت‌وگو**: با یک دعوت ساده برای شروع کار تمام کن.'}
۷. **پیام پیگیری کوتاه**: یک پیام ۲ خطی دوستانه و غیرمزاحم برای پیگیری چند ساعت بعد بنویس.

خروجی را فقط به صورت یک شیء JSON معتبر برگردانید (جمله اول داخل proposal باشد و نیاز به تکرار بی‌دلیل نیست):
{
  "hookSentence": "خلاصه یک‌خطی قلاب شروع",
  "proposal": "متن نهایی، طبیعی، خوش‌خوان و آماده ارسال پروپوزال فارسی (بدون JSON، بدون تیترهای ماشینی)",
  "followUpMessage": "پیام کوتاه و محترمانه پیگیری",
  "whyThisWins": "۱ خط دلیل اثرگذاری این پیام",
  "proposedPrice": ${targetPrice},
  "deliveryTime": "${opts.deliveryTime}"
}`;

  const llm = await callBrowserLLM({ prompt, json: true, maxTokens: 8192, temperature: 0.45 });
  const parsed = parseJsonLooseClient<any>(llm.text) ?? {};
  let proposal = typeof parsed.proposal === 'string' ? parsed.proposal.trim() : '';
  if (!proposal) {
    // Fallback: extract "proposal" string even from a truncated JSON response so raw JSON never leaks
    const m = llm.text.match(/"proposal"\s*:\s*"((?:\\.|[^"\\])*)/);
    if (m && m[1]) {
      try {
        proposal = JSON.parse(`"${m[1]}"`);
      } catch {
        proposal = m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
      }
    } else {
      proposal = stripReasoningBlocks(llm.text);
    }
  }

  return {
    model: llm.model,
    proposal,
    proposedPrice: Number(parsed.proposedPrice) || targetPrice,
    deliveryTime: parsed.deliveryTime || opts.deliveryTime,
    hookSentence: parsed.hookSentence ? String(parsed.hookSentence) : proposal.split('\n')[0]?.slice(0, 140),
    followUpMessage: parsed.followUpMessage ? String(parsed.followUpMessage) : undefined,
    whyThisWins: parsed.whyThisWins ? String(parsed.whyThisWins) : undefined,
  };
}

export async function generateSolutionDirect(
  job: FreelanceJob,
): Promise<{ files: Record<string, string>; model: string }> {
  const { generateEnterpriseDeliverablePackage } = await import('./deliveryEngine');
  const res = await generateEnterpriseDeliverablePackage(job);
  return { files: res.files, model: res.model };
}

export async function categorizeJobDirect(
  title: string,
  description: string,
  tags: string[] = [],
): Promise<string> {
  const prompt = `از بین کلیدهای زیر دقیق‌ترین دسته را برای این پروژه انتخاب کن:\n${categoryPromptList()}\nعنوان: ${title}\nتوضیح: ${description}\nفقط JSON برگردان: {"category":"key"}`;
  const llm = await callBrowserLLM({ prompt, json: true, maxTokens: 256, temperature: 0.1 });
  const parsed = parseJsonLooseClient<any>(llm.text);
  return parsed?.category || tags[0] || 'other';
}
