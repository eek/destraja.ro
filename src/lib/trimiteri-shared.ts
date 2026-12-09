// Tipuri, etichete și formatări pure (fără importuri Node) partajate între server (`/trimiteri`) și client (`TrimiteriExplorer`).

export type BrokenCheckKey = 'repealed_act' | 'repealed_unit' | 'missing_unit' | 'internal_repealed_unit';
export type BillCheckKey =
  | 'bill_targets_repealed_unit'
  | 'bill_insert_collision'
  | 'bill_targets_missing_unit'
  | 'bill_introduces_broken_ref'
  | 'bill_amends_repealed_act';
export type CycleCheckKey = 'self_reference' | 'definition_cycle' | 'mutual_delegation_cycle' | 'cross_act_delegation_cycle';
export type ConflictKindKey = 'concurrent_insert_collision' | 'concurrent_repeal_vs_modify' | 'concurrent_unit_modification';

export interface VerifiedConflictBill {
  slug: string;
  bill_id: string;
  bill_path: string;
  stage: string;
  op: string;
  unit_id: string;
  pdf_ref: string;
  summary: string;
}

export interface VerifiedConflictRow {
  id: string;
  conflict_kind: ConflictKindKey;
  divergent_texts: boolean;
  target_slug: string;
  target_cite: string;
  target_unit: string;
  target_akn: string | null;
  note: string;
  bills: VerifiedConflictBill[];
}

export type EpistemicTier = 'mechanical' | 'model';

export interface InspectorCase {
  id: string;
  label: string;
  tier: EpistemicTier;
  category: string;
  summary: string;
  caveat?: string;
  akn_file: string;
  akn_xml_snippet: string;
  lean_module: string;
  lean_theorem: string;
  lean_code_snippet: string;
}

export interface FormalPipelineSummary {
  corpus_health: {
    necunoscut_core_total: number;
    likely_one_off_hg: number;
    cod_necunoscut: number;
    unconsolidated_with_amendments: number;
    stale_republications: number;
    audited_acts: number;
    audited_articles: number;
  };
  akn_xml: {
    schema: string;
    exported_acts: number;
    exported_bills: number;
    validated_ok: number;
    total_articles_xml: number;
    total_inline_refs_xml: number;
    whole_corpus_acts?: number;
    whole_corpus_valid?: number;
    whole_corpus_articles?: number;
    whole_corpus_sanctions?: number;
    whole_corpus_criminal_penalties?: number;
    whole_corpus_deadlines?: number;
    whole_corpus_mandates?: number;
    sample_files: { slug: string; kind: 'act' | 'bill'; work_uri: string; articles: number; refs: number; bytes: number }[];
  };
  lean4: {
    toolchain: string;
    modules: string[];
    theorems_count: number;
    mechanical_theorems_count?: number;
    model_theorems_count?: number;
    sorry_count: number;
    compiled_ok: boolean;
    highlights: { module: string; theorem: string; tier?: EpistemicTier; statement: string }[];
  };
  inspector_cases?: InspectorCase[];
}

export interface VerifiedBrokenRow {
  id: string;
  ch: BrokenCheckKey;
  cl: 'b' | 'r';
  vs: 'audit_esantion' | 'verificat_vitrina';
  vn: string;
  ss: string;
  sc: string;
  sk: string;
  su: string;
  sa?: string;
  ts: string;
  tc: string;
  tu?: string;
  ta?: string;
  rw: string;
  q: string;
  bb?: string;
  bo?: string;
  ab?: 1;
  ak?: string;
  ib?: string;
  io?: string;
  rd?: string;
}

export interface VerifiedBillRow {
  id: string;
  ch: BillCheckKey;
  vs: 'audit_pdf' | 'verificat_pdf';
  pdf: string;
  vn: string;
  bi: string;
  bs: string;
  bp: string;
  bt: string;
  cm: string;
  st: string;
  rg: string;
  bu: string;
  ts: string;
  tc: string;
  tu: string;
  ta: string;
  q: string;
  ex: string;
  bb: string;
  bo: string;
}

export interface VerifiedCycleRow {
  id: string;
  ch: CycleCheckKey;
  ln: number;
  mo: string;
  vn: string;
  ns: { s: string; c: string; u: string; a: string; t: string; tx: string }[];
  es: { f: string; t: string; r: string; s: string }[];
}

export interface FeaturedBroken {
  id: string;
  check: BrokenCheckKey;
  source_slug: string;
  source_cite: string;
  source_unit: string;
  source_akn: string | null;
  target_slug: string;
  target_cite: string;
  target_unit: string | null;
  target_akn: string | null;
  ref_raw: string;
  quote: string;
  broken_by: string | null;
  broken_on: string | null;
  inserted_after_break: boolean;
  inserted_by: string | null;
  inserted_on: string | null;
  note: string;
}

export interface FeaturedCycle {
  id: string;
  check: CycleCheckKey;
  cycle_length: number;
  kind_label: string;
  headline: string;
  highlight: string;
  mo_verification: string;
  note: string;
  nodes: {
    slug: string;
    cite: string;
    unit_id: string;
    akn: string | null;
    defined_term: string | null;
    text: string;
  }[];
}

export interface FeaturedBill {
  id: string;
  check: BillCheckKey;
  tag: string;
  note: string;
  pdf_ref: string;
  bill_id: string;
  bill_slug: string;
  bill_path: string;
  bill_title: string;
  chamber: string;
  stage: string;
  registered: string | null;
  bill_unit: string;
  target_slug: string;
  target_cite: string;
  target_unit: string | null;
  target_akn: string | null;
  quote: string;
  existing: string | null;
  broken_by: string | null;
  broken_on: string | null;
}

export interface TrimiteriData {
  meta: {
    generated_at: string;
    data_generation: string;
    data_date: string;
    scan_runtime_ms: number;
    bill_lint_runtime_ms: number;
    cycles_runtime_ms: number;
    publish_policy: string;
  };
  kpis: {
    active_group: {
      acts_total: number;
      acts_with_text: number;
      status_source: { portal_form: number; amendments: number; other: number };
      units_scanned: number;
      refs_resolved: number;
      broken_high_precision: number;
      broken_distinct_acts: number;
      stale_redirected: number;
      inserted_after_break: number;
      enacted_after_break: number;
      amended_after_break: number;
      noisy_internal_missing: number;
      audit_precision_unweighted: number;
      audit_precision_weighted: number;
      audit_sample_n: number;
      audit_sample_tp: number;
      verified_public_broken: number;
      verified_public_redirected: number;
    };
    unknown_not_repealed: {
      acts_total: number;
      acts_with_text: number;
      findings_total: number;
      broken_raw: number;
      stale_redirected: number;
      audit_precision_unweighted: number;
      audit_sample_n: number;
      audit_sample_tp: number;
    };
    cod_inventory: {
      total: number;
      active_index: number;
      unknown_status: number;
      unknown_not_repealed: number;
      repealed: number;
    };
    bills: {
      pending_linted: number;
      closed_skipped: number;
      senat: number;
      camera: number;
      points_scanned: number;
      findings_total: number;
      distinct_bills: number;
      by_check: Record<string, number>;
      audit_sample_n: number;
      audit_sample_tp: number;
      audit_precision_unweighted: number;
      audit_precision_weighted: number;
      audit_estimated_tp: number;
      audit_ocr_fps: number;
      verified_public_count: number;
      audit_pool?: number;
      v2_findings_total?: number;
      v2_benchmark_tp?: number;
      v2_benchmark_fp?: number;
    };
    conflicts?: {
      distinct_initiatives: number;
      conflicts_total: number;
      by_kind: Record<ConflictKindKey, number>;
      distinct_bills_involved: number;
      distinct_target_acts: number;
      verified_public_count: number;
    };
    cycles: {
      acts_scanned: number;
      sub_unit_nodes: number;
      edges: number;
      structural_findings_total: number;
      by_check: Record<string, number>;
      verified_self_refs_count: number;
    };
  };
  breakdown: { key: string; label: string; count: number; precision: number | null; sample: string }[];
  audit_rows: { group: string; check_class: string; n: number; tp: number; fp: number; pool_size: number; precision: number }[];
  bill_audit_rows: { check: BillCheckKey; pool_size: number; n: number; tp: number; fp: number; precision: number }[];
  featured: {
    broken: FeaturedBroken[];
    cycles: FeaturedCycle[];
    bills: FeaturedBill[];
  };
  verified_rows: {
    broken: VerifiedBrokenRow[];
    bills: VerifiedBillRow[];
    cycles: VerifiedCycleRow[];
    conflicts?: VerifiedConflictRow[];
  };
  formal_pipeline?: FormalPipelineSummary;
}

export const BROKEN_CHECK_LABEL: Record<BrokenCheckKey, string> = {
  repealed_act: 'Act abrogat',
  repealed_unit: 'Unitate abrogată',
  missing_unit: 'Unitate inexistentă',
  internal_repealed_unit: 'Internă abrogată',
};

export const BILL_CHECK_LABEL: Record<BillCheckKey, string> = {
  bill_targets_repealed_unit: 'Modifică un text abrogat',
  bill_insert_collision: 'Număr deja folosit',
  bill_targets_missing_unit: 'Articol sau lege greșită',
  bill_introduces_broken_ref: 'Trimite la un text abrogat',
  bill_amends_repealed_act: 'Modifică o lege abrogată',
};

export const CYCLE_CHECK_LABEL: Record<CycleCheckKey, string> = {
  self_reference: 'Auto-referință directă',
  definition_cycle: 'Ciclu structural de definiții',
  mutual_delegation_cycle: 'Delegare reciprocă',
  cross_act_delegation_cycle: 'Delegare între acte',
};

export const CONFLICT_KIND_LABEL: Record<ConflictKindKey, string> = {
  concurrent_insert_collision: 'Același număr nou, texte diferite',
  concurrent_repeal_vs_modify: 'Unul abrogă, altul modifică același text',
  concurrent_unit_modification: 'Proiecte care schimbă același text',
};

/** Formatează un unit_id intern (`art-68/alin-4^3/lit-a`) pentru citire umană (`art. 68 alin. (4^3) lit. a)`). */
export function formatUnitId(uid: string | null | undefined): string {
  if (!uid) return 'întreg actul';
  return uid
    .split('/')
    .map((seg) => {
      if (seg.startsWith('art-')) return `art. ${seg.slice(4)}`;
      if (seg.startsWith('alin-')) return `alin. (${seg.slice(5)})`;
      if (seg.startsWith('lit-')) return `lit. ${seg.slice(4)})`;
      if (seg.startsWith('pct-')) return `pct. ${seg.slice(4)}`;
      if (seg.startsWith('anexa-')) return `anexa ${seg.slice(6)}`;
      return seg;
    })
    .join(' ');
}
