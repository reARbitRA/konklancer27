/**
 * Canonical allow-list and non-secret provider metadata shared across
 * Express (`server.ts`, `server/llm.ts`) and Vercel serverless (`api/**`).
 */

export const LLM_RELAY_ALLOWED_HOSTS_LIST = [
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
  'api.anthropic.com',
] as const;

export const LLM_RELAY_ALLOWED_HOSTS = new Set<string>(LLM_RELAY_ALLOWED_HOSTS_LIST);

export const LLM_RELAY_ALLOWED_SUFFIXES = ['.googleapis.com', '.openai.azure.com'] as const;

export const KEYLESS_PUBLIC_HOSTS = new Set<string>([
  'oai.endpoints.kepler.ai.cloud.ovh.net',
]);

export function isLLMRelayAllowedHost(hostname: string): boolean {
  const h = (hostname || '').trim().toLowerCase();
  if (!h) return false;
  if (LLM_RELAY_ALLOWED_HOSTS.has(h)) return true;
  return LLM_RELAY_ALLOWED_SUFFIXES.some((suffix) => h.endsWith(suffix));
}

export function isKeylessPublicEndpoint(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const u = new URL(rawUrl);
    return KEYLESS_PUBLIC_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return rawUrl.toLowerCase().includes('oai.endpoints.kepler.ai.cloud.ovh.net');
  }
}

export interface ServerProviderAvailability {
  arena: boolean;
  groq: boolean;
  openrouter: boolean;
  deepseek: boolean;
  mistral: boolean;
  cerebras: boolean;
  huggingface: boolean;
  gemini: boolean;
  openai: boolean;
  gateway: boolean;
}

export function resolveServerProviderAvailability(
  env: Record<string, string | undefined> = process.env,
): ServerProviderAvailability {
  return {
    gateway: Boolean(env.KONKRED_API_KEY?.trim()),
    gemini: Boolean(
      (env.GEMINI_API_KEY || env.GOOGLE_API_KEY || env.GEMINI_KEY_P1 || env.GEMINI_KEY_P2 || env.GEMINI_KEY_P3)?.trim(),
    ),
    arena: Boolean(env.ARENA_API_KEY?.trim()),
    openrouter: Boolean(env.OPENROUTER_API_KEY?.trim()),
    groq: Boolean(env.GROQ_API_KEY?.trim()),
    deepseek: Boolean(env.DEEPSEEK_API_KEY?.trim()),
    mistral: Boolean(env.MISTRAL_API_KEY?.trim()),
    cerebras: Boolean(env.CEREBRAS_API_KEY?.trim()),
    huggingface: Boolean(env.HUGGINGFACE_API_KEY?.trim()),
    openai: Boolean((env.OPENAI_API_KEY || env.AGNES_API_KEY)?.trim()),
  };
}

export function resolveServerEnvKeyForHost(
  hostname: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const host = (hostname || '').trim().toLowerCase();
  if (host === 'api.arena.ai') return (env.ARENA_API_KEY || '').trim();
  if (host === 'api.groq.com') return (env.GROQ_API_KEY || '').trim();
  if (host === 'api.openai.com') return (env.OPENAI_API_KEY || env.AGNES_API_KEY || '').trim();
  if (host === 'openrouter.ai' || host === 'api.openrouter.ai') return (env.OPENROUTER_API_KEY || '').trim();
  if (host === 'api.deepseek.com') return (env.DEEPSEEK_API_KEY || '').trim();
  if (host === 'api.mistral.ai') return (env.MISTRAL_API_KEY || '').trim();
  if (host === 'api.cerebras.ai') return (env.CEREBRAS_API_KEY || '').trim();
  if (host.includes('huggingface.co')) return (env.HUGGINGFACE_API_KEY || '').trim();
  if (host.includes('generativelanguage.googleapis.com')) {
    return (
      env.GEMINI_API_KEY ||
      env.GOOGLE_API_KEY ||
      env.GEMINI_KEY_P3 ||
      env.GEMINI_KEY_P2 ||
      env.GEMINI_KEY_P1 ||
      ''
    ).trim();
  }
  return '';
}

export function timingSafeEqualAscii(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export function isRequestAuthorizedByApiToken(
  headers: Record<string, string | string[] | undefined> | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const expected = (env.KONKLANCER_API_TOKEN || '').trim();
  if (expected.length < 8) return false;
  const rawToken = headers?.['x-api-token'] ?? headers?.['X-Api-Token'];
  const headerToken = Array.isArray(rawToken) ? rawToken[0] : rawToken;
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return timingSafeEqualAscii(headerToken.trim(), expected);
  }
  const rawAuth = headers?.authorization ?? headers?.Authorization;
  const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
  if (typeof authHeader === 'string' && /^Bearer\s+/i.test(authHeader)) {
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    return bearer.length > 0 && timingSafeEqualAscii(bearer, expected);
  }
  return false;
}

export function summarizeServerAiStatus(env: Record<string, string | undefined> = process.env): {
  configured: boolean;
  activeCount: number;
  provider: string | null;
  model: string | null;
  providers: ServerProviderAvailability;
} {
  const providers = resolveServerProviderAvailability(env);
  const activeCount = Object.values(providers).filter(Boolean).length;

  let provider: string | null = null;
  let model: string | null = null;
  if (providers.gateway) {
    provider = 'gateway';
    model = null;
  } else if (providers.gemini) {
    provider = 'gemini';
    model = (env.GEMINI_MODEL || '').trim() || 'gemini-4-hydrogen';
  } else if (providers.arena) {
    provider = 'arena';
    model = (env.ARENA_MODEL || '').trim() || 'arena-auto';
  } else if (providers.openrouter) {
    provider = 'openrouter';
    model = (env.OPENROUTER_MODEL || '').trim() || 'openrouter/free';
  } else if (providers.groq) {
    provider = 'groq';
    model = (env.GROQ_MODEL || '').trim() || 'llama-3.3-70b-versatile';
  } else if (providers.deepseek) {
    provider = 'custom';
    model = (env.DEEPSEEK_MODEL || '').trim() || 'deepseek-chat';
  } else if (providers.mistral) {
    provider = 'custom';
    model = (env.MISTRAL_MODEL || '').trim() || 'mistral-small-latest';
  } else if (providers.cerebras) {
    provider = 'custom';
    model = (env.CEREBRAS_MODEL || '').trim() || 'gpt-oss-120b';
  } else if (providers.huggingface) {
    provider = 'custom';
    model = (env.HUGGINGFACE_MODEL || '').trim() || 'Qwen/Qwen3-8B';
  } else if (providers.openai) {
    provider = 'custom';
    model = (env.OPENAI_MODEL || '').trim() || 'gpt-4o-mini';
  }

  return {
    configured: activeCount > 0,
    activeCount,
    provider,
    model,
    providers,
  };
}
