import type { AziDeadline, AziItem } from './azi';
import type { RiskLevel } from './types';

// Doar importuri de tip: modulul se testează direct cu Node (scripts/lib/termene.test.mjs).

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const LEVEL_RANK: Record<RiskLevel, number> = { red: 2, yellow: 1, green: 0 };

/** Un termen deschis, cu proiectul lui: un rând din „Unde poți interveni acum” (prima pagină) și din /termene. */
export interface OpenDeadline extends AziDeadline {
  key: string;
  /** Câte zile mai sunt, cu ultima zi inclusă: 0 înseamnă „azi e ultima zi”. */
  days: number;
  item: Pick<AziItem, 'key' | 'chamber' | 'numar' | 'title' | 'level' | 'score'>;
}

/**
 * Toate termenele încă deschise azi, câte un rând pe termen (un proiect al Camerei poate avea deschise și consultarea, și
 * amendamentele), de la cel care se închide primul; la aceeași zi, întâi riscul mai mare, apoi scorul. Nicio altă regulă:
 * lista răspunde la „până când mai pot face ceva?”, importanța de acum o arată „Ce e nou azi”.
 */
export function openDeadlines(items: AziItem[], today: string): OpenDeadline[] {
  return items
    .flatMap((i) =>
      i.deadlines.flatMap((d) => {
        const days = daysBetween(today, d.date);
        return days >= 0
          ? [{ ...d, key: `${i.key}:${d.kind}`, days, item: { key: i.key, chamber: i.chamber, numar: i.numar, title: i.title, level: i.level, score: i.score } }]
          : [];
      }),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || LEVEL_RANK[b.item.level] - LEVEL_RANK[a.item.level] || b.item.score - a.item.score);
}
