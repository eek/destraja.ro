import test from 'node:test';
import assert from 'node:assert/strict';
import { caseFaults, repealDays } from './case-checks.mjs';

const BILL = { id: 'BV-1', ch: 'bill_targets_repealed_unit', ts: 'og-18-2009', bo: '2025-08-03', bb: 'Ordinul nr. 1.066/2025', rg: '2025-10-01', kt: 'og-18-2009|art-3/alin-1', vn: 'Modifică art. 3 alin. (1), dar alineatul e abrogat.' };
const CARDS = { [BILL.kt]: { s: 'Art. 3 alin. (1) a fost abrogat la 3 august 2025 prin Ordinul nr. 1.066/2025.' } };
const ROW = { id: 'BV-1', kind: 'proiect', topic: 'Sănătate', name: 'Rezidențiatul', place: 'Pl-x 222/2020 · OG nr. 18/2009', text: 'Vrea să schimbe art. 3 alin. (1), care a dispărut în 2025.' };
const PROOF = { links: [{ label: 'Legea', href: '/acte/og-18-2009' }], quotes: [{ label: 'Ce scrie', text: 'La articolul 3, alineatul (1) se modifică', mark: [15, 28] }] };

const faults = (bill = {}, { cards = CARDS, dates = {}, row = {}, proof = {} } = {}) => {
  const r = { ...BILL, ...bill };
  return caseFaults({ broken: [], bills: [r], cycles: [], conflicts: [] }, { cards, dates, rows: [{ ...ROW, ...row }], proofs: { 'BV-1': { ...PROOF, ...proof } } }).get('BV-1') ?? [];
};

test('un caz bun trece', () => assert.deepEqual(faults(), []));

test('cazul din 24 decembrie 2026: altă zi în fișă și nicio lege care a abrogat', () => {
  assert.deepEqual(faults({ bb: '' }, { cards: { [BILL.kt]: { s: 'Art. 3 alin. (1) a fost abrogat (nu mai apare din forma din 19 decembrie 2025).' } } }), [
    'știm ziua schimbării (3 august 2025), dar nu și actul care a făcut-o',
    'fișa spune 19 decembrie 2025, iar datele 3 august 2025',
  ]);
});

test('ziua din notă, registrul citit de om și ziua depunerii', () => {
  assert.deepEqual(faults({ vn: 'Alineatul a fost abrogat la 1 ianuarie 2024.' }), ['nota spune 1 ianuarie 2024, iar datele 3 august 2025']);
  const act = { ch: 'bill_amends_repealed_act', ts: 'lege-263-2010' };
  assert.deepEqual(faults(act, { cards: {}, dates: { 'lege-263-2010': { on: '2024-09-01' } } }), ['în date-legi.json abrogarea e la 1 septembrie 2024, iar în date la 3 august 2025']);
  assert.deepEqual(faults({ rg: '2025-01-10' }), ['la depunere proiectul se potrivea cu legea, dar e trecut ca greșit']);
  assert.deepEqual(faults({ rg: '2025-01-10', dp: '2025-08-03' }), []);
  assert.deepEqual(faults({ dp: '2025-08-03' }), ['e trecut ca depășit, dar legea nu s-a schimbat după depunere']);
  assert.deepEqual(faults({ ab: 1, io: '2025-01-01' }), ['e trecut ca scris după abrogare, dar zilele nu arată asta']);
});

test('ce vede cititorul: text de lucru, trimiterea nesubliniată, rândul lipsă', () => {
  assert.match(faults({}, { row: { text: 'Vrea să schimbe art. 73^2.' } })[0], /text de lucru/);
  assert.deepEqual(faults({}, { proof: { quotes: [{ label: '', text: 'alt text', mark: null }] } }), ['trimiterea nu se vede în niciun citat']);
  assert.deepEqual(faults({}, { proof: { links: [] } }), ['dovada n-are legături']);
  assert.deepEqual(faults({}, { row: { name: '' } }), ['rândul din listă e incomplet']);
});

test('repealDays citește zilele abrogărilor, oricum ar fi scrise', () => {
  assert.deepEqual(repealDays('abrogată la 12 ianuarie 2025 prin Legea nr. 331/2024; modificată la 3 mai 2025'), ['2025-01-12']);
  assert.deepEqual(repealDays('abrogată la 2025-01-12'), ['2025-01-12']);
  assert.deepEqual(repealDays('se aplică de la 3 mai 2025'), []);
});
