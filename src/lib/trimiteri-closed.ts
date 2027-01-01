// Cazurile care nu mai sunt pe listă: proiectul a fost votat, retras sau corectat, ori legea s-a schimbat din nou. Pagina lor
// rămâne, cu ultima dovadă publicată, ca un link trimis cuiva să nu ajungă la 404. Le scrie scripts/trimiteri/incheiate.mjs
// în data/trimiteri-incheiate.json, la fiecare actualizare.

import type { TrimiteriData } from './trimiteri-shared';

/**
 * De ce a ieșit de pe listă. `incheiat`: programul nu-l mai găsește. `inlocuit`: aceeași suprapunere, cu alte proiecte, are
 * alt număr (`next`). `retras`: la o nouă verificare n-a mai ținut sau a rămas de lămurit; dovada nu se mai arată.
 */
export type ClosedWhy = 'incheiat' | 'inlocuit' | 'retras';

export interface ClosedCase {
  /** Ziua (ISO) în care a ieșit de pe listă. */
  on: string;
  why: ClosedWhy;
  next?: string;
}

export interface ClosedCases extends Pick<TrimiteriData, 'verified_rows'> {
  cases: Record<string, ClosedCase>;
}

export const NO_CLOSED: ClosedCases = { cases: {}, verified_rows: { broken: [], bills: [], cycles: [], conflicts: [] } };
