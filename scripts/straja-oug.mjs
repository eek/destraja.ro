#!/usr/bin/env node
// Ordonanțele de urgență ale Guvernului: lista lor (data/ordonante/index.json), textul fiecăreia și nota de fundamentare
// (data/texts/<slug>/ordonanta.txt, nota_fundamentare.txt), starea din biblioteca actelor (data/ordonante/stari.json) și
// când a apărut fiecare ordonanță nouă în fiecare sursă (data/ordonante/detectare.json). Analiza: straja-council --oug.
//
//   node scripts/straja-oug.mjs --detect              # rularea zilnică: ordonanțele publicate de la ultima verificare
//   node scripts/straja-oug.mjs --catalog [--from=1990] [--to=2026]   # o dată: toate ordonanțele, an cu an
//   node scripts/straja-oug.mjs --texts [slug…] [--max=5]   # textul și nota pentru ordonanțele date sau următoarele de analizat
//   node scripts/straja-oug.mjs --status [--max=600]  # starea din biblioteca actelor (în vigoare, abrogată, încorporată…)
//   node scripts/straja-oug.mjs --report              # cât au întârziat sursele la ordonanțele noi
//
// Sursele și regulile lor (verificate pe 5 decembrie 2026), toate cu același User-Agent ca restul scripturilor:
// - legislatie.just.ro: fără robots.txt, termenii permit reutilizarea. Lista pe intervalul publicării (o cerere, 50 de
//   rezultate) și pagina fiecărui act nou, cu pauza comună a portalului (lib/legislatie.mjs, câteva secunde între cereri).
// - monitoruloficial.ro: doar prima pagină (robots.txt interzice /ramo_customs/, /docs/, /search/; prima pagină e
//   permisă): o cerere pe zi. Arată ultimele 12 acte din Partea I, cu numărul ordonanței, înaintea portalului.
// - gov.ro: fără robots.txt; prima pagină a listei notelor de fundamentare și pagina notei fiecărei ordonanțe noi.
// - destraja.ro/acte/api: biblioteca noastră de acte, pentru stare (60 de cereri pe minut; mergem la una pe secundă și
//   jumătate și doar când s-a schimbat generația datelor).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { UA, politeFetch, requestStats } from './lib/legislatie.mjs';
import { writeFileAtomic } from './lib/atomic.mjs';
import {
  BACKFILL_PER_DAY,
  GOV_NF_LIST,
  docxXmlText,
  newestFirst,
  parseActPage,
  parseGovNfList,
  parseGovNfPage,
  parseMoHome,
  parseOugSlug,
  parsePortalList,
  portalListUrl,
  portalTextUrl,
} from './lib/oug.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const DIR = path.join(DATA, 'ordonante');
const INDEX = path.join(DIR, 'index.json');
const STATES = path.join(DIR, 'stari.json');
const SEEN = path.join(DIR, 'detectare.json');
const TEXT_DIR = path.join(DATA, 'texts');
const ANALYSES = path.join(DATA, 'analyses');
const ACTE_API = process.env.ACTE_API ?? 'https://destraja.ro/acte/api';
// Fereastra verificării zilnice: de la ultima verificare, cu câteva zile în urmă (portalul indexează uneori cu
// întârziere un Monitor mai vechi).
const OVERLAP_DAYS = 7;
// Nota de fundamentare apare pe gov.ro uneori după ordonanță: o căutăm încă atâtea zile.
const NF_DAYS = 30;
const NF_TRIES_PER_RUN = 4;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (file, fallback = null) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
};
const bucharestDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(d);
const addDays = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const arg = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;

// ─── Fișierele ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Lista, cu cele mai noi întâi, câte o ordonanță pe rând (diferențe mici în git). */
function readIndex() {
  return readJson(INDEX, { updatedAt: null, items: [] });
}
function writeIndex(index) {
  const items = [...index.items].sort(newestFirst);
  const body = items.map((x) => `    ${JSON.stringify(x)}`).join(',\n');
  writeFileAtomic(INDEX, `{\n  "updatedAt": ${JSON.stringify(new Date().toISOString())},\n  "items": [\n${body}\n  ]\n}\n`);
}
/** Adaugă sau completează o ordonanță; întoarce true dacă e nouă. Ce vine de la portal are întâietate. */
function upsert(index, item, source) {
  const at = index.items.findIndex((x) => x.slug === item.slug);
  if (at < 0) {
    index.items.push({ ...item, ...(source !== 'portal' && { provisional: source }) });
    return true;
  }
  const old = index.items[at];
  if (source === 'portal') {
    const { provisional, ...rest } = old;
    index.items[at] = { ...rest, ...item };
  } else {
    index.items[at] = { ...item, ...old };
  }
  return false;
}

const hasText = (slug) => fs.existsSync(path.join(TEXT_DIR, slug, 'ordonanta.txt'));
const hasNf = (slug) => fs.existsSync(path.join(TEXT_DIR, slug, 'nota_fundamentare.txt'));
const hasAnalysis = (slug) => fs.existsSync(path.join(ANALYSES, `${slug}.json`));

// ─── Cererile către gov.ro, monitoruloficial.ro și biblioteca actelor ───────────────────────────────────────────

const lastByHost = new Map();
async function gentleFetch(url, { pauseMs = 3000, ...init } = {}) {
  const host = new URL(url).host;
  const wait = (lastByHost.get(host) ?? 0) + pauseMs - Date.now();
  if (wait > 0) await sleep(wait);
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(60_000), headers: { 'User-Agent': UA, 'Accept-Language': 'ro-RO,ro;q=0.9', ...init.headers } });
  } finally {
    lastByHost.set(host, Date.now());
  }
}
async function getText(url, opts) {
  const res = url.includes('legislatie.just.ro') ? await politeFetch(url) : await gentleFetch(url, opts);
  if (!res.ok) throw new Error(`${new URL(url).host}: HTTP ${res.status}`);
  return res.text();
}

// ─── Portalul: lista pe un interval ─────────────────────────────────────────────────────────────────────────────

/**
 * Toate ordonanțele publicate între două zile, pagină cu pagină (50 pe pagină). Portalul dă HTTP 500 la pagina a patra a
 * unei liste lungi (2022: 192 de rezultate, paginile 1–3 merg, a 4-a nu; 5 decembrie 2026): atunci intervalul se
 * împarte în două, până la o lună, și fiecare jumătate se citește separat.
 */
async function portalWindow(from, to) {
  const items = [];
  let total = null;
  for (let page = 1; page <= 20; page++) {
    let html;
    try {
      html = await getText(portalListUrl(from, to, page));
    } catch (err) {
      const days = (Date.parse(to) - Date.parse(from)) / 864e5;
      if (page === 1 || !/HTTP 500/.test(err.message) || days <= 31) throw err;
      const mid = addDays(from, Math.floor(days / 2));
      const a = await portalWindow(from, mid);
      const b = await portalWindow(addDays(mid, 1), to);
      return { total, items: [...a.items, ...b.items] };
    }
    const r = parsePortalList(html);
    if (r.total === null) throw new Error(`portalul n-a dat o listă pentru ${from}…${to} (pagina ${page})`);
    total = r.total;
    items.push(...r.items);
    if (r.items.length + r.skipped === 0 || page * 50 >= total) break;
  }
  return { total, items };
}

// ─── Textul și nota ─────────────────────────────────────────────────────────────────────────────────────────────

async function fetchText(item) {
  if (!item.portalId) return { ok: false, reason: 'încă nu e pe portal' };
  const page = parseActPage(await getText(portalTextUrl(item.portalId)));
  if (!page.ok) return page;
  // Pagina trebuie să fie a acestei ordonanțe: numărul din denumire.
  const n = Number(page.denomination?.match(/nr\.\s*([\d.]+)/)?.[1]?.replace(/\./g, ''));
  if (n !== item.n) return { ok: false, reason: `pagina portalului e a altui act (${page.denomination})` };
  const dir = path.join(TEXT_DIR, item.slug);
  fs.mkdirSync(dir, { recursive: true });
  writeFileAtomic(path.join(dir, 'ordonanta.txt'), `${page.text}\n`);
  return { ok: true, chars: page.text.length };
}

/** Textul întreg al notei din documentul atașat (.docx), dacă e unul; altfel null. */
async function docxText(url) {
  if (!/\.docx$/i.test(url)) return null;
  const res = await gentleFetch(url);
  if (!res.ok) return null;
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'destraja-nf-')), 'nf.docx');
  try {
    fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
    const r = spawnSync('unzip', ['-p', tmp, 'word/document.xml'], { timeout: 30_000, maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0 || !r.stdout.length) return null;
    const text = docxXmlText(r.stdout.toString('utf8'));
    return text.length > 500 ? text : null;
  } finally {
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  }
}

/** Adresele posibile ale notei unei ordonanțe pe gov.ro (ziua cu zero în față sau fără). */
function nfUrls(item) {
  const [y, m, d] = item.date.split('-');
  const base = `${GOV_NF_LIST}/nota-de-fundamentare-oug-nr-${item.n}`;
  return [...new Set([`${base}-${d}-${m}-${y}`, `${base}-${Number(d)}-${m}-${y}`, `${base}-${Number(d)}-${Number(m)}-${y}`])];
}

/** Nota de fundamentare de pe gov.ro: întâi documentul atașat (nota întreagă), altfel textul din pagină. */
async function fetchNf(item, known = null) {
  for (const url of known ? [known] : nfUrls(item)) {
    const res = await gentleFetch(url);
    if (!res.ok) continue;
    const page = parseGovNfPage(await res.text());
    if (!page) continue;
    const full = page.doc ? await docxText(page.doc).catch(() => null) : null;
    const text = full && /NOT[AĂ] DE FUNDAMENTARE/i.test(full.slice(0, 400)) ? full : page.text;
    const dir = path.join(TEXT_DIR, item.slug);
    fs.mkdirSync(dir, { recursive: true });
    writeFileAtomic(path.join(dir, 'nota_fundamentare.txt'), `${text}\n`);
    return { ok: true, url, doc: page.doc, chars: text.length, from: full ? 'docx' : 'pagină' };
  }
  return { ok: false };
}

// ─── --detect ───────────────────────────────────────────────────────────────────────────────────────────────────

async function detect() {
  const index = readIndex();
  const seen = readJson(SEEN, { lastCheck: null, checks: [], seen: {} });
  const now = new Date().toISOString();
  const today = bucharestDay();
  const from = addDays(seen.lastCheck ? bucharestDay(new Date(seen.lastCheck)) : today, -OVERLAP_DAYS);
  const check = { at: now, window: [from, today] };
  const fresh = [];
  const mark = (slug, source) => {
    seen.seen[slug] ??= {};
    seen.seen[slug][source] ??= now;
  };

  // 1. Portalul: tot ce s-a publicat în fereastră (aici e și textul).
  try {
    const r = await portalWindow(from, addDays(today, 1));
    check.portal = r.items.map((x) => x.n);
    for (const it of r.items) {
      if (upsert(index, it, 'portal')) fresh.push(it.slug);
      mark(it.slug, 'portal');
    }
  } catch (err) {
    check.portalError = err.message;
    console.log(`⚠️  portal: ${err.message}`);
  }

  // 2. Prima pagină a Monitorului Oficial: numărul ordonanței, uneori înaintea portalului.
  try {
    const mo = parseMoHome(await getText('https://monitoruloficial.ro/'));
    check.moTop = mo.top;
    check.mo = mo.ougs.map((x) => x.n);
    for (const it of mo.ougs) {
      if (upsert(index, it, 'mo')) fresh.push(it.slug);
      mark(it.slug, 'mo');
    }
  } catch (err) {
    check.moError = err.message;
    console.log(`⚠️  monitoruloficial.ro: ${err.message}`);
  }

  // 3. gov.ro: notele de fundamentare apărute (prima pagină a listei).
  let nfList = [];
  try {
    nfList = parseGovNfList(await getText(GOV_NF_LIST));
    check.gov = nfList.map((x) => x.n);
    for (const it of nfList) if (index.items.some((x) => x.slug === it.slug)) mark(it.slug, 'gov');
  } catch (err) {
    check.govError = err.message;
    console.log(`⚠️  gov.ro: ${err.message}`);
  }

  // 4. Textul ordonanțelor noi (și al celor recente care n-aveau încă text) și nota lor.
  const recent = index.items.filter((x) => x.date >= addDays(today, -NF_DAYS));
  for (const it of recent) {
    if (hasText(it.slug) || !it.portalId) continue;
    try {
      const r = await fetchText(it);
      console.log(r.ok ? `📄 ${it.slug}: textul, ${r.chars} caractere` : `⏭️  ${it.slug}: ${r.reason}`);
    } catch (err) {
      console.log(`⚠️  ${it.slug}: textul: ${err.message}`);
    }
  }
  let tries = 0;
  for (const it of recent.sort(newestFirst)) {
    if (hasNf(it.slug) || tries >= NF_TRIES_PER_RUN) continue;
    const listed = nfList.find((x) => x.slug === it.slug)?.url ?? null;
    tries++;
    try {
      const r = await fetchNf(it, listed);
      if (r.ok) {
        mark(it.slug, 'gov');
        const i = index.items.findIndex((x) => x.slug === it.slug);
        index.items[i] = { ...index.items[i], nf: r.url, ...(r.doc && { nfDoc: r.doc }) };
        console.log(`📝 ${it.slug}: nota de fundamentare (${r.from}, ${r.chars} caractere)`);
      }
    } catch (err) {
      console.log(`⚠️  ${it.slug}: nota: ${err.message}`);
    }
  }

  seen.lastCheck = check.portalError ? seen.lastCheck : now;
  seen.checks = [...(seen.checks ?? []), { ...check, new: fresh }].slice(-60);
  writeIndex(index);
  writeFileAtomic(SEEN, `${JSON.stringify(seen, null, 2)}\n`);
  console.log(`🆕 Ordonanțe noi: ${fresh.length ? fresh.join(', ') : 'niciuna'} · fereastra ${from}…${today} · ${requestStats.count} cereri la portal`);
}

// ─── --catalog ──────────────────────────────────────────────────────────────────────────────────────────────────

async function catalog() {
  const index = readIndex();
  const first = Number(arg('from', 1990));
  const last = Number(arg('to', new Date().getFullYear()));
  let added = 0;
  let failures = 0;
  for (let y = last; y >= first; y--) {
    // Portalul a răspuns cu HTTP 500 după vreo zece cereri la rând (5 decembrie 2026): un an eșuat se reia o dată după
    // un minut, iar după doi ani eșuați la rând ne oprim; rularea următoare (--to=<an>) continuă de acolo.
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const r = await portalWindow(`${y}-01-01`, `${y}-12-31`);
        for (const it of r.items) if (upsert(index, it, 'portal')) added++;
        console.log(`📚 ${y}: ${r.items.length} ordonanțe (portalul: ${r.total} documente)`);
        writeIndex(index);
        failures = 0;
        break;
      } catch (err) {
        console.log(`⚠️  ${y}: ${err.message}${attempt === 1 ? '; reiau peste un minut' : ''}`);
        if (attempt === 1) await sleep(60_000);
        else failures++;
      }
    }
    if (failures >= 2) {
      console.log(`⏸️  portalul nu răspunde; mă opresc la ${y} (continuă cu --to=${y})`);
      break;
    }
    await sleep(6_000);
  }
  console.log(`📚 Catalog: ${index.items.length} ordonanțe, ${added} adăugate acum, ${requestStats.count} cereri`);
}

// ─── --texts ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Următoarele ordonanțe de analizat la recuperare: cele mai noi fără analiză. Aceeași ordine ca straja-council --oug. */
const backfillOrder = (items) => items.filter((x) => !hasAnalysis(x.slug) && x.portalId).sort(newestFirst);

async function texts() {
  const index = readIndex();
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const max = Number(arg('max', BACKFILL_PER_DAY));
  const list = only.length ? only.map((s) => index.items.find((x) => x.slug === s)).filter(Boolean) : backfillOrder(index.items).filter((x) => !hasText(x.slug)).slice(0, max);
  for (const it of list) {
    try {
      if (!hasText(it.slug)) {
        const r = await fetchText(it);
        console.log(r.ok ? `📄 ${it.slug}: textul, ${r.chars} caractere` : `⏭️  ${it.slug}: ${r.reason}`);
      }
      if (!hasNf(it.slug)) {
        const r = await fetchNf(it, it.nf);
        if (r.ok) {
          const i = index.items.findIndex((x) => x.slug === it.slug);
          index.items[i] = { ...index.items[i], nf: r.url, ...(r.doc && { nfDoc: r.doc }) };
        }
        console.log(r.ok ? `📝 ${it.slug}: nota de fundamentare (${r.from}, ${r.chars} caractere)` : `·  ${it.slug}: fără notă de fundamentare pe gov.ro`);
      }
    } catch (err) {
      console.log(`⚠️  ${it.slug}: ${err.message}`);
    }
  }
  writeIndex(index);
}

// ─── --status ───────────────────────────────────────────────────────────────────────────────────────────────────

async function status() {
  const index = readIndex();
  const states = readJson(STATES, { generation: null, dataDate: null, items: {} });
  const max = Number(arg('max', 600));
  // Numerele lipsă din lista portalului (căutarea după tip nu le întoarce pe toate: OUG 24/2026, 50/2025): le căutăm în
  // biblioteca actelor, o singură dată pe număr.
  const known = new Set(index.items.map((x) => x.slug));
  const probed = new Set(states.probed ?? []);
  const gaps = [];
  for (const y of new Set(index.items.map((x) => x.year))) {
    const top = Math.max(...index.items.filter((x) => x.year === y).map((x) => x.n));
    for (let n = 1; n < top; n++) if (!known.has(`oug-${n}-${y}`) && !probed.has(`oug-${n}-${y}`)) gaps.push(`oug-${n}-${y}`);
  }
  let filled = 0;
  for (const slug of gaps.slice(0, max)) {
    const res = await gentleFetch(`${ACTE_API}/acte/${slug}`, { pauseMs: 1500 });
    if (res.status === 429) break;
    const act = (await res.json().catch(() => null))?.act;
    probed.add(slug);
    if (!act || act.kind !== 'oug' || !act.act_date) continue;
    const { n, year } = parseOugSlug(slug);
    upsert(index, { slug, n, year, date: act.act_date, title: act.title ?? '', mo: act.mo?.number ? { number: act.mo.number, bis: Boolean(act.mo.bis), date: act.mo.date } : null, inForce: act.in_force_from ?? null, portalId: act.portal_ids?.[0] ?? null }, 'portal');
    filled++;
  }
  states.probed = [...probed].sort();
  if (gaps.length) {
    writeIndex(index);
    console.log(`🔎 Numere lipsă din lista portalului: ${gaps.length}, găsite în biblioteca actelor: ${filled}`);
  }
  // Întâi cele fără stare, apoi cele citite la o generație mai veche, cele mai noi întâi.
  const todo = [...index.items]
    .sort(newestFirst)
    .filter((x) => !states.items[x.slug] || states.items[x.slug].g !== states.generation || process.argv.includes('--force'))
    .sort((a, b) => Number(Boolean(states.items[a.slug])) - Number(Boolean(states.items[b.slug])));
  let done = 0;
  let missing = 0;
  for (const it of todo) {
    if (done >= max) break;
    const res = await gentleFetch(`${ACTE_API}/acte/${it.slug}`, { pauseMs: 1500 });
    if (res.status === 429) {
      console.log('⏸️  biblioteca actelor: prea multe cereri; mă opresc aici');
      break;
    }
    const body = await res.json().catch(() => null);
    if (!body) continue;
    if (body.generation && body.generation !== states.generation) {
      // O generație nouă: toate stările de dinainte se recitesc, în bugetul zilelor următoare.
      states.generation = body.generation;
      states.dataDate = body.data_date;
    }
    done++;
    if (!body.act) {
      missing++;
      states.items[it.slug] = { g: body.generation, value: null };
      continue;
    }
    const s = body.act.status ?? {};
    states.items[it.slug] = {
      g: body.generation,
      value: s.value ?? 'necunoscut',
      ...(s.from && { from: s.from }),
      ...(s.by?.act_id && { by: { slug: s.by.act_id, cite: s.by.cite } }),
      ...(s.confirmed === false && { unconfirmed: true }),
    };
    if (done % 100 === 0) writeFileAtomic(STATES, `${JSON.stringify({ ...states, checkedAt: new Date().toISOString() })}\n`);
  }
  writeFileAtomic(STATES, `${JSON.stringify({ ...states, checkedAt: new Date().toISOString() })}\n`);
  const left = index.items.filter((x) => states.items[x.slug]?.g !== states.generation).length;
  console.log(`📗 Stări: ${done} citite${missing ? ` (${missing} lipsă din bibliotecă)` : ''}, încă ${left} de citit (generația ${states.generation}, datele din ${states.dataDate})`);
}

// ─── --report ───────────────────────────────────────────────────────────────────────────────────────────────────

function report() {
  const index = readIndex();
  const seen = readJson(SEEN, { seen: {} });
  const hours = (a, b) => (a && b ? Math.round((Date.parse(a) - Date.parse(b)) / 36e5) : null);
  for (const [slug, s] of Object.entries(seen.seen).sort()) {
    const it = index.items.find((x) => x.slug === slug);
    if (!it?.mo?.date || !parseOugSlug(slug)) continue;
    const published = `${it.mo.date}T00:00:00+02:00`;
    const fmt = (src) => (s[src] ? `${src} +${hours(s[src], published)}h` : `${src} –`);
    console.log(`${slug} (MO ${it.mo.number} din ${it.mo.date}): ${['mo', 'portal', 'gov'].map(fmt).join(' · ')}`);
  }
}

const modes = { '--detect': detect, '--catalog': catalog, '--texts': texts, '--status': status, '--report': report };
const mode = Object.keys(modes).find((m) => process.argv.includes(m));
if (!mode) {
  console.log('Folosire: node scripts/straja-oug.mjs --detect | --catalog | --texts [slug…] | --status | --report');
  process.exit(2);
}
fs.mkdirSync(DIR, { recursive: true });
await modes[mode]();
