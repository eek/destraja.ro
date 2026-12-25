// Poarta dinaintea build-ului: o înregistrare stricată ia varianta publicată, restul zilei rămâne. Cazurile sunt cele care
// au oprit publicarea (1 și 2 decembrie 2026) sau care ar fi putut s-o oprească: un proiect fără termen, o analiză
// întreruptă, un fișier amestecat de un merge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { dailyRunning, dropBrokenWebpackCache, failedPageSlug, lockHeld, repairData, restoreSlug, siteFingerprint, takeLock, unfinishedCode } from './publish-gate.mjs';

const bill = (n, over = {}) => ({ id: `B${n}/2026`, slug: `b${n}-2026`, officialTitle: `Propunerea ${n}`, consultationDeadline: '16-01-2027', initiators: [], timeline: [], pdfs: [], ...over });
const analysis = (title, over = {}) => ({
  consensus: { riskScore: 4, riskLevel: 'yellow', plainTitle: title, summaryTlDr: 'Pe scurt.', affectedGroups: [] },
  council: { codex: { status: 'ok', riskScore: 4 } },
  ...over,
});

/** Un depozit cu datele „publicate ieri” comise; întoarce funcții de scris în data/ și de comis. */
function repo(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'poarta-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...argv) => execFileSync('git', ['-C', root, '-c', 'user.name=test', '-c', 'user.email=test@example.org', '-c', 'commit.gpgsign=false', ...argv], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const file = (rel) => path.join(root, 'data', rel);
  const write = (rel, value) => {
    fs.mkdirSync(path.dirname(file(rel)), { recursive: true });
    fs.writeFileSync(file(rel), typeof value === 'string' ? value : JSON.stringify(value, null, 1) + '\n');
  };
  const commit = () => (git('add', '-A'), git('commit', '-q', '-m', 'Date'));
  git('init', '-q', '-b', 'main');
  for (const [rel, value] of Object.entries(files)) write(rel, value);
  commit();
  return { root, git, write, commit, read: (rel) => JSON.parse(fs.readFileSync(file(rel), 'utf8')), has: (rel) => fs.existsSync(file(rel)), keepIn: path.join(root, '.cache', 'respinse') };
}

test('o înregistrare stricată ia varianta de ieri, iar proiectele bune de azi rămân', (t) => {
  const r = repo(t, {
    'senat-bills.json': [bill(1), bill(2)],
    'analyses/b1-2026.json': analysis('Titlul de ieri'),
    'analyses/plx-585-2026.json': analysis('Pl-x 585 de ieri'),
    'votes/plx-585-2026.json': { votes: [], committee: [] },
  });
  // Azi: un proiect nou, unul căruia Senatul i-a golit termenul, unul nou fără termen, și trei fișiere stricate.
  r.write('senat-bills.json', [bill(3), bill(1, { consultationDeadline: '' }), bill(2, { officialTitle: 'Titlul de azi' }), bill(4, { consultationDeadline: '' })]);
  r.write('analyses/b1-2026.json', '{"consensus":{"riskScore":3');
  r.write('analyses/plx-585-2026.json', analysis('', {}));
  r.write('analyses/b3-2026.json', analysis('Analiza de azi'));
  r.write('votes/plx-585-2026.json', '<<<<<<< HEAD\n{"votes":[]}');

  const { checked, replaced } = repairData(r.root, r);
  assert.equal(checked, 5);
  const bills = r.read('senat-bills.json');
  assert.deepEqual(bills.map((b) => b.id), ['B3/2026', 'B1/2026', 'B2/2026']);
  assert.equal(bills[1].consultationDeadline, '16-01-2027', 'termenul de ieri');
  assert.equal(bills[2].officialTitle, 'Titlul de azi');
  assert.equal(r.read('analyses/b1-2026.json').consensus.plainTitle, 'Titlul de ieri');
  assert.equal(r.read('analyses/plx-585-2026.json').consensus.plainTitle, 'Pl-x 585 de ieri');
  assert.equal(r.read('analyses/b3-2026.json').consensus.plainTitle, 'Analiza de azi');
  assert.deepEqual(r.read('votes/plx-585-2026.json').votes, []);

  const today = new Date().toISOString().slice(0, 4);
  const by = Object.fromEntries(replaced.map((x) => [`${x.file} ${x.slug}`, x]));
  assert.equal(replaced.length, 5);
  assert.match(by['senat-bills.json b1-2026'].why, /consultationDeadline/);
  assert.ok(by['senat-bills.json b1-2026'].day.startsWith(today));
  assert.equal(by['senat-bills.json b4-2026'].day, null, 'B4 n-a fost publicat niciodată: lipsește azi');
  assert.match(by['analyses/plx-585-2026.json plx-585-2026'].why, /consensus\.plainTitle/);
  assert.match(by['analyses/b1-2026.json b1-2026'].why, /nu se citește/);
  // Varianta respinsă rămâne de văzut, iar a doua trecere nu mai găsește nimic.
  assert.equal(fs.readFileSync(path.join(r.keepIn, 'analyses/b1-2026.json'), 'utf8'), '{"consensus":{"riskScore":3');
  assert.deepEqual(repairData(r.root, r).replaced, []);
});

test('un fișier stricat fără variantă publicată lipsește azi, nu oprește site-ul', (t) => {
  const r = repo(t, { 'senat-bills.json': [bill(1)] });
  r.write('analyses/b1-2026.json', analysis('Scor lipsă', { council: { codex: { status: 'ok' } } }));
  const { replaced } = repairData(r.root, r);
  assert.deepEqual(replaced.map(({ file, day }) => [file, day]), [['analyses/b1-2026.json', null]]);
  assert.match(replaced[0].why, /codex n-are scor/);
  assert.equal(r.has('analyses/b1-2026.json'), false);
});

test('varianta din ultimul commit e și ea stricată (1 decembrie: datele s-au comis fără publicare): se caută mai în urmă', (t) => {
  const r = repo(t, { 'senat-bills.json': [bill(1)], 'analyses/b1-2026.json': analysis('Bună') });
  r.write('analyses/b1-2026.json', '{"trunchiat":');
  r.commit();
  assert.equal(repairData(r.root, r).replaced[0].day?.length, 10);
  assert.equal(r.read('analyses/b1-2026.json').consensus.plainTitle, 'Bună');
});

test('lista golită ia varianta de ieri întreagă; fără nicio listă bună a Senatului, rularea se oprește', (t) => {
  const row = { slug: 'oug-53-2026', n: 53, year: 2026, date: '2026-12-10' };
  const r = repo(t, { 'senat-bills.json': [bill(1)], 'ordonante/index.json': { items: [row] }, 'cdep/index.json': { an: 2026, proiecte: [] } });
  r.write('ordonante/index.json', { items: [] });
  r.write('cdep/index.json', { an: 2027, proiecte: [] });
  assert.deepEqual(repairData(r.root, r).replaced.map((x) => x.file), ['ordonante/index.json']);
  assert.equal(r.read('ordonante/index.json').items.length, 1);
  assert.equal(r.read('cdep/index.json').an, 2027, 'pe 1 ianuarie lista Camerei e goală și e bună');

  const empty = repo(t, { 'senat-bills.json': [] });
  assert.throws(() => repairData(empty.root, empty), /senat-bills\.json/);
});

test('build-ul căzut pe o pagină: fișierele proiectului, și cele noi, se întorc la ce era publicat', (t) => {
  // Jurnalul din 1 decembrie 2026.
  const slug = failedPageSlug('Error occurred prerendering page "/camera/plx-585-2026". Read more: https://nextjs.org/docs/messages/prerender-error\nTypeError: Cannot read properties of undefined (reading \'label\')');
  assert.equal(slug, 'plx-585-2026');
  assert.equal(failedPageSlug('Type error: x is not a function'), null);
  const r = repo(t, { 'senat-bills.json': [bill(1)], 'analyses/plx-585-2026.json': analysis('De ieri'), 'analyses/plx-58-2026.json': analysis('Alt proiect') });
  r.write('analyses/plx-585-2026.json', analysis('De azi'));
  r.write('analyses/plx-58-2026.json', analysis('Alt proiect, de azi'));
  r.write('avize/plx-585-2026.json', { documents: [] });
  assert.deepEqual(restoreSlug(r.root, slug, r).sort(), ['analyses/plx-585-2026.json', 'avize/plx-585-2026.json']);
  assert.equal(r.read('analyses/plx-585-2026.json').consensus.plainTitle, 'De ieri');
  assert.equal(r.read('analyses/plx-58-2026.json').consensus.plainTitle, 'Alt proiect, de azi');
  assert.equal(r.has('avize/plx-585-2026.json'), false);
  assert.deepEqual(restoreSlug(r.root, slug, r), [], 'nimic schimbat: build-ul nu are de ce să mai încerce');
});

test('memoria webpack stricată: se șterge doar pentru eroarea ei și doar dacă există', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'webpack-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cache = path.join(root, '.next/cache/webpack');
  const crash = "TypeError: Cannot read properties of undefined (reading 'length')\n    at WasmHash._updateWithBuffer (bundle5.js:29:1434964)";
  assert.equal(dropBrokenWebpackCache(root, crash), false, 'fără memorie nu e nimic de reluat');
  fs.mkdirSync(path.join(cache, 'client-production'), { recursive: true });
  assert.equal(dropBrokenWebpackCache(root, "TypeError: Cannot read properties of undefined (reading 'length')\n    at Page (page.js:1:1)"), false);
  assert.equal(fs.existsSync(cache), true);
  assert.equal(dropBrokenWebpackCache(root, crash), true);
  assert.equal(fs.existsSync(cache), false);
});

test('codul neterminat nu se publică: altă ramură sau fișiere necomise; ce scrie chiar rularea nu contează', (t) => {
  const r = repo(t, { 'senat-bills.json': [bill(1)] });
  const put = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(r.root, rel)), { recursive: true });
    fs.writeFileSync(path.join(r.root, rel), text);
  };
  put('src/app/page.tsx', 'export default null;');
  put('scripts/straja-daily.mjs', '// rularea');
  put('scripts/trimiteri/audits/a.json', '{}');
  r.commit();
  assert.equal(unfinishedCode(r.root), null);
  r.write('senat-bills.json', [bill(2)]);
  put('scripts/trimiteri/audits/a.json', '{"nou":1}');
  put('public/docs/memoriu.docx', 'x');
  put('scripts/proba.mjs', '// de mână');
  assert.equal(unfinishedCode(r.root), null);
  put('src/app/nou/page.tsx', 'pe jumătate');
  put('scripts/straja-daily.mjs', '// altfel');
  assert.equal(unfinishedCode(r.root), 'cod necomis: scripts/straja-daily.mjs, src/app/nou/page.tsx');
  r.commit();
  r.git('checkout', '-q', '-b', 'pagina-noua');
  assert.equal(unfinishedCode(r.root), 'depozitul e pe ramura „pagina-noua”, nu pe main');
});

test('amprenta site-ului: se schimbă cu datele și codul, nu cu commit-ul lor sau cu evidența alertelor', (t) => {
  const r = repo(t, { 'senat-bills.json': [bill(1)], 'digests/state.json': { day: '2026-12-21' } });
  const put = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(r.root, rel)), { recursive: true });
    fs.writeFileSync(path.join(r.root, rel), text);
  };
  const first = siteFingerprint(r.root);
  r.write('digests/state.json', { day: '2026-12-22' });
  put('ops-jurnal.txt', 'nu e pe site');
  assert.equal(siteFingerprint(r.root), first);

  r.write('news/b1-2026.json', { articles: [] });
  const withNews = siteFingerprint(r.root);
  assert.notEqual(withNews, first, 'un fișier nou, încă necomis');
  assert.match(r.git('status', '--porcelain'), /\?\? data\/news\//, 'indexul adevărat rămâne neatins');
  r.commit();
  assert.equal(siteFingerprint(r.root), withNews, 'comise, datele sunt aceleași');

  put('src/app/page.tsx', 'export default null;');
  put('public/docs/memoriu.docx', 'x');
  const withCode = siteFingerprint(r.root);
  assert.notEqual(withCode, withNews);
  fs.rmSync(path.join(r.root, 'public/docs/memoriu.docx'));
  fs.rmSync(path.join(r.root, 'src/app/page.tsx'));
  assert.equal(siteFingerprint(r.root), withNews);
});

test('lacătul publicării: îl ține doar un proces viu, iar unul rămas după o oprire bruscă se ia', async (t) => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lacat-')), 'ops', 'build.lock');
  t.after(() => fs.rmSync(path.dirname(path.dirname(file)), { recursive: true, force: true }));
  assert.equal(lockHeld(file), false);
  assert.equal(takeLock(file), true);
  assert.equal(fs.readFileSync(file, 'utf8'), String(process.pid));
  assert.equal(takeLock(file), false, 'luat o dată, nu se mai dă');

  const other = spawn('sleep', ['30']);
  fs.writeFileSync(file, `${other.pid}\n`);
  assert.equal(takeLock(file), false);
  other.kill();
  await new Promise((resolve) => other.on('close', resolve));
  assert.equal(takeLock(file), true);
});

test('dailyRunning: după lacătul copiei principale, și dintr-un worktree; un proces care doar pomenește scriptul nu contează', async (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'daily-running-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const main = path.join(dir, 'main');
  const git = (...a) => execFileSync('git', ['-C', main, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { stdio: 'ignore' });
  fs.mkdirSync(path.join(main, 'ops'), { recursive: true });
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'x');
  git('worktree', 'add', '-q', path.join(dir, 'wt'));
  // Ce prindea pgrep -f: numele scriptului în linia de comandă a altui proces.
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', 'scripts/straja-daily.mjs'], { stdio: 'ignore' });
  t.after(() => other.kill('SIGKILL'));
  assert.equal(dailyRunning(main), false);
  fs.writeFileSync(path.join(main, 'ops', 'daily.lock'), String(process.pid));
  assert.equal(dailyRunning(main), true);
  assert.equal(dailyRunning(path.join(dir, 'wt')), true);
  other.kill('SIGKILL');
  await new Promise((r) => other.on('exit', r));
  fs.writeFileSync(path.join(main, 'ops', 'daily.lock'), String(other.pid));
  assert.equal(dailyRunning(main), false, 'un lacăt rămas de la un proces oprit');
});
