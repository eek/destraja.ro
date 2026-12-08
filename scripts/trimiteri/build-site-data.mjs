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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT_DIR = path.join(ROOT, 'out');
const ACTE_DIR = path.join(ROOT, '.cache/acte');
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
const audit = readJson(path.join(OUT_DIR, 'audit-results.json'));
const billSummary = readJson(path.join(OUT_DIR, 'bill-lint-summary.json'));
const billAudit = readJson(path.join(OUT_DIR, 'bill-audit-results.json'));
const cycleSummary = readJson(path.join(OUT_DIR, 'cycles-summary.json'));

const allFindings = readNdjson(path.join(OUT_DIR, 'findings.ndjson'));
const billFindings = readNdjson(path.join(OUT_DIR, 'bill-lint.ndjson'));
const cycleFindings = readNdjson(path.join(OUT_DIR, 'cycles.ndjson'));

const findingById = new Map(allFindings.map((f) => [f.id, f]));
const billById = new Map(billFindings.map((b) => [b.id, b]));

// Măsurăm exact distribuția `status_source` pentru cele 1.044 de acte deduplicate cu `status = 'in_vigoare'`
// ca să explicăm transparent regula din `acte-server` (unde `/acte` nu afișează etichetă „în vigoare”).
let statusSourceBreakdown = { portal_form: 0, amendments: 0, other: 0 };
if (fs.existsSync(ACTE_DIR)) {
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
    note: 'Art. 118^1 a fost introdus în Codul muncii prin Legea nr. 241/2023 la 4 luni după ce Legea nr. 277/2010 era deja abrogată de Legea nr. 196/2016.',
  },
  {
    id: 'F-000022',
    note: 'Plafonul dobânzilor deductibile pentru împrumuturi în valută (PFA) trimite încă la art. 27 alin. (7) lit. b), articol abrogat integral din 1 ianuarie 2018 prin OUG nr. 79/2017.',
  },
  {
    id: 'F-000065',
    note: 'Codul amenajării (adoptat în august 2026) trimite activ la Legea nr. 95/2016 privind ANANP, abrogată cu doi ani înainte prin OUG nr. 103/2024.',
  },
  {
    id: 'F-000739',
    note: 'Legea nr. 296/2023 a fost adoptată cu trimitere directă la art. XXVIII din OUG nr. 130/2021, abrogat cu 18 luni mai devreme prin OUG nr. 41/2022.',
  },
  {
    id: 'F-000571',
    note: 'Art. 79 alin. (1) lit. c) din Legea nr. 100/2016 tipărește „art. 181 - 185 din Legea nr. 78/2000” (indice pierdut pentru art. 18^1–18^5); Legea nr. 78/2000 are doar 33 de articole.',
  },
  {
    id: 'F-001346',
    note: 'Art. 34 alin. (1) din OG nr. 2/2001 exclude aplicarea „art. 236^1 din Codul de procedură civilă”, articol din vechiul Cod din 1865 care nu există în Legea nr. 134/2010.',
  },
];

const featuredBrokenNoteById = new Map(FEATURED_BROKEN_SPECS.map((s) => [s.id, s.note]));

const featuredBroken = FEATURED_BROKEN_SPECS.map(({ id, note }) => {
  const f = findingById.get(id);
  if (!f) throw new Error(`Featured broken finding not found: ${id}`);
  return {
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
    quote: (f.ref?.sentence ?? '').slice(0, 320),
    broken_by: f.blame?.broken_by_cite ?? null,
    broken_on: f.blame?.effective_broken_on ?? f.blame?.broken_on ?? null,
    inserted_after_break: Boolean(f.blame?.inserted_after_break),
    inserted_by: f.blame?.inserted_by_cite ?? null,
    inserted_on: f.blame?.inserted_on ?? null,
    note,
  };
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

const featuredCycles = VERIFIED_SELF_REF_SPECS.map((spec) => {
  const c = cycleFindings.find(spec.match);
  if (!c) throw new Error(`Verified self-reference not found in out/cycles.ndjson: ${spec.headline}`);
  return {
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
  };
});

// ─── 3. Proiecte în Parlament verificate vizual pe PDF-urile oficiale ───────────────────────────────────────────
const billAuditById = new Map();
for (const item of billAudit.items) {
  if (item.verdict === 'TP') billAuditById.set(item.id, { ...item, source_tag: 'audit_pdf' });
}
for (const item of billAudit.extra_verified_outside_sample ?? []) {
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

const featuredBills = BILL_SPOTLIGHT_SPECS.map((spec) => {
  const b = billById.get(spec.id);
  const v = billAuditById.get(spec.id);
  if (!b || !v) throw new Error(`Featured bill must be PDF-verified TP: ${spec.id}`);
  const billPath = b.bill.chamber === 'senat' ? `/legi/${b.bill.slug}` : `/camera/${b.bill.slug}`;
  return {
    id: b.id,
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
  };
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
    rw: f.ref?.raw ?? '',
    q: (f.ref?.sentence ?? '').slice(0, 240),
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
  const f = findingById.get(item.finding_id);
  if (!f) continue;
  const note = featuredBrokenNoteById.get(f.id) ?? item.note;
  verifiedBrokenMap.set(f.id, toVerifiedBrokenRow(f, 'audit_esantion', note));
}

for (const { id, note } of FEATURED_BROKEN_SPECS) {
  if (verifiedBrokenMap.has(id)) continue;
  const f = findingById.get(id);
  if (!f) continue;
  verifiedBrokenMap.set(id, toVerifiedBrokenRow(f, 'verificat_vitrina', note));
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

// 4b. Proiecte parlamentare: STRICT cele 29 TP verificate vizual pe PDF (28 din eșantionul de 35 + 1 suplimentar)
const verifiedBillRows = [...billAuditById.values()]
  .map((v) => {
    const b = billById.get(v.id);
    if (!b) throw new Error(`Bill finding missing: ${v.id}`);
    return {
      id: b.id,
      ch: b.check,
      vs: v.source_tag,
      pdf: `${v.pdf_file} (p. ${v.pdf_pages})`,
      vn: v.note,
      bi: b.bill.bill_id,
      bs: b.bill.slug,
      bp: b.bill.chamber === 'senat' ? `/legi/${b.bill.slug}` : `/camera/${b.bill.slug}`,
      bt: b.bill.title,
      cm: b.bill.chamber,
      st: b.bill.stage,
      rg: b.bill.registered ?? '',
      bu: b.bill.unit_id,
      ts: b.target.slug,
      tc: b.target.cite,
      tu: b.target.unit_id ?? '',
      ta: b.target.akn?.uri ?? '',
      q: (b.quote ?? '').slice(0, 280),
      ex: (b.target.existing_text ?? b.target.unit_text ?? '').slice(0, 200),
      bb: b.blame?.broken_by_cite ?? '',
      bo: b.blame?.effective_broken_on ?? b.blame?.broken_on ?? '',
    };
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
      findings_total: billSummary.findings_total,
      distinct_bills: billSummary.distinct_bills_flagged,
      by_check: billSummary.stats.findings_by_check,
      audit_sample_n: billAudit.total_audited,
      audit_sample_tp: billAudit.unweighted.tp,
      audit_precision_unweighted: billAudit.unweighted.precision,
      audit_precision_weighted: billAudit.weighted.precision,
      audit_estimated_tp: billAudit.weighted.estimated_tp,
      audit_ocr_fps: billAudit.ocr_caused_fps,
      verified_public_count: verifiedBillRows.length,
    },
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
  },
};

fs.mkdirSync(path.dirname(TARGET_PATH), { recursive: true });
fs.writeFileSync(TARGET_PATH, JSON.stringify(payload) + '\n', 'utf8');
const kb = (fs.statSync(TARGET_PATH).size / 1024).toFixed(1);
console.log(
  `[build-site-data] Wrote ${TARGET_PATH} (${kb} KB) — STRICTLY VERIFIED ROWS ONLY: ` +
    `${verifiedBrokenRows.length} legislation (${verifiedBrokenCount} broken + ${verifiedRedirectedCount} redirected), ` +
    `${verifiedBillRows.length} PDF-verified bills, ${verifiedCycleRows.length} MO-verified self-refs.`,
);
