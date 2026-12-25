import type { BaselineAct } from './simulare';

// Actele abrogate pe care le schimbă un proiect: „Legea nr. 50/1991 a fost abrogată de la 25 august 2026 prin Legea nr.
// 169/2026.” Din data/acte-abrogate.json (scripts/lib/acte-abrogate.mjs), adică doar din starea actului în biblioteca
// destraja.ro/acte. Un act care nu e acolo (în vigoare sau fără stare sigură) nu are rând. Fără nimic de server: îl folosește
// și articolul încărcat la cerere (SimArticleLazy). Citirea fișierului e în act-abrogat.ts.

export interface ActRef {
  slug: string;
  /** „Legea nr. 50/1991”. */
  cite: string;
}
export interface RepealedAct extends ActRef {
  by: ActRef | null;
  /** Ziua din care se aplică abrogarea; null: nu reiese din lege. */
  on: string | null;
  /** Ziua în care a apărut actul care abrogă. */
  published: string | null;
}

export const repealKey = (a: Pick<BaselineAct, 'tipAct' | 'numar' | 'an'>) => `${a.tipAct} ${a.numar}/${a.an}`;

/** Abrogarea se aplică deja în ziua `today`? Fără zi știm doar că actul e abrogat. */
export const isRepealed = (r: Pick<RepealedAct, 'on'>, today: string) => !r.on || r.on <= today;

/**
 * Proiectul chiar schimbă actul? Baza ține și acte doar pomenite, cu o „instrucțiune” care nu e una: o definiție („x)
 * autorizație de înființare - …”, Pl-x 41/2025) sau o prevedere care trimite la lege (Pl-x 564/2021).
 */
export function amendsAct(act: BaselineAct & { repealed?: boolean; unresolved?: { reason?: string; instruction?: string }[] }): boolean {
  if (act.repealed || act.articles?.length) return true;
  return (act.unresolved ?? []).some(({ reason, instruction = '' }) => {
    if (reason === 'anexă') return true;
    const number = new RegExp(`${act.numar}\\s*/\\s*${act.an}`);
    const named = instruction.split(/(?<=\p{L}{3}[.;”"]+)\s+(?=[\d„"\p{Lu}])/u).find((s) => number.test(s));
    const own = named ?? (/^(?:\d+(?:\^\d+)?\.\s|La\s|După\s)/.test(instruction) ? instruction : '');
    return /\bse\s+(?:modific|complet|abrog|introduc|înlocui|adaug)/i.test(own);
  });
}

/** Ce știm despre proiect, ca să nu spunem ceva despre propria lui urmare. */
export interface RepealBill {
  /** Ziua depunerii (AAAA-LL-ZZ), când o știm. */
  filed: string | null;
  title: string;
  /** Legea în care s-a transformat proiectul: „223/2026”. */
  law: string | null;
}

/**
 * Abrogarea e chiar urmarea proiectului: a făcut-o legea lui (Pl-x 343/2026, Legea nr. 223/2026) sau ordonanța pe care o
 * aprobă (Pl-x 171/2026, OUG nr. 92/2025).
 */
export function ownRepeal(r: RepealedAct, bill: Pick<RepealBill, 'title' | 'law'>): boolean {
  const [, kind, number, year] = /^(lege|oug|og)-(\d+)-(\d{4})$/.exec(r.by?.slug ?? '') ?? [];
  if (!kind) return false;
  if (kind === 'lege') return bill.law === `${number}/${year}`;
  const approves = /(?:aprobarea|respingerea)\s+(Ordonanț\p{L}*)(\s+de\s+urgență)?[^\d]{0,40}?nr\.\s*(\d+)\s*\/\s*(\d{4})/iu.exec(bill.title.replace(/ţ/g, 'ț').replace(/Ţ/g, 'Ț'));
  return Boolean(approves) && (approves![2] ? 'oug' : 'og') === kind && approves![3] === number && approves![4] === year;
}

const NEW_ACT: Record<string, string> = { Legea: 'legii noi', Ordonanța: 'ordonanței noi', Hotărârea: 'hotărârii noi' };

/**
 * Cele mai multe proiecte sunt mai vechi decât abrogarea: o spunem când știm zilele. Hotărăște ziua arătată: OG nr. 15/2002 e
 * abrogată de o lege din 2023, dar abia de la 1 octombrie 2026, deci un proiect din septembrie 2026 e tot de dinainte. Despre
 * unul de după (B545/2026, din 5 octombrie) nu spunem nimic.
 */
function filedBefore(r: RepealedAct, today: string, filed: string | null): string {
  if (!filed || (r.on && filed >= r.on)) return '';
  const act = NEW_ACT[r.by?.cite.split(' ')[0] ?? ''];
  if (act && r.published && filed < r.published) return ` Proiectul a fost depus înainte de apariția ${act}.`;
  return r.on && isRepealed(r, today) ? ' Proiectul a fost depus înainte de abrogare.' : '';
}

/** Propoziția, în bucăți: actul, ce s-a întâmplat cu el, actul care îl abrogă. `date`: ziua, scrisă de formatDateRo. */
export function repealSentence(r: RepealedAct, today: string, filed: string | null, date: (iso: string) => string) {
  const masculine = /^(?:Cod|Decret)/.test(r.cite);
  const since = r.on ? ` de la ${date(r.on)}` : '';
  const verb = isRepealed(r, today) ? ` a fost ${masculine ? 'abrogat' : 'abrogată'}${since}` : ` se abrogă${since}`;
  const before = filedBefore(r, today, filed);
  return { act: r as ActRef, verb, by: r.by, before, text: `${r.cite}${verb}${r.by ? ` prin ${r.by.cite}` : ''}.${before}` };
}

/** Motivele și etichetele din simulare vorbesc de „textul în vigoare”; la un act abrogat e doar ultimul lui text. */
export const lastText = (s: string) =>
  s
    .replace(/textul în vigoare al articolului/g, 'ultimul text al articolului, dinainte de abrogare')
    .replace(/din textul în vigoare/g, 'din ultimul text al actului')
    .replace(/textul în vigoare/g, 'ultimul text al actului');
