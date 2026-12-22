import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callBrowserLLM, scanModelsDirect } from '../src/services/browserLLM';

const directProfile = {
  provider: 'groq',
  endpoint: 'https://api.groq.com/openai/v1',
  apiKey: 'test-user-provider-key',
  model: 'llama-3.3-70b-versatile',
};

test('selected profile sends the LLM request directly to its provider', async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedHeaders: Headers | undefined;
  let capturedBody: any;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedHeaders = new Headers(init?.headers);
    capturedBody = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      choices: [{ message: { content: 'direct provider response' } }],
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;

  try {
    const result = await callBrowserLLM({
      prompt: 'hello',
      overrideConfig: directProfile,
    });
    assert.equal(capturedUrl, 'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(capturedHeaders?.get('authorization'), 'Bearer test-user-provider-key');
    assert.equal(capturedBody.model, directProfile.model);
    assert.equal(result.text, 'direct provider response');
    assert.equal(result.provider, 'groq');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('model discovery requests the selected provider directly', async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedHeaders: Headers | undefined;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedHeaders = new Headers(init?.headers);
    return new Response(JSON.stringify({
      data: [{ id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B' }],
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;

  try {
    const result = await scanModelsDirect(directProfile);
    assert.equal(capturedUrl, 'https://api.groq.com/openai/v1/models');
    assert.equal(capturedHeaders?.get('authorization'), 'Bearer test-user-provider-key');
    assert.equal(result.success, true);
    assert.equal(result.models[0]?.id, 'llama-3.3-70b-versatile');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('direct provider failures are surfaced instead of replaced with mock answers', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch;

  try {
    await assert.rejects(
      callBrowserLLM({ prompt: 'hello', overrideConfig: directProfile }),
      /Failed to fetch/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('detectProviderClient and parseJsonLooseClient handle custom endpoints and reasoning blocks', async () => {
  const { detectProviderClient, parseJsonLooseClient } = await import('../src/services/browserLLM');

  assert.equal(detectProviderClient('https://api.together.xyz/v1', undefined, 'sk-together-123'), 'custom');
  assert.equal(detectProviderClient('https://generativelanguage.googleapis.com/v1beta', undefined, 'custom-proxy-token'), 'gemini');

  const parsed = parseJsonLooseClient<{ ok: boolean; score: number }>(
    '<think>\nreasoning step 1...\n</think>\n```json\n{"ok": true, "score": 95}\n```',
  );
  assert.deepEqual(parsed, { ok: true, score: 95 });

  const unclosed = parseJsonLooseClient<{ tag: string }>('{"tag":"Backend"}\n<think>unfinished thought');
  assert.deepEqual(unclosed, { tag: 'Backend' });
});

test('callBrowserLLM retries without response_format when upstream returns HTTP 400 JSON-mode error', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    calls++;
    const body = JSON.parse(String(init?.body || '{}'));
    if (calls === 1) {
      assert.ok(body.response_format, 'first attempt sends response_format');
      return new Response(JSON.stringify({ error: { message: 'response_format json_object is not supported' } }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    }
    assert.equal(body.response_format, undefined, 'retry removes response_format');
    return new Response(
      JSON.stringify({
        model: 'custom-model',
        choices: [{ message: { content: '{"recovered":true}' } }],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const res = await callBrowserLLM({
      prompt: 'return json',
      json: true,
      overrideConfig: {
        provider: 'custom',
        endpoint: 'https://api.custom-example.com/v1',
        apiKey: 'sk-test',
        model: 'custom-model',
      },
    });
    assert.equal(calls, 2);
    assert.equal(res.text, '{"recovered":true}');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('runClientEndpointDiagnostic distinguishes healthy endpoints and CORS/network blocks', async () => {
  const { runClientEndpointDiagnostic } = await import('../src/services/browserLLM');
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/models')) {
      return new Response(JSON.stringify({ data: [{ id: 'custom-chat-v1' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(
      JSON.stringify({
        model: 'custom-chat-v1',
        choices: [{ message: { content: '{"ok":true}' } }],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const report = await runClientEndpointDiagnostic({
      endpoint: 'https://api.custom-example.com/v1',
      apiKey: 'sk-test',
      runChatTest: true,
      runJsonTest: true,
    });
    assert.equal(report.ok, true);
    assert.equal(report.diagnosisCode, 'HEALTHY');
    assert.equal(report.resolvedModel, 'custom-chat-v1');
  } finally {
    globalThis.fetch = originalFetch;
  }

  globalThis.fetch = (async () => {
    throw new TypeError('Failed to fetch');
  }) as typeof fetch;

  try {
    const corsReport = await runClientEndpointDiagnostic({
      endpoint: 'https://api.custom-example.com/v1',
      apiKey: 'sk-test',
    });
    assert.equal(corsReport.ok, false);
    assert.equal(corsReport.diagnosisCode, 'CORS_OR_NETWORK');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('browserLLM detects arena endpoints and omits Authorization for keyless OVHcloud calls', async () => {
  const { detectProviderClient, resolveClientLLMConfig } = await import('../src/services/browserLLM');
  assert.equal(detectProviderClient('https://api.arena.ai/v1', undefined, 'arena-123'), 'arena');
  assert.equal(detectProviderClient('https://api.arena.ai/v1', 'auto', 'arena-123'), 'arena');
  const resolvedArena = resolveClientLLMConfig({
    provider: 'arena',
    endpoint: 'https://openrouter.ai/api/v1',
    apiKey: 'arena-123',
    model: 'openrouter/free',
  });
  assert.equal(resolvedArena?.provider, 'arena');
  assert.equal(resolvedArena?.endpoint, 'https://api.arena.ai/v1');
  assert.equal(resolvedArena?.model, 'arena-auto');

  const originalFetch = globalThis.fetch;
  let capturedAuth: string | null = 'SENTINEL';
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedAuth = new Headers(init?.headers).get('authorization');
    return new Response(
      JSON.stringify({
        model: 'Qwen3.8-27B',
        choices: [{ message: { content: 'ovh ok' } }],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const res = await callBrowserLLM({
      prompt: 'hi',
      overrideConfig: {
        endpoint: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1',
        apiKey: '',
        model: 'Qwen3.8-27B',
      },
    });
    assert.equal(res.text, 'ovh ok');
    assert.equal(capturedAuth, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('browserLLM transparently falls back to /api/llm/relay in browser mode on CORS Failed to fetch', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = (globalThis as any).window;
  const calls: Array<{ url: string; body?: any }> = [];

  (globalThis as any).window = {
    location: {
      protocol: 'https:',
      host: 'ais-dev-example.run.app',
      hostname: 'ais-dev-example.run.app',
    },
    localStorage: {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    },
  };

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, body });
    if (url.startsWith('https://api.arena.ai/')) {
      throw new TypeError('Failed to fetch');
    }
    if (url === '/api/llm/relay') {
      return new Response(
        JSON.stringify({
          ok: true,
          status: 200,
          bodyText: JSON.stringify({
            model: 'arena-auto',
            choices: [{ message: { content: 'relayed ok' } }],
          }),
          headers: { 'content-type': 'application/json' },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  }) as typeof fetch;

  try {
    const res = await callBrowserLLM({
      prompt: 'hi',
      overrideConfig: {
        provider: 'arena',
        endpoint: 'https://api.arena.ai/v1',
        apiKey: 'arena-test-key',
        model: 'arena-auto',
      },
    });
    assert.equal(res.text, 'relayed ok');
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, 'https://api.arena.ai/v1/chat/completions');
    assert.equal(calls[1].url, '/api/llm/relay');
    assert.equal(calls[1].body.target_url, 'https://api.arena.ai/v1/chat/completions');
    assert.equal(calls[1].body.req_headers.Authorization, 'Bearer arena-test-key');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = originalWindow;
  }
});

test('browserLLM auto-discovers an allowed workspace chat model on HTTP 403 model not allowed', async () => {
  const originalFetch = globalThis.fetch;
  const seenModels: string[] = [];
  let scanCalls = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/models')) {
      scanCalls += 1;
      return new Response(
        JSON.stringify({
          data: [
            { id: 'text-embedding-3-small' },
            { id: 'allowed-chat-model' },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    const body = JSON.parse(String(init?.body || '{}'));
    seenModels.push(body.model);
    if (body.model === 'gpt-4o-mini') {
      return new Response(
        JSON.stringify({ error: { message: 'model not allowed for this workspace' } }),
        { status: 403, headers: { 'content-type': 'application/json' } },
      );
    }
    return new Response(
      JSON.stringify({
        model: body.model,
        choices: [{ message: { content: 'browser recovery ok' } }],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const res = await callBrowserLLM({
      prompt: 'hi',
      overrideConfig: {
        provider: 'custom',
        endpoint: 'https://api.example-proxy.com/v1',
        apiKey: 'sk-workspace-key',
        model: 'gpt-4o-mini',
      },
    });
    assert.equal(scanCalls, 1);
    assert.deepEqual(seenModels, ['gpt-4o-mini', 'allowed-chat-model']);
    assert.equal(res.model, 'allowed-chat-model');
    assert.equal(res.text, 'browser recovery ok');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('browserLLM skips response_format for Claude models and recovers from output_config.format.schema 400', async () => {
  const originalFetch = globalThis.fetch;
  const seenBodies: any[] = [];

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    seenBodies.push(JSON.parse(String(init?.body || '{}')));
    return new Response(
      JSON.stringify({ model: 'claude-fable-5-2', choices: [{ message: { content: '{"ok":true}' } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    await callBrowserLLM({
      prompt: 'return json',
      json: true,
      overrideConfig: {
        provider: 'arena',
        endpoint: 'https://api.arena.ai/v1',
        apiKey: 'sk-test',
        model: 'claude-fable-5-2',
      },
    });
    assert.equal(seenBodies[0].response_format, undefined);

    let attempts = 0;
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}'));
      attempts += 1;
      if (attempts === 1) {
        assert.ok(body.response_format);
        return new Response(
          JSON.stringify({
            error: { message: "output_config.format.schema: For 'object' type, 'additionalProperties' must be explicitly set to false" },
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        );
      }
      assert.equal(body.response_format, undefined);
      return new Response(
        JSON.stringify({ model: 'custom-model', choices: [{ message: { content: '{"ok":true}' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const recovered = await callBrowserLLM({
      prompt: 'return json',
      json: true,
      overrideConfig: {
        provider: 'custom',
        endpoint: 'https://api.example-proxy.com/v1',
        apiKey: 'sk-test',
        model: 'custom-model',
      },
    });
    assert.equal(attempts, 2);
    assert.equal(recovered.text, '{"ok":true}');
  } finally {
    globalThis.fetch = originalFetch;
  }
});


