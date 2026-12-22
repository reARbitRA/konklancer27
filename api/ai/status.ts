import { summarizeServerAiStatus } from '../../shared/llmHosts';

export default async function handler(_req: any, res: any) {
  const status = summarizeServerAiStatus(process.env);
  return res.status(200).json({
    ok: true,
    success: true,
    configured: status.configured,
    serverAiConfigured: status.configured,
    activeCount: status.activeCount,
    runtime: 'vercel-serverless',
    provider: status.provider,
    model: status.model,
    providers: status.providers,
  });
}
