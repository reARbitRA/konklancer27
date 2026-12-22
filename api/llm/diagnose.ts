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

function resolveEnvKey(host: string): string {
  const env = process.env;
  if (host === 'api.arena.ai') return env.ARENA_API_KEY || '';
  if (host === 'api.groq.com') return env.GROQ_API_KEY || '';
  if (host === 'api.openai.com') return env.OPENAI_API_KEY || env.AGNES_API_KEY || '';
  if (host === 'openrouter.ai' || host === 'api.openrouter.ai') return env.OPENROUTER_API_KEY || '';
  if (host === 'api.deepseek.com') return env.DEEPSEEK_API_KEY || '';
  if (host === 'api.mistral.ai') return env.MISTRAL_API_KEY || '';
  if (host === 'api.cerebras.ai') return env.CEREBRAS_API_KEY || '';
  if (host.includes('huggingface.co')) return env.HUGGINGFACE_API_KEY || '';
  if (host.includes('generativelanguage.googleapis.com')) {
    return env.GEMINI_API_KEY || env.GEMINI_KEY_P1 || env.GEMINI_KEY_P2 || env.GEMINI_KEY_P3 || '';
  }
  return '';
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  let body: Record<string, any> = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch {
    return res.status(400).json({ ok: false, error: 'Invalid JSON body' });
  }

  const rawEndpoint = String(body.endpoint || body.url || '').trim();
  const apiKeyInput = String(body.apiKey || '').trim();

  if (!rawEndpoint) {
    return res.status(400).json({ ok: false, error: 'endpoint required' });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawEndpoint);
  } catch {
    return res.status(400).json({ ok: false, error: 'Invalid endpoint URL' });
  }

  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(host)) {
    return res.status(403).json({ ok: false, error: `Host not allow-listed: ${host}` });
  }

  const effectiveKey = apiKeyInput || resolveEnvKey(host);
  const probeUrl = host.includes('generativelanguage.googleapis.com')
    ? `https://generativelanguage.googleapis.com/v1beta/models${effectiveKey ? `?key=${encodeURIComponent(effectiveKey)}` : ''}`
    : `${rawEndpoint.replace(/\/+$/, '')}/models`;

  const headers: Record<string, string> = {};
  if (effectiveKey && !host.includes('generativelanguage.googleapis.com')) {
    headers['Authorization'] = `Bearer ${effectiveKey}`;
  }

  const startedAt = Date.now();
  try {
    const resp = await fetch(probeUrl, { method: 'GET', headers });
    const latencyMs = Date.now() - startedAt;
    return res.status(200).json({
      ok: resp.ok,
      status: resp.status,
      latencyMs,
      host,
      usedServerKey: !apiKeyInput && Boolean(effectiveKey),
      error: resp.ok ? null : `Upstream HTTP ${resp.status}`,
    });
  } catch (err: any) {
    return res.status(200).json({
      ok: false,
      status: 0,
      latencyMs: Date.now() - startedAt,
      host,
      usedServerKey: !apiKeyInput && Boolean(effectiveKey),
      error: err?.message || 'Network probe failed',
    });
  }
}
