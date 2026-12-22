// Rezumatul verificat (scripts/lib/rezumat.mjs): ce trece din răspunsul verificatorului și ce nu. node --test scripts/lib/
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCheck, articleNumbers, checkPrompt, checkQueue, needsCheck, readCheck } from './rezumat.mjs';

// Pl-x 365/2026: titlul promitea un plafon mai mare „pentru toți”, dar vârsta minimă rămâne 54 de ani la bărbați.
const parts = {
  text: `[TEXTUL ANALIZAT: forma inițiatorului]
Art. I – Legea nr. 360/2023 privind sistemul public de pensii se modifică după cum urmează:
1. La articolul 54, alineatul (2) se modifică și va avea următorul cuprins:
„(2) Reducerile vârstelor standard de pensionare pot fi cumulate fără ca reducerea totală să fie mai mare de 13 ani.”
2. La articolul 88, alineatul (4) se modifică și va avea următorul cuprins:
„(4) Persoanele prevăzute la art. 28 lit. a), b) și h) beneficiază de un punct suplimentar pentru fiecare lună.”
Art. II - Prezenta lege intră în vigoare la 30 de zile de la data publicării.`,
  memo: '[EXPUNEREA DE MOTIVE]\nLucrătorii din energie au adeverințe neunitare.',
  law: `TEXTUL ÎN VIGOARE
=== Legea nr. 360/2023
--- Articolul 54, în vigoare:
(2) Reducerile pot fi cumulate fără ca reducerea totală să fie mai mare de 11 ani.
(3) Vârstele de pensionare reduse în condițiile prevăzute la alin. (2) nu pot fi mai mici de 52 de ani pentru femei și de 54 de ani pentru bărbați.
--- Articolul 88, în vigoare:
(4) Persoanele prevăzute la art. 28 lit. a) și b) beneficiază de un punct suplimentar.`,
};
const answer = (verdictShort) => ({ status: 'ok', riskScore: 5, verdictShort, realityCheck: 'Crește plafonul de la 11 la 13 ani.', keyFindings: ['Art. 54 alin. (2)'], blindSpotsCaught: '-', constitutionalityNote: '-', euLawNote: '-' });
const TITLE = 'Pensii mai avantajoase pentru minerii din sectorul cărbunelui, dar și plafon mai mare de reducere a vârstei pentru toți';
const analysis = {
  billId: 'Pl-x 365/2026',
  updatedAt: '2026-11-24T14:33:07.621Z',
  consensus: { riskScore: 4.7, riskLevel: 'yellow', plainTitle: TITLE, summaryTlDr: 'Ridică pentru toți asigurații plafonul reducerilor de vârstă.', realityCheck: 'Art. 54 alin. (2) ridică de la 11 la 13 ani plafonul.' },
  council: {
    agy: answer('Modificarea este blocată pentru bărbați de pragul minim de 54 de ani, lăsat neschimbat.'),
    claude: answer('Ridică pentru toți asigurații plafonul reducerilor de vârstă, nu doar pentru energie.'),
    codex: answer('Plafonul general al reducerilor crește la 13 ani.'),
  },
};
const LIMIT = 'nu pot fi mai mici de 52 de ani pentru femei și de 54 de ani pentru bărbați';
const fix = (over = {}) => ({
  corrections: [{ field: 'plainTitle', text: 'Pensii mai avantajoase pentru minerii din sectorul cărbunelui, dar și plafon mai mare de reducere a vârstei la femei', proofs: [{ wrong: 'plafon mai mare de reducere a vârstei pentru toți', why: 'La bărbați, minimul de 54 de ani rămâne.', article: 'art. 54 alin. (3)', quote: LIMIT, ...over }] }],
  disagreements: [],
});
const read = (data) => readCheck(data, { analysis, parts });

test('o corectură cu citatul din legea în vigoare intră, iar scorul și textul de dinainte rămân', () => {
  const r = read(fix());
  assert.deepEqual(r.rejected, []);
  assert.equal(r.corrections[0].proofs[0].article, 'art. 54 alin. (3)');
  const out = applyCheck(analysis, r, { model: 'claude', modelId: 'x', checkedAt: '2026-12-22T10:00:00.000Z' });
  assert.equal(out.consensus.plainTitle, 'Pensii mai avantajoase pentru minerii din sectorul cărbunelui, dar și plafon mai mare de reducere a vârstei la femei');
  assert.equal(out.consensus.summaryTlDr, analysis.consensus.summaryTlDr);
  assert.equal(out.consensus.riskScore, 4.7);
  assert.equal(out.updatedAt, analysis.updatedAt);
  assert.deepEqual(out.council, analysis.council);
  assert.equal(out.check.corrected[0].before, TITLE);
  // Verificată: nu mai intră în coadă, până se schimbă analiza (reanaliză sau corectură de la cititori).
  assert.equal(needsCheck(analysis), true);
  assert.equal(needsCheck(out), false);
  const corrected = { ...out, updatedAt: '2026-12-23T08:00:00.000Z' };
  assert.equal(needsCheck(corrected), true);
  // A doua verificare ține minte primul text, și la un câmp pe care nu-l mai atinge.
  const again = applyCheck(corrected, { corrections: [], disagreements: [] }, { model: 'claude', modelId: 'x', checkedAt: '2026-12-23T09:00:00.000Z' });
  assert.equal(again.check.corrected[0].before, TITLE);
  assert.equal(needsCheck(again), false);
});

test('fără citat găsit cuvânt cu cuvânt rămâne textul de dinainte', () => {
  assert.equal(read(fix({ quote: 'nu pot fi mai mici de 50 de ani pentru femei și bărbați' })).rejected[0].why, 'citat negăsit în text');
  assert.equal(read(fix({ quote: null })).corrections.length, 0);
  // Expunerea de motive spune ce vor inițiatorii, nu ce face legea.
  assert.equal(read(fix({ quote: 'Lucrătorii din energie au adeverințe neunitare' })).corrections.length, 0);
  assert.equal(read(fix({ wrong: 'plafon de 20 de ani' })).rejected[0].why, 'fragmentul „greșit” nu e în câmpul publicat');
});

test('un lucru adăugat trebuie să fie și în răspunsul unui model, nu doar în text', () => {
  const add = (over) => {
    const { corrections: [c] } = fix({ wrong: null, model: 1, said: 'blocată pentru bărbați de pragul minim de 54 de ani', ...over });
    return { corrections: [{ ...c, text: `${TITLE}, dar nu la bărbați` }] };
  };
  assert.equal(read(add()).corrections[0].proofs[0].found, 'agy');
  assert.equal(read(add({ model: 2 })).rejected[0].why, 'adaugă ceva ce n-a spus niciun model');
  assert.equal(read(add({ model: null, said: null })).corrections.length, 0);
  // La o greșeală îndreptată, modelul nu se cere.
  assert.equal('found' in read(fix()).corrections[0].proofs[0], false);
});

test('ce nu era greșit rămâne: la B730/2026 titlul corectat pierduse „fără tabel semnat”', () => {
  const plainTitle = 'Convocările la asociația de proprietari: afiș la avizier plus e-mail/SMS, fără tabel semnat și fără scrisori recomandate';
  const bill = { ...analysis, consensus: { ...analysis.consensus, plainTitle } };
  const to = (text) => readCheck({ corrections: [{ ...fix({ wrong: 'afiș la avizier plus e-mail/SMS' }).corrections[0], text }] }, { analysis: bill, parts });
  assert.match(to('Convocările la asociația de proprietari: afiș la avizier plus e-mail/SMS la cerere, fără scrisori recomandate').rejected[0].why, /pierde ce nu era greșit: .*tabel, semnat/);
  assert.equal(to(plainTitle.replace('SMS', 'SMS la cerere')).corrections.length, 1);
});

test('articolele și cifrele noi trebuie să fie în documente; articolul dovezii, chiar locul citatului', () => {
  const text = (t) => { const c = fix({ wrong: TITLE }).corrections[0]; return { corrections: [{ ...c, text: t }] }; };
  assert.match(read(text('Pensii mai avantajoase pentru mineri (art. 55)')).rejected[0].why, /articol care nu apare în documente: 55/);
  assert.match(read(text('Pensii mai avantajoase pentru 9.000 de mineri')).rejected[0].why, /cifră care nu apare în documente: 9.000/);
  assert.match(read(text('Plafonul a ținut până la 30.06.2026')).rejected[0].why, /cifră care nu apare în documente: 2026/);
  assert.equal(readCheck(text('Plafonul a ținut până la 30.06.2026'), { analysis, parts: { ...parts, text: `${parts.text}\nPână la data de 30 iunie 2026.` } }).rejected.length, 0);
  assert.match(read(text(`Pensii mai avantajoase ${'pentru mineri '.repeat(16)}`)).rejected[0].why, /prea lung/);
  assert.equal(read(fix({ article: 'art. 88 alin. (4)' })).corrections[0].proofs[0].article, null);
  assert.deepEqual([...articleNumbers('art. 218¹, 219¹ sau la art. 222; articolele 566-571; Art. unic; art. II')], ['218^1', '219^1', '222', '566', '571', 'unic', 'ii']);
});

test('un dezacord rămâne doar cu vorbele a două modele și cu un citat din text', () => {
  const point = {
    topic: 'Câștigă ceva și bărbații?',
    positions: [
      { model: 1, says: 'La bărbați nu se schimbă nimic.', said: 'blocată pentru bărbați de pragul minim de 54 de ani' },
      { model: 2, says: 'Plafonul crește pentru toți.', said: 'Ridică pentru toți asigurații plafonul reducerilor de vârstă' },
    ],
    text: 'Vârsta redusă nu poate coborî sub 54 de ani la bărbați.',
    article: 'art. 54 alin. (3)',
    quote: LIMIT,
  };
  const ok = read({ corrections: [], disagreements: [point] });
  assert.deepEqual(ok.disagreements[0].positions.map((p) => p.model), ['agy', 'claude']);
  // Vorbe pe care modelul nu le-a spus.
  const invented = { ...point, positions: [point.positions[0], { model: 3, says: 'E neconstituțional.', said: 'proiectul este vădit neconstituțional în întregime' }] };
  assert.equal(read({ corrections: [], disagreements: [invented] }).rejected[0].why, 'mai puțin de două modele cu vorbele lor');
  assert.equal(read({ corrections: [], disagreements: [{ ...point, quote: 'bărbații pot ieși la 50 de ani' }] }).disagreements.length, 0);
});

test('se verifică doar analizele cu toate trei răspunsurile', () => {
  assert.equal(needsCheck({ ...analysis, council: { ...analysis.council, agy: { status: 'error', error: 'limită' } } }), false);
  assert.equal(needsCheck(null), false);
});

test('cererea numerotează modelele, nu le numește, și cuprinde greșelile confirmate', () => {
  const p = checkPrompt({ analysis, title: 'Lege', stage: 'la comisii', parts, corrections: ['- Greșit: „x”.'], today: '2026-12-22' });
  assert.match(p, /RĂSPUNSUL MODELULUI 1:\n- pe scurt: Modificarea este blocată/);
  assert.match(p, /GREȘELI CONFIRMATE[^\n]*\n- Greșit: „x”\./);
  assert.doesNotMatch(p, /Gemini|Claude|ChatGPT/);
});

test('coada: ce s-a analizat de ieri, apoi consultările, Camera și restul, cele mai riscante întâi', () => {
  const now = Date.parse('2026-12-22T09:00:00Z');
  const rows = {
    'plx-1-2020': { risk: 9, stage: 'la Senat' },
    'plx-2-2026': { risk: 5, stage: 'la comisii' },
    'plx-3-2026': { risk: 8, stage: 'la comisii' },
    'b4-2026': { risk: 3, until: '2027-01-10' },
    'b5-2026': { risk: 7, until: '2027-01-10' },
    'plx-6-2026': { risk: 2, stage: 'la comisii', at: '2026-12-22T08:00:00Z' },
    'plx-7-2026': { risk: 9, stage: 'lege 1/2026', ended: true },
  };
  const inp = {
    slugsIn: () => Object.keys(rows),
    analysis: (s) => ({ ...analysis, coverage: { method: 'whole-text-v1' }, baseline: { key: 'k' }, updatedAt: rows[s].at ?? '2026-11-24T00:00:00Z' }),
    ended: (s) => Boolean(rows[s].ended),
    openUntil: (s) => rows[s].until ?? null,
    risk: (s) => rows[s].risk,
    formText: () => 'Art. 1',
    texts: () => ({}),
    law: () => null,
    baselineKey: () => 'k',
  };
  const q = checkQueue(inp, { stageOf: (s) => rows[s].stage, now });
  assert.deepEqual(q.fresh.map((r) => r.slug), ['plx-6-2026']);
  assert.deepEqual(q.rest.map((r) => r.slug), ['b5-2026', 'b4-2026', 'plx-3-2026', 'plx-2-2026', 'plx-1-2020']);
});
