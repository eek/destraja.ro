import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chamberBills, chamberPressBill, draftBills, draftSummary, indexProblem, lawNumbers, numberLine } from './news-bills.mjs';
import { billIdRegex, billSentence } from './web.mjs';

const write = (root, rel, data) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), JSON.stringify(data));
};

const sheet = (slug, numar, extra = {}) => ({ slug, numar, titlu: `Titlul ${numar}`, inregistrat: '2026-07-31', fisa: { numarSenat: null }, ...extra });

test('chamberBills: doar proiectele Camerei cu analiză și fără pagină la Senat', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'news-bills-'));
  write(root, 'cdep/proiecte/plx-530-2026.json', sheet('plx-530-2026', 'Pl-x 530/2026', { fisa: { numarSenat: 'L464/2026' } }));
  write(root, 'cdep/proiecte/plx-1-2026.json', sheet('plx-1-2026', 'Pl-x 1/2026'));
  write(root, 'cdep/proiecte/plx-2-2026.json', sheet('plx-2-2026', 'Pl-x 2/2026'));
  write(root, 'cdep/proiecte/plx-9-2021.json', sheet('plx-9-2021', 'Pl-x 9/2021'));
  write(root, 'cdep/index.json', { proiecte: [{ slug: 'plx-2-2026', senat: 'b100-2026' }] });
  write(root, 'cdep/ani/2021.json', { proiecte: [{ slug: 'plx-9-2021', senat: 'b9-2021' }] });
  for (const s of ['plx-530-2026', 'plx-2-2026', 'plx-9-2021']) write(root, `analyses/${s}.json`, { consensus: {} });

  const bills = chamberBills(root);
  // plx-1 n-are analiză; plx-2 și plx-9 au pagina la Senat (lista anului curent și cea a anilor trecuți).
  assert.deepEqual(
    bills.map((b) => b.slug),
    ['plx-530-2026'],
  );
  assert.deepEqual(bills[0], { id: 'Pl-x 530/2026', slug: 'plx-530-2026', officialTitle: 'Titlul Pl-x 530/2026', registered: '2026-07-31', senat: 'L464/2026', chamber: true });
  fs.rmSync(root, { recursive: true });
});

test('chamberBills: fără date, nicio listă', () => {
  assert.deepEqual(chamberBills(path.join(os.tmpdir(), 'nu-exista-news-bills')), []);
});

test('lawNumbers: legea publicată, după slug', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'news-bills-'));
  write(root, 'mo/legi.json', { bills: { 'plx-530-2026': { law: '180/2026' }, 'b1-2026': { law: null } } });
  assert.deepEqual(lawNumbers(root), { 'plx-530-2026': '180/2026' });
  fs.rmSync(root, { recursive: true });
});

test('numberLine: Senatul ca înainte, Camera cu numărul de la Senat și legea', () => {
  assert.equal(numberLine({ id: 'B563/2026', cod: 'L483/2026' }), 'B563/2026 (cod Senat L483/2026)');
  const camera = chamberPressBill(sheet('plx-530-2026', 'Pl-x 530/2026', { fisa: { numarSenat: 'L464/2026' } }));
  assert.equal(numberLine(camera, '180/2026'), 'Pl-x 530/2026 la Camera Deputaților (L464/2026 la Senat); adoptat, a devenit Legea nr. 180/2026');
  assert.equal(numberLine(chamberPressBill(sheet('plx-1-2026', 'Pl-x 1/2026'))), 'Pl-x 1/2026 la Camera Deputaților');
});

test('billIdRegex: numerele Camerei cum le scrie presa', () => {
  const re = billIdRegex('Pl-x 530/2026');
  for (const s of ['PL-x 530/2026', 'Pl-x nr. 530/2026', 'PLx 530/2026', 'PL x 530 / 2026', 'pl-x nr.530/2026']) assert.ok(re.test(s), s);
  for (const s of ['PL-x 5300/2026', 'PL-x 530/2025', 'B530/2026']) assert.ok(!re.test(s), s);
  // Senatul, neschimbat.
  assert.ok(billIdRegex('B563/2026').test('proiectul B 563/2026'));
});

test('billSentence: numărul de la Senat al unui proiect al Camerei', () => {
  const bill = { id: 'Pl-x 530/2026', senat: 'L464/2026' };
  assert.equal(billSentence(bill, 'Primul paragraf. Senatul a adoptat L464/2026 în iulie. Altceva.'), 'Senatul a adoptat L464/2026 în iulie.');
  assert.equal(billSentence({ id: 'Pl-x 1/2026' }, 'Nimic despre el.'), null);
});

test('indexul de știri: mort de o săptămână, în urmă sau la zi', () => {
  const now = Date.parse('2026-12-22T09:40:00+02:00');
  assert.equal(indexProblem('2026-12-15T09:10:00+02:00', 11_011, now), 'ultima rulare întreagă s-a terminat acum 168 ore');
  assert.equal(indexProblem('2026-12-22T09:20:00+02:00', 11_011, now), '11011 de bucăți de articole așteaptă să fie citite');
  assert.equal(indexProblem('2026-12-22T09:20:00+02:00', 340, now), null);
  assert.equal(indexProblem(null, 0, now), 'nicio rulare nu s-a terminat');
});

test('draftBills: proiectele ministerelor, numite după fel și minister, cu actul în care s-au transformat', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'news-guvern-'));
  assert.deepEqual(draftBills(root), []);
  write(root, 'guvern/index.json', {
    proiecte: [
      { slug: 'guv-me-20261216-da1f9f', tip: 'OUG', institutie: 'Ministerul Energiei', titlu: 'Ordonanță…', publicat: '2026-12-16' },
      { slug: 'guv-mf-20261026-48addc', tip: 'HG', institutie: 'Ministerul Finanțelor', titlu: 'Hotărâre…', publicat: '2026-10-26', publicatCa: { slug: 'hg-952-2026', numar: '952', an: 2026 } },
    ],
  });
  const [energie, finante] = draftBills(root);
  assert.equal(energie.id, 'proiect de ordonanță de urgență, Ministerul Energiei');
  assert.equal(energie.registered, '2026-12-16');
  assert.equal(numberLine(energie), 'fără număr; proiect de ordonanță de urgență, pus în consultare publică de Ministerul Energiei pe 2026-12-16');
  assert.match(numberLine(finante), /; adoptat, a devenit HG nr\. 952\/2026$/);
});

test('draftBills: același proiect publicat din nou de minister, cu ziua de la care presa scrie despre cel nou', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'news-guvern-'));
  const p = (slug, publicat, titlu, sursa = 'me') => ({ slug, sursa, tip: 'OUG', institutie: 'M', titlu, publicat });
  write(root, 'guvern/index.json', {
    proiecte: [
      p('nou', '2026-12-23', 'Proiectul de Ordonanță de urgență a Guvernului privind gazele naturale din producția internă'),
      p('vechi', '2026-11-26', 'Proiectul de ORDONANȚĂ DE URGENȚĂ privind gazele naturale din producția internă'),
      p('altul', '2026-11-26', 'Ordonanță de urgență privind gazele naturale din import'),
      p('alt-minister', '2026-11-26', 'Ordonanță privind gazele naturale din producția internă', 'mf'),
    ],
  });
  assert.deepEqual(Object.fromEntries(draftBills(root).map((b) => [b.slug, b.draft.until])), { nou: null, vechi: '2026-12-23', altul: null, 'alt-minister': null });
});

test('draftSummary: ce schimbă proiectul unui minister, când n-are analiză', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-summary-'));
  const text = (slug, name, s) => {
    fs.mkdirSync(path.join(root, 'texts', slug), { recursive: true });
    fs.writeFileSync(path.join(root, 'texts', slug, `${name}.txt`), s);
  };
  text('a', 'expunere_motive', 'Nota\n2.2. Descrierea situației actuale\nPrincipalele schimbări preconizate vin mai jos.\n2.3. Schimbări preconizate\nAjutorul crește la\n490 lei. \n2.4. Alte informații*)\nNu e cazul.');
  assert.equal(draftSummary(root, 'a'), 'Ajutorul crește la 490 lei.');
  text('b', 'expunere_motive', 'Str. X nr. 2\nREFERAT\nprivind Lista ocupațiilor deficitare');
  assert.equal(draftSummary(root, 'b'), 'privind Lista ocupațiilor deficitare');
  text('c', 'forma_initiatorului', `${'Articolul se modifică. '.repeat(100)}`);
  const c = draftSummary(root, 'c', 200);
  assert.ok(c.length <= 200 && c.endsWith('.'), c);
  assert.equal(draftSummary(root, 'd'), null);
  fs.rmSync(root, { recursive: true });
});
