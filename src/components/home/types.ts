import type { RiskLevel } from '@/lib/types';

/** Un proiect cu consultarea deschisă la Senat, la build; câte zile mai sunt se socotește în browser. */
export interface HomeSenItem {
  slug: string;
  numar: string;
  title: string;
  level: RiskLevel;
  score: number;
  /** Ultima zi a consultării (YYYY-MM-DD). */
  deadline: string;
  /** Zilele articolelor din ultima săptămână: crainicul din sat ține un ziar. */
  press: string[];
}
