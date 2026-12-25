// Drumul proiectului („Unde este proiectul”, src/lib/bill-route.ts) din stadiul hotărât de open-data-stage.ts, pe cazurile
// reale care îl arătau greșit pe 21 decembrie 2026: legea ieșită din B604, proiectele retrase, cele la care Camera votează
// prima, cele întoarse la Senat și cele care așteaptă avizele.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./ts-resolve.mjs', import.meta.url);
const { billRoute, chamberVotes } = await import('../../src/lib/bill-route.ts');
const { senateStage, chamberStage, openSenateConsultation, publishedLaw } = await import('../../src/lib/open-data-stage.ts');
const { resolveStatus } = await import('../../src/lib/bill-status.ts');

const TODAY = '2026-12-22';
const senate = (stage, consultationDeadline = '2026-11-29') => senateStage({ stage, consultationDeadline }, TODAY);
const sheet = (stadiu, timeline, cameraDecizionala = 'Camera Deputaților') => ({ stadiu, fisa: { stadiu, cameraDecizionala, urgenta: 'nu', initiatori: [], timeline, comisii: null } });
const chamber = (bill) => {
  const status = resolveStatus(bill, TODAY);
  return { status, stage: chamberStage({ status, consultation: null }, TODAY) };
};
const route = (stage, over = {}) => billRoute({ stage, first: 'senat', open: 'senat', filed: 'la Senat', consultation: 'încheiată', committees: 'avize și raport', votes: {}, ...over });
const here = (r) => (r.now === r.steps.length ? 'gata' : r.steps[r.now].label);

test('B604/2026: legea publicată are tot drumul în urmă, cu numărul ei', () => {
  const text = 'A devenit Legea nr.224/11.12.2026 publicatã în M.O. nr.1018/11.12.2026';
  assert.deepEqual(publishedLaw(text), { law: '224/2026', mo: { number: '1018', date: '2026-12-11' } });
  const s = senate(text);
  assert.equal(s.phase, 'law');
  assert.equal(s.status, 'Legea nr. 224/2026');
  const r = route(s, { open: 'camera', law: s.status, votes: chamberVotes([{ date: '16.11.2026', action: 'respinsa de catre Senat' }, { date: '25.11.2026', action: 'adoptata de Camera Deputatilor rezultat vot pentru=200' }]) });
  assert.equal(here(r), 'gata');
  assert.deepEqual(r.steps.map((x) => x.detail), ['la Senat', 'încheiată', 'prima cameră; l-a respins pe 16 noiembrie 2026', 'avize și raport', 'l-a adoptat pe 25 noiembrie 2026', 'Legea nr. 224/2026']);
  assert.equal(publishedLaw('în lucru, la comisiile permanente ale Senatului'), null);
});

test('B606/2026: retras de inițiator, fără drum', () => {
  const s = senate('Retras de către iniţiator');
  assert.equal(s.phase, 'withdrawn');
  assert.equal(route(s), null);
});

test('B518/2026: Camera votează prima, iar Senatul e doar informat', () => {
  const s = senate('înregistrat la Senat pt. informare');
  const r = route(s, { first: 'camera', open: 'camera' });
  assert.deepEqual(r.steps.map((x) => x.label), ['Depus', 'Consultare publică', 'Comisiile Camerei', 'Plenul Camerei', 'Senatul', 'Promulgare']);
  assert.equal(here(r), 'Comisiile Camerei');
  assert.equal(r.steps[4].detail, 'decide la final');
});

test('B549/2026: pe ordinea de zi a plenului Senatului, după comisii; cu raport, la fel', () => {
  assert.equal(here(route(senate('înscris pe ordinea de zi'))), 'Votul Senatului');
  assert.equal(here(route(senate('Comisia sesizatã în fond a depus raportul'))), 'Votul Senatului');
  assert.equal(here(route(senate('în lucru, la comisiile permanente ale Senatului'))), 'Comisiile Senatului');
  assert.equal(here(route(senate('înregistrat la Senat pt. dezbatere', '2026-12-24'))), 'Consultare publică');
  assert.equal(here(route(senate('Trimis la Cameră pentru dezbatere'))), 'Camera Deputaților');
});

test('PL-x 488/2026: întors la Senat pentru reexaminare, nu în plenul Camerei', () => {
  const { status, stage } = chamber(
    sheet('La Senat în reexaminare solicitata de Presedintele României', [
      { camera: 'Senat', data: '05.10.2026', actiune: 'adoptat de Senat' },
      { camera: 'Camera Deputaților', data: '11.11.2026', actiune: 'adoptat de Camera Deputatilor' },
      { camera: null, data: '21.11.2026', actiune: 'trimitere la Presedintele României pentru promulgare' },
      { camera: 'Senat', data: '14.12.2026', actiune: 'Presedintele României solicita reexaminarea;cererea de reexaminare' },
    ]),
  );
  assert.equal(status.title, 'În reexaminare la Senat');
  assert.equal(status.stage, 'senat', 'nu mai intră în „La Cameră acum” și pe /uitate');
  assert.equal(stage.current_chamber, 'senat');
  const r = route(stage, { open: 'camera', consultation: undefined, returned: status.returned });
  assert.equal(here(r), 'Senatul');
  assert.equal(r.steps[2].detail, 'la cererea Președintelui, pe 14 decembrie 2026');
  assert.equal(r.steps[4].label, 'Camera Deputaților');
});

test('PL-x 306/2020: în reexaminare la Senat, care decide la final, după votul nou al Camerei', () => {
  const { status, stage } = chamber(sheet('în reexaminare la Senat ca urmare a deciziei Curtii Constitutionale', [{ camera: 'Camera Deputaților', data: '13.02.2024', actiune: 'adoptata de Camera Deputatilor' }], 'Senatul'));
  const r = route(stage, { first: 'camera', open: 'camera', consultation: undefined, returned: status.returned });
  assert.deepEqual([r.now, here(r), r.steps[3].detail], [4, 'Senatul', 'votează prima din nou']);
});

test('Pl-x 782/2026: așteaptă avizele, deci e la comisii, nu în plen', () => {
  const { status, stage } = chamber(sheet('în termenul acordat pentru avize si puncte de vedere solicitate', [{ camera: 'Camera Deputaților', data: '09.12.2026', actiune: 'înregistrat la Camera Deputatilor pentru dezbatere' }], 'Senatul'));
  assert.equal(status.key, 'avize');
  const r = route(stage, { first: 'camera', open: 'camera', consultation: undefined });
  assert.equal(here(r), 'Comisiile Camerei');
});

// ─── Votul rămâne, orice ar scrie stadiul fișei ──────────────────────────────────────────────────────────────────────

const at = (data, actiune, camera = 'Camera Deputaților') => ({ camera, data, actiune });
const tacit = at('24.11.2025', 'adoptata de Camera Deputatilor ca urmare a depasirii termenului de 45 de zile, potrivit art.75 alin.(2) teza a III-a din Constitutia României republicata');
const arrived = [at('17.09.2025', 'înregistrat la Camera Deputatilor pentru dezbatere'), at('17.09.2025', 'trimis pentru raport la: Comisia pentru muncă și protecție socială')];
const lateReport = at('25.11.2025', 'primire raport de respingere de la: Comisia pentru muncă și protecție socială');
const WITH_REPORT = 'raport depus; urmeaza sa intre pe ordinea de zi';

test('Pl-x 266/2025: adoptat tacit și trimis Senatului; raportul depus a doua zi nu-l aduce înapoi în plenul Camerei', () => {
  const { status, stage } = chamber(sheet(WITH_REPORT, [...arrived, tacit, at('24.11.2025', 'înaintat la Senat', 'Senat'), lateReport], 'Senatul'));
  assert.deepEqual([status.key, status.stage, status.title], ['adoptat_prima', 'senat', 'Adoptat de Camera Deputaților, prima cameră']);
  assert.match(status.detail, /adoptat tacit pe 24 noiembrie 2025/);
  assert.deepEqual([stage.current_chamber, stage.phase], ['senat', 'sent_to_other_chamber']);
});

test('stadiul fișei hotărăște cât proiectul n-a plecat la Senat, iar o încheiere acolo rămâne încheiere', () => {
  // Fără „înaintat la Senat” nu știm că a plecat: rămâne ce scrie fișa.
  assert.equal(chamber(sheet(WITH_REPORT, [...arrived, tacit, lateReport], 'Senatul')).status.key, 'raport');
  // Pl-x 305/2026: Senatul l-a respins definitiv.
  const sent = [...arrived, tacit, at('24.11.2025', 'înaintat la Senat', 'Senat')];
  assert.equal(chamber(sheet('procedura legislativa încetata prin respingere definitiva de catre Senat', sent, 'Senatul')).status.key, 'respins_definitiv');
  // Pl-x 4/2025: după decizia Curții, legea e din nou la Cameră, cu raport.
  const back = [...sent, at('31.03.2026', 'adoptata de Senat', 'Senat'), at('05.05.2026', 'Curtea Constitutionala decide: constata ca prevederi din lege sunt neconstitutionale', null)];
  assert.equal(chamber(sheet('raport depus', back, 'Senatul')).status.key, 'raport');
});

test('PL-x 7/2026: votul scris „de Camera Deputatilor” înainte de înregistrarea la Cameră e al Senatului', () => {
  const timeline = [
    at('22.12.2025', 'proiectul de lege pentru aprobarea ordonantei de urgenta adoptat de Camera Deputatilor adoptare cu respectarea prevederilor art.76 alin.(2) din Constitutia României'),
    at('02.02.2026', 'înregistrat la Camera Deputatilor pentru dezbatere'),
    at('02.02.2026', 'trimis pentru raport la: Comisia juridică, de disciplină și imunități'),
    at('22.09.2026', 'primire raport favorabil aprobarii ordonantei de urgenta de la: Comisia juridică, de disciplină și imunități'),
  ];
  const { status } = chamber(sheet(WITH_REPORT, timeline));
  assert.deepEqual([status.key, status.detail, status.hasReport], ['raport', 'Raport favorabil, primit pe 22 septembrie 2026.', true]);
  assert.deepEqual(chamberVotes(timeline.map((t) => ({ date: t.data, action: t.actiune }))), { senat: 'l-a adoptat pe 22 decembrie 2025' });
});

test('PL-x 51/2026: Camera, care decide, l-a adoptat și l-a transmis din nou Senatului; nu e „prima cameră”', () => {
  const timeline = [
    at('04.02.2026', 'adoptat de Senat ca urmare a depasirii termenului de adoptare, potrivit art.75 alin.(2) teza a III-a din Constitutia României republicata', 'Senat'),
    at('09.02.2026', 'înregistrat la Camera Deputatilor pentru dezbatere'),
    at('14.10.2026', 'adoptat de Camera Deputatilor rezultat vot pentru=195, contra=1, abtineri=61, nu au votat=1'),
    at('14.10.2026', 'înaintat la Senat potrivit art.117 alin .(4) din Regulamentul Camerei Deputaților s-a decis transmiterea acestei legi Senatului', 'Senat'),
  ];
  const { status, stage } = chamber(sheet('la Senat', timeline));
  assert.deepEqual([status.title, status.stage, status.role], ['Adoptat de Cameră și transmis din nou Senatului', 'senat', null]);
  assert.equal(status.detail, 'Camera Deputaților l-a adoptat pe 14 octombrie 2026 (195 pentru, 1 contra, 61 abțineri). Legea a fost transmisă din nou Senatului pe 14 octombrie 2026.');
  assert.deepEqual([stage.current_chamber, stage.in_debate], ['senat', true]);
  // PL-x 532/2026: Senatul a votat a doua zi, iar legea a mers mai departe.
  const next = [...timeline, at('15.10.2026', 'adoptat de Senat', 'Senat'), at('19.10.2026', 'trimitere la Presedintele României pentru promulgare', null)];
  assert.equal(chamber(sheet('trimisa la promulgare', next)).status.key, 'la_presedinte');
});

// ─── Proiectele date de Cameră Senatului (desesizare) ────────────────────────────────────────────────────────────────

const ENDED = 'procedura legislativa încetata';
const HANDOVER = { camera: 'Camera Deputaților', data: '25.11.2026', actiune: 'încetarea procedurii legislative prin desesizarea Camerei Deputatilor; înaintare la Senat.' };
const b668 = { id: 'B668/2026', slug: 'b668-2026', path: null, url: 'https://www.senat.ro/', opinii: 0, last: '2026-12-15', stage: 'înregistrat la Senat pt. dezbatere', consultationDeadline: '2026-12-26' };
const handed = (over = {}, day = TODAY) => {
  const bill = { ...sheet(ENDED, [HANDOVER], 'Senatul'), urmare: { on: '2026-11-25', senat: b668, camera: null, ...over } };
  const status = resolveStatus(bill, day);
  return { status, stage: chamberStage({ status, consultation: null }, day) };
};

test('Pl-x 721/2026: dat de Cameră Senatului, nu încheiat; consultarea de la Senat, apoi comisiile lui', () => {
  const { status, stage } = handed();
  assert.deepEqual([status.chip, status.stage, status.title], ['Trecut la Senat', 'senat', 'Trecut la Senat, care votează primul']);
  assert.equal(status.detail, 'Camera l-a trimis Senatului pe 25 noiembrie 2026, ca primă cameră.');
  assert.deepEqual(status.deadlines.map((d) => d.date), ['2026-12-26']);
  assert.equal(openSenateConsultation(status, TODAY), '2026-12-26');
  assert.deepEqual([stage.current_chamber, stage.phase, stage.in_debate], ['senat', 'public_consultation', true]);
  const r = route(stage, { consultation: 'până pe 26 decembrie 2026' });
  assert.equal(here(r), 'Consultare publică');
  assert.equal(r.steps[4].detail, 'decide la final', 'Camera votează a doua');
  // A doua zi după termen.
  const after = handed({}, '2026-12-27');
  assert.equal(openSenateConsultation(after.status, '2026-12-27'), null);
  assert.deepEqual(after.status.deadlines, []);
  assert.equal(here(route(after.stage)), 'Comisiile Senatului');
});

test('dat Senatului, fără fișa de acolo: tot la Senat, din pasul de pe fișa Camerei', () => {
  const bill = sheet(ENDED, [HANDOVER], 'Senatul');
  const { status, stage } = chamber(bill);
  assert.equal(status.key, 'predat_senat');
  assert.deepEqual([stage.current_chamber, stage.in_debate, stage.deadlines.length], ['senat', true, 0]);
  // Pl-x 144/2026: doar cererea comisiei, aprobată în Biroul permanent.
  const asked = { ...HANDOVER, actiune: 'prezentare în Biroul Permanent al Camerei Deputatilor Solicitarea Comisiei pentru învățământ de transmitere a propunerii legislative către Senat, în calitate de primă Cameră sesizată, a fost aprobată' };
  assert.equal(chamber(sheet(ENDED, [asked], 'Senatul')).status.key, 'predat_senat');
});

test('B548/2026: „pt. informare” sau un stadiu dinaintea predării nu mută proiectul de la Senat', () => {
  const info = handed({ senat: { ...b668, stage: 'înregistrat la Senat pt. informare', consultationDeadline: '2026-11-06' } });
  assert.deepEqual([info.status.key, info.stage.current_chamber, info.stage.phase], ['predat_senat', 'senat', 'committees']);
  const late = handed({ senat: { ...b668, stage: 'Trimis la Cameră pentru dezbatere', last: '2026-11-14' } });
  assert.deepEqual([late.status.key, late.stage.current_chamber], ['predat_senat', 'senat']);
});

test('după Senat: retras acolo, trimis la Cameră sau întors cu număr nou', () => {
  const gone = handed({ senat: { ...b668, stage: 'Retras de către iniţiator' } });
  assert.deepEqual([gone.status.key, gone.status.title, gone.stage.in_debate], ['incheiat', 'Retras de inițiator', false]);
  const sent = handed({ senat: { ...b668, stage: 'Trimis la Cameră pentru dezbatere' } });
  assert.deepEqual([sent.status.title, sent.status.stage, sent.stage.current_chamber], ['Trimis de Senat la Cameră', 'senat', 'camera']);
  const back = handed({ senat: null, camera: { slug: 'plx-748-2026', numar: 'Pl-x 748/2026' } });
  assert.deepEqual([back.status.chip, back.status.title, back.status.next], ['Întors la Cameră', 'Întors la Cameră ca Pl-x 748/2026', null]);
  assert.deepEqual([back.stage.in_debate, back.stage.guidance], [false, 'Întors la Cameră ca Pl-x 748/2026: acolo se poate interveni.']);
});

test('o procedură chiar încheiată rămâne „Încheiat”; o desesizare a Senatului sau a unei comisii nu schimbă nimic', () => {
  const key = (stadiu, ...actiuni) => chamber(sheet(stadiu, actiuni.map((actiune) => ({ ...HANDOVER, actiune })), 'Senatul')).status.key;
  assert.equal(key('procedura legislativa încetata prin retragere de catre initiator', 'încetarea procedurii legislative prin retragere de catre initiator'), 'incheiat');
  assert.equal(key(ENDED, 'prezentare în Biroul Permanent al Camerei Deputatilor'), 'incheiat', 'fișa nu spune de ce');
  assert.equal(key('procedura legislativa încetata prin respingere definitiva de catre Senat', HANDOVER.actiune, 'respinsa de catre Senat'), 'respins_definitiv');
  // Pl-x 266/2025 și PL-x 319/2020.
  assert.equal(key('raport depus; urmeaza sa intre pe ordinea de zi', 'prezentare în Biroul Permanent al Camerei Deputatilor desesizare Senat'), 'raport');
  assert.equal(key('trimis pentru raport la comisiile permanente ale Camerei Deputatilor', 's-a aprobat solicitarea de desesizare a Comisiei pt. industrii'), 'comisii');
});
