#!/usr/bin/env node
// Extrage un eșantion aleatoriu stratificat (determinist, cu seed fix) din `out/findings.ndjson`
// și afișează textele primare (unitatea sursă + unitatea țintă / vecinii ei) pentru verificare manuală.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { parseDocument, checkUnitPath } from './doc.mjs';
import { buildActIndex } from './resolver.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ACTE_DIR = path.join(ROOT, '.cache/acte');
const FINDINGS_PATH = path.join(ROOT, 'out/findings.ndjson');
const OUT_SAMPLE = path.join(ROOT, 'out/audit-sample.json');

// Mulberry32 PRNG determinist (reproductibil)
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const QUOTAS = {
  'repealed_act:broken': 12,
  'repealed_act:stale_redirected': 10,
  'repealed_unit:broken': 10,
  'missing_unit:broken': 10,
  'internal_repealed_unit:broken': 10,
  'internal_missing_unit:broken': 8,
};

const seed = Number(process.argv[2] ?? 20261208);
const rng = mulberry32(seed);
const findings = fs.readFileSync(FINDINGS_PATH, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);

const byBucket = new Map();
for (const f of findings) {
  const k = `${f.check}:${f.classification}`;
  if (!byBucket.has(k)) byBucket.set(k, []);
  byBucket.get(k).push(f);
}

const store = openStore(ACTE_DIR);
const actIndex = buildActIndex(store.meta);
const pdCache = new Map();
function getPd(actId) {
  const t = actIndex.textTargetOf(actIndex.getAct(actId));
  if (!t) return null;
  if (pdCache.has(t.id)) return pdCache.get(t.id);
  const d = store.latestDoc(t.id);
  const entry = d ? { latest: d, parsed: parseDocument(d.doc, store.units(d.doc)), rawUnits: store.units(d.doc) } : null;
  pdCache.set(t.id, entry);
  return entry;
}

const sample = [];
for (const [bucket, quota] of Object.entries(QUOTAS)) {
  const pool = shuffle(byBucket.get(bucket) ?? [], rng);
  const picked = pool.slice(0, Math.min(quota, pool.length));
  for (const f of picked) {
    const src = getPd(f.source.act_id);
    const tgt = f.target ? getPd(f.target.act_id) : null;

    // Context sursă: unitatea curățată
    const srcCheck = src ? checkUnitPath(src.parsed, f.source.unit_id) : null;
    // Context țintă: unitatea țintă (sau top-unit dacă sub-unitatea lipsește, sau vecinii dacă articolul lipsește!)
    let targetInspection = null;
    if (f.target && tgt) {
      if (f.target.unit_id) {
        const exact = checkUnitPath(tgt.parsed, f.target.unit_id);
        const topId = f.target.unit_id.split('/')[0];
        const topUnit = tgt.parsed.mainById.get(topId) ?? tgt.parsed.annexById.get(topId) ?? null;
        const rawTop = tgt.rawUnits.find((u) => u.id === topId);
        targetInspection = {
          exact_status: exact.status,
          exact_text: exact.text?.slice(0, 500) ?? null,
          top_exists: Boolean(topUnit),
          top_parsed_children: topUnit?.parsed?.root?.children?.map((c) => c.id + (c.children.length ? `[${c.children.map((x) => x.id).join(',')}]` : '')) ?? null,
          top_cleaned_preview: topUnit?.parsed?.fullText?.slice(0, 700) ?? topUnit?.text?.slice(0, 700) ?? null,
          raw_top_blocks_count: rawTop?.unit?.blocks?.length ?? 0,
          raw_top_preview: rawTop ? rawTop.unit.blocks.slice(0, 8).map((b) => b.text.slice(0, 140)) : null,
          total_main_units: tgt.parsed.mainUnits.length,
          last_main_ids: tgt.parsed.mainUnits.slice(-5).map((u) => u.id),
        };
      } else {
        targetInspection = {
          act_status: f.target.status,
          broken_by: f.blame?.broken_by_cite,
          broken_on: f.blame?.broken_on,
          redirect: f.redirect,
        };
      }
    }

    sample.push({
      sample_no: sample.length + 1,
      bucket,
      finding: f,
      source_unit_preview: srcCheck?.text?.slice(0, 500) ?? null,
      target_inspection: targetInspection,
    });
  }
}

store.close();
fs.writeFileSync(OUT_SAMPLE, JSON.stringify({ seed, total: sample.length, quotas: QUOTAS, sample }, null, 2) + '\n', 'utf8');
console.log(`Wrote ${sample.length} stratified random findings (seed=${seed}) to ${OUT_SAMPLE}`);
