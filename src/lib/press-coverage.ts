import { getAllBills } from './bills';
import { getChamberPress } from './camera-press';
import { pressCheckedAt } from './press';
import type { PressArticle, RiskLevel } from './types';

/** `href`: pagina proiectului, la Senat (/legi) sau la Cameră (/camera). */
export type CoverageItem = PressArticle & { billId: string; href: string; plainTitle: string; riskLevel: RiskLevel; checkedAt: string };

let cache: Promise<CoverageItem[]> | null = null;

/** Toate articolele despre proiectele cu analiză, de la ambele camere, cele mai noi întâi (/presa și /presa/articole.json). */
export function getPressCoverage(): Promise<CoverageItem[]> {
  cache ??= (async () => {
    const sources = [
      ...(await getAllBills()).map((b) => ({ id: b.id, href: `/legi/${b.slug}`, plainTitle: b.analysis.consensus.plainTitle, riskLevel: b.analysis.consensus.riskLevel, news: b.news })),
      ...(await getChamberPress()).values(),
    ];
    return sources
      .flatMap((b) =>
        (b.news?.articles ?? []).map((a) => ({
          ...a,
          billId: b.id,
          href: b.href,
          plainTitle: b.plainTitle,
          riskLevel: b.riskLevel,
          checkedAt: pressCheckedAt(b.news!),
        })),
      )
      .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') || a.billId.localeCompare(b.billId, 'ro', { numeric: true }));
  })();
  return cache;
}

/** Fiecare articol o singură dată: 2.344 de perechi articol–proiect erau 2.149 de articole (22 decembrie 2026). */
export function oncePerArticle<T extends { url: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((a) => !seen.has(a.url) && seen.add(a.url));
}
