// SPEC-006 tests. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { callLLM, LLMError, parseJsonLoose, type LLMConfig } from './llm';

type Scripted = { status: number; headers?: Record<string, string>; body: unknown };

async function fakeGateway(script: Scripted[]) {
  const hits: { auth?: string; body: any }[] = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      hits.push({ auth: req.headers.authorization, body: raw ? JSON.parse(raw) : null });
      const step = script[Math.min(hits.length - 1, script.length - 1)];
      res.writeHead(step.status, { 'content-type': 'application/json', ...(step.headers ?? {}) });
      res.end(JSON.stringify(step.body));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const port = (server.address() as any).port;
  return { url: `http://127.0.0.1:${port}`, hits, close: () => new Promise<void>((r) => server.close(() => r())) };
}

const okBody = (model: string, content: string) => ({
  id: 'x',
  model,
  choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
});

const cacheDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'konk-llm-'));
const cfgFor = (url: string, extra: Partial<LLMConfig> = {}): LLMConfig => ({
  gatewayUrl: url,
  apiKey: 'konk-test-key',
  timeoutMs: 5000,
  privacy: 'any',
  cacheDir: cacheDir(),
  cacheTtlMs: 3600_000,
  ...extra,
});

test('success: sends taskType, privacy and bearer key; returns text and model', async () => {
  const gw = await fakeGateway([{ status: 200, body: okBody('groq:llama-70b', '{"ok":true}') }]);
  try {
    const r = await callLLM({ taskType: 'general', prompt: 'hi', json: true }, cfgFor(gw.url));
    assert.equal(r.text, '{"ok":true}');
    assert.equal(r.model, 'groq:llama-70b');
    assert.equal(r.cached, false);
    assert.equal(gw.hits[0].auth, 'Bearer konk-test-key');
    assert.equal(gw.hits[0].body.taskType, 'general');
    assert.equal(gw.hits[0].body.privacy, 'any');
    assert.equal(gw.hits[0].body.messages.at(-1).content, 'hi');
  } finally {
    await gw.close();
  }
});

test('mock simulator answer is rejected as AI_UNAVAILABLE (never shown as analysis)', async () => {
  const gw = await fakeGateway([{ status: 200, body: okBody('mock:atlas-70b', 'offline simulator text') }]);
  try {
    await assert.rejects(callLLM({ taskType: 'general', prompt: 'x' }, cfgFor(gw.url)), (e: any) => {
      assert.ok(e instanceof LLMError);
      assert.equal(e.code, 'AI_UNAVAILABLE');
      return true;
    });
  } finally {
    await gw.close();
  }
});

test('429 is retried once after Retry-After, then succeeds', async () => {
  const gw = await fakeGateway([
    { status: 429, headers: { 'retry-after': '0' }, body: { error: { message: 'slow down' } } },
    { status: 200, body: okBody('cerebras:llama-8b', 'done') },
  ]);
  try {
    const r = await callLLM({ taskType: 'extraction', prompt: 'x' }, cfgFor(gw.url));
    assert.equal(r.text, 'done');
    assert.equal(gw.hits.length, 2);
  } finally {
    await gw.close();
  }
});

test('401 gives AI_AUTH without retry', async () => {
  const gw = await fakeGateway([{ status: 401, body: { error: { message: 'bad key' } } }]);
  try {
    await assert.rejects(callLLM({ taskType: 'general', prompt: 'x' }, cfgFor(gw.url)), (e: any) => e.code === 'AI_AUTH');
    assert.equal(gw.hits.length, 1);
  } finally {
    await gw.close();
  }
});

test('missing config gives AI_NOT_CONFIGURED', async () => {
  await assert.rejects(callLLM({ taskType: 'general', prompt: 'x' }, null), (e: any) => e.code === 'AI_NOT_CONFIGURED');
});

test('cacheKey: second identical call is served from disk without a gateway hit', async () => {
  const gw = await fakeGateway([{ status: 200, body: okBody('groq:llama-70b', 'cached me') }]);
  const cfg = cfgFor(gw.url);
  try {
    const a = await callLLM({ taskType: 'general', prompt: 'p', cacheKey: 'job-1' }, cfg);
    const b = await callLLM({ taskType: 'general', prompt: 'p', cacheKey: 'job-1' }, cfg);
    assert.equal(a.cached, false);
    assert.equal(b.cached, true);
    assert.equal(b.text, 'cached me');
    assert.equal(gw.hits.length, 1);
  } finally {
    await gw.close();
  }
});

test('parseJsonLoose handles fenced and prefixed JSON', () => {
  assert.deepEqual(parseJsonLoose('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJsonLoose('Here you go: {"tag":"Backend"} thanks'), { tag: 'Backend' });
  assert.equal(parseJsonLoose('not json'), null);
});

test('scanModels: extracts OpenRouter models and marks free models with isFree: true', async () => {
  const { scanModels } = await import('./llm');
  const fakeFetch: any = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      data: [
        { id: 'openai/gpt-4o', name: 'GPT-4o', pricing: { prompt: '0.000005', completion: '0.000015' } },
        { id: 'meta-llama/llama-3.3-70b-instruct:free', name: 'Llama 3.3 70B (free)', pricing: { prompt: '0', completion: '0' } },
        { id: 'qwen/qwen3-coder:free', name: 'Qwen3 Coder (free)', pricing: { prompt: '0', completion: '0' } }
      ]
    })
  });

  const res = await scanModels({ endpoint: 'https://openrouter.ai/api/v1', apiKey: 'sk-or-test' }, fakeFetch);
  assert.equal(res.success, true);
  assert.equal(res.models.length, 3);
  // Free models sorted to top
  assert.equal(res.models[0].isFree, true);
  assert.equal(res.models[1].isFree, true);
  assert.equal(res.models[2].isFree, false);
  assert.ok(res.models[0].name.includes('Free'));
});

test('scanModels: extracts Gemini models, filters retired IDs, and selects gemini-4-hydrogen', async () => {
  const { scanModels } = await import('./llm');
  const fakeFetch: any = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      models: [
        { name: 'models/gemini-2.5-flash-lite', displayName: 'Retired Lite', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-4-carbon', displayName: 'Gemini 4 Carbon', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-4-hydrogen', displayName: 'Gemini 4 Hydrogen', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash Lite', supportedGenerationMethods: ['generateContent'] },
      ]
    })
  });

  const res = await scanModels({ provider: 'gemini', apiKey: 'AIzaSyTestKey' }, fakeFetch);
  assert.equal(res.success, true);
  assert.equal(res.defaultModel, 'gemini-4-hydrogen');
  const retired = res.models.find(m => m.id === 'gemini-2.5-flash-lite');
  const hydrogen = res.models.find(m => m.id === 'gemini-4-hydrogen');
  const carbon = res.models.find(m => m.id === 'gemini-4-carbon');
  assert.equal(retired, undefined);
  assert.ok(hydrogen);
  assert.equal(hydrogen.isFree, true);
  assert.ok(carbon);
  assert.equal(carbon.isFree, false);
});

test('callLLM: routes to customLLM endpoint when custom configuration is provided', async () => {
  const customServer = await fakeGateway([{ status: 200, body: okBody('custom-model-x', 'custom reply') }]);
  try {
    const r = await callLLM(
      { taskType: 'general', prompt: 'hello' },
      null, // server cfg is null
      fetch,
      { endpoint: customServer.url, apiKey: 'user-custom-key', model: 'custom-model-x' }
    );
    assert.equal(r.text, 'custom reply');
    assert.equal(r.model, 'custom-model-x');
    assert.equal(customServer.hits[0].auth, 'Bearer user-custom-key');
  } finally {
    await customServer.close();
  }
});

test('Gemini Interactions API: routes AIza keys cleanly, upgrades retired gemini-2.5-flash-lite, and falls back to gemini-3.5-flash-lite', async () => {
  const { readLLMConfig, normalizeGeminiModelId } = await import('./llm');
  let capturedBody: any = null;
  let capturedUrl = '';
  const fakeGeminiFetch: any = async (url: string, init: any) => {
    capturedUrl = url;
    capturedBody = JSON.parse(init.body);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        id: 'int-1',
        status: 'completed',
        output_text: 'اتصال برقرار شد',
      }),
    };
  };

  // Even if UI left provider='openrouter' and model='meta-llama/llama-3.3-70b-instruct:free', AIza key auto-routes cleanly to gemini-4-hydrogen via Interactions API!
  const res = await callLLM(
    { taskType: 'general', prompt: 'سلام', maxTokens: 60 },
    null,
    fakeGeminiFetch,
    {
      provider: 'openrouter',
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: 'AIzaSyDummyGeminiKey123456',
      model: 'meta-llama/llama-3.3-70b-instruct:free',
    },
  );
  assert.equal(res.text, 'اتصال برقرار شد');
  assert.equal(res.model, 'gemini-4-hydrogen');
  assert.equal(res.provider, 'gemini');
  assert.match(capturedUrl, /\/interactions$/);
  assert.equal(capturedBody.model, 'gemini-4-hydrogen');
  assert.equal(capturedBody.store, false);
  assert.deepEqual(capturedBody.generation_config, { thinking_level: 'low' });

  // Retired gemini-2.5-flash-lite is upgraded transparently to gemini-3.5-flash-lite
  assert.equal(normalizeGeminiModelId('models/gemini-2.5-flash-lite'), 'gemini-3.5-flash-lite');
  assert.equal(normalizeGeminiModelId('gemini-2.5-flash'), 'gemini-4-hydrogen');

  // Also verify readLLMConfig picks up AI Studio GEMINI_API_KEY automatically with gemini-4-hydrogen
  const envCfg = readLLMConfig({ GEMINI_API_KEY: 'AIzaSyEnvKey' });
  assert.ok(envCfg?.directCustom);
  assert.equal(envCfg?.directCustom?.provider, 'gemini');
  assert.equal(envCfg?.directCustom?.model, 'gemini-4-hydrogen');
});

test('detectProviderFromKeyOrEndpoint treats unrecognized custom URLs as custom instead of openrouter', async () => {
  const { detectProviderFromKeyOrEndpoint } = await import('./llm');
  assert.equal(detectProviderFromKeyOrEndpoint(undefined, 'https://api.deepseek.com/v1', 'sk-custom-key'), 'custom');
  assert.equal(detectProviderFromKeyOrEndpoint(undefined, 'https://openrouter.ai/api/v1', 'sk-or-v1-123'), 'openrouter');
  assert.equal(detectProviderFromKeyOrEndpoint(undefined, '', 'AIzaSy123456'), 'gemini');
  assert.equal(detectProviderFromKeyOrEndpoint(undefined, '', 'gsk_123456'), 'groq');
});

test('runEndpointDiagnosticServer runs multi-stage probe and reports healthy and auth-error diagnostics', async () => {
  const { runEndpointDiagnosticServer } = await import('./llm');

  const mockFetchHealthy: any = async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith('/models')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: [
            { id: 'deepseek-chat', name: 'DeepSeek Chat' },
            { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner' },
          ],
        }),
      };
    }
    const body = JSON.parse(String(init?.body || '{}'));
    if (body.response_format) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          model: 'deepseek-chat',
          choices: [{ message: { content: '{"ok":true}' } }],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        model: 'deepseek-chat',
        choices: [{ message: { content: 'OK' } }],
      }),
    };
  };

  const healthy = await runEndpointDiagnosticServer(
    {
      endpoint: 'https://api.deepseek.com/v1',
      apiKey: 'sk-deepseek-test',
      model: 'deepseek-chat',
      runChatTest: true,
      runJsonTest: true,
    },
    mockFetchHealthy,
  );

  assert.equal(healthy.ok, true);
  assert.equal(healthy.diagnosisCode, 'HEALTHY');
  assert.equal(healthy.discoveredModelsCount, 2);
  assert.equal(healthy.steps.find((s) => s.id === 'models')?.status, 'pass');
  assert.equal(healthy.steps.find((s) => s.id === 'chat')?.status, 'pass');
  assert.equal(healthy.steps.find((s) => s.id === 'json')?.status, 'pass');

  const mockFetchAuthFail: any = async () => ({
    ok: false,
    status: 401,
    text: async () => JSON.stringify({ error: { message: 'Invalid API key' } }),
    json: async () => ({ error: { message: 'Invalid API key' } }),
  });

  const authErr = await runEndpointDiagnosticServer(
    {
      endpoint: 'https://api.deepseek.com/v1',
      apiKey: 'sk-bad',
      runChatTest: false,
      runJsonTest: false,
    },
    mockFetchAuthFail,
  );
  assert.equal(authErr.ok, false);
  assert.equal(authErr.diagnosisCode, 'AUTH_ERROR');
  assert.ok(authErr.remediation.length > 0);
});

test('arena detection, env-key parity, finite cache TTL, and keyless header omission work cleanly', async () => {
  const { detectProviderFromKeyOrEndpoint, normalizeCustomLLM, readLLMConfig, scanModels } = await import('./llm');
  const { isLLMRelayAllowedHost, isRequestAuthorizedByApiToken, summarizeServerAiStatus } = await import('../shared/llmHosts');
  const { FREE_API_PROVIDERS } = await import('../src/services/freeProvidersCatalog');

  // 1. Arena auto-detection and mismatched endpoint/model recovery
  assert.equal(detectProviderFromKeyOrEndpoint(undefined, 'https://api.arena.ai/v1', 'arena-test'), 'arena');
  const normArena = normalizeCustomLLM({
    provider: 'arena',
    endpoint: 'https://openrouter.ai/api/v1',
    apiKey: 'arena-key-123',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
  });
  assert.equal(normArena?.provider, 'arena');
  assert.equal(normArena?.endpoint, 'https://api.arena.ai/v1');
  assert.equal(normArena?.model, 'arena-auto');

  // 2. readLLMConfig parity for all env provider keys + finite cacheTtlMs
  const dsCfg = readLLMConfig({ DEEPSEEK_API_KEY: 'sk-ds-test' });
  assert.ok(dsCfg?.directCustom);
  assert.equal(dsCfg?.directCustom?.endpoint, 'https://api.deepseek.com/v1');
  assert.equal(Number.isFinite(dsCfg!.cacheTtlMs), true);
  assert.equal(dsCfg!.cacheTtlMs, 1440 * 60_000);

  assert.equal(readLLMConfig({ MISTRAL_API_KEY: 'ms-test' })?.directCustom?.endpoint, 'https://api.mistral.ai/v1');
  assert.equal(readLLMConfig({ CEREBRAS_API_KEY: 'cb-test' })?.directCustom?.endpoint, 'https://api.cerebras.ai/v1');
  assert.equal(readLLMConfig({ HUGGINGFACE_API_KEY: 'hf-test' })?.directCustom?.endpoint, 'https://router.huggingface.co/v1');
  assert.equal(readLLMConfig({ GEMINI_KEY_P2: 'AIzaP2Test' })?.directCustom?.provider, 'gemini');
  assert.equal(readLLMConfig({ AGNES_API_KEY: 'ag-test' })?.directCustom?.provider, 'custom');

  // 3. Keyless OVHcloud endpoint omits Authorization header in callLLM and scanModels
  let seenAuthCall: string | undefined = 'SENTINEL';
  const fakeOvhCall: any = async (_url: string, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    seenAuthCall = h.get('authorization') ?? undefined;
    return {
      ok: true,
      status: 200,
      json: async () => okBody('Qwen3.8-27B', 'ok'),
    };
  };
  await callLLM(
    { taskType: 'general', prompt: 'hi' },
    null,
    fakeOvhCall,
    { endpoint: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1', apiKey: '', model: 'Qwen3.8-27B' },
  );
  assert.equal(seenAuthCall, undefined);

  let seenAuthScan: string | undefined = 'SENTINEL';
  const fakeOvhScan: any = async (_url: string, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    seenAuthScan = h.get('authorization') ?? undefined;
    return {
      ok: true,
      status: 200,
      json: async () => ({ data: [{ id: 'Qwen3.8-27B' }] }),
    };
  };
  const scanRes = await scanModels({ endpoint: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1', apiKey: '' }, fakeOvhScan);
  assert.equal(scanRes.success, true);
  assert.equal(seenAuthScan, undefined);

  // 4. Shared relay allow-list covers every host in FREE_API_PROVIDERS
  for (const p of FREE_API_PROVIDERS) {
    const normalized = p.endpoint.replace('<ACCOUNT_ID>', 'acct');
    const host = new URL(normalized).hostname;
    assert.equal(isLLMRelayAllowedHost(host), true, `Expected relay allow-list to include ${host}`);
  }

  // 5. Shared API token auth & status summary helpers
  assert.equal(isRequestAuthorizedByApiToken({ 'x-api-token': 'secret-token-123' }, { KONKLANCER_API_TOKEN: 'secret-token-123' }), true);
  assert.equal(isRequestAuthorizedByApiToken({ 'x-api-token': 'wrong-token' }, { KONKLANCER_API_TOKEN: 'secret-token-123' }), false);
  assert.equal(isRequestAuthorizedByApiToken({}, { KONKLANCER_API_TOKEN: 'secret-token-123' }), false);
  const summary = summarizeServerAiStatus({ DEEPSEEK_API_KEY: 'sk-ds' });
  assert.equal(summary.configured, true);
  assert.equal(summary.activeCount, 1);
  assert.equal(summary.providers.deepseek, true);
});

test('callLLM auto-discovers an allowed workspace chat model on HTTP 403 model not allowed', async () => {
  const seenModels: string[] = [];
  let scanCalls = 0;
  const fakeFetch: any = async (url: string, init?: RequestInit) => {
    if (url.endsWith('/models')) {
      scanCalls += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: [
            { id: 'text-embedding-3-small' },
            { id: 'whisper-1' },
            { id: 'allowed-chat-model' },
          ],
        }),
      };
    }
    const body = JSON.parse(String(init?.body || '{}'));
    seenModels.push(body.model);
    if (body.model === 'gpt-4o-mini') {
      return {
        ok: false,
        status: 403,
        text: async () => JSON.stringify({ error: { message: 'model not allowed for this workspace' } }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => okBody(body.model, 'workspace recovery ok'),
    };
  };

  const res = await callLLM(
    { taskType: 'general', prompt: 'hello' },
    null,
    fakeFetch,
    {
      provider: 'custom',
      endpoint: 'https://api.example-proxy.com/v1',
      apiKey: 'sk-workspace-key',
      model: 'gpt-4o-mini',
    },
  );
  assert.equal(scanCalls, 1);
  assert.deepEqual(seenModels, ['gpt-4o-mini', 'allowed-chat-model']);
  assert.equal(res.model, 'allowed-chat-model');
  assert.equal(res.text, 'workspace recovery ok');
});

test('callLLM skips response_format for Claude models and recovers from output_config.format.schema 400', async () => {
  const bodies: any[] = [];
  const claudeFetch: any = async (_url: string, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body || '{}')));
    return {
      ok: true,
      status: 200,
      json: async () => okBody('claude-fable-5-2', '{"ok":true}'),
    };
  };
  await callLLM(
    { taskType: 'general', prompt: 'return json', json: true },
    null,
    claudeFetch,
    { provider: 'arena', endpoint: 'https://api.arena.ai/v1', apiKey: 'sk-test', model: 'claude-fable-5-2' },
  );
  assert.equal(bodies[0].response_format, undefined);

  let attempts = 0;
  const schemaErrFetch: any = async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body || '{}'));
    attempts += 1;
    if (attempts === 1) {
      assert.ok(body.response_format);
      return {
        ok: false,
        status: 400,
        text: async () => JSON.stringify({
          error: { message: "output_config.format.schema: For 'object' type, 'additionalProperties' must be explicitly set to false" },
        }),
      };
    }
    assert.equal(body.response_format, undefined);
    return {
      ok: true,
      status: 200,
      json: async () => okBody('custom-model', '{"ok":true}'),
    };
  };
  const recovered = await callLLM(
    { taskType: 'general', prompt: 'return json', json: true },
    null,
    schemaErrFetch,
    { provider: 'custom', endpoint: 'https://api.example-proxy.com/v1', apiKey: 'sk-test', model: 'custom-model' },
  );
  assert.equal(attempts, 2);
  assert.equal(recovered.text, '{"ok":true}');
});


