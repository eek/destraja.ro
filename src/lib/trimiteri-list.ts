// Ce are nevoie browserul ca să arate, să filtreze și să caute cazurile de pe /trimiteri: categoriile, forma unui rând și a
// dovezii, căutarea. Cazurile se compun la build, în trimiteri-cases.ts (cu numele din trimiteri-topics.ts, care nu ajung
// în JavaScript-ul paginii).

import type { RefPart } from './trimiteri-shared';

/**
 * Categoriile, în ordinea gravității. O lege în vigoare care trimite greșit strică ceva azi; la un proiect mai e timp de
 * corectat; un proiect rămas în urmă era corect când a fost scris; două proiecte pe același loc nu sunt, luate pe rând,
 * greșite.
 */
export const KINDS = ['lege', 'proiect', 'depasit', 'loc'] as const;
export type CaseKind = (typeof KINDS)[number];

export const KIND: Record<CaseKind, { label: string; one: string; param: string; note: string }> = {
  lege: { label: 'Legi în vigoare', one: 'Lege în vigoare', param: 'legi', note: 'Trimit la un text dispărut, greșit sau inexistent.' },
  proiect: { label: 'Proiecte cu greșeli', one: 'Proiect cu greșeli', param: 'proiecte', note: 'Se mai pot corecta înainte de vot.' },
  depasit: { label: 'Proiecte rămase în urmă', one: 'Proiect rămas în urmă', param: 'ramase-in-urma', note: 'Erau corecte când au fost scrise. Legea s-a schimbat după aceea.' },
  loc: { label: 'Proiecte care se suprapun', one: 'Proiecte care se suprapun', param: 'suprapuneri', note: 'Vor să schimbe același text din lege.' },
};

/** Un rând din listă. */
export interface CaseRow {
  id: string;
  kind: CaseKind;
  topic: string;
  /** Numele de zi cu zi („TVA la import”). */
  name: string;
  /** Unde e („Codul fiscal · art. 315³”). */
  place: string;
  /** Ce nu se potrivește, într-o frază. */
  text: string;
}

/** Pagina unui caz: „BC-0055” → /trimiteri/bc-0055. Numărul vine din registrul verificărilor și nu se dă altui caz. */
export const casePath = (id: string) => `/trimiteri/${id.toLowerCase()}`;
/** Cazul de la o adresă: din cale (/trimiteri/bc-0055) sau din linkurile trimise până pe 1 ianuarie 2027 (#BC-0055). */
export const caseIdIn = ({ pathname, hash = '' }: { pathname: string; hash?: string }): string | null =>
  (pathname.match(/^\/trimiteri\/([a-z]{1,2}-\d+)\/?$/i)?.[1] ?? hash.match(/^#([a-z]{1,2}-\d+)$/i)?.[1])?.toUpperCase() ?? null;

/** „OUG nr. 195/2002 · art. 70 alin. (2¹)” → „OUG nr. 195/2002, art. 70 alin. (2¹)”, pentru o frază. */
const inWords = (place: string) => place.replaceAll(' · ', ', ');
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Cazul într-un mesaj, fără link: cine greșește și ce nu se potrivește. */
export const caseMessage = (r: Pick<CaseRow, 'kind' | 'place' | 'text'>) =>
  r.kind === 'loc' ? `${r.text.replace(/[.\s]+$/, '')} (${inWords(r.place)}).` : `${inWords(r.place)}: ${lowerFirst(r.text)}`;

/** Adresa unui domeniu: „Păduri și natură” → `paduri-si-natura`. */
export const topicParam = (topic: string) =>
  topic
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, '-');

export type Span = [start: number, end: number];

/** Ce se vede în locul spre care se trimite: lipsește o bucată, toată legea, n-a existat, e ocupat, e altă lege, e chiar el. */
export type Shape = 'gol' | 'tot' | 'lipsa' | 'ocupat' | 'alta' | 'sine' | 'loc';

export interface Quote {
  label: string;
  text: string;
  mark: Span | null;
  /** Aceeași frază apare deja la „Cum scrie azi”, lângă textul corectat. */
  inFix?: 1;
}

/** O bucată de frază; `c` marchează ce s-a schimbat. */
export interface FixPart {
  t: string;
  c?: 1;
}
/** O soluție: ce se face și, unde se poate scrie, textul nou. */
export interface CaseOption {
  title?: string;
  /** „Punctul se scoate.” */
  what?: string;
  texts: { where: string; before: FixPart[]; after: FixPart[] }[];
}
/** Cum s-ar corecta un caz (src/lib/trimiteri-fixes.ts). */
export interface CaseFix {
  options: CaseOption[];
  /** Cine alege; lipsește când corectura e sigură. */
  who?: string;
  why?: string;
  also?: string;
  sources: { label: string; href: string }[];
}

export interface CaseProof {
  shape: Shape;
  /** Foaia care trimite și foaia spre care trimite: legea și locul din ea. */
  from: [string, string];
  to: [string, string];
  /** Ce scrie în locul gol. */
  hole: string;
  quotes: Quote[];
  /** Ce trebuie știut, în fraze; legile pomenite sunt legături cu fișa lor (TrimRef). */
  notes: RefPart[][];
  /** Ce vrea proiectul, din analiza de pe pagina lui. */
  wants?: string;
  bills?: { id: string; href: string; stage: string; text: RefPart[]; pdf?: string }[];
  /** `k`: fișa legii, care știe forma de dinainte de abrogare (TrimRef); până se încarcă, legătura duce la `href`. */
  links: { label: string; href: string; k?: string; main?: true; out?: true }[];
  /** Textul corectat sau soluțiile dintre care alege altcineva. */
  fix?: CaseFix;
  /** Cuvinte după care se caută și care nu apar în listă. */
  words: string;
  /** Cuvintele legii înseși: o potrivire aici urcă rezultatul în listă. */
  own: string;
}
/** /trimiteri/cazuri.json */
export type CaseProofs = Record<string, CaseProof>;

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** „118¹” → „118^1”, cum sunt scrise în date. */
export const flat = (s: string) => s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => `^${[...m].map((c) => SUP.indexOf(c)).join('')}`);

// ─── Căutarea ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Fără diacritice și majuscule; „Pl-x” → „plx”, „1.178” → „1178”. */
const plain = (s: string) =>
  flat(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/pl-x/g, 'plx')
    .replace(/(\d)\.(?=\d{3}\b)/g, '$1');
const split = (s: string) => plain(s).split(/[^a-z0-9/^]+/).filter(Boolean);
const EMPTY = new Set(['nr', 'din', 'de', 'la', 'legea', 'lege', 'legi', 'si', 'in', 'pentru', 'privind']);
const ENDINGS = ['ilor', 'elor', 'ului', 'ele', 'ile', 'lor', 'ii', 'ul', 'le', 'ei', 'i', 'e', 'a'];
/** „copii” găsește și „copilului”: fără terminație, dacă rămân măcar patru litere. */
const stem = (w: string) => {
  for (const e of ENDINGS) if (w.endsWith(e) && w.length - e.length >= 4) return w.slice(0, -e.length);
  return w;
};

export type Index = { list: string[]; set: Set<string> };
export function indexWords(text: string): Index {
  const list = [...new Set(split(text).flatMap((w) => (w.includes('/') ? [w, ...w.split('/')] : [w])))];
  return { list, set: new Set(list) };
}
/** Cuvintele din căutare, fără „legea nr.” dacă a mai scris și altceva. */
export function queryWords(query: string): string[] {
  const all = split(query);
  const useful = all.filter((w) => !EMPTY.has(w));
  return useful.length ? useful : all;
}
/** Toate cuvintele, în orice ordine: numerele întregi, celelalte după început. */
export function matches(index: Index, words: string[]): boolean {
  return words.every((w) =>
    /^[\d/^]+$/.test(w) ? index.set.has(w) || (w.endsWith('/') && index.list.some((x) => x.startsWith(w))) : index.list.some((x) => x.startsWith(stem(w))),
  );
}
