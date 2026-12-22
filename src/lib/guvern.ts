// Proiectele puse în consultare publică de ministere, înainte să ajungă la Guvern (/guvern): lista din
// data/guvern/index.json (scripts/straja-guvern.mjs) și analiza consiliului (data/analyses/guv-*.json, straja-council
// --guvern). Proiectele închise rămân în index, marcate `deschis: false`, și își păstrează pagina.
import fs from 'node:fs/promises';
import path from 'node:path';
import type { BillAnalysis } from './types';
import { groupRows, officialTitle, type GuvernRow, type PublishedAct } from './guvern-shared';

export * from './guvern-shared';

const INDEX_FILE = path.join(process.cwd(), 'data', 'guvern', 'index.json');
const ANALYSES_DIR = path.join(process.cwd(), 'data', 'analyses');

export interface GuvernDoc {
  eticheta: string;
  url: string;
  format?: string;
  /** „text” (citit), „scanat” (PDF fără text), „necitit” (tabel, arhivă) sau „eroare”. */
  stare?: string;
  pagini?: number;
}

export interface GuvernProject {
  slug: string;
  sursa: string;
  institutie: string;
  titlu: string;
  /** OUG, OG, HG, lege, ordin sau altul. */
  tip: string;
  /** Ziua publicării pe site-ul ministerului (YYYY-MM-DD). */
  publicat: string;
  /** Ultima zi pentru propuneri (YYYY-MM-DD), inclusă. */
  termen: string;
  /** Regula de pe pagina ministerului, din care am socotit termenul. */
  termenRegula: string;
  /** Pagina nu spune termenul: am socotit minimul legal de 10 zile. */
  termenEstimat?: boolean;
  /** Regula („a 10-a zi”) se poate citi și cu o zi mai târziu; `termen` e ziua mai apropiată. */
  termenPrudent?: boolean;
  /** Se mai pot trimite propuneri: termenul n-a trecut și actul n-a apărut. */
  deschis: boolean;
  publicatCa?: PublishedAct;
  pagina: string;
  email?: string;
  documente: GuvernDoc[];
}

export interface GuvernSource {
  institutie: string;
  url: string;
  stare: 'ok' | 'eroare';
  deschise?: number;
  verificat: string;
}

export interface GuvernIndex {
  actualizat: string;
  surse: Record<string, GuvernSource>;
  proiecte: GuvernProject[];
}

export type GuvernAnalysis = BillAnalysis;

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

let indexCache: Promise<GuvernIndex> | null = null;
export function getGuvernIndex(): Promise<GuvernIndex> {
  indexCache ??= readJson<GuvernIndex>(INDEX_FILE).then((d) => d ?? { actualizat: '', surse: {}, proiecte: [] });
  return indexCache;
}

export async function getGuvernAnalysis(slug: string): Promise<GuvernAnalysis | null> {
  if (!/^guv-[a-z]+-\d{8}-[0-9a-f]{6}$/.test(slug)) return null;
  const a = await readJson<GuvernAnalysis>(path.join(ANALYSES_DIR, `${slug}.json`));
  return a?.consensus ? a : null;
}

/** Toate proiectele, cu analiza lor: cele deschise la `today`, apoi cele publicate, apoi celelalte (groupRows). */
export async function getGuvernRows(today: string): Promise<GuvernRow[]> {
  const { proiecte } = await getGuvernIndex();
  const rows = await Promise.all(
    proiecte.map(async (p): Promise<GuvernRow> => {
      const c = (await getGuvernAnalysis(p.slug))?.consensus;
      return {
        slug: p.slug,
        institutie: p.institutie,
        tip: p.tip,
        titlu: officialTitle(p.titlu),
        publicat: p.publicat,
        termen: p.termen,
        deschis: !p.publicatCa && p.termen >= today,
        act: p.publicatCa ?? null,
        risk: c ? { level: c.riskLevel, score: c.riskScore, plainTitle: c.plainTitle } : null,
      };
    }),
  );
  const { open, published, closed } = groupRows(rows, today);
  return [...open, ...published, ...closed];
}
