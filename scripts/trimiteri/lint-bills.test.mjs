import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TEST_ACTE_DIR, TEST_DATA_DIR } from './paths.mjs';
import {
  parseAmendingHeader,
  extractInsertedUnitIds,
  loadBillMetadata,
  isHistoricalOrRetrospectiveRef,
  RENUMBER_CLAUSE_RE,
  hasForeignText,
  runBillLint,
} from './lint-bills.mjs';
import { runBillConflicts } from './bill-conflicts.mjs';

describe('parseAmendingHeader', () => {
  it('detects modifica/abroga/introduce even with Romanian diacritics', () => {
    assert.equal(parseAmendingHeader('3. Articolul 11 se abrogă.').op, 'abroga');
    assert.equal(parseAmendingHeader('7. Articolul 32 se modifică și va avea următorul cuprins:\n„text”').op, 'modifica');
    assert.equal(parseAmendingHeader('2. La articolul 5, alineatul (2), litera b) se modifică și va avea următorul conținut:\n„text”').op, 'modifica');
    assert.equal(parseAmendingHeader('1. La articolul 68, după alin.(4²) se introduc trei noi alineate, alin.(4³), (4⁴) și (4⁵), cu următorul cuprins:').op, 'introduce');
  });

  it('classifies "se completează cu un nou articol/capitol" as introduce', () => {
    const p1 = parseAmendingHeader('Art. I Legea nr. 61/1993 se completează după articolul 3 cu un nou articol, articolul 3^1, cu următorul cuprins:');
    assert.equal(p1.op, 'introduce');
    const p2 = parseAmendingHeader('Articol unic Legea nr. 272/2004 se completează după articolul 27 cu un nou capitol, Capitolul IV^1, cuprinzând articolele 27^1 - 27^7, cu următorul cuprins:');
    assert.equal(p2.op, 'introduce');
  });

  it('strips leading bill-article prefixes including no-space and double-dot variants', () => {
    assert.equal(
      parseAmendingHeader('Art.I.- La articolul 108, alineatul (1) se modifică și va avea următorul cuprins:').headerTargetText,
      'La articolul 108, alineatul (1) se modifică și va avea următorul cuprins:',
    );
    assert.equal(
      parseAmendingHeader('4.. La articolul 8, alineatul (2) se modifică și va avea următorul cuprins:').headerTargetText,
      'La articolul 8, alineatul (2) se modifică și va avea următorul cuprins:',
    );
    assert.equal(
      parseAmendingHeader('5.La articolul 12, alineatul (2) se modifică și va avea următorul cuprins:').headerTargetText,
      'La articolul 12, alineatul (2) se modifică și va avea următorul cuprins:',
    );
  });
});

describe('extractInsertedUnitIds', () => {
  it('extracts articles, paragraphs, letters and points', () => {
    assert.deepEqual(
      extractInsertedUnitIds('După articolul 12 se introduce un nou articol, art. 12^1, cu următorul cuprins:'),
      ['art-12^1'],
    );
    assert.deepEqual(
      extractInsertedUnitIds('Legea nr. 61/1993 se completează după articolul 3 cu un nou articol, articolul 3^1, cu următorul cuprins:'),
      ['art-3^1'],
    );
    assert.deepEqual(
      extractInsertedUnitIds('La articolul 68, după alin.(4²) se introduc trei noi alineate, alin.(4³), (4⁴) și (4⁵), cu următorul cuprins:'),
      ['art-68/alin-4^3', 'art-68/alin-4^4', 'art-68/alin-4^5'],
    );
    assert.deepEqual(
      extractInsertedUnitIds('La articolul 15 alineatul (2), după litera c) se introduce o nouă literă, lit. c^1), cu următorul cuprins:'),
      ['art-15/alin-2/lit-c^1'],
    );
    assert.deepEqual(
      extractInsertedUnitIds('La articolul 2, după punctul 5 se introduce un nou punct, pct. 5^1, cu următorul cuprins:'),
      ['art-2/pct-5^1'],
    );
  });

  it('handles superscript placed outside parentheses like alin. (2)^1 and alin (8)¹', () => {
    assert.deepEqual(
      extractInsertedUnitIds('După alin. (2) al art. 10 se introduce un nou alineat, alin. (2)^1 care va avea următorul cuprins:'),
      ['art-10/alin-2^1'],
    );
    assert.deepEqual(
      extractInsertedUnitIds('După alin (8) al art. 165 din Legea nr. 8/1996 se introduce un nou alineat, alin (8)¹, care va avea următorul cuprins:'),
      ['art-165/alin-8^1'],
    );
  });

  it('rejects OCR typos like art. 30t without backtracking to art-3', () => {
    assert.deepEqual(
      extractInsertedUnitIds('După articolul 30 se introduce un nou articol, art. 30t, cu următorul cuprins:'),
      [],
    );
  });
});

describe('loadBillMetadata', () => {
  it('excludes already-enacted bills like plx-213-2026 (Lege 45/2026) and keeps pending bills', () => {
    const meta = loadBillMetadata(TEST_DATA_DIR);
    assert.equal(meta.get('plx-213-2026').pending, false);
    assert.equal(meta.get('plx-576-2025').pending, true);
    assert.equal(meta.get('plx-576-2025').url, 'https://destraja.ro/camera/plx-576-2025');
    assert.equal(meta.get('plx-809-2026').url, 'https://destraja.ro/legi/b552-2026', 'proiectul venit de la Senat are pagina la Senat');
    assert.equal(meta.get('b599-2026').pending, false, 'retras de inițiator');
    assert.equal(meta.get('b692-2026').registered, '2026-12-10', 'ziua înregistrării, din fișa Senatului');
  });
});

describe('isHistoricalOrRetrospectiveRef & RENUMBER_CLAUSE_RE', () => {
  it('detects territorial-historical and retrospective contract citations without suppressing active derogations', () => {
    assert.equal(
      isHistoricalOrRetrospectiveRef('Pentru imobilele situate în zonele de aplicare a Decretului-lege nr. 115/1938 tariful se majorează.'),
      true,
    );
    const block =
      '(3) Contractele de asigurare socială prevăzute la alin. (1) sunt cele încheiate potrivit:\n' +
      'a) art. 6 alin. (2) din Legea nr. 263/2010 privind sistemul unitar de pensii publice;\n' +
      'b) art. 6 alin. (2) din Legea nr. 360/2023.';
    assert.equal(
      isHistoricalOrRetrospectiveRef('a) art. 6 alin. (2) din Legea nr. 263/2010 privind sistemul unitar de pensii publice;', block),
      true,
    );
    assert.equal(
      isHistoricalOrRetrospectiveRef('Prin derogare de la art. 6 din Legea nr. 263/2010, remunerația se asimilează salariului.'),
      false,
    );
    assert.equal(
      isHistoricalOrRetrospectiveRef('Ministerul aplică programe în conformitate cu Legea nr. 46/2008 – Codul silvic.'),
      false,
    );
  });

  it('recognizes both devine and se renumerotează ca/drept/în', () => {
    assert.ok(RENUMBER_CLAUSE_RE.test('Alineatul (3) al articolului 16 se modifică și se renumerotează ca alineatul (6)'));
    assert.ok(RENUMBER_CLAUSE_RE.test('Articolul 85^2 devine articolul 85^3.'));
    assert.equal(RENUMBER_CLAUSE_RE.test('Articolul 16 se modifică și va avea următorul cuprins:'), false);
  });
});

describe('extractInsertedUnitIds: numărul nou, nu vecinul lui', () => {
  it('„un nou articol, după articolul 13” nu adaugă art. 13 (Pl-x 576/2025)', () => {
    assert.deepEqual(extractInsertedUnitIds('Legea nr. 227/2015 privind Codul fiscal se completează cu un nou articol, după articolul 13, cu următorul cuprins:'), []);
    assert.deepEqual(
      extractInsertedUnitIds('La articolul 7 se introduce, după alineatul (3), un nou alineat, alin. (4), cu următorul cuprins:'),
      ['art-7/alin-4'],
    );
  });
  it('„după litera t) … lit. t)” e lit. ț) cu virgula pierdută la recunoașterea textului (Pl-x 502/2026)', () => {
    const h = (l) => `La articolul 21 alineatul (2), după litera t) se introduce o nouă literă, lit. ${l}), cu următorul cuprins:`;
    assert.deepEqual(extractInsertedUnitIds(h('t')), ['art-21/alin-2/lit-ț']);
    assert.deepEqual(extractInsertedUnitIds(h('ț')), ['art-21/alin-2/lit-ț']);
    assert.deepEqual(extractInsertedUnitIds(h('u')), ['art-21/alin-2/lit-u']);
  });
});

describe('proiecte reale, pe arhiva din teste', () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trimiteri-'));
  const opts = { acteDir: TEST_ACTE_DIR, dataDir: TEST_DATA_DIR, outDir, log: () => {} };
  runBillLint(opts);
  runBillConflicts(opts);
  const read = (f) => fs.readFileSync(path.join(outDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const lint = read('bill-lint.ndjson');
  const stats = JSON.parse(fs.readFileSync(path.join(outDir, 'bill-lint-summary.json'), 'utf8')).stats;
  const conflicts = read('bill-conflicts.ndjson');
  fs.rmSync(outDir, { recursive: true });
  const of = (slug) => lint.filter((f) => f.bill.slug === slug).map((f) => `${f.check} ${f.target.unit_id}`);

  it('textul altui proiect nu se verifică (Pl-x 119/2022 avea PDF-ul PL-x 242/2021)', () => {
    assert.deepEqual(stats.skipped_foreign_text, ['plx-119-2022']);
    assert.deepEqual(conflicts.filter((c) => c.bills.some((b) => b.slug === 'plx-119-2022')), []);
    assert.equal(hasForeignText('Legii nr.123 din 27 mai 2008 pentru o alimentație sănătoasă', 'La art. 5 din Legea nr. 123/2008 se introduce'), false);
    assert.equal(hasForeignText('Legii nr.102/1992 privind stema țării', 'La art. 53 din Legea nr. 272/2004 se introduce'), true);
    assert.equal(hasForeignText('Lege privind consimțământul digital', 'Art. 1'), false, 'titlu fără număr de lege: nu știm');
  });

  it('nu semnalează ce există, ce e într-o anexă și ce e doar în titlu', () => {
    assert.deepEqual(of('plx-507-2025').filter((f) => f.includes('art-153')), [], 'lit. f^8) există');
    assert.deepEqual(of('plx-576-2025'), [], '„după articolul 13”');
    assert.deepEqual(of('plx-160-2025').filter((f) => f.includes('art-8/')), [], 'art. 8 e din anexa nr. 6');
    assert.deepEqual(of('plx-458-2025').filter((f) => f.includes('art-1/alin-3')), [], 'art. 1 alin. (3) e din titlul Legii nr. 243/2021');
  });

  it('un număr ocupat după depunere are ziua ei (PL-x 420/2025, lit. q)', () => {
    const f = lint.find((x) => x.bill.slug === 'plx-420-2025' && x.target.unit_id === 'art-88/lit-q');
    assert.equal(f?.target.taken_on, '2026-01-15');
    assert.equal(f.bill.registered, '2025-10-22');
  });
});
