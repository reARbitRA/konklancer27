const ALLOWED_HOSTS = [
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
];

export default async function handler(_req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');

  const env = process.env;
  const configured = {
    arena: Boolean(env.ARENA_API_KEY),
    groq: Boolean(env.GROQ_API_KEY),
    openrouter: Boolean(env.OPENROUTER_API_KEY),
    deepseek: Boolean(env.DEEPSEEK_API_KEY),
    mistral: Boolean(env.MISTRAL_API_KEY),
    cerebras: Boolean(env.CEREBRAS_API_KEY),
    huggingface: Boolean(env.HUGGINGFACE_API_KEY),
    gemini: Boolean(env.GEMINI_API_KEY || env.GEMINI_KEY_P1 || env.GEMINI_KEY_P2 || env.GEMINI_KEY_P3),
    openai: Boolean(env.OPENAI_API_KEY || env.AGNES_API_KEY),
  };

  return res.status(200).json({
    ok: true,
    runtime: 'vercel-serverless',
    serverRelay: {
      enabled: true,
      path: '/api/llm/relay',
      allowListedHosts: ALLOWED_HOSTS,
    },
    configured,
  });
}
