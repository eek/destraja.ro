import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { parseDocument, checkUnitPath, parseAmendmentNote, isRepealedText, parseArticleBody, lookupSubPath } from './doc.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
import { ACTE_DIR, hasActeArchive } from './paths.mjs';

test('parseAmendmentNote extracts date, operation, and sub-unit path', () => {
  const n = parseAmendmentNote(
    '(la 03-09-2021, Alineatul (2) , Articolul 19 din Capitolul IV a fost abrogat de Punctul 4, Articolul I din ORDONANȚA nr. 18 din 30 august 2021)',
  );
  assert.equal(n.date, '2021-09-03');
  assert.equal(n.op, 'abroga');
  assert.equal(n.subPath, 'alin-2');

  const n2 = parseAmendmentNote(
    '(la 01-04-2023, Litera c) din Alineatul (1) , Articolul 94 a fost abrogată de Punctul 26, Articolul 43 din LEGEA nr. 226 din 16 septembrie 2021)',
  );
  assert.equal(n2.date, '2023-04-01');
  assert.equal(n2.op, 'abroga');
  assert.equal(n2.subPath, 'alin-1/lit-c');
});

test('isRepealedText recognizes true repeal stubs without false positives on active text', () => {
  assert.equal(isRepealedText('Abrogat.'), true);
  assert.equal(isRepealedText('(2) Abrogat.'), true);
  assert.equal(isRepealedText('c) abrogată;'), true);
  assert.equal(isRepealedText('Titlu marginal\nAbrogat.', true), true);
  assert.equal(isRepealedText('(1) Abrogat.\n(2) Abrogat.', false), true);
  assert.equal(isRepealedText('(1) Prevederile abrogate anterior nu se aplică.'), false);
  assert.equal(isRepealedText('(1) Activ.\n(2) Abrogat.'), false);
});

test('parseArticleBody handles inline collapsed points and sub-unit lookup', () => {
  const art = parseArticleBody([
    'Definiții',
    'Termenii au semnificațiile: 1. activitate dependentă - definiție;... 2. sediu - definiție;... 3. abrogat;... 4. rezident - definiție.',
  ]);
  assert.equal(lookupSubPath(art, ['pct-1']).status, 'ok');
  assert.equal(lookupSubPath(art, ['pct-2']).status, 'ok');
  assert.equal(lookupSubPath(art, ['pct-3']).status, 'repealed');
  assert.equal(lookupSubPath(art, ['pct-4']).status, 'ok');
  assert.equal(lookupSubPath(art, ['pct-99']).status, 'missing');
});

test('parseDocument: un act publicat cu tot textul în preambul își regăsește articolele și anexa (HG 1275/2000, scurtată)', () => {
  // Forma publicată, păstrată aici: biblioteca are între timp și o formă consolidată, fără anexă, iar testul de mai jos o citea pe aceea.
  const doc = JSON.parse(fs.readFileSync(new URL('./fixtures/hg-1275-2000-publicat.json', import.meta.url), 'utf8'));
  const hg = parseDocument(doc, doc.items.map((it) => ({ id: it.id, unit: it.u })));
  assert.equal(hg.mainUnits.length, 2);
  assert.equal(checkUnitPath(hg, 'art-1').status, 'ok');
  assert.equal(checkUnitPath(hg, 'anexa/art-1').status, 'ok');
  assert.equal(checkUnitPath(hg, 'anexa/art-3/alin-2').status, 'ok');
});

const noArchive = hasActeArchive() ? false : 'fără copia locală a bibliotecii de acte (.cache/acte-arhiva)';
test('parseDocument cleanly reconstructs major Romanian codes and tricky real docs', { skip: noArchive }, () => {
  const store = openStore(ACTE_DIR);
  try {
    const load = (slug) => {
      const a = store.meta.prepare('SELECT id FROM acts WHERE slug = ?').get(slug);
      const d = store.latestDoc(a.id);
      return parseDocument(d.doc, store.units(d.doc));
    };

    // Codul fiscal: art-7 & art-8 recovered from art-6; art-47..503 recovered after Title II annexes; art-7 points parsed
    const cf = load('cod-fiscal-2015');
    assert.ok(cf.mainUnits.length > 600);
    assert.equal(cf.duplicates.length, 0);
    assert.equal(checkUnitPath(cf, 'art-7/pct-15').status, 'ok');
    assert.equal(checkUnitPath(cf, 'art-8/alin-6').status, 'ok');
    assert.equal(checkUnitPath(cf, 'art-18^2').status, 'repealed');
    assert.equal(checkUnitPath(cf, 'art-47/alin-1/lit-c').status, 'ok');
    assert.equal(checkUnitPath(cf, 'art-503').status, 'ok');

    // Codul administrativ (OUG 57/2019): art-370..638 recovered from formula; annexes parsed
    const ca = load('oug-57-2019');
    assert.ok(ca.mainUnits.length > 650);
    assert.equal(ca.duplicates.length, 0);
    assert.equal(checkUnitPath(ca, 'art-370').status, 'ok');
    assert.equal(checkUnitPath(ca, 'art-465/alin-1/lit-g').status, 'ok');
    assert.equal(checkUnitPath(ca, 'art-638').status, 'ok');
    assert.equal(checkUnitPath(ca, 'anexa-5').status, 'ok');

    // Codul civil: art-1000..2664 recovered from art-999 despite thousands dots; art-106 Note stripped
    const cc = load('cod-civil-2009');
    assert.ok(cc.mainUnits.length > 2600);
    assert.equal(cc.duplicates.length, 0);
    assert.equal(checkUnitPath(cc, 'art-1270').status, 'ok');
    assert.equal(checkUnitPath(cc, 'art-2664').status, 'ok');

    // Regression checks for portal note exits, leading ellipses, superscripts, and pct-under-alin:
    assert.equal(checkUnitPath(load('cod-muncii-2003'), 'art-56/alin-1/lit-e').status, 'ok');
    assert.equal(checkUnitPath(cf, 'art-78/alin-2/lit-b').status, 'ok');
    assert.equal(checkUnitPath(load('lege-500-2002'), 'art-2/alin-1/pct-30').status, 'ok');
    assert.equal(checkUnitPath(load('lege-500-2002'), 'art-2/alin-1/pct-27').status, 'ok');
    assert.equal(checkUnitPath(load('og-27-2011'), 'art-3/pct-23').status, 'ok');
    assert.equal(checkUnitPath(load('hg-29-2018'), 'art-4/alin-1/lit-b/pct-23').status, 'ok');
    assert.equal(checkUnitPath(load('hg-1079-2013'), 'art-14^9').status, 'ok');
    assert.equal(checkUnitPath(cf, 'art-25/alin-4/lit-i').status, 'ok');
    assert.equal(checkUnitPath(load('og-2-2018'), 'art-3/pct-12').status, 'ok');
    assert.equal(checkUnitPath(load('oug-98-2006'), 'art-2/alin-1/pct-5').status, 'ok');
    assert.equal(checkUnitPath(load('lege-500-2002'), 'art-47^1/alin-2').status, 'repealed');
    // v4 regressions: art-unic inside Notă (lege-153-2017 art-38), inline (1)...(7) (oug-61-2024 art-ii), partial annex (hg-301-2012)
    assert.equal(checkUnitPath(load('lege-153-2017'), 'art-38/alin-3/lit-f').status, 'ok');
    assert.equal(checkUnitPath(load('oug-61-2024'), 'art-ii/alin-5').status, 'ok');
    assert.equal(checkUnitPath(load('hg-301-2012'), 'anexa/art-97').status, 'incomplete_annexes');
    // Old portal notes („eliminat prin respingerea”, „a revenit la forma inițială”) stripped cleanly
    const og26 = load('og-26-2000');
    assert.ok(!og26.mainById.get('art-1^1')?.parsed.fullText.includes('MONITORUL OFICIAL'));
    // v5 regressions: Notă quoted-article exits, paren points `1)`, unnumbered paragraphs, partial annex HG wrapper
    assert.equal(checkUnitPath(load('lege-18-1991'), 'art-92/alin-3').status, 'ok');
    assert.equal(checkUnitPath(cf, 'art-76/alin-2/lit-s').status, 'ok');
    assert.equal(checkUnitPath(load('lege-61-1991'), 'art-2/pct-3').status, 'ok');
    assert.equal(checkUnitPath(load('lege-504-2002'), 'art-1/alin-1/pct-1').status, 'ok');
    assert.equal(checkUnitPath(load('lege-114-1996'), 'art-53/alin-2/lit-a').status, 'ok');
    assert.equal(checkUnitPath(load('hg-1516-2004'), 'art-32').status, 'incomplete_annexes');
    assert.equal(checkUnitPath(load('lege-35-1994'), 'art-5/alin-3').status, 'repealed');
    // v6 regressions: inline Notă quoted-article exit on lit/pct/gap + Roman main article resume inside quoted block
    assert.equal(checkUnitPath(ca, 'art-468/alin-2/lit-b').status, 'ok');
    const oug120 = load('oug-120-2021');
    assert.equal(checkUnitPath(oug120, 'art-2/alin-1/lit-n').status, 'ok');
    assert.equal(checkUnitPath(oug120, 'art-2/alin-1/lit-n^1').status, 'ok');
    assert.equal(checkUnitPath(oug120, 'art-2/alin-1/lit-p').status, 'ok');
    assert.equal(checkUnitPath(oug120, 'art-2/alin-2').status, 'ok');
    assert.equal(checkUnitPath(load('lege-199-2023'), 'art-128/alin-9').status, 'ok');
    const l21 = load('lege-21-1991');
    assert.equal(checkUnitPath(l21, 'art-20/alin-16').status, 'ok');
    assert.equal(checkUnitPath(l21, 'art-20/alin-18/lit-c').status, 'ok');
    const l141 = load('lege-141-2025');
    assert.equal(checkUnitPath(l141, 'art-xvi/alin-1').status, 'ok');
    assert.equal(checkUnitPath(l141, 'art-xvii').status, 'ok');
    assert.equal(checkUnitPath(l141, 'art-xviii/alin-9').status, 'ok');
  } finally {
    store.close();
  }
});
