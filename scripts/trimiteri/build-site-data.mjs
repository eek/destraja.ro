#!/usr/bin/env node
// Construiește dataset-ul static `data/trimiteri.json` pentru pagina `destraja.ro/trimiteri`.
// Regulă editorială strictă: pe pagina publică apar DOAR
//   1. totalurile agregate + cât se confirmă din ele, după un eșantion tras la întâmplare (audits/esantion.json);
//   2. constatările VERIFICATE MANUAL (TP strict-live din audit + exemplele-vitrină verificate pe text/PDF/MO).
// Nicio constatare neverificată nu este publicată individual în `data/trimiteri.json`.

import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { createTextRefs, billKey } from './text-refs.mjs';
import { filedOn, readFilings } from './depuneri.mjs';
import { caseFaults, MAX_HELD } from './case-checks.mjs';
import { closeCases } from './incheiate.mjs';
import { ROOT, ACTE_DIR, hasActeArchive, TRIMITERI_CACHE_DIR as OUT_DIR, resolveAuditFile } from './paths.mjs';

// casesOf citește analizele și textele proiectelor din dosarul în care rulează.
process.chdir(ROOT);
register('../lib/ts-resolve.mjs', import.meta.url);
const { casesOf } = await import('../../src/lib/trimiteri.ts');
const { missingLaws } = await import('../../src/lib/trimiteri-cases.ts');

const TARGET_PATH = path.join(ROOT, 'data/trimiteri.json');
const CLOSED_PATH = path.join(ROOT, 'data/trimiteri-incheiate.json');
const HELD_PATH = path.join(OUT_DIR, 'oprite.json');

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const readNdjson = (p) =>
  fs
    .readFileSync(p, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));

const summary = readJson(path.join(OUT_DIR, 'summary.json'));
const audit = readJson(resolveAuditFile('audit-results.json', OUT_DIR));
const billSummary = readJson(path.join(OUT_DIR, 'bill-lint-summary.json'));
const billAudit = readJson(resolveAuditFile('bill-audit-results.json', OUT_DIR));
const cycleSummary = readJson(path.join(OUT_DIR, 'cycles-summary.json'));
const conflictSummaryPath = path.join(OUT_DIR, 'bill-conflicts-summary.json');
const conflictAuditPath = resolveAuditFile('bill-conflicts-audit.json', OUT_DIR);
const conflictNdjsonPath = path.join(OUT_DIR, 'bill-conflicts.ndjson');

const conflictSummary = fs.existsSync(conflictSummaryPath) ? readJson(conflictSummaryPath) : null;
const conflictAudit = fs.existsSync(conflictAuditPath) ? readJson(conflictAuditPath) : null;
const conflictRowsRaw = fs.existsSync(conflictNdjsonPath) ? readNdjson(conflictNdjsonPath) : [];
const allFindings = readNdjson(path.join(OUT_DIR, 'findings.ndjson'));
const billFindings = readNdjson(path.join(OUT_DIR, 'bill-lint.ndjson'));
const cycleFindings = readNdjson(path.join(OUT_DIR, 'cycles.ndjson'));

const findingKeyOf = (f) =>
  [
    f.check ?? String(f.bucket ?? '').split(':')[0],
    f.source?.slug ?? f.source_slug ?? '',
    f.source?.unit_id ?? f.source_unit ?? '',
    f.target?.slug ?? f.target_slug ?? '',
    f.target?.unit_id ?? f.target_unit ?? '',
  ].join('|');
// Potrivire DOAR prin cheie naturală. Id-urile (BL-0002, F-…) se renumerotează la fiecare rulare: o potrivire după id
// lipea nota verificată a unui proiect pe rândul altuia (BL-0002 din auditul B606/2026, Codul fiscal, ajunsese pe
// PL-x 107/2026, OUG nr. 57/2007). Un rând verificat care nu mai apare azi în semnalări nu se publică.
const findingByKey = new Map();
for (const f of allFindings) {
  const k = findingKeyOf(f);
  if (!findingByKey.has(k)) findingByKey.set(k, f);
}
const lookupFinding = (spec) => findingByKey.get(spec.natural_key ?? findingKeyOf(spec)) ?? null;

const billKeyOf = (x) =>
  [x.check, x.bill?.slug ?? x.bill_slug, x.target?.slug ?? x.target_slug, x.target?.unit_id ?? x.target_unit_id ?? ''].join('|');
const billByKey = new Map(billFindings.map((b) => [billKeyOf(b), b]));
const lookupBillFinding = (auditItem) => billByKey.get(billKeyOf(auditItem)) ?? null;

// Pagina proiectului pe site: un proiect al Camerei legat de unul al Senatului are o singură pagină, la Senat
// (src/lib/cdep.ts getCdepSlugs: /camera/<slug> se construiește doar pentru proiectele fără pereche).
const cdepIndexPath = path.join(ROOT, "data/cdep/index.json");
const senateOfCamera = new Map(
  (fs.existsSync(cdepIndexPath) ? readJson(cdepIndexPath).proiecte ?? [] : []).filter((p) => p.senat).map((p) => [p.slug, p.senat]),
);
const billPathOf = (slug, chamber) => {
  if (chamber === "senat") return `/legi/${slug}`;
  const senat = senateOfCamera.get(slug);
  if (senat) return `/legi/${senat}`;
  return chamber === "camera" || slug.startsWith("plx-") ? `/camera/${slug}` : `/legi/${slug}`;
};
const dropped = [];
const filings = readFilings();

// ─── Pentru cititori: PDF-ul oficial la pagina verificată, citatul din jurul trimiterii, note în română ──────────

// Toate adresele de PDF ale unui proiect: fișa Camerei (data/cdep/proiecte) și fișa Senatului (data/senat-bills.json).
const collectPdfUrls = (value, out) => {
  if (typeof value === 'string') {
    if (/^https?:\/\/\S+\.pdf$/i.test(value)) out.push(value);
  } else if (Array.isArray(value)) value.forEach((v) => collectPdfUrls(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => collectPdfUrls(v, out));
  return out;
};
const senatBillsPath = path.join(ROOT, 'data/senat-bills.json');
const senatBills = fs.existsSync(senatBillsPath) ? readJson(senatBillsPath) : [];
const senatBillBySlug = new Map((Array.isArray(senatBills) ? senatBills : senatBills.bills ?? []).map((b) => [b.slug, b]));
const cameraOfSenate = new Map([...senateOfCamera].map(([camera, senat]) => [senat, camera]));
const pdfUrlsCache = new Map();
const pdfUrlsOf = (slug) => {
  if (pdfUrlsCache.has(slug)) return pdfUrlsCache.get(slug);
  const urls = [];
  for (const s of [slug, senateOfCamera.get(slug), cameraOfSenate.get(slug)].filter(Boolean)) {
    const cdep = path.join(ROOT, 'data/cdep/proiecte', `${s}.json`);
    if (fs.existsSync(cdep)) collectPdfUrls(readJson(cdep), urls);
    if (senatBillBySlug.has(s)) collectPdfUrls(senatBillBySlug.get(s).pdfs ?? [], urls);
  }
  pdfUrlsCache.set(slug, urls);
  return urls;
};
// „forma_initiatorului_pl142.pdf” e copia noastră a lui …/pl142.pdf: potrivim după numele original al fișierului.
const pdfUrlFor = (slug, pdfFile) => {
  const file = String(pdfFile ?? '').toLowerCase();
  if (!file) return null;
  // Documentele Camerei din …/docs?2025/pl266_cd266_25.pdf le salvăm fără „_” (forma_camera_pl266cd26625.pdf).
  return (
    pdfUrlsOf(slug).find((u) => {
      const base = u.split('/').pop().toLowerCase();
      return file.endsWith(`_${base}`) || file.endsWith(`_${base.replace(/_/g, '')}`);
    }) ?? null
  );
};
const firstPage = (pages) => {
  const m = String(pages ?? '').match(/\d+/);
  return m ? Number(m[0]) : null;
};

// Fraza din lege tăiată în jurul trimiterii (nu de la început), la margini de cuvânt.
const oneLine = (x) => String(x ?? '').replace(/\s+/g, ' ').trim();
const snippetAround = (sentence, rawRef, max = 280) => {
  const text = oneLine(sentence);
  const raw = oneLine(rawRef);
  // O trimitere lungă (o listă de articole) încape întreagă, cu puțin context.
  if (raw.length > max - 40) max = Math.min(raw.length + 80, 520);
  if (text.length <= max) return text;
  let at = raw ? text.indexOf(raw) : -1;
  if (at < 0 && raw) at = text.toLowerCase().indexOf(raw.toLowerCase());
  if (at < 0) at = 0;
  const span = raw ? raw.length : 0;
  let start = Math.max(0, at - Math.round((max - span) / 2));
  let end = Math.min(text.length, start + max);
  start = Math.max(0, end - max);
  if (start > 0) start = text.indexOf(' ', start) + 1 || start;
  if (end < text.length) end = text.lastIndexOf(' ', end) > start ? text.lastIndexOf(' ', end) : end;
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
};

// Fraza din proiect centrată pe prevederea vizată („alin. (4^3)”, „art. 68”), nu primele caractere.
const unitPatterns = (unitId) => {
  const segs = String(unitId ?? '').split('/').filter(Boolean).reverse();
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return segs.flatMap((seg) => {
    const [, kind, n] = seg.match(/^(art|alin|lit|pct)-(.+)$/) ?? [];
    if (!kind) return [];
    const num = esc(n).replace(/\\\^/g, '\\s*\\^?\\s*');
    if (kind === 'art') return [new RegExp(`\\b(?:art\\.|articolul(?:ui)?)\\s*${num}\\b`, 'i')];
    if (kind === 'alin') return [new RegExp(`\\b(?:alin\\.|alineatul(?:ui)?)\\s*\\(${num}\\)`, 'i')];
    if (kind === 'lit') return [new RegExp(`\\b(?:lit\\.|litera)\\s*${num}\\)`, 'i')];
    return [new RegExp(`\\b(?:pct\\.|punctul)\\s*${num}\\b`, 'i')];
  });
};
const snippetOnUnit = (sentence, unitId, max = 280) => {
  const text = String(sentence ?? '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  for (const re of unitPatterns(unitId)) {
    const m = text.match(re);
    if (m) return snippetAround(text, m[0], max);
  }
  return snippetAround(text, null, max);
};
const cutAtWord = (text, max = 240) => {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const end = t.lastIndexOf(' ', max);
  return `${t.slice(0, end > max * 0.6 ? end : max).replace(/[,;:]$/, '')}…`;
};

// Notele de verificare scrise în engleză, în română (după cheia naturală, ca să nu se lipească de alt rând).
const NOTE_RO = new Map([
  ['repealed_act|hg-1178-2024|anexa-2|oug-15-2022|art-1/alin-10', 'HG nr. 1.178/2024 aplică OUG nr. 96/2024, dar formularul din anexa 2 trimite la art. 1 alin. (10) din OUG nr. 15/2022, abrogată la 29 iunie 2024. Poate fi intenționat: formularul îi întreabă pe cei care au primit deja bani după ordonanța veche.'],
  ['missing_unit|hg-316-2021|art-4|oug-60-2022|art-6/alin-6/lit-a', 'Art. 4 pct. 57 din HG nr. 316/2021 trimite la art. 6 alin. (6) lit. a) din OUG nr. 60/2022, dar OUG nr. 91/2024 a rescris articolul la 29 iunie 2024, iar alin. (6) nu mai are litere.'],
  ['internal_repealed_unit|cod-fiscal-2015|art-315^3|cod-fiscal-2015|art-291/alin-3', 'Art. 315^3 alin. (4) din Codul fiscal trimite la art. 291 alin. (3) din același cod, abrogat la 1 august 2025 prin Legea nr. 141/2025.'],
  ['repealed_act|lege-226-2021|art-14|lege-416-2001|', 'Legea nr. 226/2021 privind consumatorul vulnerabil de energie cere și acum cererea-tip din Legea nr. 416/2001 a venitului minim garantat, lege abrogată la 1 ianuarie 2024 prin Legea nr. 196/2016.'],
  ['missing_unit|lege-236-2018|art-28|oug-93-2012|art-7/alin-6', 'Art. 28 alin. (6) din Legea nr. 236/2018 trimite la art. 7 alin. (4)–(6) din OUG nr. 93/2012, dar art. 7 are doar alineatele (1)–(3).'],
  ['missing_unit|lege-236-2018|art-28|oug-93-2012|art-7/alin-14', 'Același alin. (6) trimite și la art. 7 alin. (14) din OUG nr. 93/2012, dar art. 7 are doar alineatele (1)–(3).'],
  ['missing_unit|lege-296-2023|anexa-1|cod-fiscal-2015|art-291/alin-2/lit-q', 'Formularul de TVA din anexa 1 la Legea nr. 296/2023 trimite la art. 291 alin. (2) lit. n)–q) din Codul fiscal, dar Legea nr. 141/2025 a rescris alineatul de la 1 august 2025. Azi are doar literele a)–o).'],
  ['internal_repealed_unit|lege-303-2022|art-216|lege-303-2022|art-211/alin-2', 'Art. 216 alin. (4) din Legea nr. 303/2022 trimite la art. 211 alin. (2) din aceeași lege, abrogat la 1 ianuarie 2024 prin Legea nr. 282/2023.'],
  ['repealed_act|lege-361-2022|anexa-2|hg-729-2018|', 'Lista din anexa 2 la legea avertizorilor de integritate (Legea nr. 361/2022) cuprinde și acum HG nr. 729/2018, abrogată pe 16 iulie 2024 prin HG nr. 828/2024.'],
  ['internal_repealed_unit|lege-362-2018|art-27|lege-362-2018|art-16', 'Art. 27 din Legea nr. 362/2018 trimite la art. 16 din aceeași lege, abrogat la 31 decembrie 2024 prin OUG nr. 155/2024.'],
  ['internal_repealed_unit|lege-362-2018|art-33|lege-362-2018|art-20/lit-e', 'Art. 33 din Legea nr. 362/2018 trimite la art. 20 lit. e) din aceeași lege, abrogată la 31 decembrie 2024 prin OUG nr. 155/2024.'],
  ['missing_unit|lege-4-2008|art-23|lege-61-1991|art-3/pct-4', 'Art. 23 din Legea nr. 4/2008 trimite la art. 3 pct. 4 din Legea nr. 61/1991; la republicare, faptele au fost mutate la art. 2, iar art. 3 are acum doar alineatele (1)–(8).'],
  ['missing_unit|lege-95-2006|art-188|lege-176-2010|art-5/alin-2/lit-i', 'Art. 188 alin. (2) din Legea nr. 95/2006 trimite la art. 5 alin. (2) lit. i) din Legea nr. 176/2010, dar pe 31 august 2026 Legea nr. 180/2026 a rescris art. 5 în alineatele (1)–(4), fără litere.'],
  ['repealed_act|oug-41-2015|art-xii|lege-416-2001|art-28^1/alin-1/lit-a', 'O derogare încă în vigoare trimite la art. 28^1 din Legea nr. 416/2001, lege abrogată la 1 ianuarie 2024 prin Legea nr. 196/2016.'],
  ['repealed_act|oug-41-2015|art-xiv|oug-70-2011|art-19/alin-2', 'O derogare încă în vigoare trimite la art. 19 alin. (2) din OUG nr. 70/2011, ordonanță abrogată la 1 noiembrie 2021 prin Legea nr. 226/2021.'],
  ['internal_repealed_unit|oug-80-2018|art-13|oug-80-2018|art-11/alin-5', 'Art. 13 din OUG nr. 80/2018 trimite la art. 11 alin. (5) din aceeași ordonanță, abrogat la 7 noiembrie 2025 prin OUG nr. 59/2025.'],
]);

// Notele de pe PDF fără mențiunile pentru auditori („Verificat suplimentar pe PDF (…):”, „Nu este eroare OCR:”, „tipărit”).
const plainBillNote = (note) => {
  const s = String(note ?? '')
    .replace(/^Verificat( suplimentar)? pe PDF(\s*\([^)]*\))?:\s*/i, '')
    .replace(/^Nu este eroare (de )?OCR:\s*/i, '')
    .replace(/^PDF-ul tipărit\s+/i, 'Proiectul ')
    .replace(/\b(din )?PDF-ul tipărit\b/g, 'din PDF')
    .replace(/\s+tipărit[ăe]?(?=[\s,.;:)]|$)/g, '')
    .replace(/«([^»]*)»/g, '„$1”')
    .trim();
  return s ? s[0].toUpperCase() + s.slice(1) : s;
};

// Ce e greșit, scris de mână, pentru cazurile din vitrină (altfel îl compune pagina din tipul greșelii).
const BILL_HEADLINE = new Map([
  ['BL-0005', 'Vrea să schimbe Codul de procedură penală, dar scrie alt număr de lege: 135/2020 în loc de 135/2010.'],
  ['BL-0006', 'Vrea să schimbe Codul de procedură penală, dar scrie alt număr de lege: 135/2020 în loc de 135/2010.'],
  ['BL-0031', 'Vrea să schimbe Legea audiovizualului (nr. 504/2002), dar în text scrie „nr. 54/2002”.'],
  ['BL-0060', 'Modifică „art. 665 alin. (4)” din Codul de procedură civilă, dar din 2015 textul acela e la art. 666.'],
  ['BL-0018', 'Modifică vechiul Cod silvic, abrogat în ianuarie 2025, după ce proiectul a fost depus.'],
  ['BL-0004', 'Adaugă la art. 68 din Codul fiscal un alin. (4^3), dar numărul acesta a fost folosit între timp, în octombrie 2026.'],
  ['BL-0061', 'Adaugă un alin. (5) la art. 663 din Codul de procedură civilă, dar alin. (5) există deja.'],
  ['BL-0015', 'Modifică art. 456 alin. (2) lit. i) din Codul fiscal, abrogată în ianuarie 2026, după ce proiectul a fost depus.'],
  ['BL-0009', 'Trimite la legea semnăturii electronice din 2001, abrogată în octombrie 2024.'],
]);
// Unde ținta din proiect e chiar numărul greșit: nu trimitem cititorul la legea greșită.
const BILL_WRONG_LAW = new Set(['BL-0005', 'BL-0006', 'BL-0031']);
// Numărul greșit, exact cum apare în textul proiectului: îl evidențiem în citat. Când punctul semnalat nu-l conține
// (Pl-x 138/2026, pct. 5 și 6), arătăm întâi rândul din proiect care îl conține (art. I), luat din textul PDF-ului.
const BILL_WRONG_NUMBER = new Map([
  ['BL-0005', 'Legea nr. 135/ 2020'],
  ['BL-0006', 'Legea nr. 135/ 2020'],
  ['BL-0031', 'nr.54/2002'],
]);
function lineWith(slug, needle) {
  const dir = path.join(ROOT, 'data/texts', slug);
  if (!needle || !fs.existsSync(dir)) return '';
  for (const fn of fs.readdirSync(dir).filter((f) => f.startsWith('forma_') && f.endsWith('.txt'))) {
    const line = fs.readFileSync(path.join(dir, fn), 'utf8').split('\n').find((l) => l.includes(needle));
    if (line) return line.trim().slice(0, 320);
  }
  return '';
}
function wrongNumberQuote(id, slug, quote) {
  const mk = BILL_WRONG_NUMBER.get(id);
  if (!mk) return {};
  if ((quote ?? '').includes(mk)) return { mk };
  const aq = lineWith(slug, mk);
  return aq ? { mk, aq } : {};
}

const conflictKeyOf = (c) => {
  const slugs = (c.bills ?? []).map((b) => b.slug).sort().join(',');
  return [c.conflict_kind, c.target?.slug ?? c.target_slug, c.target?.unit_id ?? c.target_unit_id, slugs].join('|');
};

// Totaluri agregate din grupul principal (`status = 'in_vigoare'` în indexul intern, fără abrogare totală)
const HIGH_PRECISION_BROKEN = new Set([
  'repealed_act',
  'repealed_unit',
  'missing_unit',
  'internal_repealed_unit',
]);

const activeGroupFindings = allFindings.filter(
  (f) =>
    f.corpus_group === 'confirmed_in_force' &&
    (f.classification === 'stale_redirected' || HIGH_PRECISION_BROKEN.has(f.check)),
);
const activeBrokenOnly = activeGroupFindings.filter((f) => f.classification === 'broken');
const activeRedirected = activeGroupFindings.filter((f) => f.classification === 'stale_redirected');
const distinctBrokenActs = new Set(activeBrokenOnly.map((f) => f.source.slug)).size;
const insertedBroken = activeBrokenOnly.filter((f) => f.blame?.inserted_after_break);
const enactedAfterBreak = insertedBroken.filter((f) => f.blame?.inserted_after_break_kind === 'enacted_after_break').length;
const amendedAfterBreak = insertedBroken.filter((f) => f.blame?.inserted_after_break_kind === 'amended_after_break').length;

// ─── 1. Exemple-vitrină verificate manual din legislație (toate verificate pe textul brut `gen-40`) ─────────────
const FEATURED_BROKEN_SPECS = [
  {
    id: 'F-000001',
    natural_key: 'repealed_act|cod-muncii-2003|art-118^1|lege-277-2010|art-3',
    note: 'Art. 118^1 a intrat în Codul muncii în iulie 2023, prin Legea nr. 241/2023. Trimite la Legea nr. 277/2010, care se aplica atunci, dar a fost abrogată la 1 ianuarie 2024 prin Legea nr. 196/2016.',
  },
  {
    id: 'F-000022',
    natural_key: 'internal_repealed_unit|cod-fiscal-2015|art-68|cod-fiscal-2015|art-27/alin-7/lit-b',
    note: 'Plafonul dobânzilor deductibile pentru împrumuturi în valută (PFA) trimite încă la art. 27 alin. (7) lit. b), articol abrogat integral din 1 ianuarie 2018 prin OUG nr. 79/2017.',
  },
  {
    id: 'F-000065',
    natural_key: 'repealed_act|cod-amenajarii-2026|art-197|lege-95-2016|',
    note: 'Codul amenajării (adoptat în august 2026) trimite activ la Legea nr. 95/2016 privind ANANP, abrogată cu aproape doi ani înainte prin OUG nr. 103/2024.',
  },
  {
    id: 'F-000571',
    natural_key: 'missing_unit|lege-100-2016|art-79|lege-78-2000|art-181',
    note: 'Art. 79 alin. (1) lit. c) din Legea nr. 100/2016 tipărește „art. 181 - 185 din Legea nr. 78/2000” (indice pierdut pentru art. 18^1–18^5); Legea nr. 78/2000 are doar 33 de articole.',
  },
  {
    id: 'F-001346',
    natural_key: 'missing_unit|og-2-2001|art-34|cod-de-procedura-civila-2010|art-236^1',
    note: 'Art. 34 alin. (1) din OG nr. 2/2001 exclude aplicarea „art. 236^1 din Codul de procedură civilă”, articol din vechiul Cod din 1865 care nu există în Legea nr. 134/2010.',
  },
];

const featuredBrokenNoteByKey = new Map(FEATURED_BROKEN_SPECS.map((s) => [s.natural_key, s.note]));

// Un caz infirmat la verificare nu se publică, orice listă scrisă de mână l-ar cere (F-000773, 21 decembrie 2026: Legea
// nr. 296/2023 doar cita titlul OUG nr. 41/2022, iar auditul spunea deja FP).
const rejectedKeys = new Set(audit.items.filter((it) => it.verdict === 'FP').map(findingKeyOf));
const featuredFinding = (spec) => (rejectedKeys.has(spec.natural_key) ? null : lookupFinding(spec));

const featuredBroken = FEATURED_BROKEN_SPECS.flatMap((spec) => {
  const f = featuredFinding(spec);
  if (!f) {
    dropped.push(`vitrină legislație ${spec.id} (${spec.natural_key})`);
    return [];
  }
  return [{
    id: f.id,
    check: f.check,
    source_slug: f.source.slug,
    source_cite: f.source.cite,
    source_unit: f.source.unit_id,
    target_slug: f.target.slug,
    target_cite: f.target.cite,
    target_unit: f.target.unit_id,
    ref_raw: f.ref?.raw ?? '',
    quote: snippetAround(f.ref?.sentence, f.ref?.raw, 320),
    broken_by: f.blame?.broken_by_cite ?? null,
    broken_on: f.blame?.broken_on ?? null,
    inserted_after_break: Boolean(f.blame?.inserted_after_break),
    inserted_by: f.blame?.inserted_by_cite ?? null,
    inserted_on: f.blame?.inserted_on ?? null,
    note: spec.note,
  }];
});

// ─── 2. Auto-referințe verificate pe textele originale din Monitorul Oficial ────────────────────────────────────
// Definițiile lexicale (Codul vamal art. 4 pct. 17 — Codul Vamal al UE; Legea nr. 161/2003 art. 35 — Convenția de la
// Budapesta; Legea nr. 72/2016 art. 3 lit. b)) au fost eliminate: sunt formulări legislative/tratate uzuale, nu defecte.
// `id`: numărul din adresa paginii cazului; cel din rularea de azi (cycles.mjs) se schimbă când apar sau dispar altele.
const VERIFIED_SELF_REF_SPECS = [
  {
    id: 'CY-0009',
    match: (c) => c.check === 'self_reference' && c.nodes[0]?.slug === 'lege-265-2022' && c.nodes[0]?.unit_id === 'art-90',
    headline: 'Art. 90 trimite la „cele prevăzute la art. 90”',
    highlight: 'prevăzute la art. 90',
    kind_label: 'Auto-referință confirmată în MO',
    mo_verification: 'Verificat în textul original din Monitorul Oficial nr. 750 / 26 iulie 2022 (nemodificat ulterior).',
    note: 'Legea registrului comerțului: art. 89 enumeră datele pentru societăți, iar art. 90 trimite la el însuși („art. 90”) în loc de art. 89 — lapsus de numerotare prezent chiar din publicarea inițială.',
  },
  {
    id: 'CY-0007',
    match: (c) =>
      c.check === 'self_reference' && c.nodes[0]?.slug === 'oug-124-2021' && c.nodes[0]?.unit_id === 'art-31/alin-12',
    headline: 'Alin. (12) începe cu „Prevederile alin. (12) nu aduc atingere...”',
    highlight: 'Prevederile alin. (12)',
    kind_label: 'Auto-referință confirmată în MO',
    mo_verification: 'Verificat în textul original din Monitorul Oficial nr. 1178 / 14 decembrie 2021 (nemodificat ulterior).',
    note: 'OUG nr. 124/2021 (cadrul financiar PNRR), art. 31: alin. (12) ar fi trebuit să trimită la măsura din alin. (11), dar își citează propriul număr — prezent chiar în forma publicată în Monitorul Oficial.',
  },
];

const featuredCycles = VERIFIED_SELF_REF_SPECS.flatMap((spec) => {
  const c = cycleFindings.find(spec.match);
  if (!c) {
    dropped.push(`auto-referință ${spec.headline}`);
    return [];
  }
  return [{
    id: spec.id,
    check: c.check,
    cycle_length: c.cycle_length,
    kind_label: spec.kind_label,
    headline: spec.headline,
    highlight: spec.highlight,
    mo_verification: spec.mo_verification,
    note: spec.note,
    nodes: c.nodes.map((n) => ({
      slug: n.slug,
      cite: n.cite,
      unit_id: n.unit_id,
      defined_term: n.defined_term,
      text: n.text.slice(0, 320),
    })),
  }];
});

// ─── 3. Proiecte în Parlament verificate vizual pe PDF-urile oficiale ───────────────────────────────────────────
const billAuditById = new Map();
for (const item of billAudit.items) {
  if (item.verdict === 'TP') billAuditById.set(item.id, { ...item, source_tag: 'audit_pdf' });
}
for (const item of billAudit.extra_verified_outside_sample ?? []) {
  if (item.verdict === 'TP') billAuditById.set(item.id, { ...item, source_tag: 'verificat_pdf' });
}
// Verificate zilnic de Gemini pe paginile PDF (verify-bill-findings.mjs), în afara eșantionului de audit.
for (const item of billAudit.auto_verified ?? []) {
  if (item.verdict === 'TP') billAuditById.set(item.id, { ...item, source_tag: 'verificat_pdf' });
}

const BILL_SPOTLIGHT_SPECS = [
  {
    id: 'BL-0005',
    tag: 'Număr de lege greșit în Art. I',
    note: 'Verificat pe PDF (forma_initiatorului_pl142.pdf, pp. 1–2): titlul vizează Codul de procedură penală (Legea nr. 135/2010), dar Art. I tipărește literal „Legea nr. 135/ 2020”.',
  },
  {
    id: 'BL-0031',
    tag: 'Lege greșită + articol greșit (verificat pe PDF)',
    note: 'Verificat pe PDF (forma_initiatorului_pl466.pdf, pp. 1–2): nu este eroare de OCR — tiparul scrie literal „Legea audiovizualului nr.54/2002” atât la Art. I, cât și la Art. II (în titlu: 504/2002), iar textul propus începe cu „Art.84”.',
  },
  {
    id: 'BL-0018',
    tag: 'Pe ordinea de zi: modifică vechiul Cod silvic',
    note: 'Verificat pe PDF (forma_senat_se325.pdf, p. 1): modifică art. 68 alin. (2^1) din Legea nr. 46/2008 (vechiul Cod silvic), abrogată la 12 ianuarie 2025 de noul Cod silvic (Legea nr. 331/2024).',
  },
  {
    id: 'BL-0004',
    tag: 'Coliziune de numerotare în Codul fiscal',
    note: 'Verificat pe PDF (forma_senat_se109.pdf, p. 1): introduce alin. (4^3)–(4^5) după alin. (4^2) la art. 68 din Codul fiscal, dar între timp numărul (4^3) a fost folosit de Legea nr. 202/2026, care se aplică de la 1 ianuarie 2027.',
  },
  {
    id: 'BL-0061',
    tag: 'Coliziune în Codul de procedură civilă',
    note: 'Verificat pe PDF (forma_initiatorului_pl730.pdf, p. 2): propune introducerea unui „nou alineat, alin. (5)” după alin. (4) la art. 663, fără renumerotare, deși alin. (5) există deja.',
  },
  {
    id: 'BL-0015',
    tag: 'Modifică o literă abrogată din Codul fiscal',
    note: 'Verificat pe PDF (forma_initiatorului_pl295.pdf, p. 1): depus în decembrie 2025, modifică art. 456 alin. (2) lit. i) din Codul fiscal, abrogată între timp, la 30 ianuarie 2026, prin OG nr. 6/2026.',
  },
  {
    id: 'BL-0009',
    tag: 'Citează o lege abrogată în 2024',
    note: 'Verificat pe PDF (forma_initiatorului_pl222.pdf, p. 1): introduce în Codul de procedură fiscală o definiție care trimite la Legea nr. 455/2001 privind semnătura electronică, abrogată în octombrie 2024 prin Legea nr. 214/2024.',
  },
  {
    id: 'BL-0060',
    tag: 'Numerotare de dinainte de republicarea din 2015',
    note: 'Verificat pe PDF (forma_initiatorului_pl726.pdf, p. 3): aflat pe ordinea de zi, modifică „art. 665 alin. (4)” (încuviințarea executării silite), care după republicarea din 2015 este art. 666 alin. (4).',
  },
];

const featuredBills = BILL_SPOTLIGHT_SPECS.flatMap((spec) => {
  const v = billAuditById.get(spec.id);
  const b = v ? lookupBillFinding(v) : null;
  if (!b) {
    dropped.push(`vitrină proiect ${spec.id}`);
    return [];
  }
  const billPath = billPathOf(b.bill.slug, b.bill.chamber);
  return [{
    id: v.id,
    check: b.check,
    tag: spec.tag,
    note: spec.note,
    pdf_ref: `${v.pdf_file} (p. ${v.pdf_pages})`,
    bill_id: b.bill.bill_id,
    bill_slug: b.bill.slug,
    bill_path: billPath,
    bill_title: b.bill.title,
    chamber: b.bill.chamber,
    stage: b.bill.stage,
    registered: filedOn(b.bill, { items: filings }),
    bill_unit: b.bill.unit_id,
    target_slug: b.target.slug,
    target_cite: b.target.cite,
    target_unit: b.target.unit_id,
    quote: b.quote.slice(0, 300),
    existing: b.target.existing_text ? b.target.existing_text.slice(0, 220) : null,
    broken_by: b.blame?.broken_by_cite ?? null,
    broken_on: b.blame?.broken_on ?? null,
  }];
});

// ─── 4. Lista publică a constatărilor: STRICT rândurile verificate manual (0 rânduri neverificate!) ──────────────

// 4a. Legislație: 35 TP strict-live rupte + 8 TP redirecționate din auditul pe 92 cazuri + 4 vitrină verificate suplimentar
const verifiedBrokenMap = new Map();

const toVerifiedBrokenRow = (f, verificationSource, verificationNote) => {
  const row = {
    id: f.id,
    ch: f.check,
    cl: f.classification === 'stale_redirected' ? 'r' : 'b',
    vs: verificationSource,
    vn: verificationNote,
    ss: f.source.slug,
    sc: f.source.cite,
    sk: f.source.kind,
    su: f.source.unit_id,
    ts: f.target.slug,
    tc: f.target.cite,
    rw: oneLine(f.ref?.raw),
    q: snippetAround(f.ref?.sentence, f.ref?.raw),
  };
  if (f.target.unit_id) row.tu = f.target.unit_id;
  if (f.blame?.broken_by_cite) row.bb = f.blame.broken_by_cite;
  if (f.blame?.broken_on) row.bo = f.blame.broken_on;
  if (f.blame?.inserted_after_break) {
    row.ab = 1;
    if (f.blame.inserted_after_break_kind) row.ak = f.blame.inserted_after_break_kind;
    if (f.blame.inserted_by_cite) row.ib = f.blame.inserted_by_cite;
    if (f.blame.inserted_on) row.io = f.blame.inserted_on;
  }
  if (f.redirect) row.rd = f.redirect.act_cite;
  return row;
};

for (const item of audit.items) {
  if (item.corpus_group !== 'confirmed_in_force') continue;
  if (item.bucket === 'internal_missing_unit:broken') continue;
  if (item.verdict !== 'TP' || !item.strict_live) continue;
  // `de_lamurit`: poate nu e greșeală (motivul e scris lângă verdict). Nu apare pe pagină până nu se lămurește.
  if (item.de_lamurit) continue;
  const f = lookupFinding(item);
  if (!f) continue;
  const nk = findingKeyOf(f);
  // Notele din audit sunt de lucru, în engleză: pe pagină apar doar cele scrise în română.
  const note = featuredBrokenNoteByKey.get(nk) ?? NOTE_RO.get(nk) ?? '';
  // Numărul din registru, ca la proiecte și la suprapuneri: cel din rularea de azi se schimbă când apar sau dispar alte
  // semnalări (F-000387 era F-000411 cu cinci zile înainte), iar linkul unui caz ar ajunge la altul.
  verifiedBrokenMap.set(nk, { ...toVerifiedBrokenRow(f, 'audit_esantion', note), id: item.finding_id });
}

for (const spec of FEATURED_BROKEN_SPECS) {
  if (verifiedBrokenMap.has(spec.natural_key)) continue;
  const f = featuredFinding(spec);
  if (!f) continue;
  verifiedBrokenMap.set(spec.natural_key, { ...toVerifiedBrokenRow(f, 'verificat_vitrina', spec.note), id: spec.id });
}

// Vitrina poartă aceleași numere ca lista: pagina caută rândul după id.
for (const f of featuredBroken) f.id = verifiedBrokenMap.get(findingKeyOf(f))?.id ?? f.id;

const kindRank = { cod: 0, lege: 1, oug: 2, og: 3, hg: 4 };
const verifiedBrokenRows = [...verifiedBrokenMap.values()].sort((a, b) => {
  if (a.cl !== b.cl) return a.cl === 'b' ? -1 : 1;
  if ((a.ab ?? 0) !== (b.ab ?? 0)) return (b.ab ?? 0) - (a.ab ?? 0);
  const ka = kindRank[a.sk] ?? 5;
  const kb = kindRank[b.sk] ?? 5;
  if (ka !== kb) return ka - kb;
  return a.sc.localeCompare(b.sc, 'ro');
});

// Proiectul se potrivea cu legea când a fost depus, dacă legea s-a schimbat după aceea (prevederea abrogată, sau numărul
// ocupat de o lege nouă): e „depășit”, nu greșit. `dp` = ziua din care se aplică schimbarea. Când schimbarea nu se aplică
// încă sau nu știm ziua, dar actul care o face a apărut după depunere, `dp` e ziua apariției (pa) și `da` ziua aplicării.
const undated = [];
const overtaken = (b, filed) => {
  const t = b.target.taken;
  const on = t ? t.on : (b.blame?.broken_on ?? null);
  const published = t ? t.published_on : (b.blame?.published_on ?? null);
  if (filed && on && on <= summary.data_date) return on > filed ? { dp: on } : {};
  if (filed && published && published > filed) return { dp: published, pa: 1, ...(on ? { da: on } : {}) };
  // Greșit de la început: legea nouă apăruse deja, forma legii de la depunere arăta deja ca azi sau prevederea n-a existat.
  const inForm = t ? t.in_form : b.blame?.vanished_in_form;
  if (filed && ((on && published) || t?.always || (inForm && inForm <= filed) || (!t && !b.blame?.broken_by_cite))) return {};
  undated.push(`${b.bill.bill_id} → ${b.target.slug} ${b.target.unit_id ?? ''}${filed ? '' : ' (depunerea)'}`);
  return {};
};

// 4b. Proiecte parlamentare: STRICT cele TP verificate pe PDF care apar și azi în semnalări (aceeași cheie naturală);
// un proiect închis, corectat sau renumerotat iese de pe pagină în loc să rămână cu o notă veche.
const verifiedBillRows = [...billAuditById.values()]
  .flatMap((v) => {
    const b = lookupBillFinding(v);
    if (!b) {
      dropped.push(`proiect ${v.id} (${v.bill_slug} → ${v.target_slug} ${v.target_unit_id ?? ""})`);
      return [];
    }
    const filed = filedOn(b.bill, { items: filings });
    return [{
      id: v.id,
      ch: b.check,
      vs: v.source_tag,
      pdf: `${v.pdf_file} (p. ${v.pdf_pages})`,
      vn: plainBillNote(v.note),
      bi: b.bill.bill_id,
      bs: b.bill.slug,
      bp: billPathOf(b.bill.slug, b.bill.chamber),
      bt: b.bill.title,
      cm: b.bill.chamber,
      st: b.bill.stage,
      rg: filed ?? '',
      bu: b.bill.unit_id,
      ts: b.target.slug,
      tc: b.target.cite,
      tu: b.target.unit_id ?? '',
      q: snippetOnUnit(b.quote, b.target.unit_id),
      ex: cutAtWord(b.target.existing_text ?? b.target.unit_text ?? ''),
      bb: b.blame?.broken_by_cite ?? '',
      bo: b.blame?.broken_on ?? '',
      ...overtaken(b, filed),
      ...(BILL_HEADLINE.has(v.id) ? { hl: BILL_HEADLINE.get(v.id) } : {}),
      ...(BILL_WRONG_LAW.has(v.id) ? { wl: 1 } : {}),
      ...wrongNumberQuote(v.id, b.bill.slug, b.quote),
      ...(pdfUrlFor(b.bill.slug, v.pdf_file) ? { pu: pdfUrlFor(b.bill.slug, v.pdf_file) } : {}),
      ...(firstPage(v.pdf_pages) ? { pg: firstPage(v.pdf_pages) } : {}),
    }];
  })
  .sort((a, b) => a.bi.localeCompare(b.bi, 'ro'));

// 4c. Auto-referințe: STRICT cele 2 verificate pe textele originale din Monitorul Oficial
const verifiedCycleRows = featuredCycles.map((fc) => {
  const raw = cycleFindings.find(VERIFIED_SELF_REF_SPECS.find((s) => s.id === fc.id).match);
  return {
    id: fc.id,
    ch: fc.check,
    ln: fc.cycle_length,
    mo: fc.mo_verification,
    vn: fc.note,
    ns: raw.nodes.map((n) => ({
      s: n.slug,
      c: n.cite,
      u: n.unit_id,
      t: n.defined_term ?? '',
      tx: (n.text ?? '').slice(0, 280),
    })),
    es: raw.edges.map((e) => ({
      f: e.from_unit,
      t: e.to_unit,
      r: e.raw,
      s: (e.sentence ?? '').slice(0, 280),
    })),
  };
});

// 4d. Conflicte multi-proiect: STRICT cele verificate vizual pe PDF-urile oficiale ale ambelor proiecte (potrivire prin cheie naturală!)
const conflictRawByKey = new Map(conflictRowsRaw.map((c) => [conflictKeyOf(c), c]));
// Notele și rezumatele afișate, fără stadiul de azi al proiectelor (cardul îl arată la zi) și fără jargon; verificarea
// rămâne cea din bill-conflicts-audit.json. Conflictele verificate de acum înainte au deja textul scris așa.
const conflictTextPath = path.join(ROOT, 'scripts/trimiteri/audits/conflict-text-ro.json');
const conflictTextByKey = new Map(Object.entries(fs.existsSync(conflictTextPath) ? JSON.parse(fs.readFileSync(conflictTextPath, 'utf8')).items ?? {} : {}));

const verifiedConflictRows = (conflictAudit?.items ?? [])
  .filter((it) => it.verdict === "TP")
  .flatMap((it) => {
    // Doar conflictele care se văd și azi între aceleași proiecte: unul adoptat, respins sau corectat iese de pe pagină.
    const raw = conflictRawByKey.get(it.natural_key ?? conflictKeyOf(it));
    if (!raw) {
      dropped.push(`conflict ${it.id} (${it.natural_key ?? conflictKeyOf(it)})`);
      return [];
    }
    const rawBillBySlug = new Map((raw?.bills ?? []).map((b) => [b.slug, b]));
    const shown = conflictTextByKey.get(it.natural_key ?? conflictKeyOf(it));
    return [{
      // Numărul din registru, nu cel din rularea de azi: al doilea se schimbă zilnic și ar ajunge la alt caz.
      id: it.id,
      conflict_kind: it.conflict_kind,
      // Ce s-a văzut pe PDF bate ce a dedus detectorul din textul recunoscut automat.
      divergent_texts: typeof it.divergent_texts === 'boolean' ? it.divergent_texts : Boolean(raw?.divergent_texts),
      target_slug: it.target_slug,
      target_cite: it.target_cite,
      target_unit: it.target_unit_id,
      note: shown?.note ?? it.note,
      bills: it.bills.map((b) => {
        const rb = rawBillBySlug.get(b.slug);
        return {
          slug: b.slug,
          bill_id: b.bill_id,
          bill_path: billPathOf(b.slug, rb?.chamber ?? null),
          stage: rb?.stage ?? (b.slug.startsWith('plx-') ? 'la Cameră' : 'la Senat'),
          op: b.op,
          unit_id: b.unit_id,
          pdf_ref: `${b.pdf_file} (p. ${b.pdf_page})`,
          ...(pdfUrlFor(b.slug, b.pdf_file) ? { pdf_url: pdfUrlFor(b.slug, b.pdf_file) } : {}),
          ...(firstPage(b.pdf_page) ? { pdf_page: firstPage(b.pdf_page) } : {}),
          summary: shown?.summaries?.[b.slug] ?? b.summary,
        };
      }),
    }];
  });

// Cât de des greșește programul: din eșantionul tras la întâmplare și judecat rând cu rând (sample-audit.mjs scrie ce e de
// citit, verdictele stau în audits/esantion.json). Ponderat: fiecare tip contează cât semnalările lui, nu cât eșantionul.
const esantion = readJson(resolveAuditFile('esantion.json', OUT_DIR));
const sampleRows = Object.entries(esantion.pools).map(([check, pool]) => {
  const judged = esantion.items.filter((it) => it.type === check);
  const tp = judged.filter((it) => it.verdict === 'TP').length;
  return { check, pool_size: pool, n: judged.length, tp, precision: tp / judged.length };
});
const sampleTotal = (rows) => ({
  sample_n: rows.reduce((a, r) => a + r.n, 0),
  sample_tp: rows.reduce((a, r) => a + r.tp, 0),
  precision: rows.reduce((a, r) => a + r.precision * r.pool_size, 0) / rows.reduce((a, r) => a + r.pool_size, 0),
});
const billSample = sampleRows.filter((r) => r.check.startsWith('bill_'));
const lawSample = sampleRows.filter((r) => !r.check.startsWith('bill_'));
const sampleOf = (check) => {
  const r = lawSample.find((x) => x.check === check);
  return `${r.tp}/${r.n}`;
};
// Actele fără istoric și trimiterile interne „inexistente” nu se publică; ultima lor verificare e din 10 decembrie 2026.
const oldBucket = (test) => {
  const rows = Object.entries(audit.per_bucket).filter(([k]) => test(k)).map(([, v]) => v);
  return { sample_n: rows.reduce((a, r) => a + r.n, 0), sample_tp: rows.reduce((a, r) => a + r.tp, 0) };
};

const cfTotals = summary.groups.confirmed_in_force.totals;
const cfBy = summary.groups.confirmed_in_force.by_check_and_classification;
const unkTotals = summary.groups.unknown_not_repealed.totals;
const unkBy = summary.groups.unknown_not_repealed.by_check_and_classification;
const unkRedirected = Object.entries(unkBy).reduce((n, [k, v]) => n + (k.endsWith(':stale_redirected') ? v : 0), 0);

// 4e. Trimiterile din frazele publicate devin legături: fiecare lege, articol sau proiect pomenit are o fișă (ce scria,
// când și prin ce a fost abrogat, prevederea care a abrogat) în data/trimiteri-refs.json, iar rândurile primesc
// pozițiile lor în text (…r) și cheile fișelor pentru titlurile compuse pe pagină (ks/kt/kb).
const REFS_PATH = path.join(ROOT, 'data/trimiteri-refs.json');
let cards = fs.existsSync(REFS_PATH) ? readJson(REFS_PATH) : {};
if (hasActeArchive()) {
  const refStore = openStore(ACTE_DIR);
  try {
    const billPaths = new Map();
    for (const r of verifiedBillRows) if (billKey(r.bi)) billPaths.set(billKey(r.bi), r.bp);
    for (const c of verifiedConflictRows) for (const b of c.bills) if (billKey(b.bill_id)) billPaths.set(billKey(b.bill_id), b.bill_path);
    const refs = createTextRefs(refStore, { dataDate: summary.data_date, billPaths });
    const put = (row, field, text, ctx) => {
      const sp = text ? refs.spans(text, ctx) : [];
      if (sp.length) row[field] = sp;
    };
    const keys = (row, entries) => {
      for (const [field, k] of entries) if (k) row[field] = k;
    };
    const top = (uid) => (uid ? uid.split('/')[0] : null);
    for (const r of verifiedBrokenRows) {
      put(r, 'vnr', r.vn, { slug: r.ts, bareSlug: r.ts, bareArt: top(r.tu) });
      keys(r, [['ks', refs.keyFor(r.ss, r.su)], ['kt', refs.keyFor(r.ts, r.tu)], ['kb', r.bb ? refs.repealKeyFor(r.ts, r.tu) : null]]);
    }
    for (const r of verifiedBillRows) {
      // La un număr de lege greșit, ținta din date e legea greșită: articolele pomenite singure nu sunt ale ei.
      const ctx = r.wl ? { slug: r.ts } : { slug: r.ts, bareSlug: r.ts, bareArt: top(r.tu) };
      put(r, 'hlr', r.hl, ctx);
      put(r, 'vnr', r.vn, ctx);
      keys(r, [['kt', refs.keyFor(r.ts, r.tu)], ['kb', r.bb ? refs.repealKeyFor(r.ts, r.tu) : null]]);
    }
    for (const c of verifiedConflictRows) {
      const ctx = { slug: c.target_slug, bareSlug: c.target_slug, bareArt: top(c.target_unit) };
      put(c, 'nr', c.note, ctx);
      for (const b of c.bills) put(b, 'sr', b.summary, ctx);
      keys(c, [['kt', refs.keyFor(c.target_slug, c.target_unit)]]);
    }
    for (const r of verifiedCycleRows) {
      put(r, 'vnr', r.vn, { slug: r.ns?.[0]?.s, bareSlug: r.ns?.[0]?.s, bareArt: '*' });
      for (const n of r.ns ?? []) keys(n, [['k', refs.keyFor(n.s, n.u)]]);
    }
    cards = refs.cards();
  } finally {
    refStore.close?.();
  }
}

// 4f. Un caz care se contrazice sau nu-și arată trimiterea rămâne în afara paginii până e corectat (case-checks.mjs).
const verifiedRows = { broken: verifiedBrokenRows, bills: verifiedBillRows, cycles: verifiedCycleRows, conflicts: verifiedConflictRows };
const shown = await casesOf({ verified_rows: verifiedRows }, cards);
const faults = caseFaults(verifiedRows, { cards, dates: readJson(resolveAuditFile('date-legi.json', OUT_DIR)).items, ...shown });
if (faults.size > MAX_HELD) throw new Error(`${faults.size} cazuri nu trec verificările, prea multe ca să fie greșeala lor: ${[...faults].slice(0, 3).map(([id, why]) => `${id}: ${why[0]}`).join('; ')}`);
const billOf = new Map(verifiedBillRows.map((r) => [r.id, r]));
const held = shown.rows.filter((r) => faults.has(r.id)).map((r) => ({ id: r.id, name: r.name, place: r.place, path: billOf.get(r.id)?.bp ?? null, why: faults.get(r.id) }));
for (const rows of [verifiedBrokenRows, verifiedBillRows, verifiedCycleRows, verifiedConflictRows, featuredBroken, featuredCycles, featuredBills]) {
  rows.splice(0, rows.length, ...rows.filter((r) => !faults.has(r.id)));
}
// Legile fără nume scris de mână apar cu titlul oficial; raportul zilei le cere numele.
const unnamed = missingLaws({ verified_rows: verifiedRows }, cards);

const verifiedBrokenCount = verifiedBrokenRows.filter((r) => r.cl === 'b').length;
const verifiedRedirectedCount = verifiedBrokenRows.filter((r) => r.cl === 'r').length;

const payload = {
  meta: {
    generated_at: new Date().toISOString(),
    data_generation: summary.data_generation,
    data_date: summary.data_date,
    scan_runtime_ms: summary.runtime_ms,
    bill_lint_runtime_ms: billSummary.runtime_ms,
    cycles_runtime_ms: cycleSummary.runtime_ms,
    publish_policy: 'only_hand_verified_findings_and_measured_totals',
  },
  kpis: {
    active_group: {
      acts_total: cfTotals.corpus_acts,
      acts_with_text: cfTotals.corpus_with_text,
      units_scanned: cfTotals.units_scanned,
      refs_resolved: cfTotals.refs_unit_resolved + cfTotals.mentions_act_resolved,
      broken_high_precision: activeBrokenOnly.length,
      broken_distinct_acts: distinctBrokenActs,
      stale_redirected: activeRedirected.length,
      inserted_after_break: insertedBroken.length,
      enacted_after_break: enactedAfterBreak,
      amended_after_break: amendedAfterBreak,
      noisy_internal_missing: { count: cfBy['internal_missing_unit:broken'] ?? 0, ...oldBucket((k) => k === 'confirmed_in_force|internal_missing_unit:broken') },
      // Ultimul rând din tabel (acoperite de o lege nouă) nu e printre cele numărate ca rupte.
      ...sampleTotal(lawSample.filter((r) => r.check !== 'stale_redirected')),
      verified_public_broken: verifiedBrokenCount,
      verified_public_redirected: verifiedRedirectedCount,
    },
    unknown_not_repealed: {
      acts_total: unkTotals.corpus_acts,
      acts_with_text: unkTotals.corpus_with_text,
      findings_total: summary.groups.unknown_not_repealed.findings_total,
      broken_raw: summary.groups.unknown_not_repealed.findings_total - unkRedirected,
      stale_redirected: unkRedirected,
      ...oldBucket((k) => k.startsWith('unknown_not_repealed|')),
    },
    bills: {
      pending_linted: billSummary.stats.pending_bills_linted,
      closed_skipped: billSummary.stats.closed_bills_skipped,
      senat: billSummary.stats.by_chamber.senat,
      camera: billSummary.stats.by_chamber.camera,
      points_scanned: billSummary.stats.points_scanned,
      findings_total: billSummary.findings_total,
      distinct_bills: billSummary.distinct_bills_flagged,
      by_check: billSummary.stats.findings_by_check,
      ...sampleTotal(billSample),
      verified_public_count: verifiedBillRows.length,
      verified_overtaken: verifiedBillRows.filter((r) => r.dp).length,
    },
    ...(conflictSummary
      ? {
          conflicts: {
            distinct_initiatives: conflictSummary.stats.distinct_initiatives,
            conflicts_total: conflictSummary.stats.conflicts_total,
            by_kind: conflictSummary.stats.conflicts_by_kind,
            distinct_bills_involved: conflictSummary.stats.distinct_bills_involved,
            distinct_target_acts: conflictSummary.stats.distinct_target_acts,
            verified_public_count: verifiedConflictRows.length,
          },
        }
      : {}),
    cycles: {
      acts_scanned: cycleSummary.corpus.acts_with_text,
      sub_unit_nodes: cycleSummary.corpus.sub_unit_nodes,
      edges: cycleSummary.corpus.total_unit_edges,
      by_check: cycleSummary.findings_by_check,
      verified_self_refs_count: verifiedCycleRows.length,
    },
  },
  breakdown: [
    ...['repealed_act', 'repealed_unit', 'internal_repealed_unit', 'missing_unit'].map((key) => ({ key, count: cfBy[`${key}:broken`] ?? 0, sample: sampleOf(key) })),
    { key: 'stale_redirected', count: activeRedirected.length, sample: sampleOf('stale_redirected') },
  ],
  sample: { drawn_on: esantion.drawn_on, judged_by: esantion.judged_by },
  featured: {
    broken: featuredBroken,
    cycles: featuredCycles,
    bills: featuredBills,
  },
  verified_rows: {
    broken: verifiedBrokenRows,
    bills: verifiedBillRows,
    cycles: verifiedCycleRows,
    conflicts: verifiedConflictRows,
  },
};

// Fiecare citat publicat trebuie să conțină trimiterea semnalată (altfel cititorul nu o vede).
const quoteMisses = verifiedBrokenRows.filter((r) => r.rw && r.q && !r.q.includes(r.rw)).map((r) => r.id);
if (quoteMisses.length) console.warn(`[build-site-data] ATENȚIE: citate fără trimiterea semnalată: ${quoteMisses.join(', ')}`);
fs.mkdirSync(path.dirname(TARGET_PATH), { recursive: true });
// Numerele proiectelor vin din cdep.ro când „PL-x”, când „Pl-x”; pe pagină le scriem la fel peste tot.
const sameBillIds = (k, v) => (typeof v === 'string' && /bill_id$|^bid?$/.test(k) ? v.replace(/^PL-x\b/, 'Pl-x') : v);
// Pagina unui caz care iese azi de pe listă rămâne, cu ultima dovadă publicată (incheiate.mjs). Registrele spun care mai sunt
// adevărate; unul infirmat între timp rămâne fără dovadă.
const confirmed = new Set([
  ...audit.items.filter((it) => it.verdict === 'TP' && it.strict_live && !it.de_lamurit).map((it) => it.finding_id),
  ...FEATURED_BROKEN_SPECS.filter((s) => !rejectedKeys.has(s.natural_key)).map((s) => s.id),
  ...billAuditById.keys(),
  ...(conflictAudit?.items ?? []).filter((it) => it.verdict === 'TP').map((it) => it.id),
  ...VERIFIED_SELF_REF_SPECS.map((s) => s.id),
]);
const closed = closeCases({
  old: fs.existsSync(CLOSED_PATH) ? readJson(CLOSED_PATH) : null,
  before: fs.existsSync(TARGET_PATH) ? readJson(TARGET_PATH).verified_rows : null,
  now: verifiedRows,
  confirmed,
  held: new Set(faults.keys()),
  day: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' }),
});
fs.writeFileSync(CLOSED_PATH, JSON.stringify(closed, sameBillIds) + '\n', 'utf8');
console.log(`[build-site-data] Cazuri ieșite de pe listă, cu pagina păstrată: ${Object.keys(closed.cases).length}`);
fs.writeFileSync(TARGET_PATH, JSON.stringify(payload, sameBillIds) + '\n', 'utf8');
fs.writeFileSync(REFS_PATH, JSON.stringify(cards) + '\n', 'utf8');
console.log(`[build-site-data] Fișe pentru trimiterile din fraze: ${Object.keys(cards).length} (${(fs.statSync(REFS_PATH).size / 1024).toFixed(1)} KB)`);
fs.writeFileSync(HELD_PATH, JSON.stringify({ at: payload.meta.generated_at, held, unnamed }, null, 2) + '\n', 'utf8');
for (const h of held) console.log(`[build-site-data] Oprit de pe pagină: ${h.id} (${h.place}): ${h.why.join('; ')}`);
if (unnamed.length) console.log(`[build-site-data] Legi fără nume scris de mână (LAWS, în src/lib/trimiteri-topics.ts): ${unnamed.map((l) => `${l.slug}, acum „${l.name}”, la „${l.topic}”`).join('; ')}`);
for (const r of verifiedBrokenRows) if (r.bb && !r.bo) undated.push(`${r.sc} → ${r.ts} ${r.tu ?? ''}`);
if (undated.length) console.log(`[build-site-data] Fără o zi sigură a schimbării (de citit în lege și de trecut în audits/date-legi.json): ${undated.join('; ')}`);
if (dropped.length) console.log(`[build-site-data] Nepublicate (nu mai apar azi cu aceeași cheie): ${dropped.join("; ")}`);
const kb = (fs.statSync(TARGET_PATH).size / 1024).toFixed(1);
console.log(
  `[build-site-data] Wrote ${TARGET_PATH} (${kb} KB) — STRICTLY VERIFIED ROWS ONLY: ` +
    `${verifiedBrokenRows.length} legislation (${verifiedBrokenCount} broken + ${verifiedRedirectedCount} redirected), ` +
    `${verifiedBillRows.length} PDF-verified bills, ${verifiedConflictRows.length} PDF-verified multi-bill conflicts, ${verifiedCycleRows.length} MO-verified self-refs.`,
);
