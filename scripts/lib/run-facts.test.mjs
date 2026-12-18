import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { actLabel, billLabel, factsFromLog, handTodo, laneOf, LANES, missingAnalysisIssue, parseRunLog, runRecorder, sourceTodos, staleLine, timeline, unitLabel } from './run-facts.mjs';
import { dayChart, duration, runEmail } from '../../email/run-report.mjs';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'run-log');
// Jurnalul din 17 decembrie 2026, doar rândurile cu oră și câteva rânduri de ieșire, fără comenzi și căi.
const LOG = fs.readFileSync(path.join(DIR, '2026-12-17.log'), 'utf8');
const STATE = JSON.parse(fs.readFileSync(path.join(DIR, 'verify-bill-findings-state.json'), 'utf8'));
const DAY = '2026-12-17';
const at = (hhmm) => Date.parse(`${DAY}T${hhmm}:00+02:00`);

test('parseRunLog: pașii, somnul, rețeaua și rezumatul din 17 decembrie', () => {
  const run = parseRunLog(LOG, DAY);
  assert.equal(run.steps.length, 87);
  assert.equal(new Date(run.start).toISOString(), '2026-12-17T07:42:54.000Z');
  assert.equal(new Date(run.end).toISOString(), '2026-12-17T20:22:38.000Z');
  const b731 = run.steps.find((s) => s.name === 'Analiză B731/2026');
  assert.equal(b731.slept, (2 * 60 + 27) * 60);
  assert.match(b731.out, /a răspuns doar claude/);
  // Somnul din jurnalele vechi stă la începutul pasului: 12:40:58 → 15:07:58.
  assert.deepEqual(run.sleeps[0], [at('12:40') + 58_000, at('15:07') + 58_000]);
  assert.deepEqual(run.waits, [[at('09:42') + 54_000, at('10:23') + 46_000]]);
  assert.match(run.summary, /^23 proiecte noi, Senat: de pe VM/);
  assert.equal(run.steps.filter((s) => s.name === 'Sincronizare GitHub' && !s.ok).length, 4);
});

test('parseRunLog: rândurile „💤” au întâietate față de somnul pus la începutul pasului', () => {
  const log = [
    '[09:30:00] === Actualizarea din 2026-12-18 ===',
    '[09:30:01] ▶ Senat: …',
    '[11:02:10] 💤 Mac-ul a dormit 09:40–11:02 (1 h 22 min)',
    '[11:05:00] ✓ Senat (5699s; Mac-ul a dormit 1 h 22 min)',
    '[11:05:01] === Gata: 0 proiecte noi ===',
  ].join('\n');
  const run = parseRunLog(log, '2026-12-18');
  assert.deepEqual(run.sleeps, [[Date.parse('2026-12-18T09:40:10+02:00'), Date.parse('2026-12-18T11:02:10+02:00')]]);
});

test('parseRunLog: vara ora României e UTC+3, iar după miezul nopții ziua trece mai departe', () => {
  const log = ['[23:50:00] === Actualizarea din 2026-07-01 ===', '[23:50:01] ▶ Build: …', '[00:10:00] ✓ Build (1199s)', '[00:10:01] === Gata: publicat ==='].join('\n');
  const run = parseRunLog(log, '2026-07-01');
  assert.equal(new Date(run.start).toISOString(), '2026-07-01T20:50:00.000Z');
  assert.equal(new Date(run.end).toISOString(), '2026-07-01T21:10:01.000Z');
});

test('culoarele: pașii cunoscuți, iar un pas nou rămâne lângă cel dinainte', () => {
  const lane = (name, prev) => LANES[laneOf(name, prev)].key;
  assert.equal(lane('Senat'), 'senat');
  assert.equal(lane('Analiză B731/2026'), 'ai');
  assert.equal(lane('Camera: analize'), 'ai');
  assert.equal(lane('Camera: ordinile de zi'), 'camera');
  assert.equal(lane('Poziția presei'), 'presa');
  assert.equal(lane('Ordonanțe: anii vechi'), 'docs');
  assert.equal(lane('Ordonanțe: recuperare'), 'ai');
  assert.equal(lane('Alerte e-mail: ediția din 2026-12-16'), 'publish');
  assert.equal(lane('Sincronizare GitHub'), 'git');
  assert.equal(lane('Un pas nou', 2), 'camera');
});

test('factsFromLog: e-mailul din 17 decembrie, cu ce e de făcut și ce n-a mers', () => {
  const facts = factsFromLog(parseRunLog(LOG, DAY), { day: DAY, handState: STATE });
  assert.deepEqual(facts.numbers, { newBills: 23, emails: 278 });
  assert.equal(facts.published, true);
  assert.equal(new Date(Date.parse(facts.start) + facts.publishedAt * 1000).toISOString(), '2026-12-17T19:24:59.000Z');
  assert.deepEqual(facts.todo.map((t) => t.key), ['hand', 'reports', 'source']);
  const reports = facts.todo.find((t) => t.key === 'reports');
  assert.equal(reports.href, 'https://destraja.ro/admin/rapoarte?status=review');
  const source = facts.todo.find((t) => t.key === 'source');
  assert.equal(source.href, 'https://destraja.ro/camera/plx-51-2026#documente');
  assert.equal(source.detail, 'se37.pdf · textul e același');
  assert.deepEqual(facts.issues, [
    { title: 'B731/2026 n-are analiză', why: 'Mac-ul a dormit în timpul ei (2 h 27 min); Gemini și ChatGPT n-au răspuns.', next: 'Se reia mâine.' },
    {
      title: 'datele n-au ajuns pe GitHub',
      why: '1Password n-a dat cheia pentru GitHub, nici după 4 încercări, la 10 minute una de alta.',
      next: 'Commit-ul e pe Mac și pleacă la rularea de mâine; sau acum, cu git push.',
    },
  ]);
  assert.ok(facts.minor.includes('Senat: de pe VM, lista din 07:30'));
  assert.ok(facts.minor.includes('învechite: 500 analize, 13 scoruri pe forme, 13 comparații de forme, 159 liste „ce e bine și ce strică”'));
  assert.deepEqual(facts.timeline.longest.map((s) => s.name), ['Poziția presei', 'Senat', 'Documente: surse', 'Senat: documentele noi']);
  assert.ok(JSON.stringify(facts).length < 8000);
});

test('factsFromLog cu upTo: rularea la 18:00, cu pasul în lucru', () => {
  const facts = factsFromLog(parseRunLog(LOG, DAY), { day: DAY, upTo: at('18:00') });
  assert.equal(facts.end, undefined);
  assert.equal(facts.now.step, 'Poziții');
  assert.equal(LANES[facts.now.lane].key, 'presa');
  assert.equal(new Date(Date.parse(facts.start) + facts.now.at * 1000).toISOString(), '2026-12-17T15:51:38.000Z');
});

test('runRecorder: faptele de pe drum și de la sfârșit', () => {
  const t0 = at('09:30');
  const rec = runRecorder({ start: t0 });
  const a = rec.stepStart('Senat', t0 + 1000);
  rec.stepEnd(a, { ok: true, slept: 0 }, t0 + 1000 + 20 * 60_000);
  const b = rec.stepStart('Analiză B1/2026', t0 + 21 * 60_000);
  let facts = rec.facts();
  assert.deepEqual(facts.now, { step: 'Analiză B1/2026', lane: 1, at: 21 * 60 });
  assert.equal(facts.published, undefined);
  rec.sleep(t0 + 25 * 60_000, t0 + 85 * 60_000);
  rec.stepEnd(b, { ok: false, slept: 3600 }, t0 + 90 * 60_000);
  rec.issue(missingAnalysisIssue('B1/2026', { tail: '   ├─ AGY: cod 1\n   ├─ Claude: Scor 3/10\n   └─ Codex: cod 1\n⏳ B1/2026: a răspuns doar claude; analiza nouă așteaptă celelalte modele (ziua 2 din 2), răspunsul e păstrat', slept: 3600 }));
  rec.published(true, t0 + 100 * 60_000);
  facts = rec.facts({ end: t0 + 110 * 60_000 });
  assert.equal(facts.now, undefined);
  assert.equal(facts.published, true);
  assert.equal(facts.publishedAt, 6000);
  assert.deepEqual(facts.timeline.sleeps, [[1500, 5100]]);
  assert.deepEqual(facts.timeline.segs, [[0, 1, 1201], [1, 1260, 5400]]);
  assert.deepEqual(facts.issues[0], {
    title: 'B1/2026 n-are analiză',
    why: 'Mac-ul a dormit în timpul ei (1 h); Gemini și ChatGPT n-au răspuns.',
    next: 'Se reia mâine; dacă răspunde tot un singur model, se publică doar cu el.',
  });
  // Fără publicare (pauză sau --no-deploy) starea e null, nu „nepublicat”.
  assert.equal(runRecorder({ start: t0 }).facts({ end: t0 + 1000 }).published, null);
});

test('timeline: bucățile apropiate de pe același culoar se unesc; pașii scurți nu sunt „lungi”', () => {
  const tl = timeline([
    { name: 'A', lane: 0, from: 0, to: 600 },
    { name: 'B', lane: 0, from: 650, to: 700 },
    { name: 'C', lane: 0, from: 2000, to: 2100 },
    { name: 'D', lane: 2, from: 2100, to: 5000, slept: 2000 },
  ]);
  assert.deepEqual(tl.segs, [[0, 0, 700], [0, 2000, 2100], [2, 2100, 5000]]);
  assert.deepEqual(tl.longest.map((s) => s.name), ['D', 'A']);
});

test('etichetele: proiecte, legi și prevederi', () => {
  assert.equal(billLabel('b618-2026'), 'B618/2026');
  assert.equal(billLabel('plx-51-2026'), 'PL-x 51/2026');
  assert.equal(billLabel('oug-3-2026'), 'OUG 3/2026');
  assert.equal(actLabel('lege-225-2015'), 'Legea 225/2015');
  assert.equal(unitLabel('art-76/alin-4^1/lit-e'), 'art. 76 alin. (4^1) lit. e)');
  assert.equal(unitLabel('anexa-4^2'), 'anexa 4^2');
  assert.equal(staleLine({ analysis: { stale: 3 }, forms: { stale: 0 } }), 'învechite: 3 analize');
  assert.equal(duration(59), '1 min');
  assert.equal(duration(3600 + 25 * 60), '1 h 25 min');
});

test('handTodo: doar cele de azi, unite pe proiect, lege și motiv', () => {
  const todo = handTodo(STATE, DAY);
  assert.equal(todo.title, '4 semnalări de verificat de mână');
  assert.match(todo.detail, /verify-bill-findings-state\.json; mai așteaptă 3 din zilele trecute/);
  assert.equal(todo.lines.length, 3);
  assert.deepEqual(todo.lines[0], {
    label: 'PL-x 187/2024',
    href: 'https://destraja.ro/camera/plx-187-2024',
    text: 'modifică art. 76 alin. (4^1) lit. e) și art. 142 din Legea 225/2015, care lipsesc din arhivă',
    note: 'nu am putut citi forma de azi a legii din arhivă',
  });
  assert.equal(handTodo(STATE, '2026-12-18'), null);
});

test('sourceTodos: un card pe proiect, cu pagina lui', () => {
  const todos = sourceTodos([
    { path: 'b700-2026/expunere_x.pdf', text: true },
    { path: 'b700-2026/aviz_CL.pdf', text: false },
  ]);
  assert.equal(todos.length, 1);
  assert.equal(todos[0].title, 'B700/2026: 2 documente schimbate la sursă');
  assert.equal(todos[0].href, 'https://destraja.ro/legi/b700-2026');
  assert.match(todos[0].detail, /textul s-a schimbat/);
});

// --- e-mailul ------------------------------------------------------------------------------------

const FACTS = factsFromLog(parseRunLog(LOG, DAY), { day: DAY, handState: STATE });
const PROBLEMS = ['1 fără analiză', 'datele n-au ajuns pe GitHub'];

test('runEmail: raportul de la sfârșit, cu butoane spre locul unde se face fiecare lucru', () => {
  const { subject, html, text } = runEmail({ kind: 'failed', day: DAY, facts: JSON.stringify(FACTS), problems: PROBLEMS });
  assert.equal(subject, '17 dec.: publicat · 3 de făcut · 2 probleme');
  assert.match(html, /href="https:\/\/destraja\.ro\/admin\/rapoarte\?status=review"[^>]*>Decide în panou</);
  assert.match(html, /href="https:\/\/destraja\.ro\/camera\/plx-51-2026#documente"/);
  assert.match(html, /Mac-ul a dormit/);
  assert.doesNotMatch(html, /<(script|svg|img(?![^>]*email\/logo-light\.png))/i);
  // Gmail taie mesajele de peste 102 KB.
  assert.ok(Buffer.byteLength(html) < 90_000, `${Buffer.byteLength(html)} octeți`);
  // Rapoartele întâi, semnalările de mână la urmă.
  assert.ok(html.indexOf('2 rapoarte de decis') < html.indexOf('un document schimbat') && html.indexOf('un document schimbat') < html.indexOf('semnalări de verificat'));
  assert.match(text, /Decide în panou: https:\/\/destraja\.ro\/admin\/rapoarte\?status=review/);
  assert.match(text, /B731\/2026 n-are analiză\. Mac-ul a dormit în timpul ei \(2 h 27 min\); Gemini și ChatGPT n-au răspuns\. → Se reia mâine\./);
});

test('runEmail: rapoartele luate din D1 la trimitere', () => {
  const live = runEmail({ kind: 'failed', day: DAY, facts: FACTS, problems: PROBLEMS, live: { reports: { count: 3, bills: ['B618/2026', 'PL-x 51/2026'] } } });
  assert.match(live.html, /3 rapoarte de decis/);
  assert.match(live.html, /nelămurite de modele: B618\/2026, PL-x 51\/2026/);
  const decided = runEmail({ kind: 'failed', day: DAY, facts: FACTS, problems: PROBLEMS, live: { reports: { count: 0, bills: [] } } });
  assert.doesNotMatch(decided.html, /rapoarte de decis/);
  assert.equal(decided.subject, '17 dec.: publicat · 2 de făcut · 2 probleme');
});

test('runEmail: nepublicat și fără publicare', () => {
  const failed = runEmail({ kind: 'failed', day: DAY, facts: { ...FACTS, published: false }, problems: PROBLEMS });
  assert.equal(failed.subject, '17 dec.: NEPUBLICAT · 3 de făcut · 2 probleme');
  assert.match(failed.html, /Nepublicat: site-ul a rămas cu datele de ieri/);
  const paused = runEmail({ kind: 'failed', day: DAY, facts: { ...FACTS, published: null, paused: true }, problems: PROBLEMS });
  assert.match(paused.subject, /^17 dec\.: publicare oprită/);
});

test('runEmail: textul faptelor e scăpat, iar linkurile din afara site-ului nu ajung în e-mail', () => {
  const facts = { ...FACTS, todo: [{ title: '<b>x</b>', href: 'https://rau.example/x', cta: 'Hai' }], issues: [{ title: 'a & b <i>' }] };
  const { html } = runEmail({ kind: 'failed', day: DAY, facts, problems: ['a'] });
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.match(html, /A &amp; b &lt;i&gt;/);
  assert.doesNotMatch(html, /rau\.example/);
});

test('runEmail: fără fapte (rând vechi), e-mailul se scrie din rezumat', () => {
  const { subject, html } = runEmail({ kind: 'failed', day: DAY, facts: null, summary: '23 proiecte noi, publicat', problems: PROBLEMS });
  assert.equal(subject, '17 dec.: 2 probleme');
  assert.match(html, /Rezumatul rulării: 23 proiecte noi, publicat\./);
  assert.match(html, /<li[^>]*>datele n-au ajuns pe GitHub<\/li>/);
  assert.equal(runEmail({ kind: 'failed', day: DAY, facts: '{"v":2}', problems: PROBLEMS }).subject, '17 dec.: 2 probleme');
  assert.equal(runEmail({ kind: 'missing', day: DAY }).subject, '17 dec.: n-a pornit');
});

test('runEmail: nu s-a terminat, cu pasul în lucru și bara de până acum', () => {
  const facts = factsFromLog(parseRunLog(LOG, DAY), { day: DAY, upTo: at('18:00') });
  const { subject, html, text } = runEmail({ kind: 'unfinished', day: DAY, facts, now: new Date(at('18:00')) });
  assert.equal(subject, '17 dec.: nu s-a terminat · Poziții');
  assert.match(html, /Ultimul pas început: <strong[^>]*>Poziții<\/strong>, la 17:51 \(acum 8 min\)/);
  assert.match(html, /în lucru acum/);
  assert.match(text, /09:42 → acum \(18:00\)/);
});

test('dayChart: fiecare rând al barei are lățimile adunate la 100%', () => {
  const html = dayChart(FACTS, Date.parse(FACTS.end));
  const rows = [...html.matchAll(/table-layout:fixed;font-size:0;line-height:0">(<tr>.*?<\/tr>)/g)].map((m) => m[1]);
  assert.equal(rows.length, LANES.length);
  for (const row of rows) {
    const sum = [...row.matchAll(/width="([\d.]+)%"/g)].reduce((s, m) => s + Number(m[1]), 0);
    assert.ok(Math.abs(sum - 100) < 0.05, `${sum}`);
  }
  // Somnul trece prin toate culoarele.
  assert.equal([...html.matchAll(/class="lt-z"/g)].length >= LANES.length * 2, true);
});
