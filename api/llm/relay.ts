const ALLOWED_HOSTS = new Set([
  'api.arena.ai',
  'api.groq.com',
  'api.openai.com',
  'openrouter.ai',
  'api.openrouter.ai',
  'api.deepseek.com',
  'api.mistral.ai',
  'api.cerebras.ai',
  'integrate.api.nvidia.com',
  'api.z.ai',
  'api.sambanova.ai',
  'api.cohere.ai',
  'api.cloudflare.com',
  'oai.endpoints.kepler.ai.cloud.ovh.net',
  'generativelanguage.googleapis.com',
  'api-inference.huggingface.co',
  'router.huggingface.co',
]);

function injectServerKey(targetUrl: string, headers: Record<string, string>) {
  const outHeaders: Record<string, string> = { ...headers };
  let outUrl = targetUrl;
  const auth = outHeaders['Authorization'] || outHeaders['authorization'] || '';
  const hasRealBearer =
    /^Bearer\s+.+/i.test(auth) &&
    !/(server|vault|placeholder|demo|none|null|undefined)/i.test(auth);

  let host = '';
  try {
    host = new URL(targetUrl).hostname.toLowerCase();
  } catch {
    return { url: outUrl, headers: outHeaders };
  }

  const env = process.env;
  if (!hasRealBearer) {
    let key = '';
    if (host === 'api.arena.ai') key = env.ARENA_API_KEY || '';
    else if (host === 'api.groq.com') key = env.GROQ_API_KEY || '';
    else if (host === 'api.openai.com') key = env.OPENAI_API_KEY || env.AGNES_API_KEY || '';
    else if (host === 'openrouter.ai' || host === 'api.openrouter.ai') key = env.OPENROUTER_API_KEY || '';
    else if (host === 'api.deepseek.com') key = env.DEEPSEEK_API_KEY || '';
    else if (host === 'api.mistral.ai') key = env.MISTRAL_API_KEY || '';
    else if (host === 'api.cerebras.ai') key = env.CEREBRAS_API_KEY || '';
    else if (host.includes('huggingface.co')) key = env.HUGGINGFACE_API_KEY || '';
    if (key) outHeaders['Authorization'] = `Bearer ${key}`;
  }

  if (host.includes('generativelanguage.googleapis.com') && !outUrl.includes('key=')) {
    const geminiKey =
      env.GEMINI_API_KEY || env.GEMINI_KEY_P1 || env.GEMINI_KEY_P2 || env.GEMINI_KEY_P3 || '';
    if (geminiKey) {
      const u = new URL(outUrl);
      u.searchParams.set('key', geminiKey);
      outUrl = u.toString();
    }
  }

  return { url: outUrl, headers: outHeaders };
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');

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
    return res.status(400).json({ ok: false, error: 'Invalid JSON request body' });
  }

  // Support both server.ts contract (target_url / targetUrl / req_method) and generic (url / method)
  const targetUrl = String(body.target_url || body.targetUrl || body.url || '').trim();
  const method = String(body.req_method || body.method || 'POST').toUpperCase();
  const rawHeaders =
    body.headers && typeof body.headers === 'object'
      ? body.headers
      : body.req_headers && typeof body.req_headers === 'object'
        ? body.req_headers
        : {};
  const forwardBody =
    body.body !== undefined
      ? body.body
      : body.payload !== undefined
        ? body.payload
        : body.data;

  if (!targetUrl) {
    return res.status(400).json({ ok: false, error: 'target_url required' });
  }
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) {
    return res.status(400).json({ ok: false, error: `Unsupported method: ${method}` });
  }

  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return res.status(400).json({ ok: false, error: 'Invalid target_url' });
  }

  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
    return res.status(403).json({
      ok: false,
      error: `Host not allow-listed: ${parsed.hostname}`,
    });
  }

  const cleanHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawHeaders)) {
    const lk = k.toLowerCase();
    if (lk === 'host' || lk === 'content-length' || lk === 'connection') continue;
    cleanHeaders[k] = String(v);
  }
  if (!cleanHeaders['Content-Type'] && !cleanHeaders['content-type'] && method !== 'GET') {
    cleanHeaders['Content-Type'] = 'application/json';
  }

  const injected = injectServerKey(targetUrl, cleanHeaders);

  try {
    const upstream = await fetch(injected.url, {
      method,
      headers: injected.headers,
      body:
        method === 'GET' || method === 'HEAD'
          ? undefined
          : typeof forwardBody === 'string'
            ? forwardBody
            : forwardBody !== undefined
              ? JSON.stringify(forwardBody)
              : undefined,
    });

    const contentType = upstream.headers.get('content-type') || 'application/json; charset=utf-8';
    const text = await upstream.text();
    res.setHeader('Content-Type', contentType);
    return res.status(upstream.status).send(text);
  } catch (err: any) {
    return res.status(502).json({
      ok: false,
      error: err?.message || 'Upstream provider fetch failed',
    });
  }
}
