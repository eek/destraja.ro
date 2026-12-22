// Cardul „Unde e acum” (src/lib/unde-e-acum.ts), pe cazurile din recenzia din 21 decembrie 2026: legea ieșită din B604 nu
// mai e „La comisiile Senatului”, invitația la opinie dispare după ultima zi, iar ședința următoare e în card.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./ts-resolve.mjs', import.meta.url);
const { nextMeeting, senateNow } = await import('../../src/lib/unde-e-acum.ts');
const { senateStage } = await import('../../src/lib/open-data-stage.ts');
const { saneDeadlines } = await import('../../src/lib/cdep.ts');
const { senatPdf } = await import('../../src/lib/bill-pdf.ts');

const now = (stage, consultationDeadline, { today = '2026-12-22', reportCommittees = null, ...over } = {}) => {
  const bill = { stage, consultationDeadline, timeline: [], leftListAt: null, announcedDeadline: null, ...over };
  return senateNow(bill, senateStage({ stage, consultationDeadline: consultationDeadline.split('-').reverse().join('-'), reportCommittees }, today));
};
const REGISTERED = 'înregistrat la Senat pt. dezbatere';
const COMMITTEES = 'în lucru, la comisiile permanente ale Senatului';

test('B604/2026, devenit Legea 224/2026: legea și Monitorul Oficial, fără „urmează”', () => {
  assert.deepEqual(now('A devenit Legea nr.224/11.12.2026 publicatã în M.O. nr.1018/11.12.2026', '29-11-2026'), {
    title: 'Legea nr. 224/2026',
    detail: 'Publicată în Monitorul Oficial nr. 1018 din 11 decembrie 2026.',
    nextLabel: null,
    next: null,
    deadlines: [],
  });
});

test('B606/2026, retras: ziua retragerii, fără comisii', () => {
  const s = now('Retras de către iniţiator', '29-11-2026', { timeline: [{ date: '02-11-2026', action: 'retras de către inițiator;' }] });
  assert.deepEqual([s.title, s.detail, s.next], ['Retras de inițiator', 'Pe 2 noiembrie 2026.', null]);
});

test('B660/2026: „Oricine poate trimite o opinie” până în ultima zi, nu și a doua zi', () => {
  const last = now(REGISTERED, '24-12-2026', { today: '2026-12-24' });
  assert.equal(last.detail, 'Oricine poate trimite o opinie până pe 24 decembrie 2026.');
  const after = now(REGISTERED, '24-12-2026', { today: '2026-12-25' });
  assert.equal(after.detail, 'Consultarea publică s-a încheiat pe 24 decembrie 2026.');
  assert.doesNotMatch(after.title, /consultare publică la Senat/);
});

test('termenul raportului: la B571/2026 da, la B525/2026, ajuns în plen, nu', () => {
  const buget = { names: ['Comisia pentru buget, finanțe, activitate bancară și piață de capital', 'Comisia pentru apărare, ordine publică și siguranță națională'], deadline: '2026-12-22' };
  assert.deepEqual(now(COMMITTEES, '18-11-2026', { reportCommittees: buget }).deadlines, [{ kind: 'procedural', label: 'Termen pentru raport', date: '2026-12-22' }]);
  // Raportul suplimentar a venit pe 15 decembrie; termenul lui, 28 decembrie, a rămas pe fișă.
  assert.deepEqual(now('înscris pe ordinea de zi', '23-10-2026', { reportCommittees: { names: ['Comisia pentru mediu'], deadline: '2026-12-28' } }).deadlines, []);
});

test('ședința următoare: prima din agendă, fără plenul scris deja la termene', () => {
  const plen = { plen: true, zi: '2026-12-23', comisie: 'Plenul Camerei Deputaților' };
  const committee = { plen: false, zi: '2026-12-28', comisie: 'Comisia juridică' };
  const scheduled = [{ kind: 'programat', label: 'Programat în plen', date: '2026-12-23' }];
  assert.equal(nextMeeting([plen, committee], []), plen);
  assert.equal(nextMeeting([plen, committee], scheduled), committee);
  assert.equal(nextMeeting([plen], scheduled), null);
});

test('PL-x 738/2026: termenul „18.11.2016”, de dinaintea primului pas, nu e termen', () => {
  const fisa = { timeline: [{ camera: 'Senat', data: '05.10.2026', actiune: '' }], comisii: { raport: [], aviz: [], termenAmendamente: '2016-11-18', termenRaport: '2026-12-29' } };
  const { comisii } = saneDeadlines({ fisa }).fisa;
  assert.deepEqual([comisii.termenAmendamente, comisii.termenRaport], [null, '2026-12-29']);
  assert.deepEqual(comisii.suspecte, [{ label: 'amendamente', date: '2016-11-18' }]);
});

test('PDF-ul de pe senat.ro, după numărul de la Senat, cu sau fără data înregistrării', () => {
  assert.equal(senatPdf('L612/22.12.2025', 'FG'), 'https://www.senat.ro/legis/PDF/2025/25L612FG.PDF');
  assert.equal(senatPdf('L48/2022', 'FS'), 'https://www.senat.ro/legis/PDF/2022/22L048FS.PDF');
  assert.equal(senatPdf('B539/2025', 'FG'), null);
});
