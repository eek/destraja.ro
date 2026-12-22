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

/**
 * O trimitere dintr-o frază, [început, sfârșit, cheie]: cheia unei fișe din /trimiteri/refs.json (ce scria, cine a
 * abrogat, unde duce) sau „@/cale” pentru pagina unui proiect. Le calculează scripts/trimiteri/text-refs.mjs.
 */
export type RefSpan = [number, number, string];
/** O bucată de frază: text simplu sau o trimitere cu cheia fișei ei. */
export type RefPart = string | { t: string; k: string };

export interface VerifiedConflictBill {
  slug: string;
  bill_id: string;
  bill_path: string;
  stage: string;
  op: string;
  unit_id: string;
  pdf_ref: string;
  /** PDF-ul oficial (cdep.ro / senat.ro) și pagina verificată. */
  pdf_url?: string;
  pdf_page?: number;
  summary: string;
  /** Trimiterile din rezumat. */
  sr?: RefSpan[];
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
  /** Trimiterile din notă și fișa prevederii schimbate. */
  nr?: RefSpan[];
  kt?: string;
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
  /** Trimiterile din notă; fișele sursei, ale țintei și a prevederii care a abrogat ținta. */
  vnr?: RefSpan[];
  ks?: string;
  kt?: string;
  kb?: string;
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
  /** Ziua în care legea s-a schimbat, doar dacă e după depunerea proiectului: proiectul e depășit, nu greșit. */
  dp?: string;
  /** Propoziția scrisă de mână pentru cazurile din vitrină (altfel o compune billHeadline). */
  hl?: string;
  /** Ținta din proiect e chiar numărul de lege greșit: fără link spre ea. */
  wl?: 1;
  /** Numărul greșit, cum apare în proiect (evidențiat în citat). */
  mk?: string;
  /** Rândul din proiect care conține numărul greșit, când punctul semnalat nu-l conține (de obicei art. I). */
  aq?: string;
  /** PDF-ul oficial și pagina verificată. */
  pu?: string;
  pg?: number;
  /** Trimiterile din titlu și din notă; fișa țintei și a prevederii care a abrogat-o. */
  hlr?: RefSpan[];
  vnr?: RefSpan[];
  kt?: string;
  kb?: string;
}

export interface VerifiedCycleRow {
  id: string;
  ch: CycleCheckKey;
  ln: number;
  mo: string;
  vn: string;
  ns: { s: string; c: string; u: string; a: string; t: string; tx: string; k?: string }[];
  es: { f: string; t: string; r: string; s: string }[];
  vnr?: RefSpan[];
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

/** Un tip de semnalare: câte sunt, câte au fost trase la întâmplare și câte s-au confirmat. */
export interface SampleRow {
  check: string;
  pool_size: number;
  n: number;
  tp: number;
  precision: number;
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
      noisy_internal_missing: { count: number; sample_n: number; sample_tp: number };
      sample_n: number;
      sample_tp: number;
      /** Cât se confirmă din semnalările numărate, după eșantion, ponderat cu mărimea fiecărui tip. */
      precision: number;
      verified_public_broken: number;
      verified_public_redirected: number;
    };
    unknown_not_repealed: {
      acts_total: number;
      acts_with_text: number;
      findings_total: number;
      broken_raw: number;
      stale_redirected: number;
      sample_n: number;
      sample_tp: number;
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
      sample_n: number;
      sample_tp: number;
      precision: number;
      verified_public_count: number;
      /** Câte dintre cazurile publicate sunt proiecte depășite de o lege nouă, nu greșeli. */
      verified_overtaken: number;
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
      by_check: Record<string, number>;
      verified_self_refs_count: number;
    };
  };
  breakdown: { key: string; count: number; sample: string }[];
  sample: { seed: number; drawn_on: string; judged_by: string; laws: SampleRow[]; bills: SampleRow[] };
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
  repealed_act: 'Trimite la o lege abrogată',
  repealed_unit: 'Trimite la o prevedere abrogată',
  missing_unit: 'Trimite la o prevedere care nu există',
  internal_repealed_unit: 'Trimite la o prevedere abrogată din același act',
};

export const BILL_CHECK_LABEL: Record<BillCheckKey, string> = {
  bill_targets_repealed_unit: 'Modifică o prevedere abrogată',
  bill_insert_collision: 'Număr deja folosit',
  bill_targets_missing_unit: 'Articol sau lege greșită',
  bill_introduces_broken_ref: 'Trimite la o prevedere abrogată',
  bill_amends_repealed_act: 'Modifică o lege abrogată',
};

/** Eticheta unui proiect scris corect, pe o lege schimbată după depunerea lui (rândurile cu `dp`). */
export const OVERTAKEN_LABEL = 'Depășit de o lege nouă';

export const CYCLE_CHECK_LABEL: Record<CycleCheckKey, string> = {
  self_reference: 'Trimite la el însuși',
  definition_cycle: 'Definiții în cerc',
  mutual_delegation_cycle: 'Delegare reciprocă',
  cross_act_delegation_cycle: 'Delegare între acte',
};

export const CONFLICT_KIND_LABEL: Record<ConflictKindKey, string> = {
  concurrent_insert_collision: 'Același număr nou, texte diferite',
  concurrent_repeal_vs_modify: 'Unul abrogă, altul modifică',
  concurrent_unit_modification: 'Schimbă același text',
};

/** Formatează un unit_id intern (`art-68/alin-4^3/lit-a`) pentru citire umană (`art. 68 alin. (4^3) lit. a)`). */
const SUP_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/** „118^1”, „alin. (4^3)” → „118¹”, „alin. (4³)”: indicii articolelor cum apar în Monitorul Oficial. */
export function supText(text: string): string {
  return text.replace(/([\d\p{L}])\^(\d+)/gu, (_, d: string, n: string) => d + [...n].map((c) => SUP_DIGITS[Number(c)]).join(''));
}

export function formatUnitId(uid: string | null | undefined): string {
  if (!uid) return 'întreg actul';
  const label = uid
    .split('/')
    .map((seg) => {
      if (seg.startsWith('art-')) {
        const n = seg.slice(4);
        // Articolele cu cifre romane (art. I, art. XXVIII) se scriu cu majuscule; „art-unic” e articolul unic.
        if (n === 'unic') return 'articolul unic';
        return `art. ${/^[ivxlcdm]+$/.test(n) ? n.toUpperCase() : n}`;
      }
      if (seg.startsWith('alin-')) return `alin. (${seg.slice(5)})`;
      if (seg.startsWith('lit-')) return `lit. ${seg.slice(4)})`;
      if (seg.startsWith('pct-')) return `pct. ${seg.slice(4)}`;
      if (seg.startsWith('anexa-')) return `anexa ${seg.slice(6)}`;
      return seg;
    })
    .join(' ');
  return supText(label);
}

// ─── Fraze pe înțelesul oricui (aceleași pe /trimiteri și pe paginile proiectelor) ─────────────────────────

const MONTHS_RO = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];

/** `2025-01-09` → `9 ianuarie 2025`. */
export function dateLong(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso ?? '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS_RO[m - 1]} ${y}`;
}

/** Numele scurte pe care le folosește oricine: „OUG nr. 93/2012”, „Codul fiscal”. */
export function shortCite(cite: string): string {
  const code = cite.match(/^(Codul [^()]+?)\s*\((?:Legea|Ordonanța|OUG|OG|Decretul|Hotărârea)[^)]*\)$/);
  if (code) return code[1];
  return cite
    .replace(/^Ordonanța de urgență a Guvernului/, 'OUG')
    .replace(/^Ordonanța Guvernului/, 'OG')
    .replace(/^Hotărârea Guvernului/, 'HG');
}

const upperFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

const ref = (t: string, k?: string | null): RefPart => (k ? { t, k } : t);
/** Textul unei fraze din bucăți (pentru căutare și pentru locurile fără legături). */
export const partsText = (parts: RefPart[]): string => parts.map((p) => (typeof p === 'string' ? p : p.t)).join('');
/** O frază din date, cu trimiterile ei, în bucăți. */
export function spanParts(text: string | null | undefined, spans?: RefSpan[]): RefPart[] {
  const t = text ?? '';
  if (!spans?.length) return t ? [t] : [];
  const out: RefPart[] = [];
  let at = 0;
  for (const [s, e, k] of spans) {
    if (s < at || e > t.length) continue;
    if (s > at) out.push(t.slice(at, s));
    out.push({ t: t.slice(s, e), k });
    at = e;
  }
  if (at < t.length) out.push(t.slice(at));
  return out;
}

/** „art. 7 alin. (6) din OUG nr. 93/2012” (sau doar actul, dacă trimiterea e la tot actul). */
export function unitOf(uid: string | null | undefined, cite: string): string {
  return uid ? `${formatUnitId(uid)} din ${shortCite(cite)}` : shortCite(cite);
}

/** Adresa articolului pe destraja.ro/acte; o prevedere care nu există duce la articolul din care ar face parte. */
export function actHref(slug: string, uid?: string | null, parentOnly = false): string {
  if (!uid) return `/acte/${slug}`;
  return `/acte/${slug}#${parentOnly ? uid.split('/')[0] : uid}`;
}

function sameActPhrase(cite: string): string {
  if (/^Codul/.test(cite)) return 'același cod';
  if (/^(Ordonanța|OUG|OG)/.test(cite)) return 'aceeași ordonanță';
  if (/^(Hotărârea|HG)/.test(cite)) return 'aceeași hotărâre';
  if (/^Legea/.test(cite)) return 'aceeași lege';
  return 'același act';
}

/** Ce e greșit, într-o propoziție, pentru o trimitere ruptă din legislația în vigoare; sursa și ținta sunt legături. */
export function brokenHeadlineParts(
  r: Pick<VerifiedBrokenRow, 'ch' | 'cl' | 'sc' | 'su' | 'tc' | 'tu'> & { ks?: string; kt?: string },
): RefPart[] {
  const src = ref(upperFirst(unitOf(r.su, r.sc)), r.ks);
  const tgt = ref(unitOf(r.tu, r.tc), r.kt);
  if (r.cl === 'r') return [src, ' trimite la ', tgt, '; între timp, o lege nouă i-a luat locul.'];
  switch (r.ch) {
    case 'repealed_act':
    case 'repealed_unit':
      return [src, ' trimite la ', tgt, ', care nu mai e în vigoare.'];
    case 'missing_unit':
      return [src, ' trimite la ', tgt, ', care nu există.'];
    case 'internal_repealed_unit':
      return [src, ' trimite la ', ref(`${formatUnitId(r.tu)} din ${sameActPhrase(r.sc)}`, r.kt), ', care nu mai e în vigoare.'];
  }
}
export const brokenHeadline = (r: Parameters<typeof brokenHeadlineParts>[0]): string => partsText(brokenHeadlineParts(r));

/** Ce e nepotrivit, într-o propoziție, într-un proiect aflat în Parlament. */
export function billHeadlineParts(
  r: Pick<VerifiedBillRow, 'ch' | 'tc' | 'tu'> & { hl?: string; hlr?: RefSpan[]; kt?: string; dp?: string },
): RefPart[] {
  if (r.hl) return spanParts(r.hl, r.hlr);
  const target = ref(unitOf(r.tu, r.tc), r.kt);
  const later = r.dp ? '; legea s-a schimbat după ce proiectul a fost depus.' : '.';
  switch (r.ch) {
    case 'bill_targets_missing_unit':
      return ['Vrea să modifice ', target, `, dar prevederea nu ${r.dp ? 'mai există' : 'există'}${later}`];
    case 'bill_targets_repealed_unit':
      return ['Vrea să modifice ', target, `, care nu mai e în vigoare${later}`];
    case 'bill_amends_repealed_act':
      return ['Vrea să modifice ', ref(shortCite(r.tc), r.kt), `, care nu mai e în vigoare${later}`];
    case 'bill_insert_collision':
      return [
        'Adaugă ',
        ref(`${formatUnitId(r.tu)} în ${shortCite(r.tc)}`, r.kt),
        r.dp ? ', dar numărul acesta a fost folosit între timp de o lege nouă.' : ', dar numărul acesta e deja folosit.',
      ];
    case 'bill_introduces_broken_ref':
      return ['Introduce o trimitere la ', target, `, care nu mai e în vigoare${later}`];
  }
}
export const billHeadline = (r: Parameters<typeof billHeadlineParts>[0]): string => partsText(billHeadlineParts(r));

/** Ce e greșit, într-o propoziție, când mai multe proiecte schimbă aceeași prevedere. */
const BILLS_WORD = ['', 'Un proiect', 'Două proiecte', 'Trei proiecte', 'Patru proiecte', 'Cinci proiecte'];

export function conflictHeadlineParts(
  c: Pick<VerifiedConflictRow, 'conflict_kind' | 'target_cite' | 'target_unit' | 'bills'> & { divergent_texts?: boolean; kt?: string },
): RefPart[] {
  const target = ref(unitOf(c.target_unit, c.target_cite), c.kt);
  const n = BILLS_WORD[c.bills.length] ?? `${c.bills.length} proiecte`;
  const same = c.divergent_texts === false;
  switch (c.conflict_kind) {
    case 'concurrent_insert_collision':
      return same ? [`${n} adaugă `, target, ', cu același text.'] : [`${n} adaugă `, target, ', fiecare cu alt text.'];
    case 'concurrent_repeal_vs_modify':
      return ['Un proiect abrogă ', target, ', iar altul vrea să schimbe același text.'];
    case 'concurrent_unit_modification':
      return same ? [`${n} fac aceeași schimbare la `, target, '.'] : [`${n} schimbă, fiecare altfel, `, target, '.'];
  }
}
export const conflictHeadline = (c: Parameters<typeof conflictHeadlineParts>[0]): string => partsText(conflictHeadlineParts(c));

/** Eticheta scurtă a unui conflict; „texte diferite” doar când chiar diferă. */
export function conflictLabel(c: Pick<VerifiedConflictRow, 'conflict_kind'> & { divergent_texts?: boolean }): string {
  if (c.divergent_texts === false) {
    if (c.conflict_kind === 'concurrent_insert_collision') return 'Același număr nou, același text';
    if (c.conflict_kind === 'concurrent_unit_modification') return 'Aceeași schimbare, în mai multe proiecte';
  }
  return CONFLICT_KIND_LABEL[c.conflict_kind];
}

/** Datele ISO din notele de verificare, scrise ca în română (`2025-01-09` → `9 ianuarie 2025`). */
export function plainNote(note: string | null | undefined): string {
  return supText((note ?? '').replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (d) => dateLong(d)));
}

/** Prima pagină dintr-o mențiune ca „forma_initiatorului_pl142.pdf (p. 1-2)”. */
export function pdfPage(ref: string | null | undefined): number | null {
  const m = (ref ?? '').match(/\(p+\.\s*(\d+)/);
  return m ? Number(m[1]) : null;
}

/** Adresa PDF-ului oficial deschis la pagina verificată. */
export function pdfHref(url: string | null | undefined, page: number | null | undefined): string | null {
  if (!url) return null;
  return page ? `${url}#page=${page}` : url;
}
