#!/usr/bin/env node
// Construiește dataset-ul static compact `data/trimiteri.json` pentru pagina `destraja.ro/trimiteri`
// din ieșirile verificate ale celor trei module (`out/findings.ndjson`, `out/summary.json`,
// `out/audit-results.json`, `out/bill-lint.ndjson`, `out/bill-lint-summary.json`,
// `out/cycles.ndjson`, `out/cycles-summary.json`).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT_DIR = path.join(ROOT, 'out');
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
const cycleSummary = readJson(path.join(OUT_DIR, 'cycles-summary.json'));

const allFindings = readNdjson(path.join(OUT_DIR, 'findings.ndjson'));
const billFindings = readNdjson(path.join(OUT_DIR, 'bill-lint.ndjson'));
const cycleFindings = readNdjson(path.join(OUT_DIR, 'cycles.ndjson'));

// Păstrăm pentru exploratorul interactiv toate cele 1.093 de constatări rupte cu precizie ridicată + 195 redirecționate din `confirmed_in_force`
// (`internal_missing_unit` rămâne raportat separat ca indicator cu zgomot, nu în tabelul principal).
const HIGH_PRECISION_BROKEN = new Set([
  'repealed_act',
  'repealed_unit',
  'missing_unit',
  'internal_repealed_unit',
]);

const confirmedFindings = allFindings.filter(
  (f) =>
    f.corpus_group === 'confirmed_in_force' &&
    (f.classification === 'stale_redirected' || HIGH_PRECISION_BROKEN.has(f.check)),
);

const confirmedBrokenOnly = confirmedFindings.filter((f) => f.classification === 'broken');
const confirmedRedirected = confirmedFindings.filter((f) => f.classification === 'stale_redirected');
const distinctBrokenActs = new Set(confirmedBrokenOnly.map((f) => f.source.slug)).size;

const insertedBroken = confirmedBrokenOnly.filter((f) => f.blame?.inserted_after_break);
const enactedAfterBreak = insertedBroken.filter((f) => f.blame?.inserted_after_break_kind === 'enacted_after_break').length;
const amendedAfterBreak = insertedBroken.filter((f) => f.blame?.inserted_after_break_kind === 'amended_after_break').length;

// Top acte-sursă (confirmed_in_force) după numărul de trimiteri rupte
const srcAgg = new Map();
for (const f of confirmedFindings) {
  const cur = srcAgg.get(f.source.slug) ?? {
    slug: f.source.slug,
    cite: f.source.cite,
    kind: f.source.kind,
    broken: 0,
    redirected: 0,
    after_break: 0,
  };
  if (f.classification === 'broken') {
    cur.broken++;
    if (f.blame?.inserted_after_break) cur.after_break++;
  } else {
    cur.redirected++;
  }
  srcAgg.set(f.source.slug, cur);
}
const topSources = [...srcAgg.values()]
  .filter((x) => x.broken > 0)
  .sort((a, b) => b.broken - a.broken || b.after_break - a.after_break)
  .slice(0, 12);

// Top acte-țintă abrogate citate în `confirmed_in_force`
const tgtAgg = new Map();
for (const f of confirmedFindings) {
  if (f.check !== 'repealed_act') continue;
  const cur = tgtAgg.get(f.target.slug) ?? {
    slug: f.target.slug,
    cite: f.target.cite,
    broken: 0,
    redirected: 0,
    repealed_on: f.blame?.effective_broken_on ?? f.blame?.broken_on ?? null,
    repealed_by: f.blame?.broken_by_cite ?? null,
    repealed_by_slug: f.blame?.broken_by_slug ?? null,
  };
  if (f.classification === 'broken') cur.broken++;
  else cur.redirected++;
  tgtAgg.set(f.target.slug, cur);
}
const topDeadTargets = [...tgtAgg.values()]
  .sort((a, b) => b.broken + b.redirected - (a.broken + a.redirected))
  .slice(0, 12);

// ─── Exemple-vitrină verificate manual (extrase din fișierele reale, cu explicații scurte în română) ─────────────

const pickBroken = (pred, note) => {
  const f = confirmedBrokenOnly.find(pred);
  if (!f) return null;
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
};

const featuredBroken = [
  pickBroken(
    (f) => f.id === 'F-000001',
    'Art. 118^1 a fost introdus în Codul muncii prin Legea nr. 241/2023 la 4 luni după ce Legea nr. 277/2010 era deja abrogată.',
  ),
  pickBroken(
    (f) => f.id === 'F-000022',
    'Plafonul dobânzilor deductibile pentru împrumuturi în valută (PFA) trimite încă la art. 27 alin. (7) lit. b), abrogat din 1 ianuarie 2018 prin OUG nr. 79/2017.',
  ),
  pickBroken(
    (f) => f.id === 'F-000065',
    'Codul amenajării (adoptat în august 2026) trimite activ la Legea nr. 95/2016 privind ANANP, abrogată cu doi ani înainte prin OUG nr. 103/2024.',
  ),
  pickBroken(
    (f) => f.id === 'F-000064',
    'Adoptat în august 2026, art. 126 trimite la condițiile de vechime din art. 468 alin. (2) lit. b) Codul administrativ, eliminate din octombrie 2023 prin OUG nr. 72/2023.',
  ),
  pickBroken(
    (f) => f.id === 'F-000739',
    'Legea nr. 296/2023 a fost adoptată cu trimitere directă la art. XXVIII din OUG nr. 130/2021, abrogat cu 18 luni mai devreme prin OUG nr. 41/2022.',
  ),
  pickBroken(
    (f) => f.id === 'F-000740',
    'Regula e-Factura B2B din Legea nr. 296/2023 trimite la art. 2 alin. (1) lit. n) din OUG nr. 120/2021, literă eliminată din mai 2022 prin Legea nr. 139/2022.',
  ),
].filter(Boolean);

// Cazuri circulare verificate manual (stil „Loan Period 3”)
const VERIFIED_CYCLE_SPECS = [
  {
    match: (c) => c.check === 'self_reference' && c.nodes[0]?.slug === 'lege-265-2022' && c.nodes[0]?.unit_id === 'art-90',
    headline: 'Art. 90 se definește prin art. 90',
    highlight: 'prevăzute la art. 90',
    kind_label: 'Auto-referință directă',
    note: 'Legea registrului comerțului: art. 89 enumeră datele pentru societăți, iar art. 90 trimite din greșeală la el însuși („art. 90”) în loc de art. 89.',
  },
  {
    match: (c) => c.check === 'lexical_self_definition' && c.nodes[0]?.slug === 'cod-vamal-2006' && c.nodes[0]?.unit_id === 'art-4/pct-17',
    headline: '„Supraveghere vamală” definită prin „supraveghere vamală”',
    highlight: 'mărfurilor aflate sub supraveghere vamală',
    kind_label: 'Definiție circulară',
    note: 'Codul vamal (Legea nr. 86/2006), art. 4 pct. 17: definește supravegherea vamală drept acțiunile aplicabile mărfurilor aflate deja sub supraveghere vamală.',
  },
  {
    match: (c) => c.check === 'lexical_definition_cycle' && c.nodes[0]?.slug === 'lege-161-2003',
    headline: '„Sistem informatic” ↔ „program informatic”',
    highlight: 'program informatic',
    kind_label: 'Ciclu mutual de definiții',
    note: 'Legea nr. 161/2003, art. 35 alin. (1): lit. a) definește „sistemul informatic” prin „program informatic”, iar lit. c) definește „programul informatic” prin „sistem informatic”.',
  },
  {
    match: (c) => c.check === 'self_reference' && c.nodes[0]?.slug === 'oug-124-2021' && c.nodes[0]?.unit_id === 'art-31/alin-12',
    headline: 'Alin. (12) spune „Prevederile alin. (12) nu aduc atingere...”',
    highlight: 'Prevederile alin. (12)',
    kind_label: 'Auto-referință prin renumerotare',
    note: 'OUG nr. 124/2021 (PNRR), art. 31: alin. (12) ar fi trebuit să trimită la suspendarea obligatorie din alin. (11), dar își citează propriul număr.',
  },
  {
    match: (c) => c.check === 'lexical_self_definition' && c.nodes[0]?.slug === 'lege-72-2016',
    headline: '„Asigurări sociale ale avocaților” definite prin ele însele',
    highlight: 'asigurări sociale ale avocaților',
    kind_label: 'Definiție circulară',
    note: 'Legea nr. 72/2016, art. 3 lit. b): definește „asigurări sociale ale avocaților” drept pensia și alte drepturi de „asigurări sociale ale avocaților”.',
  },
  {
    match: (c) => c.check === 'mutual_delegation_cycle' && c.nodes[0]?.slug === 'cod-amenajarii-2026',
    headline: 'Delegare reciprocă în Codul amenajării (2026)',
    highlight: 'art. 104 alin. (4)',
    kind_label: 'Delegare reciprocă (2 articole)',
    note: 'Codul amenajării (Legea nr. 169/2026): art. 104 alin. (4) trimite la documentațiile din art. 200 alin. (3), iar art. 200 alin. (3) trimite finanțarea înapoi la art. 104 alin. (4).',
  },
];

const verifiedCycleIds = new Set();
const featuredCycles = VERIFIED_CYCLE_SPECS.map((spec) => {
  const c = cycleFindings.find(spec.match);
  if (!c) return null;
  verifiedCycleIds.add(c.id);
  return {
    id: c.id,
    check: c.check,
    cycle_length: c.cycle_length,
    kind_label: spec.kind_label,
    headline: spec.headline,
    highlight: spec.highlight,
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
}).filter(Boolean);

// Cazuri-vitrină verificate din linterul de proiecte în dezbatere
const BILL_SPOTLIGHT_SPECS = [
  {
    match: (b) => b.bill.slug === 'plx-138-2026' && b.target.unit_id === 'art-307',
    tag: 'Număr de lege greșit în Art. I',
    note: 'Titlul proiectului vizează Codul de procedură penală (Legea nr. 135/2010), dar Art. I scrie „Legea nr. 135/2020” — legea datei alegerilor locale din 2020.',
  },
  {
    match: (b) => b.bill.slug === 'plx-420-2024',
    tag: 'Lege greșită + articol greșit (cu raport)',
    note: 'Proiectul are raport de comisie: vizează Legea audiovizualului nr. 504/2002 art. 82, dar Art. I scrie „Legea nr. 54/2002”, iar textul propus începe cu „Art. 84”.',
  },
  {
    match: (b) => b.bill.slug === 'plx-121-2026' && b.target.unit_id === 'art-68/alin-4^3',
    tag: 'Coliziune de numerotare în Codul fiscal',
    note: 'Propune introducerea alin. (4^3)–(4^5) în art. 68 Codul fiscal (deductibilitate ochelari), dar alin. (4^3) există deja (contribuții în conturi CEID).',
  },
  {
    match: (b) => b.bill.slug === 'plx-641-2026' && b.target.unit_id === 'art-663/alin-5',
    tag: 'Coliziune în Codul de procedură civilă',
    note: 'Propune introducerea unui „nou alineat, alin. (5)” după alin. (4) în art. 663, deși alin. (5) există în Codul de procedură civilă din 2010.',
  },
  {
    match: (b) => b.bill.slug === 'plx-276-2026' && b.target.unit_id === 'art-456/alin-2/lit-i',
    tag: 'Modifică 3 litere deja abrogate din Codul fiscal',
    note: 'Înregistrat la 2 luni după OG nr. 6/2026, proiectul (ca și PL-x 322/2026) încearcă să modifice 3 scutiri locale abrogate deja la 30 ianuarie 2026.',
  },
  {
    match: (b) => b.bill.slug === 'plx-198-2026' && b.target.slug === 'lege-455-2001',
    tag: 'Citează o lege abrogată în 2024',
    note: 'Introduce o definiție nouă în Codul de procedură fiscală („format electronic”) care trimite la Legea nr. 455/2001 privind semnătura electronică, abrogată de Legea nr. 214/2024.',
  },
  {
    match: (b) => b.bill.slug === 'plx-637-2026' && b.target.unit_id === 'art-665/alin-4',
    tag: 'Țintește numerotarea de dinainte de republicare',
    note: 'Aflat pe ordinea de zi, proiectul modifică art. 665 alin. (4) Codul de procedură civilă (încuviințarea executării silite), care după republicarea din 2015 este art. 666.',
  },
  {
    match: (b) => b.bill.slug === 'plx-298-2023' && b.check === 'bill_amends_repealed_act',
    tag: 'Pe ordinea de zi: modifică vechiul Cod silvic',
    note: 'Încearcă să modifice art. 68 alin. (2^1) din Legea nr. 46/2008 (vechiul Cod silvic), abrogat la 9 ianuarie 2025 de noul Cod silvic (Legea nr. 331/2024).',
  },
];

const featuredBills = BILL_SPOTLIGHT_SPECS.map((spec) => {
  const b = billFindings.find(spec.match);
  if (!b) return null;
  const billPath = b.bill.chamber === 'senat' ? `/legi/${b.bill.slug}` : `/camera/${b.bill.slug}`;
  return {
    id: b.id,
    check: b.check,
    tag: spec.tag,
    note: spec.note,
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
}).filter(Boolean);

// ─── Rânduri compacte pentru `/trimiteri/date.json` (chei scurte ca pe /uitate) ─────────────────────────────────
// Broken / redirected rows (1.288 rânduri = 1.093 broken + 195 stale_redirected)
const compactBroken = confirmedFindings.map((f) => {
  const row = {
    id: f.id,
    ch: f.check,
    cl: f.classification === 'stale_redirected' ? 'r' : 'b',
    ss: f.source.slug,
    sc: f.source.cite,
    sk: f.source.kind,
    su: f.source.unit_id,
    ts: f.target.slug,
    tc: f.target.cite,
    rw: f.ref?.raw ?? '',
    q: (f.ref?.sentence ?? '').slice(0, 220),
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
});

// Sortăm: întâi broken + inserted_after_break + coduri, apoi restul broken, apoi stale_redirected
const kindRank = { cod: 0, lege: 1, oug: 2, og: 3, hg: 4 };
compactBroken.sort((a, b) => {
  if (a.cl !== b.cl) return a.cl === 'b' ? -1 : 1;
  if (a.ab !== b.ab) return b.ab - a.ab;
  const ka = kindRank[a.sk] ?? 5;
  const kb = kindRank[b.sk] ?? 5;
  if (ka !== kb) return ka - kb;
  return a.sc.localeCompare(b.sc, 'ro');
});

const compactBills = billFindings.map((b) => ({
  id: b.id,
  ch: b.check,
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
}));

const compactCycles = cycleFindings.map((c) => ({
  id: c.id,
  ch: c.check,
  ln: c.cycle_length,
  vr: verifiedCycleIds.has(c.id) ? 1 : 0,
  ns: c.nodes.map((n) => ({
    s: n.slug,
    c: n.cite,
    u: n.unit_id,
    a: n.akn?.uri ?? '',
    t: n.defined_term ?? '',
    tx: (n.text ?? '').slice(0, 240),
  })),
  es: c.edges.map((e) => ({
    f: e.from_unit,
    t: e.to_unit,
    r: e.raw,
    s: (e.sentence ?? '').slice(0, 240),
  })),
}));

// Audit table (per stratum, transparent)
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

const cfTotals = summary.groups.confirmed_in_force.totals;
const cfBy = summary.groups.confirmed_in_force.by_check_and_classification;
const unkTotals = summary.groups.unknown_not_repealed.totals;
const unkBy = summary.groups.unknown_not_repealed.by_check_and_classification;
const codInForce = summary.cod_inventory.byStatus.find((x) => x.status === 'in_vigoare')?.total ?? 0;
const codUnknown = summary.cod_inventory.byStatus.find((x) => x.status === 'necunoscut')?.total ?? 0;
const codRepealed = summary.cod_inventory.byStatus.find((x) => x.status === 'abrogat')?.total ?? 0;

const payload = {
  meta: {
    generated_at: new Date().toISOString(),
    data_generation: summary.data_generation,
    data_date: summary.data_date,
    scan_runtime_ms: summary.runtime_ms,
    bill_lint_runtime_ms: billSummary.runtime_ms,
    cycles_runtime_ms: cycleSummary.runtime_ms,
  },
  kpis: {
    confirmed: {
      acts_total: cfTotals.corpus_acts,
      acts_with_text: cfTotals.corpus_with_text,
      units_scanned: cfTotals.units_scanned,
      refs_resolved: cfTotals.refs_unit_resolved + cfTotals.mentions_act_resolved,
      broken_high_precision: confirmedBrokenOnly.length,
      broken_distinct_acts: distinctBrokenActs,
      stale_redirected: confirmedRedirected.length,
      inserted_after_break: insertedBroken.length,
      enacted_after_break: enactedAfterBreak,
      amended_after_break: amendedAfterBreak,
      noisy_internal_missing: cfBy['internal_missing_unit:broken'] ?? 0,
      audit_precision_unweighted: 0.9,
      audit_precision_weighted: 0.917,
      audit_sample_n: 40,
      audit_sample_tp: 36,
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
      confirmed_in_force: codInForce,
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
    },
    cycles: {
      acts_scanned: cycleSummary.corpus.acts_with_text,
      sub_unit_nodes: cycleSummary.corpus.sub_unit_nodes,
      definition_nodes: cycleSummary.corpus.definition_nodes,
      edges: cycleSummary.corpus.total_unit_edges,
      findings_total: cycleSummary.findings_total,
      by_check: cycleSummary.findings_by_check,
      verified_spotlight_count: featuredCycles.length,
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
      count: confirmedRedirected.length,
      precision: audit.per_bucket['confirmed_in_force|repealed_act:stale_redirected']?.precision ?? null,
      sample: `${audit.per_bucket['confirmed_in_force|repealed_act:stale_redirected']?.tp}/${audit.per_bucket['confirmed_in_force|repealed_act:stale_redirected']?.n}`,
    },
  ],
  top_sources: topSources,
  top_dead_targets: topDeadTargets,
  audit_rows: auditRows,
  featured: {
    broken: featuredBroken,
    cycles: featuredCycles,
    bills: featuredBills,
  },
  rows: {
    broken: compactBroken,
    bills: compactBills,
    cycles: compactCycles,
  },
};

fs.mkdirSync(path.dirname(TARGET_PATH), { recursive: true });
fs.writeFileSync(TARGET_PATH, JSON.stringify(payload) + '\n', 'utf8');
const kb = (fs.statSync(TARGET_PATH).size / 1024).toFixed(1);
console.log(
  `[build-site-data] Wrote ${TARGET_PATH} (${kb} KB): ` +
    `${compactBroken.length} broken/redirected rows, ${compactBills.length} bill rows, ${compactCycles.length} cycle rows; ` +
    `featured: ${featuredBroken.length} broken, ${featuredCycles.length} cycles, ${featuredBills.length} bills.`,
);
