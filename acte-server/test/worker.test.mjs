// Paginile actelor prin Worker (worker/acte.ts): ETag-ul comparat slab, parametrii de urmărire, originea lentă. Restul
// purtării lui e în scripts/lib/acte-proxy.test.mjs. fetch și caches.default sunt înlocuite aici.
import { register } from 'node:module';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { CACHE_PARAMS } from '../lib/server.mjs';

register('../../scripts/lib/ts-resolve.mjs', import.meta.url);
const { handleActe, cacheKeyUrl, KNOWN_PARAMS } = await import('../../worker/acte.ts');

const store = new Map();
globalThis.caches = {
  default: {
    match: async (req) => store.get(req.url)?.clone(),
    put: async (req, res) => void store.set(req.url, new Response(await res.arrayBuffer(), res)),
  },
};
let calls = 0;
let origin = null;
globalThis.fetch = async (url, init) => (calls++, origin(String(url), init));
const env = { ACTE_ORIGIN: 'https://acte-origin.test', ACTE_ORIGIN_KEY: 'k'.repeat(64), ASSETS: { fetch: async () => new Response('', { status: 404 }) } };
const waits = [];
const call = (path, headers = {}) => {
  const url = new URL(`https://destraja.ro${path}`);
  return handleActe(new Request(url, { headers }), env, { waitUntil: (p) => waits.push(p) }, url);
};
const page = (body, etag) => new Response(body, { headers: { 'content-type': 'text/html', 'cache-control': 'public, max-age=300', etag } });
beforeEach(() => {
  store.clear();
  calls = 0;
});

test('ETag slab (W/"…", trimis de Cloudflare la paginile recomprimate) și liste: 304', async () => {
  origin = () => page('<p>Legea 95</p>', '"abc"');
  await call('/acte/lege-95-2006');
  await Promise.all(waits.splice(0));
  for (const tag of ['"abc"', 'W/"abc"', '"altul", W/"abc"']) assert.equal((await call('/acte/lege-95-2006', { 'if-none-match': tag })).status, 304, tag);
  assert.equal((await call('/acte/lege-95-2006', { 'if-none-match': 'W/"altul"' })).status, 200);
  assert.equal(calls, 1);
});

test('fbclid și utm_source nu fac altă copie; parametrii serverului da', () => {
  const key = (q) => cacheKeyUrl(new URL(`https://destraja.ro/acte/cod-fiscal-2015/text${q}`));
  assert.equal(key('?fbclid=x1&utm_source=fb&pagina=2'), key('?pagina=2'));
  assert.notEqual(key('?pagina=2'), key('?pagina=3'));
  assert.notEqual(key('?articol=15'), key(''));
});

test('o origine lentă nu ține vizitatorul în loc: primește copia veche, iar cea nouă intră în cache după', async () => {
  origin = () => page('<p>v1</p>', '"v1"');
  await call('/acte/lege-95-2006');
  await Promise.all(waits.splice(0));
  const realNow = Date.now;
  Date.now = () => realNow() + 301_000;
  try {
    let answer;
    origin = () => new Promise((resolve) => (answer = () => resolve(page('<p>v2</p>', '"v2"'))));
    const slow = await call('/acte/lege-95-2006');
    assert.equal(slow.headers.get('x-acte-cache'), 'STALE');
    assert.equal(await slow.text(), '<p>v1</p>');
    answer();
    await Promise.all(waits.splice(0));
    await Promise.all(waits.splice(0));
    const next = await call('/acte/lege-95-2006');
    assert.equal(next.headers.get('x-acte-cache'), 'HIT');
    assert.equal(await next.text(), '<p>v2</p>');
  } finally {
    Date.now = realNow;
  }
});

test('parametrii din cheia cache-ului: aceiași pe server și în Worker', () => {
  assert.deepEqual([...KNOWN_PARAMS].filter((x) => x !== 'v').sort(), [...CACHE_PARAMS].sort());
});
