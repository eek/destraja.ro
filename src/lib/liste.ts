// Listele lungi încărcate la cerere: lista nominală a unui vot (pagina proiectului), proiectele semnate și voturile unui
// parlamentar (pagina lui). Randate pe server, ajungeau de trei ori în fiecare pagină (HTML, datele React din HTML și
// fișierul .txt): 1,6 MB la Pl-x 530/2026, 2,7 MB la paginile senatorilor. Acum pagina are doar începutul listelor, iar
// restul vine dintr-un fișier static scris la build (src/lib/liste-data.ts), când cititorul deschide lista
// (src/lib/useLazyList.ts). Modulul acesta e comun serverului și browserului: tipurile fișierelor și regula de tăiere.
import type { MpVote } from './votes';
import type { SignedRow } from './signed';

/** Câte rânduri din listele parlamentarului rămân în pagină; restul vin din /parlamentari/<slug>/liste.json. */
export const FIRST_ROWS = 20;

/** Primele rânduri și restul. Dacă ar rămâne de încărcat mai puțin de 3, le lăsăm pe toate în pagină. */
export function splitFirst<T>(rows: T[]): [T[], T[]] {
  const n = rows.length - FIRST_ROWS < 3 ? rows.length : FIRST_ROWS;
  return [rows.slice(0, n), rows.slice(n)];
}

/** Un rând din „Cum a votat”: doar ce arată rândul. */
export type MpVoteItem = Pick<MpVote, 'href' | 'date' | 'billNumber' | 'title' | 'risk' | 'vote' | 'question' | 'outcome'>;
/** Un rând din „Toate proiectele semnate” (cheia React e adresa). */
export type SignedItem = Omit<SignedRow, 'key'>;

/** /parlamentari/<slug>/liste.json: rândurile de după primele, din fiecare listă. */
export interface MpListsFile {
  semnate: SignedItem[];
  voturi: MpVoteItem[];
}

/**
 * /voturi/<slug>.json: lista nominală a fiecărui vot al proiectului, după `${camera}-${id}`. Rândul e
 * [nume, grup (poziția din `p`), vot (poziția din CHOICES), pagina lui pe site, dacă o are], deja în ordinea listei:
 * pe vot, apoi pe grup (PARTY_ORDER), apoi după nume.
 */
export interface NominalFile {
  p: string[];
  v: Record<string, NominalRow[]>;
}
export type NominalRow = [name: string, party: number, vote: number, mp?: string];

export const toMpVoteItem = ({ href, date, billNumber, title, risk, vote, question, outcome }: MpVote): MpVoteItem => ({ href, date, billNumber, title, risk, vote, question, outcome });
export const toSignedItem = ({ key: _key, ...row }: SignedRow): SignedItem => row;
