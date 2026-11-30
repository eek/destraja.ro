// Poarta numărătorilor cu scăderi declarate (`merges`, contract §7.2): baze sqlite minuscule pentru logică, apoi
// activate-data.mjs pe un /srv/acte local, cu generațiile de test.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { countGate, parseMerges, unresolvedSlugs } from '../lib/gate.mjs';
import { buildFixture } from '../tools/build-fixture.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acte-gate-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** O bază cu doar acts(id, slug) și act_aliases, cât îi trebuie verificării slugurilor. */
function tinyDb(name, acts, aliases = []) {
  const file = path.join(tmp, `${name}.sqlite`);
  const db = new DatabaseSync(file);
  db.exec('CREATE TABLE acts (id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE); CREATE TABLE act_aliases (alias TEXT PRIMARY KEY, act_id INTEGER NOT NULL, why TEXT NOT NULL);');
  const ia = db.prepare('INSERT INTO acts VALUES (?, ?)');
  for (const [id, slug] of acts) ia.run(id, slug);
  const il = db.prepare('INSERT INTO act_aliases VALUES (?, ?, ?)');
  for (const [alias, id] of aliases) il.run(alias, id, 'forma');
  db.close();
  return new DatabaseSync(file, { readOnly: true });
}

// Generația activă: 100 de acte. În cea nouă, actele 2..removed+1 dispar; primele `aliased` dintre ele devin aliasuri
// spre lege-1-2000 (forme consolidate) sau, cu `dangling`, spre un act care nu există.
const liveActs = Array.from({ length: 100 }, (_, i) => [i + 1, `lege-${i + 1}-2000`]);
function newGen(name, { removed, aliased = removed, dangling = false }) {
  const gone = liveActs.slice(1, removed + 1);
  const acts = liveActs.filter((a) => !gone.includes(a));
  return tinyDb(name, acts, gone.slice(0, aliased).map(([, slug]) => [slug, dangling ? 999 : 1]));
}
const counts = (acts) => ({ acts, relations: 50, texts: 40, versions: 10 });
const prev = counts(100);

test('merges: manifestul se validează', () => {
  assert.deepEqual(parseMerges(undefined), { merges: null });
  assert.deepEqual(parseMerges({ acts: 8500, why: ' forme consolidate ' }), { merges: { acts: 8500, why: 'forme consolidate' } });
  assert.match(parseMerges({ acts: 10 }).error, /why/);
  assert.match(parseMerges({ acts: 0, why: 'x' }).error, /pozitiv/);
  assert.match(parseMerges({ acts: 1.5, why: 'x' }).error, /pozitiv/);
  assert.match(parseMerges({ blob_index: 3, why: 'x' }).error, /necunoscut/);
  assert.match(parseMerges({ why: 'x' }).error, /niciun tabel/);
  assert.match(parseMerges([1]).error, /obiect/);
});

test('merges: o scădere declarată trece, cu fiecare slug rezolvat ca act sau alias', () => {
  const live = tinyDb('live-a', liveActs);
  const next = newGen('new-a', { removed: 9 });
  const { merges } = parseMerges({ acts: 9, why: 'forme consolidate ale altor acte' });
  // Scad 9 acte: 9% > 2%, dar declarat.
  const r = countGate({ prev, counts: counts(91), merges, checkSlugs: () => unresolvedSlugs(live, next) });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.changes.acts, { from: 100, to: 91, pct: -9, declared_drop: 9, actual_drop: 9, max_drop: 9, slugs_resolved: '100/100', merges_why: 'forme consolidate ale altor acte' });
  // Marja de 5%: declarat 180, scad 189 → trece.
  const big = countGate({ prev: counts(1000), counts: counts(811), merges: { acts: 180, why: 'x' }, checkSlugs: () => ({ total: 1000, resolved: 1000, missing: [] }) });
  assert.equal(big.ok, true, big.error);
  assert.equal(big.changes.acts.max_drop, 189);
});

test('merges: o scădere mai mare decât cea declarată (peste 5% marjă) e respinsă', () => {
  let asked = false;
  const r = countGate({ prev: counts(1000), counts: counts(810), merges: { acts: 180, why: 'x' }, checkSlugs: () => ((asked = true), { total: 1000, resolved: 1000, missing: [] }) });
  assert.equal(r.ok, false);
  assert.match(r.error, /declară 180, scad 190, peste 189/);
  assert.equal(r.changes.acts.actual_drop, 190);
  assert.equal(asked, false, 'sluguri verificate abia după mărime');
});

test('merges: un slug pierdut respinge generația și sunt numite cel mult 10', () => {
  const live = tinyDb('live-b', liveActs);
  // 30 de acte scoase, doar 15 primesc alias: 15 sluguri pierdute.
  const next = newGen('new-b', { removed: 30, aliased: 15 });
  const r = countGate({ prev, counts: counts(70), merges: { acts: 30, why: 'x' }, checkSlugs: () => unresolvedSlugs(live, next) });
  assert.equal(r.ok, false);
  assert.match(r.error, /15 din 100 sluguri/);
  assert.equal(r.extra.unresolved.length, 10);
  assert.equal(r.changes.acts.slugs_resolved, '85/100');
  assert.ok(r.extra.unresolved.every((s) => r.error.includes(s)));
  assert.match(r.error, /, …$/);
  // Un alias spre un act care nu există nu rezolvă slugul.
  const dangling = newGen('new-c', { removed: 9, dangling: true });
  const d = countGate({ prev, counts: counts(91), merges: { acts: 9, why: 'x' }, checkSlugs: () => unresolvedSlugs(live, dangling) });
  assert.equal(d.ok, false);
  assert.equal(d.changes.acts.slugs_resolved, '91/100');
});

test('merges: fără declarație, scăderea peste prag e respinsă ca înainte; creșterea și scăderile mici nu cer nimic', () => {
  const check = () => assert.fail('fără declarație nu se verifică sluguri');
  const r = countGate({ prev, counts: counts(97), merges: null, checkSlugs: check });
  assert.equal(r.ok, false);
  assert.match(r.error, /acts 97 față de 100 .*-3\.0%; scăderea permisă e 2%; manifestul nu declară merges\.acts/);
  // Declarația pentru acte nu acoperă alt tabel.
  const other = countGate({ prev, counts: { ...counts(100), texts: 30 }, merges: { acts: 5, why: 'x' }, checkSlugs: check });
  assert.equal(other.ok, false);
  assert.match(other.error, /^texts /);
  assert.equal(countGate({ prev, counts: counts(99), merges: null, checkSlugs: check }).ok, true);
  const grow = countGate({ prev, counts: counts(110), merges: { acts: 5, why: 'x' }, checkSlugs: check });
  assert.equal(grow.ok, true);
  assert.deepEqual(grow.changes.acts, { from: 100, to: 110, pct: 10 });
  assert.match(countGate({ prev, counts: counts(130), merges: null, checkSlugs: check }).error, /plafon/);
  assert.deepEqual(countGate({ prev: null, counts: counts(5), merges: null, checkSlugs: check }), { ok: true, changes: {} });
});

// ---- cap la cap: activate-data.mjs deschide meta.sqlite al generației active

function stageRoot() {
  const root = fs.mkdtempSync(path.join(tmp, 'srv-'));
  for (const d of ['incoming/blobs', 'data/blobs', 'release']) fs.mkdirSync(path.join(root, d), { recursive: true });
  return root;
}
function upload(root, built, patch = {}) {
  const n = built.manifest.generation;
  const dir = path.join(root, 'incoming', `gen-${n}`);
  fs.cpSync(built.genDir, dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ ...built.manifest, ...patch }));
  for (const s of built.manifest.shards) {
    const name = `${String(s.seq).padStart(6, '0')}.sqlite`;
    fs.copyFileSync(path.join(built.dataDir, 'blobs', name), path.join(root, 'incoming', 'blobs', name));
  }
}
function activate(root, ...a) {
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(HERE, '..', 'vm', 'activate-data.mjs'), ...a], { env: { ...process.env, ACTE_ROOT: root, ACTE_MIN_FREE: '0' }, encoding: 'utf8' });
  return { code: r.status, ...JSON.parse(r.stdout.trim().split('\n').pop()) };
}
/** Scoate 40 de acte fără text; cu `alias`, slugurile lor devin aliasuri spre actul 71139. */
const mergeActs = (alias) => (ctx) => {
  const ids = [...ctx.acts.keys()].filter((id) => id !== 71139 && !ctx.acts.get(id).has_text).slice(0, 40);
  for (const [i, id] of ids.entries()) {
    if (alias && i > 0) ctx.aliases.push({ alias: ctx.acts.get(id).slug, act_id: 71139, why: 'forma' });
    if (alias === 'all' && i === 0) ctx.aliases.push({ alias: ctx.acts.get(id).slug, act_id: 71139, why: 'forma' });
    ctx.acts.delete(id);
  }
};

test('activare cu merges: declarată și cu sluguri rezolvate trece; un slug pierdut sau o declarație lipsă nu', () => {
  const root = stageRoot();
  const b1 = buildFixture({ outDir: path.join(tmp, 'e1'), generation: 1, synthetic: false });
  upload(root, b1);
  assert.equal(activate(root, 'activate', '1').code, 0);
  const declare = { merges: { acts: 40, why: 'rânduri devenite forme consolidate' } };

  const undeclared = buildFixture({ outDir: path.join(tmp, 'e2'), generation: 2, synthetic: false, mutate: mergeActs('all') });
  upload(root, undeclared);
  const r2 = activate(root, 'activate', '2');
  assert.equal(r2.step, 'counts', JSON.stringify(r2));
  assert.match(r2.error, /nu declară merges\.acts/);

  const lost = buildFixture({ outDir: path.join(tmp, 'e3'), generation: 3, synthetic: false, mutate: mergeActs('some') });
  upload(root, lost, declare);
  const r3 = activate(root, 'activate', '3');
  assert.equal(r3.step, 'counts', JSON.stringify(r3));
  assert.equal(r3.unresolved.length, 1);
  assert.match(r3.error, /: 1 din \d+ sluguri/);
  assert.equal(fs.readlinkSync(path.join(root, 'data', 'current')), 'gen-1');

  const bad = buildFixture({ outDir: path.join(tmp, 'e4'), generation: 4, synthetic: false, mutate: mergeActs('all') });
  upload(root, bad, { merges: { acts: 40 } });
  assert.match(activate(root, 'activate', '4').error, /merges\.why/);

  const good = buildFixture({ outDir: path.join(tmp, 'e5'), generation: 5, synthetic: false, mutate: mergeActs('all') });
  upload(root, good, declare);
  const r5 = activate(root, 'activate', '5');
  assert.equal(r5.code, 0, JSON.stringify(r5));
  assert.equal(r5.changes.acts.declared_drop, 40);
  assert.equal(r5.changes.acts.actual_drop, 40);
  assert.equal(r5.changes.acts.slugs_resolved, `${b1.manifest.counts.acts}/${b1.manifest.counts.acts}`);
  assert.deepEqual(r5.merges, declare.merges);
  assert.equal(fs.readlinkSync(path.join(root, 'data', 'current')), 'gen-5');
  assert.equal(activate(root, 'status').live.changes.acts.slugs_resolved, r5.changes.acts.slugs_resolved);
});
