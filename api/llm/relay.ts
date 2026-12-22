import {
  isLLMRelayAllowedHost,
  isRequestAuthorizedByApiToken,
  resolveServerEnvKeyForHost,
} from '../../shared/llmHosts';

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, status: 0, bodyText: '', error: 'Method not allowed' });
  }

  let body: Record<string, any> = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch {
    return res.status(400).json({ ok: false, status: 0, bodyText: '', error: 'Invalid JSON request body' });
  }

  const targetUrl = String(body.target_url || body.targetUrl || body.url || '').trim();
  const method = String(body.req_method || body.method || 'POST').toUpperCase();
  const rawHeaders =
    (body.req_headers && typeof body.req_headers === 'object' ? body.req_headers : null) ||
    (body.headers && typeof body.headers === 'object' ? body.headers : {});
  const rawBodyInput =
    body.req_body !== undefined
      ? body.req_body
      : body.body !== undefined
        ? body.body
        : body.payload !== undefined
          ? body.payload
          : body.data;

  if (!targetUrl) {
    return res.status(400).json({ ok: false, status: 0, bodyText: '', error: 'target_url required' });
  }
  if (!['GET', 'POST'].includes(method)) {
    return res.status(405).json({ ok: false, status: 0, bodyText: '', error: `Method not allowed: ${method}` });
  }

  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return res.status(400).json({ ok: false, status: 0, bodyText: '', error: 'Invalid target_url' });
  }

  if (parsed.username || parsed.password) {
    return res.status(400).json({ ok: false, status: 0, bodyText: '', error: 'Embedded URL credentials are forbidden' });
  }
  if (parsed.protocol !== 'https:' || !isLLMRelayAllowedHost(parsed.hostname)) {
    return res.status(403).json({
      ok: false,
      status: 0,
      bodyText: '',
      error: `Host not allow-listed: ${parsed.hostname}`,
    });
  }

  const cleanHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawHeaders)) {
    const lk = k.toLowerCase();
    if (lk === 'host' || lk === 'content-length' || lk === 'connection') continue;
    cleanHeaders[k] = String(v);
  }
  if (method === 'POST' && !cleanHeaders['Content-Type'] && !cleanHeaders['content-type']) {
    cleanHeaders['Content-Type'] = 'application/json';
  }

  const rawAuthHeader = cleanHeaders['Authorization'] || cleanHeaders['authorization'] || '';
  const isServerPlaceholder =
    rawAuthHeader === 'Bearer __SERVER__' ||
    cleanHeaders['x-server-managed'] === '1' ||
    targetUrl.includes('__SERVER__');
  const urlHasRealKey = parsed.searchParams.has('key') && parsed.searchParams.get('key') !== '__SERVER__';
  const hasClientKey = Boolean(rawAuthHeader && rawAuthHeader !== 'Bearer __SERVER__') || urlHasRealKey;
  const hostHasServerKey = Boolean(resolveServerEnvKeyForHost(parsed.hostname, process.env));
  const wantsServerManagedKey = isServerPlaceholder || (!hasClientKey && hostHasServerKey);

  const callerAuthenticated = isRequestAuthorizedByApiToken(req.headers, process.env);

  if (wantsServerManagedKey && !callerAuthenticated) {
    return res.status(401).json({
      ok: false,
      status: 401,
      code: 'RELAY_AUTH_REQUIRED',
      bodyText: '',
      error: 'Server-managed key injection requires a valid KONKLANCER_API_TOKEN header.',
    });
  }

  let effectiveUrl = targetUrl;
  delete cleanHeaders['x-server-managed'];
  if (effectiveUrl.includes('__SERVER__')) {
    const u = new URL(effectiveUrl);
    if (u.searchParams.get('key') === '__SERVER__') u.searchParams.delete('key');
    effectiveUrl = u.toString();
  }
  if (cleanHeaders['Authorization'] === 'Bearer __SERVER__') delete cleanHeaders['Authorization'];
  if (cleanHeaders['authorization'] === 'Bearer __SERVER__') delete cleanHeaders['authorization'];

  if (callerAuthenticated && wantsServerManagedKey) {
    const serverKey = resolveServerEnvKeyForHost(parsed.hostname, process.env);
    if (serverKey) {
      if (parsed.hostname.toLowerCase().includes('generativelanguage.googleapis.com')) {
        const u = new URL(effectiveUrl);
        if (!u.searchParams.get('key')) {
          u.searchParams.set('key', serverKey);
          effectiveUrl = u.toString();
        }
      } else if (!cleanHeaders['Authorization'] && !cleanHeaders['authorization']) {
        cleanHeaders['Authorization'] = `Bearer ${serverKey}`;
      }
    }
  }

  const serializedBody =
    method === 'POST' && rawBodyInput !== undefined && rawBodyInput !== null
      ? typeof rawBodyInput === 'string'
        ? rawBodyInput
        : JSON.stringify(rawBodyInput)
      : undefined;

  try {
    const upstream = await fetch(effectiveUrl, {
      method,
      headers: cleanHeaders,
      body: serializedBody,
      redirect: 'manual',
      signal: AbortSignal.timeout(method === 'GET' ? 20_000 : 55_000),
    });

    const bodyText = await upstream.text();
    return res.status(200).json({
      ok: upstream.ok,
      status: upstream.status,
      bodyText,
      headers: Object.fromEntries(upstream.headers.entries()),
    });
  } catch (err: any) {
    return res.status(502).json({
      ok: false,
      status: 0,
      bodyText: '',
      error: err?.message || 'Upstream provider fetch failed',
    });
  }
}
