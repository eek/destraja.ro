#!/usr/bin/env node
// Extrage un eșantion aleatoriu stratificat (determinist, cu seed fix) din `out/findings.ndjson`,
// acoperind AMBELE grupuri de corpus (`confirmed_in_force` și `unknown_not_repealed`),
// folosind reservoir sampling în flux (memorie O(k) indiferent de mărimea fișierului NDJSON).
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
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

// Cote stratificate pe (corpus_group | check:classification): 56 confirmed + 36 unknown_not_repealed = 92 total
const QUOTAS = {
  'confirmed_in_force|repealed_act:broken': 12,
  'confirmed_in_force|repealed_act:stale_redirected': 10,
  'confirmed_in_force|repealed_unit:broken': 10,
  'confirmed_in_force|missing_unit:broken': 10,
  'confirmed_in_force|internal_repealed_unit:broken': 8,
  'confirmed_in_force|internal_missing_unit:broken': 6,

  'unknown_not_repealed|repealed_act:broken': 8,
  'unknown_not_repealed|repealed_act:stale_redirected': 6,
  'unknown_not_repealed|repealed_unit:broken': 6,
  'unknown_not_repealed|missing_unit:broken': 6,
  'unknown_not_repealed|internal_repealed_unit:broken': 5,
  'unknown_not_repealed|internal_missing_unit:broken': 5,
};

const seed = Number(process.argv[2] ?? 20261210);
const rng = mulberry32(seed);

const reservoirs = new Map();
const seenCounts = new Map();
for (const key of Object.keys(QUOTAS)) {
  reservoirs.set(key, []);
  seenCounts.set(key, 0);
}

const rl = readline.createInterface({
  input: fs.createReadStream(FINDINGS_PATH, { encoding: 'utf8' }),
  crlfDelay: Infinity,
});

for await (const line of rl) {
  if (!line.trim()) continue;
  const f = JSON.parse(line);
  const key = `${f.corpus_group ?? 'confirmed_in_force'}|${f.check}:${f.classification}`;
  const quota = QUOTAS[key];
  if (!quota) continue;
  const n = seenCounts.get(key) + 1;
  seenCounts.set(key, n);
  const res = reservoirs.get(key);
  if (res.length < quota) {
    res.push(f);
  } else {
    const j = Math.floor(rng() * n);
    if (j < quota) res[j] = f;
  }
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
for (const key of Object.keys(QUOTAS)) {
  const picked = reservoirs.get(key) ?? [];
  const [group, bucket] = key.split('|');
  for (const f of picked) {
    const src = getPd(f.source.act_id);
    const tgt = f.target ? getPd(f.target.act_id) : null;

    const srcCheck = src ? checkUnitPath(src.parsed, f.source.unit_id) : null;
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
          top_parsed_children:
            topUnit?.parsed?.root?.children?.map(
              (c) => c.id + (c.children.length ? `[${c.children.map((x) => x.id).join(',')}]` : ''),
            ) ?? null,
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
      corpus_group: group,
      bucket,
      pool_size: seenCounts.get(key),
      finding: f,
      source_unit_preview: srcCheck?.text?.slice(0, 500) ?? null,
      target_inspection: targetInspection,
    });
  }
}

store.close();
fs.writeFileSync(
  OUT_SAMPLE,
  JSON.stringify(
    {
      seed,
      total: sample.length,
      quotas: QUOTAS,
      pool_sizes: Object.fromEntries(seenCounts.entries()),
      sample,
    },
    null,
    2,
  ) + '\n',
  'utf8',
);
console.log(`Wrote ${sample.length} stratified random findings across both groups (seed=${seed}) to ${OUT_SAMPLE}`);
