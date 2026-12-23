// Legătura Senat–Cameră (senat-link.mjs), pe cazurile care au ajuns greșit pe site în toamna lui 2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import { senatNumber } from './senat-votes.mjs';
import { afterHandover, chamberSheetProblem, linkSheet, otherSenatBill, sameBillTitle, senatIndex, stageAfterHandover } from './senat-link.mjs';

const bill = (id, senatNr, registered, officialTitle) => ({ id, slug: id.toLowerCase().replace('/', '-'), senatNr, officialTitle, timeline: [{ date: registered, action: `Înregistrat la Senat pentru dezbatere cu nr.${id.split('/')[0].toLowerCase()}` }] });
const BILLS = senatIndex([
  bill('B517/2026', 'L617/2026', '21-09-2026', 'Propunere legislativă pentru prorogarea unor termene prevăzute de Legea nr.226/2023 privind aplicarea unor tarife rutiere'),
  bill('B527/2026', 'L626/2026', '23-09-2026', 'Propunere legislativă privind instituirea zilei de 26 septembrie ca Ziua Munților Carpați'),
  bill('B528/2026', 'L627/2026', '23-09-2026', 'Propunere legislativă pentru completarea Legii nr.227/2015 privind Codul fiscal'),
  bill('B542/2026', 'L637/2026', '30-09-2026', 'Propunere legislativă pentru modificarea și completarea Ordonanței de urgență a Guvernului nr.60/2019 privind reglementarea unor măsuri'),
  bill('B549/2026', 'L646/2026', '07-10-2026', 'Propunere legislativă pentru modificarea și completarea Legii nr.360/2023 privind sistemul public de pensii'),
  bill('B552/2026', 'B552/2026', '07-10-2026', 'Propunere legislativă pentru modificarea și completarea Legii învățământului preuniversitar nr.198/2023, în vederea acordării burselor'),
  bill('B604/2026', 'L639/2026', '28-10-2026', 'Propunere legislativă pentru modificarea unor dispoziții din Legea nr.161/2003 privind unele măsuri pentru asigurarea transparenței'),
  bill('B635/2026', 'B635/2026', '16-11-2026', 'Propunere legislativă pentru completarea Legii nr.227/2015 privind Codul fiscal'),
]);
const sheet = (numarSenat, ...steps) => ({ numarSenat, timeline: steps.map(([data, actiune]) => ({ camera: 'Senat', data, actiune })) });
const link = (titlu, fisa, old, slug = 'plx-1-2026') => {
  const row = { slug, titlu, ...(old && { senat: old }) };
  return { fisa: linkSheet(row, fisa, BILLS), senat: row.senat };
};

test('Pl-x 182/2026: numărul e al lui B549/2026, dar legea e alta; legătura veche cade, iar anul numărului se corectează', () => {
  const r = link(
    'Propunere legislativă pentru modificarea și completarea Legii nr.26/2024 privind ordinul de protecție, cu modificările și completările ulterioare',
    sheet('L646/2026', ['17.11.2025', 'înaintat la Senat'], ['09.03.2026', 'respinsa de catre Senat']),
    'b549-2026',
  );
  assert.equal(r.senat, undefined);
  assert.equal(r.fisa.numarSenat, 'L646/2025');
  assert.equal(r.fisa.numarSenatFisa, 'L646/2026');
});

test('PL-x 50/2026: L639/30.12.2026, votat de Senat în februarie, e din 2025', () => {
  const r = link('Proiect de Lege privind reglementarea datoriei publice aferente împrumutului acordat de Guvernul SUA', sheet('L639/30.12.2026', ['02.02.2026', 'adoptat de Senat']));
  assert.equal(r.fisa.numarSenat, 'L639/2025');
  assert.equal(r.senat, undefined);
});

test('un număr mic dat în decembrie e al anului următor (L48/07.12.2021 la Pl-x 103/2022 e L48/2022)', () => {
  const year = (slug, numarSenat, ...steps) => senatNumber(link('Propunere legislativă', sheet(numarSenat, ...steps), null, slug).fisa.numarSenat).an;
  const decembrie = { 58: 'L13/31.12', 81: 'L8/30.12', 103: 'L48/07.12', 116: 'L49/07.12', 119: 'L65/15.12', 136: 'L79/20.12', 137: 'L81/21.12', 144: 'L66/15.12', 166: 'L82/21.12' };
  Object.assign(decembrie, { 176: 'L91/22.12', 177: 'L54/09.12', 179: 'L50/07.12', 201: 'L88/22.12', 207: 'L47/02.12', 209: 'L87/21.12', 222: 'L92/23.12', 227: 'L84/21.12' });
  for (const [nr, senat] of Object.entries(decembrie)) assert.equal(year(`plx-${nr}-2022`, `${senat}.2021`), 2022, senat);
  // Aceeași zi, dar număr mare: chiar al anului vechi. Același an cu al Camerei sau doi ani diferență: nu știm altceva.
  assert.equal(year('plx-36-2022', 'L511/19.12.2021'), 2021);
  assert.equal(year('plx-9-2021', 'L48/07.12.2021'), 2021);
  assert.equal(year('plx-9-2023', 'L48/07.12.2021'), 2021);
  assert.equal(year('plx-724-2022', 'L198/2023'), 2023);
  // PL-x 210/2022 scrie ziua lui L90/2021 (Pl-x 252/2021), dar adoptarea tacită din aprilie 2022 nu putea fi a unui proiect din 2021.
  assert.equal(year('plx-210-2022', 'L90/06.04.2021', ['11.04.2022', 'adoptat de Senat ca urmare a depasirii termenului de adoptare']), 2022);
  assert.equal(year('plx-252-2021', 'L90/06.04.2021', ['02.06.2021', 'respinsa de catre Senat']), 2021);
  // O fișă deja corectată rămâne la fel la recitirea din fișierul nostru.
  const once = link('Propunere legislativă', sheet('L48/07.12.2021'), null, 'plx-103-2022').fisa;
  assert.deepEqual([once.numarSenat, once.numarSenatFisa], ['L48/2022', 'L48/07.12.2021']);
  assert.equal(link('Propunere legislativă', once, null, 'plx-103-2022').fisa, once);
});

test('un număr mic cu data greșită rămâne al anului scris (L22/03.12.2026, votat în martie)', () => {
  const fisa = sheet('L22/03.12.2026', ['18.03.2026', 'adoptat de Senat']);
  assert.equal(link('Proiect de Lege pentru altceva', fisa).fisa, fisa);
});

test('numărul și titlul potrivite leagă proiectul, oricum ar fi scrise', () => {
  // Fișa Pl-x 804/2026 scrie 07.09.2026 în loc de 07.12.2026: votul pare dinaintea înregistrării la Senat.
  const a = link('Propunere legislativă pentru modificarea și completarea Ordonanței de urgență a Guvernului nr.60/2019 privind reglementarea unor măsuri', sheet('L637/2026', ['07.09.2026', 'respinsa de catre Senat']));
  assert.equal(a.senat, 'b542-2026');
  assert.equal(a.fisa.numarSenat, 'L637/2026');
  // Numărul B, cu data înregistrării.
  assert.equal(link('Propunere legislativă pentru modificarea și completarea Legii învățământului preuniversitar nr.198/2023, în vederea acordării burselor', sheet('B552/07.10.2026')).senat, 'b552-2026');
  // Un titlu fără niciun act citat.
  assert.equal(link('Proiect de Lege privind instituirea zilei de 26 septembrie ca ,,Ziua Munților Carpați"', sheet('L626/2026', ['23.11.2026', 'adoptat de Senat'])).senat, 'b527-2026');
});

test('două titluri: același prim act într-unul dintre ele; altă ordonanță înseamnă alt proiect', () => {
  const oug = (n) => `Proiect de Lege privind aprobarea Ordonanței de urgență a Guvernului nr.${n}/2025 pentru prorogarea unor termene`;
  assert.equal(sameBillTitle(oug(74), oug(76)), false);
  assert.equal(sameBillTitle(oug(74), oug(74)), true);
  assert.equal(
    sameBillTitle('pentru abrogarea art.LIX din Legea nr.141/2025 și modificarea art.208 din Legea nr.198/2023', 'pentru modificarea art.208 din Legea învățământului preuniversitar nr.198/2023'),
    true,
  );
  assert.equal(sameBillTitle('', ''), false);
});

test('B635/2026 nu ia fișa Pl-x 819/2026, care scrie numărul lui B528/2026', () => {
  const fisa = sheet('L627/2026');
  assert.equal(otherSenatBill(fisa, 'b635-2026', BILLS), 'b528-2026');
  assert.equal(otherSenatBill(fisa, 'b528-2026', BILLS), null);
  assert.equal(otherSenatBill(sheet(null), 'b635-2026', BILLS), null);
});

// Proiectele date de Cameră Senatului: urmarea lor la Senat sau, cu număr nou, la Cameră.
const people = (...names) => names.map((nume) => ({ nume }));
const given = (slug, titlu, over = {}) => ({ slug, titlu, inregistrat: '2026-05-13', fisa: { numarSenat: null, initiatori: people('Szabó Ödön', 'Vass Levente'), ...over.fisa }, ...(over.inregistrat && { inregistrat: over.inregistrat }) });
const atSenate = (id, registered, officialTitle, names, step = '') => ({
  id,
  slug: id.toLowerCase().replace('/', '-'),
  senatNr: id,
  officialTitle,
  initiators: names.map((name) => ({ name })),
  timeline: [{ date: registered, action: `Înregistrat la Senat pentru dezbatere cu nr.${id.split('/')[0].toLowerCase()}${step}` }],
});
const next = (...args) => {
  const { senat, camera } = afterHandover(...args);
  return [senat?.id ?? null, camera?.slug ?? null];
};
const ART220 = 'Propunere legislativă pentru modificarea și completarea art.220 din Legea învățământului preuniversitar nr.198/2023';

test('Pl-x 721/2026: Senatul scrie de la ce număr al Camerei a primit proiectul', () => {
  const b668 = atSenate('B668/2026', '26-11-2026', 'Propunere legislativă pentru modificarea şi completarea art.220 din Legea învăţământului preuniversitar nr.198/2023', ['Altcineva'], ' (adresa nr.plx721/2026/25.11.2026)');
  const b581 = atSenate('B581/2026', '26-11-2026', 'Propunere legislativă pentru modificarea art.181 din Legea învățământului preuniversitar nr.198/2023', ['Szabó Ödön', 'Vass Levente']);
  assert.deepEqual(next(given('plx-721-2026', ART220), '2026-11-25', [b581, b668], []), ['B668/2026', null]);
  assert.deepEqual(next(given('plx-72-2026', ART220), '2026-11-25', [b668], []), [null, null], 'plx721 nu e plx72');
});

test('fără numărul Camerei: același titlu, aceiași inițiatori, în următoarele zile, un singur candidat', () => {
  const same = (id, day, names = ['VASS Levente', 'Szabo Odon']) => atSenate(id, day, ART220.replace('nr.198', 'nr. 198'), names);
  const p = given('plx-721-2026', ART220);
  assert.deepEqual(next(p, '2026-11-25', [same('B668/2026', '26-11-2026')], []), ['B668/2026', null]);
  assert.deepEqual(next(p, '2026-11-25', [same('B668/2026', '26-11-2026', ['Altcineva'])], []), [null, null], 'alți inițiatori');
  assert.deepEqual(next(p, '2026-11-25', [same('B600/2026', '24-11-2026'), same('B700/2026', '10-01-2027')], []), [null, null], 'dinainte sau mult după');
  assert.deepEqual(next(p, '2026-11-25', [same('B668/2026', '26-11-2026'), same('B669/2026', '27-11-2026')], []), [null, null], 'doi candidați');
  // Pl-x 395/2026 și B556/2026: aceeași lege, alt articol, înregistrat după patru luni.
  const other = atSenate('B556/2026', '10-06-2026', 'Propunere legislativă pentru completarea art.149 din Legea învățământului superior nr.199/2023', ['Szabó Ödön', 'Vass Levente']);
  assert.deepEqual(next(given('plx-395-2026', 'Propunere legislativă pentru modificarea art.259 alin.(6) din Legea învățământului superior nr.199/2023'), '2026-06-08', [other], []), [null, null]);
});

test('numărul Senatului de pe fișa Camerei, cu titlul potrivit', () => {
  const titlu = 'Propunere legislativă privind organizarea și funcționarea Institutului Român pentru Drepturile Omului';
  const b548 = { ...atSenate('B548/2026', '07-10-2026', titlu, []), senatNr: 'L645/2026' };
  assert.deepEqual(next(given('plx-805-2026', titlu, { fisa: { numarSenat: 'L645/2026' } }), '2026-12-22', [b548], []), ['B548/2026', null]);
  assert.deepEqual(next(given('plx-805-2026', ART220, { fisa: { numarSenat: 'L645/2026' } }), '2026-12-22', [b548], []), [null, null], 'numărul e al altui proiect');
});

test('întors la Cameră cu număr nou: ultimul cu același număr al Senatului', () => {
  const titlu = 'Propunere legislativă pentru modificarea și completarea Legii învățământului superior nr.199/2023';
  const again = (slug, inregistrat, numarSenat = 'B750/2025', over = {}) => given(slug, titlu, { inregistrat, fisa: { numarSenat, ...over } });
  const first = again('plx-76-2026', '2026-02-23');
  const later = [again('plx-404-2026', '2026-05-26'), again('plx-748-2026', '2026-11-11'), again('plx-800-2026', '2026-12-02', 'L700/2026', { initiatori: people('Altcineva') })];
  assert.deepEqual(next(first, '2026-04-20', [], later), [null, 'plx-748-2026']);
  assert.deepEqual(next(later[1], '2026-12-01', [], [first, ...later]), [null, null], 'cele de dinainte nu sunt urmarea lui');
});

test('întors fără număr pe fișa veche: titlul și inițiatorii, iar cu alți inițiatori nu', () => {
  // Pl-x 395/2026 a trecut de Senat ca L495/2026: „Propunere legislativă” a devenit „Proiect de Lege”.
  const art259 = 'pentru modificarea art.259 alin.(6) din Legea învățământului superior nr.199/2023';
  const voted = given('plx-655-2026', `Proiect de Lege ${art259}`, { inregistrat: '2026-10-05', fisa: { numarSenat: 'L495/2026' } });
  assert.deepEqual(next(given('plx-395-2026', `Propunere legislativă ${art259}`), '2026-06-08', [], [voted]), [null, 'plx-655-2026']);
  // Pl-x 753/2026 și Pl-x 811/2026: același titlu, două zile între ele, alți inițiatori.
  const edu = 'Propunere legislativă pentru completarea Legii învățământului preuniversitar nr.198/2023';
  const b575 = given('plx-811-2026', edu, { inregistrat: '2026-12-16', fisa: { numarSenat: 'B575/2026', initiatori: people('Ion Popescu', 'Ana Ionescu') } });
  assert.deepEqual(next(given('plx-753-2026', edu), '2026-12-14', [], [b575]), [null, null]);
  // Două proiecte ale Senatului se potrivesc la fel: nu alegem.
  const twin = given('plx-812-2026', edu, { inregistrat: '2026-12-16', fisa: { numarSenat: 'B576/2026' } });
  const twin2 = given('plx-813-2026', edu, { inregistrat: '2026-12-17', fisa: { numarSenat: 'B577/2026' } });
  assert.deepEqual(next(given('plx-753-2026', edu), '2026-12-14', [], [twin, twin2]), [null, null]);
});

test('o pagină de eroare sau tăiată nu trece drept fișă', () => {
  const steps = (n) => ({ timeline: Array.from({ length: n }, () => ({})) });
  assert.match(chamberSheetProblem(steps(0), steps(12)), /niciun pas/);
  assert.match(chamberSheetProblem(steps(3), steps(12)), /3 pași, față de 12/);
  assert.equal(chamberSheetProblem(steps(11), steps(12)), null);
  assert.equal(chamberSheetProblem(steps(2), undefined), null);
});

test('modelele nu mai află că procedura „a încetat” la un proiect dat Senatului', () => {
  const back = stageAfterHandover({ senat: null, camera: { numar: 'PL-x 748/2026', stadiu: 'la comisii' } });
  assert.match(back, /s-a întors la Cameră cu numărul PL-x 748\/2026 \(la comisii\)/);
  const there = stageAfterHandover({ senat: { stage: 'înregistrat la Senat pt. dezbatere' }, camera: null });
  assert.match(there, /dat Senatului, ca primă cameră \(înregistrat la Senat pt\. dezbatere\)/);
  for (const s of [back, there, stageAfterHandover({ senat: null, camera: null })]) assert.doesNotMatch(s, /încetat/);
  // Devenit lege: stadiul rămâne cel citit de lawFromStage.
  assert.equal(stageAfterHandover({ senat: null, camera: { numar: 'PL-x 347/2026', stadiu: 'Lege 186/2026' } }), 'Lege 186/2026');
});
