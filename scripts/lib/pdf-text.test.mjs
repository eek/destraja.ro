import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

// Un MinerU fals: pornește un nepot într-o sesiune proprie (setsid), care moștenește stdout/stderr și le ține deschise
// 30 de secunde, și scrie PID-ul nepotului în FAKE_PID_FILE. Cu FAKE_MODE=hang „lucrează” la nesfârșit; cu exit0 iese
// imediat cu succes, lăsând nepotul în urmă. Așa arăta ipoteza pentru cele 11.933 s ale lui b586 pe 25 noiembrie 2026:
// oprirea grupului de procese nu ajungea la nepot, iar „close” venea abia la ieșirea lui.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-text-test-'));
const fake = path.join(dir, 'fake-mineru.mjs');
fs.writeFileSync(
  fake,
  `#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
const args = process.argv.slice(2);
if (args[0] === 'nepot') setTimeout(() => {}, 30_000);
else if (args[0] === '--version') console.log('MinerU version: 4.0.12');
else if (args[0] === 'parse' && fs.readFileSync(process.env.FAKE_RUNS_FILE, 'utf8') === 'blocat o data') {
  // A doua pornire citește: un JSON pentru fiecare PDF, ca mineru-kit.
  const out = args[args.indexOf('-o') + 1];
  fs.mkdirSync(out, { recursive: true });
  for (const f of args.filter((a) => /in-\\d+\\.pdf$/.test(a))) fs.writeFileSync(path.join(out, path.basename(f, '.pdf') + '.json'), '{"pages":[{"page_idx":0}]}');
} else {
  if (args[0] === 'parse') fs.appendFileSync(process.env.FAKE_RUNS_FILE, 'blocat o data');
  const g = spawn(process.execPath, [process.argv[1], 'nepot'], { detached: true, stdio: ['ignore', 'inherit', 'inherit'] });
  fs.writeFileSync(process.env.FAKE_PID_FILE, String(g.pid));
  console.log('pornit');
  if (process.env.FAKE_MODE === 'exit0') process.exit(0);
  setInterval(() => {}, 1000);
}
`,
);
fs.chmodSync(fake, 0o755);
const pidFile = path.join(dir, 'nepot.pid');
// Câte porniri „parse” s-au blocat: MinerU fals se blochează la prima; dacă fișierul începe cu altceva, la toate.
const runsFile = path.join(dir, 'porniri');
fs.writeFileSync(runsFile, '');
// pdf-text.mjs citește MINERU_BIN și mediul lui MinerU la încărcare.
process.env.MINERU_BIN = fake;
process.env.LASTRAJA_OCR_HOME = path.join(dir, 'ocr-home');
process.env.FAKE_PID_FILE = pidFile;
process.env.FAKE_RUNS_FILE = runsFile;
process.env.FAKE_MODE = 'hang';
const { hiddenText, runTool, runMineru, stoppedTexts, writeBillTexts } = await import('./pdf-text.mjs');

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
async function gone(pid, ms = 2000) {
  for (const until = Date.now() + ms; Date.now() < until; ) {
    if (!alive(pid)) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return !alive(pid);
}

test.after(() => {
  try {
    process.kill(Number(fs.readFileSync(pidFile, 'utf8')), 'SIGKILL');
  } catch {
    // oprit deja
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test('runTool: la limită se încheie fără să aștepte un nepot care ține pipe-urile, iar nepotul e oprit', async () => {
  fs.rmSync(pidFile, { force: true });
  const t = Date.now();
  await assert.rejects(runTool(fake, [], { env: { ...process.env, FAKE_MODE: 'hang' }, timeoutMs: 1500 }), (err) => {
    assert.equal(err.timedOut, true);
    assert.match(err.message, /oprit după/);
    return true;
  });
  // Înainte: ~30 s (până ieșea nepotul). Acum: limita plus cel mult PIPE_GRACE_MS (3 s).
  assert.ok(Date.now() - t < 6000, `a durat ${Date.now() - t} ms`);
  assert.ok(await gone(Number(fs.readFileSync(pidFile, 'utf8'))), 'nepotul a rămas în viață');
});

test('runTool: o unealtă ieșită cu succes nu e ținută de nepotul rămas cu pipe-urile ei', async () => {
  fs.rmSync(pidFile, { force: true });
  const t = Date.now();
  const res = await runTool(fake, [], { env: { ...process.env, FAKE_MODE: 'exit0' }, timeoutMs: 60_000 });
  assert.match(res.stdout, /pornit/);
  assert.ok(Date.now() - t < 4500, `a durat ${Date.now() - t} ms`);
  process.kill(Number(fs.readFileSync(pidFile, 'utf8')), 'SIGKILL');
});

test('runMineru: blocat o dată, pornește din nou și citește tot ce a rămas (b589-2026, 24 decembrie)', async () => {
  fs.writeFileSync(runsFile, '');
  const cacheDir = path.join(dir, 'cache-o-data');
  fs.mkdirSync(cacheDir, { recursive: true });
  const docs = ['a', 'b'].map((h) => {
    fs.writeFileSync(path.join(dir, `${h}.pdf`), '%PDF-1.4 fals');
    return { pdfPath: path.join(dir, `${h}.pdf`), hash: h, pages: 1 };
  });
  const tool = { id: 'mineru-test', failures: 0 };
  assert.equal(await runMineru(docs, { cacheDir, tool, label: 'b589-2026', maxMs: 1000, pollMs: 100 }), 2);
  assert.equal(tool.failures, 0);
  assert.ok(!fs.existsSync(path.join(cacheDir, 'mineru-ratat')), 'o singură oprire nu se ține minte');
  assert.ok(await gone(Number(fs.readFileSync(pidFile, 'utf8'))), 'prima pornire a rămas în viață');
});

test('runMineru: documentul la care MinerU stă de două ori peste limită e ținut minte (mineru-ratat), iar rularea se încheie', async () => {
  fs.rmSync(pidFile, { force: true });
  fs.writeFileSync(runsFile, 'mereu|');
  const cacheDir = path.join(dir, 'cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const pdfPath = path.join(dir, 'doc.pdf');
  fs.writeFileSync(pdfPath, '%PDF-1.4 fals');
  const tool = { id: 'mineru-test', failures: 0 };
  const t = Date.now();
  const read = await runMineru([{ pdfPath, hash: 'abc123', pages: 1 }], { cacheDir, tool, label: 'b586-2026', maxMs: 1000, pollMs: 100 });
  assert.equal(read, 0);
  assert.ok(Date.now() - t < 11_000, `a durat ${Date.now() - t} ms`);
  assert.equal(fs.readFileSync(runsFile, 'utf8'), 'mereu|blocat o datablocat o data', 'două porniri, nu mai multe');
  assert.equal(tool.failures, 1);
  const failed = JSON.parse(fs.readFileSync(path.join(cacheDir, 'mineru-ratat', 'abc123-mineru-test.json'), 'utf8'));
  assert.equal(failed.ori, 1);
  assert.match(failed.eroare, /oprit după/);
  assert.ok(await gone(Number(fs.readFileSync(pidFile, 'utf8'))), 'nepotul a rămas în viață');
});

test('stoppedTexts: textul rămas de la Tesseract după o oprire a lui MinerU e reluat a doua zi, apoi după 7 zile', async () => {
  const cacheDir = path.join(dir, 'cache-reluare');
  const pdfDir = path.join(dir, 'b589-2026');
  const textDir = path.join(dir, 'texte-b589-2026');
  for (const d of [path.join(cacheDir, 'mineru-ratat'), pdfDir, textDir]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(pdfDir, 'other_26b589SE1.PDF'), '%PDF-1.4 blocat');
  fs.writeFileSync(path.join(pdfDir, 'other_26b589AV.PDF'), '%PDF-1.4 doar Tesseract, fără oprire');
  fs.writeFileSync(path.join(textDir, '_meta.json'), JSON.stringify({ other_SE1: 'ocr', other_AV: 'ocr' }));
  const hash = crypto.createHash('sha1').update('%PDF-1.4 blocat').digest('hex');
  const note = (days, ori, version = '4.0.12-standard-ocr') =>
    fs.writeFileSync(path.join(cacheDir, 'mineru-ratat', `${hash}-mineru-${version}.json`), JSON.stringify({ la: new Date(Date.now() - days * 86_400_000).toISOString(), ori, eroare: 'oprit după 3 min', pagini: 2 }));
  note(0, 1);
  assert.deepEqual(await stoppedTexts(pdfDir, textDir, cacheDir), [], 'nu în aceeași zi');
  note(1, 1);
  assert.deepEqual(await stoppedTexts(pdfDir, textDir, cacheDir), [{ name: 'other_SE1', pages: 2 }]);
  note(1, 2);
  assert.deepEqual(await stoppedTexts(pdfDir, textDir, cacheDir), []);
  note(7, 2);
  assert.equal((await stoppedTexts(pdfDir, textDir, cacheDir)).length, 1);
  fs.writeFileSync(path.join(textDir, '_meta.json'), JSON.stringify({ other_SE1: 'mineru', other_AV: 'ocr' }));
  assert.deepEqual(await stoppedTexts(pdfDir, textDir, cacheDir), [], 'citit între timp');
});

test('writeBillTexts: un text cu date personale ascunse de mână nu se mai citește din PDF, nici cu force sau reread', async () => {
  const pdfs = path.join(dir, 'ascuns', 'plx-1-2024');
  const texts = path.join(dir, 'ascuns', 'texte');
  fs.mkdirSync(pdfs, { recursive: true });
  fs.mkdirSync(texts, { recursive: true });
  // Nu e un PDF adevărat: dacă ar încerca să-l citească, textul ar rămâne cel vechi, dar onDoc sau o eroare l-ar trăda.
  fs.writeFileSync(path.join(pdfs, 'expunere_motive_em1.pdf'), '%PDF-1.4 stricat');
  fs.writeFileSync(path.join(texts, 'expunere_motive.txt'), 'A declarat [nume ascuns].');
  const meta = { expunere_motive: 'vision', 'expunere_motive:ascuns': '2026-12-26' };
  fs.writeFileSync(path.join(texts, '_meta.json'), JSON.stringify(meta));
  let read = 0;
  const pdfParse = async () => (read++, { text: 'A declarat Ion Popescu, din Cluj, la telefon.', numpages: 1 });
  for (const opts of [{}, { force: true }, { reread: ['expunere_motive'] }, { only: ['expunere_motive'] }]) {
    const got = await writeBillTexts(pdfs, texts, { pdfParse, cacheDir: path.join(dir, 'ascuns', 'cache'), onDoc: () => read++, ...opts });
    assert.equal(got.expunere_motive, 'A declarat [nume ascuns].');
  }
  assert.equal(read, 0);
  assert.equal(fs.readFileSync(path.join(texts, 'expunere_motive.txt'), 'utf8'), 'A declarat [nume ascuns].');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(texts, '_meta.json'), 'utf8')), meta);
  assert.equal(hiddenText(meta, 'expunere_motive'), true);
  assert.equal(hiddenText(meta, 'forma_senat'), false);
});
