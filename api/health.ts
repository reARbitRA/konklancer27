export default async function handler(_req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  return res.status(200).json({
    ok: true,
    status: 'healthy',
    runtime: 'vercel-serverless',
    timestamp: new Date().toISOString(),
  });
}
