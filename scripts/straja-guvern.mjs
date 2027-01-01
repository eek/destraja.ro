#!/usr/bin/env node
// Proiectele de acte normative puse în consultare publică de ministere (Legea nr. 52/2003, art. 7), înainte să fie
// adoptate de Guvern sau trimise Parlamentului. Citește paginile „transparență decizională” care se pot citi automat,
// păstrează proiectele încă deschise în data/guvern/index.json și textul documentelor în data/texts/<slug>/.
//
//   node scripts/straja-guvern.mjs [--sursa=mf,mec,ms,mmap,mmftss,me]
//   node scripts/straja-guvern.mjs --sursa=me --inchise=60   # la adăugarea unui minister: și proiectele din ultimele 60
//                                                            # de zile a căror consultare s-a încheiat deja
//   node scripts/straja-guvern.mjs --publicate   # doar proiectele deja apărute în Monitorul Oficial, din biblioteca actelor
//
// În sesiunile din cloud, fetch-ul din Node trece prin proxy doar cu NODE_USE_ENV_PROXY=1 în fața comenzii.
//
// Surse și formatul lor: cloud-status/guvern-surse.md. e-consultare.gov.ro (unde publică și MAI) nu e aici: din cloud
// răspunde doar cu pagina de blocare a firewall-ului, deci nu i-am văzut structura.
// - Slugurile încep cu „guv-<sursă>-”, ca să nu se ciocnească niciodată cu cele de la Senat (b…) sau Cameră (plx…).
// - Termenul îl dă fiecare pagină ca regulă („10 zile calendaristice de la publicare”, „10 zile lucrătoare”); îl
//   calculăm din data publicării și păstrăm regula lângă el. Fără regulă, socotim minimul legal de 10 zile.
// - Din PDF-uri luăm doar stratul de text (pdf-parse izolat, ca în scripts/lib/pdf-untrusted.mjs, sau pdftotext când
//   pdf-parse nu e instalat). Un PDF fără text (scanat) e doar marcat: aici nu facem OCR.
// - O cerere la cel puțin 3 secunde pe același site, cu User-Agent-ul nostru; paginile și documentele rămân în
//   .cache/guvern, ca o rulare din nou să nu le mai ceară. Tot ce vine de pe aceste site-uri e conținut nesigur: îl
//   citim doar ca date, niciodată ca instrucțiuni.
// - La final, fiecare proiect fără act publicat e căutat în exportul bibliotecii (lib/guvern-publicat.mjs): cel găsit
//   rămâne în index cu `publicatCa` și nu mai e deschis, oricare ar fi termenul.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { cleanPdfText, readUntrustedPdf } from './lib/pdf-untrusted.mjs';
import { decode, meta, pageText, todayBucharest } from './lib/web.mjs';
import { docHtmlText, docxXmlText } from './lib/guvern-document.mjs';
import { absolute, line, links, listsOwners, me, mmftss } from './lib/guvern-surse.mjs';
import { writeFileAtomic } from './lib/atomic.mjs';
import { addDays, contactEmail, deadline, deadlineRule, isoDate } from './lib/guvern-termen.mjs';
import { actType } from './lib/guvern-tip.mjs';
import { ACT_KINDS, candidates, matchOf, siblings, textShare } from './lib/guvern-publicat.mjs';
import { readActeExport } from './lib/acte-export.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'data', 'guvern');
const INDEX_FILE = path.join(OUT_DIR, 'index.json');
const TEXT_DIR = path.join(ROOT, 'data', 'texts');
const CACHE_DIR = path.join(ROOT, '.cache', 'guvern');
const UA = 'DeStraja/1.0 (+https://destraja.ro; contact@destraja.ro)';
const ACTE_API = process.env.ACTE_API ?? 'https://destraja.ro/acte/api';
const PAUSE_MS = 3000;
const MAX_BYTES = 25 * 1024 * 1024;
// Termenele de consultare țin de obicei 10 zile (cel mult 30): paginile proiectelor mai vechi nu le mai deschidem.
const CLOSED_DAYS = Number(process.argv.find((a) => a.startsWith('--inchise='))?.slice(10) ?? 0);
const WINDOW_DAYS = CLOSED_DAYS || 31;
const MAX_PAGES = 300;
// Un minister înlocuiește uneori documentul la aceeași adresă: la proiectele deschise întrebăm din nou după atâtea ore.
const DOC_MAX_AGE_H = 72;

const today = todayBucharest();
const ONLY = process.argv.find((a) => a.startsWith('--sursa='))?.slice(8).split(',');

// ─── Descărcări ──────────────────────────────────────────────────────────────────────────────────────────────────
let requests = 0;
const lastAt = new Map();
async function pace(host) {
  const wait = (lastAt.get(host) ?? 0) + PAUSE_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastAt.set(host, Date.now());
}

const cacheFile = (url) => path.join(CACHE_DIR, crypto.createHash('sha1').update(url).digest('hex').slice(0, 24));

/**
 * O adresă din cache dacă e mai nouă de `maxAgeH` ore, altfel de pe site. Copia mai veche se descarcă din nou doar dacă
 * documentul s-a schimbat de atunci (If-Modified-Since); un document (`binary`) pe care site-ul nu-l mai dă rămâne cel
 * citit atunci.
 */
async function get(url, { maxAgeH = Infinity, binary = false } = {}) {
  const file = cacheFile(url);
  const cached = () => (binary ? fs.readFileSync(file) : fs.readFileSync(file, 'utf8'));
  const readAt = fs.statSync(file, { throwIfNoEntry: false })?.mtime ?? null;
  if (readAt && (Date.now() - readAt) / 3600_000 < maxAgeH) return cached();
  try {
    const buf = await download(url, readAt);
    if (!buf) fs.utimesSync(file, new Date(), new Date());
    else {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      writeFileAtomic(file, buf);
    }
    return cached();
  } catch (err) {
    if (readAt && binary) return cached();
    throw err;
  }
}

/** Conținutul unei adrese, sau null dacă nu s-a schimbat de la `since`. */
async function download(url, since) {
  await pace(new URL(url).host);
  requests++;
  const headers = { 'User-Agent': UA, ...(since && { 'If-Modified-Since': since.toUTCString() }) };
  const res = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(90_000) });
  if (res.status === 304) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status} la ${url}`);
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Error(`peste ${MAX_BYTES / 1048576} MB: ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error(`peste ${MAX_BYTES / 1048576} MB: ${url}`);
  const head = buf.subarray(0, 4000).toString('utf8');
  // Firewall-urile răspund uneori cu 200 și o pagină de blocare (FortiWeb) sau de verificare (Cloudflare).
  if (/Web Page Blocked|<title>Just a moment/i.test(head)) throw new Error(`blocat de firewall-ul site-ului: ${url}`);
  return buf;
}

// ─── Sursele ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Fiecare sursă întoarce proiectele de pe prima pagină a listei (cele mai noi), cu documentele și regula termenului.
// Pagina unui proiect se deschide doar dacă proiectul e destul de nou ca să mai fie în consultare.
const recent = (iso) => iso && iso >= addDays(today, -WINDOW_DAYS);

/** Proiectele destul de noi dintre rândurile unei liste, fiecare cu documentele, termenul și adresa de pe pagina lui. */
async function openRecent(source, items) {
  if (!items.length) throw new Error('lista nu mai are structura știută');
  const out = [];
  for (const { href, titlu, publicat } of items) {
    if (!recent(publicat) || out.some((p) => p.key === href)) continue;
    out.push({ key: href, titlu, publicat, pagina: href, ...source.page(await get(href, { maxAgeH: 12 }), href) });
  }
  return out;
}

const SOURCES = [
  {
    id: 'mf',
    institutie: 'Ministerul Finanțelor',
    url: 'https://mfinante.gov.ro/ro/acasa/transparenta/proiecte-acte-normative',
    // O singură pagină (Liferay): titlul stă comentat într-un <h2>, data și documentele sub el. Regula termenului e
    // scrisă o dată, deasupra listei („în termen de 10 zile calendaristice de la data publicării pe site”).
    async list() {
      const html = await get(this.url, { maxAgeH: 2 });
      const rule = deadlineRule(pageText(html));
      const email = contactEmail(pageText(html));
      return html
        .split('class="asset-abstract"')
        .slice(1)
        .map((block) => {
          const titlu = line(/<!--\s*<h2[^>]*>([\s\S]*?)<\/h2>\s*-->/.exec(block)?.[1] ?? '');
          const publicat = isoDate(/class="asset-title">\s*([\d.]+)\s*</.exec(block)?.[1]);
          const documente = links(block, this.url, /^\s*\/static\/.+\.(pdf|docx?|xlsx?|zip|rar)\s*$/i);
          return { key: documente[0]?.url, titlu, publicat, pagina: this.url, documente, rule, email };
        })
        .filter((p) => p.key && p.titlu && p.publicat);
    },
  },
  {
    id: 'mec',
    institutie: 'Ministerul Educației și Cercetării',
    url: 'https://www.edu.ro/proiecte-acte-normative',
    // Lista (Drupal) are titlul și data; documentele, termenul și adresa pentru propuneri sunt pe pagina proiectului.
    async list() {
      const html = await get(this.url, { maxAgeH: 2 });
      const items = [...html.matchAll(/<article data-history-node-id="\d+" class="edu-teaser">([\s\S]*?)<\/article>/g)].map(([, block]) => ({
        href: /<a href="([^"]+)"/.exec(block)?.[1],
        titlu: line(/<span>([\s\S]*?)<\/span>/.exec(block)?.[1] ?? ''),
        publicat: isoDate(line(/edu-teaser__date">([\s\S]*?)<\/div>/.exec(block)?.[1] ?? '')),
      }));
      const out = [];
      for (const it of items) {
        // Cele încheiate primesc eticheta „[Consultare publică încheiată]”.
        if (!it.href || /încheiat/i.test(it.titlu) || !recent(it.publicat)) continue;
        const pagina = absolute(it.href, this.url);
        const page = await get(pagina, { maxAgeH: 12 });
        const text = pageText(page);
        // În listă titlurile lungi sunt tăiate („(...)”); pe pagina proiectului e titlul întreg.
        const h1 = line(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(page)?.[1] ?? '');
        out.push({
          key: pagina,
          titlu: (h1.length > it.titlu.length ? h1 : it.titlu).replace(/^\[Consultare publică\]\s*/i, '').replace(/^Proiect:\s*/i, ''),
          publicat: it.publicat,
          pagina,
          documente: links(page, pagina, /\/sites\/default\/files\//),
          rule: deadlineRule(text),
          email: contactEmail(text),
        });
      }
      return out;
    },
  },
  {
    id: 'ms',
    institutie: 'Ministerul Sănătății',
    url: 'https://ms.ro/ro/transparenta-decizionala/acte-normative-in-transparenta/',
    // Lista are titlul scurt, titlul întreg și data; documentele și termenul sunt pe pagina proiectului.
    async list() {
      const html = await get(this.url, { maxAgeH: 2 });
      const out = [];
      for (const block of html.split('<article>').slice(1)) {
        const a = /<h4><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(block);
        const publicat = isoDate(line(/fa-calendar"><\/i>([\s\S]*?)<\/li>/.exec(block)?.[1] ?? ''));
        if (!a || !recent(publicat)) continue;
        const full = line(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/.exec(block)?.[1] ?? '');
        const pagina = absolute(a[1], this.url);
        const page = await get(pagina, { maxAgeH: 12 });
        const text = pageText(page);
        out.push({
          key: pagina,
          titlu: (full.length > line(a[2]).length ? full : line(a[2])).replace(/\.$/, ''),
          publicat,
          pagina,
          documente: links(page, pagina, /\/media\/documents\//),
          rule: deadlineRule(text),
          email: contactEmail(text),
        });
      }
      return out;
    },
  },
  {
    id: 'mmap',
    institutie: 'Ministerul Mediului, Apelor și Pădurilor',
    url: 'https://mmediu.ro/transparenta/proiecte-de-acte-normative/',
    // WordPress: lista amestecă proiectele cu anunțurile de dezbatere publică (ziua întâlnirii, fără documente; le
    // sărim). Documentele sunt atașamente („?download=N”) pe pagina proiectului. A doua pagină a listei o citim doar
    // dacă prima e toată în fereastră.
    async list() {
      const out = [];
      for (let page = 1; page <= 2; page++) {
        const html = await get(page === 1 ? this.url : `${this.url}page/${page}/`, { maxAgeH: 2 });
        const items = [...html.matchAll(/<article[\s\S]*?<\/article>/g)].map(([block]) => ({
          href: /href="(https:\/\/mmediu\.ro\/transparenta\/proiecte-acte-normative\/[^"]+)"/.exec(block)?.[1],
          publicat: isoDate(/<time[^>]*datetime="([^"]+)"/.exec(block)?.[1]),
        }));
        for (const it of items) {
          if (!it.href || !recent(it.publicat) || out.some((p) => p.key === it.href)) continue;
          const detail = await get(it.href, { maxAgeH: 12 });
          const text = pageText(detail);
          const documente = [...detail.matchAll(/<li class="post-attachment mime-([^"]+)"><a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(([, mime, href, label]) => ({
            eticheta: line(label),
            url: absolute(href, it.href),
            format: /pdf/.test(mime) ? 'pdf' : /wordprocessingml/.test(mime) ? 'docx' : /msword/.test(mime) ? 'doc' : /sheet|excel/.test(mime) ? 'xls' : mime,
          }));
          const titlu = meta(detail, 'og:title') ?? line(/<h1[^>]*entry-title[^>]*>([\s\S]*?)<\/h1>/.exec(detail)?.[1] ?? '');
          out.push({ key: it.href, titlu, publicat: it.publicat, pagina: it.href, documente, rule: deadlineRule(text), email: contactEmail(text) });
        }
        if (!items.length || items.some((it) => it.publicat && !recent(it.publicat))) break;
      }
      return out;
    },
  },
  {
    id: 'mmftss',
    institutie: 'Ministerul Muncii, Familiei, Tineretului și Solidarității Sociale',
    url: 'https://mmuncii.gov.ro/transparenta-decizionala/',
    // WordPress. Lista principală sare unele proiecte (OUG 35/2025, pusă pe 9 decembrie 2026), dar arhiva lunii le are pe
    // toate; citim prima pagină a listei și lunile din fereastră. Termenul e o perioadă, uneori de două zile, uneori lipsește.
    async list() {
      const html = await get(this.url, { maxAgeH: 2 });
      const items = mmftss.list(html);
      const from = addDays(today, -WINDOW_DAYS).slice(0, 7);
      for (const { url } of mmftss.archives(html).filter((a) => a.luna >= from)) items.push(...mmftss.list(await get(url, { maxAgeH: 2 })));
      return openRecent(mmftss, items);
    },
  },
  {
    id: 'me',
    institutie: 'Ministerul Energiei',
    url: 'https://energie.gov.ro/category/transparenta-institutionala/transparenta-decizionala/',
    // WordPress, zece pe pagină. Termenul e într-un anunț de pe pagina proiectului („până la data de…”), care uneori lipsește.
    async list() {
      const items = [];
      for (let n = 1; items.every((it) => recent(it.publicat)); n++) {
        const rows = me.list(await get(n === 1 ? this.url : `${this.url}page/${n}/`, { maxAgeH: 2 }));
        if (!rows.length) break;
        items.push(...rows);
      }
      return openRecent(me, items);
    },
  },
];

// ─── Textul documentelor ─────────────────────────────────────────────────────────────────────────────────────────
// Numele fișierelor de text urmează scripts/lib/pdf-text.mjs, ca straja-council să le găsească: proiectul e
// „forma_initiatorului”, nota de fundamentare / referatul de aprobare / expunerea de motive e „expunere_motive”.
function textNames(documente) {
  const used = new Set();
  const take = (base) => {
    let name = base;
    for (let i = 2; used.has(name); i++) name = `${base}_${i}`;
    used.add(name);
    return name;
  };
  const kind = (d) => {
    const file = path.basename(new URL(d.url).pathname);
    if (/fundamentare|expunere\s*de\s*motive|referat/i.test(d.eticheta) || /^(NF|EM|RA)(?=[A-Z_])/.test(file) || /^(NF|EM|RA)\b/.test(d.eticheta)) return 'expunere_motive';
    if (/^anex/i.test(d.eticheta)) return 'anexa';
    return null;
  };
  const kinds = documente.map(kind);
  const main = kinds.findIndex((k) => !k);
  // Anexele își păstrează numărul din etichetă („Anexa 7” → anexa_7), altfel le numărăm în ordine.
  let annex = 0;
  const annexName = (d) => `anexa_${/anex[aăe]\s*(?:nr\.?\s*)?(\d+(?:\.\d+)?)/i.exec(d.eticheta)?.[1]?.replace('.', '_') ?? ++annex}`;
  return documente.map((d, i) => (i === main ? take('forma_initiatorului') : kinds[i] === 'anexa' ? take(annexName(d)) : take(kinds[i] ?? 'document')));
}

let pdfParse = null;
try {
  pdfParse = createRequire(import.meta.url).resolve('pdf-parse/lib/pdf-parse.js');
} catch {}
// Programele externe primesc doar PATH-ul, fără restul mediului (chei, tokenuri).
const TOOL_ENV = { PATH: process.env.PATH ?? '/usr/bin:/bin' };
const hasTool = (bin) => spawnSync(bin, ['-v'], { env: TOOL_ENV, stdio: 'ignore', timeout: 10_000 }).error?.code !== 'ENOENT';
const PDFTOTEXT = hasTool('pdftotext');
const UNZIP = hasTool('unzip');
const TEXTUTIL = process.platform === 'darwin' && hasTool('textutil');
const SOFFICE = !TEXTUTIL && hasTool('soffice');

/** Stratul de text al unui PDF: pdf-parse izolat (scripts/lib/pdf-untrusted.mjs) sau pdftotext, tot fără mediu și cu limită de timp. */
async function pdfText(file, buf) {
  // `sup`: „alin. (1^1)” rămâne „(1^1)”, nu „(11)” sau trei rânduri.
  if (pdfParse) return readUntrustedPdf(buf, { maxPages: MAX_PAGES, sup: true });
  if (!PDFTOTEXT) throw new Error('nici pdf-parse, nici pdftotext nu sunt instalate');
  const r = spawnSync('pdftotext', ['-enc', 'UTF-8', '-l', String(MAX_PAGES), file, '-'], { env: TOOL_ENV, timeout: 90_000, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`pdftotext: ${String(r.stderr || r.error?.message || '').trim().split('\n').pop()}`.slice(0, 200));
  const raw = r.stdout.toString('utf8');
  const info = spawnSync('pdfinfo', [file], { env: TOOL_ENV, timeout: 30_000 }).stdout?.toString() ?? '';
  return { text: cleanPdfText(raw), pages: Number(/^Pages:\s+(\d+)/m.exec(info)?.[1]) || raw.split('\f').length - 1 };
}

/** Textul dintr-un .docx: word/document.xml, cu paragrafele pe rânduri separate. */
function docxText(file) {
  if (!UNZIP) throw new Error('unzip nu e instalat');
  const r = spawnSync('unzip', ['-p', file, 'word/document.xml'], { env: TOOL_ENV, timeout: 30_000, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 || !r.stdout.length) return null;
  return docxXmlText(r.stdout.toString('utf8'));
}

/**
 * Textul dintr-un .doc vechi (Word 97–2003): textutil pe macOS, altfel LibreOffice fără interfață, dacă e instalat.
 * Conversia doar citește documentul (macrourile nu rulează la --cat); profilul LibreOffice stă în .cache/guvern.
 */
function docText(file) {
  const r = TEXTUTIL
    ? spawnSync('textutil', ['-format', 'doc', '-convert', 'html', '-stdout', file], { env: TOOL_ENV, timeout: 120_000, maxBuffer: 64 * 1024 * 1024 })
    : SOFFICE
      ? spawnSync('soffice', [`-env:UserInstallation=file://${path.join(CACHE_DIR, 'lo-profile')}`, '--headless', '--norestore', '--cat', file], {
          env: { ...TOOL_ENV, LANG: 'C.UTF-8' },
          timeout: 120_000,
          maxBuffer: 64 * 1024 * 1024,
        })
      : null;
  if (!r || r.status !== 0 || !r.stdout?.length) return null;
  return TEXTUTIL ? docHtmlText(r.stdout.toString('utf8')) : cleanPdfText(r.stdout.toString('utf8'));
}

/** Formatul după primii octeți (un .docx, un .xlsx și un .zip încep la fel; un .doc și un .xls la fel), apoi după extensie. */
function formatOf(buf, doc) {
  const magic = buf.subarray(0, 4).toString('latin1');
  const ext = /\.(\w+)\s*$/.exec(new URL(doc.url).pathname)?.[1]?.toLowerCase();
  const sheet = ext === 'xls' || ext === 'xlsx' || doc.format === 'xls';
  if (magic === '%PDF') return 'pdf';
  if (magic === 'PK\u0003\u0004') return ext === 'zip' ? 'zip' : sheet ? 'xlsx' : 'docx';
  if (magic === '\u00d0\u00cf\u0011\u00e0') return sheet ? 'xls' : 'doc';
  return doc.format ?? ext ?? 'necunoscut';
}

/** Descarcă documentul și scrie textul lui; întoarce ce trece în index (formatul, starea, paginile). */
async function readDocument(doc, name, dir, textMeta) {
  const buf = await get(doc.url, { binary: true, maxAgeH: DOC_MAX_AGE_H });
  const file = cacheFile(doc.url);
  const format = formatOf(buf, doc);
  let text = null;
  let pages = null;
  let read = null;
  if (format === 'pdf') {
    const r = await pdfText(file, buf);
    pages = r.pages;
    // Paginile citite: mai puține decât are documentul când e foarte lung (limita de pagini, de text sau de timp a cititorului).
    read = Math.max(1, r.pagesRead ?? Math.min(r.pages || 1, MAX_PAGES));
    // Un PDF scanat are cel mult antetul în stratul de text: sub 200 de litere pe pagină nu e text de folosit.
    if ((r.text.match(/\p{L}/gu) ?? []).length < 200 * read) return { format, stare: 'scanat', pagini: pages };
    text = r.text;
  } else if (format === 'docx') {
    text = docxText(file);
    if (!text) return { format, stare: 'necitit', motiv: 'arhivă fără word/document.xml' };
  } else if (format === 'doc') {
    text = docText(file);
    if (!text) return { format, stare: 'necitit', motiv: 'format .doc vechi, fără convertor (textutil sau LibreOffice)' };
  } else {
    return { format, stare: 'necitit', motiv: format === 'zip' ? 'arhivă, necitită' : 'tabel sau format necitit' };
  }
  if (listsOwners(text)) return { format, stare: 'necitit', motiv: 'lista proprietarilor expropriați, cu numele lor' };
  fs.mkdirSync(dir, { recursive: true });
  writeFileAtomic(path.join(dir, `${name}.txt`), `${text}\n`);
  textMeta[name] = format === 'pdf' ? 'text' : format;
  return { format, stare: 'text', text: name, ...(pages && { pagini: pages, ...(read < pages && { paginiCitite: read }) }) };
}

// ─── Index ───────────────────────────────────────────────────────────────────────────────────────────────────────
const slugOf = (src, p) => `guv-${src.id}-${p.publicat.replace(/-/g, '')}-${crypto.createHash('sha1').update(p.key).digest('hex').slice(0, 6)}`;

function readIndex() {
  try {
    return JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
  } catch {
    return { proiecte: [] };
  }
}

async function main() {
  const old = readIndex();
  const bySlug = new Map(old.proiecte.map((p) => [p.slug, p]));
  const surse = { ...(old.surse ?? {}) };
  for (const src of SOURCES) {
    if (ONLY && !ONLY.includes(src.id)) continue;
    let items;
    try {
      items = await src.list();
    } catch (err) {
      console.log(`⚠️  ${src.institutie}: ${err.message}`);
      surse[src.id] = { ...surse[src.id], institutie: src.institutie, url: src.url, stare: 'eroare', eroare: err.message, verificat: new Date().toISOString() };
      continue;
    }
    let open = 0;
    for (const it of items) {
      const slug = slugOf(src, it);
      const { termen, termenRegula, termenEstimat, termenPrudent } = deadline(it.publicat, it.rule);
      const publicatCa = bySlug.get(slug)?.publicatCa;
      const deschis = !publicatCa && termen >= today;
      // Un proiect intră în index cât e deschis; după termen rămâne, marcat închis, dar nu-l mai adăugăm (decât cu --inchise).
      const nou = !bySlug.has(slug);
      if (!deschis && nou && !CLOSED_DAYS) continue;
      // edu.ro rărește uneori primul cuvânt („O r d i n pentru…”): literele rărite le lipim la loc.
      const titlu = it.titlu
        .replace(/\s*-->\s*$/, '')
        .replace(/(?<!\p{L})(?:\p{L} ){2,}\p{L}(?!\p{L})/gu, (m) => m.replace(/ /g, ''))
        .trim();
      const entry = {
        slug,
        sursa: src.id,
        institutie: src.institutie,
        titlu,
        tip: bySlug.get(slug)?.tip ?? 'altul',
        publicat: it.publicat,
        termen,
        termenRegula,
        ...(termenEstimat && { termenEstimat }),
        ...(termenPrudent && { termenPrudent }),
        deschis,
        ...(publicatCa && { publicatCa }),
        pagina: it.pagina,
        ...(it.email && { email: it.email }),
        documente: it.documente.map(({ eticheta, url }) => ({ eticheta, url })),
      };
      if (deschis) open++;
      if (deschis || nou) {
        const dir = path.join(TEXT_DIR, slug);
        fs.rmSync(dir, { recursive: true, force: true });
        const textMeta = {};
        const names = textNames(it.documente);
        for (const [i, doc] of it.documente.entries()) {
          try {
            Object.assign(entry.documente[i], await readDocument(doc, names[i], dir, textMeta));
          } catch (err) {
            Object.assign(entry.documente[i], { stare: 'eroare', motiv: err.message.slice(0, 200) });
          }
        }
        if (Object.keys(textMeta).length) writeFileAtomic(path.join(dir, '_meta.json'), `${JSON.stringify(textMeta, null, 2)}\n`);
        const main = entry.documente.find((d) => d.text === 'forma_initiatorului');
        entry.tip = actType(titlu, `${it.key} ${it.documente.map((d) => d.url).join(' ')}`, main && draftText(slug, /^forma_initiatorului\.txt$/));
        console.log(`   ${main ? '📄' : '⚠️ '} ${slug} ${entry.tip}, până la ${termen}: ${titlu.slice(0, 90)}${main ? '' : ' (fără textul proiectului)'}`);
      } else {
        entry.documente = bySlug.get(slug).documente;
      }
      bySlug.set(slug, entry);
    }
    surse[src.id] = { institutie: src.institutie, url: src.url, stare: 'ok', deschise: open, verificat: new Date().toISOString() };
    console.log(`🏛️ ${src.institutie}: ${open} proiecte deschise`);
  }
  await writeIndex(surse, [...bySlug.values()]);
}

/** Scrie indexul: întâi caută proiectele deja publicate, apoi trec și termenele surselor necitite azi. */
async function writeIndex(surse, proiecte) {
  await findPublished(proiecte);
  for (const p of proiecte) p.deschis = !p.publicatCa && p.termen >= today;
  proiecte.sort((a, b) => Number(b.deschis) - Number(a.deschis) || a.termen.localeCompare(b.termen) || a.slug.localeCompare(b.slug));
  fs.mkdirSync(OUT_DIR, { recursive: true });
  writeFileAtomic(INDEX_FILE, `${JSON.stringify({ actualizat: new Date().toISOString(), surse, proiecte }, null, 2)}\n`);
  console.log(`✅ ${proiecte.filter((p) => p.deschis).length} proiecte deschise în data/guvern/index.json (${requests} cereri)`);
}

// ─── Proiectele deja publicate ───────────────────────────────────────────────────────────────────────────────────

/** Textul proiectului, cu tot cu anexe (sau doar fișierele care se potrivesc cu `files`). */
function draftText(slug, files = /^(forma_initiatorului|anexa_[\d_]+)\.txt$/) {
  const dir = path.join(TEXT_DIR, slug);
  if (!fs.existsSync(dir)) return '';
  return fs.readdirSync(dir).filter((f) => files.test(f)).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
}

/** Prima pagină din textul unui act din biblioteca noastră: ajunge ca să-l recunoaștem și nu se mai schimbă. */
async function actText(slug) {
  const { units } = JSON.parse(await get(`${ACTE_API}/acte/${slug}/text`));
  if (!units?.length) throw new Error(`${slug}: fără text în bibliotecă`);
  return units.map((u) => u.text).join('\n');
}

/**
 * Pune `publicatCa` pe proiectele care au apărut în Monitorul Oficial. Când textul nu arată limpede un singur act, sau nu-l
 * putem citi, proiectul rămâne cum e și îl căutăm din nou la rularea următoare.
 */
async function findPublished(proiecte) {
  const lib = await readActeExport((a) => ACT_KINDS.has(a.kind) && a.has_text && (a.mo?.date ?? '') >= addDays(today, -540));
  if (!lib) return console.log('⚠️  exportul bibliotecii nu e pe disc: nu știm ce proiecte au fost publicate');
  for (const p of proiecte.filter((x) => !x.publicatCa)) {
    const acts = candidates(p, lib.acts);
    if (!acts.length) continue;
    try {
      const draft = draftText(p.slug);
      const scored = [];
      for (const act of acts) {
        const similar = [];
        for (const s of siblings(act, lib.acts)) similar.push(await actText(s.slug));
        scored.push({ act, share: textShare(draft, await actText(act.slug), similar) });
      }
      const found = matchOf(scored);
      console.log(`   ${found ? '📜' : '❔'} ${p.slug}: ${scored.map((x) => `${x.act.slug} ${x.share.toFixed(2)}`).join(', ')}`);
      if (!found) continue;
      const { slug, number, year, act_date, issuers, mo } = found.act;
      p.publicatCa = { slug, numar: number, an: year, data: act_date, emitent: issuers[0], mo: { numar: mo.number, bis: Boolean(mo.bis), data: mo.date }, potrivire: Number(found.share.toFixed(2)) };
    } catch (err) {
      console.log(`⚠️  ${p.slug}: actul publicat: ${err.message}`);
    }
  }
}

async function published() {
  const { surse, proiecte } = readIndex();
  await writeIndex(surse, proiecte);
}

(process.argv.includes('--publicate') ? published : main)().catch((err) => {
  console.error(err);
  process.exit(1);
});
