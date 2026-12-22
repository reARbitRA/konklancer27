export default async function handler(_req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const env = process.env;
  const providers = {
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

  const activeCount = Object.values(providers).filter(Boolean).length;
  return res.status(200).json({
    ok: true,
    configured: activeCount > 0,
    activeCount,
    runtime: 'vercel-serverless',
    providers,
  });
}
