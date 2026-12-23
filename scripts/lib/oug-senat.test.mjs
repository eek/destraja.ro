// Legea de aprobare a ordonanțelor la Senat (scripts/lib/oug-senat.mjs), pe bucăți din paginile reale ale senat.ro,
// scurtate. Fără rețea: node --test scripts/lib/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approvedOugs } from './oug.mjs';
import { approvalRoute, chamberPhrase, parseSenatSearch, parseSenatSheet, senatNowPhrase, senatStage, senatStageLabel, sheetDue } from './oug-senat.mjs';

test('titlul legii de aprobare: OUG nr. și anul, oricum scriu Senatul și Camera diacriticele', () => {
  const one = (t) => approvedOugs(t);
  // Senatul: ţ cu sedilă și ã în loc de ă; „privind aprobarea” sau „pentru aprobarea”.
  assert.deepEqual(one('Proiect de lege privind aprobarea Ordonanţei de urgenţã a Guvernului nr.44/2026 pentru modificarea și completarea unor acte normative'), [
    { slug: 'oug-44-2026', kind: 'aprobare' },
  ]);
  assert.deepEqual(one('Proiect de lege pentru aprobarea Ordonanței de urgenț&atilde; a Guvernului nr.43/2026 privind acordarea sprijinului'), [{ slug: 'oug-43-2026', kind: 'aprobare' }]);
  assert.deepEqual(one('Proiectul de lege pentru aprobarea Ordonan&#539;ei de urgen&#539;&#259; a Guvernului nr. 7/2026'), [{ slug: 'oug-7-2026', kind: 'aprobare' }]);
  // Camera: „Proiect de Lege” cu ă corect; ordinea de zi a plenului: „Legea pentru aprobarea…”.
  assert.deepEqual(one('Proiect de Lege pentru aprobarea Ordonanţei de urgenţă a Guvernului nr.93/2025 privind unele măsuri'), [{ slug: 'oug-93-2025', kind: 'aprobare' }]);
  assert.deepEqual(one('Legea pentru aprobarea Ordonanței de urgență a Guvernului nr.77/2024 privind modificarea'), [{ slug: 'oug-77-2024', kind: 'aprobare' }]);
  assert.deepEqual(one('Proiect de lege privind respingerea Ordonanţei de urgenţă a Guvernului nr. 5/2023'), [{ slug: 'oug-5-2023', kind: 'respingere' }]);
  // Listele vechi ale Senatului: fără „a Guvernului nr.”, sau cu bara dublă.
  assert.deepEqual(one('Proiect de lege pentru aprobarea Ordonanţei de urgenţă 6/1998 privind majorarea salariilor'), [{ slug: 'oug-6-1998', kind: 'aprobare' }]);
  assert.deepEqual(one('Proiect de lege pentru aprobarea Ordonanţei de urgenţã a Guvernului nr. 89//2010 privind anunţarea'), [{ slug: 'oug-89-2010', kind: 'aprobare' }]);
  // Nu e lege de aprobare: modifică o ordonanță; și o ordonanță simplă (OG) nu e de urgență.
  assert.deepEqual(one('Propunere legislativă pentru modificarea şi completarea Ordonanţei de urgenţă a Guvernului nr.80/2013'), []);
  assert.deepEqual(one('Proiect de lege pentru aprobarea Ordonanţei Guvernului nr.15/2002'), []);
});

const row = (attrs, n, numar, titlu, stadiu) =>
  `<tr${attrs}> <td>${n}</td><td align="center" width="100"> <a id="ctl00_B_Center_Lista_grdLista_ctl0${n + 1}_LinkButton1" href="javascript:__doPostBack(&#39;x&#39;,&#39;&#39;)"><font size="3">${numar}</font></a> </td><td> <div class="lista-legis-table-title-container"> <p style="font-size: 16px;"><b> ${titlu}</b></p> <div class="lista-legis-table-initiatori-container"> <div> <p>Inițiatori:</p> </div> <div style="width: 100%; height: 100px; overflow: auto;"> Guvernul României </div> </div> </div> </td><td width="100"> ${stadiu} </td> </tr>`;

test('căutarea Senatului: numărul, ordonanța și stadiul fiecărui proiect, rândurile alternante incluse', () => {
  const html = `<h4>Rezultate Cautare</h4> <div> <table cellspacing="0" rules="all" border="1" id="ctl00_B_Center_Lista_grdLista" width="100%"> <tr> <th scope="col">Nr.</th><th scope="col">Numar</th><th scope="col">Titlu</th><th scope="col">Stadiu</th> </tr>${[
    row('', 1, 'B671/2026', 'Proiect de lege privind aprobarea Ordonanţei de urgenţã a Guvernului nr.48/2026 pentru completarea Ordonanţei de urgenţă a Guvernului nr.126/2011', 'înregistrat la Senat pt. dezbatere'),
    row(' bgcolor="#DFDFDF"', 2, 'L640/2026', 'Proiect de lege privind aprobarea Ordonanţei de urgenţã a Guvernului nr.44/2026 pentru modificarea și completarea unor acte normative', 'în lucru, la comisiile permanente ale Senatului'),
    row('', 3, 'L328/2026', 'Proiect de lege privind aprobarea Ordonanţei de urgenţã a Guvernului nr.28/2026 pentru modificarea', 'A devenit Legea nr.133/13.07.2026 publicatã în M.O. nr.574/13.07.2026'),
    // Un proiect mai vechi pentru aceeași ordonanță (lista e de la cel mai nou): rămâne primul.
    row(' bgcolor="#DFDFDF"', 4, 'L12/2025', 'Proiect de lege privind aprobarea Ordonanţei de urgenţã a Guvernului nr.28/2026', 'Retras'),
    row('', 5, 'L9/2026', 'Propunere legislativă pentru modificarea Legii nr. 1/2011', 'Trimis la Cameră pentru dezbatere'),
  ].join('')} </table> </div>`;
  const rows = parseSenatSearch(html);
  assert.deepEqual(
    rows.map((r) => [r.slug, r.numar, r.stadiu]),
    [
      ['oug-48-2026', 'B671/2026', 'înregistrat la Senat pt. dezbatere'],
      ['oug-44-2026', 'L640/2026', 'în lucru, la comisiile permanente ale Senatului'],
      ['oug-28-2026', 'L328/2026', 'A devenit Legea nr.133/13.07.2026 publicată în M.O. nr.574/13.07.2026'],
    ],
  );
  assert.match(rows[1].titlu, /^Proiect de lege privind aprobarea Ordonanței de urgență a Guvernului nr\.44\/2026/);
  assert.deepEqual(parseSenatSearch('<html>fără tabel</html>'), []);
});

const sheet = ({ cdep = ' ', prima = 'Senat', stadiu = 'în lucru, la comisiile permanente ale Senatului', termen = '', rows = '' }) => `
  <table><tr> <td>Număr de înregistrare Senat:</td> <td> <a target="_blank" href='/legis/lista.aspx?nr_cls=L640&an_cls=2026'> L640/2026</a> </td> </tr>
  <tr> <td>Număr de înregistrare Camera Deputaților:</td> <td>${cdep}</td> </tr>
  <tr> <td>Prima cameră:</td> <td> ${prima} </td> </tr>
  <tr> <td>Stadiu:</td> <td> ${stadiu} </td> </tr>
  <tr> <td>Termen adoptare:</td> <td> ${termen} </td> </tr></table>
  <table>${rows}</table>`;
const tl = (date, html) => `<tr class='SE-row'> <td>${date}</td> <td> ${html} <br /> <br /> <input type="hidden" name="x" value="y" /> </td> </tr>`;

test('fișa Senatului: numerele, prima cameră, termenul de adoptare tacită, votul din plen și trimiterea la Cameră', () => {
  const inCommittee = parseSenatSheet(
    sheet({
      termen:
        'Termenul de adoptare tacită este de 30 de zile și se calculează de la data de 12.11.2026. Termenul se împlinește la data de 11.12.2026. Termenul este calculat conform art.75 alin.(2)',
      rows: [
        tl('12-11-2026', 'Înregistrat la Senat pentru dezbatere cu nr.b640 (adresa nr.E71/12/11/2026)'),
        tl('16-11-2026', 'trimis pentru raport la <a href="#">Comisia economică, industrii, servicii, turism și antreprenoriat</a> (TERMEN: 24/11/2026)'),
      ].join(''),
    }),
  );
  assert.equal(inCommittee.numar, 'L640/2026');
  assert.equal(inCommittee.cdepNr, null);
  assert.equal(inCommittee.primaCamera, 'Senat');
  assert.equal(inCommittee.stadiu, 'în lucru, la comisiile permanente ale Senatului');
  assert.equal(inCommittee.termenTacit, '2026-12-11');
  assert.equal(inCommittee.vote, null);
  assert.deepEqual(inCommittee.timeline[1], { date: '2026-11-16', action: 'trimis pentru raport la Comisia economică, industrii, servicii, turism și antreprenoriat (TERMEN: 24/11/2026)' });

  const sent = parseSenatSheet(
    sheet({
      cdep: ' PL-x 702/2026 ',
      stadiu: 'Trimis la Cameră pentru dezbatere',
      rows: [
        tl('25-11-2026', 'înscris pe ordinea de zi a plenului Senatului'),
        tl('25-11-2026', 'adoptat de Senat <a href="#">rezultat vot</a> pentru= 85 contra=0 abţineri=1'),
        tl('26-11-2026', 'trimis la Camera Deputaţilor pentru dezbatere'),
      ].join(''),
    }),
  );
  assert.deepEqual(sent.vote, { kind: 'adoptat', tacit: false, date: '2026-11-25', pentru: 85, contra: 0, abtineri: 1 });
  assert.equal(sent.sentAt, '2026-11-26');
  assert.equal(sent.cdepNr, 'PL-x 702/2026');

  const tacit = parseSenatSheet(sheet({ stadiu: 'Trimis la Cameră pentru dezbatere', rows: tl('11-12-2026', 'adoptat tacit, conform art.75 alin.(2) din Constituţie') }));
  assert.deepEqual(tacit.vote, { kind: 'adoptat', tacit: true, date: '2026-12-11' });
  assert.equal(parseSenatSheet(sheet({ prima: 'Ședință comună', stadiu: 'înregistrat la Senat pt. dezbatere' })).primaCamera, 'Ședință comună');
  assert.equal(parseSenatSheet('<html>Pagina nu există</html>'), null);
});

test('stadiul, ca o cheie, din textul listei Senatului', () => {
  const cases = {
    'înregistrat la Senat pt. dezbatere': 'inregistrat',
    'în lucru, la comisiile permanente ale Senatului': 'comisii',
    'Comisia sesizatã în fond a depus raportul': 'raport',
    'înscris pe ordinea de zi': 'ordine_de_zi',
    'adoptat de Senat': 'adoptat',
    'respins de Senat': 'respins',
    'Trimis la Cameră pentru dezbatere': 'camera',
    'Trimis la promulgare': 'promulgare',
    'A devenit Legea nr.133/13.07.2026 publicatã în M.O. nr.574/13.07.2026': 'lege',
    'Proiect la a doua dezbatere; A devenit Legea nr.20/12.02.2010 publicatã în M.O. nr.101/12.02.2010': 'lege',
    'Respins de Camera Deputaţilor; urmează o nouă dezbatere': 'respins_cdep',
    'în reexaminare': 'reexaminare',
    'în mediere': 'mediere',
    'Retras de către iniţiator': 'retras',
    Clasat: 'retras',
  };
  for (const [stadiu, stage] of Object.entries(cases)) assert.equal(senatStage(stadiu), stage, stadiu);
});

test('ce scrie pagina: la comisii (cu termenul de adoptare tacită cât e înainte), după vot, trimisă la Cameră, lege', () => {
  const today = '2026-12-07';
  const committee = { numar: 'L640/2026', stadiu: 'în lucru, la comisiile permanente ale Senatului', sheet: { termenTacit: '2026-12-11', vote: null } };
  assert.deepEqual(senatStageLabel(committee, today), { stage: 'comisii', label: 'La comisiile Senatului', note: 'termenul de adoptare tacită: 11 decembrie 2026' });
  assert.equal(senatStageLabel(committee, '2026-12-12').note, null);
  assert.equal(senatStageLabel({ numar: 'L640/2026', stadiu: 'în lucru, la comisiile permanente ale Senatului' }, today).label, 'La comisiile Senatului');

  const sent = { numar: 'L633/2026', stadiu: 'Trimis la Cameră pentru dezbatere', sheet: { vote: { kind: 'adoptat', tacit: false, date: '2026-11-25' } } };
  assert.equal(senatStageLabel(sent, today).label, 'Adoptată de Senat pe 25 noiembrie 2026, trimisă la Cameră');
  assert.equal(senatStageLabel({ ...sent, sheet: { vote: { kind: 'respins', tacit: false, date: '2026-11-25' } } }, today).label, 'Respinsă de Senat pe 25 noiembrie 2026, trimisă la Cameră');
  assert.equal(senatStageLabel({ ...sent, sheet: { vote: { kind: 'adoptat', tacit: true, date: '2026-12-11' } } }, today).label, 'Adoptată tacit de Senat pe 11 decembrie 2026, trimisă la Cameră');
  assert.equal(senatStageLabel({ ...sent, sheet: { ...sent.sheet, cdepNr: 'PL-x 45/2025' } }, today).label, 'Adoptată de Senat pe 25 noiembrie 2026, trimisă la Cameră (PL-x 45/2025)');
  // Fără fișă citită încă: fără dată.
  assert.equal(senatStageLabel({ numar: 'L633/2026', stadiu: 'Trimis la Cameră pentru dezbatere' }, today).label, 'Adoptată de Senat, trimisă la Cameră');

  assert.deepEqual(senatStageLabel({ numar: 'L328/2026', stadiu: 'A devenit Legea nr.133/13.07.2026 publicată în M.O. nr.574/13.07.2026' }, today), {
    stage: 'lege',
    label: 'A devenit Legea nr. 133/2026',
    note: null,
    law: { n: 133, year: 2026 },
  });
  assert.equal(
    senatStageLabel({ numar: 'B608/2026', stadiu: 'înregistrat la Senat pt. dezbatere', sheet: { primaCamera: 'Ședință comună' } }, today).label,
    'Înregistrată la Senat, pentru ședința comună a Camerei și Senatului',
  );
  assert.equal(senatStageLabel({ numar: 'B671/2026', stadiu: 'înregistrat la Senat pt. dezbatere', sheet: { primaCamera: 'Senat' } }, today).label, 'Înregistrată la Senat, încă netrimisă la comisii');
});

test('fișa se citește la un proiect nou sau mișcat și săptămânal cât e la Senat, niciodată după lege', () => {
  const today = '2026-12-07';
  const open = { numar: 'L640/2026', stadiu: 'în lucru, la comisiile permanente ale Senatului' };
  assert.equal(sheetDue(open, today), true);
  const read = { ...open, sheet: { numar: 'L640/2026', listStadiu: open.stadiu, readAt: '2026-12-05T08:00:00Z' } };
  assert.equal(sheetDue(read, today), false);
  assert.equal(sheetDue({ ...read, sheet: { ...read.sheet, readAt: '2026-11-30T08:00:00Z' } }, today), true);
  assert.equal(sheetDue({ ...read, stadiu: 'Trimis la Cameră pentru dezbatere' }, today), true);
  // B → L: același proiect, prezentat în Biroul permanent.
  assert.equal(sheetDue({ ...read, numar: 'L641/2026' }, today), true);
  const sent = { numar: 'L633/2026', stadiu: 'Trimis la Cameră pentru dezbatere', sheet: { numar: 'L633/2026', listStadiu: 'Trimis la Cameră pentru dezbatere', readAt: '2026-11-01T08:00:00Z' } };
  assert.equal(sheetDue(sent, today), false);
  assert.equal(sheetDue({ numar: 'L328/2026', stadiu: 'A devenit Legea nr.133/13.07.2026 publicată în M.O. nr.574/13.07.2026' }, today), false);
});

test('unde e acum legea de aprobare: după votul primei camere, la cealaltă; legea sau o cameră singură, ca înainte', () => {
  // OUG nr. 40/2026: Camera a adoptat-o (PL-x 690/2026), Senatul a înregistrat-o (B663/2026).
  const cdep40 = { numar: 'PL-x 690/2026', stadiu: 'adoptat', stadiuData: '23.11.2026' };
  const senat40 = { numar: 'B663/2026', stadiu: 'înregistrat la Senat pt. dezbatere' };
  assert.deepEqual(approvalRoute(cdep40, senat40), { where: 'traseu', now: 'senat', before: { camera: 'camera', text: 'Adoptată de Cameră pe 23 noiembrie 2026' } });
  assert.equal(senatNowPhrase(senat40), 'înregistrată, încă netrimisă la comisii');
  // Lista Camerei spune „la Senat”; sau stadiul Camerei e vechi, dar fișa Senatului spune că prima cameră a fost Camera.
  assert.equal(approvalRoute({ ...cdep40, stadiu: 'la Senat' }, { numar: 'L35/2025', stadiu: 'în lucru, la comisiile permanente ale Senatului' }).now, 'senat');
  const stale = { numar: 'PL-x 395/2024', stadiu: 'la comisii', stadiuData: '10.09.2024' };
  const senatComisii = { numar: 'L517/2024', stadiu: 'în lucru, la comisiile permanente ale Senatului' };
  assert.deepEqual(approvalRoute(stale, senatComisii), { where: 'camera' });
  assert.deepEqual(approvalRoute(stale, { ...senatComisii, sheet: { primaCamera: 'Camera Deputaților' } }), {
    where: 'traseu',
    now: 'senat',
    before: { camera: 'camera', text: 'Adoptată de Cameră' },
  });
  // În cealaltă direcție: Senatul a votat-o și a trimis-o, Camera o are cu raport.
  const sent = { numar: 'L321/2026', stadiu: 'Trimis la Cameră pentru dezbatere', sheet: { vote: { kind: 'adoptat', tacit: false, date: '2026-06-17' } } };
  assert.deepEqual(approvalRoute({ numar: 'PL-x 429/2026', stadiu: 'raport' }, sent), { where: 'traseu', now: 'camera', before: { camera: 'senat', text: 'Adoptată de Senat pe 17 iunie 2026' } });
  assert.equal(approvalRoute({ numar: 'PL-x 429/2026', stadiu: 'raport' }, { ...sent, sheet: undefined }).before.text, 'Adoptată de Senat');
  assert.equal(
    approvalRoute({ numar: 'PL-x 1/2026', stadiu: 'la comisii' }, { ...sent, sheet: { vote: { kind: 'adoptat', tacit: true, date: '2026-02-01' } } }).before.text,
    'Adoptată tacit de Senat pe 1 februarie 2026',
  );
  // Lege, promulgare: rândul Camerei, ca până acum. O cameră singură: aceea.
  assert.deepEqual(approvalRoute({ numar: 'PL-x 466/2026', stadiu: 'Lege 163/2026' }, { numar: 'L308/2026', stadiu: 'A devenit Legea nr.163/05.08.2026' }), { where: 'camera' });
  assert.deepEqual(approvalRoute({ numar: 'PL-x 428/2026', stadiu: 'sesizare de' }, { numar: 'L290/2026', stadiu: 'Trimis la promulgare' }), { where: 'camera' });
  // Camera a dat-o Senatului, ca primă cameră: procedura e „încetată” doar la ea. Odată plecată și de la Senat, nu mai știm.
  assert.deepEqual(approvalRoute({ numar: 'PL-x 1/2026', stadiu: 'procedura legislativa încetata' }, senatComisii), { where: 'senat' });
  assert.deepEqual(approvalRoute({ numar: 'PL-x 1/2026', stadiu: 'procedura legislativa încetata' }, sent), { where: 'camera' });
  assert.deepEqual(approvalRoute(null, senat40), { where: 'senat' });
  // Fără rândul Camerei (ani vechi), dar cu numărul PL-x din fișa Senatului: tot pe traseu.
  assert.deepEqual(approvalRoute(null, { ...senatComisii, sheet: { primaCamera: 'Camera Deputaților', cdepNr: 'PL-x 395/2024' } }), {
    where: 'traseu',
    now: 'senat',
    before: { camera: 'camera', text: 'Adoptată de Cameră', numar: 'PL-x 395/2024' },
  });
  assert.deepEqual(approvalRoute(cdep40, null), { where: 'camera' });
  assert.equal(approvalRoute(null, null), null);
});

test('stadiul de la Cameră, după „acum la Cameră (PL-x …), ”', () => {
  assert.equal(chamberPhrase('la comisii'), 'la comisii');
  assert.equal(chamberPhrase('raport'), 'cu raportul comisiilor');
  assert.equal(chamberPhrase('pe ordinea de zi'), 'pe ordinea de zi');
  assert.equal(chamberPhrase('retrimis'), 'retrimisă la comisii');
  assert.equal(chamberPhrase('sesizare de'), 'cu sesizare de neconstituționalitate');
  assert.equal(chamberPhrase('-'), null);
  assert.equal(chamberPhrase('aviz/'), 'aviz/');
});
