#!/usr/bin/env node
// Trage la întâmplare (seed fix, deci reproductibil) semnalările de verificat pe rând, ca să știm cât de des greșește
// programul: 115 din legile în vigoare și 60 din proiecte, pe tipuri. Pentru fiecare scrie ce are de citit cine verifică:
// fraza, trimiterea, ce s-a întâmplat cu ținta și textul de azi al articolului vizat, brut, cu notele portalului.
// Verdictele se scriu în scripts/trimiteri/audits/esantion.json; precizia de pe /trimiteri se calculează de acolo
// (build-site-data.mjs), nu se scrie de mână.
//
//   node scripts/trimiteri/sample-audit.mjs <seed>   → .cache/trimiteri/esantion-de-verificat.json
import fs from 'node:fs';
import path from 'node:path';
import { openStore } from './store.mjs';
import { buildActIndex } from './resolver.mjs';
import { ACTE_DIR, TRIMITERI_CACHE_DIR } from './paths.mjs';

const QUOTAS = {
  repealed_act: 40,
  repealed_unit: 22,
  internal_repealed_unit: 20,
  missing_unit: 18,
  stale_redirected: 15,
  bill_insert_collision: 18,
  bill_targets_repealed_unit: 14,
  bill_introduces_broken_ref: 10,
  bill_targets_missing_unit: 10,
  bill_amends_repealed_act: 8,
};
const readNdjson = (name) =>
  fs.readFileSync(path.join(TRIMITERI_CACHE_DIR, name), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

// Mulberry32 (generator determinist)
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const seed = Number(process.argv[2]);
if (!seed) throw new Error('lipsește seed-ul: node scripts/trimiteri/sample-audit.mjs <număr>');
const rng = mulberry32(seed);

const pools = Object.fromEntries(Object.keys(QUOTAS).map((k) => [k, []]));
for (const f of readNdjson('findings.ndjson')) {
  if (f.corpus_group === 'confirmed_in_force') pools[f.classification === 'broken' ? f.check : f.classification]?.push(f);
}
for (const f of readNdjson('bill-lint.ndjson')) pools[f.check].push(f);

const store = openStore(ACTE_DIR);
const actIndex = buildActIndex(store.meta);
/** Textul brut al articolului, cu tot cu note, din ultima formă din arhivă. */
function rawArticle(slug, unitId) {
  const act = actIndex.textTargetOf(actIndex.bySlug.get(slug));
  const latest = act && store.latestDoc(act.id);
  if (!latest || !unitId) return null;
  const lines = store.units(latest.doc).flatMap((u) => [u.unit.label, ...(u.unit.blocks ?? []).flatMap((b) => String(b.text ?? '').split('\n'))]);
  const n = unitId.split('/')[0].replace(/^art-/, '').replace('^', '\\^');
  const from = lines.findIndex((l) => new RegExp(`^(?:Articolul|Art\\.)\\s+${n}(?![\\d^.])`, 'iu').test(l ?? ''));
  if (from < 0) return null;
  const to = lines.findIndex((l, i) => i > from + 1 && /^(?:Articolul|Art\.)\s+[\dIVXL]+/u.test(l ?? ''));
  return lines.slice(from, to < 0 ? undefined : to).join('\n').slice(0, 6000);
}

const items = Object.entries(QUOTAS).flatMap(([type, quota]) => {
  const pool = pools[type].slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, quota).map((f) => ({ type, pool: pool.length, finding: f, target_article: rawArticle(f.target.slug, f.target.unit_id) }));
});
store.close();
const out = path.join(TRIMITERI_CACHE_DIR, 'esantion-de-verificat.json');
fs.writeFileSync(out, `${JSON.stringify({ seed, items }, null, 1)}\n`);
console.log(`${items.length} de semnalări (seed ${seed}) în ${out}`);
