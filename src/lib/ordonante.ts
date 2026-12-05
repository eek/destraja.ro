// Ordonanțele de urgență ale Guvernului (/ordonante): lista din data/ordonante/index.json (scripts/straja-oug.mjs), starea
// din biblioteca actelor (data/ordonante/stari.json), analiza consiliului (data/analyses/oug-<n>-<an>.json, straja-council
// --oug) și legea de aprobare, din listele Camerei (titlul „pentru aprobarea Ordonanței de urgență a Guvernului nr. …”).
import fs from 'node:fs/promises';
import path from 'node:path';
import { approvedOugs, newestFirst } from '../../scripts/lib/oug.mjs';
import type { BillAnalysis, RiskLevel } from './types';
import { getCdepIndex, getCdepSlugs } from './cdep';
import { isStale, staleness } from './fresh';

const DIR = path.join(process.cwd(), 'data', 'ordonante');
const ANALYSES_DIR = path.join(process.cwd(), 'data', 'analyses');

export interface OugItem {
  slug: string;
  n: number;
  year: number;
  /** Ziua adoptării (data actului), ISO. */
  date: string;
  title: string;
  mo: { number: number; bis: boolean; date: string } | null;
  inForce: string | null;
  portalId: number | null;
  /** Văzută doar pe prima pagină a Monitorului Oficial, încă neindexată de portal. */
  provisional?: string;
  nf?: string;
}

export interface OugState {
  value: string | null;
  from?: string;
  by?: { slug: string; cite: string };
  unconfirmed?: boolean;
}

/** O schimbare fără legătură cu subiectul ordonanței, numită de cel puțin două modele (scripts/lib/oug.mjs, mergeUnrelated). */
export interface UnrelatedItem {
  key: string;
  act: string;
  actSlug: string | null;
  article: string | null;
  what: string;
  why: string | null;
  inTitle: boolean | null;
  quote: string | null;
  models: ('agy' | 'claude' | 'codex')[];
}
export interface Unrelated {
  flaggedBy: string[];
  answered: string[];
  mainSubject: string | null;
  items: UnrelatedItem[];
  mentions: UnrelatedItem[];
}

export type OugAnalysis = BillAnalysis & {
  kind: 'oug';
  oug: { n: number; year: number; date: string; title: string; mo: OugItem['mo']; inForce: string | null; portalId: number | null };
  consensus: BillAnalysis['consensus'] & { unrelated?: Unrelated | null };
  /** Baza (scripts/lib/baseline.mjs): câte articole modificate a văzut analiza în forma de dinainte de ordonanță. */
  baseline?: { included?: boolean; articlesShown?: number; articlesChanged?: number; before?: string };
};

export interface OugApproval {
  numar: string;
  kind: 'aprobare' | 'respingere';
  stadiu: string;
  /** Pagina de pe site (Senat sau Cameră), altfel null; atunci `url` duce la fișa de pe cdep.ro. */
  href: string | null;
  url: string;
}

export interface OugRow extends OugItem {
  state: OugState | null;
  risk: { level: RiskLevel; score: number; plainTitle: string; oneLiner: string } | null;
  /** Actele modificate fără legătură cu subiectul ordonanței (doar cele numite de cel puțin două modele). */
  unrelated: string[];
  approval: OugApproval | null;
  /** Are pagină pe site (/ordonante/<slug>): doar ordonanțele analizate. */
  hasPage: boolean;
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

let indexCache: Promise<OugItem[]> | null = null;
export function getOugItems(): Promise<OugItem[]> {
  indexCache ??= readJson<{ items: OugItem[] }>(path.join(DIR, 'index.json')).then((d) => [...(d?.items ?? [])].sort(newestFirst));
  return indexCache;
}

let statesCache: Promise<{ dataDate: string | null; items: Record<string, OugState> }> | null = null;
export function getOugStates() {
  statesCache ??= readJson<{ dataDate: string | null; items: Record<string, OugState> }>(path.join(DIR, 'stari.json')).then((d) => d ?? { dataDate: null, items: {} });
  return statesCache;
}

export async function getOugAnalysis(slug: string): Promise<OugAnalysis | null> {
  if (!/^oug-\d+-\d{4}$/.test(slug)) return null;
  const a = await readJson<OugAnalysis>(path.join(ANALYSES_DIR, `${slug}.json`));
  return a?.consensus ? a : null;
}

/** Ordonanțele cu pagină pe site: cele analizate. */
export async function getOugPageSlugs(): Promise<string[]> {
  const files = await fs.readdir(ANALYSES_DIR).catch(() => [] as string[]);
  const analysed = new Set(files.filter((f) => /^oug-\d+-\d{4}\.json$/.test(f)).map((f) => f.slice(0, -5)));
  return (await getOugItems()).filter((x) => analysed.has(x.slug)).map((x) => x.slug);
}

let approvalsCache: Promise<Map<string, OugApproval>> | null = null;
/** Legea de aprobare (sau de respingere) a fiecărei ordonanțe, din listele Camerei. */
export function getOugApprovals(): Promise<Map<string, OugApproval>> {
  approvalsCache ??= (async () => {
    const [index, pages] = await Promise.all([getCdepIndex(), getCdepSlugs()]);
    const withPage = new Set(pages);
    const out = new Map<string, OugApproval>();
    for (const row of index?.proiecte ?? []) {
      for (const a of approvedOugs(row.titlu) as { slug: string; kind: 'aprobare' | 'respingere' }[]) {
        if (out.has(a.slug)) continue;
        out.set(a.slug, {
          numar: row.numar,
          kind: a.kind,
          stadiu: row.stadiu,
          href: row.senat ? `/legi/${row.senat}` : withPage.has(row.slug) ? `/camera/${row.slug}` : null,
          url: row.url,
        });
      }
    }
    return out;
  })();
  return approvalsCache;
}

const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max).replace(/[\s,;:]+\S*$/, '')}…`);

let rowsCache: Promise<OugRow[]> | null = null;
/** Toate ordonanțele, cele mai noi întâi, cu ce știm despre fiecare. */
export function getOugRows(): Promise<OugRow[]> {
  rowsCache ??= (async () => {
    const [items, states, approvals, pages] = await Promise.all([getOugItems(), getOugStates(), getOugApprovals(), getOugPageSlugs()]);
    const withPage = new Set(pages);
    return Promise.all(
      items.map(async (x) => {
        const a = withPage.has(x.slug) ? await getOugAnalysis(x.slug) : null;
        // O analiză învechită (alt text, altă lege de dinainte) nu apare ca actuală pe listă: rămâne doar pe pagină, cu notă.
        const c = a && !isStale(staleness(x.slug).analysis) ? a.consensus : null;
        return {
          ...x,
          state: states.items[x.slug] ?? null,
          risk: c ? { level: c.riskLevel, score: c.riskScore, plainTitle: c.plainTitle, oneLiner: clip(c.citizenOneLiner || c.summaryTlDr, 240) } : null,
          unrelated: c?.unrelated?.items.map((u) => u.act) ?? [],
          approval: approvals.get(x.slug) ?? null,
          hasPage: Boolean(a),
        };
      }),
    );
  })();
  return rowsCache;
}

/** Anii cu ordonanțe, cel mai nou întâi, și câte are fiecare. */
export async function getOugYears(): Promise<{ year: number; count: number; analysed: number }[]> {
  const rows = await getOugRows();
  const by = new Map<number, { count: number; analysed: number }>();
  for (const r of rows) {
    const y = by.get(r.year) ?? { count: 0, analysed: 0 };
    y.count++;
    if (r.risk) y.analysed++;
    by.set(r.year, y);
  }
  return [...by.entries()].sort((a, b) => b[0] - a[0]).map(([year, v]) => ({ year, ...v }));
}

// ─── Cum o spunem pe pagină ─────────────────────────────────────────────────────────────────────────────────────

/** „OUG nr. 49/2026”. */
export const ougLabel = (x: Pick<OugItem, 'n' | 'year'>) => `OUG nr. ${x.n}/${x.year}`;

/** Starea din biblioteca actelor, ca etichetă scurtă (aceleași cuvinte ca paginile actelor, acte-server/lib/format.mjs). */
export function stateLabel(s: OugState | null): { label: string; tone: 'green' | 'red' | 'info' | 'muted' } | null {
  if (!s?.value) return null;
  switch (s.value) {
    case 'in_vigoare':
      return { label: 'În vigoare', tone: 'green' };
    case 'abrogat':
      return { label: 'Abrogată', tone: 'red' };
    case 'respins':
      return { label: 'Respinsă', tone: 'red' };
    case 'suspendat':
      return { label: 'Suspendată', tone: 'red' };
    case 'incorporat':
      return { label: s.by ? `Încorporată în ${shortCite(s.by.cite)}` : 'Încorporată', tone: 'info' };
    case 'expirat':
      return { label: 'Expirată', tone: 'muted' };
    default:
      return null;
  }
}

/** „Ordonanța de urgență a Guvernului nr. 126/2011” → „OUG nr. 126/2011”; „Legea nr. 227/2015” rămâne. */
export const shortCite = (cite: string) =>
  cite
    .replace(/^Ordonanța de urgență a Guvernului/, 'OUG')
    .replace(/^Ordonanța Guvernului/, 'OG')
    .replace(/^Hotărârea Guvernului/, 'HG');
