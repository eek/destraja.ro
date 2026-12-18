// Supravegherea rulării zilnice (worker/watch.ts) cap-coadă: semnalele start, step și end, cronul de 15 minute și
// e-mailurile lui. D1 e o bază SQLite în memorie (node:sqlite) cu migrațiile tabelelor runs și reports; e-mailul nu
// pleacă nicăieri: cu RESEND_API_KEY=local, worker/mail.ts doar îl scrie în consolă, de unde îl citim.
import { register } from 'node:module';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { factsFromLog, parseRunLog } from './run-facts.mjs';

register('./ts-resolve.mjs', import.meta.url);
const { handleRun, watchRun } = await import('../../worker/watch.ts');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIX = path.join(ROOT, 'scripts', 'lib', 'fixtures', 'run-log');
const DAY = '2026-12-17';
const run = parseRunLog(fs.readFileSync(path.join(FIX, '2026-12-17.log'), 'utf8'), DAY);
const STATE = JSON.parse(fs.readFileSync(path.join(FIX, 'verify-bill-findings-state.json'), 'utf8'));
const at = (hhmm) => new Date(`${DAY}T${hhmm}:00+02:00`);

// Cloudflare are timingSafeEqual în crypto.subtle; Node nu.
crypto.subtle.timingSafeEqual ??= (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

/** Un D1 cât îi trebuie lui watch.ts, peste SQLite. */
function fakeD1(db) {
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => (db.prepare(sql).run(...args), { success: true }),
    first: async (col) => {
      const row = db.prepare(sql).get(...args);
      return col ? (row?.[col] ?? null) : (row ? { ...row } : null);
    },
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
  });
  return { prepare: (sql) => stmt(sql), batch: async (list) => Promise.all(list.map((s) => s.run())) };
}

let db;
let env;
let mails;
const realLog = console.log;
beforeEach(() => {
  db = new DatabaseSync(':memory:');
  for (const m of ['0001_reports.sql', '0006_runs.sql', '0009_run_facts.sql']) db.exec(fs.readFileSync(path.join(ROOT, 'migrations', m), 'utf8'));
  env = { DB: fakeD1(db), DIGEST_TOKEN: 'secret', RESEND_API_KEY: 'local' };
  mails = [];
  console.log = (line) => {
    const e = typeof line === 'string' && line.startsWith('{') ? JSON.parse(line) : null;
    if (e?.event === 'mail_local') mails.push(e);
  };
});
process.on('exit', () => (console.log = realLog));

function post(body) {
  const text = JSON.stringify({ day: DAY, ...body });
  return handleRun(
    new Request('https://destraja.ro/api/run', { method: 'POST', body: text, headers: { authorization: 'Bearer secret', 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(text)) } }),
    env,
  );
}
const row = () => ({ ...db.prepare('SELECT * FROM runs WHERE day = ?').get(DAY) });

test('step: faptele de pe drum ajung în D1, iar la 18:00 e-mailul spune la ce pas a rămas', async () => {
  assert.equal((await post({ phase: 'start' })).status, 200);
  const partial = factsFromLog(run, { day: DAY, upTo: at('18:00').getTime() });
  assert.equal((await post({ phase: 'step', step: 'Poziții', facts: partial })).status, 200);
  assert.equal(JSON.parse(row().facts).now.step, 'Poziții');

  await watchRun(env, at('17:45'));
  assert.equal(mails.length, 0);
  await watchRun(env, at('18:00'));
  assert.equal(mails.length, 1);
  assert.equal(mails[0].subject, '17 dec.: nu s-a terminat · Poziții');
  assert.match(mails[0].text, /Ultimul pas început: Poziții, la 17:51/);
  assert.equal(row().alerted, 'unfinished');
  // O singură dată pe zi.
  await watchRun(env, at('18:15'));
  assert.equal(mails.length, 1);
});

test('end: raportul cu ce e de făcut, cu rapoartele luate din D1 la trimitere', async () => {
  const insert = db.prepare("INSERT INTO reports (id, bill_id, target, comment, created_at, status) VALUES (?, ?, 'consensus', 'x', ?, ?)");
  insert.run('a', 'B618/2026', '2026-12-10T10:00:00Z', 'review');
  insert.run('b', 'PL-x 51/2026', '2026-12-11T10:00:00Z', 'review');
  insert.run('c', 'B618/2026', '2026-12-12T10:00:00Z', 'review');
  insert.run('d', 'B700/2026', '2026-12-12T10:00:00Z', 'fixed');
  await post({ phase: 'start' });
  const facts = factsFromLog(run, { day: DAY, handState: STATE });
  const res = await post({ phase: 'end', summary: run.summary, problems: ['1 fără analiză', 'datele n-au ajuns pe GitHub'], facts });
  assert.deepEqual(await res.json(), { ok: true, problems: 2, alerted: true });
  assert.equal(mails.length, 1);
  assert.equal(mails[0].subject, '17 dec.: publicat · 3 de făcut · 2 probleme');
  assert.match(mails[0].text, /3 rapoarte de decis\. Greșeli semnalate de cititori, nelămurite de modele: B618\/2026, PL-x 51\/2026\./);
  assert.match(mails[0].text, /Decide în panou: https:\/\/destraja\.ro\/admin\/rapoarte\?status=review/);
  assert.equal(JSON.parse(row().facts).published, true);

  // Un semnal de pas întârziat nu acoperă faptele de la sfârșit.
  await post({ phase: 'step', step: 'Commit', facts: factsFromLog(run, { day: DAY, upTo: at('21:48').getTime() }) });
  assert.equal(JSON.parse(row().facts).end, facts.end);
});

test('end fără fapte (rularea de dinainte): e-mailul se scrie din rezumat, ca înainte', async () => {
  await post({ phase: 'start' });
  await post({ phase: 'end', summary: '23 proiecte noi, publicat, datele n-au ajuns pe GitHub', problems: ['datele n-au ajuns pe GitHub'] });
  assert.equal(row().facts, null);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].subject, '17 dec.: o problemă');
  assert.match(mails[0].text, /Rezumatul rulării: 23 proiecte noi, publicat, datele n-au ajuns pe GitHub\./);
});

test('fapte necunoscute sau prea mari nu se păstrează', async () => {
  await post({ phase: 'start' });
  await post({ phase: 'step', step: 'x', facts: { v: 2 } });
  assert.equal(row().facts, null);
  await post({ phase: 'step', step: 'x', facts: { v: 1, start: '2026-12-17T07:42:54.000Z', minor: ['x'.repeat(50_000)] } });
  assert.equal(row().facts, null);
  // Fără semnalul de pornire, primul pas ține locul lui.
  db.exec('DELETE FROM runs');
  await post({ phase: 'step', step: 'Senat', facts: factsFromLog(run, { day: DAY, upTo: at('10:30').getTime() }) });
  assert.ok(row().started_at);
  assert.equal(JSON.parse(row().facts).now.step, 'Senat');
});

test('o rulare nouă în aceeași zi șterge faptele celei dinainte', async () => {
  await post({ phase: 'start' });
  await post({ phase: 'step', step: 'Senat', facts: factsFromLog(run, { day: DAY, upTo: at('10:30').getTime() }) });
  await post({ phase: 'start' });
  assert.equal(row().facts, null);
});
