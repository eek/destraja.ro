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
  rewordsTitle,
  sentFromHistory,
  sentFromStates,
  sentences,
  shorten,
  summaryLine,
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

test('sentences: punctul din „art. 5”, „alin. (2)” sau „lei/an).” nu încheie fraza decât dacă urmează una nouă', () => {
  assert.deepEqual(sentences('Modifică art. 310 Cod fiscal și alin. (5). Totuși, H.G. Nr. 5 rămâne. Plătești 1.200 lei (100 lei/lună).'), [
    'Modifică art. 310 Cod fiscal și alin. (5).',
    'Totuși, H.G. Nr. 5 rămâne.',
    'Plătești 1.200 lei (100 lei/lună).',
  ]);
  assert.deepEqual(sentences('„Prima.” Apoi a doua'), ['„Prima.”', 'Apoi a doua']);
  assert.deepEqual(sentences(''), []);
});

test('shorten: la o propoziție nouă dacă rămâne destul, altfel la un cuvânt; nimic atârnat la coadă', () => {
  assert.equal(shorten('scurt', 20), 'scurt');
  const iar = 'Cine urmărește pe cineva prin telefon riscă de la 3 luni la un an de închisoare sau amendă, iar dacă victima e minor, până la un an și 4 luni.';
  assert.equal(shorten(iar, 130), 'Cine urmărește pe cineva prin telefon riscă de la 3 luni la un an de închisoare sau amendă…');
  // O virgulă oarecare nu e o propoziție nouă: „cere ca, în locuințe, …” se taie la un cuvânt.
  assert.equal(shorten('Impune detectoare ieftine acolo unde riscul e cel mai mare și cere ca, în locuințe, controlorii să dea întâi un termen.', 100), 'Impune detectoare ieftine acolo unde riscul e cel mai mare și cere ca, în locuințe, controlorii…');
  // Fără „și”, „de”, „nr.” sau un număr înainte de „…”.
  assert.equal(shorten('Trimiterea a fost înlocuită prin Rectificarea publicată în MO nr. 169 din 2026', 66), 'Trimiterea a fost înlocuită prin Rectificarea publicată în MO…');
  assert.equal(shorten('Riscă de la 3 luni la un an și 4 luni de închisoare', 34), 'Riscă de la 3 luni la un an…');
});

test('rewordsTitle: fraza care repetă titlul cu alte cuvinte', () => {
  const title = 'Plafonul la adaosul pentru alimentele de bază ține până în iunie 2027, iar licențele pentru importurile agricole din Ucraina până la sfârșitul lui 2027';
  assert.equal(rewordsTitle('Menține plafonarea adaosului comercial la alimentele de bază până la 30 iunie 2027 și licențierea importurilor agricole din Ucraina până la 31 decembrie 2027.', title), true);
  assert.equal(rewordsTitle('Solicitanții care au depus cererea după 15 martie 2025 au acum timp până la 15 martie 2027 să depună certificatul.', 'Un an în plus pentru certificatul de limba română'), false);
});

test('summaryLine: o frază scurtă, cu ce e de reproșat când prima e doar verdictul', () => {
  const title = 'Fără camere și microfoane ascunse în casa oamenilor';
  const tldr =
    'Propunerea întărește real protecția locuinței. Totuși, este redactată prea larg: interzice filmarea și înregistrarea ambientală în casă și în anchetele pentru terorism, trafic de persoane și de minori. Scopul e legitim.';
  const line = summaryLine({ plainTitle: title, summaryTlDr: tldr });
  assert.ok(line.length <= 180, `${line.length}`);
  assert.match(line, /^Propunerea întărește real protecția locuinței\. Totuși, este redactată prea larg: interzice filmarea .*…$/);
  // O primă frază lungă rămâne singură.
  const long = 'Salariații cercetați disciplinar câștigă garanții reale: dosarul complet și o contestație rapidă la tribunal înainte de sancțiune. Prețul e plătit de angajatori.';
  assert.equal(summaryLine({ plainTitle: 'x', summaryTlDr: long }), 'Salariații cercetați disciplinar câștigă garanții reale: dosarul complet și o contestație rapidă la tribunal înainte de sancțiune.');
  // citizenOneLiner are întâietate, dacă spune mai mult decât titlul.
  assert.equal(summaryLine({ plainTitle: 'Un an în plus pentru certificatul de limba română', citizenOneLiner: 'Cine a cerut cetățenia după 15 martie 2025 are timp până în 2027.', summaryTlDr: long }), 'Cine a cerut cetățenia după 15 martie 2025 are timp până în 2027.');
  assert.match(summaryLine({ plainTitle: 'Plafonul la adaos ține până în iunie 2027', citizenOneLiner: 'Plafonul la adaos se menține până în iunie 2027.', summaryTlDr: long }), /^Salariații/);
  assert.equal(summaryLine({ plainTitle: 'x', summaryTlDr: '' }), null);
});
