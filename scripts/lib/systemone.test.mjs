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
