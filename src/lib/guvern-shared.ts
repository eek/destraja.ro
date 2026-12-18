// Ce folosesc și paginile, și componentele din browser (/guvern, prima pagină, /termene): tipurile rândurilor și
// formatul titlurilor, fără citiri de pe disc (acelea stau în src/lib/guvern.ts).
import type { RiskLevel } from './types';

/** Un rând din liste: proiectul, cu titlul pe înțeles și riscul, dacă are analiză. */
export interface GuvernRow {
  slug: string;
  institutie: string;
  tip: string;
  titlu: string;
  publicat: string;
  termen: string;
  deschis: boolean;
  risk: { level: RiskLevel; score: number; plainTitle: string } | null;
}

const TIP: Record<string, string> = {
  OUG: 'Ordonanță de urgență',
  OG: 'Ordonanță',
  HG: 'Hotărâre a Guvernului',
  lege: 'Proiect de lege',
  ordin: 'Ordin de ministru',
};
/** Tipul actului, pe înțeles: „Ordonanță de urgență”, „Hotărâre a Guvernului”… */
export const tipLabel = (tip: string) => TIP[tip] ?? 'Act normativ';

/**
 * Titlul oficial, curățat pentru afișare: fără „Proiect” în față (MF: „Proiect OUG privind…”, „Proiect Hotărâre…”) și
 * cu literele rărite lipite („O r d i n pentru…” de pe edu.ro).
 */
export function officialTitle(t: string) {
  const s = t
    .replace(/(?<!\p{L})(?:\p{L} ){2,}\p{L}(?!\p{L})/gu, (m) => m.replace(/ /g, ''))
    .replace(/^Proiect(ul)?\s+(de\s+)?(?=\p{L})/iu, '')
    .replace(/^OUG\b/, 'Ordonanță de urgență')
    .trim();
  return s ? s[0].toLocaleUpperCase('ro-RO') + s.slice(1) : s;
}

/** Numele scurt al ministerului, pentru rândurile din liste: „Ministerul Mediului, Apelor și Pădurilor” → „Ministerul Mediului”. */
export const shortInstitution = (name: string) => name.replace(/^(Ministerul \p{L}+),.*$/u, '$1');

/** „YYYY-MM-DD” → „ZZ-LL-AAAA”, cum le cer daysUntil, LiveDeadline și OpenUntil. */
export const roDeadline = (iso: string) => iso.split('-').reverse().join('-');
