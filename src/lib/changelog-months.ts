// „Ce e nou” pe luni: luna cea mai nouă e la /noutati, celelalte la /noutati/<AAAA-LL>.
import { CHANGELOG, type ChangeDay } from './changelog';

export interface ChangeMonth {
  /** AAAA-LL */
  key: string;
  /** „noiembrie 2026” */
  label: string;
  days: ChangeDay[];
  count: number;
}

export function changeMonths(): ChangeMonth[] {
  const months = new Map<string, ChangeDay[]>();
  for (const day of CHANGELOG) {
    const key = day.date.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), day]);
  }
  return [...months].map(([key, days]) => ({
    key,
    label: new Date(`${key}-15T12:00:00Z`).toLocaleDateString('ro-RO', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    days,
    count: days.reduce((n, d) => n + d.items.length, 0),
  }));
}

// Sfârșit de propoziție: punct, apoi spațiu și literă mare, dar nu după o prescurtare („nr. 51”, „art. 5”, „dl. X”).
const SENTENCE_END = /(?<!(?:^|[\s(„])(?:nr|art|alin|lit|pct|dl|dna|ex|cap|\p{L}))[.!?]”?\s+(?=[\p{Lu}„])/giu;
const SHORT = 280;
const MIN_LEAD = 50;

/** Prima propoziție a unei intrări lungi și restul, pentru „mai mult”; o intrare scurtă rămâne întreagă. */
export function splitLead(text: string): [lead: string, rest: string] {
  if (text.length <= SHORT) return [text, ''];
  for (const m of text.matchAll(SENTENCE_END)) {
    const end = m.index + m[0].length;
    if (end >= MIN_LEAD) return [text.slice(0, end).trimEnd(), text.slice(end)];
  }
  return [text, ''];
}
