// Lista cu filtre de pe /camera (src/lib/camera-list.ts): căutarea după orice număr, ordinea, adresa și rândurile scurte.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./ts-resolve.mjs', import.meta.url);
const { EMPTY, applyFilters, fromQuery, hasCard, join, split, toLight, toQuery } = await import('../../src/lib/camera-list.ts');

const AT = { today: '2026-12-22', year: 2026 };
const bill = (numar, over = {}) => ({
  slug: numar.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace('pl-x', 'plx'),
  idp: Number(numar.match(/\d+/)[0]),
  numar,
  inregistrat: `${numar.slice(-4)}-10-05`,
  titlu: 'Proiect de Lege',
  url: '',
  an: Number(numar.slice(-4)),
  stage: 'comisii',
  page: '/camera/x',
  senatNr: null,
  initiator: null,
  raport: [],
  termenAmendamente: null,
  risk: { level: 'yellow', score: 5, plainTitle: 'Titlu', oneLiner: '', move: null, models: 3 },
  textChange: null,
  balance: null,
  consultare: null,
  ...over,
});
const find = (items, q) => applyFilters(items, { ...EMPTY, q }, AT).map((p) => p.numar);

test('căutarea găsește numărul în orice scriere, la Cameră și la Senat', () => {
  const items = [bill('Pl-x 353/2026'), bill('PL-x 135/2026'), bill('PL-x 1353/2026'), bill('PL-x 815/2026', { senat: 'b522-2026', senatNr: 'L621/2026' })];
  for (const q of ['plx 353', 'PL-x 353', 'Pl-x nr. 353/2026', 'plx353', '353', '353/2026']) assert.deepEqual(find(items, q), ['Pl-x 353/2026'], q);
  for (const q of ['B522', 'b522/2026', 'L621/2026', 'l621', 'plx 815']) assert.deepEqual(find(items, q), ['PL-x 815/2026'], q);
});

test('la același scor, întâi proiectul evaluat de trei modele; fără analiză, la coadă în ambele ordini', () => {
  const risk = (models) => ({ level: 'red', score: 8, plainTitle: '', oneLiner: '', move: null, models });
  const items = [bill('PL-x 9/2022', { risk: null }), bill('PL-x 10/2026', { risk: risk(1) }), bill('PL-x 5/2024', { risk: risk(3) })];
  assert.deepEqual(applyFilters(items, EMPTY, AT).map((p) => p.numar), ['PL-x 5/2024', 'PL-x 10/2026', 'PL-x 9/2022']);
  assert.equal(applyFilters(items, { ...EMPTY, sort: 'risc_mic' }, AT).at(-1).numar, 'PL-x 9/2022');
});

test('filtrul consultărilor aduce și proiectele date Senatului, cât consultarea lui e deschisă', () => {
  const at = (termen) => ({ stage: 'senat', consultare: { termen, propuneri: 0 } });
  const items = [bill('Pl-x 721/2026', at('2026-12-26')), bill('Pl-x 722/2026', at('2026-12-01')), bill('Pl-x 723/2026')];
  const numbers = (f) => applyFilters(items, { ...EMPTY, ...f }, AT).map((p) => p.numar);
  assert.deepEqual(numbers({ consulting: true }), ['Pl-x 721/2026']);
  assert.deepEqual(numbers({}), ['Pl-x 723/2026'], '„acum la Cameră” rămâne la fel');
});

test('adresa: filtrele se întorc la fel, iar cele necunoscute se lasă deoparte', () => {
  const f = { ...EMPTY, scope: 'toate', stage: 'plen', risk: 'red', drum: 'mai_riscant', month: '2026-11', deadline: '2026-12-28', fixable: true, consulting: true, older: true, sort: 'noi', q: 'pensii' };
  assert.deepEqual(fromQuery(toQuery(f)), f);
  assert.equal(toQuery(EMPTY).toString(), '');
  assert.deepEqual(fromQuery(new URLSearchParams('risc=mov&termen=maine&ordine=x&utm_source=share')), EMPTY);
  assert.equal(fromQuery(new URLSearchParams('etapa=lege')).scope, 'toate', 'legile nu mai sunt la Cameră');
});

test('pagina are primele carduri și cele cu termen deschis; rândurile scurte dau aceleași filtre și aceeași ordine', () => {
  const items = Array.from({ length: 40 }, (_, i) =>
    bill(`PL-x ${i + 1}/202${i % 3 ? 6 : 5}`, {
      risk: i % 7 ? { level: i % 2 ? 'red' : 'green', score: i / 4, plainTitle: 'T', oneLiner: 'x', move: null, models: i % 2 ? 1 : 3 } : null,
      termenAmendamente: i === 0 ? '2026-12-28' : i === 1 ? '2026-12-01' : null,
      consultare: i === 2 ? { termen: '2027-01-05', propuneri: 4 } : null,
      stage: i % 5 ? 'comisii' : 'plen',
      balance: i % 4 ? null : { good: [1], bad: [2], worst: 'w', fix: { text: 't', removes: [0], levelAfter: 'green', scoreAfter: 3 } },
      textChange: i % 6 ? null : { direction: 'mai_riscant', after: 'camera' },
    }),
  );
  const { rows, cards } = split(items, AT);
  assert.deepEqual(rows, items.map(toLight));
  assert.ok(cards.some((p) => p.numar === 'PL-x 1/2025'), 'fără scor, dar cu amendamente deschise: intră în cronologie');
  assert.ok(!cards.some((p) => p.numar === 'PL-x 2/2026'), 'termenul a trecut');
  const light = join(rows, cards);
  for (const f of [{}, { risk: 'red' }, { stage: 'plen' }, { fixable: true }, { consulting: true }, { deadline: 'deschis' }, { drum: 'mai_riscant' }, { older: true }, { scope: 'toate', sort: 'noi' }, { month: '2025-10' }]) {
    const ids = (list) => applyFilters(list, { ...EMPTY, ...f }, AT).map((p) => p.idp);
    assert.deepEqual(ids(light), ids(items), JSON.stringify(f));
  }
  assert.ok(applyFilters(light, EMPTY, AT).slice(0, 12).every(hasCard));
});
