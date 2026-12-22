import { summarizeServerAiStatus } from '../shared/llmHosts';

export default async function handler(_req: any, res: any) {
  const status = summarizeServerAiStatus(process.env);
  const now = new Date().toISOString();
  return res.status(200).json({
    ok: true,
    success: true,
    status: 'healthy',
    runtime: 'vercel-serverless',
    service: 'konklancer',
    time: now,
    timestamp: now,
    apiAuth: {
      enabled: Boolean((process.env.KONKLANCER_API_TOKEN || '').trim().length >= 8),
      header: 'x-api-token',
    },
    serverAiConfigured: status.configured,
    serverAiProvider: status.provider,
    serverAiModel: status.model,
  });
}
