// Abrogarea unui act din starea lui în bibliotecă, pentru rândul de pe pagina proiectului: node --test scripts/lib/
import test from 'node:test';
import assert from 'node:assert/strict';
import { repealOf } from './acte-abrogate.mjs';

const TODAY = '2026-12-19';
const trace = (x) => ({ broken_by_id: 7, broken_on: null, published_on: null, repeal_suspect: false, ...x });
const of = (x) => repealOf({ dated: true, today: TODAY, trace: trace(), ...x });

test('ziua e cea din care se aplică abrogarea, nu cea a apariției legii', () => {
  // Legea nr. 50/1991, prin Legea nr. 169/2026, apărută pe 10 august 2026.
  const lege50 = { status: { status: 'abrogat', by: 7, from: '2026-08-25' }, trace: trace({ published_on: '2026-08-10' }) };
  assert.deepEqual(of(lege50), { by: 7, on: '2026-08-25', published: '2026-08-10' });
  // În datele vechi, status_from era uneori ziua publicării: contează doar ziua citită în textul legii.
  const old = { dated: false, status: { status: 'abrogat', by: 7, from: '2016-11-03' }, trace: trace({ broken_on: '2024-01-01', published_on: '2016-11-03' }) };
  assert.equal(of(old).on, '2024-01-01');
  assert.equal(of({ ...old, trace: trace() }), null);
  // În cele noi, o abrogare fără zi sigură se spune fără zi.
  assert.deepEqual(of({ status: { status: 'abrogat', by: 7, from: null } }), { by: 7, on: null, published: null });
  // Ziua bibliotecii, sau lipsa ei, contează și când clauza spune altceva (OG nr. 15/2002).
  const clause = trace({ broken_on: '2026-01-01' });
  assert.equal(of({ status: { status: 'abrogat', by: 7, from: '2026-10-01' }, trace: clause }).on, '2026-10-01');
  assert.equal(of({ status: { status: 'abrogat', by: 7, from: null }, trace: clause }).on, null);
});

test('o abrogare viitoare se spune cu ziua ei', () => {
  const later = { by: 9, on: '2027-01-10', published: '2026-12-11' };
  assert.deepEqual(of({ status: { status: 'in_vigoare' }, pending: later }), later);
  // Datele vechi dau actul drept abrogat din ziua publicării (Legea nr. 134/2004, prin Legea nr. 223/2026).
  const old = { dated: false, status: { status: 'abrogat', by: 9, from: '2026-12-11' }, trace: trace({ broken_by_id: 9, broken_on: '2027-01-10', published_on: '2026-12-11', repeal_suspect: true }) };
  assert.deepEqual(of(old), later);
});

test('fără stare sigură nu spunem nimic', () => {
  for (const status of [null, { status: null }, { status: 'necunoscut' }, { status: 'in_vigoare' }, { status: 'respins' }]) assert.equal(of({ status }), null);
  // Un act schimbat mult după „abrogare”: starea greșește.
  assert.equal(of({ status: { status: 'abrogat', by: 7, from: '2009-01-01' }, trace: trace({ broken_on: '2009-01-01', repeal_suspect: true }) }), null);
});
