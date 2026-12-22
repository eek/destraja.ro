#!/usr/bin/env node
// La 10 minute (launchd, ro.destraja.reports): verifică rapoartele cititorilor imediat, nu doar la rularea zilnică.
// Când un raport e decis (corectat sau respins), face commit datelor, publică site-ul, ca pagina să arate rezultatul,
// și abia apoi trimite e-mailul cu rezultatul. Fără rapoarte noi, rămâne la câteva interogări D1.
//
// Nu face nimic cât rulează actualizarea zilnică (ops/daily.lock); aceasta așteaptă la rândul ei să se termine jobul
// (ops/reports.lock). Nu face nimic nici cât depozitul are cod neterminat (altă ramură sau fișiere necomise), fiindcă l-ar
// publica. Cât există .cache/publish-paused, verifică rapoartele, dar nu publică și nu trimite e-mailuri.
// Un rezultat decis și încă nepublicat (.cache/rapoarte-nepublicate) nu pleacă pe e-mail: îl publică și îl trimite rularea
// zilnică sau următorul raport decis.
// Jurnalul: ops/logs/rapoarte-AAAA-LL-ZZ.log, doar când s-a întâmplat ceva.
//
//   node scripts/straja-reports-job.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { guardArgs } from './lib/args.mjs';
import { dropBrokenWebpackCache, lockHeld, repairData, takeLock, unfinishedCode } from './lib/publish-gate.mjs';

guardArgs(import.meta.url);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DAILY_LOCK = path.join(ROOT, 'ops', 'daily.lock');
const LOCK = path.join(ROOT, 'ops', 'reports.lock');
// Ținut cât se publică, de oricine: rularea zilnică, jobul acesta sau npm run deploy.
const BUILD_LOCK = path.join(ROOT, 'ops', 'build.lock');
const PUBLISH_PAUSE = path.join(ROOT, '.cache', 'publish-paused');
const UNPUBLISHED = path.join(ROOT, '.cache', 'rapoarte-nepublicate');
const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });
const logFile = path.join(ROOT, 'ops', 'logs', `rapoarte-${day}.log`);
let output = '';

// timeoutMs 0: fără limită, pentru pașii care cheamă modele (straja-reports.mjs): un model lent se așteaptă.
function run(cmd, argv, timeoutMs = 1_800_000) {
  return new Promise((resolve) => {
    const child = spawn(cmd, argv, { cwd: ROOT, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (c) => (out += c));
    child.stderr.on('data', (c) => (out += c));
    const timer = timeoutMs > 0 ? setTimeout(() => child.kill('SIGTERM'), timeoutMs) : null;
    child.on('close', (code) => {
      clearTimeout(timer);
      output += `\n$ ${cmd} ${argv.join(' ')}\n${out.trim()}\n${code === 0 ? '✓' : `✗ cod ${code}`}\n`;
      resolve({ ok: code === 0, out });
    });
  });
}

async function main() {
  if (lockHeld(DAILY_LOCK)) return;
  const unfinished = unfinishedCode(ROOT);
  if (unfinished) {
    console.log(`${new Date().toISOString()} rapoartele așteaptă: ${unfinished}`);
    return;
  }
  if (!takeLock(LOCK)) return;
  try {
    const paused = fs.existsSync(PUBLISH_PAUSE);
    const triage = await run('node', ['scripts/straja-reports.mjs', '--defer-notify'], 0);
    const counts = JSON.parse(triage.out.match(/✅ (\{.*?\})/)?.[1] ?? '{}');
    const decided = (counts.fixed ?? 0) + (counts.rejected ?? 0);
    if (decided) fs.writeFileSync(UNPUBLISHED, day);
    if (decided && !paused) {
      while (!takeLock(BUILD_LOCK)) await new Promise((resolve) => setTimeout(resolve, 30_000));
      const { replaced } = repairData(ROOT, { keepIn: path.join(ROOT, '.cache', 'date-respinse', day) });
      for (const r of replaced) output += `\n⚠️ data/${r.file} (${r.slug}): ${r.why}; ${r.day ? `varianta din ${r.day}` : 'lipsește'}\n`;
      await run('git', ['add', 'data/reports', 'data/analyses']);
      await run('git', ['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', `Rapoarte: ${decided} verificate (${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ')})`, '--', 'data/reports', 'data/analyses']);
      const migrate = await run('npx', ['wrangler', 'd1', 'migrations', 'apply', 'lastraja', '--remote']);
      let build = migrate.ok && (await run('npx', ['next', 'build'], 3_600_000));
      if (build && !build.ok && dropBrokenWebpackCache(ROOT, build.out)) build = await run('npx', ['next', 'build'], 3_600_000);
      const deploy = build?.ok && (await run('npx', ['wrangler', 'deploy']));
      fs.rmSync(BUILD_LOCK, { force: true });
      // E-mailul spune că rezultatul e pe pagină; fără publicare îl lăsăm pentru rularea următoare.
      if (deploy?.ok) {
        fs.rmSync(UNPUBLISHED, { force: true });
        await run('node', ['scripts/straja-reports.mjs', '--notify'], 0);
      }
    } else if (!paused && !fs.existsSync(UNPUBLISHED)) {
      // Rezultate decise mai devreme (de rularea zilnică) și încă netrimise, de exemplu după o eroare de trimitere.
      await run('node', ['scripts/straja-reports.mjs', '--notify'], 0);
    }
    if (decided || !triage.ok || /✗|n-a plecat|eroare/.test(output)) {
      fs.mkdirSync(path.dirname(logFile), { recursive: true });
      fs.appendFileSync(logFile, `\n=== ${new Date().toISOString()} ===${output}`);
    }
  } finally {
    fs.rmSync(LOCK, { force: true });
  }
}

main().catch((err) => {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  fs.appendFileSync(logFile, `\n=== ${new Date().toISOString()} ===${output}\n${err.stack}\n`);
  fs.rmSync(LOCK, { force: true });
  process.exit(1);
});
