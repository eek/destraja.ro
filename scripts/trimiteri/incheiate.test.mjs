// Cazurile care ies de pe /trimiteri își păstrează pagina (incheiate.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeCases } from './incheiate.mjs';

const loc = (id, slugs, unit = 'art-70/alin-2^1') => ({ id, target_slug: 'oug-195-2002', target_unit: unit, bills: slugs.map((slug) => ({ slug })) });
const rows = (x = {}) => ({ broken: [], bills: [], cycles: [], conflicts: [], ...x });
const run = (o) => closeCases({ old: null, confirmed: new Set(['BL-0001', 'BC-0055', 'BC-0200', 'BC-0300']), day: '2027-01-05', ...o });

test('un proiect care dispare din semnalări rămâne cu ultima dovadă', () => {
  const before = rows({ bills: [{ id: 'BL-0001', q: 'text' }] });
  const out = run({ before, now: rows() });
  assert.deepEqual(out.cases, { 'BL-0001': { on: '2027-01-05', why: 'incheiat' } });
  assert.deepEqual(out.verified_rows.bills, before.bills);
  // A doua zi nu se schimbă nimic, nici ziua încheierii.
  assert.deepEqual(run({ old: out, before: rows(), now: rows(), day: '2027-01-06' }), out);
});

test('o suprapunere rămasă cu mai puține proiecte trimite la numărul ei nou', () => {
  const before = rows({ conflicts: [loc('BC-0055', ['a', 'b', 'c'])] });
  const out = run({ before, now: rows({ conflicts: [loc('BC-0200', ['a', 'b']), loc('BC-0201', ['a', 'b'], 'art-71')] }) });
  assert.deepEqual(out.cases['BC-0055'], { on: '2027-01-05', why: 'inlocuit', next: 'BC-0200' });
  // Înlocuitorul are și el un înlocuitor, apoi dispare și acela.
  const two = run({ old: out, before: rows({ conflicts: [loc('BC-0200', ['a', 'b'])] }), now: rows({ conflicts: [loc('BC-0300', ['a', 'b', 'd'])] }), day: '2027-01-06' });
  assert.equal(two.cases['BC-0055'].next, 'BC-0300');
  assert.equal(two.cases['BC-0200'].next, 'BC-0300');
  const three = run({ old: two, before: rows({ conflicts: [loc('BC-0300', ['a', 'b', 'd'])] }), now: rows(), day: '2027-01-07' });
  assert.deepEqual(Object.values(three.cases).map((c) => c.why), ['incheiat', 'incheiat', 'incheiat']);
  assert.equal(three.cases['BC-0055'].on, '2027-01-05');
});

test('un singur proiect comun nu e aceeași suprapunere', () => {
  const out = run({ before: rows({ conflicts: [loc('BC-0055', ['a', 'b'])] }), now: rows({ conflicts: [loc('BC-0200', ['a', 'z'])] }) });
  assert.equal(out.cases['BC-0055'].why, 'incheiat');
});

test('un caz infirmat sau oprit rămâne fără dovadă, iar unul reapărut iese din arhivă', () => {
  const before = rows({ bills: [{ id: 'BL-0001', q: 'text' }, { id: 'BL-0009', q: 'greșit' }] });
  const out = run({ before, now: rows(), held: new Set(['BL-0001']) });
  assert.deepEqual(out.cases, { 'BL-0001': { on: '2027-01-05', why: 'retras' }, 'BL-0009': { on: '2027-01-05', why: 'retras' } });
  assert.deepEqual(out.verified_rows.bills, []);
  const back = run({ old: out, before: rows(), now: rows({ bills: [{ id: 'BL-0001', q: 'text' }] }) });
  assert.deepEqual(Object.keys(back.cases), ['BL-0009']);
});
