// De unde vine textul în vigoare: biblioteca noastră (lege-arhiva.mjs), Consiliul Legislativ (lege-consiliu.mjs) și ordinea
// lor (lege-surse.mjs). Fără rețea: node --test scripts/lib/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { articleOf, articlesOf, changesSince, recentChanges, strangers, touches } from './lege-arhiva.mjs';
import { CouncilError, councilArticles, councilLabel, councilSource } from './lege-consiliu.mjs';
import { lawSources, ordinanceArticles } from './lege-surse.mjs';
import { PortalError } from './legislatie.mjs';
import { actStore, amendedArticles, baselineForText, baselinePrompt, changedArticles, keepKnown, lawKey, outdatedBy } from './baseline.mjs';

const TODAY = '2026-12-23';
const p = (...lines) => lines.map((text) => ({ t: 'p', text }));
const note = (text) => ({ t: 'note', text });
const unit = (label, ...blocks) => ({ k: 'u', id: label, u: { kind: 'articol', label, blocks: blocks.flat() } });

// O arhivă mică, cu doar ce citește lege-arhiva.mjs din Generation. `acts`: { slug: { cite, date, form, kind, items, incoming } }.
function archive(acts, contract = '1.14') {
  const rows = Object.entries(acts).map(([slug, a], i) => {
    const [, kind, number, year] = /^(\w+)-([\d.]+)-(\d+)$/.exec(slug);
    return { id: i + 1, slug, kind, number, year: Number(year), cite: a.cite, title: a.title ?? a.cite, mo_date: a.date, text_policy: 'show', portal_id: 100 + i, ...a };
  });
  const byId = (id) => rows.find((r) => r.id === id);
  return {
    dataDate: '2026-12-19',
    meta: { contract },
    q: { cite: { all: (kind, number, year) => rows.filter((r) => r.kind === kind && r.number === number && r.year === year) } },
    db: { prepare: () => ({ all: (since) => rows.filter((r) => r.mo_date >= since).map(({ id }) => ({ id })) }) },
    byId,
    bySlug: (slug) => rows.find((r) => r.slug === slug),
    codePair: () => null,
    texts: (id) => [{ doc: id }],
    doc: (id) => ({ items: byId(id).items ?? [] }),
    currentText: (act) => ({ kind: act.form ? 'consolidated' : 'published', since: act.form ?? null, publication: { mo_date: act.mo_date }, doc: act.id }),
    incoming: (id) => (byId(id).incoming ?? []).map((r) => ({ published_on: r.date, effect: r.effect ?? 'modifica', scope: r.scope ?? 'partial', units: JSON.stringify(r.units ?? []), from_id: rows.find((x) => x.slug === r.from).id, sure: r.sure ?? true })),
    confidence: () => 'confirmed',
    isConfirmed: (r) => r.sure,
  };
}
const LEGE_10 = { tipAct: 'LEGE', numar: '10', an: '2010' };
const xmlArt = (num, text, extra = '') => `<P Tip="Art" Et="${num}" ID="A"><P Tip="PAR" ID="B">${text}</P>${extra}</P>`;
const councilRow = (label, xml, file = `${label.replace('/', '')}_DST_OUG542026_18-12-2026.xml`) => ({ etichetaAct: label, titlu: `Legea ${label} ^)`, versiune: 3, denumireFisierConsolidare: file, dataCreare: '2026-12-20T10:00:00', utilizatorLucru: 'NUME SECRET', continutXML: `<ACT>${xml}</ACT>` });
const answer = (data, status = 200) => async () => new Response(typeof data === 'string' ? data : JSON.stringify({ data }), { status });
const tmp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'consiliu-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const council = (t, data, status, more) => councilSource({ dir: tmp(t), today: TODAY, pauseMs: 0, fetchImpl: answer(data, status), ...more });
const sources = (t, { acts, data = [], status, ...rest }) => lawSources({ today: TODAY, changed: changedArticles, archive: acts && archive(acts), council: council(t, data, status), ordinances: () => [], portal: async () => ({ found: false, reason: '-' }), ...rest });

test('articolul din bibliotecă: textul, notele și textul străin de după o notă', () => {
  const clean = articleOf({ label: 'Articolul 3', blocks: [...p('(1) Primul.', '(2) Al doilea.'), note('(la 01-02-2024, Alineatul (2) a fost modificat de LEGEA nr. 1)')] });
  assert.deepEqual([clean.content, clean.notes.length, clean.unsure], ['(1) Primul.\n(2) Al doilea.', 1, undefined]);
  // O notă care se termină cu două puncte aduce textul altui act.
  const foreign = articleOf({ label: 'Articolul 3', blocks: [...p('(1) Primul.'), note('Notă: Conform art. II din OUG nr. 8/2026:'), ...p('(1) Prin derogare de la art. 3…')] });
  assert.match(foreign.unsure, /notă a portalului/);
  // După o decizie, articolul continuă la următorul alineat.
  assert.equal(articleOf({ label: 'Articolul 3', blocks: [...p('(1) Primul.'), note('Notă: Decizie de respingere: nr. 5/2020.'), ...p('(2) Al doilea.')] }).unsure, undefined);
  for (const head of ['Articolul 4', 'Art. 4. - Alt text.', 'Articolul 270^2 a)']) assert.match(articleOf({ label: 'Articolul 3', blocks: p('(1) Primul.', head) }).unsure, /alt articol/, head);
});

test('formula de adoptare și titlul secțiunii următoare nu sunt textul articolului', () => {
  const of = (...lines) => articleOf({ label: 'Articolul 3', blocks: p(...lines) }).content;
  assert.equal(of('Legea intră în vigoare. Această lege a fost adoptată de Parlamentul României, cu respectarea art. 75 din Constituție.'), 'Legea intră în vigoare.');
  assert.equal(of('(1) Primul.', '§ 3. Depășirea'), '(1) Primul.');
});

test('articolele nedespărțite sau amestecate cu ale altor acte nu se dau', () => {
  const doc = (...items) => articlesOf({ items });
  assert.match(doc({ k: 'u', id: 'preambul', u: { kind: 'preambul', blocks: p('Articolul 1', 'Text.', 'Articolul 2', 'Text.') } }).broken, /nu sunt despărțite/);
  // „17, 291, 18”: art. 291 e citat dintr-o altă lege, iar art. 17 e trunchiat înaintea lui.
  const nums = ['16', '17', '291', '18', '19', '20'].map((num) => ({ num }));
  const { foreign, cut, broken } = strangers(nums);
  assert.deepEqual([[...foreign], [...cut], broken], [[2], [1], false]);
  const { articles } = doc(...nums.map((a) => unit(`Articolul ${a.num}`, p(`Textul ${a.num}.`))));
  assert.deepEqual(articles.filter((a) => a.unsure).map((a) => a.num), ['17']);
  assert.ok(!articles.some((a) => a.num === '291'));
  // „295^28a” și „295^28b” stau între 295^28 și 295^29 și nu se confundă cu articolul 295.
  const letters = ['295', '295^28', '295^28a', '295^28b', '295^29', '296'];
  const { articles: own } = doc(...['294', ...letters].map((num) => unit(`Articolul ${num}`, p(`Textul ${num}.`))));
  assert.deepEqual(own.filter((a) => !a.unsure).map((a) => a.num), ['294', ...letters]);
});

test('schimbările de după formă: din relații și din textul legilor noi', () => {
  const g = archive({
    'lege-10-2010': { cite: 'Legea nr. 10/2010', date: '2010-01-10', form: '2025-01-01', incoming: [{ from: 'lege-1-2026', date: '2026-02-01', units: ['art-5'] }, { from: 'lege-9-2024', date: '2024-02-01', units: ['art-7'] }] },
    'lege-9-2024': { cite: 'Legea nr. 9/2024', date: '2024-02-01' },
    'lege-1-2026': { cite: 'Legea nr. 1/2026', date: '2026-02-01' },
    'oug-52-2026': { cite: 'OUG nr. 52/2026', date: '2026-12-01', items: [unit('Articolul 4', p('Legea nr. 10/2010 privind ceva se modifică după cum urmează: 1. Articolul 7 se modifică și vor avea următorul cuprins:', '„Art. 7. - Textul nou, potrivit art. 99.”'))] },
  });
  const recent = recentChanges(g, changedArticles, { today: TODAY });
  const list = changesSince(g, g.bySlug('lege-10-2010'), '2025-01-01', { recent });
  assert.deepEqual(list.map((c) => [c.cite, c.nums]), [['OUG nr. 52/2026', ['7']], ['Legea nr. 1/2026', ['5']]]);
  assert.ok(touches(list[0], '7') && touches(list[0], '7^1') && !touches(list[0], '5'));
  assert.ok(touches({ nums: null }, '5'));
});

test('Consiliul: textul abrogat, notele, denumirile marginale, imaginile și anexele', () => {
  const [a, b, c, d] = councilArticles(
    `<ACT><P Tip="PAR" ID="1">^) A se vedea LEGEA 35/2019: în tot cuprinsul legii, sintagma „stagiu de cotizare” se înlocuiește cu sintagma „stagiu de asigurare”.</P>
    <P Tip="CAP" Et="I" ID="2"><P Tip="DM" ID="3">Scopul legii</P><P Tip="Art" Et="1" ID="4"><P Tip="ALN" Et="(1)" ID="5">Primul:<P Tip="LIT" Et="a)" ID="6">litera a;</P></P><P Tip="ALN" Et="(2)" Tag="Abrogat" ID="7">Text vechi.</P></P>
    <P Tip="NFC" ID="8">Abrogat prin LEGEA 5/2020 -- aln. (2)</P>
    <P Tip="Art" Et="2" Tag="Abrogat" ID="9"><P Tip="PAR" ID="10">Text vechi.</P></P>
    <P Tip="Art" Et="2^1" ID="11"><P Tip="PAR" ID="12">Condiția stagiului de cotizare ^) nu se aplică.</P></P>
    <P Tip="Art" Et="3" ID="13"><P Tip="PAR" ID="14">Formula: <figure style="x"><img src="data:image/png;base64,AAAA" data-size="1"></figure></P></P></P>
    <P Tip="ANX" Et="1" ID="15"><P Tip="Art" Et="4" ID="16"><P Tip="PAR" ID="17">Din anexă.</P></P></P></ACT>`,
    TODAY,
  );
  assert.deepEqual([a.num, a.content], ['1', 'Scopul legii\n(1) Primul:\na) litera a;\n(2) Abrogat.']);
  assert.deepEqual(a.notes, ['Abrogat prin LEGEA 5/2020 -- aln. (2)']);
  assert.equal(b.content, 'Abrogat.');
  assert.deepEqual([c.num, c.content], ['2^1', 'Condiția stagiului de cotizare nu se aplică.']);
  assert.match(c.notes[0], /^Notă: A se vedea LEGEA 35\/2019/);
  assert.equal(d.content, 'Formula:\n[formulă: imagine]');
  assert.equal(councilArticles('<ACT><P Tip="ANX" Et="1" ID="15"><P Tip="Art" Et="4" ID="16"></P></P></ACT>', TODAY).length, 0);
});

test('Consiliul: o schimbare care se aplică mai târziu vine prima, iar textul unei legi căzute la Curte nu se dă', () => {
  const nfc = (s) => `<P Tip="NFC" ID="9">${s}</P>`;
  const [later, annulled] = councilArticles(`<ACT>${xmlArt(1, 'Text.')}${nfc('Modificat prin LEGEA 1/2025 -- art. 1')}${nfc('Modificat prin OUG 70/2025 -- aln. (8), se aplică de la data de 1 ianuarie 2027')}${xmlArt(2, 'Text.')}${nfc('Admite exceptie de neconstitutionalitate prin DECIZIA 150/2020, constată că OUG 26/2020 este neconstituțională, în ansamblul său')}</ACT>`, TODAY);
  assert.match(later.notes[0], /^Notă: .*1 ianuarie 2027/);
  assert.equal(later.unsure, undefined);
  assert.match(annulled.unsure, /neconstituționale/);
});

test('cererile către Consiliu: numele angajaților nu se salvează, un act se cere o dată, primul refuz le oprește', async (t) => {
  assert.equal(councilLabel({ tipAct: 'ORDONANȚĂ DE URGENȚĂ', numar: '57', an: '2019' }), 'OUG57/2019');
  const dir = tmp(t);
  const source = councilSource({ dir, today: TODAY, pauseMs: 0, fetchImpl: answer([councilRow('L10/2010', xmlArt(1, 'Text.')), councilRow('L10/2011', '')]) });
  const res = await source.get(LEGE_10);
  assert.deepEqual([res.title, res.by.numar, res.by.date, res.articles.length], ['Legea L10/2010', '54', '2026-12-18', 1]);
  await source.get(LEGE_10);
  assert.equal(source.stats.requests, 1);
  const { gunzipSync } = await import('node:zlib');
  assert.ok(!gunzipSync(fs.readFileSync(path.join(dir, 'L10-2010.json.gz'))).toString().includes('SECRET'));

  const refused = councilSource({ dir: tmp(t), today: TODAY, pauseMs: 0, fetchImpl: answer('<html>captcha</html>', 403) });
  await assert.rejects(refused.get(LEGE_10), CouncilError);
  await assert.rejects(refused.get({ ...LEGE_10, numar: '11' }), /oprite azi/);
  assert.equal(refused.stats.requests, 1);
});

test('ordinea surselor: articolul sigur rămâne al bibliotecii, cel nesigur vine de la Consiliu, cu forma lui', async (t) => {
  const items = [unit('Articolul 1', p('Text bun.')), unit('Articolul 2', p('Text.', 'Articolul 3', 'Lipit.')), unit('Articolul 4', p('Text.', 'Articolul 5', 'Lipit.'))];
  const acts = { 'lege-10-2010': { cite: 'Legea nr. 10/2010', date: '2010-01-10', form: '2026-01-01', items }, 'oug-54-2026': { cite: 'OUG nr. 54/2026', date: '2026-12-19' } };
  const src = sources(t, { acts, data: [councilRow('L10/2010', xmlArt(1, 'Text cu indici pierduți.') + xmlArt(2, 'Text întreg.'))] });
  assert.equal((await src.get(LEGE_10, ['1'])).source, 'arhiva');
  assert.equal(src.council.stats.requests, 0);
  const res = await src.get(LEGE_10, ['1', '2', '4']);
  assert.deepEqual([res.source, res.article('1').content, res.from('1')], ['arhiva', 'Text bun.', null]);
  // Forma Consiliului e cea cu OUG nr. 54/2026, publicată pe 19 decembrie (semnată pe 18).
  assert.deepEqual([res.article('2').content, res.from('2')], ['Text întreg.', { source: 'consiliu', form: { kind: 'consolidated', date: '2026-12-19', by: 'OUG nr. 54/2026' } }]);
  assert.match(res.trouble('4'), /alt articol/);
  assert.equal(src.council.stats.requests, 1);
});

test('o ordonanță nouă, nedespărțită în bibliotecă, vine din textul ei din Monitorul Oficial', async (t) => {
  const text = 'ORDONANȚĂ DE URGENȚĂ\nArt. 1. — (1) Unu.\n(2) Doi.\nArt. 2. — Trei.\nPRIM-MINISTRU\nNUME\nANEXĂ\nArt. 3. — Din anexă.';
  assert.deepEqual(ordinanceArticles(text).articles.map((a) => [a.num, a.content]), [['1', '(1) Unu.\n(2) Doi.'], ['2', 'Trei.']]);
  const acts = { 'oug-54-2026': { cite: 'OUG nr. 54/2026', date: '2026-12-19', items: [{ k: 'u', id: 'preambul', u: { kind: 'preambul', blocks: p('Articolul I', 'Unu.') } }] } };
  const ordinances = () => [{ slug: 'oug-54-2026', kind: 'oug', cite: 'OUG nr. 54/2026', date: '2026-12-19', text }];
  const res = await sources(t, { acts, ordinances }).get({ tipAct: 'ORDONANȚĂ DE URGENȚĂ', numar: '54', an: '2026' }, ['2']);
  assert.deepEqual([res.source, res.form, res.article('2').content, res.trouble('2')], ['monitor', { kind: 'published', date: '2026-12-19' }, 'Trei.', null]);
});

test('un act din afara bibliotecii vine de la Consiliu; fără niciuna, portalul; dacă și el refuză, spunem că reluăm', async (t) => {
  assert.equal((await sources(t, { acts: {}, data: [councilRow('L10/2010', xmlArt(1, 'Text.'))] }).get(LEGE_10, ['1'])).source, 'consiliu');
  const portal = async () => ({ found: true, url: 'https://legislatie.just.ro/x', title: 'Legea', articles: [{ num: '1', label: 'Articolul 1', content: 'Text.', notes: [] }] });
  assert.equal((await sources(t, { acts: {}, portal }).get(LEGE_10, ['1'])).source, 'portal');
  let asked = 0;
  const closed = async () => {
    asked++;
    throw new PortalError('HTTP 403');
  };
  const src = sources(t, { acts: {}, data: 'nu', status: 500, portal: closed });
  assert.deepEqual([(await src.get(LEGE_10, ['1'])).retry, (await src.get({ ...LEGE_10, numar: '11' }, ['1'])).found, asked], [true, false, 1]);
  await assert.rejects(sources(t, { acts: null, data: 'nu', status: 500, portal: closed }).get(LEGE_10, ['1']), PortalError);
});

test('„articolul 3” nu e „Articolul III”: în copia unei legi poate fi articolul alteia (OUG nr. 95/2021)', async (t) => {
  const items = ['I', 'II', 'III'].map((n) => unit(`Articolul ${n}`, p(`Textul ${n}.`)));
  const res = await sources(t, { acts: { 'lege-10-2010': { cite: 'Legea nr. 10/2010', date: '2010-01-10', items } } }).get(LEGE_10, ['3', 'iii']);
  assert.deepEqual([res.trouble('3'), res.trouble('iii')], ['articolul nu apare în forma actului', null]);
});

const BILL = 'Art. I. - Legea nr. 10/2010 privind ceva se modifică după cum urmează:\n1. Articolul 1 se modifică și va avea următorul cuprins:\n2. Articolul 2 se modifică și va avea următorul cuprins:\n3. Articolul 9 se modifică și va avea următorul cuprins:';
const changedLaw = (form) => ({
  'lege-10-2010': { cite: 'Legea nr. 10/2010', date: '2010-01-10', form, items: ['1', '2', '3', '4'].map((n) => unit(`Articolul ${n}`, p(`Textul ${n}.`))), incoming: [{ from: 'lege-1-2026', date: '2026-02-01', units: ['art-2'] }] },
  'lege-1-2026': { cite: 'Legea nr. 1/2026', date: '2026-02-01' },
});
const base = async (t, form, before) => {
  const store = await actStore({ sources: sources(t, { acts: changedLaw(form) }) });
  return { store, acts: await baselineForText(BILL, store, { before }) };
};
const prompt = (acts, before) => baselinePrompt({ method: 'baseline-v2', textHash: 'x', acts, ...(before && { before }) }, 'data/baseline/x.json').text;

test('promptul spune ce formă e, de unde vine și ce s-a schimbat după ea', async (t) => {
  const text = prompt((await base(t, '2025-01-01')).acts);
  assert.match(text, /=== Legea nr\. 10\/2010 .*, forma consolidată la 01\.01\.2025, din biblioteca destraja\.ro\/acte: https/);
  assert.match(text, /--- Schimbări publicate după forma aceasta, care NU sunt în ea: Legea nr\. 1\/2026 \(01\.02\.2026; art\. 2\)\./);
  assert.match(text, /--- Articolul 1, în vigoare:\nTextul 1\./);
  assert.match(text, /--- Articolul 2, forma de dinainte de Legea nr\. 1\/2026 \(01\.02\.2026\), care l-a schimbat; textul nou nu e aici:\nTextul 2\./);
  assert.match(text, /--- Art\. 9: nu apare în forma citită\./);
  assert.doesNotMatch(text, /indice poate fi scris/);
});

test('un text doar publicat și schimbat apoi lipsește din prompt, cu motivul', async (t) => {
  const { acts } = await base(t, undefined);
  assert.deepEqual(acts[0].articles.map((a) => a.status), ['found', 'not-found', 'not-found']);
  const text = prompt(acts);
  assert.match(text, /textul publicat pe 10\.01\.2010, din biblioteca/);
  assert.match(text, /--- Art\. 2: textul lui nu e aici \(avem doar textul publicat pe 10\.01\.2010, iar articolul a fost schimbat apoi de Legea nr\. 1\/2026 \(01\.02\.2026\)\)\./);
  assert.doesNotMatch(text, /Textul 2\./);
});

test('la o ordonanță, o schimbare de după ea nu contează', async (t) => {
  const { acts } = await base(t, '2025-01-01', '2026-01-15');
  assert.deepEqual([acts[0].later, acts[0].articles[1].changedBy, acts[0].articles[1].text], [undefined, undefined, 'Textul 2.']);
});

test('baza citită de pe portal rămâne cât timp legea nu s-a schimbat; o schimbare nouă o reface', async (t) => {
  const { store, acts } = await base(t, '2026-03-01');
  const read = (fetchedAt) => {
    const [act] = amendedArticles(BILL);
    const notes = ['(la 01-01-2020, Articolul 1 a fost modificat de LEGEA nr. 7 din 3 ianuarie 2019)'];
    return { ...act, status: 'found', url: 'https://legislatie.just.ro/x', title: 'Legea', fetchedAt, articles: act.articles.map((a) => (a.num === '9' ? { ...a, status: 'not-found' } : { ...a, status: 'found', label: `Articolul ${a.num}`, text: `Articolul ${a.num}\nTextul  ${a.num}.`, notes })) };
  };
  const kept = read('2026-12-01T10:00:00Z');
  assert.deepEqual(outdatedBy(kept, store), []);
  assert.equal(keepKnown([kept], acts, store)[0].url, 'https://legislatie.just.ro/x');
  assert.equal(lawKey({ acts: keepKnown([kept], acts, store) }), lawKey({ acts: [kept] }));
  const old = read('2026-01-10T10:00:00Z');
  assert.deepEqual(outdatedBy(old, store).map((c) => c.cite), ['Legea nr. 1/2026']);
  assert.equal(keepKnown([old], acts, store)[0].source, 'arhiva');
  // Schimbat, dar fără textul nou: cheia legii rămâne, ca analiza să nu se refacă degeaba.
  const { store: behind, acts: before } = await base(t, '2025-01-01');
  const waiting = keepKnown([{ ...old, articles: old.articles.map((a) => ({ ...a, text: a.text && `${a.text} Rest.` })) }], before, behind);
  assert.deepEqual([waiting[0].articles[1].changedBy.cite, waiting[0].articles[1].text], ['Legea nr. 1/2026', 'Articolul 2\nTextul  2. Rest.']);
});

test('un act abrogat între timp e spus ca atare; o relație contrazisă de o formă mai nouă nu se crede', async (t) => {
  const items = [unit('Articolul 1', p('Textul 1.'))];
  const repealed = (form, date) => sources(t, { acts: { 'lege-10-2010': { cite: 'Legea nr. 10/2010', date: '2010-01-10', form, items, incoming: [{ from: 'lege-1-2026', date, effect: 'abroga', scope: 'total' }] }, 'lege-1-2026': { cite: 'Legea nr. 1/2026', date } } });
  const bill = BILL.split('\n').slice(0, 2).join('\n');
  const read = async (src) => prompt(await baselineForText(bill, await actStore({ sources: src })));
  // Abrogarea se aplică la câteva luni după publicare, iar actul mai are o formă între timp.
  const text = await read(repealed('2026-06-01', '2026-02-01'));
  assert.match(text, /--- ATENȚIE: actul se abrogă în întregime prin Legea nr\. 1\/2026, publicată pe 01\.02\.2026/);
  assert.match(text, /--- Articolul 1, ultima formă, înainte de abrogarea actului:/);
  assert.doesNotMatch(await read(repealed('2026-06-01', '2016-02-01')), /se abrogă în întregime prin/);
  // Lista de abrogări a unui cod nou, câte un act pe rând.
  const list = changedArticles('La data intrării în vigoare a prezentului cod se abrogă:\na) Legea nr. 350/2001 privind urbanismul;\nb) art. 3 și 5 din Legea nr. 10/1995 privind calitatea.\n(2) Alt text despre Legea nr. 7/1996.');
  assert.deepEqual(list.map((a) => [a.numar, a.repealed ?? false, a.articles.map((x) => x.num)]), [['350', true, []], ['10', false, ['3', '5']]]);
  // „Articolul VIII” rupt de „din Legea… se abrogă” nu abrogă toată legea.
  const g = archive({ 'lege-10-2010': { cite: 'Legea nr. 10/2010', date: '2010-01-10' }, 'lege-2-2026': { cite: 'Legea nr. 2/2026', date: '2026-02-01', items: [unit('Articolul IV', p('Articolul VIII', 'din Legea nr. 10/2010 privind ceva se abrogă.'))] } });
  assert.deepEqual(recentChanges(g, changedArticles, { today: TODAY }).get(1).map((c) => [c.nums, c.repeals ?? false]), [[['8'], false]]);
});

test('schimbările din legile publicate: „vor avea” și termenele mutate', () => {
  const nums = (text) => changedArticles(text).map((a) => [a.numar, a.articles.map((x) => x.num)]);
  assert.deepEqual(nums('Legea nr. 10/2010 privind ceva se modifică după cum urmează:\n1. Articolul 7 vor avea următorul cuprins:'), [['10', ['7']]]);
  assert.deepEqual(nums('Termenul de 31 decembrie 2026 prevăzut la art. 12 din Ordonanța de urgență a Guvernului nr. 36/2023 privind ceva se prelungește până la 31 decembrie 2027.').at(-1), ['36', ['12']]);
});

test('abrogarea întregului act se vede oricând a apărut și la un proiect care doar adaugă articole; una căzută, nu', (t) => {
  const total = (from, date) => ({ from, date, effect: 'abroga', scope: 'total' });
  const acts = {
    // Abrogată din 2024 de o lege din 2016, cu forme până în 2023: starea o confirmă.
    'lege-277-2010': { cite: 'Legea nr. 277/2010', date: '2010-12-30', form: '2023-05-01', status: 'abrogat', incoming: [total('lege-196-2016', '2016-11-03')] },
    // Aceeași relație, dar actul a mers mai departe și biblioteca nu-l dă abrogat.
    'lege-94-1992': { cite: 'Legea nr. 94/1992', date: '1992-09-09', form: '2023-05-01', status: 'in_vigoare', incoming: [total('lege-196-2016', '2016-11-03')] },
    'lege-196-2016': { cite: 'Legea nr. 196/2016', date: '2016-11-03' },
    // OUG nr. 91/2019 e neconstituțională în ansamblul ei (Decizia CCR nr. 198/2021).
    'lege-556-2004': { cite: 'Legea nr. 556/2004', date: '2004-12-14', form: '2019-05-27', status: 'abrogat', incoming: [total('oug-91-2019', '2019-12-31')] },
    'oug-91-2019': { cite: 'OUG nr. 91/2019', date: '2019-12-31' },
  };
  const s = sources(t, { acts });
  const act = (numar, an, date, extra) => ({ tipAct: 'LEGE', numar, an, status: 'found', form: { kind: 'consolidated', date }, articles: [{ num: '3^1', status: 'new' }], ...extra });
  const late = (a) => outdatedBy(a, s).map((c) => [c.cite, c.effect]);
  assert.deepEqual(late(act('277', '2010', '2023-05-01')), [['Legea nr. 196/2016', 'abroga_total']]);
  assert.deepEqual(late(act('277', '2010', '2023-05-01', { articles: [{ num: '3', status: 'found', text: 'x' }] })), [['Legea nr. 196/2016', 'abroga_total']]);
  // Spusă deja în bază: nu se reface în fiecare zi.
  assert.deepEqual(late(act('277', '2010', '2023-05-01', { later: [{ slug: 'lege-196-2016', repeals: true }] })), []);
  assert.deepEqual(late(act('94', '1992', '2023-05-01')), []);
  assert.deepEqual(late(act('556', '2004', '2019-05-27')), []);
  assert.deepEqual(late(act('277', '2010', null, { status: 'not-found', form: undefined })), []);
  // În datele vechi starea greșea uneori (Legea nr. 2/1968): acolo contează doar formele.
  const old = sources(t, { archive: archive(acts, null) });
  assert.deepEqual(outdatedBy(act('277', '2010', '2023-05-01'), old), []);
});

test('notele din datele noi: tabelul unei note nu e al articolului, iar un paragraf lipit de o notă nu se dă', () => {
  const table = articleOf({ label: 'Articolul 3', blocks: [...p('(1) Primul.'), note('Notă: Sumele actualizate sunt în tabel.'), { t: 'table', note: true, rows: [['Venit', '100']] }, ...p('(2) Al doilea.')] });
  assert.deepEqual([table.content, table.unsure], ['(1) Primul.\n(2) Al doilea.', undefined]);
  assert.match(articleOf({ label: 'Articolul 3', blocks: [...p('(1) Primul.'), { t: 'p', glued: true, text: 'Notă ... Potrivit art. II (2) Al doilea.' }] }).unsure, /notă a portalului/);
});
