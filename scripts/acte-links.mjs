#!/usr/bin/env node
// Ce acte citate pe site au pagină în biblioteca destraja.ro/acte: adună trimiterile din datele site-ului (aceeași
// recunoaștere ca la afișare, src/lib/linkify.ts), le caută în exportul bibliotecii (/acte/date/site-export.ndjson.gz,
// descărcat o dată pe generație, cu ETag, în .cache) și scrie data/acte-links.json: cheia actului → slug-ul paginii.
// Ce nu e în bibliotecă rămâne text pe site (fără 404); actele recente care lipsesc sunt goluri de import și se scriu
// la final. Nu eșuează niciodată: fără rețea și fără export în cache, fișierul vechi rămâne cum e.
//
//   node scripts/acte-links.mjs            # adună, actualizează exportul dacă s-a schimbat, scrie fișierul
//   node scripts/acte-links.mjs --offline  # doar cu exportul din cache

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import readline from 'node:readline';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';
import { writeFileAtomic } from './lib/atomic.mjs';

register('./lib/ts-resolve.mjs', import.meta.url);
const { findCites, CONSTITUTION_KEY } = await import('../src/lib/linkify.ts');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const OUT = path.join(DATA, 'acte-links.json');
const CACHE = path.join(ROOT, '.cache');
const EXPORT_FILE = path.join(CACHE, 'acte-site-export.ndjson.gz');
const ETAG_FILE = path.join(CACHE, 'acte-site-export.etag');
const EXPORT_URL = process.env.ACTE_EXPORT_URL || 'https://destraja.ro/acte/date/site-export.ndjson.gz';
const OFFLINE = process.argv.includes('--offline');
// Textele legilor în vigoare (baseline) și trimiterile la articole (citari) nu se afișează ca text liber; textele
// proiectelor (texts) da, în pasajele căutării și în citatele din forme: din ele luăm doar .txt (.md e aceeași copie).
const SKIP_DIRS = new Set(['texts', 'baseline', 'citari']);
const TEXTS = path.join(DATA, 'texts');
const EXTRA_FILES = [path.join(ROOT, 'src/lib/changelog.ts')];

const t0 = Date.now();
const log = (s) => console.log(`[acte-links] ${s}`);

// ─── 1. Trimiterile din datele site-ului ───────────────────────────────────────────────────────────────────────────

const mentions = new Map();
const seenStrings = new Set();
function count(s) {
  for (const f of findCites(s)) if (f.type === 'act') mentions.set(f.key, (mentions.get(f.key) ?? 0) + 1);
}
function scan(s) {
  if (s.length < 6 || seenStrings.has(s)) return;
  if (!/\d|Cod|cod|Constitu/.test(s)) return;
  seenStrings.add(s);
  count(s);
}
function walkValue(v) {
  if (typeof v === 'string') scan(v);
  else if (Array.isArray(v)) for (const x of v) walkValue(x);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) walkValue(x);
}
let files = 0;
function walkDir(dir, top = false) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (top && SKIP_DIRS.has(e.name)) continue;
      walkDir(p);
    } else if (e.name.endsWith('.json') && p !== OUT) {
      try {
        walkValue(JSON.parse(fs.readFileSync(p, 'utf8')));
        files++;
      } catch {
        // Un fișier stricat nu oprește restul.
      }
    }
  }
}
walkDir(DATA, true);
for (const dir of fs.existsSync(TEXTS) ? fs.readdirSync(TEXTS, { withFileTypes: true }) : []) {
  if (!dir.isDirectory()) continue;
  for (const f of fs.readdirSync(path.join(TEXTS, dir.name))) {
    if (!f.endsWith('.txt')) continue;
    try {
      count(fs.readFileSync(path.join(TEXTS, dir.name, f), 'utf8'));
      files++;
    } catch {}
  }
}
for (const f of EXTRA_FILES) {
  try {
    scan(fs.readFileSync(f, 'utf8'));
    files++;
  } catch {}
}
seenStrings.clear();
log(`${mentions.size} acte distincte citate în ${files} fișiere (${((Date.now() - t0) / 1000).toFixed(1)} s)`);

// ─── 2. Exportul bibliotecii ───────────────────────────────────────────────────────────────────────────────────────

async function refreshExport() {
  if (OFFLINE) return 'offline';
  fs.mkdirSync(CACHE, { recursive: true });
  const etag = fs.existsSync(EXPORT_FILE) && fs.existsSync(ETAG_FILE) ? fs.readFileSync(ETAG_FILE, 'utf8').trim() : null;
  const headers = { 'User-Agent': 'destraja-acte-links/1 (+https://destraja.ro)', ...(etag ? { 'If-None-Match': etag } : {}) };
  try {
    // Serverul nu răspunde cu 304 la acest fișier: întâi HEAD, iar cele 20 MB doar când s-a schimbat ETag-ul.
    if (etag) {
      const head = await fetch(EXPORT_URL, { method: 'HEAD', headers, signal: AbortSignal.timeout(60_000) });
      if (head.status === 304 || (head.ok && head.headers.get('etag') === etag)) return 'neschimbat';
    }
    const res = await fetch(EXPORT_URL, { headers, signal: AbortSignal.timeout(180_000) });
    if (res.status === 304) return 'neschimbat';
    if (!res.ok) return `HTTP ${res.status}`;
    const buf = Buffer.from(await res.arrayBuffer());
    zlib.gunzipSync(buf.subarray(0, Math.min(buf.length, 1 << 20)), { finishFlush: zlib.constants.Z_SYNC_FLUSH });
    fs.writeFileSync(`${EXPORT_FILE}.part`, buf);
    fs.renameSync(`${EXPORT_FILE}.part`, EXPORT_FILE);
    const tag = res.headers.get('etag');
    if (tag) fs.writeFileSync(ETAG_FILE, tag);
    else fs.rmSync(ETAG_FILE, { force: true });
    return `descărcat (${(buf.length / 1e6).toFixed(1)} MB)`;
  } catch (e) {
    return `eroare: ${e.message}`;
  }
}

const fetched = await refreshExport();
if (!fs.existsSync(EXPORT_FILE)) {
  log(`exportul bibliotecii lipsește (${fetched}); data/acte-links.json rămâne cum e`);
  process.exit(0);
}
log(`exportul bibliotecii: ${fetched}`);

// Felul din text → felurile din bibliotecă, în ordine: o „Ordonanță” scrisă fără „de urgență” poate fi o OUG, iar
// hotărârile și ordonanțele vechi au uneori felul „hotarare”/„ordonanta” (le luăm doar dacă le-a dat Guvernul).
const KINDS = {
  lege: ['lege'],
  oug: ['oug', 'og', 'ordonanta'],
  og: ['og', 'ordonanta', 'oug'],
  hg: ['hg', 'hotarare', 'hotarire'],
  decret: ['decret'],
  'decret-lege': ['decret-lege', 'decretul-lege'],
  'decizie-ccr': ['decizie-ccr'],
};
const wanted = new Set();
for (const key of mentions.keys()) {
  const m = key.match(/^(.+)-(\d+)-(\d{4})$/);
  if (!m || !KINDS[m[1]]) continue;
  for (const k of KINDS[m[1]]) wanted.add(`${k}|${m[2]}|${m[3]}`);
}
const index = new Map();
let generation = null;
let dataDate = null;
let constitution = [];
try {
  const rl = readline.createInterface({ input: fs.createReadStream(EXPORT_FILE).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  let first = true;
  for await (const line of rl) {
    if (!line) continue;
    const a = JSON.parse(line);
    if (first) {
      first = false;
      if (a.kind === 'acte-site-export') {
        generation = a.generation ?? null;
        dataDate = a.data_date ?? null;
        continue;
      }
    }
    if (!a.slug) continue;
    if (/^constituti[ae]$/.test(a.kind) && a.year === 1991) constitution.push(a.slug);
    // „1.391”: numerele mari au punct de mii.
    const raw = String(a.number ?? '').replace(/\./g, '');
    const n = /^\d+$/.test(raw) ? String(Number(raw)) : null;
    if (!n || !a.year) continue;
    const k = `${a.kind}|${n}|${a.year}`;
    if (!wanted.has(k)) continue;
    if (['hotarare', 'hotarire', 'ordonanta'].includes(a.kind) && !(a.issuers ?? []).some((i) => /guvern/i.test(i))) continue;
    const list = index.get(k) ?? [];
    list.push(a.slug);
    index.set(k, list);
  }
} catch (e) {
  log(`exportul nu se poate citi (${e.message}); data/acte-links.json rămâne cum e`);
  process.exit(0);
}

// ─── 3. Rezolvarea ─────────────────────────────────────────────────────────────────────────────────────────────────

const acts = {};
const missing = {};
const ambiguous = {};
for (const key of [...mentions.keys()].sort()) {
  if (key === CONSTITUTION_KEY) {
    if (constitution.length === 1) acts[key] = constitution[0];
    else missing[key] = mentions.get(key);
    continue;
  }
  const m = key.match(/^(.+)-(\d+)-(\d{4})$/);
  if (!m || !KINDS[m[1]]) continue;
  const [, kind, n, y] = m;
  let slug = null;
  let tied = null;
  for (const k of KINDS[kind]) {
    const list = index.get(`${k}|${n}|${y}`) ?? [];
    if (!list.length) continue;
    // Slug-ul canonic („hg-291-1992”) câștigă în fața dublurilor din portal („act-2599”); altfel doar unul singur.
    const canonical = list.find((s) => s === `${k}-${n}-${y}`);
    if (canonical || list.length === 1) {
      slug = canonical ?? list[0];
      break;
    }
    tied = list;
    break;
  }
  if (slug) acts[key] = slug;
  else if (tied) ambiguous[key] = tied.slice(0, 5);
  else missing[key] = mentions.get(key);
}

const out = {
  schema: 1,
  source: EXPORT_URL,
  generation,
  data_date: dataDate,
  counts: { cited: mentions.size, linked: Object.keys(acts).length, missing: Object.keys(missing).length, ambiguous: Object.keys(ambiguous).length },
  acts,
  ambiguous,
  missing,
};
const json = `${JSON.stringify(out, null, 1)}\n`;
const old = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : null;
if (old !== json) writeFileAtomic(OUT, json);
log(
  `${out.counts.linked} legate, ${out.counts.missing} lipsă din bibliotecă, ${out.counts.ambiguous} ambigue (generația ${generation}, date din ${dataDate}); ${old === json ? 'fișier neschimbat' : 'fișier scris'} în ${((Date.now() - t0) / 1000).toFixed(1)} s`,
);

// Golurile de import: acte din ultimii doi ani, citate pe site, pe care biblioteca nu le are.
const year = Number((dataDate ?? new Date().toISOString()).slice(0, 4));
const gaps = Object.keys(missing)
  .filter((k) => Number(k.slice(-4)) >= year - 1)
  .sort((a, b) => Number(b.slice(-4)) - Number(a.slice(-4)) || missing[b] - missing[a]);
if (gaps.length) log(`⚠️ ${gaps.length} acte recente lipsesc din bibliotecă: ${gaps.slice(0, 15).join(', ')}${gaps.length > 15 ? ', …' : ''}`);
