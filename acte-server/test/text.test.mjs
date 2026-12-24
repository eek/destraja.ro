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
import { actJson, relationsJson, search, subLabel, textJson } from '../lib/api.mjs';
import { annexNotes, saysOwnAnnex } from '../lib/anexe.mjs';
import { agree } from '../lib/format.mjs';
import { statusProblems } from '../lib/status.mjs';
import { actFacts } from '../lib/og.mjs';
import { askedUnit, courtOutcome, currentId, noteShare, tidyBlocks, withHeadings } from '../lib/textul.mjs';
import { buildFixture } from '../tools/build-fixture.mjs';
import { addRel, synthAct } from './new-statuses.mjs';

register('../../scripts/lib/ts-resolve.mjs', import.meta.url);

const { ACT_HANDLERS, unitId } = await import('../../worker/mcp-acts.ts');

const TODAY = '2026-12-22';
const p = (...texts) => texts.map((text) => ({ t: 'p', text }));
const art = (n, ...texts) => ({ k: 'u', u: { id: `art-${n}`, kind: 'articol', label: `Articolul ${n}`, blocks: p(...texts) } });

const ID = { forma: 9910001, republicat: 9910002, doarInceput: 9910003, constitutie: 9910004, ord: 9910005, resp: 9910006, modif: 9910007, derog: 9910008, veche: 9910009, viitor: 9910010, cod: 9910011, lege: 9910012, uriasa: 9910013, regulament: 9910014, anexaAbrogata: 9910015, golita: 9910016, goala: 9910017, anexe: 9910018, aproba: 9910019, faraZi: 9910020, codVechi: 9910021, legaturi: 9910100, legat: 9910200, titluri: 9910300, pomeneste: 9910400, promite: 9910401, comunica: 9910402, comun: 9910500, comunMare: 9910510, ciuntita: 9910099, aceeasiZi: 9910521, faraAnexa: 9910522, decizie: 9910530, decizieVeche: 9910531, schema: 9910532, douaAnexe: 9910533, incorporata: 9910534, urmeaza: 9910535, renumerotata: 9910536, semnata: 9910537, crescuta: 9910538, normele: 9910539, golitaScurt: 9910540, partialAbrogata: 9910541, faraArticole: 9910542, altaAnexa: 9910543 };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acte-text-'));

function world(ctx) {
  const base = [...ctx.acts.values()].find((a) => a.slug === 'lege-48-2026');
  const doc = (items, completeness) => {
    const buf = Buffer.from(JSON.stringify({ v: 1, ...(completeness ? { completeness } : {}), items }));
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    ctx.blobs.set(hash, { buf, kind: 'doc' });
    return { doc: hash, chars: buf.length };
  };
  const act = (id, number, year, title, mo_date, more = {}) => synthAct(ctx, base, { id, number, year, title, mo_date, portal_id: id, has_text: 1, ...more });
  let n = 990000;
  const text = (act_id, era, items, completeness = null) => ctx.textRows.push({ ...ctx.textRows[0], id: ++n, act_id, portal_id: era ? act_id + 50_000 + era : act_id, era, origin: 'portal', completeness: completeness && JSON.stringify(completeness), ...doc(items, completeness) });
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
    art(16, 'Sunt scutite:', 's) școlile;', 'ș) șantierele;', 'ț) țesătoriile.', 'Nu și cele de la lit. ț) a art. 16.'),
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

  // OG nr. 92/2003: după republicare are o formă întreagă, iar formele de după ea au doar titlul.
  act(ID.ciuntita, 899, 2003, 'privind procedura fiscală (act de test)', '2003-12-29');
  text(ID.ciuntita, 0, [art(1, 'Textul din 2003.'), art(2, 'x'.repeat(2000))]);
  text(ID.ciuntita, 1, [art(1, 'Textul republicat în 2007.'), art(2, 'x'.repeat(2000))]);
  pub(ID.ciuntita, 1, 513, '2007-07-31');
  form(ID.ciuntita, '2006-01-01', [art(1, 'Forma din 2006.'), art(2, 'x'.repeat(2000))]);
  form(ID.ciuntita, '2014-07-28', [art(1, 'Forma din 2014.'), art(2, 'x'.repeat(2000))]);
  form(ID.ciuntita, '2015-12-22', [{ k: 'u', u: { id: 'preambul', kind: 'preambul', label: 'Preambul', blocks: p('COD PR FISCALA 24/12/2003') } }]);

  // OG nr. 7/2005: forma consolidată are articolele ordonanței, dar nu regulamentul pe care îl aprobă. La celălalt act,
  // anexa lipsește din formă fiindcă a fost abrogată.
  for (const [id, number, anexa] of [[ID.regulament, 915, null], [ID.anexaAbrogata, 916, '*) Anexa nr. 1 a fost abrogată.']]) {
    const annex = (...texts) => ({ k: 'u', u: { id: 'anexa-1', kind: 'anexa', label: 'Anexa nr. 1', blocks: p(...texts) } });
    act(id, number, 2005, 'pentru aprobarea regulamentului (act de test)', '2005-01-28');
    text(id, 0, [art(1, 'Se aprobă regulamentul.'), art(2, 'Ordonanța intră în vigoare în 30 de zile.'), annex('Regulamentul. '.repeat(400))]);
    form(id, '2014-09-01', [art(1, 'Se aprobă regulamentul, cu modificări.'), art(2, 'Ordonanța intră în vigoare în 30 de zile.'), ...(anexa ? [annex(anexa)] : [])]);
  }

  // Ordinul Casei de Pensii din 2011 (act-128307): anexa 2 e abrogată, iar din anexa 1 a rămas în formă doar titlul.
  const twoAnnexes = (first, second) => [art(1, 'Se aprobă regulamentele.'), ...[first, second].map((t, i) => ({ k: 'u', u: { id: `anexa-${i + 1}`, kind: 'anexa', label: `Anexa nr. ${i + 1}`, blocks: p(t) } }))];
  act(ID.douaAnexe, 946, 2011, 'pentru aprobarea a două regulamente (act de test)', '2011-05-04');
  text(ID.douaAnexe, 0, twoAnnexes('Primul regulament. '.repeat(100), 'Al doilea regulament. '.repeat(100)));
  form(ID.douaAnexe, '2016-03-17', twoAnnexes('REGULAMENT 04/05/2011', 'Abrogată. Anexa 2 a fost abrogată.'));

  // Legea nr. 213/1998: din toată legea a rămas art. 6. La cealaltă n-a mai rămas nimic.
  for (const [id, number, sixth] of [[ID.golita, 917, 'Fac parte din domeniul public și bunurile dobândite de stat.'], [ID.goala, 918, '(1) Abrogat. ...']]) {
    act(id, number, 1998, 'privind bunurile (act de test)', '1998-11-24');
    text(id, 0, Array.from({ length: 6 }, (_, i) => art(i + 1, 'Text din 1998.')));
    form(id, '2019-07-05', [...['Abrogat.', '(1) Abrogat.', 'Abrogat', '... a) Abrogată. ...', 'Abrogat.\nArt. 5 a fost abrogat de art. 53 din ORDONANȚA DE URGENȚĂ nr. 51 din 21 aprilie 2008, publicată în MONITORUL OFICIAL nr. 327 din 25 aprilie 2008.'].map((l, i) => art(i + 1, l)), art(6, sixth)]);
  }

  // Legea nr. 13/2007: sub „Abrogat.” de la ultimul articol a rămas lipită semnătura, deci art. 6 nu e „rămas”.
  act(ID.semnata, 950, 2007, 'privind energia (act de test)', '2007-01-23');
  text(ID.semnata, 0, Array.from({ length: 6 }, (_, i) => art(i + 1, 'Text din 2007.')));
  form(ID.semnata, '2012-07-19', [...Array.from({ length: 5 }, (_, i) => art(i + 1, 'Abrogat.')), art(6, '**)', 'Abrogat.', 'PREȘEDINTELE CAMEREI DEPUTAȚILOR', 'BOGDAN OLTEANU')]);

  // Legea nr. 296/2004: republicarea a rămas la noi doar cu titlul, deci nu arată că o formă mai veche e ciuntită; textul din 2008, da.
  act(ID.crescuta, 951, 2008, 'Codul consumului (act de test)', '2008-03-27');
  text(ID.crescuta, 0, [art(1, 'Textul din 2008.'), art(2, 'x'.repeat(5000))]);
  text(ID.crescuta, 1, [{ k: 'u', u: { id: 'preambul', kind: 'preambul', label: 'Preambul', blocks: p('Codul consumului') } }]);
  pub(ID.crescuta, 1, 611, '2015-08-12');
  form(ID.crescuta, '2009-05-01', [{ k: 'u', u: { id: 'preambul', kind: 'preambul', label: 'Preambul', blocks: p('Codul consumului') } }]);
  form(ID.crescuta, '2010-05-01', [art(1, 'Forma din 2010.'), art(2, 'x'.repeat(5000))]);

  // Legea nr. 40/1991: forma din 2010 e scurtă fiindcă articolele i-au fost abrogate. HG nr. 162/1993: la art. 1, doar alin. (1).
  const big = (n) => Array.from({ length: n }, (_, i) => art(i + 1, `Textul din 1991. ${'x'.repeat(900)}`));
  const grids = { k: 'u', u: { id: 'anexa', kind: 'anexa', label: 'Anexă', blocks: p('Salarii. '.repeat(3000)) } };
  act(ID.golitaScurt, 953, 1991, 'privind salarizarea (act de test)', '1991-07-20');
  text(ID.golitaScurt, 0, [...big(7), grids]);
  form(ID.golitaScurt, '1999-08-31', [...big(7), grids]);
  form(ID.golitaScurt, '2010-01-01', [art(1, '(1) Abrogat.', '(2) Se înființează societatea.'), ...[2, 3].map((n) => art(n, 'a fost abrogat de pct. 1 al alin. (1) al art. 48 din LEGEA-CADRU nr. 330 din 5 noiembrie 2009.')), art(4, 'Abrogat.', 'Art. 4 a fost abrogat de art. 4 din ORDINUL nr. 1.337 din 25 noiembrie 2013.'), art(5, 'Rămâne.'), art(6, 'Rămâne.'), art(7, 'Rămâne.')]);
  // Trei din șapte nu ajung; nici articolele care abrogă altceva.
  act(ID.partialAbrogata, 954, 1991, 'privind altă salarizare (act de test)', '1991-07-20');
  text(ID.partialAbrogata, 0, [...big(7), grids]);
  form(ID.partialAbrogata, '1999-08-31', [...big(7), grids]);
  form(ID.partialAbrogata, '2010-01-01', [...[1, 2, 3].map((n) => art(n, 'Abrogat.')), art(4, 'Sunt abrogate următoarele acte: x.'), art(5, 'Se consideră abrogat art. 2.'), art(6, 'Rămâne.'), art(7, 'Rămâne.')]);
  // Regulamentul-cadru al asociațiilor de proprietari: din forma din 2008 a rămas doar lista actelor care l-au modificat.
  const block = (words, n) => [{ k: 'u', u: { id: 'preambul', kind: 'preambul', label: 'Preambul', blocks: p(words.repeat(n)) } }];
  act(ID.faraArticole, 955, 1996, 'al asociațiilor de proprietari (act de test)', '1997-12-31');
  text(ID.faraArticole, 0, big(5));
  form(ID.faraArticole, '2006-06-30', big(6));
  form(ID.faraArticole, '2008-12-11', block('Forma actualizată cuprinde modificările aduse de LEGEA nr. 230 din 6 iulie 2007. ', 30));
  // cod-de-bune-2021: forma e Codul, într-un singur bloc; articolele din textul publicat sunt ale altei anexe a ordinului.
  act(ID.altaAnexa, 956, 2021, 'Codul de bune practici (act de test)', '2021-08-03');
  text(ID.altaAnexa, 0, [...block('Textul Codului. ', 900), ...big(5)]);
  form(ID.altaAnexa, '2021-08-12', block('Textul Codului. ', 900));

  act(ID.normele, 952, 2016, 'de aplicare a unei legi (act de test)', '2016-03-01', { slug: 'norme-952-2016', kind: 'norme', kind_label: 'Normele metodologice', cite: 'Normele metodologice nr. 952/2016' });
  text(ID.normele, 0, [art(1, 'Textul normelor.')]);
  addRel(ctx, ID.modif, ID.normele, 'modifica', null, '2026-12-10');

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

  // Două forme din aceeași zi: actul și, peste el, doar numele celui care îl schimbă (OMFP nr. 203/2021). Nu lipsește nimic.
  act(ID.aceeasiZi, 941, 2021, 'pentru aprobarea normelor (act de test)', '2021-02-01');
  text(ID.aceeasiZi, 0, [art(1, 'Textul din 2021.'), art(2, 'x'.repeat(2000))]);
  form(ID.aceeasiZi, '2026-01-23', [art(1, 'Textul din 2026.'), art(2, 'x'.repeat(2000))]);
  form(ID.aceeasiZi, '2026-01-23', [{ k: 'u', u: { id: 'preambul', kind: 'preambul', label: 'Preambul', blocks: p('ORDIN nr. 90 din 23 ianuarie 2026') } }]);
  // Cea mai nouă are articolele, dar nu regulamentul; cea dinaintea ei le are pe toate.
  act(ID.faraAnexa, 942, 2005, 'pentru aprobarea regulamentului vechi (act de test)', '2005-01-28');
  const rules = { k: 'u', u: { id: 'anexa', kind: 'anexa', label: 'Anexa', blocks: p('Regulamentul. '.repeat(400)) } };
  text(ID.faraAnexa, 0, [art(1, 'Se aprobă regulamentul.'), rules]);
  form(ID.faraAnexa, '2010-05-05', [art(1, 'Se aprobă regulamentul din 2010.'), rules]);
  form(ID.faraAnexa, '2014-09-01', [art(1, 'Se aprobă regulamentul din 2014.')]);

  // O decizie împărțită pe părți (motivarea, ce a hotărât Curtea, semnăturile, opiniile) și una dintr-o copie de dinainte.
  const ccr = { kind: 'decizie-ccr', kind_label: 'Decizia', issuer_key: 'ccr', issuers: '["CURTEA CONSTITUŢIONALĂ"]' };
  const part = (id, label, ...texts) => ({ k: 'u', u: { id, kind: id.replace(/-\d+$/, ''), label, blocks: p(...texts) } });
  act(ID.decizie, 943, 2024, 'referitoare la excepția de neconstituționalitate (act de test)', '2024-07-01', { ...ccr, slug: 'decizie-ccr-943-2024' });
  text(ID.decizie, 0, [
    part('preambul', 'Preambul', 'Curtea constată că art. 5 din Legea nr. 1/2000 are următorul cuprins:', '„Art. 5. - Termenul e de 3 zile.”'),
    part('dispozitiv', 'Ce a hotărât Curtea', 'Pentru considerentele arătate,', 'CURTEA CONSTITUȚIONALĂ', 'DECIDE:', 'Admite excepția de neconstituționalitate a art. 5 din Legea nr. 1/2000.'),
    part('formula', 'Formula finală', 'PREȘEDINTELE CURȚII CONSTITUȚIONALE'),
    part('opinie-1', 'Opinie concurentă', 'Soluția trebuia motivată altfel.'), part('opinie-2', 'Opinie separată', 'Excepția trebuia respinsă.'),
  ]);
  act(ID.decizieVeche, 944, 2023, 'referitoare la excepția de neconstituționalitate (act de test)', '2023-07-01', { ...ccr, slug: 'decizie-ccr-944-2023' });
  text(ID.decizieVeche, 0, [part('preambul', 'Preambul', 'Curtea constată următoarele.', 'DECIDE:', 'Respinge excepția de neconstituționalitate a art. 2.')]);

  act(ID.schema, 945, 2020, 'privind organigrama (act de test)', '2020-02-01');
  text(ID.schema, 0, [art(1, 'Se aprobă organigrama.'), { k: 'u', u: { id: 'anexa', kind: 'anexa', label: 'Anexa', blocks: [{ t: 'pre', text: '   ┌──────────┐\n   │ MINISTRU │ ...\n   └────┬─────┘\n  <a) Cabinet>  (la 01-01-2020,' }] } }]);

  // OUG nr. 26/2009 a modificat OUG nr. 105/2001 (aici Legea nr. 911/1990); Legea nr. 245/2009 a aprobat-o.
  act(ID.incorporata, 947, 2009, 'pentru modificarea unei ordonanțe (act de test)', '2009-03-24', { slug: 'oug-947-2009', kind: 'oug', kind_label: 'Ordonanța de urgență a Guvernului', cite: 'Ordonanța de urgență a Guvernului nr. 947/2009', status: 'incorporat', status_source: 'amended_act', status_by: ID.forma, status_from: '2009-03-24' });
  act(ID.urmeaza, 948, 2009, 'privind aprobarea Ordonanței de urgență a Guvernului nr. 947/2009 (act de test)', '2009-06-24', { status: 'urmeaza_ordonanta', status_source: 'ordinance', status_by: ID.incorporata, status_from: '2009-06-24' });

  // Legea nr. 99/1999: art. 1–16, apoi Titlul VI, cu articolele numerotate din nou de la 1, ca o singură unitate (contract v1.14).
  act(ID.renumerotata, 949, 1999, 'privind unele măsuri pentru accelerarea reformei (act de test)', '1999-05-27');
  text(ID.renumerotata, 0, [
    { k: 'h', id: 'titlul-1', level: 1, label: 'Titlul I', title: 'Privatizarea' }, art(1, 'Privatizarea se face astfel.'), art(2, 'Se înființează o agenție.'),
    { k: 'u', u: { id: 'partea-6', kind: 'partea', label: 'Titlul VI Regimul juridic al garanțiilor reale mobiliare', blocks: p('Capitolul I Dispoziții generale', 'Art. 1. - Prezentul titlu reglementează garanțiile.', 'Art. 20. - (1) Garanția se înscrie în arhivă.', '(2) Înscrierea e valabilă cinci ani.', 'Art. 21. - Avizul de garanție.') } },
  ]);

  // Un act cu două anexe numerotate (un regulament, un tabel) care citează și un articol din legea pe care o modifică.
  const annexN = (n, ...texts) => ({ k: 'u', u: { id: `anexa-${n}`, kind: 'anexa', label: `Anexa nr. ${n}`, blocks: p(...texts) } });
  act(ID.anexe, 924, 2010, 'pentru aprobarea unui regulament (act de test)', '2010-03-01');
  text(ID.anexe, 0, [
    art(1, 'Se aprobă regulamentul.'), art(2, 'După articolul 11 se introduce articolul 12, cu următorul cuprins:', '„Articolul 12', '(1) Text nou.”', 'Articolul 13 se abrogă.'),
    annexN(1, 'REGULAMENT', 'Art. 1. - Dispoziții.', 'Art. 7. - (1) Cererea se depune la primărie.', 'Răspunsul vine în 30 de zile.', 'Art. 8. - Alte reguli.'), annexN(2, 'Art. 1. - Tabelul.'),
  ]);

  // Legea nr. 28/1999 aprobă OUG nr. 28/1999: articolele sunt ale ordonanței.
  act(ID.aproba, 925, 2017, 'privind aprobarea Ordonanței de urgență a Guvernului nr. 916/2017', '2017-02-24', { status: 'urmeaza_ordonanta', status_source: 'ordinance', status_by: ID.ord, status_from: '2017-02-24' });
  text(ID.aproba, 0, [{ k: 'u', u: { id: 'art-unic', kind: 'articol', label: 'Articol unic', blocks: p('Se aprobă Ordonanța de urgență.') } }]);
  text(ID.ord, 0, Array.from({ length: 4 }, (_, i) => art(i + 1, 'Regulă din ordonanță.')));

  // Anexe pe care portalul le ține ca documente separate; copia are doar legătura lor („NORMA 10/12/2002”) sau doar titlul.
  const partial = { annexes: 'partial', tables: 'ok', notes: [] };
  const annexDoc = (id, kind, kind_label, date, title) => {
    act(id, id, 2002, title, date, { slug: `act-${id}`, kind, kind_label, cite: `${kind_label} din ${date}`, number_raw: null, number_norm: null });
    text(id, 0, [art(1, 'Textul anexei.')]);
  };
  act(ID.legaturi, 928, 2002, 'pentru aprobarea unor norme (act de test)', '2002-12-10');
  text(ID.legaturi, 0, [art(1, 'Se aprobă normele din anexele nr. 1-4.'), annexN(1, 'NORMA 10/12/2002'), annexN(2, 'REGULAMENT din 10 decembrie 2002'), annexN(3, 'REGULAMENT 10/12/2002'), annexN(4, 'PLAN 10/12/2002')], partial);
  annexDoc(ID.legaturi + 1, 'norme', 'Normele', '2002-12-10', 'de tăiere a păsărilor');
  annexDoc(ID.legaturi + 2, 'regulament', 'Regulamentul', '2002-12-10', 'primului sit');
  annexDoc(ID.legaturi + 3, 'regulament', 'Regulamentul', '2002-12-10', 'celui de-al doilea sit');
  act(ID.legaturi + 4, 929, 2002, 'următorul act de pe portal (act de test)', '2002-12-10');
  annexDoc(ID.legaturi + 5, 'plan', 'Planul', '2002-12-10', 'altui act');
  // Legătura portalului are ținta ei în date (mentions), oriunde ar fi documentul.
  act(ID.legat, 930, 2007, 'pentru ratificarea unui acord (act de test)', '2007-03-22');
  text(ID.legat, 0, [art(1, 'Se ratifică acordul.'), { k: 'u', u: { id: 'formula', kind: 'formula', label: 'Formula finală', blocks: p('Nr. 930.\nACORD 05/07/2006') } }]);
  annexDoc(ID.legat + 80, 'acord', 'Acordul', '2006-07-05', 'privind informațiile clasificate');
  ctx.mentionRows.push({ from_id: ID.legat, to_id: ID.legat + 80, label: 'ACORD 05/07/2006' });
  act(ID.titluri, 931, 2005, 'pentru aprobarea normelor de decontare (act de test)', '2005-07-14');
  text(ID.titluri, 0, [art(1, 'Se aprobă normele.'), annexN(1, 'NORME METODOLOGICE', 'privind modul de decontare a cheltuielilor pentru recolta anului 2005'), annexN(2, 'STEMA', 'comunei Odoreu, județul Satu Mare'), annexN(3, 'TABEL', 'Nr.', '12', 'Valoare;')]);
  annexDoc(ID.titluri + 1, 'norme', 'Normele', '2005-07-14', 'privind modul de decontare a cheltuielilor pentru recolta anului 2005');
  // „partial” din date înseamnă doar că textul are cuvântul „anexă”.
  act(ID.pomeneste, 932, 2006, 'pentru modificarea Legii nr. 215/2001 (act de test)', '2006-07-18');
  text(ID.pomeneste, 0, [art(1, 'Anexa nr. 2 la Legea nr. 95/2006 se modifică.', '„(2) Lista e în anexa care face parte integrantă din prezenta ordonanță.”')], partial);
  act(ID.promite, 933, 1999, 'privind un acord petrolier (act de test)', '1999-04-01');
  text(ID.promite, 0, [art(1, 'Se aprobă acordul prevăzut în anexa care face parte integrantă din prezenta lege.')], partial);
  act(ID.comunica, 934, 2003, 'privind concesiunea Bata (act de test)', '2003-02-01');
  text(ID.comunica, 0, [art(1, 'Se aprobă licența prevăzută în anexa*) care face parte integrantă din prezenta lege.', '*) Anexa se comunică Agenției Naționale pentru Resurse Minerale.')], partial);

  // Ordine comune: un act, câte un număr de la fiecare instituție; numele instituției e cel din anul numărului.
  const joint = (id, number, year, title, others) => {
    act(id, number, year, title, `${year}-12-15`, { slug: `ordin-mcid-${number}-${year}`, kind: 'ordin', kind_label: 'Ordinul', cite: `Ordinul nr. ${number}/${year}`, issuer_key: 'mcid', issuers: '["MINISTERUL CERCETĂRII ȘI DIGITALIZĂRII"]' });
    ctx.numbers.push({ act_id: id, kind: 'ordin', issuer_key: 'mcid', number_norm: String(number), number_raw: String(number), year }, ...others.map(([issuer_key, raw, y = year]) => ({ act_id: id, kind: 'ordin', issuer_key, number_norm: raw.replace(/\W/g, '').toLowerCase(), number_raw: raw, year: y })));
  };
  joint(ID.comun, 21813, 2022, 'privind programatorii (act de test)', [['men', '6.421'], ['mj', '2.868/C', 2023]]);
  joint(ID.comunMare, 77001, 2021, 'privind serviciile (act de test)', ['mc', 'mai', 'mj', 'sri', 'sie', 'sts', 'spp', 'arsps', 'men'].map((k, i) => [k, String(77010 + i)]));
  act(ID.comun + 1, 77100, 2022, 'al ministerului (act de test)', '2022-02-01', { slug: 'ordin-men-77100-2022', kind: 'ordin', issuer_key: 'men', issuers: '["MINISTERUL EDUCAŢIEI"]' });
  ctx.issuerRows.set('men', 'MINISTERUL EDUCAȚIEI NAȚIONALE');
  ctx.issuerRows.set('mj', 'MINISTERUL JUSTIȚIEI');

  // Abrogate de un act fără Monitor: ziua nu se știe (status_from null).
  const undated = { status: 'abrogat', status_source: 'scriptogre', status_by: ID.modif, status_from: null };
  act(ID.faraZi, 926, 1992, 'privind un comitet (act de test)', '1992-05-05', undated);
  act(ID.codVechi, 927, 1973, null, '1973-05-05', { slug: 'cod-vechi-1973', kind: 'cod', kind_label: 'Codul', cite: 'Codul vechi (1973)', code_name: 'Codul vechi', is_code: 1, ...undated });
  for (const id of [ID.faraZi, ID.codVechi]) addRel(ctx, ID.modif, id, 'abroga', 'total', null);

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

test('forma consolidată fără regulament nu ține loc de text pe pagină, dar articolele ei rămân cele de azi', () => {
  const kind = (id, more) => g.currentText(g.byId(id), TODAY, more).kind;
  assert.deepEqual([kind(ID.regulament), kind(ID.regulament, { articles: true })], ['published', 'consolidated']);
  assert.match(plain(page(ID.regulament)), /are o formă consolidată din 1 septembrie 2014, dar copia noastră nu are textul ei întreg/);
  assert.equal(kind(ID.anexaAbrogata), 'consolidated', 'anexa scrisă ca abrogată nu lipsește');
  assert.equal(kind(ID.douaAnexe), 'published', 'anexa 2 abrogată nu scuză anexa 1 din care a rămas titlul');
  assert.equal(kind(ID.doarInceput, { articles: true }), 'published', 'forma cu doar preambulul n-are articole de luat');
});

test('când cea mai nouă formă e doar un titlu, textul e al celei mai noi forme întregi de după republicare, spus ca atare', () => {
  const cur = g.currentText(g.byId(ID.ciuntita), TODAY);
  assert.deepEqual([cur.kind, cur.since, cur.partial?.valid_from], ['consolidated', '2014-07-28', '2015-12-22']);
  const t = plain(page(ID.ciuntita));
  assert.ok(t.includes('Forma din 2014.') && !t.includes('Textul republicat în 2007.'));
  assert.match(t, /Portalul Legislativ are o formă consolidată mai nouă, din 22 decembrie 2015, dar copia noastră nu are textul ei întreg/);
  assert.equal(g.currentText(g.byId(ID.ciuntita), TODAY, { articles: true }).kind, 'republished', 'articolele unei forme mai vechi nu sunt cele de azi');
  assert.equal(g.currentText(g.byId(ID.ciuntita), '2014-08-01').partial, null);
});

test('forma mai nouă, care nu e întreagă: ce spun forma cerută după dată, API-ul și MCP-ul', async () => {
  const shown = (id, opt) => { const c = g.currentText(g.byId(id), TODAY, opt); return [c.kind, c.since, c.partial?.valid_from ?? null]; };
  assert.deepEqual(shown(ID.aceeasiZi), ['consolidated', '2026-01-23', null], 'din aceeași zi: cea cu text, fără avertisment');
  assert.ok(!/copia noastră nu are textul/.test(plain(page(ID.aceeasiZi))));
  assert.ok(g.versionAt(ID.aceeasiZi, '2026-02-01').chars > 1000, '/forma/2026-02-01 are textul, nu numele');
  assert.deepEqual(shown(ID.faraAnexa), ['consolidated', '2010-05-05', '2014-09-01']);
  assert.deepEqual(shown(ID.faraAnexa, { articles: true }), ['consolidated', '2014-09-01', null], 'articolele sunt cele de azi');

  const cut = plain(R.formPage(R.FALLBACK_TEMPLATE, g, g.byId(ID.ciuntita), g.versionAt(ID.ciuntita, '2016-02-01'), { sub: '/forma/2015-12-22', today: TODAY }));
  assert.match(cut, /Copia noastră nu are textul întreg al acestei forme: deschide-o pe Portalul Legislativ\. Pe pagina actului e forma din 28 iulie 2014, ultima întreagă\./);
  assert.ok(!/E o formă mai veche/.test(cut));

  const missed = actJson(g, g.byId(ID.ciuntita), {}, TODAY).current_text.missed_form;
  assert.equal(missed.valid_from, '2015-12-22');
  assert.deepEqual(textJson(g, g.byId(ID.ciuntita), {}, TODAY).missed_form, missed);
  assert.equal(textJson(g, g.byId(ID.aceeasiZi), {}, TODAY).missed_form, null);
  const mcp = await tool('get_act_text', { id: 'lege-899-2003' });
  assert.equal(mcp.version.applies_from, '2014-07-28');
  assert.ok(mcp.warnings.some((w) => /mai nouă, din 2015-12-22, dar copia noastră nu are textul ei întreg/.test(w)));
  const latest = (await tool('get_act', { id: 'lege-899-2003' })).latest_consolidated_version;
  assert.ok(latest === null || latest.text_complete === false);
});

test('decizie a Curții: hotărârea întâi, cu legătura ei, părțile pe nume în cuprins; pe datele de dinainte nimic nu se schimbă', async () => {
  const h = page(ID.decizie);
  assert.match(h, /Ce a hotărât Curtea: admite excepția de neconstituționalitate[^<]*\. <a class="[^"]*" href="\/acte\/decizie-ccr-943-2024#dispozitiv">Citește hotărârea<\/a>\./);
  const toc = /<details class="mt-4 rounded-xl[^]*?<\/details>/.exec(h)[0];
  assert.deepEqual([...toc.matchAll(/href="#([^"]+)">([^<]+)</g)].map((m) => m.slice(1)), [['preambul', 'Motivarea'], ['dispozitiv', 'Ce a hotărât Curtea'], ['formula', 'Semnăturile'], ['opinie-1', 'Opinie concurentă'], ['opinie-2', 'Opinie separată']]);
  assert.match(plain(toc), /^\s*Cuprins\s*Motivarea/);
  assert.match(h, /<section id="preambul"[^>]*>\s*<h3[^>]*><a[^>]*>Motivarea</);

  const old = page(ID.decizieVeche);
  assert.match(plain(old), /Ce a hotărât Curtea: respinge excepția de neconstituționalitate[^.]*\.(?! ?Citește)/);
  assert.ok(!/#dispozitiv/.test(old) && !/<details class="mt-4 rounded-xl/.test(old));

  for (const [q, id] of [['dispozitiv', 'dispozitiv'], ['Dispozitivul', 'dispozitiv'], ['ce a hotărât Curtea', 'dispozitiv'], ['motivarea', 'preambul'], ['opinie-2', 'opinie-2'], ['opinia 2', 'opinie-2'], ['Opinie separată', 'opinie-separata'], ['15', 'art-15']]) assert.equal(askedUnit(q), id, q);
  const cur = g.currentText(g.byId(ID.decizie), TODAY);
  assert.equal(R.findInCurrent(g, g.byId(ID.decizie), cur, 'opinie separată').href, '/acte/decizie-ccr-943-2024#opinie-2');
  assert.ok(!R.findInCurrent(g, g.byId(ID.decizie), cur, 'art-5').href && R.isRuling(g, g.byId(ID.decizie), cur.doc), 'articolul altei legi: serverul duce la decizie');

  const only = textJson(g, g.byId(ID.decizie), { unitati: 'dispozitiv' }, TODAY);
  assert.deepEqual(only.units.map((u) => [u.id, u.label]), [['dispozitiv', 'Ce a hotărât Curtea']]);
  assert.ok(!/Curtea constată/.test(only.units[0].text));
  const mcp = await tool('get_act_text', { id: 'decizie-ccr-943-2024', unit: 'dispozitivul, opinie separată' });
  assert.deepEqual(mcp.units.map((u) => u.id), ['dispozitiv', 'opinie-2']);
  const none = await tool('get_act_text', { id: 'decizie-ccr-944-2023', unit: 'dispozitiv' });
  assert.deepEqual([none.missing, /nu e împărțit pe părți/.test(none.missing_hint)], [['dispozitiv'], true]);
});

test('un articol cu „Abrogat.” și semnătura lipită dedesubt nu e un articol rămas: atunci nu numărăm deloc', () => {
  assert.equal(g.articlesLeft(g.byId(ID.semnata), TODAY), null);
  assert.ok(!/A rămas doar|Au rămas|au fost abrogate/.test(plain(page(ID.semnata))));
});

test('o formă scurtă fiindcă articolele i-au fost abrogate e cea de azi; una din care a rămas doar lista modificărilor, nu', () => {
  const shown = (id) => {
    const c = g.currentText(g.byId(id), TODAY);
    return [c.kind, c.since, c.partial?.valid_from ?? null];
  };
  assert.deepEqual(shown(ID.golitaScurt), ['consolidated', '2010-01-01', null]);
  assert.ok(!/nu are textul ei întreg/.test(plain(page(ID.golitaScurt))));
  assert.match(plain(page(ID.golitaScurt)), /Se înființează societatea/);
  assert.deepEqual(shown(ID.partialAbrogata), ['consolidated', '1999-08-31', '2010-01-01'], 'trei din șapte articole abrogate nu explică lipsa anexei');
  assert.deepEqual(shown(ID.faraArticole), ['consolidated', '2006-06-30', '2008-12-11'], 'o formă doar cu lista modificărilor nu ține loc de text');
  assert.match(page(ID.faraArticole), /id="art-6"/);
  assert.deepEqual(shown(ID.altaAnexa), ['consolidated', '2021-08-12', null], 'o formă lungă fără articole e chiar actul');
});

test('o formă ciuntită nu trece drept întreagă fiindcă republicarea de mai târziu e și ea ciuntită', () => {
  const a = g.byId(ID.crescuta);
  assert.deepEqual(g.versions(a.id).map((v) => [v.valid_from, g.isWholeForm(a, v)]), [['2010-05-01', true], ['2009-05-01', false]]);
});

test('forma mai nouă căreia îi lipsește anexa: pagina, API-ul și MCP-ul spun unde sunt articolele ei; una doar cu titlu, nu', async () => {
  const link = `/acte/${g.byId(ID.regulament).slug}/forma/2014-09-01`;
  assert.ok(page(ID.regulament).includes(`href="${link}">citește articolele ei care sunt la noi</a>`));
  const { current_text } = actJson(g, g.byId(ID.regulament), {}, TODAY).act ? actJson(g, g.byId(ID.regulament), {}, TODAY) : {};
  assert.equal(current_text.missed_form.text_url, `https://destraja.ro${link}`);
  const mcp = await tool('get_act_text', { id: g.byId(ID.regulament).slug });
  assert.match(JSON.stringify(mcp.warnings), new RegExp(`Articolele ei care sunt la noi: version=form-${current_text.missed_form.form_id}\\.`));
  assert.ok(!/citește articolele ei/.test(page(ID.ciuntita)), 'forma din 2015 e doar numele codului');
  assert.ok(!('text_url' in actJson(g, g.byId(ID.ciuntita), {}, TODAY).current_text.missed_form));
});

test('acordul la plural: „Normele … publicate”, „modificate”; singularul rămâne', () => {
  const t = plain(page(ID.normele));
  assert.match(t, /Publicate în Monitorul Oficial/);
  assert.match(t, /Modificate o dată/);
  assert.ok(!/Publicat[ă ]|Modificat[ă ]/.test(t.split('Modificări')[0]));
  const f = (kind_label) => agree({ kind_label }, 'Publicat', 'Publicată');
  assert.deepEqual(['Legea', 'Ordinul', 'Instrucțiunile', 'Criteriile', 'Reguli', 'Regulamentul', 'Hotărârea Guvernului'].map(f), ['Publicată', 'Publicat', 'Publicate', 'Publicate', 'Publicate', 'Publicat', 'Publicată']);
  assert.deepEqual([agree({ kind_label: 'Normele' }, 'îl', 'o'), agree({ kind_label: 'Normele' }, 'lui', 'ei'), agree({ kind_label: 'Normele' }, 'Respins', 'Respinsă'), agree({ kind_label: 'Normele' }, 'În vigoare', 'În vigoare')], ['le', 'lor', 'Respinse', 'În vigoare']);
});

test('antetul: la multe anexe, lista stă sub un rând care se deschide', () => {
  const orig = g.annexesOf;
  const many = [ID.forma, ID.republicat, ID.regulament, ID.normele, ID.golita, ID.goala, ID.semnata, ID.crescuta].map((id) => g.byId(id));
  try {
    const head = (n) => {
      g.annexesOf = (id) => (id === ID.lege ? many.slice(0, n) : orig.call(g, id));
      const h = page(ID.lege);
      return h.slice(h.indexOf('<header'), h.indexOf('</header>'));
    };
    assert.match(plain(head(8)), /Are 8 anexe publicate ca acte separate/);
    assert.equal(head(8).split('<li>').length - 1, 8);
    assert.ok(!head(6).includes('<details') && /Anexele sunt publicate ca acte separate: /.test(plain(head(6))), 'șase încap');
  } finally {
    g.annexesOf = orig;
  }
});

test('ancora unei note nu poate ieși din atribut; ancora #anexa apare o singură dată', () => {
  const h = String(R.renderBlocks([{ t: 'note', text: 'Notă' }], ['art-1"onclick="x']).join(''));
  assert.ok(h.includes('id="art-1&quot;onclick=&quot;x"') && !/ onclick=/.test(h), h);
  for (const { id } of g.db.prepare('SELECT id FROM acts WHERE has_text = 1').all()) {
    const ids = [...page(id).matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids.filter((x, i) => ids.indexOf(x) !== i), [], g.byId(id).slug);
  }
});

test('MCP: „art. 295^28a”, „art. 160^a”; litera nu ia începutul cuvântului de după', () => {
  const ids = { 'art. 295^28a': 'art-295^28a', 'art. 270^2a alin. (1)': 'art-270^2a/alin-1', 'art. 160^a': 'art-160^a', 'articolul 5^1 lit. b)': 'art-5^1/lit-b', 'art. 5^1alin. (2)': 'art-5^1/alin-2', 'art. 12 alin. (2) lit. a)': 'art-12/alin-2/lit-a', 'art-295^28a': 'art-295^28a' };
  for (const [q, id] of Object.entries(ids)) assert.equal(unitId(q), id, q);
  for (const [q, id] of [['art. 160^a', 'art-160^a'], ['295^28a', 'art-295^28a']]) assert.equal(askedUnit(q), id, q);
});

test('„Încă 22 de anexe”: numerele de la 20 în sus au „de”', () => {
  const stubs = (n) => Array.from({ length: n }, (_, i) => ({ id: `anexa-${i + 1}`, name: `Anexa nr. ${i + 1}`, label: `Anexa nr. ${i + 1}`, doc: { cite: `Normele nr. ${i}`, slug: `norme-${i}` } }));
  const last = (n) => annexNotes({ stubs: stubs(n) }).found.at(-1);
  const shown = annexNotes({ stubs: stubs(60) }).found.length - 1;
  assert.match(last(shown + 22), /^Încă 22 de anexe sunt acte separate/);
  assert.match(last(shown + 5), /^Încă 5 anexe sunt acte separate/);
  assert.match(last(shown + 1), /^Încă o anexă e act separat/);
});

test('mii de rânduri goale într-un act nu țin serverul ocupat', () => {
  const t0 = performance.now();
  for (const gap of ['\n'.repeat(60000), `${'\n'.repeat(60000)}x`, `\nANEXA${' '.repeat(60000)}x`])
    assert.equal(saysOwnAnnex({ kind: 'hg', kind_label: 'Hotărârea Guvernului', title: 'privind un lucru' }, [{ blocks: p(`Se aprobă normele prevăzute în anexa care face parte integrantă din prezenta hotărâre.${gap}`) }]), true);
  assert.ok(performance.now() - t0 < 1000);
});

test('un act din care au rămas unul-două articole spune care', () => {
  assert.match(plain(page(ID.golita)), /Din 6 articole, 5 au fost abrogate \(forma din 5 iulie 2019\)\. A rămas doar articolul 6\./);
  assert.match(plain(page(ID.goala)), /Toate cele 6 articole au fost abrogate \(forma din 5 iulie 2019\)\./);
  assert.ok(!plain(page(ID.forma)).includes('au fost abrogate (forma'));
});

test('articolele rămase sunt și în API, cu aceeași propoziție; nu la un act abrogat sau semnalat, nici când au rămas mai multe', () => {
  const left = (id) => actJson(g, g.byId(id), {}, TODAY).act.articles_left;
  const note = 'Din 6 articole, 5 au fost abrogate (forma din 5 iulie 2019). A rămas doar articolul 6.';
  assert.deepEqual(left(ID.golita), { total: 6, repealed: 5, left: [{ id: 'art-6', label: 'Articolul 6' }], since: '2019-07-05', note });
  assert.deepEqual([left(ID.goala).repealed, left(ID.goala).left], [6, []]);
  assert.equal(textJson(g, g.byId(ID.golita), {}, TODAY).articles_left.note, note);
  for (const id of [ID.forma, ID.republicat, ID.regulament, ID.constitutie]) assert.equal(left(id), null);
  assert.equal(g.articlesLeft({ ...g.byId(ID.golita), text_policy: 'link_only' }, TODAY), null);
  g.setContested({ acts: ['lege-917-1998'] });
  assert.equal(left(ID.golita), null, 'cât verificăm un act semnalat, nu spunem ce a rămas din el');
  g.setContested({});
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
  assert.equal(status(ID.veche), 'Portalul Legislativ o trece ca abrogată prin Legea nr. 921/2026, dar nu am confirmat încă. Verifică pe Portalul Legislativ.');
  assert.equal(status(ID.viitor), 'Încă nu e în vigoare: intră pe 24 iunie 2027.');
  assert.ok(!page(ID.viitor).includes('Intrată în vigoare'));
  assert.equal(status(ID.republicat), 'Nu am găsit o abrogare, dar nici o confirmare că e în vigoare. Verifică pe Portalul Legislativ.');
  assert.ok(!/6201/.test(R.actPage(R.FALLBACK_TEMPLATE, g, { ...g.byId(ID.viitor), in_force_from: '6201-06-01' }, { today: TODAY })), 'o dată imposibilă nu se arată');
});

test('abrogat într-o zi necunoscută: nicio dată goală sau greșită pe pagină, în imagine, în căutare, în API sau în MCP', async () => {
  assert.equal(status(ID.faraZi), 'Abrogată prin Legea nr. 921/2026; nu știm din ce zi');
  assert.match(page(ID.faraZi), /schema\.org\/NotInForce/);
  assert.deepEqual(actFacts(g, g.byId(ID.faraZi)), ['Abrogată']);
  assert.match(plain(String(R.codeRow(g, g.byId(ID.codVechi)).html)), /Codul vechi \(1973\)abrogat(?! în)/);
  const found = search(g, { q: 'Legea nr. 926/1992' });
  assert.equal(found.results[0].status, 'abrogat');
  assert.match(plain(String(R.searchPage(R.FALLBACK_TEMPLATE, g, 'Legea nr. 926/1992', found, false))), /Legea nr\. 926\/1992 abrogată privind un comitet/);
  const { act } = actJson(g, g.byId(ID.faraZi));
  assert.deepEqual([act.status.value, act.status.from, act.status.by.act_id], ['abrogat', null, 'lege-921-2026']);
  const mcp = (await tool('get_act', { id: 'lege-926-1992' })).act.status;
  assert.deepEqual([mcp.value, mcp.from, mcp.from_note], ['abrogat', null, 'Nu știm din ce zi.']);
  for (const h of [page(ID.faraZi), page(ID.codVechi), String(R.changesPage(R.FALLBACK_TEMPLATE, g, g.byId(ID.faraZi), 1))]) assert.ok(!/ (?:de la|din|în)\s*(?:prin|[.;,<])|null|undefined|NaN/.test(plain(h)), plain(h).match(/.{30}(?: (?:de la|din|în)\s*(?:prin|[.;,<])|null|undefined|NaN).{20}/)?.[0]);
});

test('o schemă desenată din linii: caseta ei derulează, spațiile rămân, iar API-ul și MCP-ul îi dau textul', async () => {
  const drawing = '   ┌──────────┐\n   │ MINISTRU │ ...\n   └────┬─────┘\n  <a) Cabinet>  (la 01-01-2020,';
  const blocks = [...p('Organigrama:'), { t: 'pre', text: drawing }, ...p('b) altceva')];
  assert.deepEqual(tidyBlocks(blocks), blocks, 'curățarea nu atinge desenul');
  const h = String(R.renderBlocks(blocks, R.blockAnchors('art-1', blocks), []).join(''));
  assert.match(h, /<div role="group" aria-label="Schemă desenată din linii" tabindex="0" class="[^"]*overflow-x-auto[^"]*"><pre class="[^"]*whitespace-pre font-mono/);
  assert.ok(h.includes(`>\n${drawing.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre>`), 'rând cu rând, cu spațiile din față');
  assert.deepEqual(textJson(g, g.byId(ID.schema), { unitati: 'anexa' }, TODAY).units[0].text, drawing);
  assert.ok((await tool('get_act_text', { id: 'lege-945-2020', unit: 'anexa' })).units[0].text.includes('   │ MINISTRU │ ...\n'));
  assert.ok(!/copia noastră/.test(plain(page(ID.schema))), 'o anexă desenată are text');
});

test('un titlu cu articolele numerotate din nou (partea-6): are adresa lui, iar articolele de acolo nu trec drept ale altei legi', async () => {
  const a = g.byId(ID.renumerotata);
  const find = (q) => R.findInCurrent(g, a, g.currentText(a, TODAY), q);
  for (const [q, id] of [['partea-6', 'partea-6'], ['partea-6/art-20', 'partea-6/art-20'], ['art. 1', 'art-1']]) assert.equal(find(q).href, `/acte/lege-949-1999#${id}`, q);
  const h = page(ID.renumerotata);
  assert.ok(h.includes('<section id="partea-6"') && h.includes('id="partea-6/art-20"'));
  assert.match(plain(h), /Cuprins \(2 articole\) ?Titlul I · Privatizarea \(art\. 1–2\) ?Titlul VI Regimul juridic al garanțiilor reale mobiliare/);
  // Adresa veche #art-20: rămâne la act; pagina spune unde e articolul, fără să trimită singură acolo.
  for (const q of ['art-20', 'art-20/alin-1']) {
    assert.equal(find(q).href, undefined);
    assert.equal(plain(String(R.articleMissing(g, a, q, find(q), '/acte/x'))), 'Legea nr. 949/1999 are articolul 20 doar în Titlul VI Regimul juridic al garanțiilor reale mobiliare, unde articolele se numerotează din nou de la 1.');
  }
  assert.match(plain(String(R.articleMissing(g, a, 'art-40', find('art-40'), '/acte/x'))), /^Textul de aici nu are articolul 40\./);
  const part = await tool('get_act_text', { id: 'lege-949-1999', unit: 'partea-6' });
  assert.deepEqual([part.units[0].label, part.missing], ['Titlul VI Regimul juridic al garanțiilor reale mobiliare', []]);
  // Numele unității e cel tipărit: Titlul VI, nu „Partea VI”; în OG nr. 86/2003, `partea-2` e Capitolul II.
  assert.equal((await tool('get_act_text', { id: 'lege-949-1999', unit: 'partea-6/alin-2' })).units[0].label, 'Titlul VI alin. (2)');
  assert.deepEqual([subLabel('partea-2/alin-1', 'Capitolul II Modificarea unor acte'), subLabel('partea-1/titlul-2/pct-3')], ['Capitolul II alin. (1)', 'Partea I titlul II pct. 3']);
  const old = await tool('get_act_text', { id: 'lege-949-1999', unit: 'art. 20' });
  assert.deepEqual(old.missing, ['art-20']);
  // Un punct dintr-o parte (`partea-1/pct-2`, Codul internațional 1996) nu e o numerotare nouă.
  const point = plain(String(R.articleMissing(g, a, 'art-7', { id: 'art-7', elsewhere: [{ id: 'partea-1/pct-2/art-7', unit: 'partea-1/pct-2', label: 'Punctul 2', href: '/x' }] }, '/acte/x')));
  assert.match(point, /din alt text, e scris în: Punctul 2/);
  assert.match(old.missing_hint, /partea-6\/art-20 în Titlul VI .*unit=partea-6/);
  assert.ok(!/alt text|Nu îl cita/.test(old.missing_hint));
});

test('MCP get_act: la un act încorporat, și la legea care îl aprobă, spune în ce act a intrat modificarea', async () => {
  const ord = (await tool('get_act', { id: 'oug-947-2009' })).act.status;
  assert.deepEqual([ord.value, ord.incorporated_into.act_id], ['incorporat', 'lege-911-1990']);
  const law = (await tool('get_act', { id: 'lege-948-2009' })).act.status;
  assert.deepEqual([law.value, law.by.act_id, law.ordinance_status, law.incorporated_into.act_id], ['urmeaza_ordonanta', 'oug-947-2009', 'incorporat', 'lege-911-1990']);
  assert.match(law.incorporated_note, /au intrat în textul actului din incorporated_into .* nu acela le-a făcut/);
  assert.ok(!('incorporated_into' in (await tool('get_act', { id: 'lege-926-1992' })).act.status));
  assert.match(plain(page(ID.urmeaza)), /Urmează OUG nr\. 947\/2009: încorporată în Legea nr\. 911\/1990/);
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

test('literele ș) și ț) au ancora lor, legăturile din text duc la ea, iar API-ul și MCP-ul o dau pe ea, nu pe „s)” sau „t)”', async () => {
  const h = page(ID.forma);
  for (const l of ['s', 'ș', 'ț']) assert.ok(h.includes(`<p id="art-16/lit-${l}"`), l);
  assert.match(h, /<a href="#art-16\/lit-%C8%9B">lit\. ț\) a art\. 16<\/a>/);
  assert.equal(R.findInCurrent(g, g.byId(ID.forma), g.currentText(g.byId(ID.forma), TODAY), 'art-16/lit-ț').href, '/acte/lege-911-1990#art-16/lit-%C8%9B');
  assert.equal(textJson(g, g.byId(ID.forma), { unitati: 'art-16/lit-ț' }, TODAY).units[0].text, 'ț) țesătoriile.\nNu și cele de la lit. ț) a art. 16.');
  assert.equal((await tool('get_act_text', { id: 'lege-911-1990', unit: 'art. 16 lit. ș)' })).units[0].text, 'ș) șantierele;');
});

test('titlurile au id-uri după locul lor, iar notele citite ca titluri nu intră în cuprins', () => {
  const items = withHeadings([
    { k: 'h', level: 1, label: 'Titlul IV', title: 'Taxe' }, { k: 'h', level: 2, label: 'Capitolul III', title: '^1 Norme speciale' }, { k: 'h', level: 2, label: 'Capitolul III', title: '^1 Norme speciale' },
    { k: 'h', level: 2, label: 'Capitolul III', title: 'din Titlul I a fost completat de Punctul 2' },
  ]);
  assert.deepEqual(items.map((x) => x.id), ['titlul-4', 'titlul-4/capitolul-3^1', 'titlul-4/capitolul-3^1-3', undefined]);
  assert.deepEqual([items[1].label, items[1].title, items[3].k], ['Capitolul III^1', 'Norme speciale', 'note']);
  assert.match(page(ID.forma), /href="#titlul-1">Titlul I<\/a> · Dispoziții generale <span[^>]*>\(art\. 1–16\)/);
  // Codul penal („Partea civilă”) și titluri scrise cu litera l sau numerotate cu litere.
  assert.deepEqual(withHeadings(['Partea civil', 'Titlul c', 'Capitolul l', 'Capitolul XIV', 'Capitolul LI', 'Secțiunea C', 'Secțiunea a D-a', 'Titlul L'].map((label) => ({ k: 'h', level: 1, label }))).map((x) => x.id), ['parte-1', 'parte-2', 'capitolul-1', 'capitolul-14', 'capitolul-51', 'sectiunea-c', 'sectiunea-d', 'titlul-l']);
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

test('fără un semn unde se termină nota: textul rămâne de citit, cu litera legii, iar pagina spune ce poate fi', () => {
  const line = /începutul paragrafului de mai jos poate fi nota/g;
  const long = `*) Consiliul consideră că ${'pot fi socotite astfel și alte fapte, '.repeat(80)}după caz`;
  const [b] = tidyBlocks(p('Notă ...', long));
  assert.deepEqual([b.t, b.glued, b.text], ['p', true, long]);
  const out = String(R.renderBlocks([b]));
  assert.match(out, line);
  assert.doesNotMatch(out, /data-nota/);
  // Contract v1.14: datele dau ele `glued`, cu textul de după într-un paragraf al lui. Rândul apare o dată, și dacă „Notă ...” a rămas deasupra.
  const ready = [{ t: 'note', text: 'Notă: scurtă' }, { t: 'p', text: `${long}. (5) În România se aplică.`, glued: true }, ...p('(6) Mai departe.')];
  assert.deepEqual(tidyBlocks(ready), ready);
  assert.deepEqual(tidyBlocks([...p('(4) Statul.', 'Notă ...'), ...ready.slice(1)]), [...p('(4) Statul.'), ...ready.slice(1)]);
  assert.equal(String(R.renderBlocks(tidyBlocks([...p('(4) Statul.', 'Notă ...'), ...ready.slice(1)])).join('')).match(line).length, 1);
  assert.match(String(R.renderBlocks([{ ...b }], ['art-1/alin-5"x']).join('')), /<p id="art-1\/alin-5&quot;x" class="mt-1/, 'ancora rămâne la paragraf, nu la rândul de deasupra');
  // „acesta nu este prezent în baza de date …” e tot ce are cititorul; istoricul modificărilor nu se socotește, tabelele da.
  const unit = (...blocks) => [{ k: 'u', u: { id: 'art-unic', blocks } }];
  const note = { t: 'note', text: 'x'.repeat(60) };
  assert.equal(noteShare(unit(note, ...p('y'.repeat(40)))), 0.6);
  assert.equal(noteShare(unit({ ...note, amend: true }, ...p('y'))), 0);
  assert.equal(noteShare(unit(note, { t: 'table', rows: [['z'.repeat(60)]] })), 0.5);
  assert.equal(noteShare(unit(note, { t: 'pre', text: '│'.repeat(60) })), 0.5, 'o schemă desenată e text al actului');
  assert.equal(noteShare(unit({ t: 'table', note: true, rows: [['z'.repeat(60)]] }, { t: 'missing', text: 'imagine' })), 1, 'tabelul din notă e notă; ce lipsește nu se socotește');
  assert.equal(noteShare([]), 0);
  const names = String(R.renderBlocks([{ t: 'note', text: 'Notă: Din cauza conținutului mare de date cu caracter personal din cadrul acestui act, acesta nu este prezent în baza de date.' }]));
  assert.match(names, /bg-risk-amber-soft[^>]*>Din cauza conținutului/, 'lista de nume lipsește: se spune ca la orice lipsă');
});

test('„Mergi la articolul”: cum scriu oamenii', () => {
  const cases = { 15: 'art-15', 'art. 5^1': 'art-5^1', 'Art. 5¹': 'art-5^1', '5 indice 1': 'art-5^1', 'articolul 12 alin. (2)': 'art-12/alin-2', 'art. 295^28a': 'art-295^28a', '295 indice 28b alin. (1)': 'art-295^28b/alin-1', XXI: 'art-21', '1.357': 'art-1357', 'anexa nr. 2': 'anexa-2', Anexa: 'anexa', 'art-15/alin-2/lit-a': 'art-15/alin-2/lit-a', 'art-15/lit-Ș': 'art-15/lit-ș', unic: 'art-unic', 'ce zice legea': null, '': null };
  for (const [q, id] of Object.entries(cases)) assert.equal(askedUnit(q), id, q);
  const find = (id, q) => R.findInCurrent(g, g.byId(id), g.currentText(g.byId(id), TODAY), q);
  assert.equal(find(ID.forma, '15').href, '/acte/lege-911-1990#art-15');
  assert.equal(find(ID.forma, 'art. 3 alin. (9)').href, '/acte/lege-911-1990#art-3', 'alineatul nu e separat: articolul');
  assert.equal(find(ID.forma, '230').href, undefined);
  // Codul civil, art. 1357: lipit în art. 999, deci nu spunem că nu există.
  assert.match(plain(String(R.articleMissing(g, g.byId(ID.uriasa), '1357', find(ID.uriasa, '1357'), '/acte/x'))), /unele articole sunt lipite unul de altul: caută-l în Articolul 999/);
  const t = textJson(g, g.byId(ID.uriasa), { unitati: 'art-1357' }, TODAY);
  assert.deepEqual([t.missing, t.oversized_units.map((u) => u.id)], [['art-1357'], ['art-999']]);
  assert.equal(textJson(g, g.byId(ID.forma), { unitati: 'art-230' }, TODAY).oversized_units, undefined);
});

test('o adresă veche: #anexa duce la prima anexă, articolul regulamentului la locul lui din anexă, iar cel citat din altă lege nu trece drept al actului', async () => {
  const find = (id, q) => R.findInCurrent(g, g.byId(id), g.currentText(g.byId(id), TODAY), q);
  const said = (id, q) => plain(String(R.articleMissing(g, g.byId(id), q, find(id, q), '/acte/x')));
  const h = page(ID.anexe);
  assert.match(h, /<span id="anexa" class="[^"]*"><\/span><section id="anexa-1"/, 'ancora veche merge și fără JavaScript');
  assert.equal(h.split('id="anexa"').length, 2);
  assert.ok(!page(ID.golita).includes('id="anexa"'), 'un act fără anexe n-o are');
  assert.deepEqual(['anexa', 'anexa-2', 'anexa/art-7', 'art-7', 'art. 7 alin. (1)'].map((q) => find(ID.anexe, q).href.split('#')[1]), ['anexa-1', 'anexa-2', 'anexa-1/art-7', 'anexa-1/art-7', 'anexa-1/art-7']);
  assert.ok(h.includes('<p id="anexa-1/art-7"') && h.includes('<p id="art-2/art-12"') && !h.includes('/art-13"'), '„Articolul 13 se abrogă” e o trimitere');
  assert.equal(said(ID.anexe, 'art-12'), 'Legea nr. 924/2010 nu are un articol 12 al ei. Un articol cu acest număr, din alt text, e scris în: Articolul 2.');
  assert.deepEqual(find(ID.anexe, 'art-12').elsewhere.map((x) => x.href), ['/acte/lege-924-2010#art-2/art-12']);
  assert.match(said(ID.anexe, 'art-40'), /^Textul de aici nu are articolul 40\./);
  assert.match(said(ID.anexe, 'anexa-9'), /^Textul de aici nu are anexa nr\. 9\./);
  assert.equal(said(ID.aproba, 'art-3'), 'Legea nr. 925/2017 nu are articolul 3. Îl are OUG nr. 916/2017, pe care legea o aprobă: deschide-l acolo.');
  // O singură anexă, „anexa”: și „anexa-1” e ea; „anexa-2” doar dacă numele ei nu spune alt număr.
  const one = (label) => [{ k: 'u', id: 'art-1' }, { k: 'u', id: 'anexa', label }];
  assert.deepEqual([currentId(one('Anexa'), 'anexa-2'), currentId(one('Anexa nr. IV'), 'anexa-4'), currentId(one('Anexa nr. 1'), 'anexa-2'), currentId(one('Anexa'), 'art-1')], ['anexa', 'anexa', 'anexa-2', 'art-1']);

  const t = textJson(g, g.byId(ID.anexe), { unitati: 'anexa,art-7,art-12' }, TODAY);
  assert.deepEqual([t.units.map((u) => u.id), t.missing, t.elsewhere], [['anexa-1', 'anexa-1/art-7'], ['art-12'], { 'art-12': [{ id: 'art-2/art-12', unit: 'art-2', label: 'Articolul 2' }] }]);
  assert.equal(t.units[1].text, 'Art. 7. - (1) Cererea se depune la primărie.\nRăspunsul vine în 30 de zile.');
  assert.match((await tool('get_act_text', { id: 'lege-924-2010', unit: 'art. 12' })).missing_hint, /din alt text .* art-12 în Articolul 2 \(art-2\)\. Nu îl cita/);
});

test('anexele publicate separat: pagina, API-ul și MCP-ul trimit la actul lor din arhivă; ce lipsește e numit, cu actul de pe portal', async () => {
  const text = (id) => plain(page(id).slice(page(id).indexOf('id="text"')));
  const links = text(ID.legaturi);
  assert.match(links, /Anexa nr\. 1 e publicată ca act separat: Normele din 2002-12-10 \(deschide\)\./);
  assert.match(links, /Anexa nr\. 4 nu e în copia noastră; e un document separat pe Portalul Legislativ \(deschide\)\./, 'planul de după următoarea lege e al ei');
  assert.ok(!/lipsesc din copia noastră/.test(links));
  const h = page(ID.legaturi);
  for (const [n, id] of [[1, 1], [2, 2], [3, 3]]) assert.ok(new RegExp(`id="anexa-${n}"(?:(?!</section>)[^])*Textul anexei: <a href="/acte/act-${ID.legaturi + id}">`).test(h), `anexa ${n}`);
  assert.match(h, /id="anexa-4"(?:(?!<\/section>)[^])*Textul anexei nu e în copia noastră; <a [^>]*href="https:\/\/legislatie\.just\.ro\/Public\/DetaliiDocument\/9910100"/);
  assert.match(text(ID.legat), /Anexa e publicată ca act separat: Acordul din 2006-07-05/);

  assert.match(text(ID.titluri), /Anexa nr\. 1 e publicată ca act separat: Normele din 2005-07-14 \(deschide\)\.\s*Anexa nr\. 2 are în copia noastră doar titlul; vezi-o pe Portalul Legislativ/);
  assert.ok(!/[Aa]nex\S* (?:nu e|lipse|are în copia)|are o anexă/.test(text(ID.pomeneste)), 'o lege care modifică anexa alteia nu are anexe lipsă');
  assert.match(text(ID.promite), /Actul spune că are o anexă, dar copia noastră nu o are; vezi dacă e pe Portalul Legislativ \(deschide\)\./);
  assert.ok(!/are o anexă/.test(text(ID.comunica)), 'actul spune singur unde e anexa');

  const t = textJson(g, g.byId(ID.legaturi), {}, TODAY);
  assert.deepEqual([t.completeness.annexes, t.annexes_elsewhere.map((x) => x.act?.act_id ?? null)], ['partial', [1, 2, 3].map((n) => `act-${ID.legaturi + n}`).concat(null)]);
  assert.equal(textJson(g, g.byId(ID.pomeneste), {}, TODAY).completeness.annexes, 'ok');
  const mcp = await tool('get_act_text', { id: 'lege-928-2002' });
  assert.ok(mcp.warnings.includes(`Anexa nr. 1 e publicată ca act separat: Normele din 2002-12-10 (https://destraja.ro/acte/act-${ID.legaturi + 1}).`));
  assert.equal(mcp.annexes_elsewhere[1].act.act_id, `act-${ID.legaturi + 2}`);
  assert.ok(!JSON.stringify((await tool('get_act_text', { id: 'lege-932-2006' })).warnings).includes('anexe'));
});

test('ordin comun: toate numerele, cu instituția fiecăruia, pe pagină, în căutare, în API și în MCP', async () => {
  const head = (id) => /<(p|details) data-numere.*?<\/\1>/s.exec(page(id))?.[0] ?? null;
  assert.equal(plain(head(ID.comun)).trim(), 'Ordin comun: nr. 21813/2022 (Ministerul Cercetării și Digitalizării), nr. 6.421/2022 (Ministerul Educației) și nr. 2.868/C/2023 (Ministerul Justiției).');
  const long = head(ID.comunMare);
  assert.match(plain(long), /^\s*Ordin comun: nr\. 77001, 77010, 77011, 77012, 77013, 77014 și încă 4, din 2021/);
  assert.ok(long.startsWith('<details') && !/<details[^>]* open/.test(long), 'lista lungă stă închisă');
  assert.equal(long.match(/<li>/g).length, 10);
  assert.equal(head(ID.golita), null, 'un act cu un singur număr nu are rândul');

  for (const q of ['Ordinul 6421/2022', 'ordin nr. 6.421 din 2022', 'ordinul 2.868/C/2023', 'Ordinul nr. 21.813/6.421/2022', '6421/2022'])
    assert.equal(search(g, { q }).results[0]?.act_id, 'ordin-mcid-21813-2022', q);
  assert.match(plain(R.searchPage(R.FALLBACK_TEMPLATE, g, 'Ordinul 6421/2022', search(g, { q: 'Ordinul 6421/2022' }), false)), /are și numerele 6\.421 și 2\.868\/C\/2023/);
  const want = [['21813', 2022], ['6.421', 2022], ['2.868/C', 2023]];
  assert.deepEqual(actJson(g, g.byId(ID.comun), {}, TODAY).act.numbers.map((n) => [n.number, n.year]), want);
  assert.equal(actJson(g, g.byId(ID.golita), {}, TODAY).act.numbers, null);
  const mcp = await tool('get_act', { id: 'ordin-mcid-21813-2022' });
  assert.deepEqual(mcp.act.joint_act_numbers.map((n) => [n.number, n.year]), want);
});

test('„are o anexă, dar copia nu o are”: doar când anexa e a actului, nu e deja în text și actul nu spune unde e', () => {
  const says = (kind, title, ...texts) => saysOwnAnnex({ kind, kind_label: 'Hotărârea Guvernului', title }, texts.map((text, i) => ({ id: `art-${i + 1}`, blocks: [{ text }] })));
  const own = 'Se aprobă strategia prevăzută în anexa care face parte integrantă din prezenta hotărâre.';
  assert.equal(says('hg', 'privind aprobarea Strategiei', own), true);
  assert.equal(says('hg', 'pentru modificarea Hotărârii Guvernului nr. 1/2000', own), false, 'textul actului modificat');
  assert.equal(says('lege', 'privind o strategie', own), false, 'hotărârea citată nu e legea');
  assert.equal(says('hg', 'x', `Articolul 4 va avea următorul cuprins: „${own}”`), false);
  for (const more of ['Notă: *) Anexa a fost comunicată instituțiilor interesate.', '*) Actul adițional nr. 9/2025 se comunică părților.', 'Anexele nr. 1 și 2 se publică în Monitorul Oficial nr. 68 bis.', 'Anexa 1 STATUTUL Societății Comerciale', 'Anexa Punctele de trecere a frontierei', 'Anexa a)', `PRIM-MINISTRU ${'rând de tabel fără titlu '.repeat(40)}`])
    assert.equal(says('hg', 'x', own, more), false, more.slice(0, 50));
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
  // Contract v1.14: hotărârea are unitatea ei. Decizia nr. 455/2021 (opinia separată nu e hotărârea), nr. 43/1997 și nr. 37/2024 („Decide:”, „HOTĂRĂȘTE:”).
  const split = (ruling, opinion = '') => [['preambul', 'Curtea reține că, prin Decizia nr. 5, a decis: Admite cererea.'], ['dispozitiv', ruling], ['opinie-1', opinion]].map(([id, text]) => ({ k: 'u', u: { id, blocks: p(text) } }));
  assert.equal(courtOutcome(split('CURTEA CONSTITUȚIONALĂ În numele legii DECIDE: Admite sesizarea de neconstituționalitate.', 'Considerăm că se impunea: Admite sesizarea formulată. DECIDE: Respinge sesizarea.')), 'admite sesizarea de neconstituționalitate');
  assert.equal(courtOutcome(split('CURTEA În numele legii Decide: Admite recursul declarat de X.')), 'admite recursul');
  assert.equal(courtOutcome(split('CURTEA CONSTITUȚIONALĂ În numele legii HOTĂRĂȘTE: Respinge, ca neîntemeiată, excepția de neconstituționalitate ridicată de X.')), 'respinge, ca neîntemeiată, excepția de neconstituționalitate');
  assert.equal(courtOutcome(split('CURTEA CONSTITUȚIONALĂ În numele legii DECIDE: Constată că art. 2 e constituțional.', 'DECIDE: Admite excepția de neconstituționalitate.')), null);
  const t0 = performance.now();
  assert.equal(courtOutcome(split(`DECIDE: Respinge sesizarea.${'\n'.repeat(60000)}x`)), 'respinge sesizarea');
  assert.ok(performance.now() - t0 < 1000, 'miile de rânduri goale nu țin serverul ocupat');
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

test('MCP: din ce act au rămas doar câteva articole, și care, lângă stare și între avertismentele textului', async () => {
  const { act } = await tool('get_act', { id: g.byId(ID.golita).slug });
  assert.deepEqual([act.articles_left.repealed, act.articles_left.left, act.articles_left.as_of], [5, [{ id: 'art-6', label: 'Articolul 6' }], '2019-07-05']);
  assert.ok((await tool('get_act_text', { id: g.byId(ID.golita).slug, unit: 'art. 6' })).warnings.includes(act.articles_left.note));
  assert.ok(!('articles_left' in (await tool('get_act', { id: 'lege-911-1990' })).act));
});

test('fiecare sursă a unei legături are nume, același pe pagină și în MCP', () => {
  const names = (file) => {
    const body = /const SOURCE(?:: [^=]+)? = \{\n([\s\S]*?)\n\};/.exec(fs.readFileSync(new URL(file, import.meta.url), 'utf8'))[1];
    return Object.fromEntries([...body.matchAll(/^\s+(\w+): '(.+)',$/gm)].map((m) => [m[1], m[2]]));
  };
  const page = names('../lib/render.mjs');
  assert.deepEqual(Object.keys(page).sort(), ['approving_act', 'checked_text', 'manual', 'portal', 'ruling', 'scriptogre', 'text', 'version_note']);
  assert.deepEqual(names('../../worker/mcp-acts.ts'), page);
});
