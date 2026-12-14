// Cât din „Cum s-ar modifica legea” vine cu pagina. La câteva zeci de proiecte (legi-pachet, coduri) secțiunea are sute
// de mii de caractere: Pl-x 544/2026 își tripla pagina (94 → 308 KB comprimat). Pagina păstrează articolele, în ordine,
// până la INLINE_CHARS caractere de text; restul vine din /simulare/<slug>.json când cititorul deschide articolul
// (src/components/bills/SimArticleLazy.tsx). Trei sferturi din proiecte încap întregi și n-au fișier. Modulul e comun
// serverului și browserului.
import type { ArticleView, SimulareView } from './simulare-data';

export const INLINE_CHARS = 20_000;

/** Cheia unui articol în fișier: actul (după poziția în secțiune) și numărul articolului. */
export const keyOf = (act: number, num: string) => `${act}:${num}`;

/** Câte caractere de text are un articol pe pagină: comparația, instrucțiunile și textul în vigoare. */
export function articleChars(a: ArticleView): number {
  const rows = (a.rows ?? []).reduce(
    (n, r) => n + (r.kind === 'skip' ? r.label.length : r.segs.reduce((m, s) => m + (s.t === 'eq' ? s.a.length + s.b.length : s.s.length), 0)),
    0,
  );
  return rows + a.steps.reduce((n, s) => n + s.where.length + s.text.length, 0) + (a.current?.length ?? 0);
}

/**
 * Articolele care rămân în pagină: de la început, cât încap în INLINE_CHARS. De la primul care nu mai încape, toate
 * celelalte vin din fișier, ca în pagină să rămână un început continuu al secțiunii.
 */
export function inlineKeys(view: Pick<SimulareView, 'acts'>): Set<string> {
  const keep = new Set<string>();
  let used = 0;
  let full = false;
  view.acts.forEach((act, i) =>
    act.articles.forEach((a) => {
      const n = articleChars(a);
      if (!full && used + n <= INLINE_CHARS) {
        keep.add(keyOf(i, a.num));
        used += n;
      } else full = true;
    }),
  );
  return keep;
}

/** /simulare/<slug>.json: articolele care nu sunt în pagină, după keyOf. */
export interface SimulareFile {
  a: Record<string, ArticleView>;
}
