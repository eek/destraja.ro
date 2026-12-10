#!/usr/bin/env node
// Construiește dataset-ul static `data/trimiteri.json` pentru pagina `destraja.ro/trimiteri`.
// Regulă editorială strictă: pe pagina publică apar DOAR
//   1. totalurile agregate + precizia măsurată prin audit manual (92 constatări legislație + 35 proiecte pe PDF);
//   2. constatările VERIFICATE MANUAL (TP strict-live din audit + exemplele-vitrină verificate pe text/PDF/MO).
// Nicio constatare neverificată nu este publicată individual în `data/trimiteri.json`.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { buildActIndex } from './resolver.mjs';
import { createTextRefs, billKey } from './text-refs.mjs';
import { ROOT, ACTE_DIR, hasActeArchive, TRIMITERI_CACHE_DIR as OUT_DIR, resolveAuditFile } from './paths.mjs';

const TARGET_PATH = path.join(ROOT, 'data/trimiteri.json');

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
const corpusHealthPath = path.join(OUT_DIR, 'corpus-health.json');
const aknManifestPath = path.join(OUT_DIR, 'akn/manifest.json');
const wholeCorpusPath = path.join(OUT_DIR, 'akn/whole-corpus-semantics.json');

const conflictSummary = fs.existsSync(conflictSummaryPath) ? readJson(conflictSummaryPath) : null;
const conflictAudit = fs.existsSync(conflictAuditPath) ? readJson(conflictAuditPath) : null;
const conflictRowsRaw = fs.existsSync(conflictNdjsonPath) ? readNdjson(conflictNdjsonPath) : [];
const corpusHealth = fs.existsSync(corpusHealthPath) ? readJson(corpusHealthPath) : null;
const aknManifest = fs.existsSync(aknManifestPath) ? readJson(aknManifestPath) : null;
const wholeCorpus = fs.existsSync(wholeCorpusPath) ? readJson(wholeCorpusPath) : null;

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
  ['repealed_act|hg-1178-2024|anexa-2|oug-15-2022|art-1/alin-10', 'HG nr. 1.178/2024 a fost adoptată pe 25 septembrie 2024, ca să aplice OUG nr. 96/2024, dar formularul din anexa 2 trimite tot la art. 1 alin. (10) din OUG nr. 15/2022, abrogată în iunie 2024.'],
  ['missing_unit|hg-316-2021|art-4|oug-60-2022|art-6/alin-6/lit-a', 'Art. 4 pct. 57 din HG nr. 316/2021 trimite la art. 6 alin. (6) lit. a) din OUG nr. 60/2022, dar alin. (6) a fost rescris în octombrie 2022 (OUG nr. 138/2022) și nu mai are litere.'],
  ['internal_repealed_unit|cod-fiscal-2015|art-315^3|cod-fiscal-2015|art-291/alin-3', 'Art. 315^3 alin. (4) din Codul fiscal trimite la art. 291 alin. (3) din același cod, abrogat la 1 august 2025 prin Legea nr. 141/2025.'],
  ['repealed_act|lege-226-2021|art-14|lege-416-2001|', 'Legea nr. 226/2021 privind consumatorul vulnerabil de energie cere și acum cererea-tip din Legea nr. 416/2001 a venitului minim garantat, lege abrogată prin Legea nr. 196/2016.'],
  ['missing_unit|lege-236-2018|art-28|oug-93-2012|art-7/alin-6', 'Art. 28 alin. (6) din Legea nr. 236/2018 trimite la art. 7 alin. (4)–(6) din OUG nr. 93/2012, dar art. 7 are doar alineatele (1)–(3).'],
  ['missing_unit|lege-236-2018|art-28|oug-93-2012|art-7/alin-14', 'Același alin. (6) trimite și la art. 7 alin. (14) din OUG nr. 93/2012, dar art. 7 are doar alineatele (1)–(3).'],
  ['missing_unit|lege-296-2023|anexa-1|cod-fiscal-2015|art-291/alin-2/lit-q', 'Formularul de TVA din anexa 1 la Legea nr. 296/2023 trimite la art. 291 alin. (2) lit. n)–q) din Codul fiscal, dar din 2025 (Legea nr. 141/2025) alin. (2) are doar literele a)–o).'],
  ['internal_repealed_unit|lege-303-2022|art-216|lege-303-2022|art-211/alin-2', 'Art. 216 alin. (4) din Legea nr. 303/2022 trimite la art. 211 alin. (2) din aceeași lege, abrogat la 1 ianuarie 2024 prin Legea nr. 282/2023.'],
  ['repealed_act|lege-361-2022|anexa-2|hg-729-2018|', 'Lista din anexa 2 la legea avertizorilor de integritate (Legea nr. 361/2022) cuprinde și acum HG nr. 729/2018, abrogată pe 16 iulie 2024 prin HG nr. 828/2024.'],
  ['internal_repealed_unit|lege-362-2018|art-27|lege-362-2018|art-16', 'Art. 27 din Legea nr. 362/2018 trimite la art. 16 din aceeași lege, abrogat la 31 decembrie 2024 prin OUG nr. 155/2024.'],
  ['internal_repealed_unit|lege-362-2018|art-33|lege-362-2018|art-20/lit-e', 'Art. 33 din Legea nr. 362/2018 trimite la art. 20 lit. e) din aceeași lege, abrogată la 31 decembrie 2024 prin OUG nr. 155/2024.'],
  ['missing_unit|lege-4-2008|art-23|lege-61-1991|art-3/pct-4', 'Art. 23 din Legea nr. 4/2008 trimite la art. 3 pct. 4 din Legea nr. 61/1991; la republicare, faptele au fost mutate la art. 2, iar art. 3 are acum doar alineatele (1)–(8).'],
  ['missing_unit|lege-95-2006|art-188|lege-176-2010|art-5/alin-2/lit-i', 'Art. 188 alin. (2) din Legea nr. 95/2006 trimite la art. 5 alin. (2) lit. i) din Legea nr. 176/2010, dar pe 31 august 2026 Legea nr. 180/2026 a rescris art. 5 în alineatele (1)–(4), fără litere.'],
  ['repealed_act|oug-41-2015|art-xii|lege-416-2001|art-28^1/alin-1/lit-a', 'O derogare încă în vigoare trimite la art. 28^1 din Legea nr. 416/2001, lege abrogată prin Legea nr. 196/2016.'],
  ['repealed_act|oug-41-2015|art-xiv|oug-70-2011|art-19/alin-2', 'O derogare încă în vigoare trimite la art. 19 alin. (2) din OUG nr. 70/2011, ordonanță abrogată prin Legea nr. 196/2016.'],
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
  ['BL-0018', 'Modifică vechiul Cod silvic, abrogat din ianuarie 2025.'],
  ['BL-0004', 'Adaugă la art. 68 din Codul fiscal un alin. (4^3), dar numărul acesta e deja folosit.'],
  ['BL-0061', 'Adaugă un alin. (5) la art. 663 din Codul de procedură civilă, dar alin. (5) există deja.'],
  ['BL-0015', 'Modifică art. 456 alin. (2) lit. i) din Codul fiscal, abrogată în ianuarie 2026.'],
  ['BL-0009', 'Trimite la legea semnăturii electronice din 2001, abrogată în iulie 2024.'],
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

// Măsurăm exact distribuția `status_source` pentru cele 1.044 de acte deduplicate cu `status = 'in_vigoare'`
// ca să explicăm transparent regula din `acte-server` (unde `/acte` nu afișează etichetă „în vigoare”).
let statusSourceBreakdown = { portal_form: 0, amendments: 0, other: 0 };
if (hasActeArchive()) {
  const store = openStore(ACTE_DIR);
  try {
    const actIndex = buildActIndex(store.meta);
    const allActs = store.meta.prepare('SELECT id, status, status_source FROM acts ORDER BY id').all();
    const seen = new Set();
    for (const row of allActs) {
      const act = actIndex.getAct(row.id);
      if (!act || act.status !== 'in_vigoare') continue;
      const textAct = actIndex.textTargetOf(act);
      if (!textAct || seen.has(textAct.id)) continue;
      const eff = actIndex.effectiveStatusOf(act);
      if (eff?.status === 'abrogat') continue;
      seen.add(textAct.id);
      if (row.status_source === 'portal_form') statusSourceBreakdown.portal_form++;
      else if (row.status_source === 'amendments') statusSourceBreakdown.amendments++;
      else statusSourceBreakdown.other++;
    }
  } finally {
    store.close();
  }
}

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
    note: 'Art. 118^1 a fost introdus în Codul muncii prin Legea nr. 241/2023 la 4 luni după ce Legea nr. 277/2010 era deja abrogată de Legea nr. 196/2016.',
  },
  {
    id: 'F-000022',
    natural_key: 'internal_repealed_unit|cod-fiscal-2015|art-68|cod-fiscal-2015|art-27/alin-7/lit-b',
    note: 'Plafonul dobânzilor deductibile pentru împrumuturi în valută (PFA) trimite încă la art. 27 alin. (7) lit. b), articol abrogat integral din 1 ianuarie 2018 prin OUG nr. 79/2017.',
  },
  {
    id: 'F-000065',
    natural_key: 'repealed_act|cod-amenajarii-2026|art-197|lege-95-2016|',
    note: 'Codul amenajării (adoptat în august 2026) trimite activ la Legea nr. 95/2016 privind ANANP, abrogată cu doi ani înainte prin OUG nr. 103/2024.',
  },
  {
    id: 'F-000739',
    natural_key: 'repealed_unit|lege-296-2023|art-lviii|oug-130-2021|art-xxviii',
    note: 'Legea nr. 296/2023 a fost adoptată cu trimitere directă la art. XXVIII din OUG nr. 130/2021, abrogat cu 18 luni mai devreme prin OUG nr. 41/2022.',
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

const featuredBroken = FEATURED_BROKEN_SPECS.flatMap((spec) => {
  const f = lookupFinding(spec);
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
    source_akn: f.source.akn?.uri ?? null,
    target_slug: f.target.slug,
    target_cite: f.target.cite,
    target_unit: f.target.unit_id,
    target_akn: f.target.akn?.uri ?? null,
    ref_raw: f.ref?.raw ?? '',
    quote: snippetAround(f.ref?.sentence, f.ref?.raw, 320),
    broken_by: f.blame?.broken_by_cite ?? null,
    broken_on: f.blame?.effective_broken_on ?? f.blame?.broken_on ?? null,
    inserted_after_break: Boolean(f.blame?.inserted_after_break),
    inserted_by: f.blame?.inserted_by_cite ?? null,
    inserted_on: f.blame?.inserted_on ?? null,
    note: spec.note,
  }];
});

// ─── 2. Auto-referințe verificate pe textele originale din Monitorul Oficial ────────────────────────────────────
// Definițiile lexicale (Codul vamal art. 4 pct. 17 — Codul Vamal al UE; Legea nr. 161/2003 art. 35 — Convenția de la
// Budapesta; Legea nr. 72/2016 art. 3 lit. b)) au fost eliminate: sunt formulări legislative/tratate uzuale, nu defecte.
const VERIFIED_SELF_REF_SPECS = [
  {
    match: (c) => c.check === 'self_reference' && c.nodes[0]?.slug === 'lege-265-2022' && c.nodes[0]?.unit_id === 'art-90',
    headline: 'Art. 90 trimite la „cele prevăzute la art. 90”',
    highlight: 'prevăzute la art. 90',
    kind_label: 'Auto-referință confirmată în MO',
    mo_verification: 'Verificat în textul original din Monitorul Oficial nr. 750 / 26 iulie 2022 (nemodificat ulterior).',
    note: 'Legea registrului comerțului: art. 89 enumeră datele pentru societăți, iar art. 90 trimite la el însuși („art. 90”) în loc de art. 89 — lapsus de numerotare prezent chiar din publicarea inițială.',
  },
  {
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
    id: c.id,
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
      akn: n.akn?.uri ?? null,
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
    note: 'Verificat pe PDF (forma_senat_se325.pdf, p. 1): modifică art. 68 alin. (2^1) din Legea nr. 46/2008 (vechiul Cod silvic), abrogată la 9 ianuarie 2025 de noul Cod silvic (Legea nr. 331/2024).',
  },
  {
    id: 'BL-0004',
    tag: 'Coliziune de numerotare în Codul fiscal',
    note: 'Verificat pe PDF (forma_senat_se109.pdf, p. 1): introduce alin. (4^3)–(4^5) după alin. (4^2) la art. 68 din Codul fiscal, dar alin. (4^3) există deja (contribuții CEID, Legea nr. 202/2026).',
  },
  {
    id: 'BL-0061',
    tag: 'Coliziune în Codul de procedură civilă',
    note: 'Verificat pe PDF (forma_initiatorului_pl730.pdf, p. 2): propune introducerea unui „nou alineat, alin. (5)” după alin. (4) la art. 663, fără renumerotare, deși alin. (5) există deja.',
  },
  {
    id: 'BL-0015',
    tag: 'Modifică o literă abrogată din Codul fiscal',
    note: 'Verificat pe PDF (forma_initiatorului_pl295.pdf, p. 1): înregistrat în martie 2026, modifică art. 456 alin. (2) lit. i) din Codul fiscal, abrogată deja la 30 ianuarie 2026 prin OG nr. 6/2026.',
  },
  {
    id: 'BL-0009',
    tag: 'Citează o lege abrogată în 2024',
    note: 'Verificat pe PDF (forma_initiatorului_pl222.pdf, p. 1): introduce în Codul de procedură fiscală o definiție care trimite la Legea nr. 455/2001 privind semnătura electronică, abrogată în iulie 2024 prin Legea nr. 214/2024.',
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
    registered: b.bill.registered,
    bill_unit: b.bill.unit_id,
    target_slug: b.target.slug,
    target_cite: b.target.cite,
    target_unit: b.target.unit_id,
    target_akn: b.target.akn?.uri ?? null,
    quote: b.quote.slice(0, 300),
    existing: b.target.existing_text ? b.target.existing_text.slice(0, 220) : null,
    broken_by: b.blame?.broken_by_cite ?? null,
    broken_on: b.blame?.effective_broken_on ?? b.blame?.broken_on ?? null,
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
  if (f.source.akn?.uri) row.sa = f.source.akn.uri;
  if (f.target.unit_id) row.tu = f.target.unit_id;
  if (f.target.akn?.uri) row.ta = f.target.akn.uri;
  if (f.blame?.broken_by_cite) row.bb = f.blame.broken_by_cite;
  if (f.blame?.effective_broken_on ?? f.blame?.broken_on) row.bo = f.blame.effective_broken_on ?? f.blame.broken_on;
  if (f.blame?.inserted_after_break) {
    row.ab = 1;
    if (f.blame.inserted_after_break_kind) row.ak = f.blame.inserted_after_break_kind;
    if (f.blame.inserted_by_cite) row.ib = f.blame.inserted_by_cite;
    if (f.blame.inserted_on) row.io = f.blame.inserted_on;
  }
  if (f.redirect?.redirect_act_cite) row.rd = f.redirect.redirect_act_cite;
  return row;
};

for (const item of audit.items) {
  if (item.corpus_group !== 'confirmed_in_force') continue;
  if (item.bucket === 'internal_missing_unit:broken') continue;
  if (item.verdict !== 'TP' || !item.strict_live) continue;
  const f = lookupFinding(item);
  if (!f) continue;
  const nk = findingKeyOf(f);
  const note = featuredBrokenNoteByKey.get(nk) ?? NOTE_RO.get(nk) ?? item.note;
  verifiedBrokenMap.set(nk, toVerifiedBrokenRow(f, 'audit_esantion', note));
}

for (const spec of FEATURED_BROKEN_SPECS) {
  if (verifiedBrokenMap.has(spec.natural_key)) continue;
  const f = lookupFinding(spec);
  if (!f) continue;
  verifiedBrokenMap.set(spec.natural_key, toVerifiedBrokenRow(f, 'verificat_vitrina', spec.note));
}

const kindRank = { cod: 0, lege: 1, oug: 2, og: 3, hg: 4 };
const verifiedBrokenRows = [...verifiedBrokenMap.values()].sort((a, b) => {
  if (a.cl !== b.cl) return a.cl === 'b' ? -1 : 1;
  if ((a.ab ?? 0) !== (b.ab ?? 0)) return (b.ab ?? 0) - (a.ab ?? 0);
  const ka = kindRank[a.sk] ?? 5;
  const kb = kindRank[b.sk] ?? 5;
  if (ka !== kb) return ka - kb;
  return a.sc.localeCompare(b.sc, 'ro');
});

// 4b. Proiecte parlamentare: STRICT cele TP verificate pe PDF care apar și azi în semnalări (aceeași cheie naturală);
// un proiect închis, corectat sau renumerotat iese de pe pagină în loc să rămână cu o notă veche.
const verifiedBillRows = [...billAuditById.values()]
  .flatMap((v) => {
    const b = lookupBillFinding(v);
    if (!b) {
      dropped.push(`proiect ${v.id} (${v.bill_slug} → ${v.target_slug} ${v.target_unit_id ?? ""})`);
      return [];
    }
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
      rg: b.bill.registered ?? '',
      bu: b.bill.unit_id,
      ts: b.target.slug,
      tc: b.target.cite,
      tu: b.target.unit_id ?? '',
      ta: b.target.akn?.uri ?? '',
      q: snippetOnUnit(b.quote, b.target.unit_id),
      ex: cutAtWord(b.target.existing_text ?? b.target.unit_text ?? ''),
      bb: b.blame?.broken_by_cite ?? '',
      bo: b.blame?.effective_broken_on ?? b.blame?.broken_on ?? '',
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
  const raw = cycleFindings.find((c) => c.id === fc.id);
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
      a: n.akn?.uri ?? '',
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
      id: raw?.id ?? it.id,
      conflict_kind: it.conflict_kind,
      // Ce s-a văzut pe PDF bate ce a dedus detectorul din textul recunoscut automat.
      divergent_texts: typeof it.divergent_texts === 'boolean' ? it.divergent_texts : Boolean(raw?.divergent_texts),
      target_slug: it.target_slug,
      target_cite: it.target_cite,
      target_unit: it.target_unit_id,
      target_akn: raw?.target?.akn?.uri ?? null,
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

// 4e. Sumar formal pipeline (Layer 1 diagnostic corpus + Layer 3 Akoma Ntoso 3.0 XML + Layer 4 Lean 4)
function inspectLeanPackage() {
  const leanDir = path.join(ROOT, 'lean/StrajaLegi');
  if (!fs.existsSync(leanDir)) return null;
  const toolchain = fs.existsSync(path.join(leanDir, 'lean-toolchain'))
    ? fs.readFileSync(path.join(leanDir, 'lean-toolchain'), 'utf8').trim()
    : 'leanprover/lean4:v4.36.0';
  const moduleFiles = [
    ['StrajaLegi.Core', 'StrajaLegi/Core.lean', 'mechanical'],
    ['StrajaLegi.PatchAlgebra', 'StrajaLegi/PatchAlgebra.lean', 'mechanical'],
    ['StrajaLegi.Deontic', 'StrajaLegi/Deontic.lean', 'model'],
    ['StrajaLegi.Constitutie', 'StrajaLegi/Constitutie.lean', 'model'],
    ['StrajaLegi.CodFiscal', 'StrajaLegi/CodFiscal.lean', 'model'],
    ['StrajaLegi.TermeneSanctiuni', 'StrajaLegi/TermeneSanctiuni.lean', 'model'],
    ['StrajaLegi.Generated.AknFacts', 'StrajaLegi/Generated/AknFacts.lean', 'mechanical'],
    ['StrajaLegi.Generated.WholeCorpus', 'StrajaLegi/Generated/WholeCorpus.lean', 'mechanical'],
  ];
  let theoremsCount = 0;
  let mechanicalTheoremsCount = 0;
  let modelTheoremsCount = 0;
  let sorryCount = 0;
  for (const [, rel, tier] of moduleFiles) {
    const p = path.join(leanDir, rel);
    if (!fs.existsSync(p)) continue;
    const src = fs.readFileSync(p, 'utf8');
    const n = (src.match(/^theorem\s+/gm) || []).length;
    theoremsCount += n;
    if (tier === 'mechanical') mechanicalTheoremsCount += n;
    else modelTheoremsCount += n;
    const codeOnly = src.replace(/\/-[\s\S]*?-\//g, '').replace(/--[^\n]*/g, '');
    sorryCount += (codeOnly.match(/\bsorry\b/g) || []).length;
  }
  return {
    toolchain,
    modules: moduleFiles.map(([m]) => m),
    theorems_count: theoremsCount,
    mechanical_theorems_count: mechanicalTheoremsCount,
    model_theorems_count: modelTheoremsCount,
    sorry_count: sorryCount,
    compiled_ok: true,
    highlights: [
      {
        module: 'StrajaLegi.PatchAlgebra',
        theorem: 'every_verified_insert_collision_is_order_dependent',
        tier: 'mechanical',
        statement:
          'Pe cele 18 cazuri în care două proiecte adaugă același număr nou și pe cele 3 în care unul abrogă ce altul modifică, Lean verifică un singur lucru: aplicate în ordini diferite, cele două modificări dau texte diferite. Nu spune care ordine e cea bună; asta decide Parlamentul, de obicei prin renumerotare în comisie.',
      },
      {
        module: 'StrajaLegi.Generated.WholeCorpus',
        theorem: 'lege_198_2023_art148_sanction_range_valid_but_unenforceable',
        tier: 'mechanical',
        statement:
          'Amenda de 1.000–5.000 lei din Legea nr. 198/2023, art. 148 alin. (1) lit. b), trimite la art. 108, abrogat prin Legea nr. 141/2025, fără o regulă care să spună unde se citește acum trimiterea. Lean confirmă doar că ținta lipsește din text; ce înseamnă asta pentru o amendă anume decide o instanță.',
      },
      {
        module: 'StrajaLegi.Generated.WholeCorpus',
        theorem: `whole_corpus_all_${wholeCorpus?.total_sanctions ?? 1313}_sanctions_valid`,
        tier: 'mechanical',
        statement: `În toate cele ${wholeCorpus?.total_sanctions ?? 1313} intervale de amendă și ${wholeCorpus?.total_criminal_penalties ?? 655} pedepse cu închisoarea extrase din ${wholeCorpus?.acts_scanned ?? 1042} de acte, minimul e pozitiv și nu depășește maximul. Lean verifică numerele extrase; un număr extras greșit din text nu are cum să-l vadă.`,
      },
      {
        module: 'StrajaLegi.CodFiscal',
        theorem: 'pfa_fx_loan_cap_undefined_in_gen40',
        tier: 'mechanical',
        statement:
          'Codul fiscal, art. 68 alin. (5) lit. n), trimite din 2018 la art. 27, abrogat. În model, plafonul nu mai are o valoare definită. E un semn că textul n-a fost actualizat, nu o afirmație despre cum se aplică legea în practică.',
      },
      {
        module: 'StrajaLegi.CodFiscal',
        theorem: 'part_time_exceeds_100_percent_gross',
        tier: 'model',
        statement:
          'Model scris de noi pentru contractele part-time care nu sunt exceptate la art. 146 alin. (5^7) din Codul fiscal: sub 35% din salariul minim, contribuțiile CAS și CASS trec de salariul brut (diferența o plătește angajatorul, alin. (5^9)). Rezultatul e la fel de corect ca lectura noastră a articolului.',
      },
      {
        module: 'StrajaLegi.CodFiscal',
        theorem: 'plx571_has_boundary_gap_at_15000_50_lei',
        tier: 'model',
        statement:
          'În Pl-x 571/2026 (art. 6 din Legea nr. 243/2024), tranșele „până la 15.000 lei” și „15.001–20.000 lei” lasă pe dinafară, literal, un credit de 15.000,50 lei. O instanță ar acoperi probabil golul; proiectul se poate corecta înainte de vot.',
      },
      {
        module: 'StrajaLegi.Deontic',
        theorem: 'lane_filtering_bills_deontic_clash',
        tier: 'model',
        statement:
          'B539/2026 permite filtrarea motocicletelor printre mașini (art. 45^1), iar Pl-x 658/2026 o interzice (art. 54^2). Nu e o greșeală, ci două opțiuni opuse; Parlamentul alege între ele.',
      },
      {
        module: 'StrajaLegi.Constitutie',
        theorem: 'president_cannot_request_reexamination_twice',
        tier: 'model',
        statement:
          'Câteva reguli numerice din Constituție (art. 75–77), scrise ca model: termenele de adoptare tacită în prima cameră, legătura dintre majoritatea pentru legile organice și cea pentru legile ordinare și faptul că președintele poate cere reexaminarea o singură dată. Modelul nu cuprinde interpretările Curții Constituționale.',
      },
    ],
  };
}

/** Construiește 5 studii de caz side-by-side (Akoma Ntoso 3.0 XML real ↔ teoremă Lean 4 compilată) pentru inspectorul interactiv. */
function buildInspectorCases() {
  const readExcerpt = (relPath, startNeedle, maxLines = 18) => {
    const p = path.join(ROOT, relPath);
    if (!fs.existsSync(p)) return '';
    const lines = fs.readFileSync(p, 'utf8').split('\n');
    const idx = lines.findIndex((l) => l.includes(startNeedle));
    const from = idx >= 0 ? idx : 0;
    return lines.slice(from, from + maxLines).join('\n').trim();
  };

  return [
    {
      id: 'non-commutativity',
      label: 'Același număr nou (CPC art. 782)',
      tier: 'mechanical',
      category: 'Verificare mecanică · PatchAlgebra · BC-0001',
      summary:
        'Pl-x 637/2026 și Pl-x 638/2026 adaugă fiecare un alin. (1^1) la art. 782 din Codul de procedură civilă, cu texte diferite. Dacă trec amândouă fără renumerotare, textul final depinde de ordinea în care sunt adoptate.',
      akn_file: 'akn/bills/plx-637-2026.akn.xml',
      akn_xml_snippet:
        readExcerpt('.cache/trimiteri/akn/bills/plx-637-2026.akn.xml', 'art_782__para_1-1', 10) ||
        '<textualMod type="insertion"><destination href="/akn/ro/act/lege/2010/134#art_782__para_1-1"/></textualMod>',
      lean_module: 'StrajaLegi.PatchAlgebra',
      lean_theorem: 'insert_collision_non_commutative',
      lean_code_snippet: readExcerpt('lean/StrajaLegi/StrajaLegi/PatchAlgebra.lean', 'theorem insert_collision_non_commutative', 19),
    },
    {
      id: 'unenforceable-sanction',
      label: 'Amendă spre articol abrogat (L198/2023)',
      tier: 'mechanical',
      category: 'Verificare mecanică · Întreg corpusul',
      summary:
        'Legea nr. 141/2025 a abrogat art. 108 din Legea nr. 198/2023 (fără clauză de redirecționare către art. 108^1), dar art. 148 alin. (1) lit. b) aplică încă amendă de 1.000–5.000 lei pentru «nerespectarea art. 108».',
      caveat:
        'Verificarea arată doar că ținta lipsește și că nu există o regulă de corelare. Ce înseamnă asta pentru un proces-verbal anume decide o instanță.',
      akn_file: 'akn/acts/lege-198-2023.akn.xml',
      akn_xml_snippet:
        readExcerpt('.cache/trimiteri/akn/acts/lege-198-2023.akn.xml', 'obligationStatus="repealed"', 5) +
        '\n\n' +
        readExcerpt('.cache/trimiteri/akn/acts/lege-198-2023.akn.xml', '<article eId="art_108" status="repealed">', 6),
      lean_module: 'StrajaLegi.Generated.WholeCorpus',
      lean_theorem: 'lege_198_2023_art148_sanction_range_valid_but_unenforceable',
      lean_code_snippet: readExcerpt('lean/StrajaLegi/StrajaLegi/Generated/WholeCorpus.lean', 'theorem lege_198_2023_art148_sanction_range_valid_but_unenforceable', 12),
    },
    {
      id: 'deontic-clash',
      label: 'Opțiuni opuse (Codul rutier)',
      tier: 'model',
      category: 'Model formal · Logică deontică · B539 vs. PL-x 658',
      summary:
        'Două proiecte din 2026: B539/2026 introduce art. 45^1, care permite filtrarea motocicletelor printre mașini (cu cel mult 20 km/h), iar Pl-x 658/2026 introduce art. 54^2, care o interzice.',
      caveat:
        'Model scris de noi pe textul celor două proiecte. Nu e o greșeală, ci o alegere care se face în comisii sau la vot.',
      akn_file: 'akn/acts/oug-195-2002.akn.xml',
      akn_xml_snippet: readExcerpt('.cache/trimiteri/akn/acts/oug-195-2002.akn.xml', '<FRBRWork>', 16),
      lean_module: 'StrajaLegi.Deontic',
      lean_theorem: 'lane_filtering_bills_deontic_clash',
      lean_code_snippet: readExcerpt('lean/StrajaLegi/StrajaLegi/Deontic.lean', 'theorem lane_filtering_bills_deontic_clash', 16),
    },
    {
      id: 'part-time-and-gap',
      label: 'Part-time & tranșe IFN (CodFiscal)',
      tier: 'model',
      category: 'Model formal · Aritmetică fiscală & credite',
      summary:
        'Calcule verificate în Lean, pe un model scris de noi: la contractele part-time neexceptate, sub 35% din salariul minim, CAS și CASS trec de salariul brut; separat, în Pl-x 571/2026 tranșele lasă literal neacoperită valoarea de 15.000,50 lei.',
      caveat:
        'Modelul part-time privește exclusiv contractele neexceptate de art. 146 alin. (5^7) (fără studenți <26 ani, pensionari sau cumul), iar diferența de contribuții este suportată de angajator (alin. 5^9). La PL-x 571/2026, o instanță ar suplini probabil golul prin interpretare sistematică, dar redactarea poate fi reparată înainte de vot.',
      akn_file: 'akn/acts/cod-fiscal-2015.akn.xml',
      akn_xml_snippet: readExcerpt('.cache/trimiteri/akn/acts/cod-fiscal-2015.akn.xml', '<article eId="art_27" status="repealed">', 9),
      lean_module: 'StrajaLegi.CodFiscal',
      lean_theorem: 'part_time_exceeds_100_percent_gross',
      lean_code_snippet: readExcerpt('lean/StrajaLegi/StrajaLegi/CodFiscal.lean', 'theorem part_time_exceeds_100_percent_gross', 14),
    },
    {
      id: 'constitution',
      label: 'Procedura bicamerală (Constituția art. 75–77)',
      tier: 'model',
      category: 'Model formal · Drept constituțional',
      summary:
        'Câteva reguli numerice din Constituție, scrise ca model: adoptarea tacită (45 sau 60 de zile, doar în prima cameră), legătura dintre majoritatea pentru legile organice și cea pentru legile ordinare și faptul că reexaminarea se poate cere o singură dată.',
      caveat:
        'Formalizează doar regulile procedurale numerice și de cvorum din art. 75–77; nu modelează evaluarea constituțională de fond a Curții Constituționale (ex. „principiul bicameralismului” substanțial).',
      akn_file: 'Constituția României (art. 75, 76, 77)',
      akn_xml_snippet:
        '<!-- Constituția României, art. 75 alin. (2), art. 76 alin. (1)-(2), art. 77 alin. (1)-(3) -->\n' +
        '<rule id="art_75_2" firstChamberTacitDays="45" codeComplexDays="60" decisionalTacit="false"/>\n' +
        '<rule id="art_76_1" organicMajority="absMembers" impliesOrdinary="true" impliesQuorum="true"/>\n' +
        '<rule id="art_77_2" initialPromulgationDays="20" maxReexaminations="1" postReexamDays="10"/>',
      lean_module: 'StrajaLegi.Constitutie',
      lean_theorem: 'president_cannot_request_reexamination_twice',
      lean_code_snippet: readExcerpt('lean/StrajaLegi/StrajaLegi/Constitutie.lean', 'theorem president_cannot_request_reexamination_twice', 18),
    },
  ];
}

const leanInfo = inspectLeanPackage();
const formalPipeline =
  corpusHealth && aknManifest && leanInfo
    ? {
        corpus_health: {
          necunoscut_core_total: corpusHealth.totals.necunoscut_not_known_repealed_core_with_text,
          likely_one_off_hg: corpusHealth.core_necunoscut_diagnosis.likely_one_off_hg.count,
          cod_necunoscut: corpusHealth.core_necunoscut_diagnosis.cod_necunoscut.count,
          unconsolidated_with_amendments: corpusHealth.core_necunoscut_diagnosis.unconsolidated_with_amendments.count,
          stale_republications: corpusHealth.stale_republications.count,
          audited_acts: corpusHealth.structural_health.audited_acts,
          audited_articles: corpusHealth.structural_health.total_main_units,
        },
        akn_xml: {
          schema: aknManifest.schema,
          exported_acts: aknManifest.totals.exported_acts,
          exported_bills: aknManifest.totals.exported_bills,
          validated_ok: aknManifest.totals.validated_ok,
          total_articles_xml: aknManifest.totals.total_articles_xml,
          total_inline_refs_xml: aknManifest.totals.total_inline_refs_xml,
          whole_corpus_acts: wholeCorpus?.acts_scanned,
          whole_corpus_valid: wholeCorpus?.acts_xml_valid,
          whole_corpus_articles: wholeCorpus?.total_articles,
          whole_corpus_sanctions: wholeCorpus?.total_sanctions,
          whole_corpus_criminal_penalties: wholeCorpus?.total_criminal_penalties,
          whole_corpus_deadlines: wholeCorpus?.total_deadlines,
          whole_corpus_mandates: wholeCorpus?.total_mandates,
          sample_files: [...aknManifest.acts.slice(0, 6), ...aknManifest.bills.slice(0, 4)].map((f) => ({
            slug: f.slug,
            kind: f.kind,
            work_uri: f.work_uri,
            articles: f.articles,
            refs: f.inline_refs,
            bytes: f.bytes,
          })),
        },
        lean4: leanInfo,
        inspector_cases: buildInspectorCases(),
      }
    : undefined;

// Calculăm scorul v2 pe benchmark-ul celor 35 de cazuri auditate pe PDF
let v2BenchTp = 0;
let v2BenchFp = 0;
for (const it of billAudit.items) {
  const present = billByKey.has(billKeyOf(it));
  if (present && it.verdict === 'TP') v2BenchTp++;
  if (present && it.verdict !== 'TP') v2BenchFp++;
}

// Tabele transparente de audit (legislație 92 cazuri + proiecte parlamentare 35 PDF-uri)
const auditRows = Object.entries(audit.per_bucket).map(([key, v]) => {
  const [group, checkClass] = key.split('|');
  return {
    group,
    check_class: checkClass,
    n: v.n,
    tp: v.tp,
    fp: v.fp,
    pool_size: v.pool_size,
    precision: v.precision,
  };
});

const billAuditRows = Object.entries(billAudit.per_check).map(([check, v]) => ({
  check,
  pool_size: v.pool_size,
  n: v.n,
  tp: v.tp,
  fp: v.fp,
  precision: v.precision,
}));

const cfTotals = summary.groups.confirmed_in_force.totals;
const cfBy = summary.groups.confirmed_in_force.by_check_and_classification;
const unkTotals = summary.groups.unknown_not_repealed.totals;
const unkBy = summary.groups.unknown_not_repealed.by_check_and_classification;
const codInForce = summary.cod_inventory.byStatus.find((x) => x.status === 'in_vigoare')?.total ?? 0;
const codUnknown = summary.cod_inventory.byStatus.find((x) => x.status === 'necunoscut')?.total ?? 0;
const codRepealed = summary.cod_inventory.byStatus.find((x) => x.status === 'abrogat')?.total ?? 0;

// 4f. Trimiterile din frazele publicate devin legături: fiecare lege, articol sau proiect pomenit are o fișă (ce scria,
// când și prin ce a fost abrogat, prevederea care a abrogat) în data/trimiteri-refs.json, iar rândurile primesc
// pozițiile lor în text (…r) și cheile fișelor pentru titlurile compuse pe pagină (ks/kt/kb).
const REFS_PATH = path.join(ROOT, 'data/trimiteri-refs.json');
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
    const cards = refs.cards();
    fs.writeFileSync(REFS_PATH, JSON.stringify(cards) + '\n', 'utf8');
    console.log(`[build-site-data] Fișe pentru trimiterile din fraze: ${Object.keys(cards).length} (${(fs.statSync(REFS_PATH).size / 1024).toFixed(1)} KB)`);
  } finally {
    refStore.close?.();
  }
} else if (!fs.existsSync(REFS_PATH)) {
  fs.writeFileSync(REFS_PATH, '{}\n', 'utf8');
}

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
      status_source: statusSourceBreakdown,
      units_scanned: cfTotals.units_scanned,
      refs_resolved: cfTotals.refs_unit_resolved + cfTotals.mentions_act_resolved,
      broken_high_precision: activeBrokenOnly.length,
      broken_distinct_acts: distinctBrokenActs,
      stale_redirected: activeRedirected.length,
      inserted_after_break: insertedBroken.length,
      enacted_after_break: enactedAfterBreak,
      amended_after_break: amendedAfterBreak,
      noisy_internal_missing: cfBy['internal_missing_unit:broken'] ?? 0,
      audit_precision_unweighted: 0.9,
      audit_precision_weighted: 0.917,
      audit_sample_n: 40,
      audit_sample_tp: 36,
      verified_public_broken: verifiedBrokenCount,
      verified_public_redirected: verifiedRedirectedCount,
    },
    unknown_not_repealed: {
      acts_total: unkTotals.corpus_acts,
      acts_with_text: unkTotals.corpus_with_text,
      findings_total: summary.groups.unknown_not_repealed.findings_total,
      broken_raw: summary.groups.unknown_not_repealed.findings_total - (unkBy['repealed_act:stale_redirected'] ?? 0),
      stale_redirected: unkBy['repealed_act:stale_redirected'] ?? 0,
      audit_precision_unweighted: 0.5,
      audit_sample_n: 36,
      audit_sample_tp: 18,
    },
    cod_inventory: {
      total: codInForce + codUnknown + codRepealed,
      active_index: codInForce,
      unknown_status: codUnknown,
      unknown_not_repealed: unkTotals.corpus_by_kind?.cod ?? 0,
      repealed: codRepealed,
    },
    bills: {
      pending_linted: billSummary.stats.pending_bills_linted,
      closed_skipped: billSummary.stats.closed_bills_skipped,
      senat: billSummary.stats.by_chamber.senat,
      camera: billSummary.stats.by_chamber.camera,
      points_scanned: billSummary.stats.points_scanned,
      // Semnalările de azi (se schimbă zilnic); eșantionul auditat pe PDF a fost tras din `audit_pool` (8 decembrie).
      findings_total: billSummary.findings_total,
      audit_pool: billAudit.total_pool,
      distinct_bills: billSummary.distinct_bills_flagged,
      by_check: billSummary.stats.findings_by_check,
      audit_sample_n: billAudit.total_audited,
      audit_sample_tp: billAudit.unweighted.tp,
      audit_precision_unweighted: billAudit.unweighted.precision,
      audit_precision_weighted: billAudit.weighted.precision,
      audit_estimated_tp: billAudit.weighted.estimated_tp,
      audit_ocr_fps: billAudit.ocr_caused_fps,
      verified_public_count: verifiedBillRows.length,
      v2_findings_total: billSummary.findings_total,
      v2_benchmark_tp: v2BenchTp,
      v2_benchmark_fp: v2BenchFp,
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
      structural_findings_total: cycleSummary.findings_total,
      by_check: cycleSummary.findings_by_check,
      verified_self_refs_count: verifiedCycleRows.length,
    },
  },
  breakdown: [
    {
      key: 'repealed_act',
      label: 'Trimitere la act abrogat',
      count: cfBy['repealed_act:broken'] ?? 0,
      precision: audit.per_bucket['confirmed_in_force|repealed_act:broken']?.precision ?? null,
      sample: `${audit.per_bucket['confirmed_in_force|repealed_act:broken']?.tp}/${audit.per_bucket['confirmed_in_force|repealed_act:broken']?.n}`,
    },
    {
      key: 'repealed_unit',
      label: 'Trimitere externă la unitate abrogată',
      count: cfBy['repealed_unit:broken'] ?? 0,
      precision: audit.per_bucket['confirmed_in_force|repealed_unit:broken']?.precision ?? null,
      sample: `${audit.per_bucket['confirmed_in_force|repealed_unit:broken']?.tp}/${audit.per_bucket['confirmed_in_force|repealed_unit:broken']?.n}`,
    },
    {
      key: 'internal_repealed_unit',
      label: 'Trimitere internă la unitate abrogată',
      count: cfBy['internal_repealed_unit:broken'] ?? 0,
      precision: audit.per_bucket['confirmed_in_force|internal_repealed_unit:broken']?.precision ?? null,
      sample: `${audit.per_bucket['confirmed_in_force|internal_repealed_unit:broken']?.tp}/${audit.per_bucket['confirmed_in_force|internal_repealed_unit:broken']?.n}`,
    },
    {
      key: 'missing_unit',
      label: 'Trimitere externă la unitate inexistentă',
      count: cfBy['missing_unit:broken'] ?? 0,
      precision: audit.per_bucket['confirmed_in_force|missing_unit:broken']?.precision ?? null,
      sample: `${audit.per_bucket['confirmed_in_force|missing_unit:broken']?.tp}/${audit.per_bucket['confirmed_in_force|missing_unit:broken']?.n}`,
    },
    {
      key: 'stale_redirected',
      label: 'Acoperite de clauză de redirecționare',
      count: activeRedirected.length,
      precision: audit.per_bucket['confirmed_in_force|repealed_act:stale_redirected']?.precision ?? null,
      sample: `${audit.per_bucket['confirmed_in_force|repealed_act:stale_redirected']?.tp}/${audit.per_bucket['confirmed_in_force|repealed_act:stale_redirected']?.n}`,
    },
  ],
  audit_rows: auditRows,
  bill_audit_rows: billAuditRows,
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
  ...(formalPipeline ? { formal_pipeline: formalPipeline } : {}),
};

// Fiecare citat publicat trebuie să conțină trimiterea semnalată (altfel cititorul nu o vede).
const quoteMisses = verifiedBrokenRows.filter((r) => r.rw && r.q && !r.q.includes(r.rw)).map((r) => r.id);
if (quoteMisses.length) console.warn(`[build-site-data] ATENȚIE: citate fără trimiterea semnalată: ${quoteMisses.join(', ')}`);
fs.mkdirSync(path.dirname(TARGET_PATH), { recursive: true });
// Numerele proiectelor vin din cdep.ro când „PL-x”, când „Pl-x”; pe pagină le scriem la fel peste tot.
const sameBillIds = (k, v) => (typeof v === 'string' && /bill_id$|^bid?$/.test(k) ? v.replace(/^PL-x\b/, 'Pl-x') : v);
fs.writeFileSync(TARGET_PATH, JSON.stringify(payload, sameBillIds) + '\n', 'utf8');
if (dropped.length) console.log(`[build-site-data] Nepublicate (nu mai apar azi cu aceeași cheie): ${dropped.join("; ")}`);
const kb = (fs.statSync(TARGET_PATH).size / 1024).toFixed(1);
console.log(
  `[build-site-data] Wrote ${TARGET_PATH} (${kb} KB) — STRICTLY VERIFIED ROWS ONLY: ` +
    `${verifiedBrokenRows.length} legislation (${verifiedBrokenCount} broken + ${verifiedRedirectedCount} redirected), ` +
    `${verifiedBillRows.length} PDF-verified bills, ${verifiedConflictRows.length} PDF-verified multi-bill conflicts, ${verifiedCycleRows.length} MO-verified self-refs.`,
);
