// Legăturile din textul actelor (lib/legaturi.mjs), citite de pe pagini: intervalele, codul numit doar cu numele, „prezenta
// lege” dintr-o notă, articolele romane, „același regulament”. Cazurile sunt din acte reale, scurtate.
//   node --test acte-server/test/legaturi.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { buildFixture } from '../tools/build-fixture.mjs';
import { Generation } from '../lib/data.mjs';
import * as R from '../lib/render.mjs';
import { editionNamed, linker } from '../lib/legaturi.mjs';
import { synthAct } from './new-statuses.mjs';

const TODAY = '2026-12-23';
const p = (...texts) => texts.map((t) => (typeof t === 'string' ? { t: 'p', text: t } : t));
const roman = (n, label, ...texts) => ({ k: 'u', u: { id: `art-${n}`, kind: 'articol', label, blocks: p(...texts) } });
const art = (n, ...texts) => roman(n, `Articolul ${n}`, ...texts);
const unit = (id, label, ...texts) => ({ k: 'u', u: { id, kind: id, label, blocks: p(...texts) } });

const ID = { note: 9920045, codul: 9920046, veche: 9920047, trimiteri: 9920049, codulVechi: 9920050, aplicare: 9920051, romane: 9920052, reguli: 9920055, inainte: 9920056, odata: 9920071, aplicat: 9920072, anexat: 9920073 };
const DOCS = {
  [ID.note]: [
    art(1, 'Primul articol.', { t: 'note', text: 'Notă: Conform art. 14 din LEGEA nr. 95 din 14 aprilie 2006, publicată în MONITORUL OFICIAL nr. 372 din 28 aprilie 2006, cererile prevăzute la art. 3 din prezenta lege se depun în 30 de zile.' }),
    art(2, 'Al doilea articol.', { t: 'note', text: 'Notă: LEGEA nr. 95 din 14 aprilie 2006, publicată în MONITORUL OFICIAL nr. 372 din 28 aprilie 2006, a adus modificări art. 1 din prezenta lege.' }),
    art(3, 'Al treilea articol.', { t: 'note', text: 'Notă: Potrivit art. 5 din LEGEA nr. 95 din 14 aprilie 2006, publicată în MONITORUL OFICIAL nr. 372 din 28 aprilie 2006, prevederile art. 1 din prezentul act normativ se aplică din 2007.' }),
    art(4, 'Al patrulea articol.', { t: 'note', text: 'Notă: Articolul 2 din prezenta ordonanță de urgență se aplică din 2026.' }),
    // Legea nr. 70/2015, art. 11: nota vorbește de articolul la care stă. Legea nr. 69/2010, art. 18: „această lege” e cea numită ultima.
    art(5, 'Al cincilea articol.', { t: 'note', text: 'Notă: Conform art. II din LEGEA nr. 95 din 14 aprilie 2006, publicată în MONITORUL OFICIAL nr. 372 din 28 aprilie 2006, art. 5 din prezenta lege intră în vigoare în 2007.' }),
    art(6, 'Al șaselea articol.', { t: 'note', text: 'Notă: Potrivit art. 5 din ORDONANȚA DE URGENȚĂ nr. 31 din 28 martie 2024, prin derogare de la Legea nr. 1029/2005, în forma dată de Ordonanța Guvernului nr. 42/2004, se aplică art. 4 din această lege, iar potrivit Legii nr. 95/2006, art. 1 din această lege.' }),
  ],
  [ID.codul]: [art(73, 'Dreptul la viață privată.'), art(998, 'Alt text decât cel din 1864.'), art('1049', 'Încă un articol.'), art('2380', 'Un articol pe care codul vechi nu-l are.')],
  [ID.codulVechi]: [art(73, 'Domiciliul.'), art(998, 'Răspunderea pentru faptă.'), art('1049', 'Creditorii solidari.'), art('1500', 'Mandatul.')],
  [ID.romane]: [roman(1, 'Articolul I', 'Se aplică condițiile de la art. 3 din prezenta lege și cele de la art. III din prezenta lege.'), roman(3, 'Articolul III', 'Condiții.')],
  [ID.aplicare]: [art(1, 'Dispozițiile art. 998 din Codul civil se aplică și faptelor de dinainte.')],
  // Ordinul nr. 6.312/2006, apărut cu două zile înaintea Codului vamal, se aplică odată cu el; HG nr. 707/2006 îl pune în aplicare.
  [ID.odata]: [art(1, 'Se aplică art. 998 din Codul civil.')],
  [ID.aplicat]: [art(1, 'Se aplică art. 998 din Codul civil.')],
  // OUG nr. 10/2004, art. 25: „art. 998 din Codul civil” e al Codului din 1864.
  [ID.veche]: [
    art(25, '(1) Personalul răspunde potrivit art. 998 din Codul civil.', '(2) Se aplică art. 73 din Codul civil și dispozițiile Codului civil.', { t: 'note', amend: true, text: '(la 01-10-2012, Alineatul (2) , Articolul 25 a fost modificat de LEGEA nr. 95 din 14 aprilie 2012)' }),
    art(26, 'Se aplică art. 998 din Codul civil.'),
    art(28, 'Se aplică art. 1.049 din Codul civil, art. 1049 din Codul civil și art. 2380 din Codul civil.'),
    art(29, 'Se judecă după cum urmează.', 'Decizie de admitere: RIL nr. 5/2020, publicată în Monitorul Oficial nr. 90 din 3 martie 2020:', 'În interpretarea și aplicarea dispozițiilor art. 73 din Codul civil, termenul e de o zi.', 'În acest caz se aplică art. 998 din Codul civil.', '(2) Se aplică art. 998 din Codul civil.'),
    // Regulamentul DIICOT din 2009, art. 49, rescris printr-un ordin din 2016. Codul civil din 2009, art. 643: nota e a unei hotărâri.
    art('28^1', 'Se aplică art. 998 din Codul civil.', 'Art. 28^1 a fost modificat de pct. 23 al art. I din ORDINUL nr. 3.441/C din 13 septembrie 2016, publicat în MONITORUL OFICIAL nr. 738 din 22 septembrie 2016.'),
    art('28^2', 'Se aplică art. 998 din Codul civil.', 'Art. 28^2 a fost modificat de ORDINUL nr. 12 din 3 martie 2009, publicat în MONITORUL OFICIAL nr. 140 din 5 martie 2009.'),
    art('28^3', 'Se aplică art. 998 din Codul civil.', { t: 'note', text: 'Notă: Decizie de admitere: HP nr. 18/2020, publicată în Monitorul Oficial nr. 191 din 10 martie 2020:' }, 'În cazul acțiunii, art. 998 din Codul civil instituie o excepție.'),
    art(27, 'Se aplică art. 73 și art. 1500 din Codul civil.', { t: 'note', amend: true, text: '(la 01-10-2012, Articolul 27 a fost modificat de LEGEA nr. 95 din 14 aprilie 2012)' }),
    // Legea nr. 535/2004, art. 38^4: articolul adăugat are nota capitolului după el, iar cel de sub un titlu nou, nota titlului.
    art('27^1', 'Se aplică art. 998 din Codul civil.'), { k: 'h', level: 2, label: 'Capitolul II', title: 'a fost completat de Punctul 46, Articolul I din LEGEA nr. 95 din 14 aprilie 2012, publicată în MONITORUL OFICIAL nr. 3' },
    art('27^2', 'Se aplică art. 998 din Codul civil.'),
    { k: 'h', level: 1, label: 'Capitolul III', title: 'Altele' }, { k: 'h', level: 1, label: 'Capitolul III', title: 'a fost introdus de LEGEA nr. 95 din 14 aprilie 2012, publicată în MONITORUL OFICIAL nr. 3' }, art(30, 'Se aplică art. 998 din Codul civil.'),
    { k: 'h', level: 1, label: 'Capitolul IV', title: 'Ultimul' }, art(31, 'Se aplică art. 998 din Codul civil.'),
  ],
  [ID.trimiteri]: [
    art(1, '(1) Se aplică art. 2-4 de mai jos. Se aplică art. 1-3 din Legea nr. 95/2006. Nu se aplică art. 2^1a. Au fost abrogate fostele art. 2 și 3.', '(2) Nu se aplică art. 2 din același regulament.', '(3) Se aplică art. 1 alin. (1)-(3), respectiv art. 1 alin. 1-3.'),
    art(5, 'Anexele nr. 1-3 fac parte din lege, cu anexa nr. 1A și anexa nr. 2B. Bunurile din anexa nr. 2a a aceleiași hotărâri rămân. Potrivit Legii nr. 1032/2020, raportat la art. 2 din același act normativ, termenul e de o zi.'),
    unit('anexa-1', 'Anexa nr. 1', 'Una.'), unit('anexa-2', 'Anexa nr. 2', 'Două.'), unit('anexa-2b', 'Anexa nr. 2B', 'Două B.'), unit('anexa-3', 'Anexa nr. 3', 'Trei.'),
    art(2, 'Al doilea.'), art('2^1', 'Doi indice unu.'), art(3, 'Al treilea.'), art(4, 'Al patrulea.'),
  ],
  // Codul de procedură penală din 1968, art. 27: „infracțiunile prevăzute de Codul penal în art. 174-177, art. 179”; „noul
  // Codul penal”, în OUG nr. 116/2013.
  [ID.inainte]: [art(1, 'Faptele prevăzute de Codul civil în art. 2, art. 3 se judecă de urgență.'), art(2, 'Se aplică art. 1.'), art(3, 'Se aplică art. 73 din noul Codul civil, până la data intrării în vigoare a Codului civil.')],
  [ID.reguli]: [
    art(1, 'Firma are codul fiscal 12345678. Se aplică Codul fiscal și art. 1.113 din prezenta lege.', 'Se aplică Codul civil, republicat în Monitorul Oficial nr. 45 din 24 februarie 1948.'),
    art(2, 'Se aplică art. 295^28a, art. 295^28 și art. 295^28b din prezenta lege.'),
    art('295^28', 'Fără literă.'), art('295^28a', 'Cu literă.'),
  ],
};
// Un ordin cu un regulament anexat și un titlu care își numerotează articolele din nou (Titlul VI din Legea nr. 99/1999).
DOCS[ID.anexat] = [
  art(1, 'Se aprobă regulamentul.'), art(2, 'Se aplică art. 1.'), art(7, 'Prezentul ordin se publică.'),
  { k: 'u', u: { id: 'partea-6', kind: 'partea', label: 'Titlul VI', blocks: [...p('Articolul 1', '1. La articolul 7 alineatul (2), se abrogă litera d).', 'Se aplică art. 2, art. 9 și art. 7 din prezenta lege, dar și art. 2 din prezenta lege.', 'Articolul 2', 'Al doilea.'), { t: 'note', text: '(la 01-05-2003, Alin. (1) al art. 8 [de la art. 2 din prezentul act normativ] a fost modificat.)' }] } },
  unit('anexa-1', 'Anexa nr. 1', 'Regulament', 'Articolul 1', '(1) Se aplică art. 2 și art. 7.', '(2) Potrivit art. 2 din prezentul regulament, art. 7 din prezenta lege și art. 2 în prezenta lege.', 'Articolul 2', 'Al doilea.', 'Organizarea secției\nArt. 3', 'Art.3', 'Art. 3 nu se aplică înainte de art. 2.'),
  unit('anexa-2', 'Anexa nr. 2', 'Lista prevăzută la art. 2.'),
  unit('anexa-4', 'Anexa nr. 4', 'Regulament', 'Articolul 1', 'Se aplică art. 1, art. 2 și art. 9 din prezentul regulament.', 'Se aplică art. 1, art. 2 și art. 7 din prezenta lege.', 'Articolul 2', 'Potrivit art. 1, paragraful 4 din Protocolul de la Kyoto, și art. 1 alin. (2) din Decizia 2000/597/CE, se aplică art. 1.'),
  unit('anexa-3', 'Anexa nr. 3', 'Capitolul I', 'Art. 1. - Prima.', 'Capitolul II', 'Art. 1. - Se aplică art. 1, art. 2 și art. 9 din prezentele norme.'),
];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acte-legaturi-'));

function world(ctx) {
  const base = [...ctx.acts.values()].find((a) => a.slug === 'lege-48-2026');
  let n = 995000;
  const add = (id, number, year, title, mo_date, more = {}) => {
    const buf = Buffer.from(JSON.stringify({ v: 1, items: DOCS[id] }));
    const doc = crypto.createHash('sha256').update(buf).digest('hex');
    ctx.blobs.set(doc, { buf, kind: 'doc' });
    synthAct(ctx, base, { id, number, year, title, mo_date, portal_id: id, has_text: 1, ...more });
    ctx.textRows.push({ ...ctx.textRows[0], id: ++n, act_id: id, portal_id: id, era: 0, origin: 'portal', completeness: null, doc, chars: buf.length });
    return doc;
  };
  add(ID.note, 1029, 2005, 'cu notele portalului (act de test)', '2005-06-15');
  add(ID.codul, 1030, 2009, 'Codul civil (act de test)', '2009-07-24', { slug: 'cod-civil-2009', kind: 'cod', code_name: 'Codul civil (2009)', is_code: 1, in_force_from: '2011-10-01', status: 'in_vigoare' });
  add(ID.codulVechi, 1034, 1864, 'Codul civil din 1864 (act de test)', '1864-12-04', { slug: 'cod-civil-1864', kind: 'cod', code_name: 'Codul civil', is_code: 1, status: 'abrogat' });
  ctx.aliases.push({ alias: 'codul-civil', act_id: ID.codul, why: 'popular' });
  add(ID.romane, 1036, 2010, 'cu articole romane (act de test)', '2010-06-10');
  add(ID.inainte, 1038, 2010, 'dinainte să se aplice Codul civil din 2009 (act de test)', '2010-06-10');
  add(ID.odata, 1071, 2011, 'care se aplică odată cu noul cod (act de test)', '2011-09-28', { in_force_from: '2011-10-01' });
  add(ID.aplicat, 1072, 2011, 'de aplicare a Codului civil al României (act de test)', '2011-09-28', { in_force_from: '2011-09-28' });
  add(ID.reguli, 1037, 2020, 'cu alte reguli (act de test)', '2020-06-10');
  add(ID.anexat, 1073, 2020, 'cu un regulament anexat (act de test)', '2020-06-12');
  add(ID.trimiteri, 1032, 2020, 'cu trimiteri (act de test)', '2020-07-15');
  // Forma de azi a celor două e din 2012, după noul Cod civil.
  for (const [id, ...more] of [[ID.veche, 1031, 2004, 'care numește Codul civil (act de test)', '2004-03-23'], [ID.aplicare, 1035, 2011, 'pentru punerea în aplicare a Legii nr. 287/2009 privind Codul civil (act de test)', '2011-06-10']]) {
    const doc = add(id, ...more);
    ctx.verRows.push({ form_id: ++n, act_id: id, era: 0, valid_from: '2012-10-01', seq: 0, stated_date: '2012-10-01', fetched_at: null, integrated: 'unknown', doc, chars: null, quality: null });
  }
}

const fx = buildFixture({ outDir: path.join(tmp, 'fx'), generation: 49, synthetic: false, mutate: world });
const g = new Generation(fx.genDir, path.join(fx.dataDir, 'blobs')).open();
test.after(() => {
  g.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** Legăturile dintr-o unitate a paginii, pe rânduri: „textul legăturii → adresa”. */
function links(id, unitId) {
  const page = String(R.actPage(R.FALLBACK_TEMPLATE, g, g.byId(id), { today: TODAY }));
  const section = page.split('<section id="').find((s) => s.startsWith(`${unitId}"`)).replace(/<h3.*?<\/h3>/s, '');
  return [...section.matchAll(/<a href="([^"]*)">(.*?)<\/a>/gs)].map((m) => `${m[2].replace(/<sup>/g, '^').replace(/<[^>]+>/g, '')} → ${m[1].replace('/acte/', '')}`);
}

test('„prezenta lege” dintr-o notă care redă alt act nu e legea noastră', () => {
  assert.deepEqual(links(ID.note, 'art-1'), ['art. 14 din LEGEA nr. 95 din 14 aprilie 2006 → lege-95-2006#art-14'], 'art. 3 e al Legii nr. 95/2006');
  assert.deepEqual(links(ID.note, 'art-2').at(-1), 'art. 1 → #art-1');
  assert.deepEqual(links(ID.note, 'art-3').at(-1), 'art. 1 → #art-1');
  assert.deepEqual(links(ID.note, 'art-4'), [], 'o notă a unei legi nu numește „prezenta ordonanță”');
  assert.deepEqual(links(ID.note, 'art-5').at(-1), 'art. 5 → #art-5', 'articolul la care stă nota');
  assert.deepEqual(links(ID.note, 'art-6'), ['art. 4 → #art-4', 'Legii nr. 95/2006 → lege-95-2006'], '„această lege” e cea numită ultima');
});

test('codul numit doar cu numele: cel de azi doar în textul scris sau schimbat de când se aplică', () => {
  assert.deepEqual(links(ID.veche, 'art-25'), ['art. 73 din Codul civil → cod-civil-2009#art-73', 'Codului civil → cod-civil-2009'], 'nota e a alineatului (2)');
  assert.deepEqual(links(ID.veche, 'art-26'), []);
  assert.deepEqual(links(ID.veche, 'art-27'), ['art. 73 → cod-civil-2009#art-73'], 'codul de azi nu are articolul 1500');
  assert.deepEqual(links(ID.veche, 'art-28'), ['art. 1.049 din Codul civil → cod-civil-2009#art-1049', 'art. 2380 din Codul civil → cod-civil-2009#art-2380']);
  assert.deepEqual(links(ID.veche, 'art-29'), ['art. 73 din Codul civil → cod-civil-2009#art-73', 'art. 998 din Codul civil → cod-civil-2009#art-998'], 'hotărârea e din 2020; alineatul (2) e al legii vechi');
  for (const id of [ID.odata, ID.aplicat]) assert.deepEqual(links(id, 'art-1'), ['art. 998 din Codul civil → cod-civil-2009#art-998']);
  assert.deepEqual(links(ID.veche, 'art-28^1'), ['art. 998 din Codul civil → cod-civil-2009#art-998'], 'schimbat printr-un ordin de după noul cod');
  assert.deepEqual(links(ID.veche, 'art-28^2'), [], 'ordinul e dinaintea noului cod');
  assert.deepEqual(links(ID.veche, 'art-28^3'), ['art. 998 din Codul civil → cod-civil-2009#art-998'], 'doar cel din hotărâre');
  assert.deepEqual(links(ID.aplicare, 'art-1'), ['art. 998 din Codul civil → cod-civil-2009#art-998'], 'legea de punere în aplicare');
});

test('articolul adăugat după ce se aplică noul cod: nota care o spune stă în afara lui', () => {
  const now = ['art. 998 din Codul civil → cod-civil-2009#art-998'];
  assert.deepEqual(['art-27^1', 'art-27^2', 'art-30', 'art-31'].map((id) => links(ID.veche, id)), [now, [], now, []]);
});

test('ediția codului, după anul, legea sau Monitorul scris lângă nume', () => {
  const penal = { year: 2009, published: '2009-07-24', from: '2014-02-01' };
  const said = (after) => editionNamed(after, penal);
  for (const after of [
    ' din anul 1969', ' de la 1864, art. 20 din Legea nr. 7/1996', ' român din 1969, republicat în Monitorul Oficial al României, Partea I, nr. 65 din 16 aprilie 1997',
    ', republicat în Monitorul Oficial al României, Partea I, nr. 65 din 16 aprilie 1997, cu modificările ulterioare', ' adoptat prin Legea nr. 15/1968',
    // Legea nr. 278/2006 și Decizia nr. 256/2007 vorbesc de codul de atunci.
    ', precum și pentru modificarea și completarea altor legi, publicată în Monitorul Oficial al României, Partea I, nr. 601 din 12 iulie 2006',
  ]) assert.equal(said(after), 'veche', after);
  for (const after of [', publicat în Monitorul Oficial al României, Partea I, nr. 510 din 24 iulie 2009', ' - Legea nr. 286/2009, publicată în 2009']) assert.equal(said(after), 'de azi', after);
  for (const after of [
    ' și Legea nr. 31/1990, republicată în Monitorul Oficial al României, Partea I, nr. 1.066 din 17 noiembrie 2004', '. Însă, având în vedere cele publicate în Monitorul Oficial nr. 549 din 3 august 2001',
    '.\nCodul civil, republicat în Monitorul Oficial nr. 45 din 24 februarie 1948',
  ]) assert.equal(said(after), null, after);
});

test('codul care nu se aplica încă nu are legătură, dar articolele lui nu trec drept ale actului', () => {
  assert.deepEqual(links(ID.inainte, 'art-1'), []);
  assert.deepEqual(links(ID.inainte, 'art-2'), ['art. 1 → #art-1']);
  assert.deepEqual(links(ID.inainte, 'art-3'), ['Codul civil → cod-civil-2009', 'Codului civil → cod-civil-2009']);
});

test('codul fiscal al unei firme, articolul cu punct și codul republicat în 1948', () => {
  assert.deepEqual(links(ID.reguli, 'art-1'), ['Codul fiscal → cod-fiscal-2015']);
});

test('intervalul întreg e legătura; „același regulament”, numerele vechi și articolele cu literă nu duc în altă parte', () => {
  assert.deepEqual(links(ID.trimiteri, 'art-1'), ['art. 2-4 → #art-2', 'art. 1-3 din Legea nr. 95/2006 → lege-95-2006#art-1', 'art. 1 alin. (1)-(3) → #art-1/alin-1', 'art. 1 alin. 1-3 → #art-1/alin-1']);
  assert.deepEqual(links(ID.trimiteri, 'art-5'), ['Anexele nr. 1-3 → #anexa-1', 'anexa nr. 1 → #anexa-1', 'anexa nr. 2B → #anexa-2b', 'art. 2 → #art-2'], '„același act normativ” e legea numită înainte, chiar aceasta');
  assert.deepEqual(links(ID.reguli, 'art-2'), ['art. 295^28a → #art-295%5E28a', 'art. 295^28 → #art-295%5E28']);
});

test('„art. 3 din prezenta lege”, într-un act cu articole romane, nu e articolul III', () => {
  assert.deepEqual(links(ID.romane, 'art-1'), ['art. III → #art-3']);
});

test('„art. 9” dintr-un titlu care își numerotează articolele din nou rămâne text; „art. 7 din prezenta lege” e al legii', () => {
  // Legea nr. 247/2005, OG nr. 86/2003: al titlului, al legii modificate sau al legii? Cu articolul 2 are și titlul unul.
  assert.deepEqual(links(ID.anexat, 'partea-6'), ['art. 7 → #art-7']);
});

test('„art. 2” dintr-un regulament anexat e articolul lui, nu al ordinului care îl aprobă', () => {
  assert.deepEqual(links(ID.anexat, 'anexa-1'), ['art. 2 → #anexa-1/art-2', 'art. 7 → #art-7', 'art. 2 → #anexa-1/art-2', 'art. 7 → #art-7', 'art. 2 → #art-2', 'Art. 3 → #anexa-1/art-3', 'art. 2 → #anexa-1/art-2'], 'regulamentul nu are articolul 7');
  assert.deepEqual(links(ID.anexat, 'anexa-3'), [], 'două articole 1 în normă; articolele 2 și 9 nu sunt în ea, nici ale ordinului');
  assert.deepEqual(links(ID.anexat, 'anexa-4'), ['art. 1 → #anexa-4/art-1', 'art. 2 → #anexa-4/art-2', 'art. 1 → #art-1', 'art. 2 → #art-2', 'art. 7 → #art-7', 'art. 1 → #anexa-4/art-1'], 'actul numit la sfârșitul listei e al tuturor; articolele Protocolului și ale Deciziei nu sunt ale regulamentului');
  assert.deepEqual(links(ID.anexat, 'anexa-2'), ['art. 2 → #art-2'], 'o anexă fără articolele ei');
  assert.deepEqual(links(ID.anexat, 'art-2'), ['art. 1 → #art-1']);
});

test('un șir lung de cifre sau de goluri nu ține serverul pe loc', () => {
  // Fără (?![\d^]) în FORMER, primul cerea 2–7 secunde, iar al doilea, 3.
  const a = g.byId(ID.trimiteri);
  const link = linker(g, a, { here: (x) => `#${x}`, roman: null, inner: true, date: '2026-01-01', actHref: (b) => b.slug });
  for (const text of [`fostul ${'1'.repeat(26)} x art. 2 din prezenta lege`, `fostele ${'1998 '.repeat(8)}x art. 2 din prezenta lege`, `Potrivit art. 5 ${' '.repeat(20000)} art. 2 din prezenta lege`, `Potrivit art. 5 ${'\n '.repeat(10000)} art. 2 din prezenta lege`]) {
    const start = performance.now();
    const [html] = link([{ t: 'p', text }], 'art-1');
    const ms = performance.now() - start;
    assert.ok(ms < 500, `${Math.round(ms)} ms pentru „${text.slice(0, 20)}…”`);
    assert.match(String(html.join('')), /<a href="#art-2">art\. 2 din prezenta lege<\/a>|<a href="#art-2">art\. 2<\/a>/);
  }
});
