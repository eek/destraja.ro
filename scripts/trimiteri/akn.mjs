// Identificatori Akoma Ntoso (OASIS LegalDocML v1.0) pentru actele normative românești și căile lor de unități.
//
// Schema FRBR Work URI:
//   - Acte cu numerotare națională (lege, oug, og, hg, decret, decret-lege, decizie-ccr):
//       /akn/ro/act/<kind>/<year>/<number_norm>
//       ex.: Legea nr. 227/2015 → /akn/ro/act/lege/2015/227
//            OUG nr. 57/2019    → /akn/ro/act/oug/2019/57
//   - Acte numerotate pe emitent (ordin, regulament, decizie-iccj etc., când au issuer_key):
//       /akn/ro/act/<kind>/<issuer_key>/<year>/<number_norm>
//       ex.: Ordinul ANAF nr. 1802/2014 → /akn/ro/act/ordin/anaf/2014/1802
//   - Coduri (`kind === 'cod'`):
//       Dacă au lege/act adoptator (`adoptingAct`, prin `code_of`), folosesc URI-ul actului adoptator
//       (de ex. Codul fiscal → /akn/ro/act/lege/2015/227), altfel:
//       /akn/ro/act/cod/<year>/<slug-fără-prefix-și-an>
//   - Acte fără număr sau an (rectificări, decrete-legi fără număr):
//       /akn/ro/act/<kind>/<year|'undated'>/id-<act.id>
//
// Schema AKN eId (cale de unitate):
//   - Segmentele ierarhice sunt separate cu `__` (dublu underscore).
//   - Prefixul și numărul segmentului sunt separate cu `_`.
//   - Indicele superior (`^`) devine `-` (de ex. `art-12^1` → `art_12-1`, `alin-1^2` → `para_1-2`).
//   - Maparea prefixelor:
//       art-<n>    → art_<n>
//       alin-<n>   → para_<n>
//       lit-<x>    → point_<x>
//       pct-<n>    → item_<n>
//       anexa-<n>  → annex_<n>   (`anexa` → `annex`)
//       teza-<n>   → sent_<n>
//       par-<n>    → p_<n>
//       intro      → intro
//       preambul   → preamble
//       formula    → conclusions
//       nota-<n>   → note_<n>
//       partea-<n> → part_<n>

const NATIONAL_KINDS = new Set(['lege', 'oug', 'og', 'hg', 'decret', 'decret-lege', 'decizie-ccr']);

const SEG_PREFIX = {
  art: 'art',
  alin: 'para',
  lit: 'point',
  pct: 'item',
  anexa: 'annex',
  teza: 'sent',
  par: 'p',
  nota: 'note',
  partea: 'part',
};

const EXACT_SEG = {
  anexa: 'annex',
  intro: 'intro',
  preambul: 'preamble',
  formula: 'conclusions',
};

const cleanToken = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/\^/g, '-')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * FRBR Work URI pentru un act din `meta.sqlite`.
 * @param {{ id: number, slug?: string, kind: string, issuer_key?: string|null, number_norm?: string|null, year?: number|null }} act
 * @param {{ id: number, slug?: string, kind: string, issuer_key?: string|null, number_norm?: string|null, year?: number|null } | null} [adoptingAct]
 */
export function aknWorkUri(act, adoptingAct = null) {
  if (!act) return null;
  if (act.kind === 'cod' && adoptingAct && adoptingAct.number_norm && adoptingAct.year) {
    return aknWorkUri(adoptingAct, null);
  }
  const kind = cleanToken(act.kind) || 'act';
  const year = act.year != null ? String(act.year) : 'undated';

  if (act.kind === 'cod') {
    const base = act.slug
      ? cleanToken(act.slug.replace(/^cod-/, '').replace(new RegExp(`-${year}$`), ''))
      : `id-${act.id}`;
    return `/akn/ro/act/cod/${year}/${base || `id-${act.id}`}`;
  }

  const num = act.number_norm ? cleanToken(act.number_norm) : `id-${act.id}`;
  if (NATIONAL_KINDS.has(act.kind) || !act.issuer_key) {
    return `/akn/ro/act/${kind}/${year}/${num}`;
  }
  const issuer = cleanToken(act.issuer_key);
  return `/akn/ro/act/${kind}/${issuer}/${year}/${num}`;
}

/**
 * Cale internă de unitate (`art-54/alin-3/lit-b`, `art-12^1/alin-1^2`, `anexa-2/art-3`) → AKN eId.
 * Întoarce `null` pentru cale goală (trimitere la nivel de act).
 */
export function aknEid(unitPath) {
  if (!unitPath) return null;
  const parts = Array.isArray(unitPath) ? unitPath : String(unitPath).split('/').filter(Boolean);
  if (!parts.length) return null;
  const mapped = parts.map((raw) => {
    const seg = String(raw).trim().toLowerCase();
    if (EXACT_SEG[seg]) return EXACT_SEG[seg];
    const dash = seg.indexOf('-');
    if (dash < 0) return cleanToken(seg);
    const kind = seg.slice(0, dash);
    const val = cleanToken(seg.slice(dash + 1));
    const prefix = SEG_PREFIX[kind] ?? cleanToken(kind);
    return val ? `${prefix}_${val}` : prefix;
  });
  return mapped.join('__');
}

/**
 * Perechea completă de identificatori Akoma Ntoso pentru o trimitere rezolvată.
 * @returns {{ work: string, eid: string|null, uri: string }}
 */
export function aknRef(act, unitPath = null, adoptingAct = null) {
  const work = aknWorkUri(act, adoptingAct);
  const eid = aknEid(unitPath);
  return { work, eid, uri: eid ? `${work}#${eid}` : work };
}
