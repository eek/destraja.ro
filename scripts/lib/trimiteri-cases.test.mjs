// Cazurile de pe /trimiteri (src/lib/trimiteri-cases.ts, trimiteri-list.ts): numele de zi cu zi, domeniul, trimiterea
// subliniată în citat și căutarea. Testele „date reale” spun ce mai e de scris de mână după cazurile noi din ziua aceea.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./ts-resolve.mjs', import.meta.url);
const { billSpan, billText, caseIdAt, findReference, lawName, lawNumberSpan, missingLaws, overlapText, topicOf, TOPICS } = await import('../../src/lib/trimiteri-cases.ts');
const { indexWords, KINDS, matches, queryWords, topicParam } = await import('../../src/lib/trimiteri-list.ts');
const { EXAMPLES, FIRST, HERO_CASE, SAME_SPOT } = await import('../../src/lib/trimiteri-topics.ts');
const { getCases, getLawTitles, getTrimiteriData } = await import('../../src/lib/trimiteri.ts');

const marked = (text, span) => span && text.slice(...span);

test('o lege nouă își ia domeniul și numele din titlul oficial', () => {
  assert.equal(topicOf('lege-9-2027', 'privind pensiile militare de stat'), 'Pensii');
  assert.equal(topicOf('lege-9-2027', null, 'Proiect de Lege pentru modificarea Codului fiscal'), 'Taxe');
  assert.equal(topicOf('lege-9-2027'), 'Alte domenii');
  const titles = { 'lege-9-2027': { n: 'privind pensiile militare de stat, precum și pentru modificarea unor acte' } };
  assert.equal(lawName('lege-9-2027', 'Legea nr. 9/2027', titles), 'Pensiile militare de stat');
  assert.equal(lawName('lege-9-2027', 'Legea nr. 9/2027'), 'Legea nr. 9/2027');
  assert.equal(lawName('cod-nou-2027', 'Codul apelor (Legea nr. 9/2027)', titles), 'Codul apelor');
});

test('trimiterea greșită se găsește în citat, oricum ar fi scrisă', () => {
  const at = (tu, q, ch = 'bill_targets_repealed_unit', tc = 'Legea nr. 198/2023') => marked(q, billSpan({ ch, tu, tc }, q));
  assert.equal(at('art-101/alin-5', '1. La articolul 101, alineatele (2), (5), (6) se abrogă.'), '(5)');
  assert.equal(at('art-24/alin-2/lit-b', 'La art. 24 alin. (2) lit. b), definiția se modifică'), 'art. 24 alin. (2) lit. b)');
  assert.equal(at('art-61^1', '1. După articolul 61 se introduce un nou articol, art.61¹, cu următorul cuprins:', 'bill_insert_collision'), 'art.61¹');
  assert.equal(at('art-6', 'Prin derogare de la art.6 din Legea nr.263/2010 privind pensiile', 'bill_introduces_broken_ref', 'Legea nr. 263/2010'), 'art.6 din Legea nr.263/2010');
  assert.equal(at('art-i', 'La articolul I din ordonanță', 'bill_insert_collision'), 'articolul I');
  assert.equal(at('art-i', 'La articolul 5 din ordonanță', 'bill_insert_collision'), null);
  assert.equal(marked('Legii nr.263 din 16 decembrie 2010 privind', lawNumberSpan('Legii nr.263 din 16 decembrie 2010 privind', 'Legea nr. 263/2010')), 'Legii nr.263 din 16 decembrie 2010');
  assert.equal(lawNumberSpan('Legea nr. 1263/2010', 'Legea nr. 263/2010'), null);
});

test('când citatul nu cuprinde trimiterea, o luăm din textul proiectului, fără să adăugăm nimic', () => {
  const r = { ch: 'bill_amends_repealed_act', tu: '', tc: 'Legea nr. 263/2010', q: '1. La articolul 114 se introduce o literă nouă:' };
  const text = 'LEGE\n\npentru completarea Legii nr.263/2010 privind pensiile\n\nArticol unic.- Legea nr.263/2010 privind sistemul unitar de pensii publice se completează după cum urmează:\n\n1. La articolul 114 se introduce o literă nouă:';
  const found = findReference(r, text);
  assert.equal(marked(found.text, found.mark), 'Legea nr.263/2010');
  assert.ok(found.text.startsWith('Articol unic.'));
  assert.equal(findReference(r, 'un text care nu pomenește legea'), null);
});

test('frazele cazurilor fără text scris de mână', () => {
  const bill = { id: 'X', q: '', tc: 'Legea nr. 1/2011', tu: 'art-9/alin-2', bo: '2026-03-01', bb: 'Legea nr. 5/2026' };
  assert.equal(billText({ ...bill, ch: 'bill_targets_repealed_unit' }), 'Vrea să schimbe art. 9 alin. (2), care a dispărut în 2026.');
  assert.equal(billText({ ...bill, ch: 'bill_targets_repealed_unit', q: 'Alineatul (2) se abrogă.', dp: '2026-03-01' }), 'Vrea să scoată art. 9 alin. (2), dispărut după depunerea proiectului.');
  assert.equal(billText({ ...bill, ch: 'bill_amends_repealed_act', tu: '', dp: '2026-03-01' }), 'Schimbă o lege scoasă din vigoare între timp de Legea nr. 5/2026.');
  const overlap = { id: 'X', bills: [{}, {}, {}], conflict_kind: 'concurrent_insert_collision', divergent_texts: true };
  assert.equal(overlapText(overlap), 'Trei proiecte vor același număr nou, cu texte diferite.');
  assert.equal(overlapText({ ...overlap, divergent_texts: false }), 'Trei proiecte fac aceeași schimbare.');
});

test('căutarea nu ține cont de diacritice, de terminații și de „legea nr.”, dar numerele le cere întregi', () => {
  const has = (text, q) => matches(indexWords(text), queryWords(q));
  assert.ok(has('Art. 118¹ din Codul muncii trimite la Legea nr. 277/2010', 'codul MUNCII 118^1'));
  assert.ok(has('Alocația copilului', 'alocatii copii'));
  assert.ok(has('Pl-x 420/2024', 'plx 420/2024'));
  assert.ok(has('Hotărârea Guvernului nr. 1.178/2024', 'legea 1178/2024'));
  assert.ok(has('Art. 90 din Legea nr. 265/2022', 'art. 90'));
  assert.ok(!has('Art. 905 din Codul civil', 'art. 90'));
});

test('adresele domeniilor sunt diferite și fără diacritice', () => {
  const params = TOPICS.map(topicParam);
  assert.equal(new Set(params).size, params.length);
  assert.equal(topicParam('Păduri și natură'), 'paduri-si-natura');
});

const data = await getTrimiteriData();
const { rows, proofs } = await getCases();

test('date reale: fiecare lege are nume și domeniu scrise de mână', async () => {
  const missing = missingLaws(data, await getLawTitles());
  assert.deepEqual(
    missing.map((m) => `${m.slug} (${m.cite}): acum apare „${m.name}”, la „${m.topic}”`),
    [],
    'legi fără nume; adaugă-le în LAWS, în src/lib/trimiteri-topics.ts',
  );
});

test('date reale: fiecare caz are rând, dovadă și trimiterea subliniată în citat', () => {
  const v = data.verified_rows;
  assert.equal(rows.length, v.broken.length + v.cycles.length + v.bills.length + v.conflicts.length);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  for (const r of rows) {
    assert.ok(KINDS.includes(r.kind) && TOPICS.includes(r.topic) && r.name && r.place && r.text, r.id);
    assert.ok(!/\^\d|undefined|null|\d{4}-\d{2}-\d{2}/.test(`${r.name} ${r.place} ${r.text}`), `${r.id}: ${r.text}`);
    const p = proofs[r.id];
    assert.ok(p.links.length && p.links.every((l) => l.href), r.id);
    if (r.kind !== 'loc') assert.ok(p.quotes.some((q) => q.mark && q.text.slice(...q.mark).trim()), `${r.id}: trimiterea nu se vede în niciun citat`);
  }
});

test('date reale: cazurile alese pentru pagină mai există', () => {
  const kindOf = (key) => rows.find((r) => r.id === caseIdAt(data, key))?.kind;
  const gone = [HERO_CASE, SAME_SPOT.id, ...FIRST].filter((key) => !kindOf(key));
  assert.deepEqual(gone, [], 'au ieșit de pe pagină; alege altele în src/lib/trimiteri-topics.ts');
  for (const e of EXAMPLES) assert.equal(kindOf(e.at), e.kind, `exemplul „${e.text}”`);
  const slugs = data.verified_rows.conflicts.find((c) => c.id === SAME_SPOT.id).bills.map((b) => b.slug).sort();
  assert.deepEqual(slugs, Object.keys(SAME_SPOT.slips).sort());
});
