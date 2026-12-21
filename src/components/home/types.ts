import type { RiskLevel } from '@/lib/types';

/** Ce arată prima pagină despre un proiect. */
interface HomeItem {
  numar: string;
  title: string;
  level: RiskLevel;
  score: number;
  /** Ziua ultimului pas oficial (YYYY-MM-DD). */
  last: string | null;
  /** Problema principală din text (scripts/straja-balance.mjs), dacă e analizată. */
  bad: string | null;
}

/** Un proiect cu consultarea deschisă la Senat, la build; câte zile mai sunt se socotește în browser. */
export interface HomeSenItem extends HomeItem {
  slug: string;
  /** Ultima zi a consultării (YYYY-MM-DD). */
  deadline: string;
  /** Zilele articolelor din ultima săptămână: crainicul din sat ține un ziar. */
  press: string[];
}

/** Un proiect aflat acum la Cameră. */
export interface HomeCamItem extends HomeItem {
  href: string;
  stage: string;
  change: 'mai_riscant' | 'mai_putin_riscant' | null;
  after: 'senat' | 'camera' | null;
}

/** Scorul mai mare întâi; la egalitate (22 de proiecte aveau 9,0 pe 22 decembrie 2026), cel cu pasul oficial mai nou. */
export const byRiskThenLast = (a: Pick<HomeItem, 'score' | 'last'>, b: Pick<HomeItem, 'score' | 'last'>) =>
  b.score - a.score || (b.last ?? '').localeCompare(a.last ?? '');
