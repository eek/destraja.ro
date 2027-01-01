// Cazurile de pe /trimiteri (src/lib/trimiteri-cases.ts, trimiteri-list.ts): numele de zi cu zi, domeniul, trimiterea
// subliniată în citat și căutarea. Testele „date reale” trec datele publicate prin verificările din case-checks.mjs.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

register('./ts-resolve.mjs', import.meta.url);
const { billSpan, billText, caseIdAt, findReference, lawName, lawNumberSpan, missingLaws, overlapText, topicOf, TOPICS } = await import('../../src/lib/trimiteri-cases.ts');
const { caseIdIn, caseMessage, casePath, indexWords, matches, queryWords, topicParam } = await import('../../src/lib/trimiteri-list.ts');
const { EXAMPLES, FIRST, HERO_CASE, SAME_SPOT } = await import('../../src/lib/trimiteri-topics.ts');
const { getBillCases, getCase, getCaseIds, getCases, getClosedCases, getLawTitles, getNearbyCases, getTrimiteriData } = await import('../../src/lib/trimiteri.ts');
const { caseFaults, repealDays } = await import('../trimiteri/case-checks.mjs');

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

// Aceleași verificări opresc un caz nou înainte de publicare (scripts/trimiteri/build-site-data.mjs), deci aici nu pot
// pica decât dacă s-au schimbat regulile sau datele au fost scrise altfel decât prin ea.
const cards = await getLawTitles();
const dates = JSON.parse(fs.readFileSync(new URL('../trimiteri/audits/date-legi.json', import.meta.url), 'utf8')).items;

test('date reale: niciun caz publicat nu se contrazice și fiecare își arată trimiterea', () => {
  const v = data.verified_rows;
  assert.equal(rows.length, v.broken.length + v.cycles.length + v.bills.length + v.conflicts.length);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  assert.deepEqual(Object.fromEntries(caseFaults(v, { cards, dates, rows, proofs })), {});
  const days = [...v.broken, ...v.bills].filter((r) => r.bo).flatMap((r) => [...repealDays(r.vn), ...repealDays(cards[r.kt]?.s)]);
  assert.ok(days.length > 100, `doar ${days.length} zile găsite în texte`);
});

// O lege nouă fără nume scris de mână nu strică pagina: raportul zilei o numește (heldTodos din run-facts.mjs).
test('date reale: o lege fără nume scris de mână apare cu titlul ei oficial, nu cu numărul', () => {
  const bare = missingLaws(data, cards).filter((m) => /^(Legea|OUG|OG|HG) nr\./.test(m.name));
  assert.deepEqual(bare.map((m) => m.slug), [], 'adaugă-le în LAWS, în src/lib/trimiteri-topics.ts');
  // Cele trei legi din cazurile de pe 24 decembrie 2026.
  assert.deepEqual(
    ['og-18-2009', 'lege-31-1990', 'cod-de-procedura-fiscala-2015'].map((slug) => topicOf(slug)),
    ['Sănătate', 'Bănci și firme', 'Taxe'],
  );
  assert.equal(lawName('og-18-2009', 'Ordonanța Guvernului nr. 18/2009'), 'Rezidențiatul');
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

test('date reale: art. 118^1 din Codul muncii nu e „scris după abrogare”', () => {
  // E din iulie 2023, iar legea spre care trimite s-a aplicat până la 1 ianuarie 2024.
  const f1 = data.verified_rows.broken.find((r) => r.ss === 'cod-muncii-2003' && r.su === 'art-118^1');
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

test('adresa unui caz, dus-întors, și linkurile trimise înainte să aibă pagină', () => {
  assert.equal(casePath('BC-0055'), '/trimiteri/bc-0055');
  assert.equal(caseIdIn({ pathname: '/trimiteri/bc-0055' }), 'BC-0055');
  assert.equal(caseIdIn({ pathname: '/trimiteri', hash: '#F-000065' }), 'F-000065');
  for (const pathname of ['/trimiteri', '/trimiteri/cazuri', '/trimiteri/metoda', '/trimiteri/legi-ca-date', '/legi/b687-2026']) assert.equal(caseIdIn({ pathname, hash: '#conflicte' }), null, pathname);
});

test('mesajul spune întâi cine greșește, iar la o suprapunere, unde', () => {
  assert.equal(caseMessage({ kind: 'lege', place: 'Legea nr. 56/2010 · art. 8', text: 'Trimite la art. 5 alin. (1), care a dispărut în 2025.' }), 'Legea nr. 56/2010, art. 8: trimite la art. 5 alin. (1), care a dispărut în 2025.');
  assert.equal(caseMessage({ kind: 'loc', place: 'OUG nr. 195/2002 · art. 70 alin. (2¹)', text: 'Trei proiecte vor același alineat: două cer curs rutier, unul interzice sub 14 ani.' }), 'Trei proiecte vor același alineat: două cer curs rutier, unul interzice sub 14 ani (OUG nr. 195/2002, art. 70 alin. (2¹)).');
});

test('date reale: orice caz de azi sau de altădată are pagină, iar cele încheiate spun de ce', async () => {
  const [{ rows }, closed, ids] = await Promise.all([getCases(), getClosedCases(), getCaseIds()]);
  assert.equal(ids.length, rows.length + Object.keys(closed.info).length, 'un caz nu e și pe listă, și în arhivă');
  assert.equal(new Set(ids.map((id) => id.toLowerCase())).size, ids.length);
  for (const id of ids) {
    assert.equal(caseIdIn({ pathname: casePath(id) }), id);
    const c = await getCase(id);
    assert.ok(c.closed || (c.row && c.proof), id);
    if (c.closed?.why !== 'retras') assert.ok(c.row?.text && c.proof, id);
    if (c.closed?.why === 'inlocuit') assert.ok(rows.some((r) => r.id === c.closed.next), `${id} → ${c.closed.next}`);
  }
});

test('date reale: proiectul își arată cazurile, greșelile întâi, iar cazul, vecinii lui', async () => {
  const data = await getTrimiteriData();
  const pages = new Set([...data.verified_rows.bills.map((r) => r.bp), ...data.verified_rows.conflicts.flatMap((c) => c.bills.map((b) => b.bill_path))]);
  const order = ['proiect', 'loc', 'depasit'];
  for (const p of pages) {
    const cases = await getBillCases(p);
    assert.ok(cases.length, p);
    assert.deepEqual(cases.map((c) => order.indexOf(c.kind)), cases.map((c) => order.indexOf(c.kind)).sort(), p);
    for (const c of cases) if (c.kind === 'loc') assert.ok(c.others.length, c.id);
  }
  assert.deepEqual(await getBillCases('/legi/nu-exista'), []);
  const c = data.verified_rows.conflicts[0];
  const near = await getNearbyCases(c.id);
  assert.ok(near.length <= 5 && near.every((r) => r.id !== c.id));
});
