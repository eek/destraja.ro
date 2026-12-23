// Cazurile de pe /trimiteri (src/lib/trimiteri-cases.ts, trimiteri-list.ts): numele de zi cu zi, domeniul, trimiterea
// subliniată în citat și căutarea. Testele „date reale” spun ce mai e de scris de mână după cazurile noi din ziua aceea.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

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

test('un proiect rămas în urmă: când a fost depus și de când s-a schimbat legea', async () => {
  const { overtakenText } = await import('../../src/lib/trimiteri-shared.ts');
  const r = { rg: '2025-11-18', dp: '2026-10-15' };
  assert.equal(overtakenText(r), 'Proiectul a fost depus pe 18 noiembrie 2025, când se potrivea cu legea. Legea s-a schimbat pe 15 octombrie 2026, așa că proiectul trebuie adus la zi.');
  assert.match(overtakenText({ ...r, pa: 1, da: '2027-01-01' }), /Legea care schimbă textul a apărut pe 15 octombrie 2026 și se aplică de la 1 ianuarie 2027, așa/);
  assert.match(overtakenText({ ...r, pa: 1 }), /a apărut pe 15 octombrie 2026, așa că/);
});

// Zilele din texte sunt cele din date: o notă scrisă de mână sau de model nu poate spune altă zi decât rândul ei.
const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const repealDays = (text) =>
  [...String(text ?? '').matchAll(new RegExp(`(?:abrogat|nu mai este în vigoare)[^.;]*?(?:\\d+/\\d{4}[^.;]*?)?(\\d{4}-\\d{2}-\\d{2}|(\\d{1,2}) (${MONTHS.join('|')}) (\\d{4}))`, 'gu'))].map(
    ([, iso, d, m, y]) => (d ? `${y}-${String(MONTHS.indexOf(m) + 1).padStart(2, '0')}-${d.padStart(2, '0')}` : iso),
  );

test('date reale: ziua abrogării din note și din fișe e cea din date', () => {
  const v = data.verified_rows;
  const cards = JSON.parse(fs.readFileSync(new URL('../../data/trimiteri-refs.json', import.meta.url), 'utf8'));
  let seen = 0;
  for (const r of [...v.broken, ...v.bills]) {
    if (!r.bo) continue;
    for (const day of [...repealDays(r.vn), ...repealDays(cards[r.kt]?.s)]) {
      assert.equal(day, r.bo, `${r.id}: „${r.vn}” / „${cards[r.kt]?.s}”`);
      seen++;
    }
  }
  assert.ok(seen > 100, `doar ${seen} zile găsite în texte`);
});

test('date reale: „scrisă după abrogare” și „rămas în urmă” se potrivesc cu zilele', () => {
  const register = JSON.parse(fs.readFileSync(new URL('../trimiteri/audits/date-legi.json', import.meta.url), 'utf8')).items;
  const v = data.verified_rows;
  for (const r of [...v.broken, ...v.bills]) {
    const known = register[r.ts];
    if (known && (r.ch === 'repealed_act' || r.ch === 'bill_amends_repealed_act')) assert.equal(r.bo, known.on, r.id);
    if (r.ab) assert.ok(r.bo && r.io > r.bo, `${r.id}: scrisă pe ${r.io}, abrogată pe ${r.bo}`);
    assert.ok(!r.bo || r.bb, `${r.id}: o zi fără legea care a schimbat textul`);
  }
  for (const r of v.bills) {
    if (r.dp) assert.ok(r.rg && r.dp > r.rg, `${r.id}: depus pe ${r.rg}, legea schimbată pe ${r.dp}`);
    else if (r.bo && r.rg) assert.ok(r.bo <= r.rg, `${r.id}: era corect la depunere (${r.rg} < ${r.bo})`);
  }
  // Art. 118^1 din Codul muncii e din iulie 2023, iar legea spre care trimite s-a aplicat până la 1 ianuarie 2024.
  const f1 = v.broken.find((r) => r.ss === 'cod-muncii-2003' && r.su === 'art-118^1');
  assert.deepEqual([f1.bo, f1.ab], ['2024-01-01', undefined]);
});

test('cazurile de lămurit din audit nu apar pe pagină', () => {
  const root = new URL('../../', import.meta.url);
  const read = (f) => JSON.parse(fs.readFileSync(new URL(f, root), 'utf8'));
  const held = read('scripts/trimiteri/audits/audit-results.json').items.filter((it) => it.de_lamurit);
  const shown = new Set(read('data/trimiteri.json').verified_rows.broken.map((r) => r.id));
  assert.ok(held.every((it) => it.finding_id && it.de_lamurit.length > 20), 'fiecare are motivul scris');
  assert.deepEqual(held.filter((it) => shown.has(it.finding_id)).map((it) => it.finding_id), []);
});
