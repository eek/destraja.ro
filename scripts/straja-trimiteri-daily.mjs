#!/usr/bin/env node
// Motorul zilnic de verificare legislativă deterministă (`destraja.ro/trimiteri`).
// Rulează automat în `scripts/straja-daily.mjs` imediat după `straja-citari.mjs` (0 tokene LLM, ~15–20 secunde):
//   1. Re-rulează linterul de proiecte (`lint-bills.mjs`) și detectorul de conflicte concurente (`bill-conflicts.mjs`)
//      pe toate proiectele active actualizate zilnic din Senat și Camera Deputaților.
//   2. Dacă s-a schimbat arhiva actelor sau codul care o citește (sau la `--full-corpus`), rescanează legile și re-exportă întreg corpusul activ
//      în OASIS Akoma Ntoso 3.0 XML (`akn-xml.mjs --all-active`).
//   3. Regenerează faptele Lean 4 (`gen-lean.mjs`) și compilează suita `lean/StrajaLegi` cu `lake build` (dacă `lake` există).
//      Un eșec aici se raportează („⚠️ trimiteri: Lean …”, pas eșuat în jurnalul zilei), dar nu oprește pașii 4 și 5.
//   4. Compară semnalările live cu registrele auditate manual (`scripts/trimiteri/audits/`)
//      prin cheie naturală și scrie coada zilnică de triaj (`.cache/trimiteri/trimiteri-daily-queue.json` + `.md`) DOAR cu cazurile noi
//      neverificate încă pe PDF — fără a publica vreodată un rând neverificat pe site!
//   5. Reconstruiește `data/trimiteri.json` cu stadiile actualizate ale proiectelor verificate și KPI-urile zilei.

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  ROOT,
  ACTE_DIR as DEFAULT_ACTE_DIR,
  DATA_DIR as DEFAULT_DATA_DIR,
  TRIMITERI_CACHE_DIR as DEFAULT_OUT_DIR,
  resolveAuditFile,
  hasActeArchive,
} from "./trimiteri/paths.mjs";
import { syncActeArchive } from "./trimiteri/sync-acte.mjs";
import { runBillLint } from './trimiteri/lint-bills.mjs';
import { runBillConflicts } from './trimiteri/bill-conflicts.mjs';
import { runScan } from './trimiteri/scan.mjs';
import { runCycleScan } from './trimiteri/cycles.mjs';
import { runCorpusHealth } from './trimiteri/corpus-health.mjs';
import { runAknExport, runWholeCorpusAknExport } from './trimiteri/akn-xml.mjs';
import { generateLeanFacts } from './trimiteri/gen-lean.mjs';

export function billNaturalKey(x) {
  return [
    x.check,
    x.bill?.slug ?? x.bill_slug ?? '',
    x.target?.slug ?? x.target_slug ?? '',
    x.target?.unit_id ?? x.target_unit_id ?? '',
  ].join('|');
}

export function conflictNaturalKey(c) {
  const slugs = (c.bills ?? []).map((b) => b.slug).sort().join(',');
  return [
    c.conflict_kind,
    c.target?.slug ?? c.target_slug ?? '',
    c.target?.unit_id ?? c.target_unit_id ?? '',
    slugs,
  ].join('|');
}

/** Amprenta codului care găsește trimiterile: o corectură a lui cere o rescanare, chiar dacă legile sunt aceleași. */
function engineHash() {
  const files = ['scripts/trimiteri/doc.mjs', 'scripts/trimiteri/resolver.mjs', 'scripts/trimiteri/redirect.mjs', 'scripts/trimiteri/scan.mjs', 'scripts/trimiteri/cycles.mjs', 'src/lib/citari.ts', 'src/lib/citari-text.ts']; // prettier-ignore
  const hash = createHash('sha256');
  for (const f of files) hash.update(fs.readFileSync(path.join(ROOT, f)));
  return hash.digest('hex').slice(0, 16);
}

function readJsonOr(p, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}

/**
 * Construiește coada zilnică de triaj PDF: selectează exclusiv semnalările și conflictele noi
 * care nu apar încă în registrele auditate manual (`bill-audit-results.json`, `bill-conflicts-audit.json`).
 */
export function buildDailyTriageQueue({
  billFindings = [],
  billAudit = null,
  conflicts = [],
  conflictAudit = null,
  day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' }),
} = {}) {
  const auditedBillKeys = new Set();
  for (const item of billAudit?.items ?? []) auditedBillKeys.add(billNaturalKey(item));
  for (const item of billAudit?.extra_verified_outside_sample ?? []) auditedBillKeys.add(billNaturalKey(item));
  // Verificate (sau infirmate) automat pe PDF de verify-bill-findings.mjs: nu mai revin în coadă.
  for (const item of billAudit?.auto_verified ?? []) auditedBillKeys.add(billNaturalKey(item));
  for (const item of billAudit?.auto_rejected ?? []) auditedBillKeys.add(billNaturalKey(item));

  const auditedConflictKeys = new Set();
  for (const item of conflictAudit?.items ?? []) {
    auditedConflictKeys.add(item.natural_key ?? conflictNaturalKey(item));
  }
  // Infirmate la verificarea pe PDF (verify-conflicts.mjs): nu mai revin în coadă.
  for (const r of conflictAudit?.rejected ?? []) if (r.natural_key) auditedConflictKeys.add(r.natural_key);
  for (const fp of conflictAudit?.fixed_false_positives ?? []) {
    const slugs = (fp.bills ?? []).slice().sort().join(',');
    auditedConflictKeys.add([fp.conflict_kind, fp.target_slug, fp.target_unit_id, slugs].join('|'));
  }

  const unverifiedBills = billFindings
    .filter((f) => !auditedBillKeys.has(billNaturalKey(f)))
    .map((f) => ({
      natural_key: billNaturalKey(f),
      id: f.id,
      check: f.check,
      bill_slug: f.bill.slug,
      bill_id: f.bill.bill_id,
      chamber: f.bill.chamber,
      stage: f.bill.stage,
      bill_unit: f.bill.unit_id,
      target_slug: f.target.slug,
      target_cite: f.target.cite,
      target_unit: f.target.unit_id ?? null,
      quote: (f.quote ?? '').slice(0, 220),
      pdf_dir_hint: `data/pdfs/${f.bill.slug}/`,
    }));

  const unverifiedConflicts = conflicts
    .filter((c) => !auditedConflictKeys.has(conflictNaturalKey(c)))
    .map((c) => ({
      natural_key: conflictNaturalKey(c),
      id: c.id,
      conflict_kind: c.conflict_kind,
      divergent_texts: Boolean(c.divergent_texts),
      target_slug: c.target.slug,
      target_cite: c.target.cite,
      target_unit: c.target.unit_id,
      bills: c.bills.map((b) => ({
        slug: b.slug,
        bill_id: b.bill_id,
        stage: b.stage,
        op: b.op,
        unit_id: b.unit_id,
        pdf_dir_hint: `data/pdfs/${b.slug}/`,
      })),
    }));

  return {
    day,
    generated_at: new Date().toISOString(),
    totals: {
      live_bill_findings: billFindings.length,
      audited_bill_entries: auditedBillKeys.size,
      unverified_bill_findings: unverifiedBills.length,
      live_conflicts: conflicts.length,
      audited_conflict_entries: auditedConflictKeys.size,
      unverified_conflicts: unverifiedConflicts.length,
    },
    unverified_conflicts: unverifiedConflicts,
    unverified_bills: unverifiedBills,
  };
}

/** Formatează coada zilnică de triaj în Markdown românesc concis pentru revizuire rapidă pe PDF. */
export function formatDailyQueueMarkdown(queue) {
  const lines = [
    `# Coadă zilnică de verificare PDF — ${queue.day}`,
    '',
    `- **Conflicte multi-proiect noi (neverificate pe PDF):** ${queue.totals.unverified_conflicts} (din ${queue.totals.live_conflicts} live)`,
    `- **Semnalări noi în proiecte (neverificate pe PDF):** ${queue.totals.unverified_bill_findings} (din ${queue.totals.live_bill_findings} live)`,
    '',
  ];

  if (queue.unverified_conflicts.length === 0) {
    lines.push('## Conflicte multi-proiect noi', '', 'Niciun conflict nou neverificat — toate conflictele active sunt auditate 100% pe PDF.', '');
  } else {
    lines.push('## Conflicte multi-proiect noi de verificat pe PDF', '');
    for (const c of queue.unverified_conflicts) {
      lines.push(`- **${c.id}** \`${c.conflict_kind}\` pe **${c.target_cite}** (\`${c.target_unit}\`):`);
      for (const b of c.bills) {
        lines.push(`  - \`${b.bill_id}\` (${b.op}, ${b.stage}) — PDF în \`${b.pdf_dir_hint}\``);
      }
    }
    lines.push('');
  }

  if (queue.unverified_bills.length === 0) {
    lines.push('## Semnalări noi în proiecte', '', 'Nicio semnalare nouă neverificată.', '');
  } else {
    lines.push(`## Semnalări în proiecte încă neverificate pe PDF (${queue.unverified_bills.length})`, '');
    for (const b of queue.unverified_bills.slice(0, 40)) {
      lines.push(
        `- **${b.bill_id}** (\`${b.check}\`, ${b.stage}) → **${b.target_cite}**${b.target_unit ? ` \`${b.target_unit}\`` : ''} — PDF în \`${b.pdf_dir_hint}\``,
      );
    }
    if (queue.unverified_bills.length > 40) {
      lines.push(`- *(+ încă ${queue.unverified_bills.length - 40} în .cache/trimiteri/trimiteri-daily-queue.json)*`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

/** `lake build` pe lean/StrajaLegi: null dacă `lake` nu e instalat, altfel { ok, error }. */
function lakeBuild() {
  const lakeBin = findLakeBinary();
  if (!lakeBin) return null;
  const build = spawnSync(lakeBin, ['build'], {
    cwd: path.join(ROOT, 'lean', 'StrajaLegi'),
    encoding: 'utf8',
    env: { ...process.env, PATH: `${path.dirname(lakeBin)}:${process.env.PATH ?? ''}` },
    timeout: 180_000,
  });
  if (build.status === 0) return { ok: true, error: null };
  return { ok: false, error: `lake build, ieșire ${build.status}: ${(build.stderr || build.stdout || build.error?.message || '').trim().slice(-400)}` };
}

/**
 * Faptele Lean și compilarea lor. Lean reverifică ce a găsit deja programul, deci un eșec (o lege cu amenda minimă peste
 * cea maximă, o bibliotecă lipsă) nu are voie să oprească datele paginii: se întoarce ca { ok: false, error } și rămâne în
 * lean-status.json, din care build-site-data.mjs știe dacă poate spune că suita a compilat.
 */
export function leanStep({ outDir, skipLean = false, generate = generateLeanFacts, build = lakeBuild }) {
  const status = { ok: null, error: null, sanctions: 0 };
  try {
    const gen = generate({ outDir });
    status.sanctions = gen.whole?.sanctionsCount ?? gen.sanctionsCount;
    const res = skipLean ? null : build();
    if (res) Object.assign(status, res);
  } catch (err) {
    Object.assign(status, { ok: false, error: err.message });
  }
  if (status.ok !== null) fs.writeFileSync(path.join(outDir, 'lean-status.json'), `${JSON.stringify(status, null, 2)}\n`, 'utf8');
  return status;
}

function findLakeBinary() {
  const homeLake = path.join(process.env.HOME ?? '', '.elan', 'bin', 'lake');
  if (fs.existsSync(homeLake)) return homeLake;
  const which = spawnSync('which', ['lake'], { encoding: 'utf8' });
  if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  return null;
}

export function runDailyEngine({
  acteDir = DEFAULT_ACTE_DIR,
  dataDir = DEFAULT_DATA_DIR,
  outDir = DEFAULT_OUT_DIR,
  skipLean = false,
  fullCorpus = false,
  log = console.log,
} = {}) {
  const t0 = Date.now();
  const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });

  if (!hasActeArchive(acteDir)) {
    log(`⚠️ trimiteri: lipsește copia arhivei actelor (${acteDir}); data/trimiteri.json rămâne cea de ieri`);
    return { skipped: true, reason: "missing_acte_archive" };
  }

  // 1. Re-rulăm verificările rapide pe proiectele parlamentare (~10s total)
  const { summary: billSummary, findings: billFindings } = runBillLint({ acteDir, dataDir, outDir, log: () => {} });
  const { summary: conflictSummary, conflicts } = runBillConflicts({ acteDir, dataDir, outDir, log: () => {} });

  // 2. Dacă s-a schimbat generația arhivei sau codul scanării, lipsește cache-ul sau s-a cerut `--full-corpus`,
  //    re-rulăm scanarea completă de legislație + cicluri + sănătatea corpusului + exportul AKN pe întreg corpusul activ.
  const stateFile = path.join(outDir, 'trimiteri-daily-state.json');
  const aknDir = path.join(outDir, 'akn');
  const prevState = readJsonOr(stateFile, {});
  const engine = engineHash();
  const genChanged = Boolean(prevState?.data_generation) && (prevState.data_generation !== billSummary.data_generation || prevState.engine !== engine);
  const missingScan =
    !fs.existsSync(path.join(outDir, 'summary.json')) ||
    !fs.existsSync(path.join(outDir, 'findings.ndjson')) ||
    !fs.existsSync(path.join(outDir, 'cycles-summary.json'));
  const missingWhole = !fs.existsSync(path.join(aknDir, 'whole-corpus-semantics.json'));

  if (fullCorpus || genChanged || missingScan) {
    runScan({ acteDir, outDir, log: () => {} });
    runCycleScan({ acteDir, outDir, log: () => {} });
    runCorpusHealth({ auditStructural: true });
  }
  const aknManifest = runAknExport({ acteDir, dataDir, outDir: aknDir });
  let wholeStats = readJsonOr(path.join(aknDir, 'whole-corpus-semantics.json'));
  if (fullCorpus || genChanged || missingWhole) {
    wholeStats = runWholeCorpusAknExport({ acteDir, outDir: aknDir });
  }

  // 3. Faptele Lean 4 și `lake build`, dacă toolchain-ul este instalat; un eșec se spune la final
  const lean = leanStep({ outDir, skipLean });

  // 4. Construim coada zilnică de triaj PDF (doar cazuri noi neverificate!)
  const billAudit = readJsonOr(resolveAuditFile('bill-audit-results.json', outDir));
  const conflictAudit = readJsonOr(resolveAuditFile('bill-conflicts-audit.json', outDir));

  const queue = buildDailyTriageQueue({ billFindings, billAudit, conflicts, conflictAudit, day });
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'trimiteri-daily-queue.json'), JSON.stringify(queue, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(outDir, 'trimiteri-daily-queue.md'), formatDailyQueueMarkdown(queue), 'utf8');

  // 5. Reconstruim `data/trimiteri.json` strict pe rânduri verificate (fără a expune coada neverificată!)
  const siteBuild = spawnSync(process.execPath, [path.join(ROOT, 'scripts/trimiteri/build-site-data.mjs')], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (siteBuild.status !== 0) {
    throw new Error(`build-site-data.mjs failed: ${siteBuild.stderr || siteBuild.stdout}`);
  }

  const prevConflictKeys = new Set(prevState?.seen_conflict_keys ?? []);
  const prevBillKeys = new Set(prevState?.seen_bill_keys ?? []);
  const hasHistory = Array.isArray(prevState?.seen_conflict_keys) && Array.isArray(prevState?.seen_bill_keys);
  const addedTodayConflicts = hasHistory
    ? queue.unverified_conflicts.filter((c) => !prevConflictKeys.has(c.natural_key))
    : queue.unverified_conflicts;
  const addedTodayBills = hasHistory
    ? queue.unverified_bills.filter((b) => !prevBillKeys.has(b.natural_key))
    : [];

  const state = {
    last_run_day: day,
    last_run_at: new Date().toISOString(),
    data_generation: billSummary.data_generation,
    engine,
    data_date: billSummary.data_date,
    runtime_ms: Date.now() - t0,
    bills_linted: billSummary.stats.pending_bills_linted,
    bills_findings: billSummary.findings_total,
    conflicts_total: conflictSummary.stats.conflicts_total,
    unverified_conflicts: queue.totals.unverified_conflicts,
    unverified_bills: queue.totals.unverified_bill_findings,
    added_today_conflicts: addedTodayConflicts.length,
    added_today_bills: addedTodayBills.length,
    seen_conflict_keys: conflicts.map(conflictNaturalKey).sort(),
    seen_bill_keys: billFindings.map(billNaturalKey).sort(),
    akn_flagship_ok: aknManifest.totals.validated_ok,
    akn_whole_corpus_acts: wholeStats?.acts_scanned ?? 0,
    lean_ok: lean.ok,
    lean_sanctions: lean.sanctions,
  };
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2) + '\n', 'utf8');

  const compact = {
    bills: state.bills_findings,
    conflicts: state.conflicts_total,
    unverified_conflicts: state.unverified_conflicts,
    unverified_bills: state.unverified_bills,
    new_conflicts: state.added_today_conflicts,
    new_bills: state.added_today_bills,
    lean_ok: state.lean_ok,
    sec: Math.round(state.runtime_ms / 1000),
  };
  log(`✅ trimiteri: ${JSON.stringify(compact)}`);
  // Datele paginii sunt scrise; straja-daily.mjs trece linia asta la pași eșuați.
  if (lean.ok === false) log(`⚠️ trimiteri: Lean n-a trecut (datele paginii sunt la zi): ${lean.error.replace(/\s+/g, ' ')}`);
  return state;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = new Set(process.argv.slice(2));
  // Întâi copia arhivei actelor de pe VM-ul de căutare (doar când s-a schimbat generația); fără VM rămâne cea de ieri.
  if (!argv.has("--no-sync")) syncActeArchive();
  runDailyEngine({
    skipLean: argv.has('--skip-lean'),
    fullCorpus: argv.has('--full-corpus'),
  });
}
