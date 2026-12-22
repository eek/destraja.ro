// Rutele worker-ului care țin date ale cititorilor: decizia din panou și răspunsul pe e-mail, abonarea, ștergerile cu
// termen. D1 e o bază SQLite în memorie (fake-d1.mjs); cu RESEND_API_KEY=local, worker/mail.ts doar scrie mesajul în
// consolă, de unde îl citim, iar Turnstile e înlocuit aici. Nu pleacă nimic.
import { register } from 'node:module';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1, openDb } from './fake-d1.mjs';

register('./ts-resolve.mjs', import.meta.url);
const { handleAdmin } = await import('../../worker/admin.ts');
const { cleanup } = await import('../../worker/cleanup.ts');
const { readerMail } = await import('../../src/components/admin/notify.ts');
const { handleConfirm, handlePreferences, handleSubscribe, handleUnsubscribe } = await import('../../worker/subscribe.ts');

const SITE = 'https://destraja.ro';
const ID = '11111111-1111-4111-8111-111111111111';
const NOW = Date.parse('2026-12-22T12:00:00.000Z');
const daysAgo = (n) => new Date(NOW - n * 864e5).toISOString();

let db;
let env;
let mails;
let resend;
const realLog = console.log;
const realError = console.error;
beforeEach(() => {
  db = openDb();
  const allow = { limit: async () => ({ success: true }) };
  env = { DB: fakeD1(db), RESEND_API_KEY: 'local', SUBSCRIBE_KEY: 'cheie', SUBSCRIBE_LIMIT: allow };
  mails = [];
  resend = null;
  console.log = (line) => {
    const e = typeof line === 'string' && line.startsWith('{') ? JSON.parse(line) : null;
    if (e?.event === 'mail_local') mails.push(e);
    else realLog(line);
  };
  console.error = () => {};
  globalThis.fetch = async (url) => {
    if (String(url).includes('turnstile')) return Response.json({ success: true, action: 'turnstile-spin-v2' });
    assert.ok(resend, `cerere neașteptată: ${url}`);
    return resend();
  };
});
process.on('exit', () => Object.assign(console, { log: realLog, error: realError }));

const row = (sql, ...args) => db.prepare(sql).get(...args);
const count = (table) => row(`SELECT COUNT(*) AS n FROM ${table}`).n;

function post(path, body) {
  const text = JSON.stringify(body);
  const url = new URL(path, SITE);
  return [new Request(url, { method: 'POST', body: text, headers: { origin: SITE, 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(text)) } }), env, url];
}

// --- decizia din panou

const report = (over = {}) => {
  const r = { id: ID, bill: 'B571/2026', status: 'review', email: 'cititor@example.ro', reviewed: daysAgo(39), ...over };
  db.prepare("INSERT INTO reports (id, bill_id, target, comment, created_at, status, reviewed_at, email) VALUES (?, ?, 'consensus', 'Un text de probă.', ?, ?, ?, ?)").run(r.id, r.bill, daysAgo(39), r.status, r.reviewed, r.email);
};
const decide = async (body) => {
  const res = await handleAdmin(...post(`/api/admin/reports/${ID}`, body), { email: 'admin@example.ro' });
  return { status: res.status, ...(await res.json()) };
};

test('decizia din panou îi trimite cititorului rezultatul, o singură dată, și îi șterge adresa', async () => {
  // Raportul B571/2026, trimis la decizia unui om pe 13 noiembrie: până acum, răspunsul nu pleca niciodată.
  report();
  const out = await decide({ status: 'rejected', from: 'review', note: 'doar pentru mine', notify: true, answer: 'Art. 5 spune <chiar> asta.' });
  assert.equal(out.mail, 'sent');
  assert.equal(out.report.hasEmail, false);
  assert.ok(out.report.notifiedAt);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'cititor@example.ro');
  assert.match(mails[0].text, /Un om a comparat raportul tău.*De ce rămâne așa: Art\. 5 spune <chiar> asta\..*destraja\.ro\/legi\/b571-2026\?/s);
  assert.doesNotMatch(mails[0].text, /doar pentru mine/);
  assert.equal(row('SELECT email FROM reports').email, null);

  assert.equal((await decide({ status: 'fixed', from: 'rejected', notify: true, answer: '' })).mail, 'none');
  assert.equal(mails.length, 1);
});

test('bifa pentru cititor e pusă din start la o decizie, dacă are adresă; o poți scoate', () => {
  const waiting = { hasEmail: true, status: 'review' };
  assert.deepEqual(readerMail(waiting, 'rejected', null), { offered: true, ticked: true });
  assert.deepEqual(readerMail(waiting, 'fixed', false), { offered: true, ticked: false });
  // Cât raportul rămâne deschis, sau fără adresă, bifa nu apare.
  assert.deepEqual(readerMail(waiting, 'review', true), { offered: false, ticked: false });
  assert.deepEqual(readerMail({ hasEmail: false, status: 'review' }, 'fixed', null), { offered: false, ticked: false });
  // Decis fără e-mail, apoi doar o notă nouă: nu pleacă nimic dacă nu pui tu bifa.
  const decided = { hasEmail: true, status: 'rejected' };
  assert.deepEqual(readerMail(decided, 'rejected', null), { offered: true, ticked: false });
  assert.deepEqual(readerMail(decided, 'rejected', true), { offered: true, ticked: true });
});

test('fără bifă, sau cu raportul încă deschis, nu pleacă nimic', async () => {
  report();
  assert.equal((await decide({ status: 'review', from: 'review', note: 'mă uit', notify: true })).mail, undefined);
  assert.equal((await decide({ status: 'rejected', from: 'review' })).mail, undefined);
  assert.equal(mails.length, 0);
  assert.equal(row('SELECT email FROM reports').email, 'cititor@example.ro');
});

test('dacă Resend nu răspunde, decizia rămâne, iar adresa se păstrează pentru o nouă încercare', async () => {
  report({ bill: 'PL-x 94/2026' });
  env.RESEND_API_KEY = 're_test';
  resend = () => Response.json({ name: 'internal_server_error', message: 'x' }, { status: 500 });
  const out = await decide({ status: 'fixed', from: 'review', notify: true });
  assert.equal(out.mail, 'failed');
  assert.equal(out.report.status, 'fixed');
  assert.equal(out.report.hasEmail, true);
  resend = () => Response.json({ id: 'ok' });
  assert.equal((await decide({ status: 'fixed', from: 'fixed', notify: true })).mail, 'sent');
});

test('un raport „în lucru” nu are zi de decizie, deci nu intră la ștergerea de după 90 de zile', async () => {
  report({ status: 'fixed' });
  await decide({ status: 'review', from: 'fixed' });
  assert.equal(row('SELECT reviewed_at FROM reports').reviewed_at, null);
  await decide({ status: 'rejected', from: 'review' });
  assert.ok(row('SELECT reviewed_at FROM reports').reviewed_at);
});

test('panoul arată căutările fără niciun rezultat, cele mai dese întâi', async () => {
  const add = db.prepare('INSERT INTO searches (day, kind, q, people, bills, press) VALUES (?, ?, ?, ?, ?, ?)');
  const today = new Date().toISOString().slice(0, 10);
  add.run(today, 'search', 'Salariu minim', 0, 0, 0);
  add.run(today, 'search', 'salariu minim', 0, 0, 0);
  add.run(today, 'search', 'taxa auto', 0, 0, 0);
  add.run(today, 'search', 'avocați', 0, 3, 0);
  add.run('2025-01-01', 'search', 'veche', 0, 0, 0);
  const url = new URL('/api/admin/searches', SITE);
  const { searches } = await (await handleAdmin(new Request(url), env, url, { email: 'admin@example.ro' })).json();
  assert.deepEqual(searches.map((s) => [s.q.toLowerCase(), s.n]), [['salariu minim', 2], ['taxa auto', 1]]);
});

// --- abonarea

test('abonarea: confirmare, nivel, dezabonare; după ea nu mai rămâne nimic', async () => {
  const email = 'cititor@example.ro';
  assert.deepEqual(await (await handleSubscribe(...post('/api/subscribe', { email, level: 'all', token: 't' }))).json(), { ok: true });
  assert.equal(row('SELECT status FROM subscribers').status, 'pending');
  const token = /confirma#t=([\w-]{43})/.exec(mails[0].text)[1];
  assert.equal(JSON.stringify(row('SELECT * FROM subscribers')).includes(token), false, 'tokenul din link nu se păstrează în clar');

  const confirmed = await (await handleConfirm(...post('/api/confirm', { token }))).json();
  assert.equal(confirmed.level, 'all');
  assert.equal((await handleConfirm(...post('/api/confirm', { token }))).status, 410);

  // Aceeași adresă încă o dată: același răspuns ca pentru una nouă, ca să nu se afle cine e abonat.
  assert.deepEqual(await (await handleSubscribe(...post('/api/subscribe', { email, level: 'all', token: 't' }))).json(), { ok: true });

  const prefs = async (body) => (await handlePreferences(...post('/api/preferences', { token: confirmed.token, ...body }))).json();
  assert.deepEqual(await prefs({ action: 'get' }), { ok: true, level: 'all', email: 'c••••••@example.ro' });
  assert.equal((await prefs({ action: 'level', level: 'red' })).level, 'red');

  const link = new URL(`/api/unsubscribe?t=${encodeURIComponent(confirmed.token)}`, SITE);
  assert.equal((await handleUnsubscribe(new Request(link), env, link)).status, 303);
  assert.equal(count('subscribers'), 1, 'deschiderea linkului nu dezabonează');
  const forged = new URL(link);
  forged.searchParams.set('t', `${confirmed.token.slice(0, -4)}AAAA`);
  await handleUnsubscribe(new Request(forged, { method: 'POST' }), env, forged);
  assert.equal(count('subscribers'), 1, 'un token greșit nu dezabonează');
  await handleUnsubscribe(new Request(link, { method: 'POST' }), env, link);
  assert.equal(count('subscribers'), 0);
});

// --- ștergerile cu termen

test('cronul șterge ce și-a atins termenul din /confidentialitate și lasă restul', async () => {
  const sub = db.prepare('INSERT INTO subscribers (id, email, level, status, confirm_expires, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  sub.run('a', 'a@example.ro', 'all', 'pending', daysAgo(0.1), daysAgo(3));
  sub.run('b', 'b@example.ro', 'all', 'pending', daysAgo(-1), daysAgo(1));
  sub.run('c', 'c@example.ro', 'all', 'active', null, daysAgo(400));
  const act = db.prepare("INSERT INTO act_reports (id, kind, act_slug, comment, created_at, status, admin_at) VALUES (?, 'act', 'lege-1-2026', 'Un text de probă.', ?, ?, ?)");
  act.run('inchis-demult', daysAgo(120), 'confirmed', daysAgo(91));
  act.run('inchis-recent', daysAgo(120), 'rejected', daysAgo(89));
  act.run('deschis', daysAgo(120), 'review', daysAgo(119));
  act.run('nou', daysAgo(120), 'new', null);
  const search = db.prepare("INSERT INTO searches (day, kind, q) VALUES (?, 'search', 'x y')");
  search.run('2025-12-01');
  search.run('2026-12-01');
  await cleanup(env, NOW);
  assert.deepEqual(db.prepare('SELECT id FROM subscribers ORDER BY id').all().map((r) => r.id), ['b', 'c']);
  assert.deepEqual(db.prepare('SELECT id FROM act_reports ORDER BY id').all().map((r) => r.id), ['deschis', 'inchis-recent', 'nou']);
  assert.equal(count('searches'), 1);
});
