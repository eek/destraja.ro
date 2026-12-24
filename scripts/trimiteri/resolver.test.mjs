import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { buildActIndex, findActMentions, extractReferences, noteActOf } from './resolver.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
import { TEST_ACTE_DIR as ACTE_DIR } from './paths.mjs';
import { miniStore } from './fixtures/mini-store.mjs';

test('buildActIndex resolves numbers (including thousands dots), detects ambiguity, and links code wrappers', () => {
  const store = openStore(ACTE_DIR);
  try {
    const idx = buildActIndex(store.meta);

    // Legea 227/2015 -> wrapper for cod-fiscal-2015
    const r227 = idx.lookupNumber('lege', '227', 2015);
    assert.equal(r227.status, 'resolved');
    assert.equal(r227.act.slug, 'lege-227-2015');
    assert.equal(idx.textTargetOf(r227.act).slug, 'cod-fiscal-2015');

    // Legea 134/2010 -> wrapper for cod-de-procedura-civila-2010 (even though code_of is NULL in meta.sqlite)
    const r134 = idx.lookupNumber('lege', '134', 2010);
    assert.equal(r134.status, 'resolved');
    assert.equal(idx.textTargetOf(r134.act).slug, 'cod-de-procedura-civila-2010');

    // Thousands dot in act number: HG 1.265/2010
    const r1265 = idx.lookupNumber('hg', '1.265', 2010);
    assert.equal(r1265.status, 'resolved');
    assert.equal(r1265.act.slug, 'hg-1265-2010');

    // Known ambiguity in meta.sqlite: HG 291/1992 (two acts)
    const rAmb = idx.lookupNumber('hg', '291', 1992);
    assert.equal(rAmb.status, 'ambiguous');
  } finally {
    store.close();
  }
});

test('findActMentions absorbs code titles after explicit acts and skips approval tails & EU acts', () => {
  const store = openStore(ACTE_DIR);
  try {
    const idx = buildActIndex(store.meta);

    // „Legea nr. 571/2003 privind Codul fiscal” must NOT also emit cod-fiscal-2015!
    const m1 = findActMentions('În condițiile art. 10 din Legea nr. 571/2003 privind Codul fiscal.', idx);
    assert.equal(m1.length, 1);
    assert.equal(m1[0].act.slug, 'lege-571-2003');

    // Approval tail: OUG nr. 34/2006, aprobată cu modificări și completări prin Legea nr. 337/2006
    const m2 = findActMentions(
      'Potrivit Ordonanței de urgență a Guvernului nr. 34/2006, aprobată cu modificări și completări prin Legea nr. 337/2006.',
      idx,
    );
    assert.equal(m2[0].act.slug, 'oug-34-2006');
    assert.equal(m2[0].isHistoryTail, false);
    assert.equal(m2[1].act.slug, 'lege-337-2006');
    assert.equal(m2[1].isHistoryTail, true);

    // EU Regulation & Codul vamal al Uniunii are marked `other`
    const m3 = findActMentions('Conform art. 6 din Regulamentul (UE) 2016/679 și art. 5 din Codul vamal al Uniunii.', idx);
    assert.ok(m3.every((m) => m.status === 'other'));

    // Thousands dot HG citation
    const m4 = findActMentions('Conform Hotărârii Guvernului nr. 1.391/2006.', idx);
    assert.equal(m4.length, 1);
    assert.equal(m4[0].act.slug, 'hg-1391-2006');
  } finally {
    store.close();
  }
});

test('extractReferences handles external, internal, same-act backref, no-guessing, and non-normative contexts', () => {
  const store = openStore(ACTE_DIR);
  try {
    const idx = buildActIndex(store.meta);
    const src = idx.bySlug.get('lege-95-2006');

    // External unit ref + list
    const e1 = extractReferences('Potrivit art. 47 și art. 54 alin. (3) lit. b) din Legea nr. 227/2015 privind Codul fiscal.', idx, src);
    assert.equal(e1.refs.length, 2);
    assert.equal(e1.refs[0].targetAct.slug, 'lege-227-2015');
    assert.deepEqual(e1.refs[0].unitIds, ['art-47']);
    assert.deepEqual(e1.refs[1].unitIds, ['art-54/alin-3/lit-b']);
    assert.equal(e1.refs[0].context, 'active');

    // Explicit self reference („din prezenta lege”)
    const e2 = extractReferences('În condițiile art. 28 din prezenta lege, se aplică sancțiuni.', idx, src);
    assert.equal(e2.refs.length, 1);
    assert.equal(e2.refs[0].kind, 'internal');
    assert.equal(e2.refs[0].via, 'explicit_self');
    assert.deepEqual(e2.refs[0].unitIds, ['art-28']);

    // Bare internal reference (no external act in sentence)
    const e3 = extractReferences('Sancțiunea prevăzută la art. 19 alin. (2) se aplică imediat.', idx, src);
    assert.equal(e3.refs.length, 1);
    assert.equal(e3.refs[0].kind, 'internal');
    assert.equal(e3.refs[0].via, 'bare_internal');

    // Ambiguous bare ref after an external act in the same sentence -> must NOT guess!
    const e4 = extractReferences('În aplicarea Legii nr. 227/2015, prevederile art. 28 se aplică corespunzător.', idx, src);
    assert.equal(e4.refs.filter((r) => r.unitIds).length, 0);
    assert.equal(e4.stats.ambiguousUnitRefs, 1);

    // Same-act back-reference (`din același act normativ`)
    const e5 = extractReferences('Potrivit art. 10 din Legea nr. 227/2015 și art. 12 din același act normativ.', idx, src);
    assert.equal(e5.refs.length, 2);
    assert.equal(e5.refs[1].targetAct.slug, 'lege-227-2015');
    assert.equal(e5.refs[1].via, 'same_act_backref');
    // `din același regulament` e un act pe care nu-l avem, nu articolul 12 al actului nostru
    const other = extractReferences('Se aplică art. 12 din același regulament și alin. (2) al aceluiași articol.', idx, src);
    assert.equal(other.refs.length, 0);

    // Repeal clause is classified non-normative (`repeal_clause`), not `active`
    const e6 = extractReferences('La data intrării în vigoare a prezentei legi se abrogă Legea nr. 571/2003.', idx, src);
    assert.equal(e6.refs[0].context, 'repeal_clause');

    // Redirect clause itself is classified `redirect_clause`
    const e7 = extractReferences(
      'Trimiterile din alte acte normative la Legea nr. 571/2003 se consideră a fi făcute la prezentul cod.',
      idx,
      src,
    );
    assert.equal(e7.refs[0].context, 'redirect_clause');

    // Historical grandfathering clause is classified `historical_ack`
    const e8 = extractReferences('Drepturile stabilite în baza Legii nr. 19/2000 rămân valabile.', idx, src);
    assert.equal(e8.refs[0].context, 'historical_ack');

    // Regression: „precum și la” keeps list bound to external tail
    const e9 = extractReferences(
      'Pentru persoanele prevăzute la art. 180 alin. (1) lit. c) și d), precum și la art. 182^1 din Legea nr. 227/2015.',
      idx,
      src,
    );
    assert.equal(e9.refs.length, 2);
    assert.equal(e9.refs[0].targetAct.slug, 'lege-227-2015');
    assert.equal(e9.refs[1].targetAct.slug, 'lege-227-2015');

    // Regression: article range `-14` keeps list bound to external tail
    const e10 = extractReferences('Potrivit art. 10 alin. (1) și art. 12-14 din Legea nr. 126/2018.', idx, src);
    assert.equal(e10.refs.length, 2);
    assert.equal(e10.refs[0].targetAct.slug, 'lege-126-2018');
    assert.equal(e10.refs[1].targetAct.slug, 'lege-126-2018');

    // Regression: `din anexa nr. 10` resolves to `anexa-10/art-37/alin-8`
    const e11 = extractReferences('Prevederile art. 37 alin. (8) din anexa nr. 10 intră în vigoare.', idx, src);
    assert.equal(e11.refs.length, 1);
    assert.deepEqual(e11.refs[0].unitIds, ['anexa-10/art-37/alin-8']);

    // Regression: `art. 25 alin. (1) și (3) lit. l)` does NOT apply `lit-l` to `alin-1`
    const e12 = extractReferences('Se aplică prevederile art. 25 alin. (1) și (3) lit. l).', idx, src);
    assert.deepEqual(e12.refs[0].unitIds, ['art-25/alin-1', 'art-25/alin-3/lit-l']);

    // Regression: „art. 1, prevăzută în anexa nr. 3” must NOT combine art. 1 with anexa nr. 3
    const e13 = extractReferences('Lista imobilelor aprobate conform art. 1, prevăzută în anexa nr. 3.', idx, src);
    assert.deepEqual(e13.refs.map((r) => r.unitIds), [['art-1'], ['anexa-3']]);

    // Regression: „art. 50 TUE” is `other`, NOT internal `art-50`
    const e14 = extractReferences('Beneficiarilor art. 50 TUE care au obținut rezidență.', idx, src);
    assert.equal(e14.refs.length, 0);

    // v4 regressions: letter superscript (`^b`), double-letter `lit. kk)`, `prima teză`, `ale art. II`, external-later-in-sentence
    const e15 = extractReferences('Potrivit art. 30^b din Directiva 2010/13/UE se stabilesc norme.', idx, src);
    assert.equal(e15.refs.length, 0);

    const e16 = extractReferences(
      'În sensul art. 5 lit. k), l), w) și kk) din Ordonanța de urgență a Guvernului nr. 57/2019.',
      idx,
      src,
    );
    assert.equal(e16.refs.length, 1);
    assert.equal(e16.refs[0].targetAct.slug, 'oug-57-2019');

    const e17 = extractReferences(
      'Conform art. 10^7 alin. (4) prima teză din Ordonanța de urgență a Guvernului nr. 120/2021.',
      idx,
      src,
    );
    assert.equal(e17.refs.length, 1);
    assert.equal(e17.refs[0].targetAct.slug, 'oug-120-2021');

    const e18 = extractReferences(
      'Bare ref art. 310, dacă valorile falsificate sunt străine, și art. 366 din Codul penal.',
      idx,
      src,
    );
    assert.ok(e18.refs.every((r) => r.kind === 'external'));
    assert.equal(e18.stats.ambiguousUnitRefs, 1);

    const e19 = extractReferences(
      'Prevederile referitoare la abrogarea lit. d) a alin. (2) al art. 13 se aplică la data aprobării.',
      idx,
      src,
    );
    assert.equal(e19.refs[0].context, 'historical_ack');

    // v5 regression: multi-line list items under an intro line naming an external act must NOT become bare_internal!
    const e20 = extractReferences(
      '(1) Aplicabilitatea unor dispoziții prevăzute în Legea nr. 198/2023 se prorogă după cum urmează:\na) art. 67 alin. (4) se prorogă;\nh) art. 77 alin. (4) se prorogă.',
      idx,
      src,
    );
    assert.equal(e20.refs.filter((r) => r.kind === 'internal').length, 0);
    assert.ok(e20.stats.ambiguousUnitRefs >= 2);

    // v5 regression: explicit historical-version snapshot „în vigoare la data de 31 decembrie 2023”
    const e21 = extractReferences(
      'Prin derogare de la prevederile art. 120 din Legea nr. 227/2015, în vigoare la data de 31 decembrie 2023, contribuabilii depun declarația.',
      idx,
      src,
    );
    assert.equal(e21.refs[0].context, 'historical_ack');
  } finally {
    store.close();
  }
});

test('trimiterile care doar citează (titluri de legi, notele portalului, ce a fost) nu sunt trimiteri rupte', () => {
  const store = openStore(ACTE_DIR);
  try {
    const idx = buildActIndex(store.meta);
    const src = idx.bySlug.get('lege-95-2006');
    const contexts = (t) => extractReferences(t, idx, src).refs.map((r) => r.context);
    const contextOf = (t, raw) => extractReferences(t, idx, src).refs.find((r) => r.raw.startsWith(raw)).context;
    // Legea nr. 296/2023 era acuzată pentru titlul OUG nr. 41/2022, care pomenește art. XXVIII din OUG nr. 130/2021.
    assert.equal(
      contextOf(
        'Prevederile Ordonanței de urgență a Guvernului nr. 41/2022 pentru instituirea Sistemului național RO e-Transport și abrogarea art. XXVIII din Ordonanța de urgență a Guvernului nr. 130/2021 se aplică în mod corespunzător.',
        'art. XXVIII',
      ),
      'title_mention',
    );
    assert.equal(
      contextOf('Ordonanța de urgență nr. 80/2016 pentru prorogarea termenului prevăzut la art. 47 din Legea nr. 227/2015 se aplică.', 'art. 47'),
      'title_mention',
    );
    // O trimitere adevărată de lângă un titlu rămâne trimitere.
    assert.equal(contexts('Sumele se plătesc potrivit art. 47 din Legea nr. 227/2015 privind Codul fiscal.')[0], 'active');
    // Texte despre trecut
    for (const t of [
      'Pentru fiecare an util realizat până la data intrării în vigoare a Legii nr. 80/1992 se acordă puncte.',
      'Dispozițiile art. 28 și art. 29 intră în vigoare la data aderării României la Uniunea Europeană.',
      '(1) Art. 175 și art. 179 din Legea nr. 227/2015, așa cum au fost modificate și completate prin prezenta ordonanță de urgență, se aplică.',
    ]) assert.ok(contexts(t).length && contexts(t).every((c) => c === 'historical_ack'), t);
  } finally {
    store.close();
  }
});

test('noteActOf: actul dintr-o notă de pe portal, și când e un ordin, „LEGE nr.” sau „HOTĂRÂREA nr.”', () => {
  const note = (act, mo) => `(la 03-08-2025, Alineatul (1), Articolul 3 a fost abrogat de Alineatul (1), Articolul 34, Anexa nr. 1 din ${act}, publicat în MONITORUL OFICIAL nr. ${mo} )`;
  const mini = miniStore('og-18-2009.json');
  try {
    // În arhiva mică: încă un ordin cu același număr și an, de la alt minister, apărut în altă zi.
    const order = mini.meta.prepare("SELECT * FROM acts WHERE slug = 'ordin-ms-1066-2025'").get();
    const add = (row, kind) => {
      const cols = Object.keys(row);
      mini.meta.prepare(`INSERT INTO acts (${cols}) VALUES (${cols.map(() => '?')})`).run(...Object.values(row));
      mini.meta.prepare('INSERT INTO act_numbers (act_id, kind, number_norm, year) VALUES (?, ?, ?, ?)').run(row.id, kind, row.number_norm, row.year);
    };
    add({ ...order, id: 1, slug: 'ordin-mai-1066-2025', mo_date: '2025-09-01' }, 'ordin');
    add({ ...order, id: 2, slug: 'lege-441-2006', kind: 'lege', number_norm: '441', year: 2006, mo_date: '2006-11-28' }, 'lege');
    add({ ...order, id: 3, slug: 'hg-1176-2024', kind: 'hg', number_norm: '1176', year: 2024, mo_date: '2024-10-07' }, 'hg');
    const idx = buildActIndex(mini.meta);
    const slug = (act, mo) => noteActOf(note(act, mo), idx)?.slug ?? null;
    assert.equal(slug('ORDINUL nr. 1.066 din 3 aprilie 2025', '396 din 5 mai 2025'), 'ordin-ms-1066-2025');
    assert.equal(slug('ORDINUL nr. 1.066 din 20 august 2025', '801 din 1 septembrie 2025'), 'ordin-mai-1066-2025');
    assert.equal(slug('ORDINUL nr. 1.066 din 3 aprilie 2025', '396 din 6 mai 2025'), null, 'altă zi a Monitorului Oficial: nu ghicim');
    assert.equal(slug('LEGE nr. 441 din 27 noiembrie 2006', '955 din 28 noiembrie 2006.'), 'lege-441-2006');
    assert.equal(slug('HOTĂRÂREA nr. 1.176 din 25 septembrie 2024', '1000 din 7 octombrie 2024'), 'hg-1176-2024');
    // O decizie a Curții Constituționale nu abrogă; cazul rămâne de citit de om.
    assert.equal(slug('DECIZIEI nr. 1.066 din 3 aprilie 2025', '396 din 5 mai 2025'), null);
  } finally {
    mini.close();
  }
});
