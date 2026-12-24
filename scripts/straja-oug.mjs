#!/usr/bin/env node
// Ordonanțele de urgență ale Guvernului: lista lor (data/ordonante/index.json), textul fiecăreia și nota de fundamentare
// (data/texts/<slug>/ordonanta.txt, nota_fundamentare.txt), starea din biblioteca actelor (data/ordonante/stari.json) și
// când a apărut fiecare ordonanță nouă în fiecare sursă (data/ordonante/detectare.json). Analiza: straja-council --oug.
//
//   node scripts/straja-oug.mjs --detect              # rularea zilnică: ordonanțele publicate de la ultima verificare
//   node scripts/straja-oug.mjs --catalog             # lista întreagă, din exportul bibliotecii actelor (fără cereri)
//   node scripts/straja-oug.mjs --texts [slug…] [--max=5]   # textul și nota pentru ordonanțele date sau următoarele de analizat
//   node scripts/straja-oug.mjs --status [--max=600]  # starea din același export și legile care resping ordonanțe
//   node scripts/straja-oug.mjs --report              # cât au întârziat sursele la ordonanțele noi
//   node scripts/straja-oug.mjs --senat [--seed] [--max-sheets=10]   # legea de aprobare la Senat (data/ordonante/senat.json)
//
// Sursele și regulile lor (verificate pe 5 decembrie 2026), toate cu același User-Agent ca restul scripturilor:
// - Consiliul Legislativ (din 23 decembrie 2026, lib/mo-pdf.mjs): PDF-urile Monitorului Oficial, Partea I, la care trimite
//   „Evidența legislației” de pe www.clr.ro. Fiecare număr nou se citește o dată, la cinci secunde unul de altul: de aici vin
//   ordonanțele noi și textul lor.
// - biblioteca noastră de acte, copia locală a arhivei (lib/oug-biblioteca.mjs, fără cereri): textul primei publicări, la
//   toate ordonanțele în afară de OUG nr. 5/2003. De aici vin textele celor vechi, din 24 decembrie 2026; dacă arhiva nu e
//   pe disc, același text vine de la destraja.ro/acte/api, la o secundă și jumătate între cereri.
// - legislatie.just.ro: fără robots.txt, termenii permit reutilizarea; din 22 decembrie 2026 răspunde programelor cu 403 și
//   nu-i mai cerem nimic până nu e repornit de mână (data/portal-just.json).
//   Cât răspunde: lista pe intervalul publicării (o cerere, 50 de rezultate) și pagina fiecărui act nou, cu pauza comună a
//   portalului (lib/legislatie.mjs, câteva secunde între cereri).
// - monitoruloficial.ro: doar prima pagină (robots.txt interzice /ramo_customs/, /docs/, /search/; prima pagină e
//   permisă): o cerere pe zi. Arată ultimele 12 acte din Partea I, cu numărul ordonanței, înaintea portalului.
// - gov.ro: fără robots.txt; prima pagină a listei notelor de fundamentare și pagina notei fiecărei ordonanțe noi.
// - biblioteca noastră de acte: exportul ei (lib/acte-export.mjs), descărcat o dată pe zi de scripts/acte-links.mjs, dă
//   lista, titlurile, Monitorul și starea, cu o întârziere de 1–5 zile. Doar legea în care a fost încorporată o ordonanță
//   nu e în export: o cerem la destraja.ro/acte/api, la o secundă și jumătate una de alta, numai când starea s-a schimbat.
// - senat.ro: fără robots.txt; căutarea proiectelor de aprobare a ordonanțelor de urgență (legis/lista.aspx, două cereri
//   pe zi) și fișa celor care s-au mișcat (cel mult SENAT_SHEETS_PER_RUN), la o secundă și jumătate una de alta
//   (lib/senat-votes.mjs, User-Agent-ul scripturilor). Vezi lib/oug-senat.mjs.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { UA, politeFetch, portalOff, portalOffRo, requestStats } from './lib/legislatie.mjs';
import { fetchSenat, searchSenatLegis, senatNumber, senatRequests, senatSheetUrl } from './lib/senat-votes.mjs';
import { parseSenatSearch, parseSenatSheet, senatStage, sheetDue } from './lib/oug-senat.mjs';
import { readCdepIndex } from './lib/cdep-index.mjs';
import { writeFileAtomic } from './lib/atomic.mjs';
import {
  BACKFILL_PER_DAY,
  approvedOugs,
  GOV_NF_LIST,
  docxXmlText,
  libraryOug,
  mergeLibrary,
  newestFirst,
  parseActPage,
  parseGovNfList,
  parseGovNfPage,
  parseMoHome,
  parseOugSlug,
  parsePortalList,
  portalListUrl,
  portalTextUrl,
  rejectedOugs,
} from './lib/oug.mjs';
import { readActeExport } from './lib/acte-export.mjs';
import { moDate, moPdf, moText, ougText, ougsIn } from './lib/mo-pdf.mjs';
import { openArchive } from './lib/lege-arhiva.mjs';
import { apiText, archiveText } from './lib/oug-biblioteca.mjs';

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
// Numerele Monitorului Oficial citite de la Consiliul Legislativ: câte la o rulare, câte căutăm după ultimul găsit (unul
// poate lipsi o vreme) și cât mai încercăm un număr lipsă.
const MO_CACHE = path.join(ROOT, '.cache', 'mo-clr');
const MO_PER_RUN = 15;
const MO_AHEAD = 3;
const MO_GAP_DAYS = 14;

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
  // Peste ce e acum pe disc: două rulări în paralel nu-și șterg una alteia rândurile adăugate. Rândurile nu se scot
  // niciodată din listă.
  const merged = new Map(readIndex().items.map((x) => [x.slug, x]));
  for (const x of index.items) merged.set(x.slug, x);
  const items = [...merged.values()].sort(newestFirst);
  const body = items.map((x) => `    ${JSON.stringify(x)}`).join(',\n');
  writeFileAtomic(INDEX, `{\n  "updatedAt": ${JSON.stringify(new Date().toISOString())},\n  "items": [\n${body}\n  ]\n}\n`);
}
/** Adaugă sau completează o ordonanță; întoarce true dacă e nouă. Ce vine de la portal are întâietate. */
function upsert(index, item, source) {
  const at = index.items.findIndex((x) => x.slug === item.slug);
  if (at < 0) {
    index.items.push({ ...item, ...(!['portal', 'monitor'].includes(source) && { provisional: source }) });
    return true;
  }
  const old = index.items[at];
  if (source === 'portal') {
    const { provisional, ...rest } = old;
    index.items[at] = { ...rest, ...item };
  } else if (source === 'monitor' && old.provisional) {
    // Numărul Monitorului are ordonanța întreagă: titlul și datele lui le înlocuiesc pe cele văzute doar în sumar.
    const { provisional, ...rest } = old;
    index.items[at] = { ...rest, n: item.n, year: item.year, date: item.date, title: item.title, mo: item.mo };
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

// ─── Consiliul Legislativ: numerele Monitorului Oficial ─────────────────────────────────────────────────────────

let pdfParse = null;
const moCache = new Map();
/** Un număr al Monitorului: { date, ougs }; null dacă nu e (încă) acolo. */
async function moIssue(mo) {
  const key = `${mo.date.slice(0, 4)}-${mo.number}`;
  if (!moCache.has(key)) {
    pdfParse ??= (await import('pdf-parse/lib/pdf-parse.js')).default;
    const pdf = await moPdf(mo, { cacheDir: MO_CACHE, fetchUrl: (url) => gentleFetch(url, { pauseMs: 5000 }) });
    const text = pdf && (await moText(pdf, pdfParse));
    const date = text && moDate(text, mo.number);
    if (pdf && !date) throw new Error(`Consiliul Legislativ: PDF-ul nu e al Monitorului nr. ${mo.number}/${mo.date.slice(0, 4)}`);
    moCache.set(key, pdf ? { date, ougs: ougsIn(text) } : null);
  }
  return moCache.get(key);
}

/** Numerele apărute de la ultima verificare; `state` = { year, last, gaps: { "<număr>": ziua în care a lipsit } }. */
async function newIssues(state, today) {
  const issues = [];
  const year = Number(today.slice(0, 4));
  const read = async (y, number) => {
    const issue = await moIssue({ number, date: `${y}-01-01` });
    if (issue) issues.push({ number, ...issue });
    return !!issue;
  };
  for (const [key, since] of Object.entries(state.gaps ?? {})) {
    const [y, number] = key.split('-').map(Number);
    if ((await read(y, number)) || addDays(since, MO_GAP_DAYS) < today) delete state.gaps[key];
  }
  // La început de an numerotarea o ia de la 1; ultimele numere din decembrie se mai caută câteva zile.
  for (const y of state.year < year ? [state.year, year] : [year]) {
    let last = y === state.year ? state.last : 0;
    for (let number = last + 1; number <= last + MO_AHEAD && issues.length < MO_PER_RUN; number++) {
      if (!(await read(y, number))) continue;
      for (let miss = last + 1; miss < number; miss++) (state.gaps ??= {})[`${y}-${miss}`] = today;
      last = number;
    }
    if (y === state.year) state.last = last;
    else if (last) Object.assign(state, { year: y, last });
  }
  return issues;
}

// ─── Portalul: lista pe un interval ─────────────────────────────────────────────────────────────────────────────

/** Toate ordonanțele publicate între două zile, pagină cu pagină (50 pe pagină). */
async function portalWindow(from, to) {
  const items = [];
  for (let page = 1; page <= 20; page++) {
    const r = parsePortalList(await getText(portalListUrl(from, to, page)));
    if (r.total === null) throw new Error(`portalul n-a dat o listă pentru ${from}…${to} (pagina ${page})`);
    items.push(...r.items);
    if (r.items.length + r.skipped === 0 || page * 50 >= r.total) break;
  }
  return items;
}

// ─── Textul și nota ─────────────────────────────────────────────────────────────────────────────────────────────

// Fiecare sursă întoarce { ok: true, text } sau { ok: false, reason }; null: n-are ce căuta acolo.

/** PDF-ul Monitorului Oficial, de la Consiliul Legislativ. */
async function gazetteText(item) {
  if (!item.mo?.number || item.mo.bis) return null;
  const issue = await moIssue(item.mo);
  const oug = issue?.ougs.find((x) => x.n === item.n && x.date === item.date);
  if (oug) return { ok: true, text: ougText(oug, { ...item.mo, date: issue.date }) };
  return { ok: false, reason: `${issue ? 'nu e' : 'lipsește'} în Monitorul Oficial nr. ${item.mo.number} de la Consiliul Legislativ` };
}

// Arhiva se deschide la prima ordonanță; false fără copie locală.
let archive;
/** Biblioteca noastră: copia locală, iar ce lipsește din ea, de la destraja.ro/acte/api. */
async function libraryText(item) {
  archive ??= openArchive() ?? false;
  const r = (archive && archiveText(archive, item)) || (await apiText(askLibrary, ACTE_API, item));
  return r.ok ? { ok: true, text: ougText({ ...item, text: r.text }, item.mo) } : r;
}
async function askLibrary(url) {
  const res = await gentleFetch(url, { pauseMs: 1500 });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function portalText(item) {
  if (portalOff()) return null;
  if (!item.portalId) return { ok: false, reason: 'încă nu e pe portal' };
  const page = parseActPage(await getText(portalTextUrl(item.portalId)));
  if (!page.ok) return page;
  // Pagina trebuie să fie a acestei ordonanțe: numărul din denumire.
  const n = Number(page.denomination?.match(/nr\.\s*([\d.]+)/)?.[1]?.replace(/\./g, ''));
  if (n !== item.n) return { ok: false, reason: `pagina portalului e a altui act (${page.denomination})` };
  return { ok: true, text: page.text };
}

const GAZETTE = ['Monitorul Oficial', gazetteText];
const LIBRARY = ['biblioteca noastră', libraryText];
const PORTAL_PAGE = ['portal', portalText];
// Sursele care n-au răspuns la rularea asta: nu le mai încercăm la ordonanța următoare. Un singur fișier stricat nu e o pană.
const down = new Map();
const isOutage = (err) => err.name === 'TimeoutError' || /fetch failed|HTTP (?:403|429|5\d\d)/.test(err.message);

/**
 * Textul unei ordonanțe, din prima sursă care îl are întreg: la cele noi, Monitorul Oficial, unde apar întâi; la cele
 * vechi, biblioteca noastră. O sursă căzută nu le oprește pe celelalte: pe 24 decembrie 2026 serverul Consiliului
 * Legislativ n-a mai răspuns, iar eroarea lui încheia încercarea.
 */
async function fetchText(item) {
  const fresh = item.date >= addDays(bucharestDay(), -NF_DAYS);
  const reasons = [];
  for (const [name, read] of [...(fresh ? [GAZETTE] : []), LIBRARY, PORTAL_PAGE]) {
    if (down.has(name)) {
      reasons.push(`${name}: ${down.get(name)}`);
      continue;
    }
    try {
      const r = await read(item);
      if (r?.ok) return writeText(item, r.text, name);
      if (r) reasons.push(r.reason);
    } catch (err) {
      if (isOutage(err)) down.set(name, err.message);
      reasons.push(`${name}: ${err.message}`);
    }
  }
  return { ok: false, reason: reasons.join('; ') || 'nicio sursă' };
}

function writeText(item, text, from) {
  const dir = path.join(TEXT_DIR, item.slug);
  fs.mkdirSync(dir, { recursive: true });
  writeFileAtomic(path.join(dir, 'ordonanta.txt'), `${text}\n`);
  return { ok: true, chars: text.length, from };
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
  // Ziua primei verificări: întârzierile au sens doar la ordonanțele publicate de atunci încoace.
  seen.since ??= new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });
  const now = new Date().toISOString();
  const today = bucharestDay();
  const from = addDays(seen.lastCheck ? bucharestDay(new Date(seen.lastCheck)) : today, -OVERLAP_DAYS);
  const check = { at: now, window: [from, today] };
  const fresh = [];
  const mark = (slug, source) => {
    seen.seen[slug] ??= {};
    seen.seen[slug][source] ??= now;
  };

  // 1. Numerele noi ale Monitorului Oficial, de la Consiliul Legislativ (aici e și textul). Prima oară pornim de la ultimul
  // număr cu o ordonanță din listă.
  const latest = index.items.filter((x) => x.mo?.number && !x.mo.bis).sort((a, b) => b.mo.date.localeCompare(a.mo.date) || b.mo.number - a.mo.number)[0];
  seen.monitor ??= latest && { year: Number(latest.mo.date.slice(0, 4)), last: latest.mo.number };
  try {
    if (!seen.monitor) throw new Error('nu știm de la ce număr să pornim');
    const issues = await newIssues(seen.monitor, today);
    check.monitor = issues.map((x) => x.number);
    for (const issue of issues) {
      for (const { text, ...oug } of issue.ougs) {
        const slug = `oug-${oug.n}-${oug.date.slice(0, 4)}`;
        const item = { slug, n: oug.n, year: Number(oug.date.slice(0, 4)), date: oug.date, title: oug.title, mo: { number: issue.number, bis: false, date: issue.date }, inForce: null, portalId: null };
        if (upsert(index, item, 'monitor')) fresh.push(slug);
        mark(slug, 'monitor');
      }
    }
  } catch (err) {
    check.monitorError = err.message;
    console.log(`⚠️  Monitorul Oficial: ${err.message}`);
  }

  // Portalul, doar când numerele de mai sus n-au putut fi citite: tot ce s-a publicat în fereastră.
  if (check.monitorError) {
    try {
      const items = await portalWindow(from, addDays(today, 1));
      check.portal = items.map((x) => x.n);
      for (const it of items) {
        if (upsert(index, it, 'portal')) fresh.push(it.slug);
        mark(it.slug, 'portal');
      }
    } catch (err) {
      check.portalError = err.message;
      console.log(`⚠️  portal: ${err.message}`);
    }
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

  // 3. Biblioteca noastră (exportul de pe disc, fără cereri): ce a publicat Guvernul în fereastră și n-a dat niciuna dintre
  // sursele de mai sus. Pe 21 decembrie 2026 portalul a răspuns cu HTTP 500, iar OUG nr. 54–59/2026 erau în ea de o zi.
  const lib = await readActeExport((a) => a.kind === 'oug' && a.act_date >= from);
  if (lib) {
    check.library = lib.acts.map((a) => libraryOug(a).n);
    fresh.push(...mergeLibrary(index.items, lib.acts).added);
  }

  // 4. gov.ro: notele de fundamentare apărute (prima pagină a listei).
  let nfList = [];
  try {
    nfList = parseGovNfList(await getText(GOV_NF_LIST));
    check.gov = nfList.map((x) => x.n);
    for (const it of nfList) if (index.items.some((x) => x.slug === it.slug)) mark(it.slug, 'gov');
  } catch (err) {
    check.govError = err.message;
    console.log(`⚠️  gov.ro: ${err.message}`);
  }

  // 5. Textul ordonanțelor noi (și al celor recente care n-aveau încă text) și nota lor.
  const recent = index.items.filter((x) => x.date >= addDays(today, -NF_DAYS));
  for (const it of recent) {
    if (hasText(it.slug) || !(it.portalId || it.mo)) continue;
    try {
      const r = await fetchText(it);
      console.log(r.ok ? `📄 ${it.slug}: textul (${r.from}), ${r.chars} caractere` : `⏭️  ${it.slug}: ${r.reason}`);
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
  console.log(`🆕 Ordonanțe noi: ${fresh.length ? fresh.join(', ') : 'niciuna'} · Monitorul Oficial: ${check.monitor?.length ?? 0} numere noi, până la nr. ${seen.monitor?.last ?? '?'} · ${requestStats.count} cereri la portal`);
  // Nici Monitorul de la Consiliul Legislativ, nici portalul: pas eșuat, deși restul s-a scris; rularea zilnică îl trece în
  // rezumat.
  if (check.portalError) process.exitCode = 1;
}

// ─── --catalog ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Actele de care au nevoie lista și starea: ordonanțele de urgență și legile care resping ordonanțe. */
async function library() {
  const lib = await readActeExport((a) => a.kind === 'oug' || (a.kind === 'lege' && /respingerea/i.test(a.title ?? '')));
  if (!lib) throw new Error('exportul bibliotecii actelor nu e în .cache (îl descarcă scripts/acte-links.mjs)');
  return { ...lib, ougs: lib.acts.filter((a) => a.kind === 'oug'), laws: lib.acts.filter((a) => a.kind === 'lege') };
}

/**
 * Lista întreagă, din exportul bibliotecii: ordonanțele care ne lipsesc și titlul sau Monitorul celor care nu le au. Până pe
 * 21 decembrie 2026 lista venea lună cu lună de la portal, un an pe zi, iar 448 de ordonanțe rămăseseră fără titlu.
 */
async function catalog() {
  const { ougs, dataDate } = await library();
  const index = readIndex();
  const { added, filled } = mergeLibrary(index.items, ougs);
  if (added.length || filled) writeIndex(index);
  console.log(`📚 Catalog: ${index.items.length} ordonanțe, ${added.length} adăugate și ${filled} completate acum (datele bibliotecii din ${dataDate})`);
}

// ─── --texts ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Următoarele ordonanțe de analizat la recuperare: cele mai noi fără analiză. Aceeași ordine ca straja-council --oug. */
const backfillOrder = (items) => items.filter((x) => !hasAnalysis(x.slug) && (x.portalId || x.mo)).sort(newestFirst);

async function texts() {
  const index = readIndex();
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const max = only.length || Number(arg('max', BACKFILL_PER_DAY));
  const list = only.length ? only.map((s) => index.items.find((x) => x.slug === s)).filter(Boolean) : backfillOrder(index.items).filter((x) => !hasText(x.slug));
  const refused = [];
  let done = 0;
  for (const it of list) {
    // Una fără text bun nu ține locul următoarei. Fără copia locală a bibliotecii fiecare încercare e o cerere, deci ne
    // oprim repede.
    if (done >= max || down.has(LIBRARY[0]) || (archive === false && refused.length >= 3 * max)) break;
    if (!hasText(it.slug)) {
      const r = await fetchText(it);
      if (!r.ok) {
        refused.push(`${it.slug} (${r.reason})`);
        continue;
      }
      console.log(`📄 ${it.slug}: textul (${r.from}), ${r.chars} caractere`);
    }
    done++;
    if (hasNf(it.slug)) continue;
    try {
      const r = await fetchNf(it, it.nf);
      if (r.ok) {
        const i = index.items.findIndex((x) => x.slug === it.slug);
        index.items[i] = { ...index.items[i], nf: r.url, ...(r.doc && { nfDoc: r.doc }) };
      }
      console.log(r.ok ? `📝 ${it.slug}: nota de fundamentare (${r.from}, ${r.chars} caractere)` : `·  ${it.slug}: fără notă de fundamentare pe gov.ro`);
    } catch (err) {
      console.log(`⚠️  ${it.slug}: nota: ${err.message}`);
    }
  }
  writeIndex(index);
  if (refused.length) console.log(`⏭️  fără un text întreg, ${refused.length}: ${refused.join(', ')}`);
  if (only.length) return;
  console.log(`📊 coadă: ${JSON.stringify({ done, left: list.length - done })}`);
  if (!done && list.length) {
    const library = down.get(LIBRARY[0]);
    const portal = portalOffRo();
    console.log(
      `🔌 fără sursă: ${JSON.stringify({
        why: `Biblioteca noastră de acte ${library ? `n-a răspuns (${library === 'fetch failed' ? 'fără legătură cu serverul' : library})` : 'nu are textul întreg al niciunei ordonanțe rămase'}${portal ? `, iar ${portal}` : ''}.`,
        next: library ? 'Se încearcă din nou la rularea următoare.' : 'Nu se rezolvă singur: textele care lipsesc trebuie completate în biblioteca de acte.',
      })}`,
    );
  }
}

// ─── --status ───────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Starea fiecărei ordonanțe din listă, din exportul bibliotecii. O lege cu titlul „privind respingerea Ordonanței de
 * urgență…” trece înaintea stării din bibliotecă, care nu știe de respingere. Legea în care a fost încorporată se cere la
 * /acte/api, cel mult --max pe rulare, când starea e nouă sau s-a schimbat; `g` e generația în care am întrebat.
 */
async function status() {
  const { ougs, laws, generation, dataDate } = await library();
  const old = readJson(STATES, { items: {} }).items;
  const rejected = rejectedOugs(laws);
  const acts = new Map(ougs.map((a) => [libraryOug(a).slug, a]));
  const items = {};
  for (const it of [...readIndex().items].sort(newestFirst)) {
    const no = rejected.get(it.slug);
    const value = no ? 'respins' : (acts.get(it.slug)?.status ?? null);
    if (no) items[it.slug] = { value, by: { slug: no.slug, cite: no.cite }, ...(no.from && { from: no.from }) };
    else items[it.slug] = old[it.slug]?.value === value ? old[it.slug] : { value };
  }
  const write = () => writeFileAtomic(STATES, `${JSON.stringify({ generation, dataDate, items, checkedAt: new Date().toISOString() })}\n`);
  const todo = Object.keys(items).filter((slug) => items[slug].value === 'incorporat' && !items[slug].g);
  let done = 0;
  for (const slug of todo.slice(0, Number(arg('max', 600)))) {
    const res = await gentleFetch(`${ACTE_API}/acte/${acts.get(slug).slug}`, { pauseMs: 1500 });
    if (res.status === 429) {
      console.log('⏸️  biblioteca actelor: prea multe cereri; mă opresc aici');
      break;
    }
    const s = (await res.json().catch(() => null))?.act?.status;
    if (!s) continue;
    items[slug] = {
      g: generation,
      value: 'incorporat',
      ...(s.from && { from: s.from }),
      ...(s.by?.act_id && { by: { slug: s.by.act_id, cite: s.by.cite } }),
      ...(s.confirmed === false && { unconfirmed: true }),
    };
    if (++done % 100 === 0) write();
  }
  write();
  console.log(`📗 Stări: ${Object.keys(items).length} ordonanțe, ${rejected.size} respinse de Parlament, ${done} legi de încorporare citite, încă ${todo.length - done} de citit (generația ${generation}, datele din ${dataDate})`);
}

// ─── --report ───────────────────────────────────────────────────────────────────────────────────────────────────

function report() {
  const index = readIndex();
  const seen = readJson(SEEN, { seen: {} });
  const hours = (a, b) => (a && b ? Math.round((Date.parse(a) - Date.parse(b)) / 36e5) : null);
  // Doar ordonanțele publicate după prima verificare: la cele mai vechi, „prima dată văzută” e ziua în care am început.
  const since = seen.since ?? '9999';
  let shown = 0;
  for (const [slug, s] of Object.entries(seen.seen).sort()) {
    const it = index.items.find((x) => x.slug === slug);
    if (!it?.mo?.date || !parseOugSlug(slug) || it.mo.date < since) continue;
    shown++;
    const published = `${it.mo.date}T00:00:00+02:00`;
    const fmt = (src) => (s[src] ? `${src} +${hours(s[src], published)}h` : `${src} –`);
    console.log(`${slug} (MO ${it.mo.number} din ${it.mo.date}): ${['mo', 'monitor', 'portal', 'gov'].map(fmt).join(' · ')}`);
  }
  if (!shown) console.log(`Nicio ordonanță publicată de la prima verificare (${seen.since ?? 'încă niciuna'}).`);
}

// ─── --senat ────────────────────────────────────────────────────────────────────────────────────────────────────

const SENAT_FILE = path.join(DIR, 'senat.json');
// Câte fișe de la Senat citim la o rulare: cele noi, cele cu alt stadiu în listă și, cât proiectul e la Senat, câte una pe
// săptămână; cele trimise la Cameră, o dată (data votului). Pe 7 decembrie 2026: 8 ordonanțe fără proiect la Cameră (OUG
// nr. 41–48/2026) și vreo 200 din 2022–2026 trimise de Senat la Cameră, citite treptat, cele mai noi întâi.
const SENAT_SHEETS_PER_RUN = 10;

function writeSenat(data) {
  const keys = Object.keys(data.items).sort((a, b) => {
    const [x, y] = [parseOugSlug(a), parseOugSlug(b)];
    return y.year - x.year || y.n - x.n;
  });
  const body = keys.map((k) => `    ${JSON.stringify(k)}: ${JSON.stringify(data.items[k])}`).join(',\n');
  writeFileAtomic(SENAT_FILE, `{\n  "updatedAt": ${JSON.stringify(data.updatedAt)},\n  "seeded": ${JSON.stringify(data.seeded)},\n  "items": {\n${body}\n  }\n}\n`);
}

/**
 * Legea de aprobare a fiecărei ordonanțe la Senat. Lista vine din căutarea Senatului: o dată toți anii (--seed, sau
 * când fișierul nu există), apoi zilnic doar anul înregistrării (și anul trecut, în ianuarie și februarie, pentru
 * ordonanțele din decembrie). Fișa o citim doar la ordonanțele din lista noastră care n-au încă proiect la Cameră.
 */
async function senat() {
  const data = readJson(SENAT_FILE, { updatedAt: null, seeded: null, items: {} });
  const index = readIndex();
  const known = new Set(index.items.map((x) => x.slug));
  const now = new Date();
  const today = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });
  const year = Number(today.slice(0, 4));
  const years = !data.seeded || process.argv.includes('--seed') ? [''] : [year, ...(Number(today.slice(5, 7)) <= 2 ? [year - 1] : [])];
  let fresh = 0;
  let moved = 0;
  for (const y of years) {
    const rows = parseSenatSearch(await searchSenatLegis({ ddAni: y, ddAprobare: '3' }));
    // O listă goală pentru tot anul înseamnă o pagină schimbată sau o eroare servită cu 200, nu „niciun proiect”.
    if (!rows.length && (y === '' || Number(today.slice(5, 7)) > 1)) throw new Error(`căutarea Senatului n-a întors niciun proiect (anul ${y || 'oricare'})`);
    for (const r of rows) {
      const old = data.items[r.slug];
      if (!old) fresh++;
      else if (old.stadiu !== r.stadiu || old.numar !== r.numar) moved++;
      data.items[r.slug] = {
        numar: r.numar,
        stadiu: r.stadiu,
        ...(r.kind !== 'aprobare' && { kind: r.kind }),
        // Fișa citită rămâne până la următoarea citire; un alt număr sau alt stadiu o face scadentă (sheetDue).
        ...(old?.sheet && { sheet: old.sheet }),
      };
    }
    if (y === '') data.seeded = now.toISOString();
  }
  // Ordonanțele cu proiect de aprobare la Cameră au deja stadiul de acolo (data/cdep/index.json).
  const atChamber = new Set(readCdepIndex(DATA).proiecte.flatMap((p) => approvedOugs(p.titlu).map((a) => a.slug)));
  // Fișele de citit: întâi proiectele încă la Senat (stadiul de azi, termenul, prima cameră: dacă a trecut întâi prin Cameră),
  // apoi, o singură dată, cele trimise la Cameră (data votului Senatului, pasul de dinainte de pe pagină). Cele mai noi
  // ordonanțe întâi; ce nu încape azi vine mâine.
  const due = Object.entries(data.items)
    .filter(([slug, it]) => known.has(slug) && sheetDue(it, today))
    .sort(([a, x], [b, y]) => {
      const sent = (it) => Number(senatStage(it.stadiu, it.sheet) === 'camera');
      const [p, q] = [parseOugSlug(a), parseOugSlug(b)];
      return sent(x) - sent(y) || q.year - p.year || q.n - p.n;
    });
  const maxSheets = Number(arg('max-sheets', SENAT_SHEETS_PER_RUN));
  let read = 0;
  for (const [slug, it] of due.slice(0, maxSheets)) {
    const n = senatNumber(it.numar);
    try {
      const sheet = parseSenatSheet(await fetchSenat(senatSheetUrl(n.nr, n.an)));
      if (!sheet) throw new Error('pagina nu e o fișă');
      const { timeline, ...rest } = sheet;
      it.sheet = { ...rest, listStadiu: it.stadiu, readAt: new Date().toISOString() };
      read++;
    } catch (err) {
      console.log(`⚠️  ${slug} (${it.numar}): ${err.message}`);
    }
  }
  data.updatedAt = now.toISOString();
  writeSenat(data);
  const open = Object.entries(data.items).filter(([slug]) => known.has(slug) && !atChamber.has(slug)).length;
  console.log(
    `🏛️  Senat: ${Object.keys(data.items).length} proiecte de aprobare (${fresh} noi, ${moved} cu alt stadiu) · ${open} ordonanțe din listă fără proiect la Cameră · ${read} fișe citite${due.length > read ? `, ${due.length - read} rămase pe mâine` : ''} · ${senatRequests()} cereri`,
  );
}

const modes = { '--detect': detect, '--catalog': catalog, '--texts': texts, '--status': status, '--report': report, '--senat': senat };
const mode = Object.keys(modes).find((m) => process.argv.includes(m));
if (!mode) {
  console.log('Folosire: node scripts/straja-oug.mjs --detect | --catalog | --texts [slug…] | --status | --report | --senat [--seed]');
  process.exit(2);
}
fs.mkdirSync(DIR, { recursive: true });
await modes[mode]();
