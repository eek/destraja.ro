import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { ATTENTION_MIN, attentionPoints, forPage, ministryItem, newsOrder, previousWorkday, rankToday } = await import('../../src/lib/azi.ts');
const { chamberItem, chamberStep, ougItem, senateItem, senateStep } = await import('../../src/lib/azi-data.ts');
const { closingSoon, openDeadlines } = await import('../../src/lib/termene.ts');

// Joi, 26 noiembrie 2026; ultima actualizare de dinainte: miercuri, 25.
const TODAY = '2026-11-26';
const none = { press: 0, positions: 0, opinions: 0 };
const item = (key, over = {}) => ({
  key,
  chamber: 'senat',
  href: `/legi/${key}`,
  numar: key.toUpperCase(),
  title: `Proiectul ${key}`,
  level: 'yellow',
  score: 5,
  events: [],
  deadlines: [],
  attention: none,
  ...over,
});
const ev = (kind, date, weight = 70, text = kind) => ({ kind, date, text, weight });
const dl = (date, kind = 'consultare-senat') => ({ kind, date, href: '#' });
const order = (items, today = TODAY) => rankToday(items, today).map((i) => i.key);
// Un pas vechi și mărunt: ține proiectul în listă fără să-i schimbe treapta.
const old = ev('etapa', '2026-11-20', 45);

test('ziua lucrătoare de dinainte sare peste weekend', () => {
  assert.equal(previousWorkday('2026-11-26'), '2026-11-25');
  assert.equal(previousWorkday('2026-11-30'), '2026-11-27'); // luni → vineri
  assert.equal(previousWorkday('2026-11-29'), '2026-11-27'); // duminică → vineri
});

test('un proiect nou cu risc ridicat și unul roșu care se închide mâine trec înaintea celui din presă', () => {
  const items = [
    item('inchide', { level: 'red', score: 8, events: [old], deadlines: [dl('2026-11-27')] }),
    item('presa', { attention: { press: 2, positions: 0, opinions: 0 }, events: [ev('presa', '2026-11-24', 10)] }),
    // Analizat azi, cu un termen peste o lună: stătea ultimul într-o listă după termen.
    item('nou-rosu', { level: 'red', score: 7.7, events: [ev('nou', TODAY)], deadlines: [dl('2026-12-24')] }),
  ];
  assert.deepEqual(order(items), ['nou-rosu', 'inchide', 'presa']);
});

test('treptele: acum (nou și roșu, sau roșu ori galben care se închide), atenție, verde care se închide, restul', () => {
  const items = [
    item('rest-verde', { level: 'green', score: 2, events: [ev('etapa', '2026-11-20', 45)] }),
    item('termen-verde', { level: 'green', score: 3, events: [old], deadlines: [dl('2026-11-28')] }),
    item('termen-galben', { score: 4, events: [old], deadlines: [dl('2026-11-29')] }),
    item('termen-galben-departe', { score: 6, events: [old], deadlines: [dl('2026-11-30')] }),
    item('atentie', { level: 'green', score: 1.5, attention: { press: 1, positions: 0, opinions: 0 }, events: [ev('presa', '2026-11-25', 10)] }),
    item('nou-rosu', { level: 'red', score: 7, events: [ev('etapa', '2026-11-25', 90)] }),
    item('rest-rosu-vechi', { level: 'red', score: 9, events: [ev('etapa', '2026-11-21', 90)] }),
  ];
  const r = rankToday(items, TODAY);
  assert.deepEqual(
    r.map((i) => [i.key, i.tier]),
    [
      ['nou-rosu', 1],
      ['termen-galben', 1],
      ['atentie', 2],
      ['termen-verde', 3],
      ['rest-rosu-vechi', 4],
      ['termen-galben-departe', 4],
      ['rest-verde', 4],
    ],
  );
});

test('„nou” se socotește față de ziua datelor, nu față de ziua cititorului', () => {
  // Marți, 22 decembrie, înainte de actualizare: datele sunt de luni, iar B731 intrase vineri, 18 decembrie.
  const b731 = item('b731', { level: 'red', score: 7.5, events: [ev('nou', '2026-12-18')] });
  assert.equal(rankToday([b731], '2026-12-22', '2026-12-21')[0].fresh, true);
  assert.equal(rankToday([b731], '2026-12-22', '2026-12-22')[0].fresh, false);
  // Rândul arată pasul cel mai important; eticheta „nou” e a lui, nu a altui pas.
  const [adopted] = rankToday([item('p', { events: [ev('etapa', '2026-12-16', 90), ev('analiza', '2026-12-21', 55)] })], '2026-12-22', '2026-12-21');
  assert.deepEqual([adopted.fresh, adopted.main.date, adopted.main.fresh], [true, '2026-12-16', false]);
});

test('„nou” înseamnă de la ultima actualizare; presa singură nu face un proiect nou', () => {
  const items = [
    item('ieri', { level: 'red', events: [ev('analiza', '2026-11-25', 55)] }),
    item('alaltaieri', { level: 'red', events: [ev('nou', '2026-11-24')] }),
    item('doar-presa', { level: 'red', events: [ev('presa', TODAY, 10)] }),
  ];
  const r = Object.fromEntries(rankToday(items, TODAY).map((i) => [i.key, [i.fresh, i.tier]]));
  assert.deepEqual(r, { ieri: [true, 1], alaltaieri: [false, 4], 'doar-presa': [false, 4] });
  // Lunea, vinerea e încă „de la ultima actualizare”.
  assert.equal(rankToday([item('vineri', { level: 'red', events: [ev('nou', '2026-11-27')] })], '2026-11-30')[0].tier, 1);
});

test('în treapta atenției ordinea e după puncte, apoi după scor', () => {
  assert.equal(attentionPoints({ press: 2, positions: 1, opinions: 4 }), 2 * 3 + 3 + 4);
  const items = [
    item('o-opinie', { attention: { press: 0, positions: 0, opinions: ATTENTION_MIN - 1 }, events: [ev('etapa', '2026-11-20', 45)] }),
    item('doua-articole', { score: 3, attention: { press: 2, positions: 0, opinions: 0 }, events: [ev('presa', TODAY, 10)] }),
    item('organizatie', { score: 6, attention: { press: 0, positions: 1, opinions: 2 }, events: [ev('etapa', '2026-11-22', 45)] }),
    item('un-articol', { score: 7, attention: { press: 1, positions: 0, opinions: 0 }, events: [ev('presa', TODAY, 10)] }),
  ];
  assert.deepEqual(order(items), ['doua-articole', 'organizatie', 'un-articol', 'o-opinie']);
});

test('termenele verzi: după zilele rămase, apoi după scor', () => {
  const items = [
    item('poimaine', { level: 'green', score: 3, events: [old], deadlines: [dl('2026-11-28')] }),
    item('maine-mic', { level: 'green', score: 2, events: [old], deadlines: [dl('2026-11-27')] }),
    item('maine-mare', { level: 'green', score: 3.5, events: [old], deadlines: [dl('2026-11-27', 'amendamente')] }),
    item('trecut', { level: 'green', score: 1, events: [old], deadlines: [dl('2026-11-25')] }),
  ];
  assert.deepEqual(order(items), ['maine-mare', 'maine-mic', 'poimaine', 'trecut']);
});

test('un termen singur nu e o noutate, iar un proiect fără analiză nu intră în listă', () => {
  // Pe 22 decembrie, 12 din cele 51 de „noutăți ale săptămânii” nu aveau niciun pas: erau doar termene apropiate.
  const items = [item('termen', { level: 'red', score: 8, deadlines: [dl('2026-11-27')] }), item('neanalizat', { level: null, score: null, events: [ev('etapa', TODAY, 90)] })];
  assert.deepEqual(order(items), []);
});

test('treapta 1: roșu cu consultarea deschisă (nou, apoi care se închide), alt roșu, apoi galben', () => {
  // Ca pe 26 noiembrie: B660 nou în consultare, B597 roșu care se închide mâine, B604 roșu adoptat ieri (fără consultare),
  // Pl-x 765 roșu nou la Cameră (doar amendamente), B602 galben care se închide mâine.
  const items = [
    item('b604', { level: 'red', score: 7.7, events: [ev('etapa', '2026-11-25', 90)] }),
    item('plx765', { chamber: 'camera', level: 'red', score: 7.7, events: [ev('nou', '2026-11-25')], deadlines: [dl('2026-12-07', 'amendamente')] }),
    item('b602', { score: 4.3, attention: { press: 0, positions: 0, opinions: 3 }, events: [old], deadlines: [dl('2026-11-27')] }),
    item('b597', { level: 'red', score: 7.3, attention: { press: 0, positions: 0, opinions: 3 }, events: [old], deadlines: [dl('2026-11-27')] }),
    item('b660', { level: 'red', score: 7.7, events: [ev('nou', TODAY)], deadlines: [dl('2026-12-24')] }),
    item('galben-amendamente', { chamber: 'camera', score: 6, events: [old], deadlines: [dl('2026-11-28', 'amendamente')] }),
  ];
  const r = rankToday(items, TODAY);
  assert.deepEqual(
    r.map((i) => [i.key, i.tier, i.group]),
    [
      ['b660', 1, 0],
      ['b597', 1, 0],
      ['b604', 1, 1],
      ['plx765', 1, 1],
      ['b602', 1, 2],
      ['galben-amendamente', 1, 3],
    ],
  );
  // Un galben care se închide în 4 zile rămâne în treptele obișnuite.
  assert.equal(rankToday([item('g', { score: 6, events: [old], deadlines: [dl('2026-11-30')] })], TODAY)[0].tier, 4);
});

test('pașii mai vechi de o săptămână nu mai țin proiectul în listă', () => {
  assert.deepEqual(order([item('vechi', { level: 'red', events: [ev('etapa', '2026-11-18', 90)] })]), []);
  assert.deepEqual(order([item('sapte-zile', { events: [ev('etapa', '2026-11-19', 90)] })]), ['sapte-zile']);
});

test('rândul afișat: pasul cel mai important; termenul apropiat stă separat', () => {
  const [a] = rankToday([item('a', { events: [ev('etapa', '2026-11-25', 45, 'Raport'), ev('etapa', '2026-11-24', 90, 'Adoptat de Senat')] })], TODAY);
  assert.equal(a.main.text, 'Adoptat de Senat');
  const [b] = rankToday([item('b', { attention: { press: 1, positions: 0, opinions: 0 }, events: [ev('presa', TODAY, 10)], deadlines: [dl('2026-11-27')] })], TODAY);
  assert.deepEqual([b.main.kind, b.next.days], ['presa', 1]);
  const [c] = rankToday([item('c', { level: 'red', events: [ev('nou', TODAY, 70, 'Intrat în consultare')], deadlines: [dl('2026-11-27')] })], TODAY);
  assert.equal(c.main.text, 'Intrat în consultare');
});

test('forPage păstrează noutățile săptămânii și toate termenele deschise; pașii vechi rămân pe dinafară', () => {
  const far = item('termen-departe', { level: 'red', score: 9, deadlines: [dl('2026-12-30')] });
  const quiet = item('vechi', { events: [ev('etapa', '2026-11-15', 90)] });
  const mixed = item('pasi', { events: [ev('etapa', '2026-11-15', 90), ev('nou', '2026-11-24')] });
  const unread = item('fara-analiza', { level: null, score: null, events: [ev('etapa', '2026-11-25', 45)] });
  const kept = forPage([far, quiet, mixed, unread], TODAY);
  assert.deepEqual(kept.map((i) => i.key), ['termen-departe', 'pasi']);
  assert.deepEqual(kept[1].events.map((e) => e.date), ['2026-11-24']);
});

// ─── Un proiect al Senatului ajuns la Cameră (22 decembrie 2026) ─────────────────────────────────────────────────

const analysis = (level, score) => ({ updatedAt: '2026-10-03T08:00:00Z', consensus: { plainTitle: 'Titlu', riskLevel: level, riskScore: score } });
const senate = (id, registered, deadline, over = {}) => ({
  id,
  slug: id.toLowerCase().replace('/', '-'),
  consultationDeadline: deadline,
  timeline: [{ date: registered, action: `Înregistrat la Senat pentru dezbatere cu nr.${id.split('/')[0].toLowerCase()}` }],
  publicOpinions: [],
  analysis: analysis('yellow', 5),
  ...over,
});
const sheet = (numar, inregistrat, fisa, stadiu = 'la comisii') => ({
  row: { slug: numar.toLowerCase().replace('-x ', 'x-').replace('/', '-'), numar, inregistrat, stadiu, titlu: 'Propunere legislativă pentru modificarea Legii nr. 1/2011' },
  bill: { fisa: { cameraDecizionala: 'Camera Deputaților', urgenta: 'nu', stadiu, initiatori: [], timeline: [], ...fisa } },
});
const NOW = '2026-12-22';
const senateRow = (b, s) => senateItem(b, undefined, '2026-12-08', '2026-12-15', NOW, s);

test('termenele de la Cameră ale unui proiect venit de la Senat apar, spre pagina lui de la Senat', () => {
  // B522/2026, adoptat de Senat pe 14 decembrie: /termene nu-i arăta amendamentele deschise până pe 28.
  const b522 = senateRow(
    senate('B522/2026', '14-09-2026', '22-10-2026', { leftListAt: '2026-10-23' }),
    sheet('PL-x 815/2026', '2026-12-16', {
      comisii: { raport: [], aviz: [], termenAmendamente: '2026-12-28', termenRaport: '2027-02-04' },
      timeline: [
        { camera: 'Senat', data: '14.12.2026', actiune: 'adoptat de Senat' },
        { camera: 'Camera Deputatilor', data: '16.12.2026', actiune: 'primit de la Senat' },
      ],
    }),
  );
  assert.deepEqual(openDeadlines([b522], NOW).map((d) => [d.kind, d.date, d.href, d.item.numar]), [['amendamente', '2026-12-28', '/legi/b522-2026', 'B522/2026 (PL-x 815/2026)']]);
  assert.equal(b522.chamber, 'camera');
  // Pașii Senatului de pe fișa Camerei nu se dublează.
  assert.deepEqual(b522.events.map((e) => e.text), ['A ajuns la Cameră, de la Senat']);
});

test('Camera e prima sesizată: și consultarea publică, și amendamentele', () => {
  const b548 = senateRow(
    senate('B548/2026', '01-10-2026', '06-11-2026', { leftListAt: '2026-11-07' }),
    sheet('Pl-x 805/2026', '2026-12-16', { consultare: { termen: '2027-01-20', propuneri: 0, formular: null }, comisii: { raport: [], aviz: [], termenAmendamente: '2026-12-28', termenRaport: null } }),
  );
  assert.deepEqual(openDeadlines([b548], NOW).map((d) => [d.kind, d.date]), [['amendamente', '2026-12-28'], ['consultare-camera', '2027-01-20']]);
});

test('dat de Cameră Senatului: termenul de la Senat, pe rândul Camerei cât fișa de la Senat n-are pagină', () => {
  // Pl-x 721/2026 → B668/2026, în consultare la Senat până pe 26 decembrie.
  const s = sheet('Pl-x 721/2026', '2026-11-04', { stadiu: 'procedura legislativa încetata' }, 'procedura legislativa încetata');
  const senat = { id: 'B668/2026', path: null, stage: 'înregistrat la Senat pt. dezbatere', consultationDeadline: '2026-12-26', last: '2026-12-15' };
  const open = (path) => openDeadlines([chamberItem({ ...s, bill: { ...s.bill, urmare: { on: '2026-11-25', senat: { ...senat, path }, camera: null } } }, null, undefined, '2026-12-08', '2026-12-15', NOW, [])], NOW);
  assert.deepEqual(open(null).map((d) => [d.kind, d.date, d.href, d.item.numar, d.item.chamber]), [['consultare-senat', '2026-12-26', '/camera/plx-721-2026#consultare', 'Pl-x 721/2026 (B668/2026)', 'senat']]);
  assert.deepEqual(open('/legi/b668-2026'), [], 'are rândul ei, din lista Senatului');
});

test('o fișă a Camerei mai veche decât proiectul de la Senat e a altui proiect', () => {
  // Pl-x 182/2026 (ordinul de protecție), din martie, legat greșit de B549/2026 (pensii), din octombrie.
  const b549 = senateRow(senate('B549/2026', '05-10-2026', '06-11-2026'), sheet('Pl-x 182/2026', '2026-03-11', { comisii: { raport: [], aviz: [], termenAmendamente: '2026-12-28', termenRaport: null } }));
  assert.equal(b549.numar, 'B549/2026');
  assert.equal(b549.chamber, 'senat');
  assert.deepEqual(openDeadlines([b549], NOW), []);
});

test('un proiect al Camerei fără analiză apare între termene, după cele cu scor din aceeași zi, dar nu la noutăți', () => {
  const s = sheet('Pl-x 830/2026', '2026-12-18', { comisii: { raport: [], aviz: [], termenAmendamente: '2026-12-28', termenRaport: null } });
  const row = chamberItem(s, null, undefined, '2026-12-08', '2026-12-15', NOW, []);
  const scored = item('verde', { level: 'green', score: 1, deadlines: [dl('2026-12-28')] });
  const open = openDeadlines([row, scored], NOW);
  assert.deepEqual(open.map((d) => d.item.key), ['verde', 'plx-830-2026']);
  assert.deepEqual([open[1].item.level, open[1].item.score, open[1].item.title], [null, null, s.row.titlu]);
  assert.deepEqual(closingSoon(open, 7).map((d) => d.item.key), ['verde']);
});

test('„Se închide curând”: riscul cel mai mare întâi, din orice instituție, câte un rând pe proiect', () => {
  // 22 decembrie: ordonanța „Austeritate pe 2027” (8,5, Ministerul Finanțelor) era ultimul rând din lista ministerelor.
  const open = openDeadlines(
    [
      item('b654', { level: 'red', score: 7.3, deadlines: [dl('2026-12-23')] }),
      item('b660', { level: 'red', score: 7.7, deadlines: [dl('2026-12-24')] }),
      item('guv-mf', { chamber: 'guvern', level: 'red', score: 8.5, deadlines: [dl('2026-12-25', 'consultare-minister')] }),
      item('plx-1', { chamber: 'camera', level: 'red', score: 9, deadlines: [dl('2026-12-22', 'amendamente')] }),
      item('plx-2', { chamber: 'camera', score: 5, deadlines: [dl('2026-12-23', 'amendamente'), dl('2026-12-23', 'consultare-camera')] }),
      item('departe', { level: 'red', score: 9, deadlines: [dl('2027-01-10')] }),
    ],
    NOW,
  );
  assert.deepEqual(closingSoon(open, 3).map((d) => `${d.item.key} ${d.kind}`), [
    'guv-mf consultare-minister',
    'b660 consultare-senat',
    'b654 consultare-senat',
    'plx-1 amendamente',
    'plx-2 consultare-camera',
    // Celelalte vin după, ca lista să nu rămână goală de sărbători.
    'departe consultare-senat',
  ]);
});

test('„Se închide curând” într-o zi fără termene apropiate: cele care se închid primele, oricare ar fi riscul', () => {
  const open = openDeadlines([item('b1', { level: 'red', score: 9, deadlines: [dl('2027-01-15')] }), item('b2', { level: 'green', score: 2, deadlines: [dl('2027-01-08')] })], '2027-01-02');
  assert.deepEqual(closingSoon(open, 3).map((d) => d.item.key), ['b2', 'b1']);
});

test('proiectul unui minister intră între termene cu felul actului și ministerul', () => {
  // Proiectul de OUG despre Banca de dezvoltare (BID), în consultare până pe 26 decembrie 2026.
  const row = { slug: 'guv-mf-20261216-adb298', institutie: 'Ministerul Finanțelor', tip: 'OUG', titlu: 'Ordonanță', publicat: '2026-12-16', termen: '2026-12-26', deschis: true, act: null, risk: { level: 'yellow', score: 6.5, plainTitle: 'Banca de dezvoltare a statului' } };
  const [d] = openDeadlines([ministryItem(row)], NOW);
  assert.deepEqual([d.kind, d.days, d.href, d.item.numar], ['consultare-minister', 4, '/guvern/guv-mf-20261216-adb298', 'Ordonanță de urgență, Ministerul Finanțelor']);
});

test('o ordonanță de urgență e nouă în ziua analizei, nu în cea a publicării', () => {
  // OUG 51/2026: publicată vineri, 11 decembrie, analizată luni, 14.
  const oug51 = { slug: 'oug-51-2026', n: 51, year: 2026, inForce: '2026-12-11', mo: { number: 1012, bis: false, date: '2026-12-11' } };
  const a = { updatedAt: '2026-12-14T08:24:52.707Z', consensus: { plainTitle: 'Titlu', riskLevel: 'green', riskScore: 2.7 } };
  const [r] = rankToday([ougItem(oug51, a, '2026-12-01')], '2026-12-15', '2026-12-15');
  assert.deepEqual([r.numar, r.main.text, r.main.date, r.main.fresh], ['OUG nr. 51/2026', 'Ordonanță de urgență în vigoare din 11 decembrie', '2026-12-14', true]);
});

test('ordinea noutăților: risc ridicat și ordonanțe, restul noutăților, analizele proiectelor vechi, restul săptămânii, presa', () => {
  const press = { attention: { press: 3, positions: 0, opinions: 0 } };
  const ranked = rankToday(
    [
      item('presa', { ...press, events: [ev('presa', '2026-12-21', 10)] }),
      item('saptamana', { ...press, events: [ev('etapa', '2026-12-17', 90)] }),
      item('plx-179-2022', { level: 'red', score: 7.7, events: [ev('analiza', NOW, 55)] }),
      item('b739', { ...press, level: 'green', score: 2.3, events: [ev('nou', '2026-12-21')] }),
      item('oug-52-2026', { chamber: 'guvern', score: 6, events: [ev('nou', '2026-12-21')] }),
      item('b731', { level: 'red', score: 7.5, events: [ev('nou', '2026-12-21')] }),
    ],
    NOW,
  );
  assert.deepEqual(newsOrder(ranked).map((p) => p.key), ['b731', 'oug-52-2026', 'b739', 'plx-179-2022', 'saptamana', 'presa']);
});

test('fișa Senatului: adoptat, trimis la Cameră, rapoarte; restul nu e o etapă', () => {
  assert.deepEqual(senateStep('adoptat de Senat rezultat vot pentru= 82 contra=0 abțineri=1 forma adoptată de Senat'), { text: 'Adoptat de Senat: 82 pentru, 0 contra', weight: 90 });
  assert.equal(senateStep('plenul Senatului a aprobat trimiterea inițiativei legislative la Camera Deputaţilor, ca primă Cameră sesizată')?.weight, 80);
  assert.equal(
    senateStep('Comisia pentru administraţie publică depune raportul cu nr. 560-FAVORABIL cu amendamente raportul comisiei sesizate în fond')?.text,
    'Raport favorabil de la comisia pentru administrație publică',
  );
  assert.equal(senateStep('trimis pentru aviz la Consiliul Legislativ (termen: 03.12.2026)'), null);
});

test('fișa Camerei: vot, promulgare, lege; avizele nu sunt etape', () => {
  assert.equal(chamberStep('adoptat de Camera Deputatilor rezultat vot pentru=201, contra=12, abtineri=3, nu au votat=40')?.text, 'Adoptat de Camera Deputaților: 201 pentru, 12 contra');
  assert.equal(chamberStep('devine Legea nr.312/2026')?.text, 'A devenit Legea nr. 312/2026');
  assert.equal(chamberStep('promulgata prin Decret nr. 1040/2026')?.text, 'Promulgat prin decretul nr. 1040/2026');
  // „după votul Senatului” era fals când Camera e prima sesizată (B625/2026): Senatul doar l-a trimis.
  assert.equal(chamberStep('primit de la Senat')?.text, 'A ajuns la Cameră, de la Senat');
  assert.equal(chamberStep('trimitere la Presedintele României pentru promulgare')?.weight, 85);
  assert.equal(chamberStep('primire aviz de la: Comisia juridică, de disciplină și imunități'), null);
  assert.equal(chamberStep('înscris pe ordinea de zi a plenului Camerei Deputatilor (sub rezerva depunerii raportului)'), null);
});
