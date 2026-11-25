import fs from 'node:fs';
import path from 'node:path';
import type { RiskLevel } from './types';

// A doua părere de pe paginile proiectelor: locul proiectului printre toate cele analizate, din comparații pe perechi cu
// 12 proiecte de referință (scripts/straja-pairwise.mjs → data/pairwise.json). Nu schimbă scorul și nici culoarea.

type Raw = {
  model: string;
  run: string;
  updatedAt: string;
  anchors: { slug: string; id: string; title: string; theta: number; pct: number | null }[];
  bills: Record<string, { theta: number; se: number; pct: number; lo: number; hi: number; below: string | null; above: string | null; anchor?: boolean }>;
};

/** Modelul comparațiilor; același ca în scripts/lib/pairwise.mjs. */
export const PAIRWISE_MODEL = 'vllm-sr/d3-ultra';

export type PairwiseAnchor = { slug: string; id: string; title: string; href: string | null };
export type PairwiseView = {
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
 * Când spunem că metodele se contrazic: comparația pune proiectul, chiar și la capătul prudent al intervalului ei, într-o
 * zonă pe care scorul principal n-o atinge. Risc moderat sau redus, dar printre cele mai riscante 10% (redus: 25%);
 * risc ridicat, dar în jumătatea mai puțin riscantă; risc moderat, dar printre cele mai puțin riscante 10%.
 */
export function disagreement(level: RiskLevel, b: { lo: number; hi: number }): PairwiseView['disagreement'] {
  if (level === 'yellow' && b.lo >= 90) return 'higher';
  if (level === 'green' && b.lo >= 75) return 'higher';
  if (level === 'red' && b.hi < 50) return 'lower';
  if (level === 'yellow' && b.hi <= 10) return 'lower';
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
    pct: b.pct,
    lo: b.lo,
    hi: b.hi,
    total: Object.keys(data.bills).length,
    below: anchor(b.below),
    above: anchor(b.above),
    ticks: data.anchors.map((a) => a.pct).filter((p): p is number => p != null),
    isAnchor: Boolean(b.anchor),
    disagreement: disagreement(level, b),
  };
}

/** Pentru /metodologie: modelul, ziua rulării mari și câte proiecte au poziție. */
export function pairwiseFacts() {
  const data = load();
  return data ? { model: data.model, run: data.run, bills: Object.keys(data.bills).length, anchors: data.anchors.length } : null;
}
