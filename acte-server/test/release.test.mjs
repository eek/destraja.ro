// Pachetul care ajunge pe VM: opțiunile lui release.mjs (fără să pornim scriptul care publică) și serverul într-un singur
// fișier.
//   node --test acte-server/test/release.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { buildFixture } from '../tools/build-fixture.mjs';
import { bundleServer } from '../tools/bundle.mjs';
import { readOptions, USAGE } from '../tools/release-options.mjs';
import { smokeChecks } from '../tools/smoke.mjs';
import { transformShell } from '../tools/template.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acte-rel-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('release: publică doar cu --publish; o opțiune necunoscută și --help nu publică (21 decembrie: --help a publicat cu noindex)', () => {
  assert.equal(readOptions([]).publish, false);
  assert.equal(readOptions(['--help']).help, true);
  assert.equal(readOptions(['--help']).publish, false);
  assert.match(USAGE, /--publish --launch/);
  assert.throws(() => readOptions(['--hlep']), /--hlep/);
  assert.throws(() => readOptions(['--publish', '--launch', '--lansat']), /--lansat/);
  assert.throws(() => readOptions(['status']), /status/);
});

test('release: --publish spune și dacă paginile se indexează; din lansat în nelansat se trece doar cu --unlaunch', () => {
  assert.throws(() => readOptions(['--publish']), /--launch .* sau --unlaunch/);
  assert.throws(() => readOptions(['--publish', '--reports', '--if-changed']), /--unlaunch/);
  assert.throws(() => readOptions(['--publish', '--launch', '--unlaunch']), /nu merg împreună/);
  assert.throws(() => readOptions(['--if-changed']), /doar cu --publish/);
  assert.throws(() => readOptions(['--rollback', '--reports']), /singure/);
  const daily = readOptions(['--publish', '--if-changed', '--reports', '--launch']);
  assert.deepEqual([daily.publish, daily.launch, daily.reports, daily['if-changed']], [true, true, true, true]);
  assert.equal(readOptions(['--publish', '--unlaunch']).launch, false);
});

// Antetul site-ului pe scurt: ce cere proba din el (tools/smoke.mjs).
const SHELL = `<!DOCTYPE html><html lang="ro"><head><link rel="stylesheet" href="/_next/static/css/a1.css" data-precedence="next"/><title>ACTE_SHELL</title><script>(function(){try{var t=localStorage.getItem('lastraja-theme')}catch(e){}})();</script></head><body><header class="sticky"><button type="button" data-top="true" aria-expanded="false" aria-controls="meniu-parlament">Parlament</button><div id="meniu-parlament"></div><button type="button" aria-label="Treci la tema întunecată" class="c"><span></span></button><button type="button" aria-expanded="false" aria-controls="meniu-mobil" aria-label="Deschide meniul"><svg class="lucide-menu"></svg></button></header><nav id="meniu-mobil" hidden=""></nav><main><div id="act-root"><!--ACT:MAIN--></div></main><div role="radiogroup" aria-label="Tema site-ului"><button type="button" role="radio" aria-checked="true" class="x">Automată</button></div></body></html>`;

test('pachetul: un singur fișier, pornește fără repo, trece proba de pe VM și pune legăturile în text', async () => {
  const dir = path.join(tmp, 'rel');
  fs.mkdirSync(path.join(dir, 'static'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'template.html'), transformShell(SHELL).html);
  fs.copyFileSync(new URL('../public/acte-articole.js', import.meta.url), path.join(dir, 'static', 'acte-articole.js'));
  await bundleServer(path.join(dir, 'server.mjs'));
  const fx = buildFixture({ outDir: path.join(tmp, 'fx'), generation: 1, synthetic: false });
  const port = await new Promise((resolve) => {
    const probe = http.createServer().listen(0, '127.0.0.1', () => {
      const { port: free } = probe.address();
      probe.close(() => resolve(free));
    });
  });
  const child = spawn(process.execPath, [path.join(dir, 'server.mjs'), '--data', fx.dataDir, '--release', dir, '--port', String(port)], { cwd: tmp, stdio: ['ignore', 'ignore', 'pipe'] });
  try {
    const said = await new Promise((resolve) => {
      let out = '';
      child.stderr.on('data', (c) => /ascult pe/.test((out += c)) && resolve(out));
      child.on('exit', () => resolve(out));
    });
    assert.match(said, /ascult pe/);
    const get = async (p) => {
      const r = await fetch(`http://127.0.0.1:${port}${p}`, { redirect: 'manual' });
      return { status: r.status, body: await r.text() };
    };
    for (const c of smokeChecks({ og: false }).fixture) {
      const r = await get(c.path);
      assert.ok((c.status ?? [200]).includes(r.status), `${c.path}: ${r.status}`);
      for (const x of c.contains ?? []) assert.ok(r.body.includes(x), `${c.path}: lipsește ${x}`);
    }
    const { body: page } = await get('/lege-3-2026');
    assert.match(page, /<a href="\/acte\/oug-109-2024#art-2">art\. 2 din Ordonanța de urgență a Guvernului nr\. 109\/2024<\/a>/);
  } finally {
    child.kill();
  }
});

test('--if-changed: aceleași date și același cod dau aceleași fișiere (ora din ele urca zilnic o versiune nouă)', async () => {
  const build = async (name) => {
    const dir = path.join(tmp, name);
    const fx = buildFixture({ outDir: dir, generation: 1, synthetic: false });
    await bundleServer(path.join(dir, 'server.mjs'));
    return ['server.mjs', path.relative(dir, path.join(fx.genDir, 'meta.sqlite')), path.relative(dir, path.join(fx.genDir, 'manifest.json')), 'data/blobs/000001.sqlite'].map((f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex'));
  };
  const first = await build('a');
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(await build('b'), first);
});
