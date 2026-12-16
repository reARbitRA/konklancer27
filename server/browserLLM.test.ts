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

