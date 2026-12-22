import type { RiskLevel } from './types';
import { countWord } from './format';
import { shortInstitution, tipLabel, type GuvernRow } from './guvern-shared';

/**
 * „Ce e nou” de pe prima pagină: ce s-a întâmplat în ultimele zile la proiectele din ambele camere și la ordonanțele de
 * urgență, câte un rând pe proiect, în ordinea „importanței de acum”. Intră doar proiectele cu un pas; termenele au lista
 * lor (src/lib/termene.ts). Datele le adună src/lib/azi-data.ts la build; ordinea se reface în browser pentru ziua de azi
 * (site-ul e static, iar între două actualizări pot trece zile).
 *
 * Regula de ordonare, pe trepte (rankToday):
 *   1. acum: un proiect cu risc ridicat nou la ultima actualizare (apărut, analizat sau mutat într-o etapă din ziua
 *      lucrătoare de dinaintea ei încoace), sau un proiect cu risc ridicat ori moderat al cărui termen (consultarea la Senat
 *      sau la Cameră, amendamentele) se închide în cel mult CLOSING_DAYS zile, cât încă se poate trimite o opinie.
 *      Înăuntru: întâi cele roșii la care oricine poate trimite acum o opinie (consultarea publică e deschisă), apoi
 *      celelalte roșii, apoi la fel cele galbene; în fiecare grup, cele noi întâi, apoi după atenție și scor;
 *   2. atenție: cel puțin ATTENTION_MIN puncte, unde un articol de presă verificat din ultimele 7 zile și o poziție a unei
 *      organizații valorează câte 3 puncte, iar o opinie depusă pe senat.ro în ultimele 7 zile, un punct;
 *   3. se închide curând, cu risc redus;
 *   4. restul: întâi ce e nou la ultima actualizare, apoi după risc.
 * În celelalte trepte: 2 după atenție, apoi scor; 3 după zilele rămase, apoi scor; 4 după risc, scor și dată.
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

export type AziDeadlineKind = 'consultare-senat' | 'consultare-camera' | 'amendamente' | 'consultare-minister';

export interface AziDeadline {
  kind: AziDeadlineKind;
  /** YYYY-MM-DD, ultima zi. */
  date: string;
  href: string;
}

export interface AziItem {
  key: string;
  /** Unde e acum: la una dintre camere sau, pentru ordonanțe și proiectele ministerelor, la Guvern. */
  chamber: 'senat' | 'camera' | 'guvern';
  href: string;
  /** „B522/2026”, „B522/2026 (PL-x 815/2026)”, „OUG nr. 52/2026”, iar la ministere, felul actului și ministerul. */
  numar: string;
  title: string;
  /** null: fără analiză încă; proiectul apare doar între termene. */
  level: RiskLevel | null;
  score: number | null;
  /** Pașii din ultimele zile, oricare ar fi ordinea. */
  events: AziEvent[];
  deadlines: AziDeadline[];
  /** Calculate la build, pe ultimele 7 zile (presa și opiniile) sau pe tot (organizațiile). */
  attention: { press: number; positions: number; opinions: number };
}

export type AziTier = 1 | 2 | 3 | 4;

export interface RankedItem extends AziItem {
  level: RiskLevel;
  score: number;
  tier: AziTier;
  /** În treapta 1: 0 roșu cu consultarea deschisă, 1 alt roșu, 2 galben cu consultarea deschisă, 3 alt galben; altfel 0. */
  group: number;
  /** Are un pas (nou, etapă, analiză) nou la ultima actualizare. */
  fresh: boolean;
  points: number;
  /** Rândul afișat: pasul cel mai important; `fresh`, dacă chiar el e nou la ultima actualizare. */
  main: { kind: AziKind; date: string; text: string; fresh: boolean };
  /** Termenul deschis cel mai apropiat. */
  next: (AziDeadline & { days: number }) | null;
}

/** Cât de departe în urmă se uită lista: o săptămână. */
export const WINDOW_DAYS = 7;
export const CLOSING_DAYS = 3;
export const ATTENTION_MIN = 3;
export const POINTS = { press: 3, positions: 3, opinions: 1 } as const;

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
/** Pasul cel mai important întâi, iar între pași la fel de importanți, cel mai nou. */
const byWeight = (a: AziEvent, b: AziEvent) => b.weight - a.weight || b.date.localeCompare(a.date);

export const DEADLINE_TEXT: Record<AziDeadlineKind, string> = {
  'consultare-senat': 'Consultarea publică la Senat',
  'consultare-camera': 'Consultarea publică la Cameră',
  amendamente: 'Termenul pentru amendamente la Cameră',
  'consultare-minister': 'Consultarea publică la minister',
};

/**
 * Lista ordonată pentru `today`: proiectele cu un pas din ultimele WINDOW_DAYS zile. „Nou” se socotește față de ziua în care
 * am preluat datele (`updatedOn`), nu față de ziua cititorului: marți dimineața, datele sunt tot cele de luni.
 */
export function rankToday(items: AziItem[], today: string, updatedOn = today): RankedItem[] {
  const since = previousWorkday(updatedOn);
  const isFresh = (e: AziEvent) => e.kind !== 'presa' && e.date >= since;
  const out: RankedItem[] = [];
  for (const item of items) {
    const { level, score } = item;
    const events = item.events.filter((e) => e.date <= today && daysBetween(e.date, today) <= WINDOW_DAYS);
    if (!events.length || level === null || score === null) continue;
    const open = item.deadlines
      .map((d) => ({ ...d, days: daysBetween(today, d.date) }))
      .filter((d) => d.days >= 0)
      .sort((a, b) => a.days - b.days);
    const next = open[0] ?? null;

    const fresh = events.some(isFresh);
    const points = attentionPoints(item.attention);
    const closing = next !== null && next.days <= CLOSING_DAYS;
    const tier: AziTier = (fresh && level === 'red') || (closing && level !== 'green') ? 1 : points >= ATTENTION_MIN ? 2 : closing ? 3 : 4;
    // Cine poate trimite acum o opinie: consultarea publică (Senat sau Cameră) e deschisă. Amendamentele le depun deputații.
    const consultation = open.some((d) => d.kind !== 'amendamente');
    const group = tier === 1 ? (level === 'red' ? 0 : 2) + (consultation ? 0 : 1) : 0;
    const top = [...events].sort(byWeight)[0];
    out.push({ ...item, level, score, events, tier, group, fresh, points, main: { kind: top.kind, date: top.date, text: top.text, fresh: isFresh(top) }, next });
  }
  return out.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.tier === 1) return a.group - b.group || Number(b.fresh) - Number(a.fresh) || b.points - a.points || b.score - a.score || b.main.date.localeCompare(a.main.date);
    if (a.tier === 2) return b.points - a.points || b.score - a.score || b.main.date.localeCompare(a.main.date);
    if (a.tier === 3) return a.next!.days - b.next!.days || b.score - a.score;
    return (
      Number(b.fresh) - Number(a.fresh) ||
      LEVEL_RANK[b.level] - LEVEL_RANK[a.level] ||
      b.score - a.score ||
      b.main.date.localeCompare(a.main.date)
    );
  });
}

/**
 * Ordinea de pe pagină, peste cea din rankToday:
 *   0. ce a adus ultima actualizare cu risc ridicat, plus ordonanțele de urgență noi cu risc moderat: sunt deja în vigoare,
 *      iar după presă cădeau sub rândul 10 (OUG 52/2026, impozitele locale pe 2027, era al 20-lea pe 14 decembrie);
 *   1. restul pașilor aduși de ultima actualizare;
 *   2. analizele noi ale unor proiecte mai vechi (pe 22 decembrie 2026, primele rânduri erau proiecte din 2022);
 *   3. restul săptămânii; 4. proiectele despre care doar s-a scris.
 */
export function newsOrder(ranked: RankedItem[]): RankedItem[] {
  const group = ({ main, level, chamber }: RankedItem) =>
    main.kind === 'presa' ? 4 : !main.fresh ? 3 : main.kind === 'analiza' ? 2 : level === 'red' || (level === 'yellow' && chamber === 'guvern') ? 0 : 1;
  return [...ranked].sort((a, b) => group(a) - group(b));
}

/** O frază scurtă despre atenție, pentru rândul proiectului: „3 articole în presă, 2 opinii noi”. */
export function attentionText(a: AziItem['attention']) {
  const parts: string[] = [];
  if (a.press) parts.push(`${countWord(a.press, 'articol', 'articole')} în presă`);
  if (a.positions) parts.push(countWord(a.positions, 'poziție a unei organizații', 'poziții ale organizațiilor'));
  if (a.opinions) parts.push(`${countWord(a.opinions, 'opinie nouă', 'opinii noi')} pe senat.ro`);
  return parts.join(', ');
}

/** Un proiect pus în consultare de un minister, ca termen în „Se închide curând”. */
export function ministryItem(r: GuvernRow): AziItem {
  const href = `/guvern/${r.slug}`;
  return {
    key: r.slug,
    chamber: 'guvern',
    href,
    numar: `${tipLabel(r.tip)}, ${shortInstitution(r.institutie)}`,
    title: r.risk?.plainTitle ?? r.titlu,
    level: r.risk?.level ?? null,
    score: r.risk?.score ?? null,
    events: [],
    deadlines: [{ kind: 'consultare-minister', date: r.termen, href }],
    attention: { press: 0, positions: 0, opinions: 0 },
  };
}

/**
 * Ce trimitem în pagină: proiectele cu un pas din ultima săptămână sau cu un termen deschis, fără pașii mai vechi de atât,
 * care nu mai pot apărea nici mâine.
 */
export function forPage(items: AziItem[], today: string): AziItem[] {
  return items
    .map((i) => ({ ...i, events: i.events.filter((e) => daysBetween(e.date, today) <= WINDOW_DAYS) }))
    .filter((i) => (i.events.length > 0 && i.level !== null) || i.deadlines.some((d) => d.date >= today));
}
