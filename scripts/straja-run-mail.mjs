#!/usr/bin/env node
// Previzualizarea e-mailului despre actualizarea zilnică (email/run-report.mjs, trimis de worker/watch.ts), din jurnalul
// unei zile: faptele se scot din ops/logs/AAAA-LL-ZZ.log (factsFromLog din lib/run-facts.mjs), iar e-mailul se scrie
// într-un fișier HTML, ca să-l vezi în browser. Nu trimite nimic și nu scrie nimic în D1.
//
//   node scripts/straja-run-mail.mjs [--day=AAAA-LL-ZZ] [--la=HH:MM] [--out=fișier.html] [--log=…] [--stare=…]
//
//   --day   ziua jurnalului (implicit azi)
//   --log   alt jurnal decât ops/logs/AAAA-LL-ZZ.log; --stare, alt .cache/trimiteri/verify-bill-findings-state.json
//   --la    e-mailul „nu s-a terminat”, cu faptele de până la ora aceea
//   --out   unde se scrie (implicit ops/run-mail/AAAA-LL-ZZ[-HHMM].html); faptele se scriu alături, în .json
//
// Jurnalele de dinainte de 18 decembrie 2026 n-au rândurile „💤”: somnul unui pas se pune atunci la începutul lui.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runEmail } from '../email/run-report.mjs';
import { bucharestOffset, factsFromLog, parseRunLog } from './lib/run-facts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const opt = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const day = opt.day ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });
if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`--day=AAAA-LL-ZZ, nu ${day}`);
const la = opt.la && /^\d{2}:\d{2}$/.test(opt.la) ? opt.la : null;

const logFile = opt.log ?? path.join(ROOT, 'ops', 'logs', `${day}.log`);
const run = parseRunLog(fs.readFileSync(logFile, 'utf8'), day);
let handState = null;
try {
  handState = JSON.parse(fs.readFileSync(opt.stare ?? path.join(ROOT, '.cache', 'trimiteri', 'verify-bill-findings-state.json'), 'utf8'));
} catch {
  // fără semnalări de verificat de mână
}
const upTo = la ? Date.parse(`${day}T${la}:00Z`) - bucharestOffset(day) * 60_000 : null;
const facts = factsFromLog(run, { day, handState, upTo });
const kind = la ? 'unfinished' : 'failed';
const problems = facts.issues.map((i) => i.title);
const email = runEmail({ kind, day, facts, summary: run.summary, problems, startedAt: facts.start, now: new Date(upTo ?? Date.now()) });

const out = path.resolve(opt.out ?? path.join(ROOT, 'ops', 'run-mail', `${day}${la ? `-${la.replace(':', '')}` : ''}.html`));
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, email.html);
fs.writeFileSync(out.replace(/\.html$/, '') + '.json', JSON.stringify(facts, null, 2) + '\n');
fs.writeFileSync(out.replace(/\.html$/, '') + '.txt', `${email.subject}\n\n${email.text}\n`);
console.log(`${email.subject}\n${path.relative(process.cwd(), out)} · ${Math.round(Buffer.byteLength(email.html) / 1024)} KB HTML, ${JSON.stringify(facts).length} caractere de fapte`);
