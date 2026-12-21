// Drumul proiectului („Unde este proiectul”, src/lib/bill-route.ts) din stadiul hotărât de open-data-stage.ts, pe cazurile
// reale care îl arătau greșit pe 21 decembrie 2026: legea ieșită din B604, proiectele retrase, cele la care Camera votează
// prima, cele întoarse la Senat și cele care așteaptă avizele.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./ts-resolve.mjs', import.meta.url);
const { billRoute, chamberVotes } = await import('../../src/lib/bill-route.ts');
const { senateStage, chamberStage, publishedLaw } = await import('../../src/lib/open-data-stage.ts');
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
