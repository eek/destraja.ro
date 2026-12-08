import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseAmendingHeader,
  extractInsertedUnitIds,
  loadBillMetadata,
} from './lint-bills.mjs';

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
    const meta = loadBillMetadata();
    const enacted = meta.get('plx-213-2026');
    assert.ok(enacted, 'plx-213-2026 should exist in cdep index');
    assert.equal(enacted.pending, false);
    const pending = meta.get('plx-121-2026');
    assert.ok(pending, 'plx-121-2026 should exist in cdep index');
    assert.equal(pending.pending, true);
    assert.equal(pending.url, 'https://destraja.ro/camera/plx-121-2026');
  });
});
