// Textul de pe pagina unui act: care text e „cel de azi”, ce poate lipsi din el, notele și semnele portalului, titlurile,
// articolul cerut, legăturile din text, relațiile strânse pe act și codul cu legea lui. Cazurile sunt din acte reale
// (Legea nr. 31/1990, Codul fiscal, Legea nr. 84/1998, HG nr. 1.275/2000, Constituția), scurtate.
//   node --test acte-server/test/text.test.mjs

import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { Generation } from '../lib/data.mjs';
import * as R from '../lib/render.mjs';
import { actJson, relationsJson, search, textJson } from '../lib/api.mjs';
import { statusProblems } from '../lib/status.mjs';
import { actFacts } from '../lib/og.mjs';
import { askedUnit, courtOutcome, tidyBlocks, withHeadings } from '../lib/textul.mjs';
import { buildFixture } from '../tools/build-fixture.mjs';
import { addRel, synthAct } from './new-statuses.mjs';

register('../../scripts/lib/ts-resolve.mjs', import.meta.url);
const { ACT_HANDLERS } = await import('../../worker/mcp-acts.ts');

const TODAY = '2026-12-22';
const p = (...texts) => texts.map((text) => ({ t: 'p', text }));
const art = (n, ...texts) => ({ k: 'u', u: { id: `art-${n}`, kind: 'articol', label: `Articolul ${n}`, blocks: p(...texts) } });

const ID = { forma: 9910001, republicat: 9910002, doarInceput: 9910003, constitutie: 9910004, ord: 9910005, resp: 9910006, modif: 9910007, derog: 9910008, veche: 9910009, viitor: 9910010, cod: 9910011, lege: 9910012, uriasa: 9910013 };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acte-text-'));

function world(ctx) {
  const base = [...ctx.acts.values()].find((a) => a.slug === 'lege-48-2026');
  const doc = (items) => {
    const buf = Buffer.from(JSON.stringify({ v: 1, items }));
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    ctx.blobs.set(hash, { buf, kind: 'doc' });
    return { doc: hash, chars: buf.length };
  };
  const act = (id, number, year, title, mo_date, more = {}) => synthAct(ctx, base, { id, number, year, title, mo_date, portal_id: id, has_text: 1, ...more });
  let n = 990000;
  const text = (act_id, era, items) => ctx.textRows.push({ ...ctx.textRows[0], id: ++n, act_id, portal_id: era ? act_id + 50_000 + era : act_id, era, origin: 'portal', completeness: null, ...doc(items) });
  const form = (act_id, valid_from, items) => ctx.verRows.push({ form_id: ++n, act_id, era: 0, valid_from, seq: 0, stated_date: valid_from, fetched_at: null, integrated: 'unknown', quality: null, ...doc(items) });
  const pub = (act_id, era, mo_number, mo_date) => ctx.publications.push({ portal_id: act_id + 50_000 + era, act_id, kind: 'republicare', era, mo_part: 'I', mo_number, mo_bis: 0, mo_date, text_id: null });

  act(ID.modif, 921, 2026, 'pentru modificarea unor acte (act de test)', '2026-12-10');
  act(ID.derog, 922, 2026, 'privind o derogare (act de test)', '2026-12-15');

  // Legea nr. 31/1990: textul din 1998, forma din 2025, o modificare confirmată după ea și o derogare.
  act(ID.forma, 911, 1990, 'privind societățile (act de test)', '1998-01-29', { status: 'in_vigoare', status_source: 'amendments', status_by: ID.modif, status_from: '2026-12-10', indexable: 1 });
  text(ID.forma, 0, [...Array.from({ length: 14 }, (_, i) => art(i + 1, 'Text din 1998.')), art(15, 'Aporturile în numerar sunt obligatorii.')]);
  form(ID.forma, '2025-12-18', [
    { k: 'h', level: 1, label: 'Titlul I', title: 'Dispoziții generale' },
    { k: 'h', level: 2, label: 'Capitolul I', title: 'din Titlul I a fost completat de Punctul 2, Articolul I din LEGEA nr. 5 din 1 iunie 2006' },
    ...Array.from({ length: 14 }, (_, i) => art(i + 1, 'Text de azi.')),
    art(15, 'Contractele cu asociatul unic se încheie în scris, potrivit art. 3 alin. (1).', 'Se aplică și art. 2 din Legea nr. 95/2006.', 'Prevederile art. 4 și ale Legii nr. 95/2006 rămân.'),
  ]);
  for (const units_raw of ['ART. 11', 'ART. 2', 'ART. 153']) addRel(ctx, ID.modif, ID.forma, 'modifica', null, '2026-12-10', { units_raw });
  addRel(ctx, ID.derog, ID.forma, 'deroga', null, '2026-12-15');
  addRel(ctx, ID.derog, ID.forma, 'abroga', 'partial', '2026-12-15', { units_raw: 'ART. 9', confidence: 'single' });

  // Legea nr. 84/1998: republicată după ultima formă consolidată.
  act(ID.republicat, 912, 1998, 'privind mărcile (act de test)', '1998-04-23');
  text(ID.republicat, 0, [art(1, 'Textul din 1998.')]);
  text(ID.republicat, 1, [art(1, 'Textul republicat.')]);
  pub(ID.republicat, 1, 277, '2026-04-07');
  form(ID.republicat, '2024-03-07', [art(1, 'Forma din 2024.')]);

  // HG nr. 1.275/2000: din forma consolidată, copia noastră are doar preambulul.
  act(ID.doarInceput, 913, 2000, 'pentru aprobarea normelor (act de test)', '2000-12-22');
  text(ID.doarInceput, 0, [art(1, 'Se aprobă normele.'), art(2, 'x'.repeat(2000))]);
  form(ID.doarInceput, '2023-11-27', [{ k: 'u', u: { id: 'preambul', kind: 'preambul', label: 'Preambul', blocks: p('În temeiul Constituției') } }]);
  addRel(ctx, ID.modif, ID.doarInceput, 'modifica', null, '2026-12-10');

  // Constituția: fără forme consolidate, cu textul din 1991 și cel republicat în 2003.
  act(ID.constitutie, 914, 1991, 'revizuită și republicată (act de test)', '1991-11-21', { slug: 'constitutia-romaniei', kind: 'constitutie', kind_label: 'Constituția', cite: 'Constituția României', cite_norm: 'constitutia romaniei', number_norm: null, number_raw: null, status: 'in_vigoare', status_source: 'constitution', status_from: '1991-12-08', in_force_from: '1991-12-08', indexable: 1 });
  text(ID.constitutie, 0, [art(1, 'Textul din 1991.')]);
  text(ID.constitutie, 1, [art(1, 'Textul din 2003.')]);
  pub(ID.constitutie, 1, 767, '2003-10-31');
  addRel(ctx, ID.modif, ID.constitutie, 'modifica', null, '2003-10-29');
  ctx.aliases.push({ alias: 'codul-rutier', act_id: ID.forma, why: 'popular' });

  // OUG nr. 13/2017: respinsă de Parlament; portalul trece legea și ca abrogare.
  act(ID.resp, 915, 2017, 'privind respingerea Ordonanței de urgență a Guvernului nr. 916/2017', '2017-02-24');
  act(ID.ord, 916, 2017, 'pentru modificarea Codului penal (act de test)', '2017-02-01', { slug: 'oug-916-2017', kind: 'oug', kind_label: 'Ordonanța de urgență a Guvernului', cite: 'Ordonanța de urgență a Guvernului nr. 916/2017', status: 'respins', status_source: 'law', status_by: ID.resp, status_from: '2017-02-24' });
  addRel(ctx, ID.resp, ID.ord, 'respinge', null, '2017-02-24');
  addRel(ctx, ID.resp, ID.ord, 'abroga', 'total', '2017-02-24');

  // O sursă o trece ca abrogată; alta intră în vigoare abia în 2027.
  act(ID.veche, 917, 1995, 'privind un lucru vechi (act de test)', '1995-05-05');
  addRel(ctx, ID.modif, ID.veche, 'abroga', 'total', '2026-12-10', { confidence: 'single', evidence_sources: '["portal"]', evidence: new Map([['portal', 'x']]) });
  act(ID.viitor, 918, 2026, 'privind ceva din 2027 (act de test)', '2026-06-24', { in_force_from: '2027-06-24' });

  // Legea nr. 227/2015 și Codul fiscal: relațiile sunt împărțite între cele două rânduri.
  act(ID.lege, 919, 2015, 'privind Codul testelor', '2015-09-10');
  act(ID.cod, 920, 2015, 'Legea nr. 919/2015', '2015-09-10', { slug: 'cod-teste-2015', kind: 'cod', kind_label: 'Codul', cite: 'Codul testelor (2015)', code_name: 'Codul testelor', is_code: 1, code_of: ID.lege, number_norm: null, number_raw: null });
  text(ID.cod, 0, Array.from({ length: 8 }, (_, i) => art(i + 1, 'Regula.')));
  addRel(ctx, ID.modif, ID.cod, 'modifica', null, '2026-12-10', { units_raw: 'ART. 3' });
  addRel(ctx, ID.modif, ID.lege, 'completeaza', null, '2026-12-10', { units_raw: 'ART. 4' });
  addRel(ctx, ID.derog, ID.lege, 'modifica', null, '2026-12-15', { units_raw: 'ART. 5' });
  addRel(ctx, ID.lege, ID.cod, 'aproba', null, '2015-09-10');

  // Codul civil: 942.000 de caractere lipite în art. 999.
  act(ID.uriasa, 923, 2009, 'cu articole lipite (act de test)', '2009-07-24');
  text(ID.uriasa, 0, [art(1, 'Primul.'), art(999, 'x'.repeat(70_000))]);
}

const fx = buildFixture({ outDir: path.join(tmp, 'fx'), generation: 48, synthetic: false, mutate: world });
const g = new Generation(fx.genDir, path.join(fx.dataDir, 'blobs')).open();
test.after(() => {
  g.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});
const page = (id) => String(R.actPage(R.FALLBACK_TEMPLATE, g, g.byId(id), { today: TODAY }));
const plain = (h) => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<sup>/g, '^').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
const status = (id) => plain(/<p data-stare [^>]*>(.*?)<\/p>/s.exec(page(id))[1]);

test('pagina arată forma consolidată de azi, cu data ei și cu modificările de după; textul vechi e la /publicat, neindexat', () => {
  const h = page(ID.forma);
  const t = plain(h);
  assert.match(t, /Textul consolidat, din 18 decembrie 2025/);
  assert.match(t, /Formă consolidată informativă a Portalului Legislativ/);
  assert.match(t, /După această dată a mai apărut o modificare confirmată, care poate lipsi din text: Legea nr\. 921\/2026 \(10 decembrie 2026\)/);
  assert.ok(t.includes('Contractele cu asociatul unic') && !t.includes('Aporturile în numerar'));
  assert.ok(h.includes('href="/acte/lege-911-1990/publicat"'));
  assert.ok(h.includes(' data-proiecte'), 'proiectele se pun sub articolele textului de azi');
  assert.ok(!/Textul în vigoare rămâne/.test(h));
  const old = String(R.publishedPage(R.FALLBACK_TEMPLATE, g, g.byId(ID.forma), g.texts(ID.forma)[0], '/publicat'));
  assert.match(plain(old), /Acesta e textul vechi, cum a apărut în Monitorul Oficial nr\. 900 din 29 ianuarie 1998, fără modificările de după/);
  assert.match(old, /<meta name="robots" content="noindex, follow">/);
  assert.ok(!old.includes(' data-proiecte'), 'nu și sub articolele textului vechi, care aveau alte numere');
});

test('textul de azi, același pe pagină și în API: republicarea mai nouă decât forma, forma fără text, era cea mai nouă', () => {
  const kind = (id) => g.currentText(g.byId(id), TODAY).kind;
  assert.deepEqual([kind(ID.forma), kind(ID.republicat), kind(ID.doarInceput), kind(ID.constitutie)], ['consolidated', 'republished', 'published', 'republished']);
  assert.match(plain(page(ID.republicat)), /Textul republicat în 2026 Forma republicată în Monitorul Oficial nr\. 277 din 7 aprilie 2026/);
  assert.ok(plain(page(ID.constitutie)).includes('Textul din 2003.'), 'nu primul text, din 1991');
  assert.ok(!plain(page(ID.constitutie)).includes('Acesta nu e textul de azi'), 'revizuirea din 2003 e în textul republicat');
  const half = plain(page(ID.doarInceput));
  assert.match(half, /Acesta nu e textul de azi: de la publicare l-a schimbat un act: Legea nr\. 921\/2026/);
  assert.match(half, /are o formă consolidată din 27 noiembrie 2023, dar copia noastră nu are textul ei întreg/);
  for (const id of [ID.forma, ID.republicat, ID.doarInceput, ID.constitutie]) assert.equal(textJson(g, g.byId(id), {}, TODAY).form.kind, kind(id));
  // Derogarea nu schimbă cuvintele legii, deci nu e în listă.
  assert.deepEqual(actJson(g, g.byId(ID.forma)).current_text.changes_after.map((c) => c.act.act_id), ['lege-921-2026']);
});

test('fraza de stare: fiecare act are una, iar ce nu știm spunem ca atare', () => {
  assert.equal(status(ID.forma), 'În vigoare, modificată ultima dată prin Legea nr. 922/2026, publicată pe 15 decembrie 2026.');
  assert.equal(status(ID.ord), 'Respinsă prin Legea nr. 915/2017');
  assert.equal(status(ID.resp), 'Respinge Ordonanța de urgență a Guvernului nr. 916/2017.');
  assert.equal(status(ID.veche), 'Portalul Legislativ (Acțiuni induse) o trece ca abrogată prin Legea nr. 921/2026, dar nu am confirmat încă. Verifică pe Portalul Legislativ.');
  assert.equal(status(ID.viitor), 'Încă nu e în vigoare: intră pe 24 iunie 2027.');
  assert.ok(!page(ID.viitor).includes('Intrată în vigoare'));
  assert.equal(status(ID.republicat), 'Nu am găsit o abrogare, dar nici o confirmare că e în vigoare. Verifică pe Portalul Legislativ.');
  assert.ok(!/6201/.test(R.actPage(R.FALLBACK_TEMPLATE, g, { ...g.byId(ID.viitor), in_force_from: '6201-06-01' }, { today: TODAY })), 'o dată imposibilă nu se arată');
});

test('ordonanța respinsă de o lege (contract v1.10) trece verificarea; altă sursă sau alt fel de act, nu', () => {
  assert.equal(actJson(g, g.byId(ID.ord)).act.status.value, 'respins');
  assert.deepEqual(actFacts(g, g.byId(ID.ord)), ['Respinsă de Parlament']);
  assert.match(page(ID.ord), /schema\.org\/NotInForce/);
  const db = (sql) => {
    const file = path.join(fs.mkdtempSync(path.join(tmp, 'meta-')), 'meta.sqlite');
    fs.copyFileSync(path.join(fx.genDir, 'meta.sqlite'), file);
    const d = new DatabaseSync(file);
    if (sql) d.exec(sql);
    return d;
  };
  assert.deepEqual(statusProblems(db()), [], 'abrogarea prin chiar legea de respingere nu e o problemă');
  assert.match(statusProblems(db(`UPDATE acts SET status_source = 'portal' WHERE id = ${ID.ord}`))[0], /respins: status_source = portal, aștept law/);
  assert.match(statusProblems(db(`UPDATE acts SET status_by = 288278 WHERE id = ${ID.ord}`))[0], /respins: status_by trebuie să fie o lege \(am oug\)/);
  // O abrogare confirmată prin alt act: contează doar dacă e dinaintea legii care a respins ordonanța (24 februarie 2017).
  const repealed = (day) => statusProblems(db(`UPDATE relations SET from_id = ${ID.modif}, published_on = '${day}' WHERE to_id = ${ID.ord} AND effect = 'abroga'`));
  assert.deepEqual(repealed('2018-03-01'), [], 'respinsă întâi: abrogarea de mai târziu nu schimbă starea');
  assert.deepEqual(repealed('2017-02-24'), [], 'în aceeași zi');
  assert.match(repealed('2017-02-10')[0], /oug-916-2017\): starea respins, dar actul are o abrogare totală confirmată/);
});

test('codul și legea lui: aceleași modificări, un rând pe act, o singură pagină canonică', () => {
  const [law, code] = [page(ID.lege), page(ID.cod)];
  for (const h of [law, code]) {
    assert.match(plain(h), /Modificări \(2\)/);
    assert.match(plain(h), /Legea nr\. 921\/2026 modifică art\. 3; completează art\. 4/);
    assert.ok(h.includes('<link rel="canonical" href="https://destraja.ro/acte/cod-teste-2015">'));
  }
  assert.deepEqual(g.confirmedStats(ID.lege), g.confirmedStats(ID.cod));
  assert.match(plain(law), /Textul acestei legi este Codul testelor \(2015\)/);
  assert.match(plain(code), /Adoptat prin Legea nr\. 919\/2015/);
  // Legea care aprobă o ordonanță sau acceptă un cod străin are textul ei.
  assert.equal(g.codePair({ ...g.byId(ID.lege), title: 'privind acceptarea Codului internațional pentru nave' }), null);
});

test('relațiile, strânse pe act, cu articolele în ordine; abrogarea parțială cu două surse nu e „o singură sursă”', () => {
  const t = plain(page(ID.forma));
  assert.match(t, /Legea nr\. 921\/2026 modifică art\. 2, 11, 153/);
  assert.match(t, /listează o legătură de tip „abrogare” de la Legea nr\. 922\/2026 art\. 9\. \(abrogare parțială, încă neverificată de noi\)/);
  assert.match(plain(page(ID.modif)), /modifică art\. 2, 11, 153 din Legea nr\. 911\/1990/);
});

test('legăturile din text: în act, spre alt act, spre articolul lui', () => {
  const h = page(ID.forma);
  assert.match(h, /<a href="#art-3">art\. 3 alin\. \(1\)<\/a>/, 'alineatul nu e separat: duce la articol');
  assert.match(h, /<a href="\/acte\/lege-95-2006#art-2">art\. 2 din Legea nr\. 95\/2006<\/a>/);
  assert.match(h, /Prevederile art\. 4 și ale <a href="\/acte\/lege-95-2006">Legii nr\. 95\/2006<\/a>/, 'al cui e art. 4 nu e limpede: nu ghicim');
});

test('titlurile au id-uri după locul lor, iar notele citite ca titluri nu intră în cuprins', () => {
  const items = withHeadings([
    { k: 'h', level: 1, label: 'Titlul IV', title: 'Taxe' }, { k: 'h', level: 2, label: 'Capitolul III', title: '^1 Norme speciale' }, { k: 'h', level: 2, label: 'Capitolul III', title: '^1 Norme speciale' },
    { k: 'h', level: 2, label: 'Capitolul III', title: 'din Titlul I a fost completat de Punctul 2' },
  ]);
  assert.deepEqual(items.map((x) => x.id), ['titlul-4', 'titlul-4/capitolul-3^1', 'titlul-4/capitolul-3^1-3', undefined]);
  assert.deepEqual([items[1].label, items[1].title, items[3].k], ['Capitolul III^1', 'Norme speciale', 'note']);
  assert.match(page(ID.forma), /href="#titlul-1">Titlul I<\/a> · Dispoziții generale <span[^>]*>\(art\. 1–15\)/);
});

test('urmele paginii portalului: „ ...” de la capătul paragrafelor, notele în trei bucăți; locurile de completat rămân', () => {
  // Codul fiscal, art. 291 alin. (2), și nota de sub el.
  assert.deepEqual(tidyBlocks(p('a) livrarea de medicamente de uz uman; ...', 'Nr. ......', 'Nr. ...... din ......', 'prevăzute la lit. f) , semințe', '(la 01-08-2025,', 'Alineatul (2) a fost modificat de Punctul 42', ')', '...', '(3) Cota redusă')), [
    ...p('a) livrarea de medicamente de uz uman;', 'Nr. ......', 'Nr. ...... din ......', 'prevăzute la lit. f), semințe'),
    { t: 'note', amend: true, text: '(la 01-08-2025, Alineatul (2) a fost modificat de Punctul 42)' },
    ...p('(3) Cota redusă'),
  ]);
  assert.deepEqual(tidyBlocks(p('Notă ...', 'Conform articolului XXV din LEGEA nr. 239', '(2) Societatea')), [{ t: 'note', text: 'Notă: Conform articolului XXV din LEGEA nr. 239' }, ...p('(2) Societatea')]);
  const table = [{ t: 'table', rows: [['total ...']] }, ...p('......')];
  assert.deepEqual(tidyBlocks(table), table);
  assert.deepEqual(tidyBlocks(p('Subsemnatul ...', 'str. ...', 'masa maximă de 750 kg; ...'), { annex: true }), p('Subsemnatul ...', 'str. ...', 'masa maximă de 750 kg;'));
});

test('nota portalului se termină unde vorbește iar actul: alineatul lipit de ea rămâne text de lege', () => {
  const after = (before, t) => tidyBlocks(p(...before, 'Notă ...', t)).slice(before.length).map((b) => (b.t === 'note' ? `[${b.text}]` : b.text));
  // Constituția, art. 1 și art. 23.
  const hp = 'Decizie de respingere: HP nr. 115/2024 , publicată în Monitorul Oficial nr. 666 din 16 iulie 2025.';
  const art1 = ['Statul român (1) România este stat național. (4) Statul se organizează potrivit principiului separației puterilor.'];
  assert.deepEqual(after(art1, `${hp} (5) În România, respectarea Constituției este obligatorie.`), [`[Notă: ${hp.replace(' ,', ',')}]`, '(5) În România, respectarea Constituției este obligatorie.']);
  assert.deepEqual(after(art1, hp), [`[Notă: ${hp.replace(' ,', ',')}]`]);
  const law = { k: 'u', u: { id: 'art-1', blocks: p(...art1, 'Notă ...', `${hp} (5) În România, respectarea legilor este obligatorie.`) } };
  assert.equal(R.blockAnchors('art-1', tidyBlocks(law.u.blocks))[2], 'art-1/alin-5', 'alineatul are iar adresa lui');

  // Numerotarea merge mai departe: alineate, litere, puncte; nota despre alin. 4, scos din text, e urmată de (5).
  assert.deepEqual(after(['(1) Structura e în anexa nr. 1*).'], '*) Anexa se comunică unităților interesate. (2) Statul de funcții se aprobă.'), ['[Notă: *) Anexa se comunică unităților interesate.]', '(2) Statul de funcții se aprobă.']);
  assert.deepEqual(after(['c) văduvele de război; ...'], '**) A se vedea Hotărârea Guvernului nr. 594/1996 . d) veteranii de război; ...'), ['[Notă: **) A se vedea Hotărârea Guvernului nr. 594/1996.]', 'd) veteranii de război;']);
  assert.deepEqual(after(['1. Articolul 1 se modifică.'], '*) Legea nr. 84/1995 a fost republicată. 2. Articolul 2 se abrogă.')[1], '2. Articolul 2 se abrogă.');
  assert.deepEqual(after(['(3) Pensia se plătește.'], 'Textul alin. 4 al art. 20 a fost pus de acord cu Legea nr. 27/1966 . (5) Pentru gradele II și III, pensia scade.')[1], '(5) Pentru gradele II și III, pensia scade.');
  assert.equal(after(['Normele vor cuprinde: ______'], '*) Termenul de 3 luni curge de la publicare. a) metodologia de recunoaștere;')[1], 'a) metodologia de recunoaștere;');
  assert.equal(after(['Art. 1'], '*) Anexa se comunică celor interesați. p. PRIM-MINISTRU ANTON VĂTĂȘESCU')[1], 'p. PRIM-MINISTRU ANTON VĂTĂȘESCU');
  assert.match(after([], '*) Definitivă prin nerecurare. Ion Filipescu - președinte Antonie Iorgovan - judecător Completul de judecată, convocat')[1], /^Ion Filipescu - președinte/);

  // Notele adevărate rămân întregi, și când citează alte texte cu numere.
  for (const note of [
    'Reproducem mai jos prevederile art. II din Legea nr. 239/2025 : (1) Prevederile se aplică de la 1 ianuarie. (2) Contractele se modifică.',
    '*) Textul art. 40 din Legea nr. 27/1966 are următorul cuprins: "Art. 40 - Vechimea se dovedește cu carnetul. (2) Pentru angajații cu mai puțin de o normă, vechimea scade."',
    'Potrivit art. XI alin. (1) lit. b) din Ordonanța de urgență nr. 115/2023 , plafonul e de 100 lei. În cazul art. 144 lit. c) din Constituție, nu.',
    'Se scutesc: a) mărfurile în tranzit; b) bunurile personale.',
    'Conform art. 2, termenul e de 30 de zile. (7) Alt alineat, fără legătură cu numerele de sus.',
  ]) assert.equal(after(['a) prima literă; (1) Primul alineat al legii.'], note).length, 1, note.slice(0, 40));
  // Datele cu note gata făcute (contract v1.14) nu se schimbă, iar „Notă ...” scris de două ori nu lasă nota în text.
  const ready = [...p('(4) Statul e organizat.'), { t: 'note', text: 'Notă: Decizie de respingere: HP nr. 115/2024, din 16 iulie 2025. (5) rămâne' }, ...p('(5) În România')];
  assert.deepEqual(tidyBlocks(ready), ready);
  assert.deepEqual(tidyBlocks(p('Notă ...', 'Notă ...', '*) Anexa a fost comunicată.')), [{ t: 'note', text: 'Notă: *) Anexa a fost comunicată.' }]);
  // „Notă ...” de două ori: ce e lung sub al doilea e textul actului (act-51955, hg-1274-2001), nu notă.
  const annexText = `*) - probe de lucru ale instalațiilor de elaborare ${'4.2. Investiții planificate în contractele de privatizare '.repeat(8)}`.trim();
  assert.deepEqual(tidyBlocks(p('Notă ...', 'Notă ...', annexText)), p(annexText));
  assert.deepEqual(tidyBlocks(p('- lucrări;', 'Notă ...', 'Notă ...', '*) Se stabilesc prin hotărâri ale Guvernului. - destinate procesului de producție;')), [...p('- lucrări;'), { t: 'note', text: 'Notă: *) Se stabilesc prin hotărâri ale Guvernului.' }, ...p('- destinate procesului de producție;')]);
});

test('„Mergi la articolul”: cum scriu oamenii', () => {
  const cases = { 15: 'art-15', 'art. 5^1': 'art-5^1', 'Art. 5¹': 'art-5^1', '5 indice 1': 'art-5^1', 'articolul 12 alin. (2)': 'art-12/alin-2', XXI: 'art-21', '1.357': 'art-1357', 'anexa nr. 2': 'anexa-2', Anexa: 'anexa', 'art-15/alin-2/lit-a': 'art-15/alin-2/lit-a', unic: 'art-unic', 'ce zice legea': null, '': null };
  for (const [q, id] of Object.entries(cases)) assert.equal(askedUnit(q), id, q);
  const find = (id, q) => R.findInCurrent(g, g.byId(id), g.currentText(g.byId(id), TODAY), q);
  assert.equal(find(ID.forma, '15').href, '/acte/lege-911-1990#art-15');
  assert.equal(find(ID.forma, 'art. 3 alin. (9)').href, '/acte/lege-911-1990#art-3', 'alineatul nu e separat: articolul');
  assert.equal(find(ID.forma, '230').href, undefined);
  // Codul civil, art. 1357: lipit în art. 999, deci nu spunem că nu există.
  assert.match(plain(String(R.articleMissing('1357', find(ID.uriasa, '1357').oversized[0], '/acte/x'))), /unele articole sunt lipite unul de altul: caută-l în Articolul 999/);
  const t = textJson(g, g.byId(ID.uriasa), { unitati: 'art-1357' }, TODAY);
  assert.deepEqual([t.missing, t.oversized_units.map((u) => u.id)], [['art-1357'], ['art-999']]);
  assert.equal(textJson(g, g.byId(ID.forma), { unitati: 'art-230' }, TODAY).oversized_units, undefined);
});

test('căutarea: un nume cunoscut („codul rutier”, „constituția româniei”) duce întâi la actul lui; filtrul de tip rămâne filtru', () => {
  assert.equal(search(g, { q: 'codul rutier' }).results[0].act_id, 'lege-911-1990');
  assert.equal(search(g, { q: 'Constituția României' }).results[0].act_id, 'constitutia-romaniei');
  assert.ok(!search(g, { q: 'codul rutier', tip: 'hg' }).results.length);
  const h = String(R.landingPage(R.FALLBACK_TEMPLATE, g));
  assert.match(plain(h), /Constituția și codurile\s*Constituția României în vigoare/);
  assert.match(plain(h), /Codul rutier\s*în vigoare\s*Legea nr\. 911\/1990/);
});

test('ce a hotărât Curtea Constituțională, din dispozitiv', () => {
  const items = (text) => [{ k: 'u', u: { blocks: p('Curtea respinge des excepția de neconstituționalitate.', text) } }];
  assert.equal(courtOutcome(items('DECIDE: 1. Admite excepția de neconstituționalitate ridicată de X. 2. Respinge, ca inadmisibilă, excepţia de neconstituţionalitate a art. 5.')), 'admite excepția de neconstituționalitate; respinge, ca inadmisibilă, excepția de neconstituționalitate');
  // Admiterea în parte nu se sare: altfel pagina spunea „respinge” la decizii care admit (decizie-ccr-255-2001, decizie-ccr-463-2014).
  assert.equal(courtOutcome(items('DECIDE: 1. Admite, în parte, excepția de neconstituționalitate ridicată de X. 2. Respinge, ca neîntemeiată, excepția de neconstituționalitate a art. 5.')), 'admite, în parte, excepția de neconstituționalitate; respinge, ca neîntemeiată, excepția de neconstituționalitate');
  assert.equal(courtOutcome(items('DECIDE: Admite în parte excepţia de neconstituţionalitate a art. 2.')), 'admite în parte excepția de neconstituționalitate');
  assert.equal(courtOutcome(items('DECIDE: 1. Admite , cu majoritate de voturi, obiecția de neconstituționalitate.')), 'admite, cu majoritate de voturi, obiecția de neconstituționalitate');
  assert.equal(courtOutcome(items('DECIDE: Respinge ca vadit nefondată excepția de neconstituționalitate.')), 'respinge ca vadit nefondată excepția de neconstituționalitate');
  assert.equal(courtOutcome(items('DECIDE: Respinge recursul declarat de X împotriva Deciziei nr. 5.')), 'respinge recursul');
  assert.equal(courtOutcome(items('DECIDE: Constată că dispozițiile art. 2 sunt constituționale. Cererea a fost respinsă ca tardivă.')), null);
  assert.equal(courtOutcome(items('DECIDE: Respinge, ca neîntemeiată, sesizarea de neconstituționalitate. OPINIE SEPARATĂ Curtea trebuia să pronunțe: 1. Admite sesizarea.')), 'respinge, ca neîntemeiată, sesizarea de neconstituționalitate');
  assert.equal(courtOutcome(items('Fără dispozitiv.')), null);
});

// Uneltele MCP (worker/mcp-acts.ts), pe aceleași acte, cu API-ul chemat direct.
const ctx = {
  today: TODAY,
  acts: async (p, query = {}) => {
    const q = Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined));
    if (p === '/api/cauta') return JSON.parse(JSON.stringify(search(g, q)));
    const [, slug, what] = /^\/api\/acte\/([^/]+)(?:\/(\w+))?$/.exec(p);
    const a = g.bySlug(slug);
    return JSON.parse(JSON.stringify(what === 'text' ? textJson(g, a, q, TODAY) : what === 'relatii' ? relationsJson(g, a, q) : actJson(g, a, q)));
  },
};
const tool = (name, args) => ACT_HANDLERS.get(name)(ctx, args);

test('MCP get_act_text: un articol lipit nu e „inexistent”, articolele romane se găsesc, starea și modificările de după sunt spuse', async () => {
  const glued = await tool('get_act_text', { id: 'lege-923-2009', unit: 'art. 1357' });
  assert.deepEqual(glued.missing, ['art-1357']);
  assert.match(glued.missing_hint, /nu înseamnă că nu există: în copia noastră unele articole sunt lipite în Articolul 999 \(art-999\)/);
  assert.match((await tool('get_act_text', { id: 'lege-911-1990', unit: 'art. 230' })).missing_hint, /nu există în această formă/);
  for (const unit of ['art-iii', 'art. III', 'Articolul III']) assert.equal((await tool('get_act_text', { id: 'lege-911-1990', unit })).units?.[0]?.id, 'art-3', unit);
  const now = await tool('get_act_text', { id: 'lege-911-1990', unit: 'art. 15' });
  assert.match(JSON.stringify(now.warnings), /pot lipsi din text: Legea nr\. 921\/2026 \(2026-12-10\)/);
  assert.match(JSON.stringify((await tool('get_act_text', { id: 'lege-913-2000' })).warnings), /Nu e textul de azi: după publicare l-au modificat Legea nr\. 921\/2026/);
  assert.match(JSON.stringify((await tool('get_act', { id: 'lege-911-1990' })).text_warning ?? null), /pot lipsi din text/);
  assert.equal((await tool('get_act', { id: 'oug-916-2017' })).act.status.value, 'respins');
});
