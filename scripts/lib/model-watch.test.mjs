import test from 'node:test';
import assert from 'node:assert/strict';
import { dateRo, modelProblems, newModels, parseAgyModels } from './model-watch.mjs';

// Catalogul codex din 11 decembrie 2026, prescurtat: GPT 5.6 Sol primise data retragerii și înlocuitorul.
const CATALOG = {
  models: [
    { slug: 'gpt-6.2-sol', display_name: 'GPT-6.2-Sol', visibility: 'list', upgrade: null },
    { slug: 'gpt-6.1-sol', display_name: 'GPT-6.1-Sol', visibility: 'list', upgrade: null },
    { slug: 'gpt-reserve', display_name: 'GPT-Reserve', visibility: 'hide', upgrade: null },
    {
      slug: 'gpt-5.6-sol',
      display_name: 'GPT-5.6-Sol',
      visibility: 'hide',
      upgrade: { model: 'gpt-6.2-sol', retirement_at: '2026-12-23T20:00:00Z' },
    },
  ],
};
const AGY = 'Fetching available models...\ngemini-4-neon-high\tGemini 4 Neon (High)\ngemini-4-carbon-high\tGemini 4 Carbon (High)\n';
const NOW = new Date('2026-12-11T12:00:00Z');

test('parseAgyModels: doar id-urile, fără rândul de început', () => {
  assert.deepEqual(parseAgyModels(AGY), ['gemini-4-neon-high', 'gemini-4-carbon-high']);
});

test('modelProblems: modelele de azi sunt oferite, fără probleme', () => {
  const r = modelProblems({ codexModel: 'gpt-6.1-sol', codexCatalog: CATALOG, agyModel: 'gemini-4-neon-high', agyList: parseAgyModels(AGY), now: NOW });
  assert.deepEqual(r.problems, []);
  assert.equal(r.notes.length, 2);
});

test('modelProblems: data retragerii și înlocuitorul, în zile de acum', () => {
  const r = modelProblems({ codexModel: 'gpt-5.6-sol', codexCatalog: CATALOG, agyModel: 'gemini-4-neon-high', agyList: ['gemini-4-neon-high'], now: NOW });
  assert.deepEqual(r.problems, ['GPT: GPT-5.6-Sol se retrage pe 23 decembrie 2026 (peste 13 zile); codex propune gpt-6.2-sol']);
});

test('modelProblems: model dispărut, ascuns sau retras deja', () => {
  const gone = modelProblems({ codexModel: 'gpt-6.1-sol', codexCatalog: { models: [] }, agyModel: 'gemini-4-argon-high', agyList: ['gemini-4-neon-high'], now: NOW });
  assert.equal(gone.problems.length, 2);
  assert.match(gone.problems[0], /nu mai apare în catalogul codex/);
  assert.match(gone.problems[1], /gemini-4-argon-high nu mai apare în agy models/);
  const hidden = modelProblems({ codexModel: 'gpt-reserve', codexCatalog: CATALOG, agyModel: 'x', agyList: ['x'], now: NOW });
  assert.match(hidden.problems[0], /e ascuns/);
  const past = modelProblems({ codexModel: 'gpt-5.6-sol', codexCatalog: CATALOG, agyModel: 'x', agyList: ['x'], now: new Date('2027-01-05T00:00:00Z') });
  assert.match(past.problems[0], /se retrage din 23 decembrie 2026/);
});

test('modelProblems: ce n-a putut fi citit e o notă, nu o problemă', () => {
  const r = modelProblems({ codexModel: 'gpt-6.1-sol', codexCatalog: null, agyModel: 'gemini-4-neon-high', agyList: null, now: NOW });
  assert.deepEqual(r.problems, []);
  assert.match(r.notes[0], /neverificat azi/);
  assert.match(r.notes[1], /neverificat azi/);
});

test('newModels: nimic la prima citire a unei surse, apoi doar modelele listate apărute între timp', () => {
  const first = newModels({ seen: null, codexCatalog: CATALOG, agyList: ['gemini-4-neon-high'] });
  assert.deepEqual(first.fresh, []);
  assert.deepEqual(first.next, { codex: ['gpt-6.2-sol', 'gpt-6.1-sol'], agy: ['gemini-4-neon-high'] });
  const later = newModels({
    seen: first.next,
    codexCatalog: { models: [...CATALOG.models, { slug: 'gpt-6.3-sol', visibility: 'list' }, { slug: 'gpt-hidden', visibility: 'hide' }] },
    agyList: ['gemini-4-neon-high', 'gemini-5-neon-high'],
  });
  assert.deepEqual(later.fresh, ['gpt-6.3-sol', 'gemini-5-neon-high']);
  const unreadable = newModels({ seen: first.next, codexCatalog: null, agyList: null });
  assert.deepEqual(unreadable, { fresh: [], next: first.next });
  // Codex necitit la prima rulare: la prima lui citire nu e nimic „nou”.
  const noCodex = newModels({ seen: null, codexCatalog: null, agyList: ['gemini-4-neon-high'] });
  assert.deepEqual(noCodex.next, { codex: null, agy: ['gemini-4-neon-high'] });
  assert.deepEqual(newModels({ seen: noCodex.next, codexCatalog: CATALOG, agyList: ['gemini-4-neon-high'] }).fresh, []);
});

test('dateRo: pe ora României', () => {
  assert.equal(dateRo('2026-12-31T23:30:00Z'), '1 ianuarie 2027');
});
