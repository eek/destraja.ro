// Voturile din plen: citirea paginilor de pe senat.ro, regulile din votes.mjs și toate fișierele din data/votes. Un test
// care cade aici înseamnă un om cu nume pus lângă un vot care nu e al lui.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCdepIndex } from './cdep-index.mjs';
import { parseVote } from './cdep.mjs';
import { sameBillTitle } from './senat-link.mjs';
import { parseSenatVote, senatGroup, senatSheetTitle } from './senat-votes.mjs';
import { mpAliases } from './semnaturi.mjs';
import { voteBills, voteMeaning, voteProblems, votesProblems } from './votes.mjs';

register('./ts-resolve.mjs', import.meta.url);
const { majorityNote, resultHeadline, totalsSentence } = await import('../../src/lib/vote-text.ts');
const { dissenters, formerGroups } = await import('../../src/lib/votes-groups.ts');
const { computeMpStats, mpKey } = await import('../../src/lib/stats.ts');

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data');

// Pagina unui vot, ca VoturiPlenDetaliu.aspx, cu câți senatori trebuie. `times`: de câte ori e adunat tabelul grupurilor.
const X = { pentru: 0, contra: 1, abtinere: 2, 'nu a votat': 3 };
function votePage(members, { times = 1 } = {}) {
  const cells = (n) => n.map((x) => `<td>${x || ''}</td>`).join('');
  const count = (list) => Object.keys(X).map((v) => list.filter((m) => m[2] === v).length);
  const all = count(members);
  const groups = [...new Set(members.map((m) => m[1]))];
  return `<h2>VOTUL ELECTRONIC  din 29/06/2026<br/>L318/2026<br/> vot final</h2><h4>L318/2026</h4><h5>Propunere legislativă pentru Conturile Individuale</h5>
    <ul><li>Prezenţi: <strong>${all.reduce((a, b) => a + b)}</strong></li><li>Pentru: <strong>${all[0]}</strong></li><li>Contra: <strong>${all[1]}</strong></li><li>Abţineri: <strong>${all[2]}</strong></li><li>Prezent - Nu au votat: <strong>${all[3]}</strong></li></ul>
    <table class="display responsive-table" style="width: 100%"><thead><tr><th>Grup</th> <th>Pentru</th></tr></thead>
    ${groups.map((g) => `<tr><td><img src='x.png' />${g}</td>${cells(count(members.filter((m) => m[1] === g)).map((n) => n * times))}</tr>`).join('')}</table>
    <table class="display responsive-table" style="width: 100%"><thead><tr><th>Nume</th></tr></thead>
    ${members.map(([name, g, v], i) => `<tr><td><a href='FisaSenator.aspx?ParlamentarID=b9c904e7-969f-4126-b0e1-0ebd3a0000${i + 10}'>${name.split(' ')[0]}</a></td><td>${name.split(' ')[1]}</td><td>${g}</td>${cells([0, 1, 2, 3].map((c) => (c === X[v] ? 'X' : '')))}<td>vot electronic</td></tr>`).join('')}</table>`;
}
const SENATORS = [
  ['BICĂ Andra', 'PSD', 'pentru'],
  ['POP Ana', 'PSD', 'pentru'],
  ['RUS Dan', 'PNL', 'contra'],
  ['BEM Cristian', 'PIR', 'abtinere'],
  ['ABSENT Ion', 'PNL', 'fără vot'],
];

test('Senatul: tabelul grupurilor dublat pe senat.ro (PL-x 545/2026) se numără din lista nominală', () => {
  const once = parseSenatVote(votePage(SENATORS));
  const twice = parseSenatVote(votePage(SENATORS, { times: 2 }));
  assert.equal(once.totals.prezenti, 4);
  assert.deepEqual(twice.parties, once.parties);
  assert.deepEqual(twice.parties.map((p) => [p.party, p.prezenti]), [['PSD', 2], ['PNL', 1], ['PACE', 1]]);
});

test('Senatul: fișa care trimite la două proiecte (L588/2025: PL-x 34 și PL-x 35/2026) e a celui cu același titlu', () => {
  const html = '<div class="lista-legis-table-title-container"><p class="x"><b>Proiect de lege privind aprobarea Ordonanței de urgențã a Guvernului nr.74/2025 pentru prorogarea unor termene</b></p></div>';
  const title = senatSheetTitle(html);
  assert.equal(sameBillTitle('Proiect de Lege privind aprobarea Ordonanţei de urgenţă a Guvernului nr.74/2025 pentru prorogarea unor termene', title), true);
  assert.equal(sameBillTitle('Proiect de Lege privind aprobarea Ordonanţei de urgenţă a Guvernului nr.76/2025 pentru modificarea unor acte normative', title), false);
});

test('Senatul: grupul din lista oficială a senatorilor', () => {
  assert.equal(senatGroup('Grupul parlamentar al Partidului Naţional Liberal'), 'PNL');
  assert.equal(senatGroup('Grupul parlamentar al Uniunii Democrate Maghiare din România'), 'UDMR');
  assert.equal(senatGroup('Grupul parlamentar Alianța pentru Unirea Românilor'), 'AUR');
  assert.equal(senatGroup('Grupul parlamentar al Uniunii Salvați România'), 'USR');
  assert.equal(senatGroup('Senatori neafiliați'), 'Neafiliați');
  assert.equal(senatGroup('Grupul parlamentar al unui partid nou'), null);
});

test('legea care respinge ordonanța: „pentru” înseamnă pentru respingere', () => {
  assert.deepEqual(voteMeaning('vot final', 'legea pentru respingerea ordonantei adoptata de Senat'), { question: 'respingere', result: 'respins' });
  assert.deepEqual(voteMeaning('vot final', 'adoptat de Senat rezultat vot pentru= 66'), { question: 'adoptare', result: 'adoptat' });
  assert.deepEqual(voteMeaning('raport de respingere', 'respins de Senat'), { question: 'respingere', result: 'respins' });
  assert.deepEqual(voteMeaning('Adoptare', 'vot final adoptare - nu a fost întrunită majoritatea simplă'), { question: 'adoptare', result: 'fara-majoritate' });
});

const vote = (over = {}) => ({
  chamber: 'senat',
  id: 'a',
  date: '2026-03-09',
  question: 'adoptare',
  result: 'adoptat',
  totals: { prezenti: 2, pentru: 2, contra: 0, abtineri: 0, nuAuVotat: 0 },
  parties: [{ party: 'PSD', prezenti: 2, pentru: 2, contra: 0, abtineri: 0, nuAuVotat: 0 }],
  members: [
    { name: 'Pop Ana', party: 'PSD', vote: 'pentru', mp: 'pop-ana' },
    { name: 'Rus Dan', party: 'PSD', vote: 'pentru', mp: 'rus-dan' },
  ],
  ...over,
});

test('un vot care nu se adună nu e bun de publicat', () => {
  assert.deepEqual(voteProblems(vote()), []);
  assert.match(voteProblems(vote({ parties: [{ party: 'PSD', prezenti: 4, pentru: 4, contra: 0, abtineri: 0, nuAuVotat: 0 }] }))[0], /grupurile/);
  assert.match(voteProblems(vote({ members: vote().members.slice(1) }))[0], /lista nominală/);
  assert.match(voteProblems(vote({ members: [vote().members[0], vote().members[0]] }))[0], /de două ori/);
});

test('426 de parlamentari sunt prea mulți pentru Cameră, nu și pentru o ședință comună (bugetul, PL-x 184/2026)', () => {
  const members = Array.from({ length: 426 }, (_, i) => ({ name: `P ${i}`, party: 'PSD', vote: 'pentru', mp: `p-${i}` }));
  const totals = { prezenti: 426, pentru: 426, contra: 0, abtineri: 0, nuAuVotat: 0 };
  const v = vote({ chamber: 'cdep', totals, parties: [{ party: 'PSD', ...totals }], members });
  assert.match(voteProblems(v)[0], /426 de parlamentari, iar locuri sunt 331/);
  assert.deepEqual(voteProblems({ ...v, joint: true }), []);
});

test('Camera: lista cu senatori înseamnă ședință comună', () => {
  const row = (idm, cam, name, kind, group) => `<tr><td><a href="structura2015.mp?idm=${idm}&cam=${cam}&leg=2024">${name}</a></td><td>${kind}</td><td>${group}</td><td>DA</td></tr>`;
  const page = (rows) => `<h1>Vot electronic 20 martie 2026, ora 12:54</h1><table>${rows.join('')}</table>`;
  const joint = parseVote(page([row(1, 2, 'Popa Ana', 'deputat', 'PSD'), row(1, 1, 'Bem Cristian', 'senator', 'PACE')]));
  assert.equal(joint.joint, true);
  // idm-ul unui senator e din alt șir: nu-l păstrăm, ca să nu ajungă pe pagina unui deputat.
  assert.deepEqual(joint.members.map((m) => [m.nume, m.idm]), [['Popa Ana', 1], ['Bem Cristian', undefined]]);
  assert.equal(parseVote(page([row(1, 2, 'Popa Ana', 'deputat', 'PSD')])).joint, undefined);
});

test('un vot e al unui singur proiect și nu e dinaintea lui (votul lui L646/2025 la B549/2026)', () => {
  const bills = voteBills(
    [{ slug: 'plx-182-2026', inregistrat: '2026-03-11' }, { slug: 'plx-774-2026', inregistrat: '2026-11-23', senat: 'b517-2026' }],
    [{ slug: 'b549-2026', timeline: [{ date: '07-10-2026', action: 'Înregistrat la Senat pentru dezbatere cu nr.b549' }] }],
  );
  const file = (slug, page, v) => ({ slug, page, votes: [v] });
  const problems = votesProblems(
    [file('plx-182-2026', '/camera/plx-182-2026', vote()), file('b549-2026', '/legi/b549-2026', vote()), file('plx-774-2026', '/camera/plx-774-2026', vote({ id: 'b' }))],
    bills,
  );
  assert.equal(problems.length, 3);
  assert.match(problems[0], /b549-2026.*dinaintea înregistrării/);
  assert.match(problems[1], /b549-2026.*e și la plx-182-2026/);
  assert.match(problems[2], /plx-774-2026: fișierul nu e al niciunui proiect cu pagină/);
});

const count = (vote, n, party, from = 0) => Array.from({ length: n }, (_, i) => ({ name: `${party} ${from + i}`, party, vote, mp: `${party}-${from + i}`.toLowerCase() }));

test('„altfel decât grupul”: doar cine a votat altfel, într-un grup cu o poziție clară', () => {
  const members = [
    ...count('pentru', 8, 'PNL'),
    ...count('contra', 1, 'PNL', 8),
    // Prezent, dar n-a votat; listat fără niciun X: niciunul n-a votat altfel.
    ...count('nu a votat', 1, 'PNL', 9),
    ...count('fără vot', 5, 'PNL', 10),
    // Un grup împărțit n-are de la cine să se abată.
    ...count('pentru', 5, 'USR'),
    ...count('contra', 4, 'USR', 5),
  ];
  assert.deepEqual(dissenters({ members }, () => null).map((d) => [d.member.name, d.majorityVote]), [['PNL 8', 'pentru']]);
});

test('„altfel decât grupul”: cine s-a mutat în ziua votului nu apare la grupul vechi (Borțun, PACE → PNL, 29 iunie 2026)', () => {
  const members = [...count('contra', 6, 'PACE'), { name: 'Borțun Ștefan', party: 'PACE', vote: 'pentru', mp: 'bortun-stefan' }];
  assert.equal(dissenters({ members }, () => 'PACE').length, 1);
  assert.equal(dissenters({ members }, (mp) => (mp === 'bortun-stefan' ? 'PNL' : 'PACE')).length, 0);
});

test('grupurile de dinainte, din voturi și din lista oficială (Gorghiu, PNL → neafiliată)', () => {
  const at = (date, group) => ({ date, group });
  assert.deepEqual(formerGroups([at('2026-02-04', 'PNL'), at('2026-11-25', 'PNL')], 'Neafiliați'), [{ group: 'PNL', until: '2026-11-25' }]);
  assert.deepEqual(formerGroups([at('2026-02-04', 'PNL')], 'PNL'), []);
  assert.deepEqual(
    formerGroups([at('2026-02-04', 'PACE'), at('2026-10-21', 'PACE'), at('2026-11-02', 'Neafiliați'), at('2026-12-07', 'PSD')], 'PSD').map((g) => g.group),
    ['PACE', 'Neafiliați'],
  );
});

test('respins cu mai multe voturi pentru decât contra: pagina spune ce majoritate a lipsit', () => {
  const totals = (pentru, contra, abtineri) => ({ pentru, contra, abtineri, nuAuVotat: 0, prezenti: pentru + contra + abtineri });
  const v = { chamber: 'senat', question: 'adoptare', result: 'respins', totals: totals(55, 54, 1) };
  assert.match(majorityNote(v, null), /A primit 55 de voturi pentru, dar avea nevoie de cel puțin 56: mai mult de jumătate din cei 110 senatori prezenți/);
  assert.match(majorityNote({ ...v, totals: totals(66, 2, 38) }, true), /lege organică .* toți senatorii/);
  // Peste jumătate din cei prezenți și lege ordinară: nu știm de ce a căzut, deci nu spunem nimic.
  assert.equal(majorityNote({ ...v, totals: totals(66, 2, 38) }, false), null);
  assert.equal(majorityNote({ ...v, result: 'adoptat' }, null), null);
  assert.equal(majorityNote({ ...v, question: 'respingere' }, null), null);
});

test('bugetul e votat de Parlament, nu de „426 de deputați”', () => {
  const v = { chamber: 'cdep', joint: true, question: 'adoptare', result: 'adoptat', official: '', totals: { prezenti: 426, pentru: 295, contra: 126, abtineri: 4, nuAuVotat: 1 } };
  assert.equal(resultHeadline(v), 'Parlamentul l-a adoptat, în ședință comună');
  assert.match(totalsSentence(v), /426 de parlamentari prezenți/);
});

test('același om scris în două feluri are o singură pagină, a numelui de pe lista oficială', () => {
  const c = (source, officialName) => ({ matched: true, source, officialName });
  assert.deepEqual(mpAliases({ 'Brian Cristian': c('idm=1', 'Cristian Brian'), 'Cristian Brian': c('idm=1', 'Cristian Brian'), 'Pop Ana': c('idm=2', 'POP Ana') }), {
    'brian-cristian': 'cristian-brian',
  });
  assert.equal(mpKey('Brian Cristian'), mpKey('Cristian Brian'));
  const analysis = { consensus: { riskLevel: 'green', riskScore: 1 } };
  const bill = (id, name) => ({ id, analysis, initiators: [{ name, party: 'USR', role: 'deputat' }] });
  const [mp, ...rest] = computeMpStats([bill('a', 'Brian Cristian'), bill('b', 'Cristian Brian')]);
  assert.equal(rest.length, 0);
  assert.deepEqual([mp.name, mp.slug, mp.billsCount], ['Cristian Brian', 'cristian-brian', 2]);
});

test('data/votes: toate voturile publicate se adună și fiecare e al unui singur proiect', () => {
  const dir = path.join(DATA, 'votes');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  assert.ok(files.length > 600);
  const bills = voteBills(readCdepIndex(DATA).proiecte, JSON.parse(fs.readFileSync(path.join(DATA, 'senat-bills.json'), 'utf8')));
  assert.deepEqual(votesProblems(files, bills), []);
});
