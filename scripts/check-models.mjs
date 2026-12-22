#!/usr/bin/env node
// Verifică în fiecare zi (pasul „Modele” din straja-daily.mjs) dacă modelele analizelor, CODEX_MODEL și AGY_MODEL din
// lib/ai-cli.mjs, mai sunt oferite și dacă li s-a anunțat retragerea, ca înlocuitorul să fie încercat înainte
// (~/work/destraja-eval/models/retest.mjs) și nu după ce analizele încep să dea eroare. Spune și ce modele noi au apărut.
//   node scripts/check-models.mjs [--notify]
// --notify: o problemă sau un model nou ajunge și ca notificare pe Mac. Iese mereu cu 0: rularea zilnică nu se oprește
// pentru asta; problemele sunt rândurile cu „⚠️”.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AGY_MODEL, BINS, CODEX_MODEL } from './lib/ai-cli.mjs';
import { modelProblems, newModels, parseAgyModels } from './lib/model-watch.mjs';
import { guardArgs } from './lib/args.mjs';

guardArgs(import.meta.url, ['--notify']);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEEN_FILE = path.join(ROOT, '.cache', 'models-seen.json');
const notify = process.argv.includes('--notify');

function run(bin, argv, env = {}) {
  const r = spawnSync(bin, argv, { cwd: ROOT, encoding: 'utf8', timeout: 90_000, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  return r.status === 0 ? r.stdout : null;
}

// Catalogul codex, cu autentificarea analizelor (.cache/codex-home, ca în lib/ai-cli.mjs); comanda îl și reîmprospătează.
let codexCatalog = null;
try {
  codexCatalog = JSON.parse(run(BINS.codex, ['debug', 'models'], { CODEX_HOME: path.join(ROOT, '.cache', 'codex-home') }) ?? 'null');
} catch {
  codexCatalog = null;
}
const agyOut = run(BINS.agy, ['models']);
const agyList = agyOut ? parseAgyModels(agyOut) : null;

const { problems, notes } = modelProblems({ codexModel: CODEX_MODEL, codexCatalog, agyModel: AGY_MODEL, agyList });
let seen = null;
try {
  seen = JSON.parse(fs.readFileSync(SEEN_FILE, 'utf8'));
} catch {
  seen = null;
}
const { fresh, next } = newModels({ seen, codexCatalog, agyList });
fs.mkdirSync(path.dirname(SEEN_FILE), { recursive: true });
fs.writeFileSync(SEEN_FILE, JSON.stringify(next, null, 2) + '\n');

for (const n of notes) console.log(`✓ ${n}`);
for (const p of problems) console.log(`⚠️  ${p}`);
if (fresh.length) console.log(`🆕 Modele noi: ${fresh.join(', ')}`);

const RETEST = 'Re-test: node ~/work/destraja-eval/models/retest.mjs <model>';
if (problems.length) console.log(RETEST);
if (notify && (problems.length || fresh.length)) {
  const text = problems.length ? `${problems[0]}. ${RETEST}` : `Modele noi: ${fresh.join(', ')}. ${RETEST}`;
  const safe = text.replace(/["\\]/g, '');
  const child = spawn('osascript', ['-e', `display notification "${safe}" with title "destrajă.ro: modele"`], { stdio: 'ignore' });
  child.on('error', () => {});
}
