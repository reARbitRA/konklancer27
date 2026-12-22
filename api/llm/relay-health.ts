import { LLM_RELAY_ALLOWED_HOSTS_LIST, summarizeServerAiStatus } from '../../shared/llmHosts';

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method && req.method !== 'GET') {
    return res.status(405).json({ ok: false, success: false, error: 'Method not allowed' });
  }

  const status = summarizeServerAiStatus(process.env);
  const serverRelay = {
    enabled: true,
    path: '/api/llm/relay',
    allowListedHosts: [...LLM_RELAY_ALLOWED_HOSTS_LIST],
  };

  return res.status(200).json({
    ok: true,
    success: true,
    runtime: 'vercel-serverless',
    serverRelay,
    configured: status.providers,
    relay: {
      serverRelay,
      supabaseRelay: {
        enabled: false,
        url: 'https://rwuyuhjkitcnekpwmoml.supabase.co/functions/v1/konklancer-relay',
      },
    },
  });
}
