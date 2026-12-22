import {
  isLLMRelayAllowedHost,
  isRequestAuthorizedByApiToken,
  resolveServerEnvKeyForHost,
} from '../../shared/llmHosts';

function inferProvider(host: string, explicit?: string): string {
  const h = host.toLowerCase();
  if (h.includes('generativelanguage.googleapis.com')) return 'gemini';
  if (h === 'api.arena.ai') return 'arena';
  if (h === 'api.groq.com') return 'groq';
  if (h === 'openrouter.ai' || h === 'api.openrouter.ai') return 'openrouter';
  if (h === 'api.openai.com') return 'openai';
  return explicit || 'custom';
}

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  let body: Record<string, any> = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch {
    return res.status(400).json({ ok: false, error: 'Invalid JSON body' });
  }

  const totalStart = Date.now();
  const rawEndpoint = String(body.endpoint || body.url || '').trim().replace(/\/+$/, '');
  const apiKeyInput = String(body.apiKey || '').trim();
  const requestedModel = String(body.model || '').trim();
  const runChatTest = body.runChatTest !== false;

  if (!rawEndpoint) {
    return res.status(400).json({
      ok: false,
      transport: 'server_relay',
      detectedProvider: String(body.provider || 'custom'),
      resolvedEndpoint: '',
      resolvedModel: requestedModel,
      totalLatencyMs: 0,
      discoveredModelsCount: 0,
      freeModelsCount: 0,
      sampleModels: [],
      diagnosisCode: 'BAD_ENDPOINT',
      diagnosisSummary: 'نشانی Endpoint خالی است.',
      remediation: ['یک آدرس کامل با https:// وارد کنید.'],
      steps: [{ id: 'url', title: 'اعتبارسنجی آدرس و پروتکل', status: 'fail', latencyMs: 0, summary: 'endpoint required' }],
    });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawEndpoint);
  } catch {
    return res.status(400).json({
      ok: false,
      transport: 'server_relay',
      detectedProvider: String(body.provider || 'custom'),
      resolvedEndpoint: rawEndpoint,
      resolvedModel: requestedModel,
      totalLatencyMs: 0,
      discoveredModelsCount: 0,
      freeModelsCount: 0,
      sampleModels: [],
      diagnosisCode: 'BAD_ENDPOINT',
      diagnosisSummary: 'فرمت URL نامعتبر است.',
      remediation: ['یک آدرس معتبر مانند https://api.deepseek.com/v1 وارد کنید.'],
      steps: [{ id: 'url', title: 'اعتبارسنجی آدرس و پروتکل', status: 'fail', latencyMs: 0, summary: 'Invalid endpoint URL' }],
    });
  }

  const host = parsed.hostname.toLowerCase();
  const detectedProvider = inferProvider(host, typeof body.provider === 'string' ? body.provider : undefined);

  if (parsed.username || parsed.password || parsed.protocol !== 'https:' || !isLLMRelayAllowedHost(host)) {
    return res.status(403).json({
      ok: false,
      ssrfBlocked: true,
      transport: 'server_relay',
      detectedProvider,
      resolvedEndpoint: rawEndpoint,
      resolvedModel: requestedModel,
      totalLatencyMs: 0,
      discoveredModelsCount: 0,
      freeModelsCount: 0,
      sampleModels: [],
      diagnosisCode: 'BAD_ENDPOINT',
      diagnosisSummary: `دامنه (${host}) در فهرست مجاز رله سرور نیست یا پروتکل آن HTTPS نیست.`,
      remediation: ['برای Endpointهای لوکال یا سفارشی خارج از لیست، حالت «اتصال مستقیم مرورگر» را انتخاب کنید.'],
      steps: [{ id: 'url', title: 'اعتبارسنجی آدرس و امنیت شبکه', status: 'fail', latencyMs: 0, summary: `Blocked: ${host}` }],
    });
  }

  const callerAuthenticated = isRequestAuthorizedByApiToken(req.headers, process.env);
  const effectiveKey = apiKeyInput || (callerAuthenticated ? resolveServerEnvKeyForHost(host, process.env) : '');
  const isGemini = host.includes('generativelanguage.googleapis.com');
  const baseEndpoint = rawEndpoint.replace(/\/chat\/completions$/i, '').replace(/\/models$/i, '');

  const steps: any[] = [
    {
      id: 'url',
      title: 'اعتبارسنجی آدرس و پروتکل',
      status: 'pass',
      latencyMs: 0,
      summary: `پروتکل ${detectedProvider} شناسایی شد (${baseEndpoint})`,
    },
  ];

  const modelsUrl = isGemini
    ? `https://generativelanguage.googleapis.com/v1beta/models${effectiveKey ? `?key=${encodeURIComponent(effectiveKey)}` : ''}`
    : `${baseEndpoint}/models`;
  const headers: Record<string, string> = {};
  if (effectiveKey && !isGemini && effectiveKey !== 'no-key' && effectiveKey !== 'ollama') {
    headers['Authorization'] = `Bearer ${effectiveKey}`;
  }

  let sampleModels: Array<{ id: string; name: string; isFree: boolean; contextLength?: number }> = [];
  let resolvedModel = requestedModel || (isGemini ? 'gemini-4-hydrogen' : detectedProvider === 'arena' ? 'arena-auto' : '');

  const modelsStart = Date.now();
  try {
    const mRes = await fetch(modelsUrl, {
      method: 'GET',
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(12_000),
    });
    const mLatency = Date.now() - modelsStart;

    if (!mRes.ok) {
      const isAuth = mRes.status === 401 || mRes.status === 403;
      steps.push({
        id: 'models',
        title: 'دسترسی‌پذیری و احراز هویت (/models)',
        status: isAuth ? 'fail' : 'warn',
        latencyMs: mLatency,
        httpStatus: mRes.status,
        summary: `HTTP ${mRes.status} از /models`,
      });
      if (isAuth) {
        return res.status(200).json({
          ok: false,
          transport: 'server_relay',
          detectedProvider,
          resolvedEndpoint: baseEndpoint,
          resolvedModel,
          totalLatencyMs: Date.now() - totalStart,
          discoveredModelsCount: 0,
          freeModelsCount: 0,
          sampleModels: [],
          diagnosisCode: 'AUTH_ERROR',
          diagnosisSummary: `کلید API رد شد (HTTP ${mRes.status}).`,
          remediation: ['صحت کلید API و هدر احراز هویت را بررسی کنید.'],
          steps,
        });
      }
    } else {
      const data: any = await mRes.json().catch(() => ({}));
      if (isGemini) {
        sampleModels = (data?.models || [])
          .filter((m: any) => Array.isArray(m?.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
          .map((m: any) => {
            const id = String(m?.name || '').replace(/^models\//, '');
            const isFree = id.includes('flash') || id.includes('lite') || id.includes('hydrogen') || id.includes('gemma');
            return { id, name: `${m?.displayName || id}${isFree ? ' [Free]' : ''}`, isFree, contextLength: m?.inputTokenLimit };
          })
          .filter((m: any) => Boolean(m.id));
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
      if (!resolvedModel && sampleModels.length > 0) {
        resolvedModel = (
          (detectedProvider === 'arena' ? sampleModels.find((m) => m.id === 'arena-auto') : undefined) ||
          sampleModels.find((m) => m.id === 'gemini-4-hydrogen') ||
          sampleModels.find((m) => m.isFree) ||
          sampleModels[0]
        ).id;
      }
      steps.push({
        id: 'models',
        title: 'دسترسی‌پذیری و احراز هویت (/models)',
        status: 'pass',
        latencyMs: mLatency,
        httpStatus: mRes.status,
        summary: `${sampleModels.length} مدل شناسایی شد (${sampleModels.filter((m) => m.isFree).length} رایگان)`,
      });
    }
  } catch (err: any) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    steps.push({
      id: 'models',
      title: 'دسترسی‌پذیری و احراز هویت (/models)',
      status: 'fail',
      latencyMs: Date.now() - modelsStart,
      summary: timedOut ? 'Timeout در اتصال به Endpoint' : err?.message || 'خطای شبکه',
    });
    return res.status(200).json({
      ok: false,
      transport: 'server_relay',
      detectedProvider,
      resolvedEndpoint: baseEndpoint,
      resolvedModel,
      totalLatencyMs: Date.now() - totalStart,
      discoveredModelsCount: 0,
      freeModelsCount: 0,
      sampleModels: [],
      diagnosisCode: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
      diagnosisSummary: timedOut ? 'سرور مقصد در زمان مجاز پاسخ نداد.' : 'برقراری اتصال ناموفق بود.',
      remediation: ['وضعیت شبکه و آدرس Endpoint را بررسی کنید.'],
      steps,
    });
  }

  let replyPreview = '';
  if (runChatTest && !isGemini && resolvedModel) {
    const chatStart = Date.now();
    try {
      const chatRes = await fetch(`${baseEndpoint}/chat/completions`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: resolvedModel,
          messages: [{ role: 'user', content: 'Reply strictly with: OK' }],
          max_tokens: 32,
          temperature: 0,
        }),
        redirect: 'manual',
        signal: AbortSignal.timeout(15_000),
      });
      if (!chatRes.ok) {
        const errText = (await chatRes.text()).slice(0, 180);
        steps.push({
          id: 'chat',
          title: 'تست زنده استنتاج (Chat Completion)',
          status: 'fail',
          latencyMs: Date.now() - chatStart,
          httpStatus: chatRes.status,
          summary: errText || `HTTP ${chatRes.status}`,
        });
        return res.status(200).json({
          ok: false,
          transport: 'server_relay',
          detectedProvider,
          resolvedEndpoint: baseEndpoint,
          resolvedModel,
          totalLatencyMs: Date.now() - totalStart,
          discoveredModelsCount: sampleModels.length,
          freeModelsCount: sampleModels.filter((m) => m.isFree).length,
          sampleModels: sampleModels.slice(0, 25),
          diagnosisCode:
            chatRes.status === 401 || chatRes.status === 403
              ? 'AUTH_ERROR'
              : chatRes.status === 429
                ? 'RATE_LIMITED'
                : chatRes.status === 404
                  ? 'MODEL_NOT_FOUND'
                  : 'NETWORK_ERROR',
          diagnosisSummary: `تست استنتاج با HTTP ${chatRes.status} ناموفق بود.`,
          remediation: ['صحت کلید API، نام مدل یا سهمیه را بررسی کنید.'],
          steps,
        });
      }
      const chatData: any = await chatRes.json().catch(() => ({}));
      replyPreview = String(chatData?.choices?.[0]?.message?.content || '').slice(0, 120);
      steps.push({
        id: 'chat',
        title: 'تست زنده استنتاج (Chat Completion)',
        status: 'pass',
        latencyMs: Date.now() - chatStart,
        httpStatus: 200,
        summary: `مدل ${resolvedModel} پاسخ داد: "${replyPreview}"`,
      });
    } catch (err: any) {
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      steps.push({
        id: 'chat',
        title: 'تست زنده استنتاج (Chat Completion)',
        status: 'fail',
        latencyMs: Date.now() - chatStart,
        summary: err?.message || 'خطا در استنتاج',
      });
      return res.status(200).json({
        ok: false,
        transport: 'server_relay',
        detectedProvider,
        resolvedEndpoint: baseEndpoint,
        resolvedModel,
        totalLatencyMs: Date.now() - totalStart,
        discoveredModelsCount: sampleModels.length,
        freeModelsCount: sampleModels.filter((m) => m.isFree).length,
        sampleModels: sampleModels.slice(0, 25),
        diagnosisCode: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
        diagnosisSummary: err?.message || 'تست استنتاج ناموفق بود.',
        remediation: ['اتصال یا نام مدل را بررسی کنید.'],
        steps,
      });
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

  return res.status(200).json({
    ok: true,
    transport: 'server_relay',
    detectedProvider,
    resolvedEndpoint: baseEndpoint,
    resolvedModel,
    totalLatencyMs: Date.now() - totalStart,
    discoveredModelsCount: sampleModels.length,
    freeModelsCount: sampleModels.filter((m) => m.isFree).length,
    sampleModels: sampleModels.slice(0, 25),
    replyPreview,
    diagnosisCode: 'HEALTHY',
    diagnosisSummary: `اتصال به ${baseEndpoint}${resolvedModel ? ` (${resolvedModel})` : ''} سالم است.`,
    remediation: [],
    steps,
  });
}
