// Ce s-a schimbat după analiză (src/lib/law-change.ts): legea și ziua, doar cu dovada din notele Portalului Legislativ.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./ts-resolve.mjs', import.meta.url);
const { latestChange, outdatedWhy } = await import('../../src/lib/law-change.ts');

// B583/2026 modifică art. 469 din Codul fiscal, schimbat de OUG 52/2026 după analiza din 1 decembrie.
const FISCAL = [
  {
    reference: 'Legea nr. nr. 227/2015',
    articles: [
      { label: 'Articolul 456', notes: ['(la 01-01-2026, Articolul 456 a fost modificat de Punctul 3., Articolul I din LEGEA nr. 239 din 15 decembrie 2025)'] },
      { label: 'Articolul 469', notes: ['Notă: Decizie de admitere: HP nr. 82/2026', '(la 11-12-2026, Articolul 469, Capitolul IV, Titlul IX a fost completat de Punctul 10., Articolul I din ORDONANȚA DE URGENȚĂ nr. 52 din 11 decembrie 2026)'] },
    ],
  },
];

test('B583/2026: articolul schimbat după analiză, cu legea și ziua', () => {
  assert.deepEqual(latestChange(FISCAL, '2026-12-01'), { act: 'Legea nr. 227/2015', article: 'art. 469', date: '2026-12-11' });
});

test('nicio modificare mai nouă decât analiza: nu spunem că s-a schimbat legea', () => {
  assert.equal(latestChange(FISCAL, '2026-12-11'), null);
  assert.equal(latestChange([], '2026-12-01'), null);
});

test('textul proiectului schimbat are propoziția lui; o analiză la zi, niciuna', () => {
  const a = { slug: 'b000-2026', updatedAt: '2026-12-01T03:00:00Z' };
  assert.equal(outdatedWhy(a, { analysis: ['text'] }), 'Textul proiectului s-a schimbat după analiza noastră din 1 decembrie 2026.');
  assert.equal(outdatedWhy(a, { analysis: [] }), null);
  assert.equal(outdatedWhy(a, { analysis: ['legea-în-vigoare'] }), null, 'fără bază salvată nu avem dovada');
});

test('un text completat de noi nu e un text schimbat (OUG nr. 47/2026)', () => {
  const why = (slug) => outdatedWhy({ slug, updatedAt: '2026-12-04T23:07:41.296Z', coverage: { form: 'ordonanta' } }, { analysis: ['text'] });
  assert.match(why('oug-47-2026'), /^Analiza din \d+ decembrie 2026 s-a făcut pe o copie incompletă a ordonanței/);
  assert.match(why('plx-1-2026'), /^Textul proiectului s-a schimbat/);
});
