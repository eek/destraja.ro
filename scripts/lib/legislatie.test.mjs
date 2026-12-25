// Oprirea portalului după un refuz (lib/legislatie.mjs): starea ține de la o rulare la alta. Fără rețea: fetch e înlocuit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PORTAL_STATE, PortalError, politeFetch, portalOff, portalOffRo, requestStats } from './legislatie.mjs';

const URL_ACT = 'https://legislatie.just.ro/Public/DetaliiDocument/171282';
const pace = { turn: async () => {}, done: () => {} };
function setup(t, status) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-'));
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(url);
    return new Response('x', { status: status.now });
  });
  t.mock.method(console, 'warn', () => {});
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { calls, opts: { state: path.join(dir, 'portal-just.json'), pace } };
}

test('după un 403 nu mai pleacă nicio cerere, nici mâine, până nu e șters fișierul de stare', async (t) => {
  const status = { now: 403 };
  const { calls, opts } = setup(t, status);
  assert.equal((await politeFetch(URL_ACT, {}, opts)).status, 403);
  assert.match(portalOff(opts.state).motiv, /HTTP 403/);
  const before = requestStats.count;
  // Adresa SOAP răspundea încă pe 24 decembrie: nici ea nu mai e cerută.
  status.now = 200;
  await assert.rejects(politeFetch('https://legislatie.just.ro/apiws/FreeWebService.svc/SOAP', { method: 'POST' }, opts), PortalError);
  assert.equal(requestStats.count, before);
  assert.equal(calls.length, 1);
  fs.rmSync(opts.state);
  assert.equal((await politeFetch(URL_ACT, {}, opts)).status, 200);
});

test('o pană (500, 502) nu oprește portalul; o stare stricată îl ține oprit', async (t) => {
  const status = { now: 502 };
  const { calls, opts } = setup(t, status);
  await politeFetch(URL_ACT, {}, opts);
  assert.equal(portalOff(opts.state), null);
  fs.writeFileSync(opts.state, '{');
  await assert.rejects(politeFetch(URL_ACT, {}, opts), /starea lui nu se poate citi/);
  assert.equal(calls.length, 1);
});

test('starea din repo se citește: oprit sau pornit, nu stricat', () => {
  const s = portalOff(PORTAL_STATE);
  if (s) assert.match(s.oprit, /^\d{4}-\d{2}-\d{2}$/);
});

test('starea, pentru raportul zilei: de când nu-l mai întrebăm; nimic cât e pornit', (t) => {
  const { opts } = setup(t, { now: 200 });
  assert.equal(portalOffRo(opts.state), null);
  fs.writeFileSync(opts.state, '{"oprit":"2026-12-22","motiv":"HTTP 403"}');
  assert.equal(portalOffRo(opts.state), 'Portalul Legislativ, sursa de rezervă, nu mai e întrebat de aici din 22 decembrie 2026, când a refuzat programele');
  fs.writeFileSync(opts.state, 'stricat');
  assert.equal(portalOffRo(opts.state), 'Portalul Legislativ, sursa de rezervă, nu mai e întrebat de aici de când a refuzat programele');
});
