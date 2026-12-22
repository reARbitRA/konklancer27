interface ProviderCandidate {
  provider: string;
  model: string;
  type: 'openai' | 'gemini';
  url: string;
  apiKey: string;
}

function buildCandidates(): ProviderCandidate[] {
  const env = process.env;
  const list: ProviderCandidate[] = [];

  if (env.ARENA_API_KEY?.trim()) {
    list.push({
      provider: 'arena',
      model: env.ARENA_MODEL?.trim() || 'arena-auto',
      type: 'openai',
      url: 'https://api.arena.ai/v1/chat/completions',
      apiKey: env.ARENA_API_KEY.trim(),
    });
  }
  if (env.GROQ_API_KEY?.trim()) {
    list.push({
      provider: 'groq',
      model: env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile',
      type: 'openai',
      url: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: env.GROQ_API_KEY.trim(),
    });
  }
  if (env.CEREBRAS_API_KEY?.trim()) {
    list.push({
      provider: 'cerebras',
      model: 'llama-3.3-70b',
      type: 'openai',
      url: 'https://api.cerebras.ai/v1/chat/completions',
      apiKey: env.CEREBRAS_API_KEY.trim(),
    });
  }
  if (env.OPENROUTER_API_KEY?.trim()) {
    list.push({
      provider: 'openrouter',
      model: env.OPENROUTER_MODEL?.trim() || 'meta-llama/llama-3.3-70b-instruct:free',
      type: 'openai',
      url: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: env.OPENROUTER_API_KEY.trim(),
    });
  }
  if (env.DEEPSEEK_API_KEY?.trim()) {
    list.push({
      provider: 'deepseek',
      model: 'deepseek-chat',
      type: 'openai',
      url: 'https://api.deepseek.com/v1/chat/completions',
      apiKey: env.DEEPSEEK_API_KEY.trim(),
    });
  }
  if (env.MISTRAL_API_KEY?.trim()) {
    list.push({
      provider: 'mistral',
      model: 'mistral-small-latest',
      type: 'openai',
      url: 'https://api.mistral.ai/v1/chat/completions',
      apiKey: env.MISTRAL_API_KEY.trim(),
    });
  }
  const openaiKey = (env.OPENAI_API_KEY || env.AGNES_API_KEY || '').trim();
  if (openaiKey) {
    list.push({
      provider: 'openai',
      model: env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
      type: 'openai',
      url: 'https://api.openai.com/v1/chat/completions',
      apiKey: openaiKey,
    });
  }
  const geminiKeys = [
    env.GEMINI_API_KEY,
    env.GEMINI_KEY_P1,
    env.GEMINI_KEY_P2,
    env.GEMINI_KEY_P3,
  ]
    .map((k) => (k || '').trim())
    .filter(Boolean);
  for (const gk of geminiKeys) {
    const model = env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
    list.push({
      provider: 'gemini',
      model,
      type: 'gemini',
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(gk)}`,
      apiKey: gk,
    });
  }

  return list;
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  let body: Record<string, any> = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch {
    return res.status(400).json({ success: false, error: 'Invalid JSON body' });
  }

  const prompt = String(body.prompt || '').trim();
  const systemPrompt = String(body.systemPrompt || '').trim();
  const jsonMode = Boolean(body.json);
  const maxTokens = typeof body.maxTokens === 'number' && body.maxTokens > 0 ? body.maxTokens : 2048;
  const temperature = typeof body.temperature === 'number' ? body.temperature : 0.4;

  if (!prompt) {
    return res.status(400).json({ success: false, error: 'prompt required' });
  }

  const candidates = buildCandidates();
  if (candidates.length === 0) {
    return res.status(503).json({
      success: false,
      error: 'No server-side AI API keys are configured in Vercel environment variables.',
    });
  }

  const errors: string[] = [];
  for (const c of candidates) {
    try {
      if (c.type === 'openai') {
        const messages: Array<{ role: string; content: string }> = [];
        if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
        messages.push({ role: 'user', content: prompt });

        const payload: Record<string, any> = {
          model: c.model,
          messages,
          max_tokens: maxTokens,
          temperature,
        };
        if (jsonMode) {
          payload.response_format = { type: 'json_object' };
        }

        const resp = await fetch(c.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${c.apiKey}`,
          },
          body: JSON.stringify(payload),
        });

        if (!resp.ok) {
          const errText = await resp.text().catch(() => '');
          errors.push(`${c.provider}:${resp.status} ${errText.slice(0, 120)}`);
          continue;
        }

        const data: any = await resp.json();
        const text = String(data?.choices?.[0]?.message?.content || '').trim();
        if (!text) {
          errors.push(`${c.provider}:empty_response`);
          continue;
        }

        return res.status(200).json({
          success: true,
          text,
          model: c.model,
          provider: c.provider,
        });
      } else {
        const contents = [{ role: 'user', parts: [{ text: prompt }] }];
        const payload: Record<string, any> = {
          contents,
          generationConfig: {
            maxOutputTokens: maxTokens,
            temperature,
            ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        };
        if (systemPrompt) {
          payload.systemInstruction = { parts: [{ text: systemPrompt }] };
        }

        const resp = await fetch(c.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (!resp.ok) {
          const errText = await resp.text().catch(() => '');
          errors.push(`${c.provider}:${resp.status} ${errText.slice(0, 120)}`);
          continue;
        }

        const data: any = await resp.json();
        const text = String(
          data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || '').join('') || '',
        ).trim();
        if (!text) {
          errors.push(`${c.provider}:empty_response`);
          continue;
        }

        return res.status(200).json({
          success: true,
          text,
          model: c.model,
          provider: c.provider,
        });
      }
    } catch (err: any) {
      errors.push(`${c.provider}:${err?.message || 'fetch_error'}`);
    }
  }

  return res.status(502).json({
    success: false,
    error: `All configured Vercel AI providers failed: ${errors.join(' | ')}`,
  });
}
