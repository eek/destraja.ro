import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  actSlugOf,
  approvedOugs,
  cleanUnrelated,
  docxXmlText,
  mergeLibrary,
  mergeUnrelated,
  newestFirst,
  ougBefore,
  ougBill,
  ougConsensus,
  ougPromptParts,
  parseActPage,
  parseGovNfList,
  parseGovNfPage,
  parseMoHome,
  parseOugSlug,
  parsePortalList,
  portalListUrl,
  prose,
  rejectedOugs,
  words,
  roDate,
} from './oug.mjs';

// Bucăți din paginile reale (legislatie.just.ro, monitoruloficial.ro, gov.ro), scurtate.
const portalItem = (id, head, den, title, pub, inForce) => `<div class="search_result_item">
  <p><a href="/Public/DetaliiDocument/${id}">${head}</a></p>
  <p><span class="S_DEN">${den}</span><span class="S_PAR" style="display: block; color:black;" id="id_parA1">${title}<!----></span>
  <table class="S_EMT"><tr><td><span class="S_EMT_TTL">EMITENT</span></td><td><span class="S_EMT_BDY"> <li>Guvernul</li></span></td></tr></table>
  <span class="S_PUB"><span class="S_PUB_TTL">PUBLICAT ÎN </span><span class="S_PUB_BDY">${pub}</span></span></p>
  <p>
     Data intrarii in vigoare: ${inForce}
  </p>
  <div><a class="btn" href="/Public/DetaliiDocument/${id}">Vizualizeaza</a></div>
</div>
<hr />`;

const portalPage = [
  portalItem(316177, '1. ORD DE URGENTA        44 12/11/2026', 'ORDONANŢĂ DE URGENŢĂ nr. 44 din 12 noiembrie 2026', 'pentru modificarea şi completarea unor acte normative', 'Monitorul Oficial nr. 944 din 12 noiembrie 2026', '12 noiembrie 2026'),
  portalItem(316713, '2. ORD DE URGENTA        48 26/11/2026', 'ORDONANŢĂ DE URGENŢĂ nr. 48 din 26 noiembrie 2026', 'pentru completarea Ordonanţei de urgenţă a Guvernului nr. 126/2011', 'Monitorul Oficial nr. 991 din 27 noiembrie 2026', '27 noiembrie 2026'),
  portalItem(9001, '3. ORD DE URGENTA (R)        26 09/06/1997', 'ORDONANŢĂ DE URGENŢĂ nr. 26 din 9 iunie 1997', 'privind protecţia copilului aflat în dificultate', 'Monitorul Oficial nr. 276 din 24 iulie 1998', '24 iulie 1998'),
  portalItem(9002, '4. ORDONANTA        13 20/08/2026', 'ORDONANŢĂ nr. 13 din 20 august 2026', 'privind ceva', 'Monitorul Oficial nr. 700 din 21 august 2026', '21 august 2026'),
].join('\n') + '<div class="panel-footer">\n 4 document(e) găsit(e) în 0.0049 secunde</div>';

test('lista portalului: doar ordonanțele de urgență, fără republicări, cu Monitorul și intrarea în vigoare', () => {
  const r = parsePortalList(portalPage);
  assert.equal(r.total, 4);
  assert.equal(r.skipped, 2);
  assert.deepEqual(r.items.map((x) => x.slug), ['oug-44-2026', 'oug-48-2026']);
  assert.deepEqual(r.items[1], {
    slug: 'oug-48-2026',
    n: 48,
    year: 2026,
    date: '2026-11-26',
    title: 'pentru completarea Ordonanței de urgență a Guvernului nr. 126/2011',
    mo: { number: 991, bis: false, date: '2026-11-27' },
    inForce: '2026-11-27',
    portalId: 316713,
  });
});

test('lista portalului: o pagină fără rezultate nu e o eroare', () => {
  assert.deepEqual(parsePortalList('<div class="panel-footer">0 document(e) găsit(e)</div>'), { total: 0, items: [], skipped: 0 });
  assert.equal(parsePortalList('<html>Error</html>').total, null);
});

test('adresa listei: zilele în formatul portalului și tipul 18 (ordonanță de urgență)', () => {
  const u = portalListUrl('2026-11-28', '2026-12-05');
  assert.match(u, /tipdoc=18&/);
  assert.match(u, /publicatinceputtext=2026\/11\/28&publicatsfarsittext=2026\/12\/05$/);
});

test('datele: luni românești, cu majusculă sau fără, zile cu una sau două cifre', () => {
  assert.equal(roDate('26 noiembrie 2026'), '2026-11-26');
  assert.equal(roDate('4 Decembrie 2026'), '2026-12-04');
  assert.equal(roDate('nu e o dată'), null);
});

const actPage = `<html><body><div id="div_Formaconsolidata">
<span class="S_DEN">ORDONANŢĂ DE URGENŢĂ nr. 48 din 26 noiembrie 2026</span>
<span class="S_HDR">pentru completarea Ordonanţei de urgenţă a Guvernului nr. 126/2011</span>
<span class="S_PUB"><span class="S_PUB_TTL">Publicat în </span><span class="S_PUB_BDY">MONITORUL OFICIAL nr. 991 din 27 noiembrie 2026</span></span>
<span class="S_PAR">Având în vedere obligaţia României,</span>
<span class="S_ART" id="id_artA223"><span class="TAG_COLLAPSED" id="c1">&nbsp;+&nbsp;</span><span class="S_ART_TTL">Articolul I</span><span class="S_ART_BDY">Ordonanţa se completează după cum urmează:
<span class="S_PCT"><span class="S_PCT_TTL">1.</span><span class="S_PCT_BDY">La articolul 2 se introduce litera f):<span class="S_CIT">f) text nou;</span></span><span style="display:none" class="S_PCT_SHORT"> ... </span></span>
</span></span>
<span class="S_SMN_PAR">PRIM-MINISTRU</span>
<span class="S_PAR">Bucureşti, 26 noiembrie 2026.<br />Nr. 48.</span>
</div><div id="div_Formadebaza">aceeași formă, încă o dată</div></body></html>`;

test('textul ordonanței: fără butoanele „+” și rezumatele ascunse, cu diacriticele cu virgulă', () => {
  const r = parseActPage(actPage);
  assert.equal(r.ok, true);
  assert.equal(r.denomination, 'ORDONANȚĂ DE URGENȚĂ nr. 48 din 26 noiembrie 2026');
  assert.equal(r.title, 'pentru completarea Ordonanței de urgență a Guvernului nr. 126/2011');
  assert.equal(r.publication, 'MONITORUL OFICIAL nr. 991 din 27 noiembrie 2026');
  assert.doesNotMatch(r.text, /\+|\.\.\.|încă o dată/);
  assert.match(r.text, /^ORDONANȚĂ DE URGENȚĂ nr\. 48/);
  assert.match(r.text, /\nArticolul I/);
  assert.match(r.text, /f\) text nou;/);
  assert.match(r.text, /Nr\. 48\.$/);
});

test('textul ordonanței: o pagină de eroare nu dă text', () => {
  assert.equal(parseActPage('<html><title>Error</title></html>').ok, false);
});

const moSlide = (nr, date, issuer, title, actNr) => `<div class="swiper-slide"><div>
  <h4><a href="/x.html">M. Of. nr. <strong>${nr}</strong> din <strong>${date}</strong></a></h4>
  <p class="pemt">${issuer}</p>
  <p style="text-align:justify;">${title}</p>
  <p class="pnr">Nr. ${actNr}<br>${date}</p>
</div></div>`;

test('prima pagină a Monitorului: ordonanțele de urgență ale Guvernului din caseta ultimelor acte', () => {
  const html = `<div class="ramo-carousel-wrapper">${[
    moSlide(1003, '5 Decembrie 2026', 'Guvernul României', 'Ordonanță de urgență privind modificarea Legii nr. 95/2006 și a Legii nr. 227/2015 privind Codul fiscal', 49),
    moSlide(1002, '5 Decembrie 2026', 'Guvernul României', 'Hotărâre privind ceva', 1100),
    moSlide(999, '4 Decembrie 2026', 'Președintele României', 'Decret privind promulgarea Legii pentru modificarea Ordonanței de urgență a Guvernului nr. 5/2015', 919),
  ].join('')}</section>`;
  const r = parseMoHome(html);
  assert.equal(r.top, 1003);
  assert.equal(r.acts.length, 3);
  assert.deepEqual(r.ougs, [
    {
      slug: 'oug-49-2026',
      n: 49,
      year: 2026,
      date: '2026-12-05',
      title: 'privind modificarea Legii nr. 95/2006 și a Legii nr. 227/2015 privind Codul fiscal',
      mo: { number: 1003, bis: false, date: '2026-12-05' },
    },
  ]);
});

test('gov.ro: lista notelor de fundamentare și textul unei note', () => {
  const list = `<a href='https://gov.ro/ro/guvernul/procesul-legislativ/note-de-fundamentare/nota-de-fundamentare-oug-nr-46-26-11-2026&page=1'>Nota de Fundamentare - OUG nr. 46/26.11.2026</a>
    <a href='https://gov.ro/ro/guvernul/procesul-legislativ/note-de-fundamentare/nota-de-fundamentare-hg-nr-1-2026&page=1'>Nota de Fundamentare - HG nr. 1/02.01.2026</a>`;
  assert.deepEqual(parseGovNfList(list), [
    {
      slug: 'oug-46-2026',
      n: 46,
      year: 2026,
      date: '2026-11-26',
      url: 'https://gov.ro/ro/guvernul/procesul-legislativ/note-de-fundamentare/nota-de-fundamentare-oug-nr-46-26-11-2026&page=1',
    },
  ]);
  const body = 'Secțiunea 2. Motivul emiterii actului normativ. '.repeat(10);
  const page = `<a href="https://gov.ro/fisiere/subpagini_fisiere/NF_OUG_46-2026.docx">Download</a>
    <div class="descriereDet"><p>NOTA DE FUNDAMENTARE</p><p>la Ordonanța de urgență a Guvernului nr. 46/2026</p><p>${body} v&acirc;nzărilor</p></div><div>meniu</div>`;
  const nf = parseGovNfPage(page);
  assert.equal(nf.doc, 'https://gov.ro/fisiere/subpagini_fisiere/NF_OUG_46-2026.docx');
  assert.match(nf.text, /^NOTA DE FUNDAMENTARE\nla Ordonanța de urgență/);
  assert.match(nf.text, /vânzărilor$/);
  assert.equal(parseGovNfPage('<div class="descriereDet">altceva</div>'), null);
});

test('legile de aprobare: ordonanțele aprobate sau respinse din titlu', () => {
  assert.deepEqual(approvedOugs('Proiect de Lege pentru aprobarea Ordonanței de urgență a Guvernului nr.93/2025 privind unele măsuri'), [{ slug: 'oug-93-2025', kind: 'aprobare' }]);
  assert.deepEqual(approvedOugs('Proiect de Lege privind respingerea Ordonanţei de urgenţă a Guvernului nr. 7/2024'), [{ slug: 'oug-7-2024', kind: 'respingere' }]);
  assert.deepEqual(approvedOugs('Propunere legislativă pentru modificarea Ordonanței de urgență a Guvernului nr. 57/2019'), []);
});

test('actele citate: slug-ul din biblioteca actelor, și pentru numerele cu punct', () => {
  assert.equal(actSlugOf('Legea nr. 227/2015 privind Codul fiscal'), 'lege-227-2015');
  assert.equal(actSlugOf('Codul fiscal'), 'lege-227-2015');
  assert.equal(actSlugOf('Ordonanța de urgență a Guvernului nr. 57/2019 privind Codul administrativ'), 'oug-57-2019');
  assert.equal(actSlugOf('Ordonanța Guvernului nr. 26/2000'), 'og-26-2000');
  assert.equal(actSlugOf('Hotărârea Guvernului nr. 1.074/2021'), 'hg-1074-2021');
  assert.equal(actSlugOf('un regulament european'), null);
});

test('slug și ordine: cele mai noi întâi, la aceeași dată numărul mai mare întâi', () => {
  assert.deepEqual(parseOugSlug('oug-49-2026'), { n: 49, year: 2026 });
  assert.equal(parseOugSlug('og-49-2026'), null);
  const rows = [
    { n: 46, year: 2026, date: '2026-11-26' },
    { n: 48, year: 2026, date: '2026-11-26' },
    { n: 45, year: 2026, date: '2026-11-24' },
  ];
  assert.deepEqual(rows.sort(newestFirst).map((r) => r.n), [48, 46, 45]);
});

const answer = (items) => ({ status: 'ok', unrelatedChanges: cleanUnrelated({ mainSubject: 'sănătate', items }) });
const codFiscal = { act: 'Legea nr. 227/2015 privind Codul fiscal', article: 'art. 457', what: 'indexează impozitele locale cu 7,3%', inTitle: true, why: 'nu ține de sănătate' };

test('schimbările fără legătură: un act contează când îl numesc cel puțin două modele', () => {
  const council = {
    claude: answer([codFiscal, { act: 'Legea nr. 207/2015', what: 'ceva procedural' }]),
    agy: answer([{ ...codFiscal, act: 'Codul fiscal' }]),
    codex: answer([]),
  };
  const m = mergeUnrelated(council);
  assert.deepEqual(m.answered, ['agy', 'claude', 'codex']);
  assert.deepEqual(m.flaggedBy, ['agy', 'claude']);
  assert.deepEqual(m.items.map((x) => [x.key, x.models]), [['lege-227-2015', ['claude', 'agy']]]);
  assert.equal(m.items[0].what, 'indexează impozitele locale cu 7,3%');
  assert.deepEqual(m.mentions.map((x) => [x.key, x.models]), [['lege-207-2015', ['claude']]]);
});

test('schimbările fără legătură: un singur model care a răspuns ajunge; niciun răspuns, nimic', () => {
  assert.equal(mergeUnrelated({ claude: answer([codFiscal]), agy: { status: 'error' } }).items.length, 1);
  assert.equal(mergeUnrelated({ claude: { status: 'error' } }), null);
});

test('schimbările fără legătură: citatul rămâne doar dacă e în text, actele repetate se numără o dată', () => {
  const verify = (q) => (q && 'textul ordonanței cu 7,3% inclus'.includes(q) ? q : null);
  const r = cleanUnrelated({ items: [{ ...codFiscal, quote: 'cu 7,3%' }, { ...codFiscal, quote: 'inventat' }, { act: '', what: 'fără act' }] }, verify);
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].quote, 'cu 7,3%');
  assert.equal(r.items[0].actSlug, 'lege-227-2015');
});

const item49 = {
  slug: 'oug-49-2026',
  n: 49,
  year: 2026,
  date: '2026-12-04',
  title: 'privind modificarea și completarea Legii nr. 95/2006 privind reforma în domeniul sănătății, pentru modificarea și completarea Legii nr. 227/2015 privind Codul fiscal',
  mo: { number: 1003, bis: false, date: '2026-12-05' },
  inForce: '2026-12-05',
  portalId: 316999,
};

test('intrarea consiliului: o ordonanță e analizată ca act în vigoare, cu data Monitorului ca zi de dinainte', () => {
  const bill = ougBill(item49);
  assert.equal(bill.id, 'OUG nr. 49/2026');
  assert.equal(bill.slug, 'oug-49-2026');
  assert.match(bill.officialTitle, /^Ordonanța de urgență a Guvernului nr\. 49\/2026 privind modificarea/);
  assert.equal(ougBefore(bill), '2026-12-05');
  // Fără Monitor cunoscut (văzută doar pe prima pagină a Monitorului, fără număr), ziua actului.
  assert.equal(ougBefore(ougBill({ ...item49, mo: null, inForce: null })), '2026-12-04');

  const p = ougPromptParts(bill, { hasMemo: false });
  assert.match(p.intro, /DEJA ÎN VIGOARE/);
  assert.match(p.intro, /ce schimbă de acum, nu ce ar schimba/);
  assert.match(p.facts, /Publicată în: Monitorul Oficial, Partea I, nr\. 1003 din 5 decembrie 2026/);
  assert.match(p.facts, /Adoptată de Guvern pe: 4 decembrie 2026/);
  assert.match(p.noMemo, /preambulul ordonanței/);
  assert.equal(ougPromptParts(bill, { hasMemo: true }).noMemo, null);
  // Întrebarea nouă și câmpurile ei: subiectul, actele fără legătură (și când titlul le numește) și fraza „ce face”.
  assert.match(p.extraRules, /SCHIMBĂRI FĂRĂ LEGĂTURĂ CU SUBIECTUL/);
  assert.match(p.extraRules, /numirea în titlu nu face o schimbare să țină de subiect/);
  assert.match(p.extraRules, /"ceFace"/);
  assert.match(p.extraFields, /"unrelatedChanges"/);
  assert.match(p.extraFields, /"mainSubject"/);
});

test('consensul unei ordonanțe: fraza lui Claude, actele numite de două modele, citatele verificate', () => {
  const text = 'se indexează cu rata inflației de 7,3% impozitul pe clădiri';
  const council = {
    claude: { status: 'ok', ceFace: 'Indexează impozitele locale cu 7,3% și schimbă reguli din sănătate', unrelatedChanges: { mainSubject: 'sănătate', items: [{ ...codFiscal, quote: 'cu rata inflației de 7,3%' }] } },
    agy: { status: 'ok', ceFace: 'Altă frază', unrelatedChanges: { mainSubject: 'sănătatea', items: [{ act: 'Legea 227/2015 (Codul fiscal)', what: 'impozite locale', quote: 'citat inventat de model' }] } },
    codex: { status: 'error', error: 'limită de utilizare' },
  };
  const r = ougConsensus(council, (q) => (q && text.includes(q) ? q : null));
  assert.equal(r.ceFace, 'Indexează impozitele locale cu 7,3% și schimbă reguli din sănătate');
  assert.deepEqual(r.unrelated.answered, ['agy', 'claude']);
  assert.equal(r.unrelated.items.length, 1);
  assert.equal(r.unrelated.items[0].actSlug, 'lege-227-2015');
  assert.equal(r.unrelated.items[0].quote, 'cu rata inflației de 7,3%');
  // Răspunsul fiecărui model rămâne curățat în analiză: citatul inventat dispare.
  assert.equal(council.agy.unrelatedChanges.items[0].quote, null);
});

test('textele modelelor se scurtează la sfârșitul unei fraze sau al unui cuvânt, nu în mijloc', () => {
  const two = 'Mută intrarea în vigoare a legii pe 1 decembrie 2026. Bonusurile se aplică și pentru decembrie, iar plata se face în 2028.';
  assert.equal(prose(two, 80), 'Mută intrarea în vigoare a legii pe 1 decembrie 2026.');
  assert.equal(prose('Le aprobă ordonatorul principal de credite, prin ordin al ministrului', 50), 'Le aprobă ordonatorul principal de credite, prin…');
  assert.equal(prose('scurt', 50), 'scurt');
  assert.equal(prose('null', 50), null);
  // „nr.”, „art.”, „alin.” nu sunt sfârșit de frază.
  const cite = 'Repartizarea gazelor pentru termoficare (OUG nr. 12/2026), cu modificarea art. 3 alin. (2) din lege și alte reguli';
  assert.equal(prose(cite, 100), 'Repartizarea gazelor pentru termoficare (OUG nr. 12/2026), cu modificarea art. 3 alin. (2) din lege…');
  assert.equal(prose('Se aplică din 2027; amenzile cresc la 100.000 lei pentru cine nu raportează la timp datele cerute.', 28), 'Se aplică din 2027.');
  // Numele unui act: doar la cuvânt întreg.
  assert.equal(words('Legea nr. 164/2026 privind instituirea unui mecanism de recompensare a performanței', 50), 'Legea nr. 164/2026 privind instituirea unui…');
});

test('nota de fundamentare din .docx: cuvintele tăiate de Word se lipesc la loc', () => {
  const xml = '<w:p><w:r><w:t>Titlul act</w:t></w:r><w:r><w:t>ului normativ</w:t></w:r></w:p><w:p><w:r><w:t>Ordonan&#539;a</w:t></w:r></w:p>';
  assert.equal(docxXmlText(xml), 'Titlul actului normativ\nOrdonanța');
});

// Rânduri din exportul bibliotecii actelor (generația 47, 21 decembrie 2026), scurtate la câmpurile folosite.
const libOug = (number, act_date, title, mo, more = {}) => ({ slug: `oug-${number}-${act_date.slice(0, 4)}`, kind: 'oug', number, year: Number(act_date.slice(0, 4)), act_date, title, mo, in_force_from: mo?.date ?? null, status: 'necunoscut', portal_ids: [1], ...more });

test('biblioteca actelor: OUG nr. 54 și 59/2026, pe care portalul nu le-a dat pe 21 decembrie, intră în listă', () => {
  const known = { slug: 'oug-53-2026', n: 53, year: 2026, date: '2026-12-14', title: 'pentru modificarea și completarea unor acte normative în domeniul agricol', mo: { number: 1026, bis: false, date: '2026-12-15' }, inForce: '2026-12-15', portalId: 317238, nf: 'https://gov.ro/x' };
  const items = [{ ...known }];
  const r = mergeLibrary(items, [
    libOug('53', '2026-12-14', 'alt titlu', { number: 1, bis: false, date: '2026-12-15' }),
    libOug('54', '2026-12-18', 'privind unele măsuri fiscal-bugetare, prorogarea unor termene și modificarea și completarea unor acte normative', { number: 1038, bis: false, date: '2026-12-19' }, { portal_ids: [317336] }),
    libOug('59', '2026-12-18', 'privind unele măsuri în domeniul pensiilor', { number: 1040, bis: false, date: '2026-12-19' }, { portal_ids: [317344] }),
  ]);
  assert.deepEqual(r, { added: ['oug-54-2026', 'oug-59-2026'], filled: 0 });
  assert.deepEqual(items[0], known, 'ce a venit de la portal rămâne');
  assert.deepEqual(items[1], {
    slug: 'oug-54-2026', n: 54, year: 2026, date: '2026-12-18',
    title: 'privind unele măsuri fiscal-bugetare, prorogarea unor termene și modificarea și completarea unor acte normative',
    mo: { number: 1038, bis: false, date: '2026-12-19' }, inForce: '2026-12-19', portalId: 317336,
  });
});

test('biblioteca actelor: completează rândurile goale, fără Monitorul altui act și fără preambul în loc de titlu', () => {
  const items = [{ slug: 'oug-20-2017', n: 20, year: 2017, date: '2017-03-08', title: '', mo: null, inForce: '2017-03-10', portalId: 186976 }];
  const r = mergeLibrary(items, [
    libOug('20', '2017-03-08', 'pentru completarea art. 44 din Ordonanța de urgență a Guvernului nr. 105/2001 privind frontiera de stat a României', { number: 173, bis: false, date: '2017-03-10' }),
    // OUG nr. 8/2013 are în export Monitorul din 9 aprilie 2015, al legii care a aprobat-o.
    libOug('8', '2013-02-19', 'privind examinarea medicală și psihologică a personalului cu atribuții în siguranța transporturilor', { number: 242, bis: false, date: '2015-04-09' }, { in_force_from: '2013-02-28' }),
    libOug('46', '1997-08-12', 'În baza prevederilor art. 114 alin. (4) din Constituția României', { number: 189, bis: false, date: '1997-08-12' }),
    // Numărul e luat de alt document în bibliotecă, deci pagina actului are alt slug.
    libOug('7', '2024-02-08', 'Întrucât sprijinirea domeniului agriculturii', { number: 118, bis: false, date: '2024-02-09' }, { slug: 'oug-7-2024-278935' }),
  ]);
  assert.equal(r.filled, 1);
  assert.match(items[0].title, /^pentru completarea art\. 44/);
  assert.equal(items[0].mo.number, 173);
  const by = Object.fromEntries(items.map((x) => [x.slug, x]));
  assert.equal(by['oug-8-2013'].mo, null);
  assert.equal(by['oug-8-2013'].inForce, '2013-02-28');
  assert.equal(by['oug-46-1997'].title, '');
  assert.equal(by['oug-7-2024'].acte, 'oug-7-2024-278935');
  assert.equal('acte' in by['oug-8-2013'], false);
});

test('legile care resping ordonanțe: OUG nr. 13/2017 și 159/2022, nu și cele care doar pomenesc o respingere', () => {
  const law = (number, year, title, from) => ({ slug: `lege-${number}-${year}`, kind: 'lege', number, year, title, in_force_from: from });
  const r = rejectedOugs([
    law('8', 2017, 'privind respingerea Ordonanței de urgență a Guvernului nr. 13/2017 pentru modificarea și completarea Legii nr. 286/2009 privind Codul penal', '2017-02-27'),
    law('326', 2024, 'privind respingerea Ordonanței de urgență a Guvernului nr. 159/2022 pentru modificarea și completarea art. 84 din Legea educației naționale nr. 1/2011', '2024-12-26'),
    law('61', 2017, 'pentru respingerea Ordonanței de urgență a Guvernului nr. 46/2014 pentru modificarea și completarea Legii nr. 571/2003 privind Codul fiscal', '2017-04-17'),
    // Titlul ordonanței respinse numește o lege care a aprobat alta: OUG nr. 38/2005 n-a fost respinsă.
    law('311', 2006, 'privind respingerea Ordonanței de urgență a Guvernului nr. 160/2005 pentru prorogarea termenului de intrare în vigoare a Legii nr. 327/2005 privind aprobarea Ordonanței de urgență a Guvernului nr. 38/2005', '2006-07-20'),
    law('179', 2010, 'privind respingerea Ordonanței Guvernului nr. 25/2008 pentru modificarea și completarea Ordonanței de urgență a Guvernului nr. 196/2005 privind Fondul pentru mediu', '2010-10-15'),
    law('67', 2015, 'pentru aprobarea Ordonanței de urgență a Guvernului nr. 8/2013 privind examinarea medicală', '2015-04-12'),
  ]);
  assert.deepEqual([...r.keys()].sort(), ['oug-13-2017', 'oug-159-2022', 'oug-160-2005', 'oug-46-2014']);
  assert.deepEqual(r.get('oug-159-2022'), { slug: 'lege-326-2024', cite: 'Legea nr. 326/2024', from: '2024-12-26' });
});
