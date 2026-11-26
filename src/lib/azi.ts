import type { RiskLevel } from './types';
import { countWord } from './format';

/**
 * „Ce e nou azi” de pe prima pagină: ce s-a întâmplat în ultimele zile la proiectele din ambele camere, câte un rând pe
 * proiect, în ordinea „importanței de acum”. Datele le adună src/lib/azi-data.ts la build; ordinea se reface în browser
 * pentru ziua de azi (site-ul e static, iar între două actualizări pot trece zile).
 *
 * Regula de ordonare, pe trepte (rankToday):
 *   1. nou și cu risc ridicat: un proiect apărut, analizat sau mutat într-o etapă de la ultima actualizare (ziua lucrătoare
 *      de dinainte încoace), cu riscul roșu;
 *   2. atenție: cel puțin ATTENTION_MIN puncte, unde un articol de presă verificat din ultimele 7 zile și o poziție a unei
 *      organizații valorează câte 3 puncte, iar o opinie depusă pe senat.ro în ultimele 7 zile, un punct;
 *   3. se închide curând: un termen (consultarea la Senat sau la Cameră, amendamentele) în cel mult CLOSING_DAYS zile;
 *   4. restul: întâi ce e de la ultima actualizare, apoi după risc.
 * În fiecare treaptă: 1 și 2 după atenție, apoi scor; 3 după zilele rămase, apoi scor; 4 după risc, scor și dată.
 * Nu avem numărul de vizite pe pagini, deci atenția vine doar din presă, organizații și opinii.
 */

/** Ce fel de lucru s-a întâmplat. `presa` doar ține proiectul în listă; nu face un proiect „nou”. */
export type AziKind = 'nou' | 'etapa' | 'analiza' | 'presa';

export interface AziEvent {
  kind: AziKind;
  /** YYYY-MM-DD */
  date: string;
  text: string;
  /** Cât de important e pasul față de ceilalți ai aceluiași proiect (rândul afișat e cel mai important). */
  weight: number;
}

export type AziDeadlineKind = 'consultare-senat' | 'consultare-camera' | 'amendamente';

export interface AziDeadline {
  kind: AziDeadlineKind;
  /** YYYY-MM-DD, ultima zi. */
  date: string;
  href: string;
}

export interface AziItem {
  key: string;
  chamber: 'senat' | 'camera';
  href: string;
  numar: string;
  title: string;
  level: RiskLevel;
  score: number;
  /** Pașii din ultimele zile, oricare ar fi ordinea. */
  events: AziEvent[];
  deadlines: AziDeadline[];
  /** Calculate la build, pe ultimele 7 zile (presa și opiniile) sau pe tot (organizațiile). */
  attention: { press: number; positions: number; opinions: number };
}

export type AziTier = 1 | 2 | 3 | 4;

export interface RankedItem extends AziItem {
  tier: AziTier;
  /** Are un pas (nou, etapă, analiză) de la ultima actualizare. */
  fresh: boolean;
  points: number;
  /** Rândul afișat: ce s-a schimbat (sau termenul, în treapta 3). */
  main: { kind: AziKind | 'termen'; date: string; text: string };
  /** Termenul deschis cel mai apropiat. */
  next: (AziDeadline & { days: number }) | null;
}

/** Cât de departe în urmă se uită lista: o săptămână. */
export const WINDOW_DAYS = 7;
export const CLOSING_DAYS = 3;
export const ATTENTION_MIN = 3;
export const POINTS = { press: 3, positions: 3, opinions: 1 } as const;
/** Pașii sub această greutate (presa, ordinea de zi, rapoartele comisiilor) cedează rândul unui termen apropiat. */
export const MINOR_WEIGHT = 50;

const DAY = 86_400_000;
const at = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY);
const shift = (iso: string, n: number) => new Date(at(iso) + n * DAY).toISOString().slice(0, 10);

/** Ziua lucrătoare de dinainte: actualizarea rulează luni–vineri, deci lunea „de la ultima actualizare” începe vineri. */
export function previousWorkday(today: string) {
  let d = shift(today, -1);
  for (let dow = new Date(at(d)).getUTCDay(); dow === 0 || dow === 6; dow = new Date(at(d)).getUTCDay()) d = shift(d, -1);
  return d;
}

export const attentionPoints = (a: AziItem['attention']) => a.press * POINTS.press + a.positions * POINTS.positions + a.opinions * POINTS.opinions;

const LEVEL_RANK: Record<RiskLevel, number> = { red: 2, yellow: 1, green: 0 };

export const DEADLINE_TEXT: Record<AziDeadlineKind, string> = {
  'consultare-senat': 'Consultarea publică la Senat',
  'consultare-camera': 'Consultarea publică la Cameră',
  amendamente: 'Termenul pentru amendamente la Cameră',
};

export function whenText(days: number) {
  return days === 0 ? 'azi' : days === 1 ? 'mâine' : `în ${days} zile`;
}

function deadlineLine(d: AziDeadline, days: number) {
  return `${DEADLINE_TEXT[d.kind]} se închide ${whenText(days)}`;
}

/**
 * Lista ordonată pentru `today`. Intră un proiect cu un pas din ultimele WINDOW_DAYS zile sau cu un termen deschis în cel
 * mult `deadlineDays` zile (implicit tot WINDOW_DAYS; secțiunea cu termenele trece Infinity).
 */
export function rankToday(items: AziItem[], today: string, { deadlineDays = WINDOW_DAYS }: { deadlineDays?: number } = {}): RankedItem[] {
  const since = previousWorkday(today);
  const out: RankedItem[] = [];
  for (const item of items) {
    const events = item.events.filter((e) => e.date <= today && daysBetween(e.date, today) <= WINDOW_DAYS);
    const open = item.deadlines
      .map((d) => ({ ...d, days: daysBetween(today, d.date) }))
      .filter((d) => d.days >= 0)
      .sort((a, b) => a.days - b.days);
    const next = open[0] ?? null;
    if (!events.length && !(next && next.days <= deadlineDays)) continue;

    const fresh = events.some((e) => e.kind !== 'presa' && e.date >= since);
    const points = attentionPoints(item.attention);
    const tier: AziTier = fresh && item.level === 'red' ? 1 : points >= ATTENTION_MIN ? 2 : next && next.days <= CLOSING_DAYS ? 3 : 4;
    // Pasul cel mai important, iar între pași la fel de importanți, cel mai nou. Un termen de cel mult CLOSING_DAYS zile
    // trece înaintea unui pas mărunt (presa, ordinea de zi, un raport de comisie).
    const top = [...events].sort((a, b) => b.weight - a.weight || b.date.localeCompare(a.date))[0];
    const closing = next !== null && next.days <= CLOSING_DAYS;
    const main =
      tier === 3 || !top || (closing && top.weight < MINOR_WEIGHT)
        ? { kind: 'termen' as const, date: next!.date, text: deadlineLine(next!, next!.days) }
        : { kind: top.kind, date: top.date, text: top.text };
    out.push({ ...item, events, tier, fresh, points, main, next });
  }
  return out.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.tier === 1 || a.tier === 2) return b.points - a.points || b.score - a.score || b.main.date.localeCompare(a.main.date);
    if (a.tier === 3) return a.next!.days - b.next!.days || b.score - a.score;
    return (
      Number(b.fresh) - Number(a.fresh) ||
      LEVEL_RANK[b.level] - LEVEL_RANK[a.level] ||
      b.score - a.score ||
      b.main.date.localeCompare(a.main.date)
    );
  });
}

/** O frază scurtă despre atenție, pentru rândul proiectului: „3 articole în presă, 2 opinii noi”. */
export function attentionText(a: AziItem['attention']) {
  const parts: string[] = [];
  if (a.press) parts.push(`${countWord(a.press, 'articol', 'articole')} în presă`);
  if (a.positions) parts.push(countWord(a.positions, 'poziție a unei organizații', 'poziții ale organizațiilor'));
  if (a.opinions) parts.push(`${countWord(a.opinions, 'opinie nouă', 'opinii noi')} pe senat.ro`);
  return parts.join(', ');
}

/**
 * Ce trimitem în pagină: primele `n` proiecte din listă și primele `n` cu termen deschis, pentru ziua build-ului, cu cel
 * mult trei pași fiecare. Restul (sute de rânduri de la Cameră) ar îngreuna pagina degeaba; în browser, ordinea se reface
 * pentru ziua de azi doar între acestea.
 */
export function forPage(items: AziItem[], today: string, n = 40): AziItem[] {
  const keep = new Set([
    ...rankToday(items, today).slice(0, n).map((i) => i.key),
    ...rankToday(items.filter((i) => i.deadlines.length), today, { deadlineDays: Infinity })
      .filter((i) => i.next)
      .slice(0, n)
      .map((i) => i.key),
  ]);
  return items
    .filter((i) => keep.has(i.key))
    .map((i) => ({ ...i, events: [...i.events].sort((a, b) => b.weight - a.weight || b.date.localeCompare(a.date)).slice(0, 3) }));
}
