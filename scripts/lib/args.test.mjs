// Opțiunile scripturilor: una necunoscută oprește scriptul înainte să facă ceva, iar --help doar arată antetul. Scripturile
// adevărate nu se pornesc aici (publică, trimit sau scriu); pentru ele se citește doar codul.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { argsProblem } from './args.mjs';

const LIB = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.resolve(LIB, '..');

test('argsProblem: opțiunile știute trec, restul nu', () => {
  const options = ['--send', '--day='];
  assert.equal(argsProblem([], options), null);
  assert.equal(argsProblem(['--send', '--day=2026-12-21'], options), null);
  assert.match(argsProblem(['--sned'], options), /necunoscută: --sned/);
  assert.match(argsProblem(['--send=1'], options), /necunoscută: --send=1/);
  assert.match(argsProblem(['--day'], options), /--day cere o valoare/);
  assert.match(argsProblem(['--day='], options), /--day cere o valoare/);
  assert.match(argsProblem(['-n'], options), /necunoscută: -n/);
  assert.match(argsProblem(['b660-2026'], options), /b660-2026/);
  assert.equal(argsProblem(['b660-2026'], options, 'un proiect'), null);
});

test('guardArgs: un script pornit cu --help sau cu o opțiune greșită nu ajunge la lucru', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'args-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'publica.mjs');
  fs.writeFileSync(file, `#!/usr/bin/env node\n// Publică site-ul.\n//   node publica.mjs --send\nimport { guardArgs } from ${JSON.stringify(path.join(LIB, 'args.mjs'))};\n\nguardArgs(import.meta.url, ['--send']);\nconsole.log('PUBLICAT');\n`);
  const run = (...argv) => spawnSync(process.execPath, [file, ...argv], { encoding: 'utf8' });
  assert.match(run('--send').stdout, /PUBLICAT/);
  const help = run('--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Publică site-ul\.\n {2}node publica\.mjs --send\n\nOpțiuni: --send --help/);
  assert.doesNotMatch(help.stdout, /PUBLICAT/);
  const typo = run('--sent');
  assert.equal(typo.status, 2);
  assert.match(typo.stderr, /necunoscută: --sent.*N-am făcut nimic/);
  assert.equal(typo.stdout, '');
  // Importat de alt script, nu se uită la opțiunile aceluia.
  const other = path.join(dir, 'altul.mjs');
  fs.writeFileSync(other, "import './publica.mjs';\n");
  assert.match(spawnSync(process.execPath, [other, '--altceva'], { encoding: 'utf8' }).stdout, /PUBLICAT/);
});

/** Opțiunile acceptate de un script, din apelul guardArgs, și codul lui de după importuri. */
function guarded(name) {
  const code = fs.readFileSync(path.join(SCRIPTS, name), 'utf8');
  const call = /^guardArgs\(import\.meta\.url(?:, \[([^\]]*)\])?(, '[^']*')?\);$/m.exec(code);
  if (!call) return null;
  const options = [...(call[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
  return { code, before: code.slice(0, call.index), options, free: Boolean(call[2]) };
}
const names = fs.readdirSync(SCRIPTS).filter((f) => f.endsWith('.mjs'));
const all = Object.fromEntries(names.map((n) => [`scripts/${n}`, guarded(n)]).filter(([, g]) => g));

test('scripturile care publică, trimit, șterg sau scriu în producție își verifică opțiunile înainte de orice', () => {
  const must = ['acte-contested', 'setup-redirects', 'straja-cdep', 'straja-cdep-vechi', 'straja-council', 'straja-daily', 'straja-digest', 'straja-documente', 'straja-reports', 'straja-reports-job', 'straja-sync'];
  assert.deepEqual(must.filter((n) => !all[`scripts/${n}.mjs`]), []);
  for (const [name, { before }] of Object.entries(all)) {
    // Între antet și apel sunt doar importuri.
    const rest = before.replace(/^(#!.*|\/\/.*)$/gm, '').replace(/^import\b[\s\S]*?;$/gm, '').trim();
    assert.equal(rest, '', `${name}: ceva rulează înaintea verificării`);
  }
});

test('fiecare opțiune pe care un script o citește e și acceptată', () => {
  for (const [name, { code, options }] of Object.entries(all)) {
    const read = [
      ...[...code.matchAll(/(?:args|argv|ARGS)\.(?:includes|has)\('(--[a-z-]+)'\)/g)].map((m) => m[1]),
      ...[...code.matchAll(/startsWith\('(--[a-z-]+=)'\)/g)].map((m) => m[1]),
      ...[...code.matchAll(/\b(?:flag|has)\('(?:--)?([a-z][a-z0-9-]*)'\)/g)].map((m) => `--${m[1]}`),
      ...[...code.matchAll(/\b(?:opt|arg)\('([a-z][a-z0-9-]*)'/g)].map((m) => `--${m[1]}=`),
    ];
    assert.deepEqual([...new Set(read)].filter((o) => !options.includes(o)), [], name);
  }
});

test('opțiunile cu care rularea zilnică și jobul rapoartelor pornesc scripturile sunt acceptate', () => {
  let seen = 0;
  for (const caller of ['straja-daily.mjs', 'straja-reports-job.mjs']) {
    const code = fs.readFileSync(path.join(SCRIPTS, caller), 'utf8');
    for (const [, script, rest] of code.matchAll(/'node', \['(scripts\/[a-z-]+\.mjs)'([^\]]*)\]/g)) {
      const g = all[script];
      if (!g) continue;
      seen++;
      const argv = [...rest.matchAll(/['`](--[a-z-]+(?:=[^'`]*)?)['`]/g)].map((m) => m[1]);
      assert.equal(argsProblem(argv, g.options, g.free ? 'da' : ''), null, `${caller} → ${script} ${argv.join(' ')}`);
      // Un argument care nu e text (b.slug): scriptul trebuie să primească și altceva decât opțiuni.
      if (/, [a-z.]*slug\b/.test(rest)) assert.ok(g.free, `${script} primește un proiect`);
    }
  }
  assert.ok(seen > 15, `${seen} porniri găsite`);
});
