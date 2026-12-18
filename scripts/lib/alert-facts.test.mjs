// Ce știe cardul unui proiect din ediția de alerte (scripts/lib/alert-facts.mjs): acordul modelelor, balanța, avizele
// negative, greșelile din text, drumul prin Cameră și când a mai fost proiectul în alerte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  agreementOf,
  balanceOf,
  levelFromScore,
  modelsOf,
  negativeOpinions,
  pathLabel,
  routeOf,
  senateRegistered,
  sentFromHistory,
  sentFromStates,
  trimiteriOf,
} from './alert-facts.mjs';

const verdict = (riskScore, status = 'ok') => ({ status, riskScore, riskLevel: levelFromScore(riskScore) });

test('modelsOf: doar modelele care au răspuns, cu numele de pe site', () => {
  const models = modelsOf({ agy: verdict(8), claude: verdict(5), codex: { status: 'timeout' } });
  assert.deepEqual(
    models.map((m) => [m.name, m.score, m.level]),
    [
      ['Gemini', 8, 'red'],
      ['Claude', 5, 'yellow'],
    ],
  );
});

test('agreementOf: aceleași praguri ca pe site (1,5 și 3 puncte)', () => {
  const of = (...scores) => agreementOf(scores.map((score, i) => ({ name: `m${i}`, score })));
  assert.equal(of(5, 6, 6.5).tone, 'strong');
  assert.equal(of(5, 8, 7).tone, 'partial');
  assert.equal(of(2, 8, 5).tone, 'split');
  assert.equal(of(4).tone, 'single');
  assert.equal(of(5, 8, 7).label, 'acord parțial');
});

test('balanceOf: verdictul de pe cardurile site-ului și nimic pentru o listă învechită', () => {
  const item = (weight, text = 'x') => ({ weight, text, article: null, quote: null });
  const b = (good, bad, fix = null) => ({ good: good.map((w) => item(w)), bad: bad.map((w, i) => item(w, `rău ${i}`)), fix });
  assert.equal(balanceOf(b([3], []), 'green').verdict, 'N-am găsit probleme');
  assert.equal(balanceOf(b([3, 2], [3, 1], { removes: [0], text: '', levelAfter: 'green', scoreAfter: 2 }), 'yellow').verdict, 'Bună, stricată de o parte');
  assert.equal(balanceOf(b([3], [3, 2, 1], { removes: [0, 1, 2], text: '', levelAfter: null, scoreAfter: null }), 'red').verdict, 'Reparabilă');
  assert.equal(balanceOf(b([3, 3], [2, 2]), 'yellow').verdict, 'Mai mult bună');
  assert.equal(balanceOf(b([1], [3, 2]), 'yellow').verdict, 'Cu probleme');
  assert.equal(balanceOf(b([1], [3]), 'red').verdict, 'Rea în ansamblu');
  assert.equal(balanceOf(b([], [3]), 'red').verdict, 'Rea în întregime');
  const ok = balanceOf(b([3, 2], [3, 1]), 'yellow');
  assert.deepEqual([ok.good, ok.bad, ok.worst], [[3, 2], [3, 1], 'rău 0']);
  assert.equal(balanceOf(b([3], [3]), 'yellow', true), null);
  assert.equal(balanceOf(null, 'yellow'), null);
});

test('negativeOpinions: avizele negative din cronologia Senatului, cu diacriticele corecte', () => {
  const timeline = [
    { date: '23-11-2026', action: 'trimis pentru aviz la Consiliul Economic şi Social' },
    { date: '15-12-2026', action: 'primire aviz de la Consiliul Economic şi Social - cu nr. 8105/15.12.2026 (negativ) avizul Consiliului Economic şi Social' },
    { date: '03-12-2026', action: 'primire aviz de la Consiliul Legislativ - cu nr. 993/03.12.2026 (favorabil) avizul Consiliului Legislativ' },
    { date: '04-12-2026', action: 'primire aviz de la Consiliul Legislativ - cu nr. 994/04.12.2026 (negativ) avizul Consiliului Legislativ' },
    { date: '05-12-2026', action: 'primire aviz de la Consiliul Fiscal - cu nr. 90/05.12.2026 opinia Consiliului Fiscal' },
    { date: '16-12-2026', action: 'primire aviz de la Consiliul Economic şi Social - cu nr. 8200/16.12.2026 (negativ) avizul Consiliului Economic şi Social' },
  ];
  assert.deepEqual(negativeOpinions(timeline), [
    { name: 'Consiliul Economic și Social', short: 'CES', date: '2026-12-15' },
    { name: 'Consiliul Legislativ', short: 'Consiliul Legislativ', date: '2026-12-04' },
  ]);
  assert.deepEqual(negativeOpinions([]), []);
});

test('trimiteriOf: fraza greșelii confirmate și proiectele care schimbă aceeași prevedere', () => {
  const data = {
    verified_rows: {
      bills: [
        { bp: '/legi/b728-2026', ch: 'bill_insert_collision', tu: 'art-294^1', tc: 'Codul fiscal' },
        { bp: '/legi/b700-2026', ch: 'bill_insert_collision', tu: 'art-1', tc: 'Legea X' },
      ],
      conflicts: [
        { id: 'BC-1', bills: [{ bill_path: '/legi/b718-2026' }, { bill_path: '/camera/plx-715-2026' }] },
        { id: 'BC-2', bills: [{ bill_path: '/legi/b673-2026' }, { bill_path: '/legi/b718-2026' }, { bill_path: '/camera/plx-715-2026' }] },
      ],
    },
  };
  const headline = (r) => `Adaugă ${r.tu} în ${r.tc}.`;
  assert.deepEqual(trimiteriOf(data, '/legi/b728-2026', headline), { errors: ['Adaugă art-294^1 în Codul fiscal.'], overlaps: [] });
  assert.deepEqual(trimiteriOf(data, '/legi/b718-2026', headline).overlaps, [
    { path: '/camera/plx-715-2026', label: 'PL-x 715/2026' },
    { path: '/legi/b673-2026', label: 'B673/2026' },
  ]);
  assert.deepEqual(trimiteriOf(null, '/legi/b1-2026', headline), { errors: [], overlaps: [] });
  assert.equal(pathLabel('/camera/bp-929-2026'), 'BP 929/2026');
});

test('routeOf: votul Camerei de dinaintea înregistrării la Senat; pașii de la Senat nu contează', () => {
  const camera = (timeline, cameraDecizionala = 'Senatul') => ({ cameraDecizionala, fisa: { timeline } });
  const senateOn = senateRegistered([{ date: '10-12-2026', action: 'Înregistrat la Senat pentru dezbatere cu nr.b740' }]);
  assert.equal(senateOn, '2026-12-10');
  assert.deepEqual(
    routeOf(
      camera([
        { camera: 'Camera Deputaților', data: '01.10.2026', actiune: 'prezentare în Biroul Permanent' },
        { camera: 'Camera Deputaților', data: '03.12.2026', actiune: 'Adoptat de Camera Deputaților' },
        { camera: 'Senat', data: '10.12.2026', actiune: 'adoptat de Senat' },
      ]),
      senateOn,
    ),
    { vote: 'adoptat', date: '2026-12-03', decides: 'senat' },
  );
  assert.equal(routeOf(camera([{ camera: 'Camera Deputaților', data: '16.12.2026', actiune: 'prezentare în Biroul Permanent' }, { camera: 'Senat', data: '16.12.2026', actiune: 'înaintat la Senat' }]), senateOn), null);
  assert.equal(routeOf(camera([{ camera: 'Camera Deputaților', data: '12.12.2026', actiune: 'adoptat' }]), senateOn), null);
  assert.equal(routeOf(camera([{ camera: 'Camera Deputaților', data: '01.12.2026', actiune: 'respins' }], 'Camera Deputaților'), senateOn).decides, 'camera');
  assert.equal(routeOf(null, senateOn), null);
});

test('sentFromStates: ziua în care un proiect a intrat prima dată în evidență, cu nivelul de atunci', () => {
  const states = [
    { day: '2026-11-17', bills: { 'B1/2026': 'green', 'B2/2026': 'red' } },
    { day: '2026-11-18', bills: { 'B1/2026': 'green', 'B2/2026': 'red', 'B643/2026': 'yellow' } },
    { day: '2026-11-19', bills: { 'B1/2026': 'green', 'B2/2026': 'red', 'B643/2026': 'yellow', 'B648/2026': 'green' } },
    { day: '2026-11-20', bills: { 'B1/2026': 'green', 'B2/2026': 'red', 'B643/2026': 'yellow', 'B648/2026': 'yellow' } },
    { day: '2026-12-16', bills: { 'B1/2026': 'green', 'B700/2026': 'red' } },
  ];
  // Prima stare e doar punctul de plecare; ziua de azi și cele de după nu contează.
  assert.deepEqual(sentFromStates(states, '2026-12-16'), {
    'B643/2026': { day: '2026-11-18', level: 'yellow' },
    'B648/2026': { day: '2026-11-19', level: 'green' },
  });
  assert.deepEqual(sentFromStates(states.slice(0, 1), '2026-12-16'), {});
});

test('sentFromHistory: stările din git, de la cea mai veche, plus starea citită acum', () => {
  const commits = {
    c3: { day: '2026-11-19', bills: { 'B1/2026': 'green', 'B648/2026': 'green' } },
    c2: { day: '2026-11-18', bills: { 'B1/2026': 'green' } },
    c1: 'stricat',
  };
  const calls = [];
  const run = (root, args) => {
    calls.push(args[0]);
    if (args[0] === 'log') return 'c3\nc2\nc1\n';
    const v = commits[args[1].split(':')[0]];
    return typeof v === 'string' ? '{' : JSON.stringify(v);
  };
  const current = { day: '2026-11-20', bills: { 'B1/2026': 'green', 'B648/2026': 'green', 'B650/2026': 'yellow' } };
  assert.deepEqual(sentFromHistory('/repo', '2026-11-21', current, { run }), {
    'B648/2026': { day: '2026-11-19', level: 'green' },
    'B650/2026': { day: '2026-11-20', level: 'yellow' },
  });
  assert.equal(calls[0], 'log');
  // Fără git: nimic, fără eroare.
  assert.deepEqual(sentFromHistory('/repo', '2026-11-21', null, { run: () => null }), {});
});
