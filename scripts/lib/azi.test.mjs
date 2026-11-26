import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { ATTENTION_MIN, attentionPoints, forPage, previousWorkday, rankToday } = await import('../../src/lib/azi.ts');
const { chamberStep, senateStep } = await import('../../src/lib/azi-data.ts');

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
const order = (items, today = TODAY, opts) => rankToday(items, today, opts).map((i) => i.key);

test('ziua lucrătoare de dinainte sare peste weekend', () => {
  assert.equal(previousWorkday('2026-11-26'), '2026-11-25');
  assert.equal(previousWorkday('2026-11-30'), '2026-11-27'); // luni → vineri
  assert.equal(previousWorkday('2026-11-29'), '2026-11-27'); // duminică → vineri
});

test('un proiect nou cu risc ridicat trece înaintea celui care se închide mâine și a celui din presă', () => {
  const items = [
    item('inchide', { level: 'red', score: 8, deadlines: [dl('2026-11-27')] }),
    item('presa', { attention: { press: 2, positions: 0, opinions: 0 }, events: [ev('presa', '2026-11-24', 10)] }),
    // Analizat azi, cu un termen peste o lună: stătea ultimul într-o listă după termen.
    item('nou-rosu', { level: 'red', score: 7.7, events: [ev('nou', TODAY)], deadlines: [dl('2026-12-24')] }),
  ];
  assert.deepEqual(order(items), ['nou-rosu', 'presa', 'inchide']);
});

test('treptele: nou și roșu, atenție, termen apropiat, restul', () => {
  const items = [
    item('rest-verde', { level: 'green', score: 2, events: [ev('etapa', '2026-11-20', 45)] }),
    item('termen', { score: 4, deadlines: [dl('2026-11-28')] }),
    item('atentie', { level: 'green', score: 1.5, attention: { press: 1, positions: 0, opinions: 0 }, events: [ev('presa', '2026-11-25', 10)] }),
    item('nou-rosu', { level: 'red', score: 7, events: [ev('etapa', '2026-11-25', 90)] }),
    item('rest-rosu-vechi', { level: 'red', score: 9, events: [ev('etapa', '2026-11-21', 90)] }),
  ];
  const r = rankToday(items, TODAY);
  assert.deepEqual(
    r.map((i) => [i.key, i.tier]),
    [
      ['nou-rosu', 1],
      ['atentie', 2],
      ['termen', 3],
      ['rest-rosu-vechi', 4],
      ['rest-verde', 4],
    ],
  );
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

test('termenele: după zilele rămase, apoi după scor; cele trecute ies, cele departe intră doar în lista termenelor', () => {
  const items = [
    item('poimaine', { score: 3, deadlines: [dl('2026-11-28')] }),
    item('maine-mic', { score: 2, deadlines: [dl('2026-11-27')] }),
    item('maine-mare', { score: 6, deadlines: [dl('2026-11-27', 'amendamente')] }),
    item('trecut', { score: 9, deadlines: [dl('2026-11-25')] }),
    item('departe', { score: 9, deadlines: [dl('2026-12-20')] }),
  ];
  assert.deepEqual(order(items), ['maine-mare', 'maine-mic', 'poimaine']);
  assert.deepEqual(order(items, TODAY, { deadlineDays: Infinity }), ['maine-mare', 'maine-mic', 'poimaine', 'departe']);
  const [first] = rankToday(items, TODAY);
  assert.equal(first.main.kind, 'termen');
  assert.match(first.main.text, /amendamente.*mâine/);
});

test('pașii mai vechi de o săptămână nu mai țin proiectul în listă', () => {
  assert.deepEqual(order([item('vechi', { level: 'red', events: [ev('etapa', '2026-11-18', 90)] })]), []);
  assert.deepEqual(order([item('sapte-zile', { events: [ev('etapa', '2026-11-19', 90)] })]), ['sapte-zile']);
});

test('rândul afișat: pasul cel mai important, iar un termen apropiat bate un pas mărunt', () => {
  const [a] = rankToday([item('a', { events: [ev('etapa', '2026-11-25', 45, 'Raport'), ev('etapa', '2026-11-24', 90, 'Adoptat de Senat')] })], TODAY);
  assert.equal(a.main.text, 'Adoptat de Senat');
  const [b] = rankToday([item('b', { attention: { press: 1, positions: 0, opinions: 0 }, events: [ev('presa', TODAY, 10)], deadlines: [dl('2026-11-27')] })], TODAY);
  assert.equal(b.main.kind, 'termen');
  const [c] = rankToday([item('c', { level: 'red', events: [ev('nou', TODAY, 70, 'Intrat în consultare')], deadlines: [dl('2026-11-27')] })], TODAY);
  assert.equal(c.main.text, 'Intrat în consultare');
});

test('forPage păstrează primele proiecte din ambele liste și cel mult trei pași fiecare', () => {
  const many = Array.from({ length: 30 }, (_, i) => item(`p${i}`, { score: i / 3, events: [ev('etapa', '2026-11-25', 45)] }));
  const far = item('termen-departe', { level: 'red', score: 9, deadlines: [dl('2026-12-30')] });
  const busy = item('pasi', { events: [1, 2, 3, 4, 5].map((n) => ev('etapa', `2026-11-2${n}`, n * 10)) });
  const kept = forPage([...many, far, busy], TODAY, 5);
  const keys = kept.map((i) => i.key);
  assert.ok(keys.includes('termen-departe'), 'termenul intră prin lista termenelor');
  assert.ok(keys.length <= 10);
  const all = forPage([...many, far, busy], TODAY, 50);
  assert.deepEqual(
    all.find((i) => i.key === 'pasi').events.map((e) => e.weight),
    [50, 40, 30],
  );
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
  assert.equal(chamberStep('trimitere la Presedintele României pentru promulgare')?.weight, 85);
  assert.equal(chamberStep('primire aviz de la: Comisia juridică, de disciplină și imunități'), null);
  assert.equal(chamberStep('înscris pe ordinea de zi a plenului Camerei Deputatilor (sub rezerva depunerii raportului)'), null);
});
