import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BASELINE_METHOD, baselinePrompt, textHashOf } from './baseline.mjs';
import {
  analysedText,
  BALANCE_REVISION,
  BALANCE_SCHEMA,
  COMPARE_SCHEMA,
  COUNCIL_METHOD,
  DOCX_VERSION,
  Inputs,
  balanceBasis,
  balanceInputs,
  chamberChanges,
  changesDigest,
  compareBasis,
  docxDigest,
  freshness,
  markerOf,
  queue,
  staleForSlug,
  textNameOf,
} from './fresh.mjs';

// Un depozit mic, într-un dosar temporar: textele, baza, analizele și rezultatele derivate ale câtorva proiecte.
function repo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fresh-'));
  const put = (rel, data) => {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  };
  return { root, put, inp: () => new Inputs(root) };
}

const TEXT = 'Art. I. — Legea nr. 1/2020 se modifică după cum urmează: '.repeat(10);
const baselineOf = (slug, form, text, article = 'Se aplică până la data de 31 decembrie 2026.', notes = [], fetchedAt = '2026-11-20T00:00:00Z') => ({
  billId: slug, slug, form, textFile: 'x', textHash: textHashOf(text), method: BASELINE_METHOD, fetchedAt,
  acts: [{ reference: 'Legea nr. 1/2020', tipAct: 'LEGE', numar: '1', an: '2020', status: 'found', url: 'https://x', fetchedAt, articles: [{ num: '5', label: 'Articolul 5', status: 'found', text: article, notes, instructions: ['Articolul 5 se modifică'] }] }],
});
const keyOf = (b) => baselinePrompt(b, '/x.json').meta.key;
const council = (score, findings = ['ceva']) =>
  Object.fromEntries(['agy', 'claude', 'codex'].map((m) => [m, { model: m, status: 'ok', riskScore: score, keyFindings: findings }]));
const analysis = ({ slug, form = 'camera', text = TEXT, key, score = 5, at = '2026-11-24T10:00:00Z', method = COUNCIL_METHOD, version = form }) => ({
  billId: slug, slug, version, updatedAt: at,
  coverage: { method, form, marker: markerOf(text) },
  baseline: key === undefined ? undefined : key === 'no-acts' ? { included: false, reason: 'proiectul nu modifică un act numit în text' } : { included: true, key },
  consensus: { riskScore: score, riskLevel: score >= 6.8 ? 'red' : score >= 3.8 ? 'yellow' : 'green', plainTitle: 't' },
  council: council(score),
});

test('analiza principală: la zi, apoi text schimbat, apoi legea în vigoare schimbată, apoi metoda veche', () => {
  const r = repo();
  const bl = baselineOf('plx-1-2026', 'camera', TEXT);
  r.put('data/texts/plx-1-2026/forma_camera.txt', TEXT);
  r.put('data/baseline/plx-1-2026.json', bl);
  r.put('data/analyses/plx-1-2026.json', analysis({ slug: 'plx-1-2026', key: keyOf(bl) }));
  assert.deepEqual(staleForSlug(r.inp(), 'plx-1-2026').analysis, []);

  // Legea modificată s-a schimbat pe portal: alt text al articolului atins, altă cheie.
  r.put('data/baseline/plx-1-2026.json', baselineOf('plx-1-2026', 'camera', TEXT, 'Se aplică până la data de 31 decembrie 2030.'));
  assert.deepEqual(staleForSlug(r.inp(), 'plx-1-2026').analysis, ['legea-în-vigoare']);

  // Textul recitit (altă amprentă): baza veche nu mai e a lui, deci doar textul e motivul.
  r.put('data/texts/plx-1-2026/forma_camera.txt', `${TEXT} Art. II.`);
  assert.deepEqual(staleForSlug(r.inp(), 'plx-1-2026').analysis, ['text']);

  r.put('data/analyses/plx-1-2026.json', analysis({ slug: 'plx-1-2026', text: `${TEXT} Art. II.`, method: 'first-14k' }));
  assert.deepEqual(staleForSlug(r.inp(), 'plx-1-2026').analysis, ['metoda']);
});

test('analiza principală: fără bază salvată acum nu e declarată învechită', () => {
  const r = repo();
  r.put('data/texts/plx-2-2026/forma_camera.txt', TEXT);
  r.put('data/analyses/plx-2-2026.json', analysis({ slug: 'plx-2-2026', key: 'abc' }));
  assert.deepEqual(staleForSlug(r.inp(), 'plx-2-2026').analysis, []);
});

test('formele: copia analizei principale e la zi doar dacă e aceeași analiză; forma veche, după metodă și bază', () => {
  const r = repo();
  const slug = 'plx-3-2026';
  const init = `${TEXT} inițial`;
  r.put(`data/texts/${slug}/forma_camera.txt`, TEXT);
  r.put(`data/texts/${slug}/forma_initiatorului.txt`, init);
  const main = analysis({ slug, key: 'no-acts', at: '2026-11-24T10:00:00Z' });
  r.put(`data/analyses/${slug}.json`, main);
  // Copia din 30 octombrie: altă analiză decât cea de acum.
  r.put(`data/analyses/versions/${slug}/camera.json`, { ...analysis({ slug, at: '2026-10-30T09:00:00Z', method: 'first-14k' }) });
  r.put(`data/analyses/versions/${slug}/initiator.json`, analysis({ slug, form: 'initiator', text: init, at: '2026-10-30T09:00:00Z', method: 'first-14k' }));
  let s = staleForSlug(r.inp(), slug);
  assert.deepEqual(s.forms, { camera: ['analiza'], initiator: ['metoda'] });

  // Refăcute: copia e analiza de acum, forma inițiatorului cu metoda de acum și baza ei.
  const bl = baselineOf(slug, 'initiator', init);
  r.put(`data/baseline/versions/${slug}/initiator.json`, bl);
  r.put(`data/analyses/versions/${slug}/camera.json`, main);
  r.put(`data/analyses/versions/${slug}/initiator.json`, analysis({ slug, form: 'initiator', text: init, key: keyOf(bl) }));
  s = staleForSlug(r.inp(), slug);
  assert.deepEqual(s.forms, { camera: [], initiator: [] });
});

test('comparația: la zi cu aceleași texte și constatări; învechită când se schimbă constatările, schema sau scorurile', () => {
  const r = repo();
  const slug = 'plx-4-2026';
  const init = `${TEXT} inițial`;
  r.put(`data/texts/${slug}/forma_camera.txt`, TEXT);
  r.put(`data/texts/${slug}/forma_initiatorului.txt`, init);
  const bl = baselineOf(slug, 'initiator', init);
  r.put(`data/baseline/versions/${slug}/initiator.json`, bl);
  const main = analysis({ slug, key: 'no-acts', score: 5 });
  r.put(`data/analyses/${slug}.json`, main);
  r.put(`data/analyses/versions/${slug}/camera.json`, main);
  r.put(`data/analyses/versions/${slug}/initiator.json`, analysis({ slug, form: 'initiator', text: init, key: keyOf(bl), score: 3 }));
  const summary = (change) => ({
    slug,
    versions: [{ key: 'initiator', riskScore: 3 }, { key: 'camera', riskScore: 5 }],
    changes: [{ from: 'initiator', to: 'camera', schema: COMPARE_SCHEMA, updatedAt: '2026-11-26T00:00:00Z', changes: [], ...change }],
  });
  r.put(`data/analyses/versions/${slug}.json`, summary({ basis: compareBasis(r.inp(), slug, 'initiator', 'camera') }));
  assert.deepEqual(staleForSlug(r.inp(), slug).versions, []);

  // Claude a găsit altceva în forma Camerei (analiza refăcută): comparația nu mai e a constatărilor de acum.
  const redone = { ...main, council: council(5, ['altceva']), updatedAt: '2026-11-27T00:00:00Z' };
  r.put(`data/analyses/${slug}.json`, redone);
  r.put(`data/analyses/versions/${slug}/camera.json`, redone);
  assert.deepEqual(staleForSlug(r.inp(), slug).versions, ['constatări']);

  // O comparație veche, fără basis, cu altă schemă; și un scor din rezumat care nu mai e al formei.
  r.put(`data/analyses/versions/${slug}.json`, { ...summary({ schema: 3, updatedAt: '2026-11-28T00:00:00Z' }), versions: [{ key: 'initiator', riskScore: 3 }, { key: 'camera', riskScore: 4 }] });
  assert.deepEqual(staleForSlug(r.inp(), slug).versions.sort(), ['metoda', 'scoruri']);
});

test('„ce e bine și ce strică”: se compară cu basis câmp cu câmp; fără el, e învechită', () => {
  const r = repo();
  const slug = 'b600-2026';
  r.put(`data/texts/${slug}/forma_initiatorului.txt`, TEXT);
  r.put(`data/analyses/${slug}.json`, analysis({ slug, form: 'initiator', version: undefined, key: 'no-acts', score: 4 }));
  r.put(`data/analyses/balance/${slug}.json`, { slug, schema: 1, riskScore: 4 });
  assert.deepEqual(staleForSlug(r.inp(), slug).balance, ['fără-amprentă']);
  r.put(`data/analyses/balance/${slug}.json`, { slug, schema: 2, basis: balanceBasis(balanceInputs(r.inp(), slug)) });
  assert.deepEqual(staleForSlug(r.inp(), slug).balance, []);

  // Legea în vigoare apare, apoi se schimbă și scorul analizei.
  r.put(`data/baseline/${slug}.json`, baselineOf(slug, 'initiator', TEXT));
  assert.deepEqual(staleForSlug(r.inp(), slug).balance, ['legea-în-vigoare']);
  r.put(`data/analyses/${slug}.json`, analysis({ slug, form: 'initiator', version: undefined, key: 'no-acts', score: 6 }));
  assert.deepEqual(staleForSlug(r.inp(), slug).balance, ['legea-în-vigoare', 'scor']);
});

test('„ce e bine și ce strică”: o listă la zi din revizia veche a promptului nu e învechită, dar intră la coadă după cele învechite', () => {
  const r = repo();
  const mk = (slug, score) => {
    r.put(`data/texts/${slug}/forma_initiatorului.txt`, TEXT);
    r.put(`data/analyses/${slug}.json`, analysis({ slug, form: 'initiator', version: undefined, key: 'no-acts', score }));
  };
  mk('b601-2026', 4);
  mk('b602-2026', 8);
  mk('b603-2026', 5);
  const fresh = (slug, extra = {}) => r.put(`data/analyses/balance/${slug}.json`, { slug, schema: 2, basis: balanceBasis(balanceInputs(r.inp(), slug)), ...extra });
  fresh('b601-2026'); // revizia 1 (fără câmp)
  fresh('b602-2026'); // revizia 1, mai riscant
  fresh('b603-2026', { revision: BALANCE_REVISION });
  assert.deepEqual(staleForSlug(r.inp(), 'b601-2026').balance, []);
  assert.deepEqual(freshness('balance', r.inp()).older.map((x) => x.slug), ['b602-2026', 'b601-2026']);
  // O listă învechită (alt scor) trece înaintea celor din revizia veche.
  r.put('data/analyses/b603-2026.json', analysis({ slug: 'b603-2026', form: 'initiator', version: undefined, key: 'no-acts', score: 2 }));
  assert.deepEqual(queue('balance', Infinity, r.inp()), ['b603-2026', 'b602-2026', 'b601-2026']);
  assert.deepEqual(queue('balance', 2, r.inp()), ['b603-2026', 'b602-2026']);
});

test('amendamentele: legate de schimbările Camerei din comparație', () => {
  const r = repo();
  const slug = 'plx-5-2026';
  const sum = { slug, versions: [], changes: [{ from: 'senat', to: 'camera', updatedAt: '2026-11-01T00:00:00Z', changes: [{ title: 'a', text: 'b', effect: 'mai_bine', after: 'x' }] }] };
  r.put(`data/analyses/versions/${slug}.json`, sum);
  r.put(`data/cdep/amendamente/${slug}.json`, { slug, schema: 3, updatedAt: '2026-11-02T00:00:00Z', basis: { changes: changesDigest(chamberChanges(sum)), prompt: 3 } });
  assert.deepEqual(staleForSlug(r.inp(), slug).amendments, []);
  r.put(`data/analyses/versions/${slug}.json`, { ...sum, changes: [{ ...sum.changes[0], changes: [{ title: 'alt', text: 'b', effect: 'mai_rau' }] }] });
  assert.deepEqual(staleForSlug(r.inp(), slug).amendments, ['schimbări']);
  // Fără basis: o schimbare a Camerei refăcută după amendamente.
  r.put(`data/cdep/amendamente/${slug}.json`, { slug, schema: 3, updatedAt: '2026-10-01T00:00:00Z' });
  assert.deepEqual(staleForSlug(r.inp(), slug).amendments, ['schimbări']);
});

test('memoriul .docx: fără amprentă e învechit; cu amprenta analizei de acum, la zi', () => {
  const r = repo();
  const slug = 'b601-2026';
  const bill = { id: 'B601/2026', slug, cod: '1', officialTitle: 'T', consultationDeadline: '01-12-2026' };
  const a = analysis({ slug, form: 'initiator', key: 'no-acts' });
  r.put('data/senat-bills.json', [bill]);
  r.put(`data/analyses/${slug}.json`, a);
  r.put('public/docs/Punct_de_vedere_B601-2026.docx', 'x');
  assert.deepEqual(staleForSlug(r.inp(), slug).docx, ['fără-amprentă']);
  r.put('data/docs-basis.json', { [slug]: { analysis: docxDigest(bill, a), prompt: DOCX_VERSION } });
  assert.deepEqual(staleForSlug(r.inp(), slug).docx, []);
  r.put(`data/analyses/${slug}.json`, { ...a, consensus: { ...a.consensus, plainTitle: 'alt titlu' } });
  assert.deepEqual(staleForSlug(r.inp(), slug).docx, ['analiza']);
});

test('coada: întâi ce lipsește la proiectele în consultare, după termen; apoi ce lipsește și ce e învechit, după risc', () => {
  // 21 decembrie 2026: 47 din 68 de proiecte în consultare la Senat (B731/2026, risc 7,5) nu aveau listă, fiindcă toate
  // locurile zilei mergeau la liste socotite învechite.
  const r = repo();
  const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const mk = (slug, form, score, { until, list } = {}) => {
    r.put(`data/texts/${slug}/forma_${form === 'camera' ? 'camera' : 'initiatorului'}.txt`, TEXT);
    r.put(`data/analyses/${slug}.json`, analysis({ slug, form, version: form === 'camera' ? form : undefined, key: 'no-acts', score }));
    if (list) r.put(`data/analyses/balance/${slug}.json`, { slug, schema: 1 });
    return { slug, stage: 'în lucru, la comisiile permanente ale Senatului', consultationDeadline: (until ?? '2026-01-01').split('-').reverse().join('-') };
  };
  const bills = [mk('b711-2026', 'initiator', 6.7, { until: day(9) }), mk('b731-2026', 'initiator', 7.5, { until: day(20) }), mk('b500-2026', 'initiator', 3)];
  r.put('data/senat-bills.json', bills);
  mk('plx-6-2026', 'camera', 2, { list: true });
  mk('plx-7-2026', 'camera', 8, { list: true });
  mk('plx-8-2026', 'camera', 9);
  r.put('data/cdep/proiecte/plx-6-2026.json', { fisa: { comisii: { termenAmendamente: day(3) } } });
  // Un proiect devenit lege nu mai cere o listă nouă.
  mk('plx-9-2026', 'camera', 9.5);
  r.put('data/cdep/index.json', { proiecte: [{ slug: 'plx-9-2026', stadiu: 'Lege 48/2026' }, { slug: 'plx-8-2026', stadiu: 'la comisii' }] });
  assert.deepEqual(queue('balance', Infinity, r.inp()), ['b711-2026', 'b731-2026', 'plx-8-2026', 'b500-2026', 'plx-6-2026', 'plx-7-2026']);
  assert.deepEqual(freshness('balance', r.inp()).missing.filter((x) => x.until).map((x) => x.slug), ['b711-2026', 'b731-2026']);
});

test('un proiect devenit lege nu e învechit când legea de pe portal îl cuprinde deja (B604/2026, Legea nr. 224/2026)', () => {
  const r = repo();
  const slug = 'b604-2026';
  const before = baselineOf(slug, 'initiator', TEXT, 'Administratorului public îi sunt aplicabile dispozițiile art. 76.');
  r.put(`data/texts/${slug}/forma_initiatorului.txt`, TEXT);
  r.put(`data/analyses/${slug}.json`, analysis({ slug, form: 'initiator', version: undefined, key: keyOf(before), score: 7.7 }));
  r.put(`data/baseline/${slug}.json`, baselineOf(slug, 'initiator', TEXT, 'Articolul 93^1 Abrogat.'));
  r.put('data/senat-bills.json', [{ slug, stage: 'trimis la promulgare' }]);
  assert.deepEqual(staleForSlug(r.inp(), slug).analysis, ['legea-în-vigoare']);
  r.put('data/senat-bills.json', [{ slug, stage: 'A devenit Legea nr.224/11.12.2026 publicatã în M.O. nr.1018/11.12.2026' }]);
  assert.deepEqual(staleForSlug(r.inp(), slug).analysis, []);
  assert.deepEqual(freshness('analysis', r.inp()).stale, []);
});

test('o analiză făcută fără lege are alt motiv decât una cu legea schimbată', () => {
  const r = repo();
  const slug = 'plx-10-2026';
  r.put(`data/texts/${slug}/forma_camera.txt`, TEXT);
  r.put(`data/baseline/${slug}.json`, baselineOf(slug, 'camera', TEXT));
  r.put(`data/analyses/${slug}.json`, { ...analysis({ slug }), baseline: { included: false, reason: 'legislatie.just.ro nu a răspuns: fetch failed' } });
  assert.deepEqual(staleForSlug(r.inp(), slug).analysis, ['fără-lege']);
  // Textul nu modifică niciun act: reanaliza ar primi același prompt.
  r.put(`data/baseline/${slug}.json`, { ...baselineOf(slug, 'camera', TEXT), acts: [] });
  assert.deepEqual(staleForSlug(r.inp(), slug).analysis, []);
});

test('un raport al unui cititor se judecă după forma analizată, cu legea în vigoare, nu după forma inițiatorului', () => {
  const r = repo();
  const slug = 'plx-12-2026';
  r.put(`data/texts/${slug}/forma_initiatorului.txt`, 'Forma veche a inițiatorului.');
  r.put(`data/texts/${slug}/expunere_motive.txt`, 'Inițiatorii vor un termen mai lung.');
  // Mai lung decât vechea limită de 45.000 de caractere.
  const long = `${TEXT}\n${'Art. 7 rămâne în vigoare.\n'.repeat(3000)}FINALUL`;
  r.put(`data/texts/${slug}/forma_camera.txt`, long);
  r.put(`data/baseline/${slug}.json`, baselineOf(slug, 'camera', long));
  r.put(`data/analyses/${slug}.json`, { ...analysis({ slug }), coverage: { method: COUNCIL_METHOD, form: 'camera', marker: markerOf(long) } });
  const text = analysedText(r.inp(), slug);
  assert.match(text, /^\[TEXTUL ANALIZAT: forma adoptată de Camera Deputaților\]/);
  assert.match(text, /FINALUL\n\n\[EXPUNEREA DE MOTIVE\]\nInițiatorii vor un termen mai lung\./);
  assert.match(text, /Articolul 5, în vigoare:\nSe aplică până la data de 31 decembrie 2026\./);
  assert.doesNotMatch(text, /Forma veche a inițiatorului/);
  // Textul s-a schimbat de la analiză: raportul merge la un om.
  r.put(`data/texts/${slug}/forma_camera.txt`, TEXT);
  assert.equal(analysedText(r.inp(), slug), null);
});

test('la Senat, forma inițială din dosarul formelor e textul inițial, nu cel actualizat', () => {
  assert.equal(textNameOf('b563-2026', 'initiator', { versionFile: true }), 'forma_initiatorului_initiala');
  assert.equal(textNameOf('b563-2026', 'initiator'), 'forma_initiatorului');
  assert.equal(textNameOf('b563-2026', 'actualizata', { versionFile: true }), 'forma_initiatorului');
  assert.equal(textNameOf('plx-1-2026', 'initiator', { versionFile: true }), 'forma_initiatorului');
});
