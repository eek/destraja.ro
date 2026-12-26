// Textul din PDF-urile Senatului. Toate sunt scanări (Epson Scan, OmniPage, Xerox), iar stratul de text pus de scaner
// nu e de încredere („institu~iile”, „destina!iei”), așa că recitim mereu imaginea paginii:
//   1. MinerU 4 (tier „standard”, cu modelul MinerU2.5-Pro de 1,2 miliarde de parametri, local și offline) citește tot
//      PDF-ul și păstrează structura: titluri, paragrafe, tabele, note. Antetele, subsolurile, numerele de pagină,
//      ștampilele și imaginile nu intră în text.
//   2. Tesseract în română (ocrmypdf) citește aceleași pagini și verifică fiecare pagină a lui MinerU. Când MinerU
//      intră în buclă („de la Partei de la Partei …”), sare peste rânduri de text sau pierde mai mult de 15% din
//      cuvintele citite de Tesseract (mai puțin pe paginile cu grafice), pagina aceea vine de la Tesseract, iar
//      jurnalul o spune. Pe paginile păstrate, Tesseract pune la loc ș, ț și ă pe care MinerU le-a scăpat.
//   3. În modul rapid (`fast`, la recuperarea proiectelor de la Cameră), expunerile de motive și ordonanțele le citește
//      Apple Vision (scripts/vision-ocr.swift, pe Neural Engine, ~0,3 s pe pagină față de 7–13 s la MinerU), iar din
//      fiecare PDF citim doar primele pagini. Modelele primesc doar începutul lor, unde câteva litere greșite nu schimbă
//      sensul. Ce s-a citit așa e recitit întreg, cu MinerU, la următoarea rulare fără `fast` (scripts/straja-texts.mjs).
// Fără MinerU (scripts/install-ocr.sh) citim doar cu Tesseract; fără ocrmypdf rămânem la stratul de text al PDF-ului.
// Pentru fiecare PDF scriem <nume>.md (Markdown, afișat pe pagina proiectului) și <nume>.txt (text simplu, pentru
// analizele modelelor și verificarea citatelor), iar _meta.json spune cum a fost citit fiecare.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { writeFileAtomic } from './atomic.mjs';

const OCR_HOME = process.env.LASTRAJA_OCR_HOME || path.join(os.homedir(), '.local', 'share', 'lastraja-ocr');
const MINERU_BIN = process.env.MINERU_BIN || path.join(OCR_HOME, 'venv', 'bin', 'mineru-kit');
// Limbile Tesseract stau într-un folder al nostru: cele din Cellar-ul Homebrew dispar la `brew upgrade tesseract`.
const OWN_TESSDATA = path.join(OCR_HOME, 'tessdata');
const MINERU_ARGS = ['--tier', 'standard', '--ocr-mode', 'ocr'];
const MINERU_ENV = { ...process.env, MINERU_MODEL_SOURCE: 'local', HF_HUB_OFFLINE: '1' };
const VISION_BIN = process.env.VISION_OCR_BIN || path.join(OCR_HOME, 'bin', 'vision-ocr');
// Documentele citite cu Apple Vision în modul rapid, când îl avem (vezi mai sus).
const VISION_DOCS = new Set(['expunere_motive', 'forma_ordonanta']);
// Cât așteptăm MinerU la un document: ~7 s pe pagină pe un Mac liber, vreo 10 când lucrează și altele, plus încărcarea
// modelelor. Limita e de două-trei ori peste: 3 minute și 20 s pe pagină (5 minute la 6 pagini, 13 la 30). Cu 10 minute
// și un minut pe pagină, un document de 6 pagini la care MinerU s-a blocat a ținut pasul „Avize” 40 de minute (10
// noiembrie 2026). `maxMs` e plafonul apelantului, pentru pașii cu timp puțin.
// Limita prinde un program blocat, nu un document greu: în jurnalele până la 24 decembrie 2026 (1.387 de porniri) MinerU
// s-a oprit de 37 de ori, cele mai multe la documente de 1–3 pagini, iar la rulările cu mai multe documente mereu la
// primul; de cele patru ori când a fost repornit pe loc a citit același document în 9–15 secunde. De aceea îl repornim o
// dată, cu limita dublă, și abia a doua oprire la rând lasă documentul lui Tesseract.
const mineruTimeout = (pages, maxMs = Infinity, attempt = 1) => Math.min(maxMs, attempt * (3 * 60_000 + 20_000 * Math.max(1, pages)));
const MINERU_ATTEMPTS = 2;
// Un document la care MinerU s-a oprit de două ori la rând e reluat a doua zi, apoi după 7 zile, apoi la câte 28
// (stoppedTexts). Evidența ține de conținutul PDF-ului și de versiunea uneltei: un fișier schimbat sau un MinerU nou îl
// iau de la capăt.
const MINERU_RETRY_DAYS = [1, 7, 28];
// Câte pagini dăm odată lui MinerU (o rulare ține 4–9 GB de RAM, în funcție de numărul de pagini).
const BATCH_PAGES = 80;
// În modul rapid, câte pagini citim cu OCR dintr-un PDF. Modelele primesc ~14.000 de caractere din formă și 10.000 din
// expunere (câteva pagini), iar o anexă scanată de 262 de pagini ținea MinerU ocupat ore întregi.
const FAST_MAX_PAGES = 40;
// Din expunerea de motive și din ordonanța aprobată modelele primesc doar începutul (10.000, respectiv 9.000 de
// caractere, 3–4 pagini); după primele pagini vin de obicei listele de semnături și anexele.
const FAST_SHORT_DOCS = { expunere_motive: 12, forma_ordonanta: 12 };
const ocrPageLimit = (pdfPath, fast) => (fast ? (FAST_SHORT_DOCS[textName(pdfPath)] ?? FAST_MAX_PAGES) : Infinity);
// Nota pusă la sfârșitul unui document citit doar în parte (vezi withCut).
const CUT_NOTE = /\[Documentul are \d+ (?:de )?pagini; am citit primele \d+\.\]\s*$/;
// „13 pagini”, dar „40 de pagini”.
const pagesRo = (n) => (n % 100 >= 1 && n % 100 <= 19 ? `${n} pagini` : `${n} de pagini`);
// Câte rulări MinerU merg odată pe mașină, din toate procesele: fiecare ține câteva nuclee și 4–9 GB de RAM.
const MINERU_SLOTS = 3;
const SLOTS_DIR = path.join(OCR_HOME, 'mineru-slots');

// Verificarea pe pagină. O buclă e aceeași secvență repetată de cel puțin 7 ori la rând.
const LOOP = /((?=\S*\p{L})\S.{2,60}?)(?:\s+\1){6,}/u;
const MIN_COVERAGE = 0.85;

// ─── nume și text ────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Fișierul .txt al unui PDF: tipurile unice își păstrează numele, avizele primesc emitentul (aviz_ES, aviz_LG). Numărul
 * proiectului din față cade, fie el B sau L: după numărul L Senatul ține același aviz ca 26L622ES.PDF, nu 26b523ES.PDF.
 */
export function textName(pdfFile) {
  const base = path.basename(pdfFile).replace(/\.pdf$/i, '');
  const [type, ...rest] = base.split('_');
  if (/^(forma|expunere|adresa)$/.test(type)) return base.replace(/_[^_]+$/, '');
  const code = rest.join('_').replace(/^\d{2}[bl]\d+/i, '') || rest.join('_');
  return `${type}_${code}`;
}

/**
 * Scoate din folder copiile vechi ale documentelor care sunt și în `current` (fișierele din fișa de azi) sub alt nume.
 * Întoarce numele textelor de recitit: cele la care fișierul nou nu e același cu cel vechi (Senatul rescanează avizele
 * când proiectul primește numărul L). O copie veche rămâne cât timp cea nouă nu e descărcată.
 */
export function dropSuperseded(pdfDir, current) {
  const now = new Map(current.map((f) => [textName(f), f]));
  const reread = [];
  for (const f of fs.existsSync(pdfDir) ? fs.readdirSync(pdfDir) : []) {
    if (!/\.pdf$/i.test(f) || current.includes(f)) continue;
    const kept = now.get(textName(f));
    if (!kept || !fs.existsSync(path.join(pdfDir, kept))) continue;
    if (!fs.readFileSync(path.join(pdfDir, f)).equals(fs.readFileSync(path.join(pdfDir, kept)))) reread.push(textName(f));
    fs.rmSync(path.join(pdfDir, f));
  }
  return reread;
}

/** Diacriticele cu sedilă devin cu virgulă (ş → ș, ţ → ț). */
const commaBelow = (s) => s.replace(/ş/g, 'ș').replace(/Ş/g, 'Ș').replace(/ţ/g, 'ț').replace(/Ţ/g, 'Ț');

/** Diacriticele cu sedilă devin cu virgulă, iar spațiile multiple din scanări dispar. */
export function normalizeRo(text) {
  return commaBelow(text.normalize('NFC'))
    .replace(/\r\n?/g, '\n')
    .replace(/\f/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Textul unui fragment: NFC, ș/ț cu virgulă, ghilimelele românești închise corect („…“ → „…”). */
const clean = (s) => commaBelow(s.normalize('NFC')).replace(/\u00a0/g, ' ');
const closeQuotes = (s) => s.replace(/„([^„“”\n]*)“/g, '„$1”');

/** Forma de comparat: fără diacritice, litere mici, doar litere și cifre. */
function plain(s) {
  return s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// ─── Markdown ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Caracterele care ar schimba sensul în Markdown sunt scăpate; textul afișat rămâne cel din document. */
// Parantezele drepte („[art. 31 alin. (1)]”, dese în texte juridice) rămân așa cum sunt, cu excepția celor care ar
// forma un link, o referință sau o notă Markdown („](”, „][”, „]:”, „[^”).
const escInline = (s) =>
  s
    .replace(/[\\`*_~<]/g, '\\$&')
    .replace(/\](?=[([:])/g, '\\]')
    .replace(/\[(?=\^)/g, '\\[')
    .replace(/&(?=#?[a-z0-9]+;)/gi, '\\&');
/** „1. Text” sau „- text” la început de paragraf ar deveni listă, „# ” titlu, „> ” citat: păstrăm textul așa cum e. */
const escStart = (md) => md.replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2').replace(/^([#>+=-])/, '\\$1');
const escHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', ' ': ' ', '*': '*' };
const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' };
const toSup = (s) => ([...s].every((c) => c in SUP) ? [...s].map((c) => SUP[c]).join('') : s);

/** MinerU scrie trimiterile la note ca LaTeX („^{132}”); le facem cifre superioare, restul rămâne text. */
function latexToText(tex) {
  return tex
    .replace(/\\[ ,;:!]/g, ' ')
    .replace(/\^\{([^{}]*)\}|\^(\d)/g, (_, a, b) => toSup((a ?? b).trim()))
    .replace(/_\{(\d+)\}|_(\d)/g, (_, a, b) => [...(a ?? b)].map((c) => SUB[c]).join(''))
    .replace(/\\(?:mathrm|text|textbf|mathbf|operatorname)\s*/g, '')
    .replace(/\\([%&$#_{}])/g, '$1')
    .replace(/[{}]/g, '');
}

/** Fragmentele unui bloc MinerU → text simplu și Markdown (aldin, cursiv, indici). */
function inline(spans) {
  let text = '';
  let md = '';
  for (const s of spans ?? []) {
    if (!s || typeof s !== 'object') continue;
    if (s.type === 'hyperlink') {
      const r = inline(s.content);
      text += r.text;
      md += r.md;
      continue;
    }
    let t = clean(String(s.content ?? ''));
    if (s.type === 'equation_inline') t = latexToText(t);
    if (!t) continue;
    const styles = s.styles ?? [];
    if (styles.includes('superscript')) t = toSup(t.trim());
    text += t;
    let m = escInline(t);
    const mark = styles.includes('bold') ? '**' : styles.includes('italic') || styles.includes('emphasis') ? '*' : '';
    if (mark && m.trim()) {
      const [, lead, core, trail] = m.match(/^(\s*)([\s\S]*?)(\s*)$/);
      m = `${lead}${mark}${core}${mark}${trail}`;
    }
    md += m;
  }
  return { text, md };
}

const oneLine = (s) => s.replace(/\s+/g, ' ').trim();

/** O notă de subsol începe cu numărul ei („132 Curtea…”, „¹³² Curtea…”). */
const NOTE_START = /^\s*(?:\d{1,3}|[⁰¹²³⁴⁵⁶⁷⁸⁹]{1,4})\s+\S/u;

/** Un bloc de text MinerU, pe rânduri (MinerU pune rareori \n, mai ales între notele de subsol). */
function textLines(spans) {
  const { text, md } = inline(spans);
  const t = text.split('\n');
  const m = md.split('\n');
  if (t.length !== m.length) return [{ text: oneLine(text), md: oneLine(md) }];
  return t.map((line, i) => ({ text: line, md: m[i] })).filter((l) => l.text.trim());
}

/**
 * Rândurile rupte de lățimea paginii se lipesc la loc. În note (`notes`), un rând care începe cu un număr e o notă nouă.
 */
function joinLines(lines, { notes = false } = {}) {
  const out = [];
  for (const l of lines) {
    const prev = out.at(-1);
    if (prev && !(notes && NOTE_START.test(l.text))) {
      const glue = /\p{L}-$/u.test(prev.text.trimEnd()) ? '' : ' ';
      prev.text = prev.text.trimEnd() + glue + l.text.trimStart();
      prev.md = prev.md.trimEnd() + glue + l.md.trimStart();
    } else out.push({ ...l });
  }
  return out.map((l) => ({ text: closeQuotes(oneLine(l.text)), md: closeQuotes(oneLine(l.md)) })).filter((l) => l.text);
}

// ─── tabele ──────────────────────────────────────────────────────────────────────────────────────────────────────

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…' };
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITY[e.toLowerCase()] ?? m,
  );

/** Tabelul HTML dat de MinerU → rânduri de celule cu text simplu. Imaginile (base64) și orice alt marcaj dispar. */
export function parseHtmlTable(html) {
  const rows = [];
  let row = null;
  let cell = null;
  let inHead = false;
  const span = (attrs, name) => Math.max(1, Math.min(50, parseInt(attrs.match(new RegExp(`${name}\\s*=\\s*["']?(\\d+)`, 'i'))?.[1] ?? '1', 10) || 1));
  // Formulele din celule (<eq>^{1}</eq>) devin text înainte de rest.
  const source = String(html).replace(/<eq>([\s\S]*?)<\/eq>/gi, (_, t) => escHtml(latexToText(decode(t))));
  for (const m of source.matchAll(/<!--[\s\S]*?-->|<(\/?)([a-z][a-z0-9]*)\b([^>]*)>|([^<]+)|</gi)) {
    if (m[0].startsWith('<!--')) continue;
    if (m[4] !== undefined || m[0] === '<') {
      if (cell) cell.text += m[4] ?? '<';
      continue;
    }
    const [, close, rawTag, attrs] = m;
    const tag = rawTag.toLowerCase();
    if (tag === 'thead') inHead = !close;
    else if (tag === 'tr') {
      cell = null;
      row = close ? null : { head: inHead, cells: [] };
      if (row) rows.push(row);
    } else if (tag === 'td' || tag === 'th') {
      if (close) cell = null;
      else {
        if (!row) rows.push((row = { head: inHead, cells: [] }));
        cell = { text: '', head: tag === 'th' || inHead, colspan: span(attrs, 'colspan'), rowspan: span(attrs, 'rowspan') };
        row.cells.push(cell);
      }
    } else if (/^(br|p|div|li)$/.test(tag) && cell) cell.text += ' ';
  }
  for (const r of rows) for (const c of r.cells) c.text = closeQuotes(oneLine(clean(decode(c.text))));
  // Rândurile goale cad, dar nu când o celulă unită pe verticală ar ajunge să acopere alt rând.
  if (rows.some((r) => r.cells.some((c) => c.rowspan > 1))) return rows.some((r) => r.cells.some((c) => c.text)) ? rows : [];
  return rows.filter((r) => r.cells.length && r.cells.some((c) => c.text));
}

const isSimple = (rows) => rows.length > 1 && rows.every((r) => r.cells.every((c) => c.colspan === 1 && c.rowspan === 1));

/** Tabel simplu → GFM; cu celule unite → HTML curat, doar table/thead/tbody/tr/th/td cu colspan/rowspan. */
function tableToMd(rows) {
  if (isSimple(rows)) {
    const width = Math.max(...rows.map((r) => r.cells.length));
    const cells = (r) => [...r.cells.map((c) => escInline(c.text).replace(/\|/g, '\\|')), ...Array(width - r.cells.length).fill('')];
    const line = (cs) => `| ${cs.join(' | ')} |`;
    return [line(cells(rows[0])), line(Array(width).fill('---')), ...rows.slice(1).map((r) => line(cells(r)))].join('\n');
  }
  const head = [];
  let i = 0;
  while (i < rows.length - 1 && rows[i].head) head.push(rows[i++]);
  const tr = (r) =>
    '<tr>' +
    r.cells
      .map((c) => {
        const tag = c.head ? 'th' : 'td';
        const attrs = (c.colspan > 1 ? ` colspan="${c.colspan}"` : '') + (c.rowspan > 1 ? ` rowspan="${c.rowspan}"` : '');
        return `<${tag}${attrs}>${escHtml(c.text)}</${tag}>`;
      })
      .join('') +
    '</tr>';
  return ['<table>', ...(head.length ? ['<thead>', ...head.map(tr), '</thead>'] : []), '<tbody>', ...rows.slice(i).map(tr), '</tbody>', '</table>'].join('\n');
}

const tableToText = (rows) => rows.map((r) => r.cells.map((c) => c.text).filter(Boolean).join(' | ')).filter(Boolean).join('\n');

// ─── paginile MinerU ─────────────────────────────────────────────────────────────────────────────────────────────

// Blocurile documentului: { kind: 'h', level, text, md } | { kind: 'p', text, md, note?, lead? } | { kind: 'table', rows }.
const AUX = new Set(['header', 'footer', 'page_number', 'aside_text']);

/**
 * O pagină MinerU → blocurile ei, plus `ref` (tot textul citit pe pagină, inclusiv antete și subsoluri, pentru
 * comparația cu Tesseract) și `prose` (textul paragrafelor, pentru căutarea buclelor).
 */
export function pageBlocks(page) {
  const blocks = [];
  const ref = [];
  const para = (spans, { note = false, cont = false } = {}) => {
    const lines = textLines(spans);
    ref.push(lines.map((l) => l.text).join(' '));
    // Într-o notă, primul rând urmat de alte rânduri poate fi un rest dublat al blocului de dinainte (vezi dropEcho).
    const lead = note && lines.length > 1 ? { text: closeQuotes(oneLine(lines[0].text)), md: closeQuotes(oneLine(lines[0].md)) } : null;
    joinLines(lines, { notes: note }).forEach((l, i) => blocks.push({ kind: 'p', ...l, note, cont: cont && i === 0, lead: i === 0 ? lead : null }));
  };
  const visit = (b, cont = false) => {
    if (!b || typeof b !== 'object') return;
    const kids = Array.isArray(b.content) ? b.content : [];
    switch (b.type) {
      case 'doc_title':
      case 'paragraph_title': {
        const r = inline(b.content);
        const text = closeQuotes(oneLine(r.text));
        ref.push(text);
        if (text) blocks.push({ kind: 'h', level: b.type === 'doc_title' ? 1 : Math.min(6, Math.max(2, b.level ?? 2)), text, md: closeQuotes(oneLine(r.md)) });
        return;
      }
      case 'text':
      case 'ref_text':
        return para(b.content, { cont: cont || !!b.continues_prev, note: b.type === 'ref_text' });
      case 'page_footnote':
        return para(b.content, { note: true });
      case 'list':
        return kids.forEach((k, i) => visit(k, i === 0 && !!b.continues_prev));
      case 'index':
        return kids.forEach((k) => visit(k));
      case 'table':
        for (const k of kids) {
          if (k.type === 'table_body') {
            const rows = parseHtmlTable(k.content ?? '');
            ref.push(tableToText(rows));
            if (rows.length === 1 && rows[0].cells.length === 1) blocks.push({ kind: 'p', text: rows[0].cells[0].text, md: escInline(rows[0].cells[0].text) });
            else if (rows.length) blocks.push({ kind: 'table', rows, cont: !!b.continues_prev });
          } else para(k.content);
        }
        return;
      case 'image':
      case 'chart':
      case 'code':
        // Imaginea, graficul, ștampila nu intră în text; legenda și sursa lor, da.
        for (const k of kids) {
          if (/_(caption|footnote)$/.test(k.type)) para(k.content);
          else if (k.type === 'code_body' || k.type === 'algorithm_body') para(typeof k.content === 'string' ? [{ type: 'text', content: k.content }] : k.content);
          else if (typeof k.content === 'string' && k.content.trim()) ref.push(k.content);
        }
        return;
      case 'equation':
        if (typeof b.content === 'string' && b.content.trim()) para([{ type: 'text', content: latexToText(b.content) }]);
        return;
      default:
        if (AUX.has(b.type)) {
          ref.push(inline(b.content).text);
          return;
        }
        if (kids.length && kids.every((k) => typeof k?.content === 'string' && !k.bbox)) para(kids);
    }
  };
  for (const b of page?.blocks ?? []) visit(b);
  const prose = blocks.filter((b) => b.kind !== 'table').map((b) => b.text).join('\n');
  return { blocks, ref: ref.join('\n'), prose, figures: figureShare(page) };
}

/** Paragrafele unei pagini citite de Tesseract (rândurile tipărite se lipesc; numerele de pagină dispar). */
export function tesseractBlocks(pageText) {
  const PAGE_NO = /^(?:[-–—\s]*\d{1,3}[-–—\s]*|pag(?:ina|\.)?\s*\d+(?:\s*(?:din|\/)\s*\d+)?)$/i;
  return normalizeRo(pageText)
    .split(/\n{2,}/)
    .flatMap((p) => joinLines(p.split('\n').map((t) => ({ text: t, md: escInline(t) })).filter((l) => l.text.trim())))
    .filter((l) => !PAGE_NO.test(l.text))
    .map((l) => ({ kind: 'p', text: l.text, md: l.md }));
}

// ─── diacriticele ────────────────────────────────────────────────────────────────────────────────────────────────

const RO_MARKED = { ă: 'a', â: 'a', î: 'i', ș: 's', ț: 't' };
const bare = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFC');
/** O literă cu un semn diacritic care nu e românesc (ç, ã, é, ñ…). */
const foreignMark = (w) => [...w.toLowerCase()].some((c) => !(c in RO_MARKED) && bare(c) !== c);
// Doar ș, ț și ă: pe acestea le scapă MinerU, iar î și â le citește mai bine decât Tesseract („introduce”, nu „întroduce”).
const REPAIRABLE = new Set(['ș', 'ț', 'ă']);
/** `to` se obține din `from` doar adăugând ș, ț sau ă, fără să scoată sau să schimbe alte litere. */
function onlyAdds(from, to) {
  const a = [...from.toLowerCase()];
  const b = [...to.toLowerCase()];
  if (a.length !== b.length) return false;
  let added = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    if (!REPAIRABLE.has(b[i]) || bare(a[i]) !== RO_MARKED[b[i]]) return false;
    if (a[i] in RO_MARKED) return false;
    added++;
  }
  return added > 0;
}
const sameCase = (model, w) => (model === model.toUpperCase() && model.length > 1 ? w.toUpperCase() : model[0] === model[0].toUpperCase() ? w[0].toUpperCase() + w.slice(1) : w);

/**
 * MinerU scapă uneori diacriticele („sanctiune”, „obiectiile”) sau pune unele străine („infraçțiune”), pe când
 * Tesseract în română nu le scapă aproape niciodată. Un cuvânt MinerU de cel puțin 5 litere ia forma citită de
 * Tesseract pe aceeași pagină când cele două diferă doar prin diacritice, Tesseract are în plus doar ș/ț/ă și nu
 * a citit nicăieri pe pagină cuvântul la fel ca MinerU. Pe paginile de test ale comparației OCR, WER-ul lui MinerU
 * a scăzut astfel de la 0,82% la 0,50%, iar diacriticele corecte au urcat de la 98,9% la 99,8%.
 * Întoarce o funcție care corectează un text (se aplică la fel pe text și pe Markdown).
 */
export function diacriticFixer(tessText) {
  const forms = new Map();
  for (const w of normalizeRo(tessText ?? '').match(/\p{L}+/gu) ?? []) {
    if (w.length < 5) continue;
    const key = bare(w).toLowerCase();
    const m = forms.get(key) ?? new Map();
    m.set(w.toLowerCase(), (m.get(w.toLowerCase()) ?? 0) + 1);
    forms.set(key, m);
  }
  const fix = (w) => {
    if (w.length < 5) return w;
    const m = forms.get(bare(w).toLowerCase());
    if (!m || m.has(w.toLowerCase())) return w;
    const [best] = [...m.entries()].sort((x, y) => y[1] - x[1])[0];
    if (foreignMark(best)) return w;
    if (onlyAdds(w, best) || (foreignMark(w) && bare(w).toLowerCase() === bare(best))) return sameCase(w, best);
    return w;
  };
  return (s) => s.replace(/\p{L}+/gu, fix);
}

// ─── verificarea cu Tesseract ────────────────────────────────────────────────────────────────────────────────────

/** Distanța de editare minimă dintre `needle` și orice bucată din `hay` (aliniere semi-globală). */
function fuzzyDistance(needle, hay) {
  const m = needle.length;
  let prev = new Int32Array(m + 1);
  let cur = new Int32Array(m + 1);
  for (let i = 0; i <= m; i++) prev[i] = i;
  let best = m;
  for (let j = 1; j <= hay.length; j++) {
    cur[0] = 0;
    const h = hay.charCodeAt(j - 1);
    for (let i = 1; i <= m; i++) {
      const sub = prev[i - 1] + (needle.charCodeAt(i - 1) === h ? 0 : 1);
      const del = prev[i] + 1;
      const ins = cur[i - 1] + 1;
      cur[i] = sub < del ? (sub < ins ? sub : ins) : del < ins ? del : ins;
    }
    if (cur[m] < best) best = cur[m];
    [prev, cur] = [cur, prev];
  }
  return best;
}

/** Un cuvânt „adevărat” al lui Tesseract: litere obișnuite, nu gunoiul din ștampile, steme și grafice („QRib”, „Apl6l”). */
const REAL_WORD = /^(?:\p{Ll}{3,}|\p{Lu}\p{Ll}{2,}|\p{Lu}{3,})$/u;
const strip = (w) => w.replace(/^[„"“”'(«[]+|[”"“',.;:!?)»\]]+$/g, '');
const deletions = (w) => Array.from(w, (_, i) => w.slice(0, i) + w.slice(i + 1));

/**
 * Cât din textul citit de Tesseract pe o pagină se regăsește la MinerU, ca număr de cuvinte și fără să conteze
 * ordinea (Tesseract amestecă rândurile când pagina are două coloane sau legende alăturate). Un cuvânt cu o
 * singură literă diferită contează ca regăsit: e de obicei o greșeală de recunoaștere a unuia dintre ei.
 * `vocab` (cuvintele citite de MinerU în tot documentul) lasă deoparte ce Tesseract „citește” din semnături și
 * scris de mână („Mocteavr”, „olliruitar”): un paragraf sărit are cuvinte care apar și în restul documentului.
 */
export function wordCoverage(tessText, mineruText, vocab = null) {
  const realWords = (line) =>
    line
      .split(/[\s\-–—/]+/)
      .map(strip)
      .filter((w) => REAL_WORD.test(w))
      .map(plain)
      .filter((w) => w.length >= 3 && (!vocab || vocab.has(w)));
  const tessLines = normalizeRo(tessText).split('\n');
  const words = tessLines.flatMap((line, i) => realWords(line).map((w) => ({ w, line: i })));
  if (words.length < 15) return null;
  const bag = new Map();
  for (const w of plain(mineruText).split(' ')) if (w) bag.set(w, (bag.get(w) ?? 0) + 1);
  const near = new Map();
  for (const w of bag.keys()) if (w.length >= 4) for (const d of deletions(w)) near.set(d, [...(near.get(d) ?? []), w]);
  const fuzzy = (w) =>
    w.length >= 5 && ((near.get(w) ?? []).some((x) => x !== w) || deletions(w).some((d) => (d !== w && bag.has(d)) || (near.get(d) ?? []).some((x) => x !== w)));
  // Rândurile de text continuu (cel puțin 6 cuvinte, dintre care 4 adevărate) din care MinerU nu are aproape nicio
  // pereche de cuvinte alăturate: un paragraf sărit. Perechile sunt mult mai rare decât cuvintele luate separat.
  const own = plain(mineruText).split(' ');
  const pairs = new Set(own.slice(1).map((w, i) => `${own[i]} ${w}`));
  const lost = [];
  tessLines.forEach((line, i) => {
    const ws = plain(line).split(' ').filter(Boolean);
    if (ws.length < 6 || realWords(line).length < 4) return;
    const found = ws.slice(1).filter((w, j) => pairs.has(`${ws[j]} ${w}`)).length;
    if (found < 0.4 * (ws.length - 1)) lost.push(i);
  });
  const missing = [];
  const missingAt = [];
  for (const { w, line } of words) {
    const c = bag.get(w);
    if (c) bag.set(w, c - 1);
    else if (!fuzzy(w)) {
      missing.push(w);
      missingAt.push(line);
    }
  }
  // `missingAt` și `lost` sunt rândurile lui Tesseract (după normalizeRo) ale cuvintelor lipsă și ale rândurilor sărite.
  return { coverage: 1 - missing.length / words.length, words: words.length, missing, lostLines: lost.length, missingAt, lost, lines: tessLines };
}

/** Cât din conținutul paginii e grafic sau imagine pentru MinerU: textul de acolo (titluri, etichete, axe) nu îl transcrie. */
function figureShare(page) {
  let figures = 0;
  let all = 0;
  for (const b of page?.blocks ?? []) {
    if (AUX.has(b.type) || !Array.isArray(b.bbox)) continue;
    const area = Math.max(0, b.bbox[2] - b.bbox[0]) * Math.max(0, b.bbox[3] - b.bbox[1]);
    all += area;
    if (b.type === 'chart' || b.type === 'image') figures += area;
  }
  return all ? Math.min(1, figures / all) : 0;
}

// Antetul unui tabel de semnături: o coloană a semnăturii și una a numelor („Numele și prenumele”, „Deputat/Senator”,
// „Parlamentar”), după plain().
const SIG_HEAD = /semnatur/;
const NAME_HEAD = /\bnume|deputat|senator|parlamentar\b/;
// Câte rânduri de deasupra unui tabel de semnături se pot lua de la Tesseract (titlul tabelului are 1–4).
const MAX_RESCUED = 4;

/** Primul tabel de semnături al paginii MinerU: indicele blocului, numărul de rânduri, cuvintele antetului și ale tabelului. */
function signatureTable(blocks) {
  const words = (s) => plain(s).split(' ').filter((w) => w.length >= 3 && /\p{L}/u.test(w));
  for (let at = 0; at < blocks.length; at++) {
    if (blocks[at].kind !== 'table') continue;
    for (const row of blocks[at].rows.slice(0, 2)) {
      const cells = row.cells.map((c) => plain(c.text));
      if (cells.some((c) => SIG_HEAD.test(c)) && cells.some((c) => NAME_HEAD.test(c))) {
        const { rows } = blocks[at];
        return { at, rows: rows.length, head: new Set(words(cells.join(' '))), all: new Set(words(tableToText(rows))) };
      }
    }
  }
  return null;
}

/**
 * Un rând Tesseract fără gunoiul de la capete (puncte de scanare, litere răzlețe): de la primul la ultimul cuvânt
 * adevărat sau cunoscut din document („în”).
 */
function tidyLine(line, vocab) {
  const ws = line.split(/\s+/).filter(Boolean);
  const real = (w) => REAL_WORD.test(strip(w)) || (/^\p{L}{2,}$/u.test(strip(w)) && !!vocab?.has(plain(w)));
  let a = ws.findIndex(real);
  if (a < 0) return '';
  let b = ws.findLastIndex(real);
  // Numărul unui act de la capătul rândului („Legii 18/1991”, „360/2023 privind…”) rămâne.
  const act = (w) => /^\d+\/\d{4}\W?$/.test(w ?? '');
  while (act(ws[a - 1])) a--;
  while (act(ws[b + 1])) b++;
  return ws
    .slice(a, b + 1)
    .join(' ')
    .replace(/\s[-–—](?:\s+[-–—])+\s/g, ' - ')
    .replace(/[,;:]+$/, '');
}

/** Rând tipărit, nu scris de mână citit de Tesseract: cel puțin două treimi din cuvintele lui apar în document. */
function typedLine(line, vocab) {
  const ws = plain(line).split(' ').filter((w) => /\p{L}/u.test(w));
  return !vocab || (ws.length > 0 && ws.filter((w) => vocab.has(w)).length >= (2 / 3) * ws.length);
}

/**
 * Pe paginile cu un tabel de semnături, MinerU lasă de obicei deoparte titlul de deasupra tabelului („Tabel
 * susținătorilor propunerii legislative…”), iar numele scrise de mână le citește altfel decât Tesseract: acoperirea
 * cuvintelor respingea tabele citite bine (B658/2026, expunerea de motive, p. 4: 35%, deși toate cele 8 nume erau
 * acolo). Începutul tabelului în textul lui Tesseract e rândul cu antetul (două cuvinte din el) sau, când Tesseract
 * nu l-a citit, primul rând cu un cuvânt din tabel. Pagina rămâne a lui MinerU dacă deasupra lipsesc cel mult
 * MAX_RESCUED rânduri tipărite, iar de acolo în jos nu lipsește niciun rând de text tipărit și nici mai multe cuvinte
 * decât un sfert din rândurile tabelului (cel puțin 3): numele de mână, citite diferit de cele două unelte, care pot
 * ajunge și deasupra (pe cele 29 de pagini de felul acesta din cache, în noiembrie 2026, lipseau cel mult 2).
 * Rândurile tipărite lipsă de deasupra se iau de la Tesseract și se pun înaintea tabelului (`text`). Altfel null:
 * verdictul obișnuit rămâne.
 */
function signaturePage(mine, cov, vocab) {
  const sig = signatureTable(mine.blocks);
  if (!sig) return null;
  const has = (set, n) => (line) => plain(line).split(' ').filter((w) => set.has(w)).length >= n;
  let start = cov.lines.findIndex(has(sig.head, 2));
  if (start < 0) start = cov.lines.findIndex(has(sig.all, 1));
  if (start < 0) return null;
  const typed = [...new Set(cov.missingAt.filter((i) => i < start))].filter((i) => typedLine(cov.lines[i], vocab));
  const scrawl = cov.missingAt.filter((i) => !typed.includes(i)).length;
  if (typed.length > MAX_RESCUED || scrawl > Math.max(3, sig.rows / 4) || cov.lost.some((i) => i >= start)) return null;
  const text = typed
    .map((i) => tidyLine(cov.lines[i], vocab))
    .filter(Boolean)
    .join(' ');
  return { at: sig.at, text };
}

/**
 * Pagina MinerU e bună dacă nu buclează, nu e mult mai lungă decât ce a citit Tesseract, nu sare peste rânduri întregi
 * de text și conține cel puțin 85% din cuvintele citite de Tesseract (proporțional mai puțin pe paginile cu grafice,
 * al căror text MinerU nu îl transcrie). Paginile cu un tabel de semnături au regula lor (signaturePage): verdictul
 * poate aduce atunci `rescued`, rândurile de pus înaintea tabelului.
 */
export function checkPage(mine, tessText, vocab = null) {
  const loop = mine.prose.match(LOOP);
  if (loop) return { ok: false, reason: `buclă („${loop[1].slice(0, 40)}” ×${Math.round(loop[0].length / (loop[1].length + 1))})` };
  if (tessText == null) return { ok: true };
  const tess = plain(tessText);
  const own = plain(mine.blocks.map((b) => (b.kind === 'table' ? tableToText(b.rows) : b.text)).join(' '));
  if (own.length > 3 * tess.length + 4000) return { ok: false, reason: `text de ${Math.round(own.length / Math.max(1, tess.length))}× mai lung decât la Tesseract` };
  const cov = wordCoverage(tessText, mine.ref, vocab);
  if (!cov) return { ok: true };
  const fail = (reason) => {
    const sig = signaturePage(mine, cov, vocab);
    if (!sig) return { ok: false, reason, coverage: cov.coverage };
    return { ok: true, coverage: cov.coverage, ...(sig.text && { rescued: { at: sig.at, text: sig.text } }), signatures: reason };
  };
  // Pe paginile cu grafice, titlurile și legendele lor (transcrise doar de Tesseract) arată și ele ca rânduri lipsă.
  if (cov.lostLines >= (mine.figures > 0.1 ? 6 : 3)) return fail(`a sărit ${cov.lostLines} rânduri de text`);
  const need = MIN_COVERAGE * (1 - mine.figures);
  if (cov.coverage < need && cov.missing.length >= 8) {
    return fail(`are doar ${Math.round(cov.coverage * 100)}% din cuvintele citite de Tesseract (lipsesc: ${cov.missing.slice(0, 6).join(', ')}…)`);
  }
  return { ok: true, coverage: cov.coverage };
}

/** Blocurile paginii MinerU cu rândurile luate de la Tesseract (verdictul lui checkPage) puse înaintea tabelului. */
function withRescued(blocks, rescued) {
  if (!rescued) return blocks;
  // `rescued`: nu se lipește de paragraful de la sfârșitul paginii de dinainte, chiar dacă începe cu literă mică.
  const line = { kind: 'p', text: rescued.text, md: escInline(rescued.text), rescued: true };
  return [...blocks.slice(0, rescued.at), line, ...blocks.slice(rescued.at)];
}

// ─── documentul ──────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Pe paginile dese de note, MinerU repetă uneori la începutul unui bloc ultimul rând al blocului de dinainte,
 * de obicei stricat („Oficial nr. 517 din 8 iulie 2016, par. 06-09.”). Rândul acela cade dacă seamănă cu finalul
 * unuia dintre ultimele două blocuri.
 */
function dropEcho(block, recent) {
  const { lead } = block;
  if (!lead || lead.text.length > 120 || !block.text.startsWith(lead.text)) return block;
  const needle = plain(lead.text);
  if (needle.length < 4) return block;
  const tail = plain(recent.slice(-2).map((b) => b.text).join(' ')).slice(-(needle.length + 160));
  const tolerance = needle.length < 12 ? 0.4 : 0.35;
  if (!tail || fuzzyDistance(needle, tail) > tolerance * needle.length) return block;
  const text = block.text.slice(lead.text.length).trim();
  if (!text) return null;
  const md = block.md.startsWith(lead.md) ? block.md.slice(lead.md.length).trim() : escInline(text);
  return { ...block, text, md, lead: null, echo: lead.text };
}

class DocBuilder {
  blocks = [];
  /** Ultimul bloc din corpul paginii (nu notă), dacă pagina lui vine de la MinerU: aici se lipește continuarea. */
  tail = null;

  addMineru(blocks) {
    let tail = this.tail;
    let first = true;
    for (let b of blocks) {
      if (b.kind === 'p') {
        b = dropEcho(b, this.blocks);
        if (!b) continue;
      }
      // Paragraful rupt de sfârșitul paginii, pe care MinerU nu l-a marcat: pagina nouă începe cu literă mică,
      // iar cea veche nu s-a terminat cu punct („…cu o durată medie a” / „arestului preventiv…”).
      const runOn = first && b.kind === 'p' && !b.note && !b.rescued && tail?.kind === 'p' && /^\p{Ll}{2,}/u.test(b.text) && !/[.:;!?”"»)]$/.test(tail.text);
      if (!b.note) first = false;
      if ((b.cont || runOn) && b.kind === 'p' && tail?.kind === 'p') {
        const glue = /\p{L}-$/u.test(tail.text) ? '' : ' ';
        tail.text += glue + b.text;
        tail.md += glue + b.md;
        continue;
      }
      if (b.cont && b.kind === 'table' && tail?.kind === 'table') {
        const same = (a, c) => a.cells.map((x) => x.text).join('|') === c.cells.map((x) => x.text).join('|');
        tail.rows.push(...(same(b.rows[0], tail.rows[0]) ? b.rows.slice(1) : b.rows));
        continue;
      }
      this.blocks.push(b);
      if (!b.note) tail = b;
    }
    this.tail = tail;
  }

  addTesseract(blocks) {
    this.blocks.push(...blocks);
    this.tail = null;
  }

  render() {
    const md = this.blocks
      .map((b) => (b.kind === 'h' ? `${'#'.repeat(b.level)} ${b.md.replace(/#+$/, '\\$&')}` : b.kind === 'table' ? tableToMd(b.rows) : escStart(b.md)))
      .join('\n\n');
    const text = this.blocks.map((b) => (b.kind === 'table' ? tableToText(b.rows) : b.text)).join('\n\n');
    return { markdown: md.trim() + '\n', text: text.trim() + '\n' };
  }
}

/** Aplică aceeași corectură de diacritice pe text, Markdown și celulele tabelelor. */
function fixBlocks(blocks, fix) {
  return blocks.map((b) =>
    b.kind === 'table'
      ? { ...b, rows: b.rows.map((r) => ({ ...r, cells: r.cells.map((c) => ({ ...c, text: fix(c.text) })) })) }
      : { ...b, text: fix(b.text), md: fix(b.md), lead: b.lead && { text: fix(b.lead.text), md: fix(b.lead.md) } },
  );
}

/** MinerU + Tesseract pagină cu pagină. `tess` poate lipsi (Tesseract indisponibil): atunci rămâne doar căutarea buclelor. */
export function assemble(mineruPages, tess, label = '') {
  const doc = new DocBuilder();
  const fallbacks = [];
  const n = mineruPages.length;
  const byPage = tess && tess.length === n ? tess : null;
  if (tess && !byPage) console.warn(`⚠️ ${label}: MinerU are ${n} pagini, Tesseract ${tess.length}; verificăm doar buclele`);
  const pages = mineruPages.map(pageBlocks);
  const vocab = new Set(plain(pages.map((p) => p.ref).join(' ')).split(' '));
  for (let i = 0; i < n; i++) {
    const page = pages[i];
    const verdict = checkPage(page, byPage ? byPage[i] : null, vocab);
    if (verdict.signatures) console.warn(`ℹ️ ${label} p. ${i + 1}: MinerU ${verdict.signatures}, dar lipsurile sunt la tabelul de semnături (titlul, numele de mână); pagina rămâne a lui MinerU${verdict.rescued ? ', cu titlul de la Tesseract' : ''}`);
    if (verdict.ok) doc.addMineru(byPage ? fixBlocks(withRescued(page.blocks, verdict.rescued), diacriticFixer(byPage[i])) : page.blocks);
    else if (byPage) {
      fallbacks.push({ page: i + 1, reason: verdict.reason });
      console.warn(`⚠️ ${label} p. ${i + 1}: MinerU ${verdict.reason}; pagina vine de la Tesseract`);
      doc.addTesseract(tesseractBlocks(byPage[i]));
    } else {
      // Fără Tesseract nu avem cu ce înlocui pagina: păstrăm o singură dată secvența repetată.
      console.warn(`⚠️ ${label} p. ${i + 1}: MinerU ${verdict.reason}; fără Tesseract, scurtăm repetiția`);
      const unloop = (s) => s.replace(new RegExp(LOOP.source, 'gu'), '$1 […]');
      doc.addMineru(page.blocks.map((b) => (b.kind === 'p' ? { ...b, text: unloop(b.text), md: unloop(b.md) } : b)));
      fallbacks.push({ page: i + 1, reason: verdict.reason, kept: true });
    }
  }
  const replaced = fallbacks.filter((f) => !f.kept).length;
  const method = replaced === 0 ? 'mineru' : replaced === n ? 'ocr' : 'mineru+ocr';
  return { ...doc.render(), method, pages: n, fallbacks };
}

function fromTesseract(tess) {
  const doc = new DocBuilder();
  for (const page of tess) doc.addTesseract(tesseractBlocks(page));
  return { ...doc.render(), method: 'ocr', pages: tess.length, fallbacks: [] };
}

// ─── uneltele ────────────────────────────────────────────────────────────────────────────────────────────────────

const children = new Set();
const workDirs = new Set();
/**
 * Oprește o unealtă cu tot ce a pornit: grupul ei de procese și, căutați după părinte, urmașii mutați în alt grup sau
 * în altă sesiune (un nepot pornit cu setsid nu e în grup și ține deschise pipe-urile unealtei). Urmașii se caută
 * înainte de oprire: după ea ajung la launchd și nu mai pot fi legați de unealtă.
 */
function killTree(pid) {
  const kids = new Map();
  for (const line of (spawnSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' }).stdout ?? '').split('\n')) {
    const [p, parent] = line.trim().split(/\s+/).map(Number);
    if (p) kids.set(parent, [...(kids.get(parent) ?? []), p]);
  }
  const all = [pid];
  for (let i = 0; i < all.length; i++) all.push(...(kids.get(all[i]) ?? []));
  for (const p of all) {
    for (const target of [-p, p]) {
      try {
        process.kill(target, 'SIGKILL');
      } catch {
        // deja oprit sau nu e conducător de grup
      }
    }
  }
}
function killChildren() {
  for (const c of children) killTree(c.pid);
  for (const d of workDirs) fs.rmSync(d, { recursive: true, force: true });
}
/** Un folder de lucru în cache, șters la final sau dacă procesul e oprit. */
function workDir(cacheDir, prefix) {
  const d = fs.mkdtempSync(path.join(cacheDir, prefix));
  workDirs.add(d);
  return d;
}
function dropWorkDir(d) {
  fs.rmSync(d, { recursive: true, force: true });
  workDirs.delete(d);
}
let exitHooked = false;
function hookExit() {
  if (exitHooked) return;
  exitHooked = true;
  process.once('exit', killChildren);
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.once(sig, () => {
      killChildren();
      process.exit(sig === 'SIGINT' ? 130 : 143);
    });
  }
}

// Cât așteptăm după ieșirea unealtei (sau după ce am oprit-o) să se închidă și pipe-urile ei. Un nepot rămas în viață
// le poate ține deschise oricât; după acest timp le închidem noi și ne întoarcem cu ce avem.
const PIPE_GRACE_MS = 3000;

/**
 * Rulează o unealtă externă cu limită de timp; o oprește cu tot cu procesele ei la timeout sau la ieșirea noastră.
 * `steps` e pentru o unealtă care lucrează pe rând mai multe fișiere: [{ done, ms }], unde `done` e fișierul care apare
 * când pasul s-a terminat, iar `ms` limita lui. Ceasul repornește la fiecare pas, deci limita e pe fișier, nu pe rulare,
 * și numără doar timpul în care am fost treji: un Mac adormit cu unealta pornită nu face din document unul blocat.
 * La limită promisiunea se încheie cel târziu după PIPE_GRACE_MS, fără să mai aștepte „close”: un nepot pornit în altă
 * sesiune, care ținea pipe-urile deschise, ar fi ținut-o altfel până la ieșirea lui (o probă: 20 s în loc de 1).
 * `pollMs` e cât de des se uită ceasul pe pași (mai mic doar în teste).
 */
export function runTool(cmd, args, { env = process.env, timeoutMs = 60_000, steps = null, pollMs = 2000 } = {}) {
  hookExit();
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    children.add(child);
    let out = '';
    let err = '';
    let timedOut = null;
    let settled = false;
    let grace = null;
    child.stdout.on('data', (c) => (out = (out + c).slice(-256 * 1024)));
    child.stderr.on('data', (c) => (err = (err + c).slice(-32 * 1024)));
    const mins = (ms) => Math.max(1, Math.round(ms / 60_000));
    let step = 0;
    let ran = 0;
    let last = Date.now();
    const timer = steps
      ? setInterval(() => {
          const now = Date.now();
          ran += Math.min(now - last, 10_000);
          last = now;
          while (step < steps.length - 1 && fs.existsSync(steps[step].done)) {
            step++;
            ran = 0;
          }
          if (!timedOut && ran > steps[step].ms) stop(`oprit după ${mins(steps[step].ms)} min${steps.length > 1 ? ` la documentul ${step + 1} din ${steps.length}` : ''}`);
        }, pollMs)
      : setTimeout(() => stop(`oprit după ${mins(timeoutMs)} min`), timeoutMs);
    const clear = () => (steps ? clearInterval(timer) : clearTimeout(timer));
    const settle = (code) => {
      if (settled) return;
      settled = true;
      clear();
      clearTimeout(grace);
      children.delete(child);
      // Pipe-urile ținute de un nepot nu mai țin procesul nostru în viață.
      child.stdout.destroy();
      child.stderr.destroy();
      if (code === 0 && !timedOut) return resolve({ stdout: out, stderr: err });
      const lastLine = err.split('\n').map((l) => l.trim()).filter((l) => l && !/it\/s\]|s\/it\]/.test(l)).at(-1) ?? '';
      reject(Object.assign(new Error(timedOut ? `${path.basename(cmd)}: ${timedOut}` : `${path.basename(cmd)} cod ${code}: ${lastLine.slice(0, 300)}`), { stderr: err, timedOut: Boolean(timedOut) }));
    };
    function stop(why) {
      timedOut = why;
      clear();
      killTree(child.pid);
      grace ??= setTimeout(() => settle(null), PIPE_GRACE_MS);
    }
    child.on('error', (e) => {
      if (settled) return;
      settled = true;
      clear();
      clearTimeout(grace);
      children.delete(child);
      reject(e);
    });
    // Unealta a ieșit, dar pipe-urile pot rămâne deschise la un nepot: „close” îl așteptăm doar puțin.
    child.on('exit', (code) => {
      if (!settled) grace ??= setTimeout(() => settle(code), PIPE_GRACE_MS);
    });
    child.on('close', (code) => settle(code));
  });
}

const loud = (msg) => console.error(`\n🛑 EROARE OCR: ${msg}\n`);
const sha1 = (buf) => crypto.createHash('sha1').update(buf).digest('hex');

let toolsPromise = null;
/** Ce unelte OCR avem pe mașina asta (verificat o singură dată pe proces). */
export function ocrTools() {
  return (toolsPromise ??= detectTools());
}

async function detectTools() {
  const tools = { tesseract: null, mineru: null, vision: null };
  const env = { ...process.env };
  if (fs.existsSync(path.join(OWN_TESSDATA, 'ron.traineddata'))) env.TESSDATA_PREFIX = OWN_TESSDATA;
  else console.warn(`⚠️ Nu există ${path.join(OWN_TESSDATA, 'ron.traineddata')}: Tesseract folosește limbile sistemului, pe care un \`brew upgrade\` le poate șterge. Rulează sh scripts/install-ocr.sh.`);
  try {
    const langs = await runTool('tesseract', ['--list-langs'], { env, timeoutMs: 30_000 });
    if (!(langs.stdout + langs.stderr).split(/\s+/).includes('ron')) {
      loud(`Tesseract nu are limba română (TESSDATA_PREFIX=${env.TESSDATA_PREFIX ?? 'implicit'}). Rulează sh scripts/install-ocr.sh.`);
    } else {
      await runTool('ocrmypdf', ['--version'], { timeoutMs: 60_000 });
      const v = (await runTool('tesseract', ['--version'], { env, timeoutMs: 30_000 })).stdout.split('\n')[0].trim();
      const ron = path.join(env.TESSDATA_PREFIX ?? '', 'ron.traineddata');
      const ronId = fs.existsSync(ron) ? sha1(fs.readFileSync(ron)).slice(0, 8) : 'sistem';
      tools.tesseract = { env, id: `${v.replace(/\s+/g, '-')}-ron-${ronId}` };
    }
  } catch (err) {
    console.warn(`⚠️ Fără Tesseract/ocrmypdf (${err.code === 'ENOENT' ? 'neinstalat' : err.message}): textele scanate nu pot fi verificate pagină cu pagină.`);
  }
  if (fs.existsSync(MINERU_BIN)) {
    try {
      const v = (await runTool(MINERU_BIN, ['--version'], { env: MINERU_ENV, timeoutMs: 60_000 })).stdout.match(/MinerU version:\s*(\S+)/)?.[1];
      tools.mineru = { id: `mineru-${v ?? 'x'}-${MINERU_ARGS.filter((a) => !a.startsWith('--')).join('-')}`, failures: 0 };
    } catch (err) {
      loud(`MinerU e instalat, dar nu pornește (${err.message}). Citim doar cu Tesseract. Rulează sh scripts/install-ocr.sh.`);
    }
  } else {
    const rest = tools.tesseract ? 'citim scanările doar cu Tesseract' : 'fără OCR rămâne stratul de text al PDF-urilor';
    console.warn(`ℹ️ MinerU nu e instalat (${MINERU_BIN}); ${rest}. Pentru structură și tabele: sh scripts/install-ocr.sh`);
  }
  if (process.platform === 'darwin' && fs.existsSync(VISION_BIN)) {
    // Cache-ul ține de binar și de versiunea sistemului, care aduce modelul Vision.
    tools.vision = { id: `vision-${sha1(fs.readFileSync(VISION_BIN)).slice(0, 8)}-darwin${os.release()}` };
  }
  return tools;
}

// ─── cache ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Rezultatele OCR se păstrează după conținutul PDF-ului și versiunea uneltei, așa că refacerea textelor (de exemplu
// după o schimbare în felul în care scriem Markdown-ul) nu mai recitește paginile.

const cacheFile = (cacheDir, kind, key) => path.join(cacheDir, kind, `${key}.json.gz`);
function readCache(file) {
  try {
    return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
  } catch {
    return null;
  }
}
function writeCache(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, zlib.gzipSync(JSON.stringify(data)));
  fs.renameSync(tmp, file);
}

/** Imaginile (ștampile, grafice) vin ca base64; nu ne trebuie și ar umfla cache-ul. */
function dropImages(node) {
  if (Array.isArray(node)) return node.map(dropImages);
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) if (k !== 'image_base64') out[k] = dropImages(v);
  return out;
}

// ─── Tesseract ───────────────────────────────────────────────────────────────────────────────────────────────────

async function tesseractPages(pdfPath, hash, { cacheDir, fresh, tool }) {
  const file = cacheFile(cacheDir, 'tesseract', `${hash}-${tool.id}`);
  const cached = !fresh && readCache(file);
  if (cached) return cached;
  const work = workDir(cacheDir, 'tess-');
  try {
    const sidecar = path.join(work, 'text.txt');
    try {
      // ocrmypdf pornește din oficiu câte un Tesseract pe nucleu: cu mai multe loturi în paralel, Mac-ul ajungea la o
      // încărcare de 60–80. Două procese pe document, fiecare pe un singur fir, ajung pentru câteva pagini.
      // PDF-urile semnate digital (unele forme ale inițiatorului) sunt refuzate fără --invalidate-digital-signatures; păstrăm
      // doar textul (--output-type none), iar fișierul nostru rămâne neatins, deci semnătura lui nu se pierde.
      const args = ['-q', '--jobs', '2', '--force-ocr', '--invalidate-digital-signatures', '-l', 'ron', '--output-type', 'none', '--sidecar', sidecar, pdfPath, '-'];
      await runTool('ocrmypdf', args, { env: { ...tool.env, OMP_THREAD_LIMIT: '1' }, timeoutMs: 20 * 60_000 });
    } catch (err) {
      if (/language|traineddata|tessdata/i.test(err.stderr ?? err.message)) loud(`ocrmypdf -l ron a eșuat (limba română lipsește?): ${err.message}. Rulează sh scripts/install-ocr.sh.`);
      throw err;
    }
    const pages = fs.readFileSync(sidecar, 'utf8').split('\f');
    if (pages.length > 1 && !pages.at(-1).trim()) pages.pop();
    writeCache(file, pages);
    return pages;
  } finally {
    dropWorkDir(work);
  }
}

// ─── Apple Vision ────────────────────────────────────────────────────────────────────────────────────────────────

// Vision pune uneori ã, á, ä sau à în loc de ă și ı fără punct în loc de i; în textele noastre nu apar. Pe semnăturile
// de mână citește uneori litere chirilice sau grecești: acele cuvinte nu sunt text.
const fixVision = (s) =>
  s
    .replace(/[ãáäàǎ]/g, 'ă')
    .replace(/[ÃÁÄÀǍ]/g, 'Ă')
    .replace(/ı/g, 'i')
    .replace(/[^\s|]*[\p{Script=Cyrillic}\p{Script=Greek}][^\s|]*/gu, '')
    .replace(/[ \t]{2,}/g, ' ');

/**
 * Textul unei pagini din rândurile date de Vision (`{ t, x, y, w, h }`, între 0 și 1, cu y de sus). Rândurile de la
 * aceeași înălțime se pun pe un rând (celulele unui tabel, despărțite de „ | ” când sunt departe), iar un spațiu mai
 * mare decât un rând începe un paragraf nou, ca în textul Tesseract (vezi tesseractBlocks).
 */
export function visionPageText(lines) {
  const items = lines.filter((l) => l.t.trim()).map((l) => ({ ...l, mid: l.y + l.h / 2 })).sort((a, b) => a.mid - b.mid);
  const rows = [];
  for (const l of items) {
    const row = rows.at(-1);
    if (row && Math.abs(l.mid - row.mid) < Math.min(l.h, row.h) / 2) {
      row.cells.push(l);
      row.bottom = Math.max(row.bottom, l.y + l.h);
    } else rows.push({ mid: l.mid, h: l.h, top: l.y, bottom: l.y + l.h, cells: [l] });
  }
  const heights = rows.map((r) => r.h).sort((a, b) => a - b);
  const lineH = heights[Math.floor(heights.length / 2)] ?? 0;
  let out = '';
  let prev = null;
  for (const r of rows) {
    const cells = r.cells.sort((a, b) => a.x - b.x);
    const text = cells.map((c, i) => (i === 0 ? '' : c.x - (cells[i - 1].x + cells[i - 1].w) > 0.02 ? ' | ' : ' ') + c.t.trim()).join('');
    if (prev) out += r.top - prev.bottom > lineH * 0.9 ? '\n\n' : '\n';
    out += text;
    prev = r;
  }
  return fixVision(out);
}

/** Paginile citite de Vision (cel mult `limit`), ca text. Cache-ul ține rândurile, nu textul așezat din ele. */
async function visionPages(pdfPath, hash, limit, { cacheDir, fresh, tool }) {
  const file = cacheFile(cacheDir, 'vision-lines', `${hash}-p${limit}-${tool.id}`);
  let pages = !fresh && readCache(file);
  if (!pages) {
    const work = workDir(cacheDir, 'vision-');
    try {
      const out = path.join(work, 'out.json');
      await runTool(VISION_BIN, [pdfPath, String(limit), out], { timeoutMs: 3 * 60_000 + 15_000 * limit });
      pages = JSON.parse(fs.readFileSync(out, 'utf8')).pages;
      writeCache(file, pages);
    } finally {
      dropWorkDir(work);
    }
  }
  return pages.map((p) => visionPageText(p.lines));
}

/**
 * Un document din VISION_DOCS, citit cu Vision; null dacă Vision lipsește sau n-a găsit text. Vision scapă uneori
 * virgula lui ș și ț (de exemplu în Verdana: „national”), așa că, la fel ca la MinerU, Tesseract pune la loc ș, ț și ă.
 */
async function visionText(pdfPath, buf, totalPages, { cacheDir, fresh, label, fast }) {
  const tools = await ocrTools();
  if (!fast || !tools.vision || !VISION_DOCS.has(textName(pdfPath))) return null;
  const limit = ocrPageLimit(pdfPath, fast);
  try {
    const src = tools.tesseract && (await ocrInput(pdfPath, buf, totalPages, cacheDir, fast));
    const tessP = src
      ? tesseractPages(src.pdfPath, src.hash, { cacheDir, fresh, tool: tools.tesseract }).catch((err) => {
          console.warn(`⚠️ ${label}: Tesseract a eșuat (${err.message}); diacriticele rămân cum le-a citit Vision`);
          return null;
        })
      : null;
    const pages = await visionPages(pdfPath, sha1(buf), limit, { cacheDir, fresh, tool: tools.vision });
    const tess = await tessP;
    if (!pages.some((p) => p.trim())) return null;
    const docFix = tess && diacriticFixer(tess.join('\n'));
    const doc = new DocBuilder();
    pages.forEach((page, i) => {
      const fix = tess?.length === pages.length ? diacriticFixer(tess[i]) : docFix;
      doc.addTesseract(fix ? fixBlocks(tesseractBlocks(page), fix) : tesseractBlocks(page));
    });
    return withCut({ ...doc.render(), method: 'vision', pages: pages.length, fallbacks: [] }, totalPages > limit ? totalPages : null, limit);
  } catch (err) {
    console.warn(`⚠️ ${label}: Apple Vision a eșuat (${err.message}); citim cu MinerU`);
    return null;
  }
}

/** Nota de la sfârșitul unui document citit doar în parte. */
function withCut(res, cut, read) {
  if (!cut) return res;
  return {
    ...res,
    text: `${res.text.trimEnd()}\n\n[Documentul are ${pagesRo(cut)}; am citit primele ${read}.]\n`,
    markdown: res.markdown && `${res.markdown.trimEnd()}\n\n*Documentul are ${pagesRo(cut)}; am citit primele ${read}.*\n`,
  };
}

// ─── MinerU ──────────────────────────────────────────────────────────────────────────────────────────────────────

// Un singur MinerU odată în proces: o rulare ține 4–9 GB de RAM.
let mineruQueue = Promise.resolve();
function withMineruLock(fn) {
  const next = mineruQueue.then(fn, fn);
  mineruQueue = next.catch(() => {});
  return next;
}

/** Un loc e ocupat cât trăiește procesul care l-a luat; un folder abia creat, încă fără PID, e și el ocupat. */
function slotTaken(slot) {
  try {
    const pid = Number(fs.readFileSync(path.join(slot, 'pid'), 'utf8'));
    process.kill(pid, 0);
    return true;
  } catch (err) {
    if (err.code === 'EPERM') return true;
    if (err.code !== 'ENOENT') return false;
    try {
      return Date.now() - fs.statSync(slot).mtimeMs < 30_000;
    } catch {
      return false;
    }
  }
}

/** Ia unul din cele MINERU_SLOTS locuri de pe mașină (un folder cu PID-ul nostru) și îl ține cât rulează `fn`. */
async function withMineruSlot(fn) {
  fs.mkdirSync(SLOTS_DIR, { recursive: true });
  for (;;) {
    for (let i = 0; i < MINERU_SLOTS; i++) {
      const slot = path.join(SLOTS_DIR, String(i));
      try {
        fs.mkdirSync(slot);
      } catch {
        if (!slotTaken(slot)) fs.rmSync(slot, { recursive: true, force: true });
        continue;
      }
      fs.writeFileSync(path.join(slot, 'pid'), String(process.pid));
      try {
        return await fn();
      } finally {
        fs.rmSync(slot, { recursive: true, force: true });
      }
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
}

/**
 * PDF-ul dat la OCR: el însuși sau, în modul rapid, când are mai multe pagini decât citim din el (ocrPageLimit), o copie cu primele (qpdf
 * vine cu ocrmypdf). Copia are altă cheie de cache decât PDF-ul întreg. `cut` e numărul de pagini al originalului.
 */
async function ocrInput(pdfPath, buf, pages, cacheDir, fast) {
  const hash = sha1(buf);
  const max = ocrPageLimit(pdfPath, fast);
  if (pages <= max) return { pdfPath, hash, pages, cut: null };
  const short = path.join(cacheDir, 'cut', `${hash}-p${max}.pdf`);
  try {
    if (!fs.existsSync(short)) {
      fs.mkdirSync(path.dirname(short), { recursive: true });
      const tmp = `${short}.${process.pid}.tmp`;
      await runTool('qpdf', ['--warning-exit-0', pdfPath, '--pages', '.', `1-${max}`, '--', tmp], { timeoutMs: 5 * 60_000 });
      fs.renameSync(tmp, short);
    }
    return { pdfPath: short, hash: `${hash}-p${max}`, pages: max, cut: pages };
  } catch (err) {
    console.warn(`⚠️ ${path.basename(pdfPath)}: nu am putut păstra doar primele ${max} pagini (${err.message}); citim tot PDF-ul`);
    return { pdfPath, hash, pages, cut: null };
  }
}

/** Numărul de pagini după qpdf (vine cu ocrmypdf), pentru apelanții fără pdf-parse; 0 când nu se poate afla. */
async function qpdfPages(pdfPath) {
  try {
    return Number((await runTool('qpdf', ['--warning-exit-0', '--show-npages', pdfPath], { timeoutMs: 30_000 })).stdout.trim()) || 0;
  } catch {
    return 0;
  }
}

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};
const bucharestDay = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(ms);
const failFile = (cacheDir, hash, tool) => path.join(cacheDir, 'mineru-ratat', `${hash}-${tool.id}.json`);
/**
 * Documentele unui proiect citite doar de Tesseract fiindcă MinerU s-a oprit la ele, a căror zi de reluare a venit:
 * [{ name, pages }], numele pentru `only` din writeBillTexts. Până pe 24 decembrie 2026 jurnalul promitea reluarea, dar
 * nimeni nu o făcea: un text de la Tesseract trecea drept citit, iar documentele la care MinerU s-a oprit au rămas așa.
 * Copiile tăiate din modul rapid („-p40”) nu intră: PDF-ul întreg îl citește scripts/straja-texts.mjs.
 */
export async function stoppedTexts(pdfDir, textDir, cacheDir) {
  let meta;
  try {
    meta = JSON.parse(fs.readFileSync(path.join(textDir, META), 'utf8'));
  } catch {
    return [];
  }
  const dir = path.join(cacheDir, 'mineru-ratat');
  if (!Object.values(meta).includes('ocr') || !fs.existsSync(pdfDir) || !fs.existsSync(dir)) return [];
  const { mineru } = await ocrTools();
  if (!mineru) return [];
  const noted = fs.readdirSync(dir);
  const due = [];
  for (const f of fs.readdirSync(pdfDir)) {
    const name = /\.pdf$/i.test(f) && textName(f);
    if (!name || meta[name] !== 'ocr' || hiddenText(meta, name)) continue;
    const hash = sha1(fs.readFileSync(path.join(pdfDir, f)));
    // Evidența unei versiuni mai vechi a lui MinerU ajunge ca să știm de ce e textul de la Tesseract; cea nouă îl reia acum.
    const file = noted.find((n) => n.startsWith(`${hash}-mineru-`));
    if (file && !mineruFailed(cacheDir, hash, mineru)) due.push({ name, pages: readJson(path.join(dir, file))?.pagini ?? 30 });
  }
  return due;
}

/** Eșecul ținut minte al unui document, cât nu e încă de reîncercat: { la, ori, eroare, pana }; altfel null. */
function mineruFailed(cacheDir, hash, tool) {
  try {
    const f = JSON.parse(fs.readFileSync(failFile(cacheDir, hash, tool), 'utf8'));
    const days = MINERU_RETRY_DAYS[Math.min(Math.max(1, f.ori), MINERU_RETRY_DAYS.length) - 1];
    // Pe zile întregi: rularea de mâine îl reia, chiar dacă începe cu câteva minute mai devreme decât azi.
    const pana = bucharestDay(Date.parse(f.la) + days * 86_400_000);
    return bucharestDay(Date.now()) < pana ? { ...f, pana } : null;
  } catch {
    return null;
  }
}
function noteMineruFailure(cacheDir, doc, tool, error, pages) {
  const file = failFile(cacheDir, doc.hash, tool);
  let ori = 0;
  try {
    ori = JSON.parse(fs.readFileSync(file, 'utf8')).ori || 0;
  } catch {
    // primul eșec
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeFileAtomic(file, JSON.stringify({ la: new Date().toISOString(), ori: ori + 1, eroare: String(error.message).slice(0, 200), pagini: pages, fisier: path.basename(doc.pdfPath) }) + '\n');
}

/**
 * Rulează MinerU o dată pe mai multe PDF-uri (modelele se încarcă o singură dată) și pune paginile fiecăruia în cache.
 * `docs`: [{ pdfPath, hash, pages }]. Întoarce numărul de documente citite. Fiecare document are limita lui de timp
 * (mineruTimeout, cel mult `maxMs`); la prima oprire MinerU pornește din nou pentru ce a rămas, iar documentul la care se
 * oprește și a doua oară e ținut minte (mineruFailed). Exportat pentru teste (`pollMs` ca la runTool).
 */
export async function runMineru(docs, { cacheDir, tool, label, maxMs, pollMs }) {
  if (!docs.length) return 0;
  return withMineruLock(() => withMineruSlot(async () => {
    const work = workDir(cacheDir, 'mineru-');
    const started = Date.now();
    try {
      const inputs = docs.map((d, i) => {
        const p = path.join(work, `in-${i}.pdf`);
        fs.copyFileSync(d.pdfPath, p);
        return p;
      });
      const out = path.join(work, 'out');
      const outOf = (i) => path.join(out, `in-${i}.json`);
      // Fără pdf-parse la apelant, numărul de pagini îl dă qpdf; doar când nici el nu-l află socotim 30.
      const counts = [];
      for (const d of docs) counts.push(d.pages || (await qpdfPages(d.pdfPath)) || 30);
      const pages = counts.reduce((s, n) => s + n, 0);
      let error = null;
      let stuck = -1;
      for (let attempt = 1; attempt <= MINERU_ATTEMPTS; attempt++) {
        const left = docs.map((_, i) => i).filter((i) => !fs.existsSync(outOf(i)));
        error = null;
        try {
          // mineru-kit citește documentele pe rând și scrie rezultatul fiecăruia când l-a terminat.
          const steps = left.map((i) => ({ done: outOf(i), ms: mineruTimeout(counts[i], maxMs, attempt) }));
          await runTool(MINERU_BIN, ['parse', ...left.map((i) => inputs[i]), '-o', out, ...MINERU_ARGS, '-f', 'middle_json'], { env: MINERU_ENV, steps, pollMs });
        } catch (err) {
          error = err;
        }
        // Repornim doar după o oprire la limită: o ieșire cu eroare e a instalării sau a fișierului și s-ar repeta.
        const at = error?.timedOut ? docs.findIndex((_, i) => !fs.existsSync(outOf(i))) : -1;
        const again = at >= 0 && at === stuck;
        stuck = at;
        if (at < 0) break;
        if (attempt < MINERU_ATTEMPTS) console.warn(`ℹ️ ${label}: MinerU s-a blocat (${error.message}); îl pornesc din nou`);
        else if (!again) stuck = -1; // blocat acum la alt document decât prima dată: îl ia extractPdfText, singur
      }
      let read = 0;
      docs.forEach((d, i) => {
        const json = outOf(i);
        if (!fs.existsSync(json)) return;
        try {
          const mid = JSON.parse(fs.readFileSync(json, 'utf8'));
          const list = [...(mid.pages ?? mid.pdf_info ?? [])].sort((a, b) => (a.page_idx ?? 0) - (b.page_idx ?? 0));
          writeCache(cacheFile(cacheDir, 'mineru', `${d.hash}-${tool.id}`), { producer: mid.metadata?.producer ?? null, pages: dropImages(list) });
          fs.rmSync(failFile(cacheDir, d.hash, tool), { force: true });
          read++;
        } catch (err) {
          console.warn(`⚠️ ${label}: ieșirea MinerU pentru ${path.basename(d.pdfPath)} nu se poate citi (${err.message})`);
        }
      });
      if (error) {
        tool.failures++;
        // Ținem minte doar documentul la care MinerU a stat peste limită de două ori la rând. Cele de după el n-au apucat
        // să fie citite și le ia extractPdfText, câte unul. O ieșire cu eroare costă secunde și poate fi a instalării, nu a
        // documentului, deci nu se ține minte.
        if (stuck >= 0) noteMineruFailure(cacheDir, docs[stuck], tool, error, counts[stuck]);
        console.warn(`⚠️ ${label}: MinerU a eșuat (${error.message}); ${read}/${docs.length} documente citite`);
      } else tool.failures = 0;
      console.log(`  MinerU ${label}: ${docs.length} PDF, ${pages} pagini, ${Math.round((Date.now() - started) / 1000)} s`);
      return read;
    } finally {
      dropWorkDir(work);
    }
  }));
}

const mineruCached = (cacheDir, hash, tool) => readCache(cacheFile(cacheDir, 'mineru', `${hash}-${tool.id}`));

// ─── extragerea ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Numărul de pagini, fără să extragem textul (pentru limita de timp a lui MinerU). */
async function pageCount(buf, pdfParse) {
  if (!pdfParse) return 0;
  try {
    return (await pdfParse(buf, { pagerender: () => '' }))?.numpages ?? 0;
  } catch {
    return 0;
  }
}

async function layerText(buf, pdfParse) {
  if (!pdfParse) return { text: '', pages: 0 };
  try {
    const r = await pdfParse(buf);
    return { text: normalizeRo(r?.text ?? ''), pages: r?.numpages ?? 0 };
  } catch {
    // PDF fără strat de text sau stricat.
    return { text: '', pages: 0 };
  }
}

/**
 * Textul unui PDF și cum l-am obținut: { text, markdown, method, pages, fallbacks }.
 * method: 'mineru' | 'mineru+ocr' (unele pagini de la Tesseract) | 'ocr' (doar Tesseract) | 'vision' (Apple Vision, pentru
 * VISION_DOCS) | 'text' (stratul PDF-ului).
 * `pdfParse` e pdf-parse încărcat de apelant (poate lipsi); `fresh` ignoră cache-ul OCR și eșecurile ținute minte;
 * `fast` e modul rapid (vezi sus); `mineruMaxMs` plafonează cât așteptăm MinerU la acest document (vezi mineruTimeout).
 * Când MinerU se oprește sau e ținut minte ca oprit la acest document, textul vine de la Tesseract ori din stratul PDF-ului.
 */
export async function extractPdfText(pdfPath, { pdfParse, cacheDir, fresh = false, fast = false, label = path.basename(pdfPath), mineruMaxMs }) {
  const buf = fs.readFileSync(pdfPath);
  const layer = await layerText(buf, pdfParse);
  const tools = await ocrTools();
  fs.mkdirSync(cacheDir, { recursive: true });
  const seen = await visionText(pdfPath, buf, layer.pages, { cacheDir, fresh, label, fast });
  if (seen) return seen;
  const src = tools.tesseract || tools.mineru ? await ocrInput(pdfPath, buf, layer.pages, cacheDir, fast) : null;
  const note = (res) => withCut(res, src?.cut, src?.pages);

  const tessP = tools.tesseract
    ? tesseractPages(src.pdfPath, src.hash, { cacheDir, fresh, tool: tools.tesseract }).catch((err) => {
        console.warn(`⚠️ ${label}: Tesseract a eșuat (${err.message})`);
        return null;
      })
    : Promise.resolve(null);

  let mine = null;
  if (tools.mineru) {
    mine = !fresh && mineruCached(cacheDir, src.hash, tools.mineru);
    const failed = !mine && !fresh && mineruFailed(cacheDir, src.hash, tools.mineru);
    if (failed) console.warn(`ℹ️ ${label}: MinerU s-a oprit la acest document pe ${failed.la.slice(0, 10)} (${failed.eroare}); îl reluăm din ${failed.pana}`);
    else if (!mine && tools.mineru.failures < 3) {
      await runMineru([{ pdfPath: src.pdfPath, hash: src.hash, pages: src.pages }], { cacheDir, tool: tools.mineru, label, maxMs: mineruMaxMs });
      mine = mineruCached(cacheDir, src.hash, tools.mineru);
    }
    if (tools.mineru.failures >= 3 && !tools.mineru.disabled) {
      tools.mineru.disabled = true;
      loud('MinerU a eșuat de 3 ori la rând; restul documentelor se citesc doar cu Tesseract.');
    }
  }
  const tess = await tessP;

  if (mine?.pages?.length) return note(assemble(mine.pages, tess, label));
  if (tess?.some((p) => p.trim())) return note(fromTesseract(tess));
  if (tools.tesseract || tools.mineru) console.warn(`⚠️ ${label}: OCR indisponibil, rămâne stratul de text al PDF-ului`);
  return { text: layer.text, markdown: null, method: 'text', pages: layer.pages, fallbacks: [] };
}

/** Citește dinainte cu MinerU, într-o singură rulare, PDF-urile care nu sunt încă în cache. */
async function warmMineru(pdfPaths, { pdfParse, cacheDir, fresh, fast, label }) {
  const tools = await ocrTools();
  if (!tools.mineru || tools.mineru.failures >= 3 || !pdfPaths.length) return;
  fs.mkdirSync(cacheDir, { recursive: true });
  const docs = [];
  for (const pdfPath of pdfPaths) {
    // În modul rapid acestea le citește Vision (extractPdfText); MinerU le ia doar dacă Vision lipsește sau eșuează.
    if (fast && tools.vision && VISION_DOCS.has(textName(pdfPath))) continue;
    const buf = fs.readFileSync(pdfPath);
    const doc = await ocrInput(pdfPath, buf, await pageCount(buf, pdfParse), cacheDir, fast);
    if (!fresh && (mineruCached(cacheDir, doc.hash, tools.mineru) || mineruFailed(cacheDir, doc.hash, tools.mineru))) continue;
    docs.push(doc);
  }
  // Loturi de cel mult BATCH_PAGES pagini (un PDF mai mare merge singur).
  let batch = [];
  let size = 0;
  for (const d of docs) {
    if (batch.length && size + (d.pages || 30) > BATCH_PAGES) {
      await runMineru(batch, { cacheDir, tool: tools.mineru, label });
      batch = [];
      size = 0;
    }
    batch.push(d);
    size += d.pages || 30;
  }
  await runMineru(batch, { cacheDir, tool: tools.mineru, label });
}

const META = '_meta.json';
/**
 * Un text cu date despre persoane private ascunse de mână are în _meta.json și „<nume>:ascuns”, cu ziua. Nu se mai citește
 * niciodată din PDF (nici cu --force, nici când documentul se schimbă la sursă): ar aduce înapoi numele. Ce rămâne vizibil
 * se hotărăște tot de un om; pentru o recitire se scoate întâi cheia, apoi textul nou se verifică înainte de commit.
 */
export const hiddenText = (meta, name) => Boolean(meta?.[`${name}:ascuns`]);
// Numele de dinainte de textName: un singur aviz.txt pentru toate avizele, plus dubluri vechi.
const LEGACY = ['adresa.txt', 'expunere.txt', 'forma.txt', 'aviz.txt', 'other.txt'];
// Un text citit mai bine nu e înlocuit de unul citit mai prost (de exemplu --force pe o mașină fără MinerU).
const RANK = { text: 0, ocr: 1, vision: 1, 'mineru+ocr': 2, mineru: 2 };

/**
 * Scrie pentru fiecare PDF al proiectului <nume>.txt și, când avem OCR, <nume>.md, și notează metoda în _meta.json.
 * Fără `force`, un PDF care are deja text și meta e lăsat în pace, cu excepția celor citite doar în parte în modul rapid
 * (Vision sau primele pagini): fără `fast`, acestea se recitesc întregi. Nu aruncă erori pentru un PDF care nu se poate
 * citi: îl sare și păstrează textul vechi. Întoarce textele după nume (forma_initiatorului, expunere_motive, aviz_ES...).
 * `onDoc(name, result)` primește rezultatul fiecărui PDF citit acum (pentru statistici). `skip(name)` lasă necitite acum
 * PDF-urile fără text de care apelantul nu are nevoie (le citește o rulare de mai târziu). `reread` sunt numele al căror
 * PDF a fost înlocuit de altul (dropSuperseded): se citesc din nou, iar textul vechi nu mai are întâietate. `only`: doar
 * textele acestea, chiar dacă există (stoppedTexts); restul proiectului rămâne cum e.
 */
export async function writeBillTexts(pdfDir, textDir, { pdfParse, cacheDir, force = false, fresh = false, fast = false, skip = () => false, reread = [], only = null, onDoc } = {}) {
  const texts = {};
  if (!fs.existsSync(pdfDir)) return texts;
  fs.mkdirSync(textDir, { recursive: true });
  const metaPath = path.join(textDir, META);
  let meta = {};
  try {
    meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    // fără meta sau stricat: îl refacem
  }
  const slug = path.basename(pdfDir);
  const files = fs.readdirSync(pdfDir).filter((f) => /\.pdf$/i.test(f)).sort();
  const partial = (name) => meta[name] === 'vision' || CUT_NOTE.test(fs.readFileSync(path.join(textDir, `${name}.txt`), 'utf8').slice(-200));
  const todo = files.filter((f) => {
    const name = textName(f);
    if (hiddenText(meta, name)) {
      if (reread.includes(name)) console.warn(`⚠️ ${slug}/${name}: documentul s-a schimbat, dar textul are date personale ascunse de mână; rămâne cel vechi până îl verifică cineva`);
      return false;
    }
    if (only) return only.includes(name);
    const missing = !meta[name] || !fs.existsSync(path.join(textDir, `${name}.txt`));
    if (missing && skip(name)) return false;
    return force || missing || reread.includes(name) || (!fast && partial(name));
  });
  try {
    await warmMineru(todo.map((f) => path.join(pdfDir, f)), { pdfParse, cacheDir, fresh, fast, label: slug });
  } catch (err) {
    console.warn(`⚠️ ${slug}: MinerU nu a putut citi lotul (${err.message})`);
  }

  for (const file of files) {
    const name = textName(file);
    const txtPath = path.join(textDir, `${name}.txt`);
    const mdPath = path.join(textDir, `${name}.md`);
    const old = fs.existsSync(txtPath) ? fs.readFileSync(txtPath, 'utf8') : null;
    if (!todo.includes(file)) {
      if (old) texts[name] = old;
      continue;
    }
    let res;
    try {
      res = await extractPdfText(path.join(pdfDir, file), { pdfParse, cacheDir, fresh, fast, label: `${slug}/${name}` });
    } catch (err) {
      console.warn(`⚠️ ${slug}/${name}: textul nu a putut fi citit (${err.message}); rămâne cel vechi`);
      if (old) texts[name] = old;
      continue;
    }
    if (old && !reread.includes(name) && meta[name] in RANK && RANK[res.method] < RANK[meta[name]]) {
      console.warn(`⚠️ ${slug}/${name}: citit acum doar cu „${res.method}”, păstrăm textul „${meta[name]}” de dinainte`);
      texts[name] = old;
      continue;
    }
    if (res.text.trim().length < 20) continue;
    writeFileAtomic(txtPath, res.text);
    if (res.markdown) writeFileAtomic(mdPath, res.markdown);
    else fs.rmSync(mdPath, { force: true });
    meta[name] = res.method;
    texts[name] = res.text;
    onDoc?.(name, res);
  }
  writeFileAtomic(metaPath, JSON.stringify(meta, null, 2) + '\n');
  for (const f of LEGACY) fs.rmSync(path.join(textDir, f), { force: true });
  return texts;
}
