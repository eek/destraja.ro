import type { AziDeadline, AziItem } from './azi';
import type { RiskLevel } from './types';

// Doar importuri de tip: modulul se testează direct cu Node (scripts/lib/termene.test.mjs).

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const LEVEL_RANK: Record<RiskLevel, number> = { red: 2, yellow: 1, green: 0 };

/** Un termen deschis, cu proiectul lui: un rând din „Se închide curând” (prima pagină) și din /termene. */
export interface OpenDeadline extends AziDeadline {
  key: string;
  /** Câte zile mai sunt, cu ultima zi inclusă: 0 înseamnă „azi e ultima zi”. */
  days: number;
  item: Pick<AziItem, 'key' | 'chamber' | 'numar' | 'title' | 'level' | 'score'>;
}

/** Întâi riscul mai mare, apoi scorul; un proiect fără analiză stă după cele cu scor. */
const byRisk = (a: OpenDeadline, b: OpenDeadline) =>
  (b.item.level ? LEVEL_RANK[b.item.level] : -1) - (a.item.level ? LEVEL_RANK[a.item.level] : -1) || (b.item.score ?? 0) - (a.item.score ?? 0);

/**
 * Toate termenele încă deschise azi, câte un rând pe termen (un proiect al Camerei poate avea deschise și consultarea, și
 * amendamentele), de la cel care se închide primul; la aceeași zi, întâi riscul mai mare, apoi scorul. Nicio altă regulă:
 * lista răspunde la „până când mai pot face ceva?”, importanța de acum o arată „Se închide curând” și „Ce e nou”.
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
    .sort((a, b) => a.date.localeCompare(b.date) || byRisk(a, b));
}

/**
 * „Se închide curând”: proiectele analizate, câte un rând. Întâi cele cu un termen în cel mult `days` zile, de la riscul cel
 * mai mare; la același nivel, întâi cele la care oricine poate trimite o opinie (amendamentele le depun deputații). Apoi
 * celelalte, după zi, ca prima pagină să aibă ce arăta și când nu se închide nimic în zilele astea.
 */
export function closingSoon(deadlines: OpenDeadline[], days: number): OpenDeadline[] {
  const seen = new Set<string>();
  const soon = (d: OpenDeadline) => d.days <= days;
  const level = (d: OpenDeadline) => LEVEL_RANK[d.item.level!];
  return deadlines
    .filter((d) => d.item.level !== null)
    .sort((a, b) => Number(soon(b)) - Number(soon(a)) || (soon(a) ? 0 : a.days - b.days) || level(b) - level(a) || Number(a.kind === 'amendamente') - Number(b.kind === 'amendamente') || b.item.score! - a.item.score! || a.days - b.days)
    .filter((d) => !seen.has(d.item.key) && seen.add(d.item.key));
}
