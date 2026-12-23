// Rularea zilnică întreagă, cu două publicări, într-un depozit de probă: scripts/straja-daily.mjs e cel adevărat, iar `node`,
// `npx`, `caffeinate` și `osascript` sunt înlocuite cu un script care doar notează cum a fost chemat și face ce spune
// scenariul. Nimic nu iese din dosarul de probă: git împinge într-un depozit local, iar rețeaua e înlocuită (PRELOAD).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dayOf = (ms) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });
const TODAY = dayOf(Date.now());
const YESTERDAY = dayOf(Date.now() - 86_400_000);

// DNS și fetch false; așteptările lungi (30 s, 10 minute) trec de o mie de ori mai repede.
const PRELOAD = `
import dns from 'node:dns/promises';
import fs from 'node:fs';
dns.lookup = async () => ({ address: '127.0.0.1' });
globalThis.fetch = async (url, { body }) => {
  fs.appendFileSync(process.env.SEMNALE, body + '\\n');
  return Response.json({ ok: true });
};
const wait = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...rest) => wait(fn, ms >= 10_000 ? ms / 1000 : ms, ...rest);
`;
// Un pas: comanda intră în jurnalul probei, apoi rulează $PASI/<numele scriptului>.sh, dacă scenariul are unul.
const STUB = `#!/bin/sh
cmd=$(basename "$0")
echo "$cmd $*" >> "$COMENZI"
nth=$(grep -cxF "$cmd $*" "$COMENZI")
name=$cmd
[ "$cmd" = node ] && name=$(basename "$1" .mjs)
[ -f "$PASI/$name.sh" ] && . "$PASI/$name.sh"
exit 0
`;
const bill = (n) => ({ id: `B${n}/2026`, slug: `b${n}-2026`, officialTitle: `Propunerea ${n}`, consultationDeadline: '16-01-2099', initiators: [], timeline: [], pdfs: [] });
const analysis = { consensus: { riskScore: 4, riskLevel: 'yellow', plainTitle: 'Titlu', summaryTlDr: 'Pe scurt.', affectedGroups: [] }, council: { codex: { status: 'ok', riskScore: 4 } } };

// Ziua obișnuită: un proiect nou la Senat (B2), cu analiza, lista și memoriul lui, apoi presa în partea a doua.
const STEPS = {
  'straja-sync': `case "$*" in *--texte*) ;; *) cp "$PASI/doua-proiecte.json" data/senat-bills.json; echo ${TODAY} > .cache/senat-sync-day ;; esac`,
  'straja-council': 'case "$2" in b2-2026) cp "$PASI/analiza.json" data/analyses/b2-2026.json ;; esac',
  'check-fresh': `case "$*" in
  *--json*) [ -f data/analyses/balance/b2-2026.json ] && echo '[{"missing":[{"slug":"plx-9-2020","until":null}],"stale":[]}]' || echo '[{"missing":[{"slug":"b2-2026","until":"2099-01-16"},{"slug":"plx-9-2020","until":null}],"stale":[]}]' ;;
  *--queue=balance*) echo plx-9-2020 ;;
  *--queue*) ;;
  *) echo 'Prospețime: la zi'; echo '✅ prospețime: {"analysis":{"stale":0},"balance":{"stale":0,"missing":1,"open":0}}' ;;
esac`,
  'straja-balance': 'for s in "$@"; do case "$s" in b2-*) cp "$PASI/lista.json" "data/analyses/balance/$s.json" ;; esac; done; echo "Gata: 1 analizate"',
  'straja-docx': 'shift; for s in "$@"; do echo memoriu > "public/docs/Punct_de_vedere_$(echo "$s" | tr a-z A-Z).docx"; done',
  'straja-news': 'echo \'{"articles":[{"title":"Știrea de azi"}]}\' > data/news/b1-2026.json',
  'straja-digest': `echo '{"day":"${TODAY}"}' > data/digests/state.json; rm -f data/digests/pending.json; echo '✅ trimise: {"sent":3,"failed":0,"remaining":0}'`,
};
const FAIL_FIRST = '[ "$nth" = 1 ] && exit 1';

/** Depozitul de probă: datele de ieri comise, un „GitHub” local și pașii scenariului peste cei de mai sus. */
function setup(t, { steps = {}, files = {} } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'zilnic-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = path.join(base, 'site');
  const write = (file, value) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value) + '\n');
  };
  const at = (rel) => path.join(root, rel);
  const git = (...argv) => execFileSync('git', ['-C', root, ...argv], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

  fs.cpSync(path.join(REPO, 'scripts', 'lib'), at('scripts/lib'), { recursive: true, filter: (f) => !/\.test\.mjs$|\/fixtures$/.test(f) });
  fs.copyFileSync(path.join(REPO, 'scripts', 'straja-daily.mjs'), at('scripts/straja-daily.mjs'));
  for (const f of ['layout.mjs', 'run-report.mjs']) write(at(`email/${f}`), fs.readFileSync(path.join(REPO, 'email', f), 'utf8'));
  write(at('.gitignore'), '.cache/\nops/\n');
  write(at('src/page.tsx'), 'export default null;\n');
  write(at('data/senat-bills.json'), [bill(1)]);
  write(at('data/analyses/b1-2026.json'), analysis);
  write(at('data/analyses/balance/b1-2026.json'), { good: [], bad: [], quotes: {} });
  write(at('data/news/b1-2026.json'), { articles: [] });
  write(at('data/digests/state.json'), { day: YESTERDAY });
  write(at('public/docs/Punct_de_vedere_B1-2026.docx'), 'memoriu');
  write(at('public/email/README'), '');
  // Tot ce comite rularea (COMMIT_PATHS), altfel „git add” cade.
  write(at('lean/StrajaLegi/StrajaLegi/Generated/Fapte.lean'), '');
  write(at('scripts/trimiteri/audits/bill-audit-results.json'), {});
  write(at('.cache/acte-release'), '--reports\n');
  for (const [rel, value] of Object.entries(files)) write(at(rel), value);
  execFileSync('git', ['init', '-q', '-b', 'main', root]);
  for (const [k, v] of [['user.name', 'proba'], ['user.email', 'proba@example.org'], ['commit.gpgsign', 'false']]) git('config', k, v);
  git('add', '-A');
  git('commit', '-q', '-m', 'Date: ieri');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', path.join(base, 'github.git')]);
  git('remote', 'add', 'origin', path.join(base, 'github.git'));
  git('push', '-q', 'origin', 'main');

  const plan = path.join(base, 'pasi');
  for (const [name, code] of Object.entries({ ...STEPS, ...steps })) write(path.join(plan, `${name}.sh`), code);
  write(path.join(plan, 'doua-proiecte.json'), [bill(1), bill(2)]);
  write(path.join(plan, 'analiza.json'), analysis);
  write(path.join(plan, 'lista.json'), { good: [], bad: [], quotes: {} });
  write(path.join(base, 'preload.mjs'), PRELOAD);
  for (const cmd of ['node', 'npx', 'caffeinate', 'osascript']) {
    write(path.join(base, 'bin', cmd), STUB);
    fs.chmodSync(path.join(base, 'bin', cmd), 0o755);
  }
  const env = {
    HOME: base,
    PATH: `${path.join(base, 'bin')}:/usr/bin:/bin:/usr/sbin:/sbin`,
    PASI: plan,
    COMENZI: path.join(base, 'comenzi.txt'),
    SEMNALE: path.join(base, 'semnale.jsonl'),
    DIGEST_TOKEN: 'proba',
  };

  /** Pornește rularea și așteaptă să se termine. Întoarce comenzile ei, în ordine, și faptele trimise site-ului la sfârșit. */
  async function run() {
    for (const f of [env.COMENZI, env.SEMNALE]) fs.rmSync(f, { force: true });
    const child = spawn(process.execPath, ['--import', path.join(base, 'preload.mjs'), at('scripts/straja-daily.mjs')], { cwd: root, env, stdio: 'ignore' });
    await new Promise((resolve) => child.on('close', resolve));
    const commands = fs.readFileSync(env.COMENZI, 'utf8').split('\n').filter((l) => l && !/^(caffeinate|osascript)/.test(l));
    const end = fs.readFileSync(env.SEMNALE, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).findLast((b) => b.phase === 'end');
    return { commands, end, titles: end?.facts.issues.map((i) => i.title) };
  }
  return { root, plan, git, run, at, read: (rel) => JSON.parse(fs.readFileSync(at(rel), 'utf8')) };
}

const DEPLOY = 'npx wrangler deploy';
const count = (list, re) => list.filter((c) => re.test(c)).length;
/** Comenzile, tăiate la fiecare publicare reușită sau nu. */
function parts(commands) {
  const cuts = commands.flatMap((c, i) => (c === DEPLOY ? [i] : []));
  return [0, ...cuts].map((from, i, all) => commands.slice(from, all[i + 1]));
}

test('ziua obișnuită: proiectul nou și alertele după prima publicare, presa la a doua', async (t) => {
  const r = setup(t);
  const { commands, end, titles } = await r.run();
  const [before, between, after] = parts(commands);
  // Înaintea primei publicări: sursele, analiza proiectului nou, lista lui, textul articolelor și memoriul, în ordinea asta.
  const order = ['straja-sync.mjs', 'straja-baseline.mjs --acts=60', 'straja-council.mjs b2-2026', 'straja-guvern.mjs', 'straja-cdep.mjs', 'straja-council.mjs --camera', 'straja-reports.mjs --defer-notify', 'straja-balance.mjs --force --max=30 b2-2026', 'straja-citari.mjs b2-2026', 'straja-docx.mjs b2-2026', 'straja-documente.mjs --arhiva', 'acte-links.mjs', 'straja-mo.mjs', 'wrangler d1 migrations apply', 'next build', 'check-seo.mjs'];
  assert.deepEqual(order.map((c) => before.findIndex((x) => x.includes(c))).map((i, n, all) => i > (all[n - 1] ?? -1)), order.map(() => true), before.join('\n'));
  for (const slow of ['straja-stance', 'straja-news', 'straja-positions', 'straja-avize', 'straja-mps', '--verifica', '--texte', '--versions', '--backfill', '--stale', 'verify-conflicts']) {
    assert.equal(count(before, new RegExp(slow)), 0, `${slow} ține ore: vine după prima publicare`);
    assert.equal(count(between, new RegExp(slow)) > 0, true, `${slow} lipsește`);
  }
  // Serverul actelor, rezultatele rapoartelor și alertele, imediat după publicare.
  assert.deepEqual(between.slice(1, 5), ['node scripts/acte-contested.mjs', 'node acte-server/tools/release.mjs --publish --if-changed --reports', 'node scripts/straja-reports.mjs --notify', 'node scripts/straja-digest.mjs --send']);
  assert.ok(between.includes('node scripts/straja-balance.mjs --force --max=30 plx-9-2020'), 'restul cozii vine în partea a doua');
  assert.equal(count(commands, /straja-digest/), 1, 'o singură ediție pe zi');
  assert.deepEqual(after.slice(1), ['node scripts/acte-contested.mjs', 'node acte-server/tools/release.mjs --publish --if-changed --reports']);
  // Două commit-uri: cel de după prima publicare are proiectul nou și evidența alertelor, fără presa de după el.
  assert.deepEqual(r.git('log', '--format=%s').split('\n'), [`Date: actualizarea din ${TODAY}`, `Date: actualizarea din ${TODAY}, prima publicare`, 'Date: ieri']);
  assert.equal(r.git('show', 'HEAD~1:data/analyses/b2-2026.json').includes('Titlu'), true);
  assert.equal(r.git('show', 'HEAD~1:data/digests/state.json').includes(TODAY), true);
  assert.equal(r.git('show', 'HEAD~1:data/news/b1-2026.json').includes('Știrea'), false);
  assert.equal(r.git('rev-parse', 'origin/main'), r.git('rev-parse', 'HEAD'));
  assert.equal(r.git('status', '--porcelain'), '');
  assert.deepEqual(titles, []);
  assert.equal(end.facts.published, true);
  assert.equal(end.facts.republishedAt >= end.facts.publishedAt, true);
  assert.equal(end.facts.numbers.emails, 3);
  assert.equal(fs.existsSync(r.at('ops/daily.lock')) || fs.existsSync(r.at('ops/build.lock')), false);
});

test('pasul „Senat” oprit după ce lista a fost salvată: alertele pleacă; fără listă, nu', async (t) => {
  const stopped = setup(t, { steps: { 'straja-sync': `case "$*" in *--texte*) ;; *) ${STEPS['straja-sync']}; exit 1 ;; esac` } });
  assert.equal(count(parts((await stopped.run()).commands)[1], /straja-digest/), 1);
  const noList = setup(t, { steps: { 'straja-sync': 'case "$*" in *--texte*) ;; *) exit 1 ;; esac' }, files: { '.cache/senat-sync-day': YESTERDAY } });
  assert.equal(count((await noList.run()).commands, /straja-digest/), 0);
});

test('prima publicare cade: a doua duce totul pe site și abia atunci pleacă alertele', async (t) => {
  const r = setup(t, { steps: { npx: `case "$*" in "wrangler deploy") ${FAIL_FIRST} ;; esac` } });
  const { commands, end, titles } = await r.run();
  const [, between, after] = parts(commands);
  assert.equal(count(between, /straja-digest|straja-reports.mjs --notify/), 0);
  assert.equal(count(after, /straja-digest/), 1);
  assert.equal(count(after, /straja-reports.mjs --notify/), 1);
  assert.equal(r.git('log', '--format=%s').split('\n').length, 2, 'fără commit cât datele nu sunt pe site');
  assert.deepEqual(titles, ['prima publicare n-a mers']);
  assert.match(end.facts.issues[0].why, /wrangler deploy/);
  assert.match(end.facts.issues[0].next, /A doua publicare a dus totul pe site, la \d\d:\d\d/);
  assert.equal(end.facts.published, true);
  assert.equal(end.facts.republishedAt, undefined);
});

test('a doua publicare cade: site-ul rămâne cu datele de la prima, alertele nu mai pleacă o dată', async (t) => {
  const r = setup(t, { steps: { npx: 'case "$*" in "next build") [ "$nth" -gt 1 ] && exit 1 ;; esac' } });
  const { commands, end, titles } = await r.run();
  assert.equal(count(commands, /wrangler deploy/), 1);
  assert.equal(count(commands, /straja-digest/), 1);
  assert.deepEqual(titles, ['a doua publicare n-a mers']);
  assert.match(end.facts.issues[0].next, /Site-ul are datele de la \d\d:\d\d; ce s-a făcut după ele apare mâine/);
  assert.equal(end.facts.published, true);
  assert.equal(r.git('rev-parse', 'origin/main'), r.git('rev-parse', 'HEAD'), 'datele zilei ajung oricum în git');
});

test('amândouă cad: nepublicat, fără e-mailuri, datele rămân în git', async (t) => {
  const r = setup(t, { steps: { npx: 'case "$*" in "wrangler d1"*) exit 1 ;; esac' } });
  const { commands, end, titles } = await r.run();
  assert.equal(count(commands, /next build|wrangler deploy|straja-digest|straja-reports.mjs --notify/), 0);
  assert.deepEqual(titles, ['prima publicare n-a mers', 'NEPUBLICAT']);
  assert.equal(end.facts.published, false);
  assert.equal(r.git('status', '--porcelain'), '');
});

test('nimic schimbat după prima publicare: a doua nu se mai face', async (t) => {
  const r = setup(t, { steps: { 'straja-news': '' } });
  const { commands, end, titles } = await r.run();
  assert.equal(count(commands, /next build/), 1);
  assert.equal(count(commands, /wrangler deploy/), 1);
  assert.equal(count(commands, /straja-stance/), 1);
  assert.deepEqual(titles, []);
  assert.equal(end.facts.republishedAt, undefined);
});

test('oprită între publicări și repornită: alertele nu pleacă de două ori, iar pașii nerulați rulează', async (t) => {
  // Oprirea vine în timpul poziției presei, după ce presa a schimbat datele. La repornire Senatul nu mai răspunde.
  const r = setup(t, { steps: { 'straja-sync': `[ -f .cache/oprita ] && exit 1; ${STEPS['straja-sync']}`, 'straja-stance': '[ -f .cache/oprita ] || { touch .cache/oprita; kill -TERM $(cat ops/daily.lock); sleep 5; }' } });
  const stopped = await r.run();
  assert.equal(stopped.end, undefined);
  assert.equal(count(stopped.commands, /wrangler deploy/), 1);
  assert.equal(count(stopped.commands, /straja-digest/), 1);
  assert.equal(count(stopped.commands, /straja-positions/), 0);
  assert.equal(fs.existsSync(r.at('ops/daily.lock')), false);

  const again = await r.run();
  const [before, between, after] = parts(again.commands);
  assert.equal(count(again.commands, /straja-digest/), 0, 'ediția de azi a plecat deja');
  assert.equal(count(before, /straja-council\.mjs b2-2026/), 0, 'proiectul nou are deja analiza');
  for (const step of ['straja-stance', 'straja-positions', 'straja-mps', '--verifica', 'verify-conflicts']) assert.equal(count(between, new RegExp(step)), 1, step);
  assert.equal(after, undefined, 'presa era deja pe site de la prima publicare a repornirii');
  assert.deepEqual(again.titles, ['sincronizarea a eșuat'], 'nu spune că alertele n-au plecat');
  assert.equal(r.git('status', '--porcelain'), '');
});

test('repornită fără nimic schimbat: site-ul nu se mai publică, dar alertele neplecate pleacă', async (t) => {
  // Oprită chiar înainte să trimită: site-ul e publicat, ediția nu.
  const stop = 'kill -TERM $(cat ops/daily.lock); sleep 5';
  const r = setup(t, { steps: { 'straja-news': '', 'straja-digest': `[ -f .cache/oprita ] || { touch .cache/oprita; ${stop}; }\n${STEPS['straja-digest']}` } });
  assert.equal(count((await r.run()).commands, /wrangler deploy/), 1);
  const { commands, end } = await r.run();
  assert.equal(count(commands, /next build|wrangler deploy/), 0);
  assert.equal(count(commands, /straja-digest/), 1);
  assert.equal(end.facts.published, true);
  assert.equal(end.facts.publishedAt <= 0, true, 'ora publicării dinaintea repornirii');
});

test('alertele oprite de serviciul de e-mail se reiau după a doua publicare; ediția neterminată de ieri pleacă întâi', async (t) => {
  const stopped = `echo '{"day":"${TODAY}"}' > data/digests/pending.json; echo '✅ trimise: {"sent":2,"failed":0,"remaining":1,"stopped":"limită"}'; exit 1`;
  const r = setup(t, {
    files: { 'data/digests/pending.json': { day: YESTERDAY } },
    steps: { 'straja-digest': `case "$*" in *--day=*) rm data/digests/pending.json; exit 0 ;; esac\n[ "$nth" = 1 ] && { ${stopped}; }\n${STEPS['straja-digest'].replace('"sent":3', '"sent":1')}` },
  });
  const { commands, end, titles } = await r.run();
  const [, between, after] = parts(commands);
  assert.deepEqual(between.filter((c) => /straja-digest/.test(c)), [`node scripts/straja-digest.mjs --send --day=${YESTERDAY}`, 'node scripts/straja-digest.mjs --send']);
  assert.deepEqual(after.filter((c) => /straja-digest/.test(c)), ['node scripts/straja-digest.mjs --send']);
  assert.deepEqual(titles, [], 'plecată la a doua încercare, ediția nu e o problemă');
  assert.equal(end.facts.numbers.emails, 3);
});

test('pagina unui proiect oprește al doilea build: fișierele lui se întorc la datele de la prânz, restul se publică', async (t) => {
  const r = setup(t, {
    steps: {
      npx: `case "$*" in "next build") [ "$nth" = 2 ] && { echo 'Error occurred prerendering page "/legi/b1-2026". Read more'; exit 1; } ;; esac`,
      'straja-positions': 'mkdir -p data/positions; echo \'{"positions":[]}\' > data/positions/b2-2026.json',
    },
  });
  const { commands, titles } = await r.run();
  assert.equal(count(commands, /next build/), 3);
  assert.equal(count(commands, /wrangler deploy/), 2);
  assert.deepEqual(titles, ['B1/2026: publicat cu datele dinainte']);
  assert.deepEqual(r.read('data/news/b1-2026.json').articles, [], 'presa de după-amiază a lui B1 e scoasă');
  assert.equal(fs.existsSync(r.at('data/positions/b2-2026.json')), true);
  assert.equal(fs.existsSync(r.at('data/analyses/b2-2026.json')), true, 'proiectul nou de la prânz rămâne');
});

test('memoria webpack stricată oprește build-ul: rularea o șterge, reia build-ul o dată și publică', async (t) => {
  const r = setup(t, {
    files: { '.next/cache/webpack/0.pack': 'stricat' },
    steps: { npx: `case "$*" in "next build") [ -d .next/cache/webpack ] && { echo '    at WasmHash._updateWithBuffer (bundle5.js:29:1434964)'; exit 1; } ;; esac` },
  });
  const { commands, end, titles } = await r.run();
  assert.equal(count(commands, /next build/), 3, 'două pentru prima publicare, unul pentru a doua');
  assert.equal(count(commands, /wrangler deploy/), 2);
  assert.deepEqual(titles, []);
  assert.equal(end.facts.published, true);
});

test('altă publicare în lucru: rularea nu publică peste ea, iar a doua o prinde din urmă', async (t) => {
  const other = spawn('sleep', ['60']);
  t.after(() => other.kill());
  const r = setup(t, { steps: { 'straja-stance': `kill ${other.pid}` }, files: { 'ops/build.lock': String(other.pid) } });
  const { commands, titles, end } = await r.run();
  assert.equal(count(commands, /wrangler deploy/), 1);
  assert.equal(commands.indexOf(DEPLOY) > commands.findIndex((c) => /straja-stance/.test(c)), true);
  assert.deepEqual(titles, ['prima publicare n-a mers']);
  assert.match(end.facts.issues[0].why, /Altă publicare n-a terminat/);
});
