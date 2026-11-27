import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { DatabaseSync } from 'node:sqlite';
import { publicAiWords } from '../app/lib/ai-vocabulary.mjs';

const require = createRequire(import.meta.url);
const body = { sentence: 'Hello.', systemPrompt: 'Translate.', model: 'legacy-model', maxTokens: 500 };
const answer = { choices: [{ message: { content: 'Привет.' } }] };

function load(file, env, fetch, clock = Date, dependencies = {}) {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports, require: (id) => dependencies[id] ?? require(id), process: { env }, Date: clock,
    fetch, URL, Response, Request, Buffer, AbortSignal, TextDecoder, console: { warn() {} },
  });
  return exports;
}

test('AI exercises send only public vocabulary, including when saved rows contain personal data', async () => {
  const calls = [];
  const row = {
    word: 'apple', display: 'apple', base: 'private@example.test', pos: 'Private Name',
    translations: '["personal translation"]', sentence: 'My email is private@example.test.',
  };
  const rejected = { ...row, word: 'private@example.test', display: 'private@example.test' };
  const user = { id: 'private-account', login: 'private-login' };
  const deps = {
    './ai-engine': { callAiEngine: async (request) => { calls.push(request); return { ok: false }; } },
    './ai-guard': { checkAiSpend: () => null },
    './ai-usage': {}, './ai-json': {}, './usual-translation': {},
    './cloze': { EXAMPLES_BATCH: 8 }, './profanity.mjs': { censorTranslations: (values) => values },
    './db': {
      all: () => [rejected, row],
      one: (sql, _, word) => sql.includes('FROM saved_words') ? (word === row.word ? row : rejected) : null,
    },
    './ai-vocabulary.mjs': {
      publicAiWords: (words) => publicAiWords(words, () => {
        const db = new DatabaseSync(':memory:');
        db.exec(`CREATE TABLE translation (written_rep TEXT, lexentry TEXT, is_good INTEGER);
                 INSERT INTO translation VALUES ('apple', 'eng/apple__Noun__1', 1);`);
        return db;
      }),
    },
  };
  const read = (name) => load(`../app/lib/${name}.ts`, {}, null, Date, deps);
  await read('examples').generateExamples(user, [rejected.word, row.word]);
  await read('translations-refresh').refreshTranslations(user, [rejected.word, row.word]);
  const { generateMnemonic } = read('mnemonics');
  await generateMnemonic(user, row.word);
  assert.equal((await generateMnemonic(user, rejected.word)).status, 422);
  assert.deepEqual(calls.map(({ sentence }) => JSON.parse(sentence)), [
    [{ id: 1, word: 'apple' }], [{ id: 1, word: 'apple' }], { word: 'apple' },
  ]);
  assert.doesNotMatch(JSON.stringify(calls), /private|personal translation/i);
});

test('Dahl can switch models only when the primary model is at capacity', async () => {
  for (const code of ['model_concurrency', 'parallel_key_limit']) {
    const models = [];
    const client = load('../app/lib/ai-engine.ts', {
      DAHL_API_KEY: 'test-key', DAHL_MODEL: 'primary', DAHL_FALLBACK_MODEL: 'fallback',
    }, async (url, options) => {
      assert.equal(url, 'https://inference.dahl.global/v1/chat/completions');
      models.push(JSON.parse(options.body).model);
      return models.length === 1 ? Response.json({ error: { code } }, { status: 429 }) : Response.json(answer);
    });
    const result = await client.callAiEngine(body);
    if (code === 'model_concurrency') {
      assert.deepEqual(models, ['primary', 'fallback']);
      assert.equal(result.model, 'fallback');
    } else {
      assert.deepEqual(models, ['primary']);
      assert.equal(result.ok, false);
    }
  }
});

function engine(env = {}, response = answer) {
  const calls = [];
  const api = load('../ai-engine/app/api/analyze/route.ts', {
    AI_ENGINE_SECRET: 'test-secret', OPENROUTER_API_KEY: 'test-openrouter', ...env,
  }, async (url, options) => {
    calls.push({ url, options });
    if (response instanceof Error) throw response;
    return response instanceof Response ? response : Response.json(response);
  });
  return {
    calls,
    post: (data = body, secret = 'test-secret') => api.POST(new Request('https://engine.test/api/analyze', {
      method: 'POST', headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })),
  };
}

test('relay uses OpenRouter and forwards task parameters', async () => {
  const api = engine();
  assert.equal((await api.post({ ...body, temperature: 0.7 })).status, 200);
  assert.equal(api.calls.length, 1);
  const { url, options } = api.calls[0];
  assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(options.headers.Authorization, 'Bearer test-openrouter');
  const sent = JSON.parse(options.body);
  assert.equal(sent.model, 'deepseek/deepseek-v4-flash');
  assert.equal(sent.temperature, 0.7);
  assert.equal(sent.max_tokens, 500);
  assert.deepEqual(sent.messages, [{ role: 'system', content: body.systemPrompt }, { role: 'user', content: body.sentence }]);
});

test('relay supports an explicitly configured OpenRouter model', async () => {
  const api = engine({ OPENROUTER_MODEL: ' custom-model ' });
  await api.post();
  assert.equal(JSON.parse(api.calls[0].options.body).model, 'custom-model');
});

test('relay requires its OpenRouter key', async () => {
  const api = engine({ OPENROUTER_API_KEY: '' });
  assert.equal((await api.post()).status, 500);
  assert.equal(api.calls.length, 0);
});

test('authorization and malformed requests never reach the provider', async () => {
  const api = engine();
  assert.equal((await api.post(body, 'wrong')).status, 401);
  assert.equal((await api.post({ ...body, maxTokens: 0 })).status, 400);
  assert.equal(api.calls.length, 0);
});

test('relay returns provider failures without recursive fallback', async () => {
  for (const response of [new Response('', { status: 402 }), new Response('', { status: 429 }), new Error('network'), {}, { choices: [{ message: { content: '  ' } }] }]) {
    const api = engine({}, response);
    assert.equal((await api.post()).status, 502);
    assert.equal(api.calls.length, 1);
    assert.equal(api.calls[0].url, 'https://openrouter.ai/api/v1/chat/completions');
  }
});

test('direct client preserves token usage without inventing a zero dollar cost', async () => {
  for (const cost of [undefined, null, 0, 0.01]) {
    const client = load('../app/lib/ai-engine.ts', { DAHL_API_KEY: 'test-dahl' }, async () => Response.json({ ...answer, usage: { prompt_tokens: 20, completion_tokens: 10, cost } }));
    const result = await client.callAiEngine(body);
    assert.equal(result.ok, true);
    assert.equal(result.usage.promptTokens, 20);
    assert.equal(result.usage.completionTokens, 10);
    assert.equal(result.usage.costUsd, typeof cost === 'number' ? cost : undefined);
  }
});

test('absent and invalid usage remain unknown', async () => {
  for (const usage of [undefined, {}, { prompt_tokens: null, completion_tokens: 1 }, { prompt_tokens: -1, completion_tokens: 2 }]) {
    const api = engine({}, { ...answer, usage });
    const data = await (await api.post()).json();
    assert.equal(data.analysis, 'Привет.');
    assert.equal(data.usage, undefined);
  }
});


test('main application calls Dahl directly even when legacy engine settings exist', async () => {
  const calls = [];
  const client = load('../app/lib/ai-engine.ts', {
    DAHL_API_KEY: 'test-direct', DAHL_MODEL: ' custom-model ',
    AI_ENGINE_URL: 'https://blocked.vercel.app/api/analyze', AI_ENGINE_SECRET: 'unused',
  }, async (url, options) => {
    calls.push({ url, options });
    return Response.json(answer);
  });
  const result = await client.callAiEngine({ ...body, temperature: 0.7, userId: 'private-user' });
  assert.equal(result.ok, true);
  assert.equal(result.analysis, 'Привет.');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://inference.dahl.global/v1/chat/completions');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer test-direct');
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    model: 'custom-model', max_tokens: 500, temperature: 0.7,
    chat_template_kwargs: { enable_thinking: false },
    messages: [{ role: 'system', content: body.systemPrompt }, { role: 'user', content: body.sentence }],
  });
});

test('short mnemonic requests disable reasoning so the token budget produces visible content', async () => {
  const client = load('../app/lib/ai-engine.ts', { DAHL_API_KEY: 'test-direct' }, async (_url, options) => {
    const sent = JSON.parse(options.body);
    assert.equal(sent.max_tokens, 700);
    assert.equal(sent.chat_template_kwargs?.enable_thinking, false);
    return Response.json({
      choices: [{ finish_reason: 'stop', message: { content: '{"mnemonic":"Подсказка"}' } }],
      usage: { prompt_tokens: 1997, completion_tokens: 132 },
    });
  });
  const result = await client.callAiEngine({ ...body, maxTokens: 700 });
  assert.equal(result.ok, true);
  assert.equal(result.analysis, '{"mnemonic":"Подсказка"}');
  assert.equal(result.usage.completionTokens, 132);
});

test('translation refresh requests also disable reasoning and preserve their batch token limit', async () => {
  const translations = JSON.stringify([{ id: 1, pos: 'гл.', translations: ['винить'] }]);
  const client = load('../app/lib/ai-engine.ts', { DAHL_API_KEY: 'test-direct' }, async (_url, options) => {
    const sent = JSON.parse(options.body);
    assert.equal(sent.max_tokens, 1500);
    assert.equal(sent.chat_template_kwargs?.enable_thinking, false);
    assert.equal(JSON.parse(sent.messages[1].content).length, 15);
    return Response.json({ choices: [{ message: { content: translations } }] });
  });
  const result = await client.callAiEngine({
    ...body,
    maxTokens: 1500,
    sentence: JSON.stringify(Array.from({ length: 15 }, (_, i) => ({ id: i + 1, word: 'blame' }))),
  });
  assert.equal(result.ok, true);
  assert.equal(result.analysis, translations);
});

test('direct client handles provider errors and invalid output without fallback', async () => {
  for (const response of [new Response('', { status: 402 }), new Response('', { status: 429 }), new Error('network'), {}, { choices: [{ message: { content: '  ' } }] }, new Response('invalid json')]) {
    let calls = 0;
    const client = load('../app/lib/ai-engine.ts', { DAHL_API_KEY: 'test-direct' }, async () => {
      calls++;
      if (response instanceof Error) throw response;
      return response instanceof Response ? response : Response.json(response);
    });
    assert.equal((await client.callAiEngine(body)).ok, false);
    assert.equal(calls, 1);
  }
});

function failover(fetcher, env = {}) {
  return load('../app/lib/ai-engine.ts', { DAHL_API_KEY: 'dahl', AI_ENGINE_URL: 'https://relay.test/api/analyze', AI_ENGINE_SECRET: 'relay-secret', ...env }, fetcher);
}
const relayAnswer = { analysis: 'Резервный ответ', provider: 'openrouter', model: 'deepseek/deepseek-v4-flash', usage: { promptTokens: 12, completionTokens: 8, costUsd: 0.001 } };

test('availability failures trigger exactly one relay call and preserve usage', async () => {
  for (const failure of [402, 401, 408, 429, 500, 503, 'network', 'empty', 'json', 'embedded']) {
    const calls = [];
    const client = failover(async (url, options) => {
      calls.push({ url, options });
      if (calls.length === 2) return Response.json(relayAnswer);
      if (failure === 'network') throw Error('offline');
      if (failure === 'empty') return Response.json({});
      if (failure === 'json') return new Response('invalid');
      if (failure === 'embedded') return Response.json({ ...answer, error: { code: 500 } });
      return new Response('', { status: failure });
    });
    const result = await client.callAiEngine({ ...body, userId: 'private', temperature: 0.7 });
    assert.equal(result.ok, true);
    assert.equal(result.provider, 'openrouter');
    assert.equal(result.usage.costUsd, 0.001);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].options.headers.Authorization, 'Bearer relay-secret');
    const sent = JSON.parse(calls[1].options.body);
    assert.equal(sent.userId, undefined);
    assert.equal(sent.temperature, 0.7);
    assert.equal(sent.maxTokens, body.maxTokens);
  }
});

test('bad requests and moderation do not use a fallback', async () => {
  for (const response of [new Response('', { status: 400 }), new Response('', { status: 403 }), Response.json({ choices: [{ finish_reason: 'content_filter' }] })]) {
    let calls = 0;
    const client = failover(async () => { calls++; return response; });
    assert.equal((await client.callAiEngine(body)).ok, false);
    assert.equal(calls, 1);
  }
});

test('successful Dahl response never calls relay', async () => {
  let calls = 0;
  const client = failover(async () => { calls++; return Response.json(answer); });
  assert.equal((await client.callAiEngine(body)).provider, 'dahl');
  assert.equal(calls, 1);
});

test('missing Dahl key uses relay and both failures return a single error', async () => {
  const client = failover(async () => Response.json(relayAnswer), { DAHL_API_KEY: '' });
  assert.equal((await client.callAiEngine(body)).ok, true);
  let calls = 0;
  const broken = failover(async () => { calls++; throw Error('offline'); });
  assert.equal((await broken.callAiEngine(body)).ok, false);
  assert.equal(calls, 2);
});

test('circuit breaker skips unavailable Dahl after three failures', async () => {
  const urls = [];
  const client = failover(async url => {
    urls.push(url);
    return url.includes('relay.test') ? Response.json(relayAnswer) : new Response('', { status: 503 });
  });
  for (let i = 0; i < 4; i++) assert.equal((await client.callAiEngine(body)).ok, true);
  assert.equal(urls.filter(url => url.includes('dahl.global')).length, 3);
  assert.equal(urls.filter(url => url.includes('relay.test')).length, 4);
});

test('relay rejects embedded errors and disables reasoning', async () => {
  const api = engine({}, { ...answer, error: { code: 500 } });
  assert.equal((await api.post()).status, 502);
  assert.deepEqual(JSON.parse(api.calls[0].options.body).reasoning, { enabled: false });
});

test('breaker permits one probe and restores Dahl after cooldown', async () => {
  let now = 1000;
  let recovered = false;
  let dahlCalls = 0;
  const clock = class extends Date { static now() { return now; } };
  const client = load('../app/lib/ai-engine.ts', { DAHL_API_KEY: 'test', AI_ENGINE_URL: 'https://relay.test/api/analyze', AI_ENGINE_SECRET: 'secret' }, async url => {
    if (url.includes('relay.test')) return Response.json(relayAnswer);
    dahlCalls++;
    return recovered ? Response.json(answer) : new Response('', { status: 503 });
  }, clock);
  for (let i = 0; i < 4; i++) await client.callAiEngine(body);
  assert.equal(dahlCalls, 3);
  now += 60001;
  recovered = true;
  assert.equal((await client.callAiEngine(body)).provider, 'dahl');
  assert.equal((await client.callAiEngine(body)).provider, 'dahl');
  assert.equal(dahlCalls, 5);
});

test('relay failures and malformed responses cannot masquerade as success', async () => {
  for (const result of [{ ...relayAnswer, error: 'failed' }, { analysis: 'partial' }, { ...relayAnswer, analysis: '  ' }]) {
    const client = failover(async () => Response.json(result), { DAHL_API_KEY: '' });
    assert.equal((await client.callAiEngine(body)).ok, false);
  }
});
