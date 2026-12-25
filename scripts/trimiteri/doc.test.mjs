import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { parseDocument, checkUnitPath, parseAmendmentNote, isRepealedText, parseArticleBody, lookupSubPath } from './doc.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
import { TEST_ACTE_DIR as ACTE_DIR } from './paths.mjs';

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

test('parseDocument cleanly reconstructs major Romanian codes and tricky real docs', () => {
  const store = openStore(ACTE_DIR);
  try {
    const load = (slug) => {
      const a = store.meta.prepare('SELECT id FROM acts WHERE slug = ?').get(slug);
      const d = store.latestDoc(a.id);
      return parseDocument(d.doc, store.units(d.doc));
    };

    // Codul fiscal: art-7 & art-8 recovered from art-6; art-7 points parsed
    const cf = load('cod-fiscal-2015');
    assert.equal(cf.duplicates.length, 0);
    assert.equal(checkUnitPath(cf, 'art-7/pct-15').status, 'ok');
    assert.equal(checkUnitPath(cf, 'art-8/alin-6').status, 'ok');
    assert.equal(checkUnitPath(cf, 'art-18^2').status, 'repealed');
    assert.equal(checkUnitPath(cf, 'art-47/alin-1/lit-c').status, 'ok');
    assert.equal(checkUnitPath(cf, 'art-503').status, 'ok');

    // Codul administrativ (OUG 57/2019): art-370, 465, 468, 638 recovered from formula; annexes parsed
    const ca = load('oug-57-2019');
    assert.equal(ca.duplicates.length, 0);
    assert.equal(checkUnitPath(ca, 'art-370').status, 'ok');
    assert.equal(checkUnitPath(ca, 'art-465/alin-1/lit-g').status, 'ok');
    assert.equal(checkUnitPath(ca, 'art-638').status, 'ok');
    assert.equal(checkUnitPath(ca, 'anexa-5').status, 'ok');

    // Codul civil: art-1270 recovered from art-999 despite thousands dots; art-106 Note stripped
    const cc = load('cod-civil-2009');
    assert.equal(cc.duplicates.length, 0);
    assert.equal(checkUnitPath(cc, 'art-1270').status, 'ok');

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

test('după o notă a portalului, litera sau alineatul următor revine în lege (nu e text citat)', () => {
  const store = openStore(ACTE_DIR);
  try {
    const load = (slug) => {
      const d = store.latestDoc(store.meta.prepare('SELECT id FROM acts WHERE slug = ?').get(slug).id);
      return parseDocument(d.doc, store.units(d.doc));
    };
    // Pl-x 507/2025 era acuzat că abrogă o literă care nu există: „f^8)” vine în Codul fiscal după o Notă la „f^4)”.
    const cf = load('cod-fiscal-2015');
    for (const l of ['f^4', 'f^5', 'f^8']) assert.equal(checkUnitPath(cf, `art-153/alin-1/lit-${l}`).status, 'ok', `lit. ${l})`);
    // Legea nr. 50/1991: „a^4) Eliminată;” (ordonanța care o adăugase a fost respinsă), deci numărul e liber (PL-x 174/2020).
    assert.equal(checkUnitPath(load('lege-50-1991'), 'art-2/alin-4/lit-a^4').status, 'repealed');
    // OUG nr. 95/2021: nota de la art. 7 citează un „Articolul LXXIII”, iar alin. (4)-(12) se pierdeau cu ea.
    const o95 = load('oug-95-2021');
    for (const n of [4, 7, 12]) assert.equal(checkUnitPath(o95, `art-7/alin-${n}`).status, 'ok', `alin. (${n})`);
  } finally {
    store.close();
  }
});

test('un număr văzut doar într-o notă nu e „inexistent”, ci neclar; ș și ț sunt litere', () => {
  const text = ['(1) Text.', '(2) Text.', 'Notă', 'Potrivit art. II din Legea nr. 1/2020:', '„(7) Text citat.', '(8) Alt text citat.”', '(3) Text.'].join('\n');
  const doc = parseDocument({ items: [{ k: 'u', id: 'art-1' }] }, [{ id: 'art-1', unit: { label: 'Articolul 1', blocks: [{ t: 'p', text }] } }]);
  assert.equal(checkUnitPath(doc, 'art-1/alin-3').status, 'ok');
  assert.equal(checkUnitPath(doc, 'art-1/alin-8').status, 'ambiguous');
  assert.equal(checkUnitPath(doc, 'art-1/alin-9').status, 'missing');
  const lit = parseArticleBody(['Se pedepsește:', 's) unu;', 'ș) doi;', 't) trei;', 'ț) patru.']);
  assert.match(lookupSubPath(lit, ['lit-ț']).text, /patru/);
  assert.match(lookupSubPath(lit, ['lit-t']).text, /trei/);
});

// ─── Datele cu contractul 1.14: `structured` pe lista de unități (store.units) ──────────────────────────────────────

const p = (...lines) => lines.map((text) => ({ t: 'p', text }));
const read = (units, { completeness = { annexes: 'ok' }, structured = true } = {}) => {
  const items = Object.entries(units).map(([id, [label, ...blocks]]) => ({ k: 'u', id, unit: { label, blocks: blocks.flat() } }));
  return parseDocument({ items: items.map(({ k, id }) => ({ k, id })), completeness }, Object.assign(items.map(({ id, unit }) => ({ id, unit })), { structured }));
};
const status = (doc, id) => checkUnitPath(doc, id).status;

test('articolul citat e text al celui care îl dă, nu un articol al actului (Legea nr. 196/2016, Legea nr. 247/2005)', () => {
  const doc = read({
    'art-1': ['Articolul 1', p('Text.')],
    'art-2': ['Articolul 2', p('Legea nr. 5/2000 se modifică după cum urmează:', '1. Articolul 14 va avea următorul cuprins:', 'Articolul 14', '(1) Textul altei legi.', '(2) Alt text.')],
    // Un articol cu trimiteri la numere mai mici nu mai închide nimic.
    'art-3': ['Articolul 3', p('Prezenta lege se completează cu Legea nr. 6/2000.')],
    'art-4': ['Articolul 4', p('(1) Text.', '(2) Text.')],
  });
  assert.deepEqual([...doc.mainById.keys()], ['art-1', 'art-2', 'art-3', 'art-4']);
  assert.equal(status(doc, 'art-4/alin-2'), 'ok');
  assert.equal(status(doc, 'art-4/alin-3'), 'missing');
  assert.equal(status(doc, 'art-5'), 'missing');
  // Numărul apare în textul legii: nu spunem că nu există.
  assert.equal(status(doc, 'art-14'), 'ambiguous');
});

test('articolele romane au cifre arabe în adresă, dar rămân „art. II” (contract §4.3)', () => {
  const doc = read({ 'art-1': ['Articolul I', p('Legea nr. 5/2000 se abrogă.')], 'art-2': ['Articolul II', p('(1) Text.')], 'art-2^1': ['Articolul II^1', p('Text.')], 'art-295^28a': ['Articolul 295^28a', p('Text.')] });
  assert.equal(doc.numbering, 'roman');
  assert.deepEqual(['art-ii/alin-1', 'art-ii^1', 'art-295^28a', 'art-iii'].map((id) => status(doc, id)), ['ok', 'ok', 'ok', 'missing']);
});

test('nota portalului nu e textul actului, nici în datele de dinainte de contractul 1.14', () => {
  const units = {
    'art-1': ['Articolul 1', p('(1) Text.'), { t: 'note', text: 'Notă ...\nArt. II din OUG nr. 8/2026:\nArticolul II\n(1) Prin derogare.\n(7) Alt termen.' }, { t: 'table', note: true, rows: [['Articolul 9', 'din notă']] }, p('(2) Text.')],
    'art-2': ['Articolul 2', p('(1) Text.')],
  };
  for (const structured of [true, false]) {
    const doc = read(units, { structured });
    assert.deepEqual([...doc.mainById.keys()], ['art-1', 'art-2'], `structured ${structured}`);
    assert.equal(doc.mainById.get('art-1').parsed.fullText, '(1) Text.\n(2) Text.');
    assert.equal(status(doc, 'art-1/alin-2'), 'ok');
    assert.equal(status(doc, 'art-1/alin-3'), 'missing');
  }
  // Alineatul văzut doar în notă poate fi al legii, dacă nota s-a terminat mai devreme decât credem.
  assert.equal(status(read(units), 'art-1/alin-7'), 'ambiguous');
});

test('notele de modificare spun cine a schimbat articolul: cele cu dată, cele vechi și cele tăiate în trei', () => {
  const old = 'Art. 1 a fost modificat de pct. 2 al art. I din LEGEA nr. 5 din 3 mai 2004, publicată în MONITORUL OFICIAL nr. 400 din 5 mai 2004.';
  for (const structured of [true, false]) {
    const doc = read({ 'art-1': ['Articolul 1', p('Text.', '(la 01-02-2024,', 'Articolul 1 a fost modificat de LEGEA nr. 3 din 5 ianuarie 2024', ')'), { t: 'note', amend: true, text: old }] }, { structured });
    const { notes, parsed } = doc.mainById.get('art-1');
    assert.deepEqual(notes.map((n) => [n.date, n.op]), [['2024-02-01', 'modifica'], [null, 'modifica']], `structured ${structured}`);
    assert.equal(parsed.fullText, 'Text.');
  }
});

test('un paragraf lipit de o notă nu dovedește nimic', () => {
  const units = (glued) => ({ 'art-1': ['Articolul 1', p('(1) Text.'), { t: 'p', ...(glued && { glued: true }), text: 'Notă ... Potrivit art. 5 din Legea nr. 1/2000. (2) Abrogat.' }], 'art-2': ['Articolul 2', p('Text.')] });
  for (const structured of [true, false]) {
    const doc = read(units(true), { structured });
    assert.equal(doc.mainById.get('art-1').parsed.fullText, '(1) Text.');
    assert.deepEqual(['art-1/alin-1', 'art-1/alin-2', 'art-9'].map((id) => status(doc, id)), ['ok', 'ambiguous', 'ambiguous']);
  }
  assert.equal(status(read(units(false)), 'art-9'), 'missing');
});

test('articolele unei anexe sunt ale anexei, cu textul pe rândul lor sau sub antet, dar numai la rând', () => {
  const doc = read({
    ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`art-${n}`, [`Articolul ${n}`, p('Text.')]])),
    'anexa-1': ['Anexa nr. 1', p('ANEXA 1', 'Statutul societății', 'Articolul 1 Denumirea Societatea se numește așa.', 'Articolul 2', 'Text.', 'Articolul 3 Sediul Sediul e în București.', 'Articolul 9 Prevederile se aplică.', 'x'.repeat(200))],
    'anexa-2': ['Anexa nr. 2', p('Text.', 'y'.repeat(200))],
  });
  assert.equal(doc.annexes.length, 2);
  assert.deepEqual(doc.annexById.get('anexa-1').units.map((u) => u.localId), ['art-1', 'art-2', 'art-3']);
  assert.deepEqual(['anexa-1/art-3', 'anexa-1/art-4', 'art-7', 'art-8', 'anexa-2', 'anexa-3'].map((id) => status(doc, id)), ['ok', 'missing', 'ok', 'missing', 'ok', 'missing']);
});

test('o anexă care lipsește din copia noastră nu e o anexă care nu există (HG nr. 1705/2006, HG nr. 1582/2005)', () => {
  const own = { 'art-1': ['Articolul 1', p('Se aprobă inventarul din anexele nr. 1-3.')] };
  const annex = (n) => ({ [`anexa-${n}`]: [`Anexa nr. ${n}`, p('z'.repeat(300))] });
  // Fără nicio anexă la noi, cu una din mijloc lipsă, sau doar cu titlul ei.
  assert.equal(status(read(own), 'anexa-2'), 'incomplete_annexes');
  assert.equal(status(read({ ...own, ...annex(1), ...annex(3) }), 'anexa-2'), 'incomplete_annexes');
  assert.equal(status(read({ ...own, ...annex(1), 'anexa-2': ['Anexa nr. 2', p('REGULAMENT')] }), 'anexa-3'), 'incomplete_annexes');
  assert.equal(status(read({ ...own, ...annex(1), ...annex(2) }), 'anexa-3'), 'missing');
  // O hotărâre de două articole care aprobă norme: „art. 12” e al normelor, pe care nu le putem citi mereu pe articole.
  assert.equal(status(read({ ...own, ...annex(1) }), 'art-12'), 'incomplete_annexes');
  assert.equal(status(read(own), 'art-12'), 'missing');
});

test('anexa din mijlocul actului și articolele rămase după semnături (Codul fiscal, OUG nr. 121/2023)', () => {
  const doc = read({
    'art-1': ['Articolul I', p('Text.')],
    'art-2': ['Articolul II', p('Text.', 'Anexa nr. 1', 'Lista formelor de organizare.')],
    'art-3': ['Articolul III', p('… fișa postului')],
    formula: ['Formula finală', p('nu se contrasemnează.', 'Articolul IV', 'Text.', 'Articolul IX', 'Citat.', 'Articolul V', 'Text.')],
  });
  assert.deepEqual([...doc.mainById.keys()], ['art-i', 'art-ii', 'art-iii', 'art-iv', 'art-v']);
  assert.equal(doc.mainById.get('art-ii').parsed.fullText, 'Text.');
  assert.equal(status(doc, 'anexa-1'), 'ok');
});

test('un titlu care își reia numerotarea: articolele lui contează, cele citate nu (Legea nr. 161/2003, Cartea II; Legea nr. 247/2005)', () => {
  const doc = read({
    ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`art-${n}`, [`Articolul ${n}`, p('(1) Text.', '(2) Text.')]])),
    'partea-2': ['Titlul II Modificarea unor acte', p('Articolul I', 'Legea nr. 5/2000 se modifică:', 'Articolul 15', '(1) Citat.', 'Articolul II*)', 'Text.', 'Articolul III', 'Abrogat.')],
    'partea-7': ['Titlul VII Despăgubiri', p('Articolul 1', '(1) Text.', '(3) Text.', 'Articolul 2', 'Abrogat.', 'Articolul 12', 'Text citat.')],
    'partea-7/pct-1': ['Punctul 1', p('Articolul 90')],
  });
  assert.equal(doc.numbering, 'arabic');
  assert.deepEqual(doc.mainUnits.slice(7).map((u) => [u.id, u.sourceItemId]), [['art-i', 'partea-2'], ['art-ii', 'partea-2'], ['art-iii', 'partea-2'], ['art-1', 'partea-7'], ['art-2', 'partea-7']]);
  // Cele două articole 1 au alineate diferite; „alin. (9)” nu e în niciunul, dar nu știm care e cel citat.
  assert.deepEqual(['art-1/alin-2', 'art-1/alin-3', 'art-1/alin-9', 'art-2'].map((id) => status(doc, id)), ['ok', 'ok', 'ambiguous', 'ok']);
  assert.deepEqual(['art-ii', 'art-iii', 'art-iv', 'art-12', 'art-15'].map((id) => status(doc, id)), ['ok', 'repealed', 'missing', 'ambiguous', 'ambiguous']);
  assert.deepEqual(['art-3/alin-9', 'art-8', 'art-90'].map((id) => status(doc, id)), ['missing', 'missing', 'missing']);
});
