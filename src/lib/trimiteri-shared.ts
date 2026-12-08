// Tipuri, etichete și formatări pure (fără importuri Node) partajate între server (`/trimiteri`) și client (`TrimiteriExplorer`).

export type BrokenCheckKey = 'repealed_act' | 'repealed_unit' | 'missing_unit' | 'internal_repealed_unit';
export type BillCheckKey =
  | 'bill_targets_repealed_unit'
  | 'bill_insert_collision'
  | 'bill_targets_missing_unit'
  | 'bill_introduces_broken_ref'
  | 'bill_amends_repealed_act';
export type CycleCheckKey =
  | 'self_reference'
  | 'lexical_definition_cycle'
  | 'lexical_self_definition'
  | 'definition_cycle'
  | 'mutual_delegation_cycle'
  | 'cross_act_delegation_cycle';

export interface CompactBrokenRow {
  id: string;
  ch: BrokenCheckKey;
  cl: 'b' | 'r';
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

export interface CompactBillRow {
  id: string;
  ch: BillCheckKey;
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

export interface CompactCycleRow {
  id: string;
  ch: CycleCheckKey;
  ln: number;
  vr: number;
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
  };
  kpis: {
    confirmed: {
      acts_total: number;
      acts_with_text: number;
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
      confirmed_in_force: number;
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
    };
    cycles: {
      acts_scanned: number;
      sub_unit_nodes: number;
      definition_nodes: number;
      edges: number;
      findings_total: number;
      by_check: Record<string, number>;
      verified_spotlight_count: number;
    };
  };
  breakdown: { key: string; label: string; count: number; precision: number | null; sample: string }[];
  top_sources: { slug: string; cite: string; kind: string; broken: number; redirected: number; after_break: number }[];
  top_dead_targets: {
    slug: string;
    cite: string;
    broken: number;
    redirected: number;
    repealed_on: string | null;
    repealed_by: string | null;
    repealed_by_slug: string | null;
  }[];
  audit_rows: { group: string; check_class: string; n: number; tp: number; fp: number; pool_size: number; precision: number }[];
  featured: {
    broken: FeaturedBroken[];
    cycles: FeaturedCycle[];
    bills: FeaturedBill[];
  };
  rows: {
    broken: CompactBrokenRow[];
    bills: CompactBillRow[];
    cycles: CompactCycleRow[];
  };
}

export interface TrimiteriDatePayload {
  broken: CompactBrokenRow[];
  bills: CompactBillRow[];
  cycles: CompactCycleRow[];
}

export const BROKEN_CHECK_LABEL: Record<BrokenCheckKey, string> = {
  repealed_act: 'Act abrogat',
  repealed_unit: 'Unitate abrogată',
  missing_unit: 'Unitate inexistentă',
  internal_repealed_unit: 'Internă abrogată',
};

export const BILL_CHECK_LABEL: Record<BillCheckKey, string> = {
  bill_targets_repealed_unit: 'Modifică unitate abrogată',
  bill_insert_collision: 'Coliziune de numerotare',
  bill_targets_missing_unit: 'Unitate / lege greșită',
  bill_introduces_broken_ref: 'Citează act/unitate moartă',
  bill_amends_repealed_act: 'Modifică act abrogat',
};

export const CYCLE_CHECK_LABEL: Record<CycleCheckKey, string> = {
  self_reference: 'Auto-referință structurală',
  lexical_definition_cycle: 'Definiții mutuale circulare',
  lexical_self_definition: 'Auto-definiție lexicală',
  definition_cycle: 'Ciclu structural de definiții',
  mutual_delegation_cycle: 'Delegare reciprocă',
  cross_act_delegation_cycle: 'Delegare între acte',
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
