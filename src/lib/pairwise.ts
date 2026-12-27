import fs from 'node:fs';
import path from 'node:path';
import type { RiskLevel } from './types';

// Comparația pe perechi de pe paginile proiectelor, făcută cu un model deschis: locul proiectului printre toate cele analizate, din comparații cu
// 12 proiecte de referință (scripts/straja-pairwise.mjs → data/pairwise.json). Nu schimbă scorul și nici culoarea.

type Raw = {
  model: string;
  run: string;
  updatedAt: string;
  anchors: { slug: string; id: string; title: string; theta: number; pct: number | null }[];
  bills: Record<string, { theta: number; se: number; pct: number; lo: number; hi: number; below: string | null; above: string | null; anchor?: boolean; model?: string }>;
  /** unde stau 90% dintre proiectele fiecărei culori (percentilele 5 și 95 ale procentelor lor) */
  bands?: Partial<Record<RiskLevel, [number, number]>>;
};


export type PairwiseAnchor = { slug: string; id: string; title: string; href: string | null };
export type PairwiseView = {
  /** cine a făcut comparația: d3-ultra până pe 23 decembrie 2026, de atunci mobius-1 */
  model: string;
  /** procentul proiectelor analizate cu poziție mai mică (mai puțin riscante) */
  pct: number;
  /** același procent la o eroare standard sub și peste poziție */
  lo: number;
  hi: number;
  total: number;
  below: PairwiseAnchor | null;
  above: PairwiseAnchor | null;
  /** pozițiile reperelor pe aceeași bandă */
  ticks: number[];
  isAnchor: boolean;
  /** când cele două metode se contrazic puternic; altfel null */
  disagreement: 'higher' | 'lower' | null;
  /** unde stau de obicei proiectele cu aceeași culoare, pentru nota de dezacord */
  band: [number, number] | null;
};

let cache: Raw | null | undefined;
function load(): Raw | null {
  if (cache !== undefined) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'pairwise.json'), 'utf8')) as Raw;
  } catch {
    cache = null;
  }
  return cache;
}

/** Pagina unui proiect după slug: Senat (b…), Cameră (plx…); proiectele Guvernului în consultare n-au pagină proprie. */
export function billHref(slug: string): string | null {
  if (/^b\d/.test(slug)) return `/legi/${slug}`;
  if (/^plx-/.test(slug)) return `/camera/${slug}`;
  return null;
}

/**
 * Când spunem că metodele se contrazic: tot intervalul comparației (o eroare standard în jurul poziției) iese din banda în
 * care stau 90% dintre proiectele cu aceeași culoare. Pe 25 noiembrie 2026: 12 proiecte din 1.032, la toate trei culorile.
 */
export function disagreement(b: { lo: number; hi: number }, band: [number, number] | null | undefined): PairwiseView['disagreement'] {
  if (!band) return null;
  if (b.lo > band[1]) return 'higher';
  if (b.hi < band[0]) return 'lower';
  return null;
}

export function getPairwise(slug: string, level: RiskLevel): PairwiseView | null {
  const data = load();
  const b = data?.bills[slug];
  if (!data || !b) return null;
  const anchor = (s: string | null): PairwiseAnchor | null => {
    const a = s ? data.anchors.find((x) => x.slug === s) : null;
    return a ? { slug: a.slug, id: a.id, title: a.title, href: billHref(a.slug) } : null;
  };
  return {
    model: b.model ?? data.model,
    pct: b.pct,
    lo: b.lo,
    hi: b.hi,
    total: Object.keys(data.bills).length,
    below: anchor(b.below),
    above: anchor(b.above),
    ticks: data.anchors.map((a) => a.pct).filter((p): p is number => p != null),
    isAnchor: Boolean(b.anchor),
    disagreement: disagreement(b, data.bands?.[level]),
    band: data.bands?.[level] ?? null,
  };
}

/** Pentru /metodologie: modelul, ziua rulării mari și câte proiecte au poziție. */
export function pairwiseFacts() {
  const data = load();
  return data ? { model: data.model, run: data.run, bills: Object.keys(data.bills).length, anchors: data.anchors.length } : null;
}
