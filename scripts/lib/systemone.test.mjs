import { test } from 'node:test';
import assert from 'node:assert/strict';
import { client, EndpointDown, MODEL } from './systemone.mjs';

const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const QUESTIONS = { stance: { type: 'choice', instructions: '?', criteria: { critical: '', neutral: '' } } };
const READ = (a) => (a.stance ? a : null);

// Fără pauzele dintre reîncercări și fără ritmul pe minut.
async function fast(fn) {
  const orig = setTimeout;
  globalThis.setTimeout = (f) => orig(f, 0);
  try {
    return await fn();
  } finally {
    globalThis.setTimeout = orig;
  }
}

test('request: trimite modelul, starea și întrebările date și întoarce ce scoate read', async () => {
  process.env.VLLM_API_KEY = 'test';
  let sent;
  const api = client({
    fetchImpl: async (_url, init) => {
      sent = JSON.parse(init.body);
      return json(200, { answers: { stance: { choice: 'neutral', confidence: 0.9 } } });
    },
  });
  const a = await fast(() => api.request({ articol: 'x' }, QUESTIONS, READ));
  assert.equal(a.stance.choice, 'neutral');
  assert.deepEqual(sent, { model: MODEL, state: { articol: 'x' }, questions: QUESTIONS });
});

test('request: reîncearcă după 429, iar un răspuns incomplet e o eroare a cererii, nu serviciu căzut', async () => {
  process.env.VLLM_API_KEY = 'test';
  const replies = [json(429, {}), json(200, { answers: { stance: { choice: 'critical', confidence: 0.8 } } })];
  let calls = 0;
  const api = client({ fetchImpl: async () => replies[calls++] });
  assert.equal((await fast(() => api.request('s', QUESTIONS, READ))).stance.choice, 'critical');
  assert.equal(calls, 2);

  const partial = client({ fetchImpl: async () => json(200, { answers: { about: { noul: 0.5 } } }) });
  await assert.rejects(
    fast(() => partial.request('s', QUESTIONS, READ)),
    (err) => !(err instanceof EndpointDown) && /incomplet/.test(err.message),
  );
});

test('request: fără cheie, EndpointDown înainte de orice cerere', async () => {
  const saved = process.env.VLLM_API_KEY;
  delete process.env.VLLM_API_KEY;
  try {
    let calls = 0;
    const api = client({ root: '/nonexistent', fetchImpl: async () => (calls++, json(200, {})) });
    assert.equal(api.hasKey, false);
    await assert.rejects(api.request('s', QUESTIONS, READ), EndpointDown);
    assert.equal(calls, 0);
  } finally {
    if (saved !== undefined) process.env.VLLM_API_KEY = saved;
  }
});

test('request: ritmul vine din limitele spuse de serviciu, nu dintr-un număr scris de noi', async () => {
  process.env.VLLM_API_KEY = 'test';
  const orig = setTimeout;
  const pauses = [];
  globalThis.setTimeout = (f, ms) => (pauses.push(ms), orig(f, 0));
  try {
    const headers = new Headers({ 'x-ratelimit-limit-requests': '20', 'x-ratelimit-limit-tokens': '60000' });
    const reply = (input_tokens) => ({ ...json(200, { model: MODEL, answers: { stance: { choice: 'neutral' } }, usage: { input_tokens } }), headers });
    const short = client({ fetchImpl: async () => reply(500) });
    for (let i = 0; i < 2; i++) await short.request('s', QUESTIONS, READ);
    // 20 pe minut, folosite 90%: o cerere la 3,3 secunde.
    assert.ok(pauses.at(-1) > 3000 && pauses.at(-1) <= 3334, String(pauses.at(-1)));
    const long = client({ fetchImpl: async () => reply(5400) });
    for (let i = 0; i < 3; i++) await long.request('s', QUESTIONS, READ);
    // Cereri lungi: tokenii țin ritmul, 54.000 pe minut înseamnă una la 6 secunde.
    assert.ok(pauses.at(-1) > 5500, String(pauses.at(-1)));
  } finally {
    globalThis.setTimeout = orig;
  }
});

test('request: un 429 care nu se mai termină oprește clientul după 6 pauze', async () => {
  process.env.VLLM_API_KEY = 'test';
  let calls = 0;
  const api = client({ fetchImpl: async () => (calls++, json(429, {})) });
  await assert.rejects(fast(() => api.request('s', QUESTIONS, READ)), (err) => err instanceof EndpointDown && /429/.test(err.message));
  assert.equal(calls, 7);
});

test('request: răspunsul altui model nu trece drept al modelului nostru', async () => {
  process.env.VLLM_API_KEY = 'test';
  let calls = 0;
  const api = client({ fetchImpl: async () => (calls++, json(200, { model: 'vllm-sr/altul', answers: { stance: { choice: 'neutral' } } })) });
  await assert.rejects(fast(() => api.request('s', QUESTIONS, READ)), (err) => err instanceof EndpointDown && /alt model, vllm-sr\/altul/.test(err.message));
  assert.equal(calls, 1);
});
