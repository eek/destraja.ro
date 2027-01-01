import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { actLabel, billLabel, factsFromLog, gazetteBehind, handTodo, heldTodos, idleIssue, laneOf, LANES, ministryTodo, missingAnalysisIssue, parseRunLog, repairIssues, runRecorder, sourceNotes, staleLine, stepBlocked, stepQueue, timeline, unitLabel } from './run-facts.mjs';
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
  assert.deepEqual(facts.todo.map((t) => t.key), ['hand', 'reports']);
  const reports = facts.todo.find((t) => t.key === 'reports');
  assert.equal(reports.href, 'https://destraja.ro/admin/rapoarte?status=review');
  // Un document înlocuit la sursă nu e treaba omului: rămâne la „Restul”.
  assert.ok(facts.minor.some((t) => /un document schimbat la sursă/.test(t)));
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

test('o problemă rezolvată în aceeași zi nu mai ajunge în e-mail', () => {
  const rec = runRecorder({ start: at('09:30') });
  let analysed = false;
  rec.issue(missingAnalysisIssue('B778/2026'), () => analysed);
  rec.issue({ title: 'Textul în vigoare n-a fost actualizat' });
  assert.equal(rec.facts().issues.length, 2);
  analysed = true;
  assert.deepEqual(rec.facts().issues, [{ title: 'Textul în vigoare n-a fost actualizat' }]);
  assert.equal(rec.facts({ end: at('20:00') }).issues.length, 1);
});

test('două publicări: orele amândurora, și în e-mailul de la 18:00', () => {
  const t0 = at('09:30');
  const rec = runRecorder({ start: t0 });
  rec.issue({ title: 'a doua publicare n-a mers', why: 'Build-ul a eșuat.', next: 'Site-ul are datele de la 11:42.' });
  const send = (kind, facts) => runEmail({ kind, day: DAY, facts, problems: ['x'], now: new Date(at('18:00')) });
  assert.match(send('unfinished', rec.facts()).text, /Pornită la 09:30 · încă nepublicat azi/);
  rec.published(true, at('11:42'));
  assert.match(send('unfinished', rec.facts()).text, /Pornită la 09:30 · publicat la 11:42\./);
  // A doua căzută: site-ul are datele de la prânz, deci nu e „nepublicat”.
  const failed = send('failed', rec.facts({ end: at('16:10') }));
  assert.equal(failed.subject, '17 dec.: publicat · o problemă');
  assert.match(failed.text, /09:30 → 16:10 · publicat la 11:42\./);

  rec.published(true, at('15:50'));
  assert.match(send('failed', rec.facts({ end: at('16:10') })).html, /publicat la 11:42 și la 15:50/);
  // Jurnalul spune la fel, pentru previzualizare (scripts/straja-run-mail.mjs).
  const log = ['[09:30:00] === Actualizarea din 2026-12-17 ===', '[11:39:00] ▶ Publicare: …', '[11:42:00] ✓ Publicare (180s)', '[15:47:00] ▶ Publicare: …', '[15:50:00] ✓ Publicare (180s)', '[16:10:00] === Gata: publicat ==='].join('\n');
  const facts = factsFromLog(parseRunLog(log, DAY), { day: DAY });
  assert.deepEqual([facts.publishedAt, facts.republishedAt], [132 * 60, 380 * 60]);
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

test('un pas a cărui sursă e oprită spune de ce și ce trebuie făcut, nu „se reia mâine”', () => {
  const out = '📊 coadă: {"done":0,"left":4124}\n🔌 fără sursă: {"why":"Biblioteca nu răspunde.","next":"Se încearcă din nou la rularea următoare."}\n';
  const queue = stepQueue('Ordonanțe: textele de recuperat', out);
  assert.deepEqual(queue, { done: 0, left: 4124 });
  assert.deepEqual(idleIssue('Ordonanțe: textele de recuperat', { ...queue, ...stepBlocked(out) }), {
    title: 'Ordonanțe: textele de recuperat: nimic făcut azi, 4.124 în așteptare',
    why: 'Biblioteca nu răspunde.',
    next: 'Se încearcă din nou la rularea următoare.',
  });
  assert.equal(stepBlocked('nimic special'), null);
  assert.match(idleIssue('X', { left: 1, ...stepBlocked('') }).why, /detaliile sunt în jurnal/);
});

test('cifrele din Monitorul Oficial: numerele noi vin prin colectorul bibliotecii, nu „mâine”', () => {
  const tail = '[mo] ceva\n⚠️ mo: Biblioteca noastră de acte are Monitorul Oficial doar până pe 19 decembrie 2026; cifrele și datele de publicare se opresc acolo.\n';
  const { why, next } = gazetteBehind(tail);
  assert.match(why, /^Biblioteca noastră de acte are Monitorul Oficial doar până pe 19 decembrie 2026;/);
  assert.match(next, /când biblioteca de acte are și numerele noi/);
  assert.doesNotMatch(next, /mâine|refuză/);
  assert.deepEqual(gazetteBehind('Error: x'), { why: 'Pasul a eșuat; detaliile sunt în jurnal.', next: 'Se încearcă din nou la rularea următoare.' });
});

test('heldTodos: cazul oprit cu motivul lui, legea fără nume cu titlul sub care apare', () => {
  const held = [{ id: 'BV-0106', name: 'Rezidențiatul', place: 'Pl-x 222/2020 · OG nr. 18/2009', path: '/camera/plx-222-2020', why: ['fișa spune 19 decembrie 2025, iar datele 3 august 2025'] }];
  const unnamed = [{ slug: 'lege-9-2027', cite: 'Legea nr. 9/2027', name: 'Pensiile militare de stat', topic: 'Pensii' }];
  const [a, b] = heldTodos({ held, unnamed });
  assert.equal(a.title, 'Un caz oprit de pe /trimiteri');
  assert.deepEqual(a.lines, [
    { label: 'BV-0106', href: 'https://destraja.ro/camera/plx-222-2020', text: 'Rezidențiatul, Pl-x 222/2020 · OG nr. 18/2009', note: 'fișa spune 19 decembrie 2025, iar datele 3 august 2025' },
  ]);
  assert.equal(b.title, 'O lege fără nume scris de mână pe /trimiteri');
  assert.equal(b.lines[0].text, 'acum „Pensiile militare de stat”, la „Pensii”');
  assert.deepEqual(heldTodos({ held: [], unnamed: [] }), []);
  assert.deepEqual(heldTodos(), []);
  // Raportul de la sfârșit le arată, cu motivul.
  const { subject, text } = runEmail({ kind: 'failed', day: DAY, facts: JSON.stringify({ ...FACTS, todo: [b, a] }), problems: ['1 fără analiză'] });
  assert.match(subject, /2 de făcut/);
  assert.match(text, /BV-0106[\s\S]*fișa spune 19 decembrie 2025[\s\S]*Pensiile militare de stat/);
});

test('ministryTodo: greșelile confirmate azi în proiectele ministerelor, cu locul și termenul', () => {
  const c = (id, more) => ({ id, proiect: `guv-x-${id}`, titlu: 'Proiect de ordin', unde: 'art. 8 alin. (2)', nota: 'Trimite la un articol care nu există.', verificatPe: '2027-01-04', consultare: { stare: 'deschisa', pana: '2027-01-12' }, ...more });
  const t = ministryTodo({ cazuri: [c('PM-0003'), c('PM-0002', { verificatPe: '2027-01-01' }), c('PM-0004', { consultare: { stare: 'publicat', act: 'ordin-men-6054-2026' } })] }, '2027-01-04');
  assert.equal(t.title, '2 greșeli noi în proiectele ministerelor');
  assert.deepEqual(t.lines.map((l) => [l.label, l.note]), [['PM-0003', 'se pot trimite observații până pe 12 ianuarie 2027'], ['PM-0004', 'publicat deja ca Ordinul 6054/2026']]);
  assert.equal(t.lines[0].href, 'https://destraja.ro/guvern/guv-x-PM-0003');
  assert.match(t.lines[0].text, /^Proiect de ordin, art\. 8 alin\. \(2\): Trimite la/);
  assert.equal(ministryTodo({}, '2027-01-04'), null);
});

test('sourceNotes: ștampilele la un loc, conținutul schimbat pe proiect, cu ce s-a făcut', () => {
  // 25 decembrie 2026: 12 documente cu ștampila nouă a Senatului apăreau ca patru lucruri „de făcut de tine”.
  const changed = [
    { path: 'b591-2026/aviz_26L681LG.PDF', text: false, stamp: true },
    { path: 'b596-2026/aviz_26L682CF.PDF', text: false },
    { path: 'b596-2026/aviz_26L682ES.PDF', text: null },
    { path: 'b563-2026/aviz_26L653CC.pdf', text: true },
    { path: 'b647-2026/expunere_motive_26b647EM.PDF', text: true },
  ];
  assert.deepEqual(sourceNotes(changed, new Set(['b563-2026'])), [
    'B563/2026: un document cu alt conținut la sursă (26L653CC.pdf); refăcut azi ce ținea de ele',
    'B647/2026: un document cu alt conținut la sursă (26b647EM.PDF); ce ține de ele se reface la rularea următoare',
    '3 documente puse din nou la sursă fără alt conținut (B591/2026 · B596/2026)',
  ]);
  assert.deepEqual(sourceNotes(undefined), []);
  // Virgula desparte rândurile din rezumatul zilei.
  assert.ok(sourceNotes(changed).every((l) => !l.includes(', ')));
});

// --- e-mailul ------------------------------------------------------------------------------------

const FACTS = factsFromLog(parseRunLog(LOG, DAY), { day: DAY, handState: STATE });
const PROBLEMS = ['1 fără analiză', 'datele n-au ajuns pe GitHub'];

test('runEmail: raportul de la sfârșit, cu butoane spre locul unde se face fiecare lucru', () => {
  const { subject, html, text } = runEmail({ kind: 'failed', day: DAY, facts: JSON.stringify(FACTS), problems: PROBLEMS });
  assert.equal(subject, '17 dec.: publicat · 2 de făcut · 2 probleme');
  assert.match(html, /href="https:\/\/destraja\.ro\/admin\/rapoarte\?status=review"[^>]*>Decide în panou</);
  assert.match(html, /Mac-ul a dormit/);
  assert.doesNotMatch(html, /<(script|svg|img(?![^>]*email\/logo-light\.png))/i);
  // Gmail taie mesajele de peste 102 KB.
  assert.ok(Buffer.byteLength(html) < 90_000, `${Buffer.byteLength(html)} octeți`);
  // Rapoartele întâi, semnalările de mână la urmă.
  assert.ok(html.indexOf('2 rapoarte de decis') < html.indexOf('semnalări de verificat'));
  assert.match(text, /Decide în panou: https:\/\/destraja\.ro\/admin\/rapoarte\?status=review/);
  assert.match(text, /B731\/2026 n-are analiză\. Mac-ul a dormit în timpul ei \(2 h 27 min\); Gemini și ChatGPT n-au răspuns\. → Se reia mâine\./);
});

test('runEmail: rapoartele luate din D1 la trimitere', () => {
  const live = runEmail({ kind: 'failed', day: DAY, facts: FACTS, problems: PROBLEMS, live: { reports: { count: 3, bills: ['B618/2026', 'PL-x 51/2026'] } } });
  assert.match(live.html, /3 rapoarte de decis/);
  assert.match(live.html, /nelămurite de modele: B618\/2026, PL-x 51\/2026/);
  const decided = runEmail({ kind: 'failed', day: DAY, facts: FACTS, problems: PROBLEMS, live: { reports: { count: 0, bills: [] } } });
  assert.doesNotMatch(decided.html, /rapoarte de decis/);
  assert.equal(decided.subject, '17 dec.: publicat · 1 de făcut · 2 probleme');
});

test('runEmail: nepublicat și fără publicare', () => {
  const failed = runEmail({ kind: 'failed', day: DAY, facts: { ...FACTS, published: false }, problems: PROBLEMS });
  assert.equal(failed.subject, '17 dec.: NEPUBLICAT · 2 de făcut · 2 probleme');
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

test('cozile pașilor: cât au făcut și cât a rămas, din rândurile lor de azi (jurnalele din 18 și 21 decembrie 2026)', () => {
  const cases = [
    ['Senat: documentele noi', '✅ texte: {"due":2,"done":2,"failed":0,"left":0}', { done: 2, left: 0 }],
    ['Textul în vigoare', '✅ baseline: {"bills":2743,"due":19,"written":0,"unchanged":0,"errors":3,"stopped":"nicio sursă nu răspunde"}', { done: 0, left: 19 }],
    ['Poziția presei', '60 răspunsuri\n✅ clasificare: {"complete":0,"total":60,"postponed":840,"models":["glide","d3","luna"],"seconds":2769}', { done: 0, left: 900 }],
    ['Documente: surse', '📄 {"mode":"verifica","inDebate":6941,"due":6039,"checked":468,"same":338,"unknown":130,"missing":0,"cdepRequests":30,"changed":[]}', { done: 338, left: 5701 }],
    ['Avize comisii', '   2349 proiecte cu avize de comisie, 6300 PDF-uri: 755 citite, 5545 necitite (5283 la proiecte în dezbatere)\n   texte citite acum de pe {"text":25}; cereri: cdep.ro 25, senat.ro 0 (0 lipsă)', { done: 25, left: 5520 }],
    ['Parlamentari', '🎉 438 potriviți, 528 nepotriviți, 15 cereri trimise (15 fișe de pe cdep.ro).\n   29 fără copie în cache rămân pe mâine (--cdep-max=15).', { done: 15, left: 29 }],
    ['Conflicte noi verificate pe PDF', '✅ conflicte verificate: {"checked":10,"tp":8,"fp":0,"unclear":2,"errors":0,"left":75}', { done: 10, left: 75 }],
    ['Ordonanțe: legea de aprobare la Senat', '🏛️  Senat: 4254 proiecte de aprobare · 10 fișe citite, 240 rămase pe mâine · 12 cereri', { done: 10, left: 240 }],
    ['Ordonanțe: anii vechi', '⚠️  2011: timeout\n⏸️  portalul nu răspunde\n📚 Catalog: 1763 ordonanțe, 0 adăugate acum, 3 cereri; mai sunt 22 ani de citit', { done: 0, left: 22 }],
    ['Ordonanțe: textele de recuperat', '⚠️  oug-89-2025: legislatie.just.ro: HTTP 502\n⚠️  oug-86-2025: legislatie.just.ro: HTTP 502', { done: 0, left: 2 }],
    ['Ordonanțe: recuperare', '📜 Ordonanțe: 3 analizate, 1704 încă fără text', { done: 3, left: 1704 }],
    ['Un pas nou', '📊 coadă: {"done":4,"left":7}', { done: 4, left: 7 }],
    ['Voturi', '🗳️ Voturi: 636 proiecte', null],
    ['Poziția presei', 'oprit înainte să spună ceva', null],
  ];
  for (const [name, out, want] of cases) assert.deepEqual(stepQueue(name, out), want, name);
  assert.deepEqual(stepQueue('Analize învechite', '♻️  Gata: 3 reanalizate, 0 așteaptă toate modelele', 499), { done: 3, left: 496 });
  assert.equal(stepQueue('Analize învechite', '♻️  Gata: 3 reanalizate', undefined), null, 'fără verificarea prospețimii nu știm coada');
  assert.equal(idleIssue('Poziția presei', { left: 5701 }).title, 'Poziția presei: nimic făcut azi, 5.701 în așteptare');
});

test('cozile ajung în fapte: rândul „în așteptare” la sfârșit, cea mai lungă întâi, fără cele goale', () => {
  const rec = runRecorder({ start: at('09:30') });
  rec.queue('Senat: documentele noi', { done: 2, left: 0 });
  rec.queue('Parlamentari', { done: 15, left: 29 });
  rec.queue('Documente: surse', { done: 338, left: 5701 });
  assert.deepEqual(rec.facts().minor, [], 'cât rulează, doar lista');
  const facts = rec.facts({ end: at('16:00') });
  assert.equal(facts.queues.length, 3);
  assert.deepEqual(facts.minor, ['în așteptare: Documente: surse 5.701 (338 azi); Parlamentari 29 (15 azi)']);
});

test('datele puse la loc înaintea publicării: cu ce variantă s-a publicat fiecare proiect și de ce', () => {
  const issues = repairIssues(
    [
      { file: 'analyses/plx-585-2026.json', slug: 'plx-585-2026', why: 'lipsește sau e greșit câmpul consensus.riskLevel', day: '2026-11-30' },
      { file: 'senat-bills.json', slug: 'b740-2026', why: 'lipsește sau e greșit câmpul consultationDeadline', day: null },
      { file: 'jurnal.json', slug: 'jurnal', why: 'fișierul nu se citește', day: '2026-12-21' },
    ],
    '.cache/date-respinse/2026-12-01',
    2,
  );
  assert.equal(issues[0].title, 'PL-x 585/2026: date stricate, înlocuite cu cele din 30 noiembrie');
  assert.match(issues[0].why, /data\/analyses\/plx-585-2026\.json.*consensus\.riskLevel/);
  assert.equal(issues[1].title, 'B740/2026: date stricate, lipsește azi de pe site');
  assert.match(issues[2].title, /^încă 1 /);
  assert.equal(repairIssues([{ file: 'jurnal.json', slug: 'jurnal', why: 'x', day: '2026-12-21' }], 'x')[0].title, 'jurnal.json: date stricate, înlocuite cu cele din 21 decembrie');
});

test('parseRunLog: un pas care n-a făcut nimic are semnul lui, dar n-a eșuat', () => {
  const log = ['[09:30:00] === Actualizarea din 2026-12-22 ===', '[09:30:01] ▶ Poziția presei: …', '[10:16:10] ⚠ Poziția presei (2769s, nimic făcut, 900 în așteptare)', '[10:16:11] === Gata: publicat ==='].join('\n');
  const [step] = parseRunLog(log, '2026-12-22').steps;
  assert.deepEqual([step.name, step.ok], ['Poziția presei', true]);
});
