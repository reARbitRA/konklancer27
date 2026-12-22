// SPEC-006: client for a Konkred-compatible AI gateway (Konkred's POST /api/v1/ai/run
// contract), direct env provider keys (GEMINI_API_KEY / OPENROUTER_API_KEY / GROQ_API_KEY /
// OPENAI_API_KEY), and user-supplied custom LLM keys (OpenRouter, Groq, Google Gemini, Custom).

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { parseJsonLooseShared, stripReasoningBlocks } from '../shared/artifactExtractor';

export type TaskType = 'general' | 'coding' | 'code-generation' | 'analysis' | 'creative' | 'extraction';
export type Privacy = 'any' | 'strict';
export type ProviderKind = 'gateway' | 'arena' | 'openrouter' | 'groq' | 'gemini' | 'custom';

export interface CustomLLMInput {
  provider?: 'arena' | 'openrouter' | 'groq' | 'gemini' | 'custom' | string;
  endpoint?: string;
  apiKey?: string;
  model?: string;
}

export type CustomLLMCallConfig = CustomLLMInput;

export interface LLMConfig {
  gatewayUrl: string;
  apiKey: string;
  timeoutMs: number;
  privacy: Privacy;
  cacheDir: string | null;
  cacheTtlMs: number;
  directCustom?: CustomLLMInput;
}

export const PROVIDER_DEFAULTS: Record<Exclude<ProviderKind, 'gateway'>, { endpoint: string; defaultModel: string }> = {
  arena: {
    endpoint: 'https://api.arena.ai/v1',
    defaultModel: 'arena-auto',
  },
  openrouter: {
    endpoint: 'https://openrouter.ai/api/v1',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
  },
  groq: {
    endpoint: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
  },
  gemini: {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-4-hydrogen',
  },
  custom: {
    endpoint: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
  },
};

const RETIRED_GEMINI_MODELS = new Set([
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

export function isRetiredGeminiModel(modelId: string): boolean {
  const lower = modelId.trim().replace(/^models\//, '').toLowerCase();
  return (
    RETIRED_GEMINI_MODELS.has(lower) ||
    lower.startsWith('gemini-1.') ||
    lower.startsWith('gemini-2.0-') ||
    lower.startsWith('gemini-2.5-flash-lite')
  );
}

export function normalizeGeminiModelId(rawModel?: string): string {
  const clean = sanitizeModelId(rawModel).replace(/^models\//, '');
  if (!clean || clean.includes('/') || clean.includes(':free') || !clean.startsWith('gemini')) {
    return PROVIDER_DEFAULTS.gemini.defaultModel;
  }
  if (isRetiredGeminiModel(clean)) {
    return clean.toLowerCase().includes('lite') ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen';
  }
  return clean;
}

export function sanitizeModelId(rawModel?: string): string {
  if (!rawModel) return '';
  return rawModel
    .trim()
    .replace(/^⭐\s*/, '')
    .replace(/\s*\[رایگان\s*\/\s*Free\]\s*$/i, '')
    .trim();
}

export function normalizeEndpointBase(rawEndpoint?: string): string {
  if (!rawEndpoint) return '';
  return rawEndpoint
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/models$/i, '');
}

export function detectProviderFromKeyOrEndpoint(
  rawProvider?: string,
  rawEndpoint?: string,
  rawApiKey?: string,
): Exclude<ProviderKind, 'gateway'> {
  const key = (rawApiKey || '').trim();
  const ep = normalizeEndpointBase(rawEndpoint).toLowerCase();
  const prov = (rawProvider || '').trim().toLowerCase();

  // Key prefixes are unambiguous and fix the common case where a user pastes a Gemini/Groq/OpenRouter
  // key without switching the dropdown first.
  if (key.startsWith('AIza')) return 'gemini';
  if (key.startsWith('gsk_')) return 'groq';
  if (key.startsWith('sk-or-')) return 'openrouter';

  if (prov === 'arena' || prov === 'gemini' || prov === 'groq' || prov === 'openrouter') {
    return prov;
  }

  if (ep.includes('generativelanguage.googleapis.com')) return 'gemini';
  if (ep.includes('api.arena.ai')) return 'arena';
  if (ep.includes('api.groq.com')) return 'groq';
  if (ep.includes('openrouter.ai')) return 'openrouter';

  if (prov === 'custom') return 'custom';
  if (ep) return 'custom';
  return 'openrouter';
}

export function isKeylessAllowedEndpoint(rawEndpoint?: string, rawProvider?: string): boolean {
  const ep = (rawEndpoint || '').toLowerCase();
  const prov = (rawProvider || '').toLowerCase();
  return (
    prov === 'ollama' ||
    ep.includes(':11434') ||
    ep.includes('ollama') ||
    ep.includes('oai.endpoints.kepler.ai.cloud.ovh.net')
  );
}

export function normalizeCustomLLM(custom?: CustomLLMInput | null): Required<CustomLLMInput> | null {
  if (!custom) return null;
  const rawKey = (custom.apiKey || '').trim();
  const keyless = isKeylessAllowedEndpoint(custom.endpoint, custom.provider);
  if (!rawKey && !keyless) return null;
  const apiKey = rawKey || (custom.provider === 'ollama' || (custom.endpoint || '').includes(':11434') ? 'ollama' : 'no-key');
  const provider = detectProviderFromKeyOrEndpoint(custom.provider, custom.endpoint, rawKey);
  const rawEp = normalizeEndpointBase(custom.endpoint);

  // If the user switched key types (e.g. AIza... while endpoint still said openrouter.ai), reset endpoint to match provider.
  let endpoint = rawEp || PROVIDER_DEFAULTS[provider].endpoint;
  const epLower = endpoint.toLowerCase();
  if (
    provider === 'gemini' &&
    (!epLower ||
      epLower.includes('openrouter.ai') ||
      epLower.includes('api.groq.com') ||
      epLower.includes('api.openai.com') ||
      epLower.includes('api.arena.ai'))
  ) {
    endpoint = PROVIDER_DEFAULTS.gemini.endpoint;
  } else if (
    provider === 'arena' &&
    (!epLower ||
      epLower.includes('openrouter.ai') ||
      epLower.includes('api.groq.com') ||
      epLower.includes('googleapis.com') ||
      epLower.includes('api.openai.com'))
  ) {
    endpoint = PROVIDER_DEFAULTS.arena.endpoint;
  } else if (
    provider === 'groq' &&
    (epLower.includes('openrouter.ai') || epLower.includes('googleapis.com') || epLower.includes('api.arena.ai'))
  ) {
    endpoint = PROVIDER_DEFAULTS.groq.endpoint;
  } else if (
    provider === 'openrouter' &&
    (epLower.includes('api.groq.com') || epLower.includes('googleapis.com') || epLower.includes('api.arena.ai'))
  ) {
    endpoint = PROVIDER_DEFAULTS.openrouter.endpoint;
  }

  let model = sanitizeModelId(custom.model);
  if (provider === 'gemini') {
    model = normalizeGeminiModelId(model);
  } else if (provider === 'arena') {
    if (!model || model.includes(':free') || model.startsWith('openrouter/') || model.startsWith('gemini-')) {
      model = PROVIDER_DEFAULTS.arena.defaultModel;
    }
  } else if (provider === 'groq') {
    if (!model || model.includes(':free') || model.startsWith('openrouter/') || model.startsWith('meta-llama/') || model.startsWith('gemini-')) {
      model = PROVIDER_DEFAULTS.groq.defaultModel;
    }
  } else if (!model) {
    model = PROVIDER_DEFAULTS[provider].defaultModel;
  }

  return { provider, endpoint, apiKey, model };
}

export function readLLMConfig(env: NodeJS.ProcessEnv = process.env): LLMConfig | null {
  const timeoutMs = Math.max(1000, Number(env.KONKRED_TIMEOUT_MS) || 120_000);
  const privacy: Privacy = env.KONKRED_PRIVACY === 'strict' ? 'strict' : 'any';
  const cacheDir = env.KONKRED_CACHE_DIR === '' ? null : env.KONKRED_CACHE_DIR || path.join('data', 'ai-cache');
  const rawTtl = env.KONKRED_CACHE_TTL_MINUTES !== undefined && env.KONKRED_CACHE_TTL_MINUTES !== ''
    ? Number(env.KONKRED_CACHE_TTL_MINUTES)
    : Number.NaN;
  const cacheTtlMs = Number.isFinite(rawTtl) ? Math.max(0, rawTtl * 60_000) : 1440 * 60_000;

  const gatewayKey = env.KONKRED_API_KEY?.trim();
  if (gatewayKey) {
    return {
      gatewayUrl: (env.KONKRED_GATEWAY_URL || 'http://127.0.0.1:3001').replace(/\/+$/, ''),
      apiKey: gatewayKey,
      timeoutMs,
      privacy,
      cacheDir,
      cacheTtlMs,
    };
  }

  // Fallback to direct provider keys injected by runtime environment or VPS .env when KONKRED_API_KEY is not set
  const geminiKey = (
    env.GEMINI_API_KEY ||
    env.GOOGLE_API_KEY ||
    env.GEMINI_KEY_P3 ||
    env.GEMINI_KEY_P2 ||
    env.GEMINI_KEY_P1
  )?.trim();
  if (geminiKey) {
    return {
      gatewayUrl: PROVIDER_DEFAULTS.gemini.endpoint,
      apiKey: geminiKey,
      timeoutMs,
      privacy,
      cacheDir,
      cacheTtlMs,
      directCustom: {
        provider: 'gemini',
        endpoint: PROVIDER_DEFAULTS.gemini.endpoint,
        apiKey: geminiKey,
        model: normalizeGeminiModelId(env.GEMINI_MODEL?.trim() || PROVIDER_DEFAULTS.gemini.defaultModel),
      },
    };
  }

  const arenaKey = env.ARENA_API_KEY?.trim();
  if (arenaKey) {
    return {
      gatewayUrl: PROVIDER_DEFAULTS.arena.endpoint,
      apiKey: arenaKey,
      timeoutMs,
      privacy,
      cacheDir,
      cacheTtlMs,
      directCustom: {
        provider: 'arena',
        endpoint: PROVIDER_DEFAULTS.arena.endpoint,
        apiKey: arenaKey,
        model: env.ARENA_MODEL?.trim() || PROVIDER_DEFAULTS.arena.defaultModel,
      },
    };
  }

  const openRouterKey = env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    return {
      gatewayUrl: PROVIDER_DEFAULTS.openrouter.endpoint,
      apiKey: openRouterKey,
      timeoutMs,
      privacy,
      cacheDir,
      cacheTtlMs,
      directCustom: {
        provider: 'openrouter',
        endpoint: PROVIDER_DEFAULTS.openrouter.endpoint,
        apiKey: openRouterKey,
        model: env.OPENROUTER_MODEL?.trim() || PROVIDER_DEFAULTS.openrouter.defaultModel,
      },
    };
  }

  const groqKey = env.GROQ_API_KEY?.trim();
  if (groqKey) {
    return {
      gatewayUrl: PROVIDER_DEFAULTS.groq.endpoint,
      apiKey: groqKey,
      timeoutMs,
      privacy,
      cacheDir,
      cacheTtlMs,
      directCustom: {
        provider: 'groq',
        endpoint: PROVIDER_DEFAULTS.groq.endpoint,
        apiKey: groqKey,
        model: env.GROQ_MODEL?.trim() || PROVIDER_DEFAULTS.groq.defaultModel,
      },
    };
  }

  const deepseekKey = env.DEEPSEEK_API_KEY?.trim();
  if (deepseekKey) {
    const endpoint = 'https://api.deepseek.com/v1';
    return {
      gatewayUrl: endpoint,
      apiKey: deepseekKey,
      timeoutMs,
      privacy,
      cacheDir,
      cacheTtlMs,
      directCustom: {
        provider: 'custom',
        endpoint,
        apiKey: deepseekKey,
        model: env.DEEPSEEK_MODEL?.trim() || 'deepseek-chat',
      },
    };
  }

  const mistralKey = env.MISTRAL_API_KEY?.trim();
  if (mistralKey) {
    const endpoint = 'https://api.mistral.ai/v1';
    return {
      gatewayUrl: endpoint,
      apiKey: mistralKey,
      timeoutMs,
      privacy,
      cacheDir,
      cacheTtlMs,
      directCustom: {
        provider: 'custom',
        endpoint,
        apiKey: mistralKey,
        model: env.MISTRAL_MODEL?.trim() || 'mistral-small-latest',
      },
    };
  }

  const cerebrasKey = env.CEREBRAS_API_KEY?.trim();
  if (cerebrasKey) {
    const endpoint = 'https://api.cerebras.ai/v1';
    return {
      gatewayUrl: endpoint,
      apiKey: cerebrasKey,
      timeoutMs,
      privacy,
      cacheDir,
      cacheTtlMs,
      directCustom: {
        provider: 'custom',
        endpoint,
        apiKey: cerebrasKey,
        model: env.CEREBRAS_MODEL?.trim() || 'gpt-oss-120b',
      },
    };
  }

  const huggingFaceKey = env.HUGGINGFACE_API_KEY?.trim();
  if (huggingFaceKey) {
    const endpoint = 'https://router.huggingface.co/v1';
    return {
      gatewayUrl: endpoint,
      apiKey: huggingFaceKey,
      timeoutMs,
      privacy,
      cacheDir,
      cacheTtlMs,
      directCustom: {
        provider: 'custom',
        endpoint,
        apiKey: huggingFaceKey,
        model: env.HUGGINGFACE_MODEL?.trim() || 'Qwen/Qwen3-8B',
      },
    };
  }

  const openAIKey = (env.OPENAI_API_KEY || env.AGNES_API_KEY)?.trim();
  if (openAIKey) {
    const endpoint = normalizeEndpointBase(env.OPENAI_BASE_URL) || PROVIDER_DEFAULTS.custom.endpoint;
    return {
      gatewayUrl: endpoint,
      apiKey: openAIKey,
      timeoutMs,
      privacy,
      cacheDir,
      cacheTtlMs,
      directCustom: {
        provider: 'custom',
        endpoint,
        apiKey: openAIKey,
        model: env.OPENAI_MODEL?.trim() || PROVIDER_DEFAULTS.custom.defaultModel,
      },
    };
  }

  return null;
}

export type LLMErrorCode =
  | 'AI_NOT_CONFIGURED'
  | 'AI_AUTH'
  | 'AI_RATE_LIMIT'
  | 'AI_TIMEOUT'
  | 'AI_UNAVAILABLE'
  | 'AI_BAD_RESPONSE';

export class LLMError extends Error {
  public readonly httpStatus: number;
  public readonly status: number;
  public readonly retryAfterSeconds?: number;

  constructor(
    public readonly code: LLMErrorCode,
    httpStatusOrMessage: number | string,
    messageOrHttpStatus?: string | number,
    retryAfterSeconds?: number,
  ) {
    const resolvedStatus =
      typeof httpStatusOrMessage === 'number'
        ? httpStatusOrMessage
        : typeof messageOrHttpStatus === 'number'
          ? messageOrHttpStatus
          : 502;
    const resolvedMessage =
      typeof httpStatusOrMessage === 'string'
        ? httpStatusOrMessage
        : typeof messageOrHttpStatus === 'string'
          ? messageOrHttpStatus
          : String(code);
    super(resolvedMessage);
    this.httpStatus = resolvedStatus;
    this.status = resolvedStatus;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface LLMRequest {
  taskType: TaskType;
  prompt: string;
  system?: string;
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
  cacheKey?: string;
}

export interface LLMResult {
  text: string;
  model: string;
  cached: boolean;
  provider?: string;
}

const MAX_RETRIES = 2;
const RECOVERED_MODEL_TTL_MS = 15 * 60_000;
const recoveredWorkspaceModelCache = new Map<string, { model: string; expiresAt: number }>();

function recoveredModelCacheKey(endpoint: string, apiKey: string, model: string): string {
  const keyHash = crypto.createHash('sha256').update(apiKey || '').digest('hex').slice(0, 12);
  return `${normalizeEndpointBase(endpoint).toLowerCase()}|${keyHash}|${model.trim().toLowerCase()}`;
}

function getRecoveredWorkspaceModel(endpoint: string, apiKey: string, model: string): string | null {
  const key = recoveredModelCacheKey(endpoint, apiKey, model);
  const hit = recoveredWorkspaceModelCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    recoveredWorkspaceModelCache.delete(key);
    return null;
  }
  return hit.model;
}

function setRecoveredWorkspaceModel(endpoint: string, apiKey: string, failedModel: string, workingModel: string): void {
  if (!workingModel || workingModel === failedModel) return;
  const key = recoveredModelCacheKey(endpoint, apiKey, failedModel);
  recoveredWorkspaceModelCache.set(key, {
    model: workingModel,
    expiresAt: Date.now() + RECOVERED_MODEL_TTL_MS,
  });
}

export async function callLLM(
  req: LLMRequest,
  cfg: LLMConfig | null,
  fetchImpl: typeof fetch = fetch,
  customLLM?: CustomLLMInput | null,
): Promise<LLMResult> {
  const rawNormalizedCustom = normalizeCustomLLM(customLLM) ?? normalizeCustomLLM(cfg?.directCustom);
  const cachedRecoveredModel = rawNormalizedCustom
    ? getRecoveredWorkspaceModel(rawNormalizedCustom.endpoint, rawNormalizedCustom.apiKey, rawNormalizedCustom.model)
    : null;
  const normalizedCustom = rawNormalizedCustom
    ? cachedRecoveredModel
      ? { ...rawNormalizedCustom, model: cachedRecoveredModel }
      : rawNormalizedCustom
    : null;
  const useCustom = Boolean(normalizedCustom);

  if (!useCustom && !cfg) {
    throw new LLMError(
      'AI_NOT_CONFIGURED',
      503,
      'کلید هوش مصنوعی تنظیم نشده است. از بخش «تنظیمات ⬅ اتصال هوش مصنوعی» کلید رایگان (OpenRouter / Groq / Gemini) خود را وارد کنید یا GEMINI_API_KEY / KONKRED_API_KEY را در سرور تنظیم کنید.',
    );
  }

  const effectiveTimeout = cfg?.timeoutMs || 120_000;
  const effectiveCacheDir = cfg?.cacheDir === undefined ? path.join('data', 'ai-cache') : cfg.cacheDir;
  const effectiveCacheTtl = cfg?.cacheTtlMs ?? 1440 * 60_000;

  const modelCacheSalt = normalizedCustom ? `${normalizedCustom.provider}:${normalizedCustom.model}` : 'gateway';
  const cached = req.cacheKey ? readCache(effectiveCacheDir, `${modelCacheSalt}:${req.cacheKey}`, effectiveCacheTtl) : null;
  if (cached) return { ...cached, cached: true, provider: normalizedCustom?.provider ?? 'gateway' };

  // Google Gemini Native API path
  if (normalizedCustom && normalizedCustom.provider === 'gemini') {
    const result = await callGeminiNative(req, normalizedCustom, effectiveTimeout, fetchImpl);
    if (req.cacheKey) writeCache(effectiveCacheDir, `${modelCacheSalt}:${req.cacheKey}`, result);
    return { ...result, cached: false, provider: 'gemini' };
  }

  const isOpenRouter = Boolean(normalizedCustom && normalizedCustom.provider === 'openrouter');
  let url: string;
  let headers: Record<string, string>;

  if (normalizedCustom) {
    const base = normalizeEndpointBase(normalizedCustom.endpoint);
    url = `${base}/chat/completions`;
    headers = {
      'content-type': 'application/json',
    };
    if (normalizedCustom.apiKey && normalizedCustom.apiKey !== 'no-key' && normalizedCustom.apiKey !== 'ollama') {
      headers.authorization = `Bearer ${normalizedCustom.apiKey}`;
    }
    if (isOpenRouter) {
      headers['HTTP-Referer'] = 'https://konklancer.local';
      headers['X-Title'] = 'KonkLancer Studio';
    }
  } else {
    url = `${cfg!.gatewayUrl}/api/v1/ai/run`;
    headers = {
      'content-type': 'application/json',
      authorization: `Bearer ${cfg!.apiKey}`,
    };
  }

  const messages = [
    ...(req.system ? [{ role: 'system', content: req.system }] : []),
    { role: 'user', content: req.prompt },
  ];

  // Candidate models: for OpenRouter free requests and Groq, provide automatic fallback free models.
  const primaryModel = normalizedCustom?.model || 'meta-llama/llama-3.3-70b-instruct:free';
  const modelCandidates =
    isOpenRouter && (primaryModel.endsWith(':free') || primaryModel === 'openrouter/free')
      ? Array.from(
          new Set([
            primaryModel,
            'openrouter/free',
            'meta-llama/llama-3.3-70b-instruct:free',
            'deepseek/deepseek-r1:free',
            'deepseek/deepseek-chat:free',
            'qwen/qwen3-coder:free',
            'qwen/qwen-2.5-coder-32b-instruct:free',
            'mistralai/mistral-small-24b-instruct-2501:free',
          ]),
        )
      : normalizedCustom?.provider === 'groq'
        ? Array.from(
            new Set([
              primaryModel,
              'llama-3.3-70b-versatile',
              'qwen/qwen3-32b',
              'deepseek-r1-distill-llama-70b',
              'llama-3.1-8b-instant',
            ]),
          )
        : [primaryModel];

  let lastError: LLMError | null = null;
  let didDiscoverModels = false;
  const triedModels = new Set<string>();
  const discoveredHint: string[] = [];

  for (let mIdx = 0; mIdx < modelCandidates.length; mIdx++) {
    const candidateModel = modelCandidates[mIdx];
    triedModels.add(candidateModel);
    const isLastCandidate = mIdx === modelCandidates.length - 1;

    // Reasoning/free models need enough token headroom to emit final content after chain-of-thought.
    const isReasoningModel = /r1|reason|qwq|o1|o3|thinking/i.test(candidateModel);
    const safeMaxTokens = normalizedCustom
      ? Math.max(req.maxTokens ?? 2048, isReasoningModel ? 4096 : 512)
      : req.maxTokens;

    const sendJsonFormat =
      Boolean(req.json) && !shouldSkipResponseFormat(candidateModel, normalizedCustom?.provider);
    const body: Record<string, unknown> = normalizedCustom
      ? {
          model: candidateModel,
          messages,
          temperature: req.temperature ?? 0.3,
          ...(safeMaxTokens ? { max_tokens: safeMaxTokens } : {}),
          ...(sendJsonFormat ? { response_format: { type: 'json_object' } } : {}),
        }
      : {
          taskType: req.taskType,
          privacy: cfg!.privacy,
          messages,
          temperature: req.temperature ?? 0.3,
          ...(req.maxTokens ? { max_tokens: req.maxTokens } : {}),
          ...(req.json ? { response_format: { type: 'json_object' } } : {}),
        };

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      let res: Response;
      try {
        res = await fetchImpl(url, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(effectiveTimeout),
        });
      } catch (e: any) {
        const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
        if (!timedOut && attempt < MAX_RETRIES) {
          await sleep(backoffMs(attempt));
          continue;
        }
        if (!isLastCandidate) break; // try next candidate model
        throw new LLMError(
          timedOut ? 'AI_TIMEOUT' : 'AI_UNAVAILABLE',
          504,
          timedOut ? `پاسخ هوش مصنوعی بیش از ${effectiveTimeout}ms طول کشید.` : `ارتباط با سرور هوش مصنوعی برقرار نشد (${e?.message || e}).`,
        );
      }

      if (res.status === 401 || res.status === 403) {
        const errTxt = await safeErrorMessage(res);
        const modelDenied =
          Boolean(normalizedCustom) &&
          normalizedCustom?.provider !== 'gemini' &&
          res.status === 403 &&
          isModelAccessDenied(errTxt);

        if (modelDenied) {
          if (!didDiscoverModels && normalizedCustom) {
            didDiscoverModels = true;
            try {
              const discovered = await scanModels(normalizedCustom, fetchImpl);
              if (discovered.success && discovered.models.length > 0) {
                const extras = discovered.models
                  .map((m) => m.id)
                  .filter((id) => id && !triedModels.has(id) && !modelCandidates.includes(id) && isLikelyChatModel(id))
                  .slice(0, 5);
                discoveredHint.push(...extras);
                modelCandidates.push(...extras);
              }
            } catch {
              // ignore discovery failure and surface clear error below
            }
          }
          const hint = discoveredHint.length
            ? ` مدل‌های مجاز کشف‌شده: ${discoveredHint.slice(0, 4).join(', ')}.`
            : '';
          lastError = new LLMError(
            'AI_AUTH',
            502,
            `مدل «${candidateModel}» برای این Workspace مجاز نیست (HTTP 403)${errTxt ? `: ${errTxt}` : ''}.${hint}`,
          );
          if (mIdx < modelCandidates.length - 1) break;
          throw lastError;
        }

        throw new LLMError(
          'AI_AUTH',
          502,
          `کلید API هوش مصنوعی رد شد (HTTP ${res.status})${errTxt ? `: ${errTxt}` : ''}. کلید خود را بررسی کنید.`,
        );
      }

      if (res.status === 400) {
        const errTxt = await safeErrorMessage(res);
        // Automatic recovery if upstream rejects response_format (incl. Anthropic output_config.format.schema)
        if (body.response_format && isJsonFormatError(errTxt)) {
          delete body.response_format;
          continue;
        }
        lastError = new LLMError('AI_UNAVAILABLE', 502, `خطای پارامتر مدل (${candidateModel}): ${errTxt}`);
        if (!isLastCandidate) break;
        throw lastError;
      }

      if (res.status === 429) {
        const retryAfter = Number(res.headers?.get?.('retry-after')) || undefined;
        if (attempt < 1 && isLastCandidate) {
          await sleep((retryAfter ? Math.min(retryAfter, 3) : 1) * 1000);
          continue;
        }
        const errTxt = await safeErrorMessage(res);
        lastError = new LLMError(
          'AI_RATE_LIMIT',
          429,
          `سقف درخواست مدل (${candidateModel}) پر شده است.${errTxt ? ` (${errTxt})` : ''}`,
          retryAfter,
        );
        if (!isLastCandidate) break; // seamless failover to next candidate model
        throw lastError;
      }

      if (res.status === 404 && !isLastCandidate) {
        lastError = new LLMError('AI_UNAVAILABLE', 502, `مدل ${candidateModel} در دسترس نیست (HTTP 404).`);
        break;
      }

      if (res.status >= 500) {
        if (attempt < MAX_RETRIES) {
          await sleep(backoffMs(attempt));
          continue;
        }
        const detail = await safeErrorMessage(res);
        lastError = new LLMError('AI_UNAVAILABLE', 502, `سرور هوش مصنوعی خطای ${res.status} برگرداند.${detail ? ` (${detail})` : ''}`);
        if (!isLastCandidate) break;
        throw lastError;
      }

      if (!res.ok) {
        const detail = await safeErrorMessage(res);
        lastError = new LLMError(
          'AI_UNAVAILABLE',
          502,
          `پاسخ غیرمنتظره (${res.status}) از سرور هوش مصنوعی.${detail ? ` جزئیات: ${detail}` : ''}`,
        );
        if (!isLastCandidate) break;
        throw lastError;
      }

      let data: any;
      try {
        data = await res.json();
      } catch {
        throw new LLMError('AI_BAD_RESPONSE', 502, 'پاسخ JSON معتبر نبود.');
      }

      const model: string = data?.model || candidateModel || 'unknown';
      if (!normalizedCustom && model.startsWith('mock:')) {
        throw new LLMError(
          'AI_UNAVAILABLE',
          503,
          'درگاه Konkred به شبیه‌ساز آفلاین (mock) افتاده است؛ خروجی واقعی نیست و نمایش داده نمی‌شود.',
        );
      }

      const rawMsg = data?.choices?.[0]?.message;
      let text: string | undefined =
        typeof rawMsg?.content === 'string' && rawMsg.content.trim()
          ? rawMsg.content
          : Array.isArray(rawMsg?.content)
            ? rawMsg.content
                .map((part: any) => (typeof part === 'string' ? part : part?.text || ''))
                .join('')
            : undefined;

      // Fallback if a reasoning model placed plain answer in reasoning field when max_tokens clipped early
      if ((!text || !text.trim()) && typeof rawMsg?.reasoning === 'string' && rawMsg.reasoning.trim() && !req.json) {
        text = rawMsg.reasoning.trim();
      }

      if (text) {
        text = stripReasoningBlocks(text);
      }

      if (!text || !text.trim()) {
        lastError = new LLMError('AI_BAD_RESPONSE', 502, `پاسخ متنی مدل (${model}) خالی بود.`);
        if (!isLastCandidate) break;
        throw lastError;
      }

      if (normalizedCustom && rawNormalizedCustom && didDiscoverModels && model !== rawNormalizedCustom.model) {
        setRecoveredWorkspaceModel(rawNormalizedCustom.endpoint, rawNormalizedCustom.apiKey, rawNormalizedCustom.model, model);
      }
      if (req.cacheKey) writeCache(effectiveCacheDir, `${modelCacheSalt}:${req.cacheKey}`, { text, model });
      return { text, model, cached: false, provider: normalizedCustom?.provider ?? 'gateway' };
    }
  }

  throw lastError ?? new LLMError('AI_UNAVAILABLE', 502, 'پاسخی از سرویس هوش مصنوعی دریافت نشد.');
}

function shouldSkipResponseFormat(modelId: string, provider?: string): boolean {
  const lower = (modelId || '').toLowerCase();
  if (lower.endsWith(':free') || lower === 'openrouter/free') return true;
  if (lower.includes('claude') || lower.includes('anthropic')) return true;
  if (provider === 'arena' && lower === 'arena-auto') return true;
  return false;
}

function isJsonFormatError(detail: string): boolean {
  if (!detail) return false;
  return /response_format|output_config|additionalproperties|json_object|json_schema|structured|schema|format|json|support/i.test(
    detail,
  );
}

function isModelAccessDenied(detail: string): boolean {
  if (!detail) return false;
  return /model\s+(not\s+allowed|not\s+found|is\s+not\s+available|does\s+not\s+exist|access|disabled|restricted|forbidden)|not\s+allowed\s+for\s+this\s+workspace|does\s+not\s+have\s+access\s+to\s+model|model_not_found|permission.*model/i.test(
    detail,
  );
}

function isLikelyChatModel(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  return !/(^|[-_/])(whisper|embed|embedding|embeddings|tts|speech|audio|realtime|transcribe|image|imagen|dall-e|moderation|rerank|guard|vision-only|flux|sdxl|veo|sora)([-_/]|$)/i.test(
    lower,
  );
}

async function safeErrorMessage(res: Response): Promise<string> {
  try {
    const raw = await res.text();
    try {
      const parsed = JSON.parse(raw);
      return parsed?.error?.message || parsed?.message || raw.slice(0, 180);
    } catch {
      return raw.slice(0, 180);
    }
  } catch {
    return '';
  }
}

export interface DiscoveredModel {
  id: string;
  name: string;
  isFree: boolean;
  contextLength?: number;
  description?: string;
}

export async function scanModels(
  custom: CustomLLMInput,
  fetchImpl: typeof fetch = fetch,
): Promise<{ success: boolean; models: DiscoveredModel[]; defaultModel?: string; detectedProvider?: string; endpoint?: string; error?: string }> {
  const normalized = normalizeCustomLLM(custom);
  if (!normalized) {
    return { success: false, models: [], error: 'کلید API وارد نشده است.' };
  }

  const { provider, endpoint, apiKey } = normalized;

  try {
    // 1. Google Gemini Native Models Scan
    if (provider === 'gemini') {
      const geminiBase = normalizeEndpointBase(endpoint) || PROVIDER_DEFAULTS.gemini.endpoint;
      const url = `${geminiBase}/models?key=${encodeURIComponent(apiKey)}`;
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) {
        const err = await safeErrorMessage(res);
        return { success: false, models: [], error: `خطا در احراز هویت Gemini (${res.status}): ${err}` };
      }
      const data: any = await res.json();
      const rawModels: any[] = data?.models || [];
      const models: DiscoveredModel[] = rawModels
        .filter(
          (m) =>
            Array.isArray(m.supportedGenerationMethods) &&
            m.supportedGenerationMethods.includes('generateContent') &&
            !isRetiredGeminiModel(String(m.name || '')),
        )
        .map((m) => {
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
        .sort((a, b) => Number(b.isFree) - Number(a.isFree));

      const preferred =
        models.find((m) => m.id === 'gemini-4-hydrogen') ||
        models.find((m) => m.id === 'gemini-3.5-flash-lite') ||
        models.find((m) => m.isFree) ||
        models[0];

      return {
        success: true,
        models,
        defaultModel: preferred?.id || PROVIDER_DEFAULTS.gemini.defaultModel,
        detectedProvider: provider,
        endpoint: geminiBase,
      };
    }

    // 2. OpenRouter Models Scan (detect `:free` and pricing === "0")
    if (provider === 'openrouter') {
      const orHeaders: Record<string, string> = {
        'HTTP-Referer': 'https://konklancer.local',
        'X-Title': 'KonkLancer Studio',
      };
      if (apiKey && apiKey !== 'no-key' && apiKey !== 'ollama') {
        orHeaders.Authorization = `Bearer ${apiKey}`;
      }
      const res = await fetchImpl(`${endpoint}/models`, {
        headers: orHeaders,
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        const err = await safeErrorMessage(res);
        return { success: false, models: [], error: `خطا از OpenRouter (${res.status}): ${err}` };
      }
      const data: any = await res.json();
      const rawModels: any[] = data?.data || [];
      const models: DiscoveredModel[] = rawModels
        .map((m) => {
          const promptPrice = String(m?.pricing?.prompt ?? '1');
          const completionPrice = String(m?.pricing?.completion ?? '1');
          const isFree =
            (promptPrice === '0' && completionPrice === '0') ||
            String(m.id).endsWith(':free') ||
            String(m.id) === 'openrouter/free';
          return {
            id: m.id,
            name: `${m.name || m.id}${isFree ? ' [رایگان / Free]' : ''}`,
            isFree,
            contextLength: m.context_length,
            description: m.description,
          };
        })
        .sort((a, b) => {
          if (a.isFree !== b.isFree) return Number(b.isFree) - Number(a.isFree);
          return a.name.localeCompare(b.name);
        });

      const preferred =
        models.find((m) => m.isFree && m.id.includes('llama-3.3-70b')) ||
        models.find((m) => m.isFree && m.id.includes('qwen')) ||
        models.find((m) => m.isFree && m.id.includes('gemini')) ||
        models.find((m) => m.isFree) ||
        models[0];

      return {
        success: true,
        models,
        defaultModel: preferred?.id,
        detectedProvider: provider,
        endpoint,
      };
    }

    // 3. Groq / Arena / OpenAI / Compatible Endpoint Scan
    const scanHeaders: Record<string, string> = {};
    if (apiKey && apiKey !== 'no-key' && apiKey !== 'ollama') {
      scanHeaders.Authorization = `Bearer ${apiKey}`;
    }
    const res = await fetchImpl(`${endpoint}/models`, {
      headers: scanHeaders,
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const err = await safeErrorMessage(res);
      return { success: false, models: [], error: `خطا در اسکن مدل‌ها (${res.status}): ${err}` };
    }
    const data: any = await res.json();
    const rawModels: any[] = data?.data || (Array.isArray(data) ? data : []);
    const isGroq = provider === 'groq';
    const isArena = provider === 'arena';
    const models: DiscoveredModel[] = rawModels
      .map((m) => {
        const id = typeof m === 'string' ? m : m?.id || m?.name || '';
        return {
          id,
          name: `${id}${isGroq ? ' [رایگان در پلن Groq / Free Tier]' : ''}`,
          isFree: isGroq,
          contextLength: m?.context_window || m?.context_length,
        };
      })
      .filter((m) => Boolean(m.id));

    const preferred =
      (isArena ? models.find((m) => m.id === 'arena-auto') : undefined) ||
      models.find((m) => m.id.includes('llama-3.3-70b')) ||
      models.find((m) => m.id.includes('gpt-4o-mini')) ||
      models[0];

    return {
      success: true,
      models,
      defaultModel: preferred?.id,
      detectedProvider: provider,
      endpoint,
    };
  } catch (e: any) {
    return {
      success: false,
      models: [],
      error: `عدم برقراری ارتباط با Endpoint: ${e?.message || e}`,
    };
  }
}

function extractGeminiSdkError(err: unknown): { status?: number; message: string } {
  const anyErr = err as any;
  let status: number | undefined =
    typeof anyErr?.status === 'number'
      ? anyErr.status
      : typeof anyErr?.statusCode === 'number'
        ? anyErr.statusCode
        : undefined;
  let message = anyErr?.message ? String(anyErr.message) : String(err || '');

  if (message.startsWith('{')) {
    try {
      const parsed = JSON.parse(message);
      status = status ?? (typeof parsed?.error?.code === 'number' ? parsed.error.code : undefined);
      message = parsed?.error?.message || parsed?.message || message;
    } catch {
      /* keep raw */
    }
  }
  if (!status) {
    const codeMatch = message.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
    if (codeMatch) status = Number(codeMatch[1]);
  }
  return { status, message };
}

function extractInteractionText(interaction: any): string {
  if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const steps: any[] = Array.isArray(interaction?.steps) ? interaction.steps : [];
  const chunks: string[] = [];
  for (const step of steps) {
    if (step?.type !== 'model_output') continue;
    const content = Array.isArray(step?.content) ? step.content : [];
    for (const block of content) {
      if (block?.type === 'text' && typeof block?.text === 'string') {
        chunks.push(block.text);
      }
    }
  }
  return chunks.join('').trim();
}

async function callGeminiNative(
  req: LLMRequest,
  custom: Required<CustomLLMInput>,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<{ text: string; model: string }> {
  const primaryModel = normalizeGeminiModelId(custom.model);
  const geminiBase = normalizeEndpointBase(custom.endpoint) || PROVIDER_DEFAULTS.gemini.endpoint;
  const geminiCandidates = Array.from(
    new Set([primaryModel, 'gemini-4-hydrogen', 'gemini-3.5-flash-lite']),
  );

  const isCustomProxy =
    Boolean(geminiBase) &&
    !geminiBase.startsWith('https://generativelanguage.googleapis.com');

  const ai =
    fetchImpl === fetch
      ? new GoogleGenAI({
          apiKey: custom.apiKey,
          httpOptions: {
            headers: { 'User-Agent': 'aistudio-build' },
            timeout: timeoutMs,
            ...(isCustomProxy ? { baseUrl: geminiBase.replace(/\/v1(beta)?$/, '') } : {}),
          },
        })
      : null;

  let lastError: LLMError | null = null;

  for (let mIdx = 0; mIdx < geminiCandidates.length; mIdx++) {
    const modelName = geminiCandidates[mIdx];
    const isLast = mIdx === geminiCandidates.length - 1;
    let useJsonFormat = Boolean(req.json);

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      const generationConfig: Record<string, unknown> = {};
      if (modelName === 'gemini-4-hydrogen' && (req.maxTokens ?? 2048) <= 256) {
        generationConfig.thinking_level = 'low';
      }

      const interactionParams: Record<string, unknown> = {
        model: modelName,
        input: req.prompt,
        ...(req.system ? { system_instruction: req.system } : {}),
        ...(useJsonFormat
          ? { response_format: { type: 'text', mime_type: 'application/json' } }
          : {}),
        ...(Object.keys(generationConfig).length > 0 ? { generation_config: generationConfig } : {}),
        store: false,
      };

      let interaction: any;
      if (ai) {
        try {
          interaction = await ai.interactions.create(interactionParams as any);
        } catch (err: any) {
          const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
          if (timedOut) {
            if (!isLast) break;
            throw new LLMError('AI_TIMEOUT', 504, `پاسخ Gemini بیش از ${timeoutMs}ms طول کشید.`);
          }

          const { status, message } = extractGeminiSdkError(err);
          const lowerMsg = message.toLowerCase();

          if (
            status === 400 &&
            useJsonFormat &&
            (lowerMsg.includes('response_format') || lowerMsg.includes('json'))
          ) {
            useJsonFormat = false;
            continue;
          }

          if (
            status === 401 ||
            status === 403 ||
            lowerMsg.includes('api_key_invalid') ||
            lowerMsg.includes('api key not valid') ||
            lowerMsg.includes('permission_denied')
          ) {
            throw new LLMError('AI_AUTH', 502, `کلید API گوگل Gemini نامعتبر است یا دسترسی ندارد: ${message}`);
          }

          if (status === 429 || lowerMsg.includes('resource_exhausted')) {
            if (attempt < 1 && isLast) {
              await sleep(1000);
              continue;
            }
            lastError = new LLMError('AI_RATE_LIMIT', 429, `سقف رایگان Gemini (${modelName}) موقتاً پر شده است.`);
            if (!isLast) break;
            throw lastError;
          }

          if (status !== undefined && status >= 500 && attempt < MAX_RETRIES) {
            await sleep(backoffMs(attempt));
            continue;
          }

          lastError = new LLMError('AI_UNAVAILABLE', 502, `خطای Gemini (${status ?? 'SDK'}): ${message}`);
          if (!isLast) break;
          throw lastError;
        }
      } else {
        // Test / custom fetch injection path using Interactions API HTTP wire format
        const interactionsBase = isCustomProxy
          ? geminiBase
          : 'https://generativelanguage.googleapis.com/v1beta';
        const url = `${interactionsBase}/interactions`;

        let res: Response;
        try {
          res = await fetchImpl(url, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-goog-api-key': custom.apiKey,
              'User-Agent': 'aistudio-build',
            },
            body: JSON.stringify(interactionParams),
            signal: AbortSignal.timeout(timeoutMs),
          });
        } catch (e: any) {
          const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
          if (!timedOut && attempt < MAX_RETRIES) {
            await sleep(backoffMs(attempt));
            continue;
          }
          if (!isLast) break;
          throw new LLMError(
            timedOut ? 'AI_TIMEOUT' : 'AI_UNAVAILABLE',
            504,
            timedOut ? `پاسخ Gemini بیش از ${timeoutMs}ms طول کشید.` : `عدم ارتباط با Gemini (${e?.message || e}).`,
          );
        }

        if (res.status === 401 || res.status === 403 || res.status === 400) {
          const errTxt = await safeErrorMessage(res);
          if (
            res.status === 400 &&
            useJsonFormat &&
            (errTxt.toLowerCase().includes('response_format') || errTxt.toLowerCase().includes('json'))
          ) {
            useJsonFormat = false;
            continue;
          }
          if (res.status === 400 && !errTxt.toLowerCase().includes('api key')) {
            lastError = new LLMError('AI_UNAVAILABLE', 502, `خطای پارامتر Gemini (${modelName}): ${errTxt}`);
            if (!isLast) break;
            throw lastError;
          }
          throw new LLMError('AI_AUTH', 502, `کلید API گوگل Gemini نامعتبر است یا دسترسی ندارد: ${errTxt}`);
        }

        if (res.status === 429) {
          if (attempt < 1 && isLast) {
            await sleep(1000);
            continue;
          }
          lastError = new LLMError('AI_RATE_LIMIT', 429, `سقف رایگان Gemini (${modelName}) موقتاً پر شده است.`);
          if (!isLast) break;
          throw lastError;
        }

        if (res.status >= 500 && attempt < MAX_RETRIES) {
          await sleep(backoffMs(attempt));
          continue;
        }

        if (!res.ok) {
          const errTxt = await safeErrorMessage(res);
          lastError = new LLMError('AI_UNAVAILABLE', 502, `خطای Gemini (${res.status}): ${errTxt}`);
          if (!isLast) break;
          throw lastError;
        }

        interaction = await res.json();
      }

      const text = extractInteractionText(interaction);
      if (!text) {
        const statusLabel = interaction?.status ? ` (${interaction.status})` : '';
        lastError = new LLMError(
          'AI_BAD_RESPONSE',
          502,
          `Gemini پاسخ متنی خالی برگرداند${statusLabel}.`,
        );
        if (!isLast) break;
        throw lastError;
      }

      return { text, model: modelName };
    }
  }

  throw lastError ?? new LLMError('AI_UNAVAILABLE', 502, 'پاسخی از Gemini دریافت نشد.');
}

// Models frequently wrap JSON in ```json fences or <think> blocks.
export function parseJsonLoose<T = any>(raw: string): T | null {
  return parseJsonLooseShared<T>(raw);
}

export interface DiagnosticStepReport {
  id: 'url' | 'models' | 'chat' | 'json';
  title: string;
  status: 'pass' | 'warn' | 'fail' | 'skipped';
  latencyMs: number;
  httpStatus?: number;
  summary: string;
  detail?: string;
}

export interface EndpointDiagnosticReport {
  ok: boolean;
  transport: 'server_relay';
  detectedProvider: string;
  resolvedEndpoint: string;
  resolvedModel: string;
  totalLatencyMs: number;
  discoveredModelsCount: number;
  freeModelsCount: number;
  sampleModels: DiscoveredModel[];
  replyPreview?: string;
  diagnosisCode:
    | 'HEALTHY'
    | 'PARTIAL_NO_JSON_MODE'
    | 'AUTH_ERROR'
    | 'MODEL_NOT_FOUND'
    | 'RATE_LIMITED'
    | 'TIMEOUT'
    | 'NETWORK_ERROR'
    | 'BAD_ENDPOINT';
  diagnosisSummary: string;
  remediation: string[];
  steps: DiagnosticStepReport[];
}

export async function runEndpointDiagnosticServer(
  input: {
    endpoint: string;
    apiKey?: string;
    model?: string;
    provider?: string;
    runChatTest?: boolean;
    runJsonTest?: boolean;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<EndpointDiagnosticReport> {
  const totalStart = Date.now();
  const steps: DiagnosticStepReport[] = [];
  const rawEndpoint = normalizeEndpointBase(input.endpoint);
  const detectedProvider = detectProviderFromKeyOrEndpoint(input.provider, rawEndpoint, input.apiKey);
  const defaults = PROVIDER_DEFAULTS[detectedProvider] || PROVIDER_DEFAULTS.custom;
  const resolvedEndpoint = rawEndpoint || defaults.endpoint;
  const apiKey = (input.apiKey || '').trim();

  steps.push({
    id: 'url',
    title: 'اعتبارسنجی آدرس و پروتکل',
    status: 'pass',
    latencyMs: 0,
    summary: `پروتکل ${detectedProvider} شناسایی شد (${resolvedEndpoint})`,
  });

  let sampleModels: DiscoveredModel[] = [];
  let discoveredModelsCount = 0;
  let freeModelsCount = 0;
  let resolvedModel =
    detectedProvider === 'gemini'
      ? input.model
        ? normalizeGeminiModelId(input.model)
        : defaults.defaultModel
      : sanitizeModelId(input.model) || defaults.defaultModel;

  // Step 2: /models discovery
  const modelsStart = Date.now();
  try {
    if (detectedProvider === 'gemini') {
      const url = apiKey
        ? `${resolvedEndpoint}/models?key=${encodeURIComponent(apiKey)}`
        : `${resolvedEndpoint}/models`;
      const mRes = await fetchImpl(url, { signal: AbortSignal.timeout(12_000) });
      const latencyMs = Date.now() - modelsStart;
      if (!mRes.ok) {
        const errTxt = await safeErrorMessage(mRes);
        steps.push({
          id: 'models',
          title: 'دسترسی‌پذیری و احراز هویت (/models)',
          status: mRes.status === 401 || mRes.status === 403 ? 'fail' : 'warn',
          latencyMs,
          httpStatus: mRes.status,
          summary: `HTTP ${mRes.status} هنگام خواندن لیست مدل‌ها`,
          detail: errTxt,
        });
        if (mRes.status === 401 || mRes.status === 403) {
          return {
            ok: false,
            transport: 'server_relay',
            detectedProvider,
            resolvedEndpoint,
            resolvedModel,
            totalLatencyMs: Date.now() - totalStart,
            discoveredModelsCount: 0,
            freeModelsCount: 0,
            sampleModels: [],
            diagnosisCode: 'AUTH_ERROR',
            diagnosisSummary: 'کلید API یا دسترسی احراز هویت از سمت سرور رد شد.',
            remediation: [
              'صحت کلید Gemini API و فعال بودن Generative Language API را بررسی کنید.',
              'اطمینان حاصل کنید کلید فضای خالی اضافه یا محدودیت IP ندارد.',
            ],
            steps,
          };
        }
      } else {
        const data: any = await mRes.json();
        const rawModels: any[] = data?.models || [];
        sampleModels = rawModels
          .filter(
            (m) =>
              Array.isArray(m.supportedGenerationMethods) &&
              m.supportedGenerationMethods.includes('generateContent') &&
              !isRetiredGeminiModel(String(m.name || '')),
          )
          .map((m) => {
            const id = String(m.name || '').replace(/^models\//, '');
            const isFree = id.includes('flash') || id.includes('lite') || id.includes('hydrogen') || id.includes('gemma');
            return { id, name: `${m.displayName || id}${isFree ? ' [Free]' : ''}`, isFree, contextLength: m.inputTokenLimit };
          });
        discoveredModelsCount = sampleModels.length;
        freeModelsCount = sampleModels.filter((m) => m.isFree).length;
        if (!input.model && sampleModels.length > 0) {
          resolvedModel =
            (sampleModels.find((m) => m.id === 'gemini-4-hydrogen') ||
              sampleModels.find((m) => m.id === 'gemini-3.5-flash-lite') ||
              sampleModels.find((m) => m.isFree) ||
              sampleModels[0]).id;
        }
        steps.push({
          id: 'models',
          title: 'دسترسی‌پذیری و احراز هویت (/models)',
          status: 'pass',
          latencyMs,
          httpStatus: mRes.status,
          summary: `${discoveredModelsCount} مدل شناسایی شد (${freeModelsCount} رایگان)`,
        });
      }
    } else {
      const headers: Record<string, string> = {};
      if (apiKey && apiKey !== 'no-key' && apiKey !== 'ollama') {
        headers.Authorization = `Bearer ${apiKey}`;
      }
      const mRes = await fetchImpl(`${resolvedEndpoint}/models`, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(12_000),
      });
      const latencyMs = Date.now() - modelsStart;
      if (!mRes.ok) {
        const errTxt = await safeErrorMessage(mRes);
        const isAuth = mRes.status === 401 || mRes.status === 403;
        steps.push({
          id: 'models',
          title: 'دسترسی‌پذیری و احراز هویت (/models)',
          status: isAuth ? 'fail' : 'warn',
          latencyMs,
          httpStatus: mRes.status,
          summary: `HTTP ${mRes.status} از ${resolvedEndpoint}/models`,
          detail: errTxt || 'برخی سرورهای سفارشی مسیر /models را ارائه نمی‌دهند؛ تست Chat ادامه می‌یابد.',
        });
        if (isAuth && input.runChatTest === false) {
          return {
            ok: false,
            transport: 'server_relay',
            detectedProvider,
            resolvedEndpoint,
            resolvedModel,
            totalLatencyMs: Date.now() - totalStart,
            discoveredModelsCount: 0,
            freeModelsCount: 0,
            sampleModels: [],
            diagnosisCode: 'AUTH_ERROR',
            diagnosisSummary: 'احراز هویت با این کلید ناموفق بود.',
            remediation: ['کلید Bearer / Authorization header و اعتبار حساب را بررسی کنید.'],
            steps,
          };
        }
      } else {
        const data: any = await mRes.json();
        const rawList: any[] = data?.data || (Array.isArray(data) ? data : []);
        const isOr = detectedProvider === 'openrouter';
        const isGroq = detectedProvider === 'groq';
        sampleModels = rawList
          .map((m) => {
            const id = typeof m === 'string' ? m : m?.id || m?.name || '';
            const isFree = isOr
              ? String(m?.pricing?.prompt ?? '1') === '0' || String(id).endsWith(':free') || id === 'openrouter/free'
              : isGroq;
            return { id, name: `${m?.name || id}${isFree ? ' [Free]' : ''}`, isFree, contextLength: m?.context_length || m?.context_window };
          })
          .filter((m) => Boolean(m.id))
          .sort((a, b) => Number(b.isFree) - Number(a.isFree));
        discoveredModelsCount = sampleModels.length;
        freeModelsCount = sampleModels.filter((m) => m.isFree).length;
        if (!input.model && sampleModels.length > 0) {
          resolvedModel = (
            (detectedProvider === 'arena' ? sampleModels.find((m) => m.id === 'arena-auto') : undefined) ||
            sampleModels.find((m) => m.isFree) ||
            sampleModels[0]
          ).id;
        }
        steps.push({
          id: 'models',
          title: 'دسترسی‌پذیری و احراز هویت (/models)',
          status: 'pass',
          latencyMs,
          httpStatus: mRes.status,
          summary: `${discoveredModelsCount} مدل شناسایی شد (${freeModelsCount} رایگان)`,
        });
      }
    }
  } catch (err: any) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    steps.push({
      id: 'models',
      title: 'دسترسی‌پذیری و احراز هویت (/models)',
      status: 'fail',
      latencyMs: Date.now() - modelsStart,
      summary: timedOut ? 'وقفه زمانی (Timeout) در اتصال به Endpoint' : 'خطای شبکه در اتصال به Endpoint',
      detail: err?.message || String(err),
    });
    return {
      ok: false,
      transport: 'server_relay',
      detectedProvider,
      resolvedEndpoint,
      resolvedModel,
      totalLatencyMs: Date.now() - totalStart,
      discoveredModelsCount: 0,
      freeModelsCount: 0,
      sampleModels: [],
      diagnosisCode: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
      diagnosisSummary: timedOut ? 'سرور مقصد در زمان مجاز پاسخ نداد.' : `برقراری اتصال به ${resolvedEndpoint} ناموفق بود.`,
      remediation: [
        'آدرس Base URL (مثلاً وجود یا عدم وجود /v1) را بررسی کنید.',
        'در صورت استفاده از پروکسی یا شبکه محدود، در دسترس بودن هاست را چک کنید.',
      ],
      steps,
    };
  }

  // Step 3: Live Chat Inference
  let replyPreview = '';
  if (input.runChatTest !== false) {
    const chatStart = Date.now();
    try {
      const chatRes = await callLLM(
        {
          taskType: 'general',
          prompt: 'Reply strictly with: OK',
          maxTokens: 64,
          temperature: 0.1,
        },
        null,
        fetchImpl,
        {
          provider: detectedProvider,
          endpoint: resolvedEndpoint,
          apiKey: apiKey || 'no-key',
          model: resolvedModel,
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
      const code = err instanceof LLMError ? err.code : 'AI_UNAVAILABLE';
      const httpStatus = err instanceof LLMError ? err.httpStatus : undefined;
      steps.push({
        id: 'chat',
        title: 'تست زنده استنتاج (Chat Completion)',
        status: 'fail',
        latencyMs: Date.now() - chatStart,
        httpStatus,
        summary: err?.message || 'استنتاج ناموفق بود',
      });
      const diagnosisCode =
        code === 'AI_AUTH'
          ? 'AUTH_ERROR'
          : code === 'AI_RATE_LIMIT'
            ? 'RATE_LIMITED'
            : code === 'AI_TIMEOUT'
              ? 'TIMEOUT'
              : /404|model.*not found|does not exist/i.test(String(err?.message || ''))
                ? 'MODEL_NOT_FOUND'
                : 'NETWORK_ERROR';
      return {
        ok: false,
        transport: 'server_relay',
        detectedProvider,
        resolvedEndpoint,
        resolvedModel,
        totalLatencyMs: Date.now() - totalStart,
        discoveredModelsCount,
        freeModelsCount,
        sampleModels: sampleModels.slice(0, 25),
        diagnosisCode,
        diagnosisSummary: err?.message || 'تست استنتاج شکست خورد.',
        remediation:
          diagnosisCode === 'MODEL_NOT_FOUND' && sampleModels.length > 0
            ? [`شناسه مدل "${resolvedModel}" فعال نیست؛ یکی از مدل‌های کشف‌شده مثل "${sampleModels[0].id}" را انتخاب کنید.`]
            : ['وضعیت کلید، سهمیه یا نام مدل را بررسی کنید.'],
        steps,
      };
    }
  } else {
    steps.push({
      id: 'chat',
      title: 'تست زنده استنتاج (Chat Completion)',
      status: 'skipped',
      latencyMs: 0,
      summary: 'رد شد (غیرفعال در تنظیمات تست)',
    });
  }

  // Step 4: JSON Structured Output Check
  let jsonSupported = true;
  if (input.runJsonTest !== false && input.runChatTest !== false) {
    const jsonStart = Date.now();
    try {
      const jsonRes = await callLLM(
        {
          taskType: 'extraction',
          prompt: 'Return JSON only: {"status":"ok"}',
          json: true,
          maxTokens: 64,
          temperature: 0,
        },
        null,
        fetchImpl,
        {
          provider: detectedProvider,
          endpoint: resolvedEndpoint,
          apiKey: apiKey || 'no-key',
          model: resolvedModel,
        },
      );
      const parsed = parseJsonLoose(jsonRes.text);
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
        summary: 'حالت JSON بومی خطا داد؛ سیستم به‌صورت خودکار به حالت متنی بازیابی می‌شود.',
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
    transport: 'server_relay',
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
      ? `اتصال به ${resolvedEndpoint} (${resolvedModel}) کاملاً سالم و آماده استفاده است.`
      : 'اتصال و استنتاج سالم است؛ مدل برای JSON به پارس انعطاف‌پذیر تکیه می‌کند (پشتیبانی کامل فعال است).',
    remediation: jsonSupported ? [] : ['هیچ اقدام اجباری نیاز نیست؛ بازیابی خودکار JSON در برنامه فعال است.'],
    steps,
  };
}

function cachePath(dir: string, key: string): string {
  const hash = crypto.createHash('sha256').update(key).digest('hex').slice(0, 24);
  return path.join(dir, `${hash}.json`);
}

function readCache(dir: string | null, key: string, ttlMs: number): { text: string; model: string } | null {
  if (!dir || ttlMs <= 0) return null;
  try {
    const file = cachePath(dir, key);
    const stat = fs.statSync(file);
    if (Date.now() - stat.mtimeMs > ttlMs) return null;
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
    if (typeof parsed?.text === 'string' && typeof parsed?.model === 'string') return parsed;
  } catch {
    /* miss */
  }
  return null;
}

function writeCache(dir: string | null, key: string, value: { text: string; model: string }): void {
  if (!dir) return;
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(cachePath(dir, key), JSON.stringify(value), 'utf-8');
  } catch {
    /* cache is best-effort */
  }
}

const backoffMs = (attempt: number) => 400 * Math.pow(2, attempt);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
