import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { actionLabel, cameraAction } = await import('../../src/lib/camera-action.ts');

// Pl-x 30/2023 (business angels), cum era pe 11 decembrie 2026: trimis pentru raport pe 1 februarie 2023, termen 20 februarie.
const base = {
  numar: 'Pl-x 30/2023',
  titlu: 'Propunere legislativă pentru modificarea Legii nr.120 din 29 mai 2015 privind stimularea investitorilor individuali-business angels',
  stage: 'comisii',
  hasReport: false,
  termenAmendamente: '2023-02-13',
  termenRaport: '2023-02-20',
  sentForReport: '2023-02-01',
  stillSince: '2023-02-01',
  meetings: [],
  proposal: null,
  findings: [],
  conflicts: [],
  today: '2026-12-11',
};

test('raportul întârziat de ani: ceri raportul, cu datele din fișă', () => {
  const a = cameraAction(base);
  assert.equal(a.kind, 'blocat');
  assert.deepEqual(a.overdue, { deadline: '2023-02-20', deadlineSpan: '3 ani și 9 luni', stillSince: '2023-02-01', stillSpan: '3 ani și 10 luni' });
  assert.equal(a.subject, 'Raportul pentru Pl-x 30/2023');
  assert.match(a.body, /trimis pentru raport pe 1 februarie 2023, cu termen pe 20 februarie 2023\. Au trecut 3 ani și 9 luni de la termen/);
  assert.match(a.body, /oricare ar fi propunerea dumneavoastră/);
  assert.doesNotMatch(a.body, /Vă propun următoarea modificare/);
});

test('fără termen pentru raport, dar fără niciun pas de peste șase luni: tot blocat', () => {
  const a = cameraAction({ ...base, termenRaport: null, stillSince: '2025-05-10' });
  assert.equal(a.kind, 'blocat');
  assert.deepEqual(a.overdue, { deadline: null, deadlineSpan: null, stillSince: '2025-05-10', stillSpan: '1 an și 7 luni' });
  assert.match(a.body, /De la 10 mai 2025, adică de 1 an și 7 luni, pe fișa proiectului nu a mai apărut niciun pas\./);
});

test('o întârziere de câteva zile nu e încă „blocat”', () => {
  const a = cameraAction({ ...base, termenAmendamente: '2026-11-20', termenRaport: '2026-11-27', stillSince: null });
  assert.equal(a.kind, 'raport');
  assert.equal(a.subject, 'Propunere de modificare: Pl-x 30/2023');
});

test('cât merg amendamentele: propunerea de modificare, cu cea a modelelor când există', () => {
  const proposal = { articleRef: 'Art. I pct. 1', proposalContent: 'b) investește o sumă de cel puțin 3.000 de euro...', argumentation: 'Plafonul...' };
  const a = cameraAction({ ...base, termenAmendamente: '2026-12-15', termenRaport: '2026-12-22', stillSince: null, proposal });
  assert.equal(a.kind, 'amendamente');
  assert.match(a.body, /Articolul: Art\. I pct\. 1\nTextul propus: b\) investește/);
  assert.match(a.body, /la întocmirea raportului\./);
});

test('pe ordinea de zi a comisiei în zilele următoare: scrii înainte de ședință, chiar dacă raportul întârzie', () => {
  const meeting = { zi: '2026-12-16', ora: '10:00', idc: 2, comisie: 'Comisia pentru buget, finanțe și bănci' };
  const later = { ...meeting, zi: '2027-01-20' };
  const a = cameraAction({ ...base, meetings: [later, meeting] });
  assert.equal(a.kind, 'agenda');
  assert.deepEqual(a.meeting, meeting);
  assert.equal(a.subject, 'Pl-x 30/2023, pe ordinea de zi din 16 decembrie 2026');
  assert.match(a.body, /Proiectul este pe ordinea de zi a comisiei din 16 decembrie 2026\./);
  assert.match(a.body, /la ședință\./);
  // O ședință peste mai mult de două săptămâni nu schimbă încă ce faci.
  assert.equal(cameraAction({ ...base, meetings: [later] }).kind, 'blocat');
});

test('raportul depus: plen, fără „blocat” chiar dacă proiectul stă', () => {
  assert.equal(cameraAction({ ...base, stage: 'plen', hasReport: true }).kind, 'plen');
});

test('greșelile și suprapunerile verificate intră în mesaj, cu pagina din PDF', () => {
  const a = cameraAction({
    ...base,
    findings: [{ note: 'Art. I pct. 3 modifică art. 469 alin. (2) lit. e) din Codul fiscal, dar litera a fost abrogată.', pdf: 'https://www.cdep.ro/x.pdf#page=2' }],
    conflicts: [{ note: 'Ambele proiecte adaugă un alin. (1¹) la art. 782.', others: ['Pl-x 637/2026'] }],
  });
  assert.match(
    a.body,
    /Am observat și o greșeală de trimitere în textul proiectului, verificată pe documentul oficial:\n– Art\. I pct\. 3 .* abrogată\. Pagina din PDF: https:\/\/www\.cdep\.ro\/x\.pdf#page=2\nVă rog să o corectați în raport\./,
  );
  assert.match(a.body, /Aceeași prevedere e schimbată și de alte proiecte aflate în Parlament:\n– Ambele proiecte .* Celălalt proiect: Pl-x 637\/2026\.\nVă rog să corelați textele în raport\./);
  // Semnătura rămâne ultima.
  assert.match(a.body, /\[Localitatea\]$/);
});

test('cu raportul depus: rugămintea despre propunere stă lângă ea, iar greșelile se corectează înainte de vot', () => {
  const a = cameraAction({
    ...base,
    stage: 'plen',
    hasReport: true,
    findings: [{ note: 'Pct. 4 modifică art. 665 alin. (4), care nu există.', pdf: null }],
  });
  assert.match(a.body, /Motivarea: …\n\nVă rog să o aveți în vedere până la votul din plen\.\n\nAm observat și o greșeală/);
  assert.match(a.body, /Vă rog să o corectați înainte de vot\./);
});

test('Pl-x 782/2026, la avize: se scrie comisiei despre raport, nu despre votul din plen', () => {
  const a = cameraAction({ ...base, stage: 'altele', termenRaport: null, stillSince: null });
  assert.equal(a.kind, 'raport');
});

test('PL-x 815/2026: comisia fără e-mail pe cdep.ro nu primește butonul „Scrie comisiei”', () => {
  assert.equal(actionLabel('raport', 0), 'Vezi ce poți face');
  assert.equal(actionLabel('raport', 1), 'Scrie comisiei');
  assert.equal(actionLabel('blocat', 2), 'Cere raportul comisiilor');
});
