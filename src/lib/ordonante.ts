// Ordonanțele de urgență ale Guvernului (/ordonante): lista din data/ordonante/index.json (scripts/straja-oug.mjs), starea
// din biblioteca actelor (data/ordonante/stari.json), analiza consiliului (data/analyses/oug-<n>-<an>.json, straja-council
// --oug) și legea de aprobare: din listele Camerei (titlul „pentru aprobarea Ordonanței de urgență a Guvernului nr. …”)
// sau, cât n-a ajuns la Cameră, de la Senat (data/ordonante/senat.json, straja-oug --senat), cu ordinile de zi ale
// comisiilor și ale plenului Senatului (data/agenda/senat).
import fs from 'node:fs/promises';
import path from 'node:path';
import { approvedOugs, newestFirst } from '../../scripts/lib/oug.mjs';
import { senatStageLabel } from '../../scripts/lib/oug-senat.mjs';
import type { BillAnalysis, RiskLevel } from './types';
import { getCdepIndex, getCdepSlugs } from './cdep';
import { isStale, staleness } from './fresh';
import { agendaToday, billKey } from './agenda';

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

/** Legea de aprobare la Cameră: proiectul are număr PL-x. */
export interface OugApprovalCamera {
  where: 'camera';
  numar: string;
  kind: 'aprobare' | 'respingere';
  stadiu: string;
  /** Pagina de pe site (Senat sau Cameră), altfel null; atunci `url` duce la fișa de pe cdep.ro. */
  href: string | null;
  url: string;
}

/** O ședință viitoare (sau de azi) a Senatului în care e programată legea de aprobare. */
export interface SenateAgendaHit {
  zi: string;
  ora: string | null;
  /** Numele comisiei sau „Plenul Senatului”. */
  comisie: string;
  url: string | null;
}

/** Legea de aprobare cât e (sau a fost) la Senat și n-are încă număr la Cameră. */
export interface OugApprovalSenat {
  where: 'senat';
  /** „L640/2026”, sau „B671/2026” cât nu e încă prezentată în Biroul permanent. */
  numar: string;
  kind: 'aprobare' | 'respingere';
  /** Fișa de pe senat.ro. */
  url: string;
  stage: string;
  /** „La comisiile Senatului”, „Adoptată de Senat pe 25 noiembrie 2026, trimisă la Cameră”… */
  label: string;
  /** „termenul de adoptare tacită: 11 decembrie 2026”, cât e încă înainte. */
  note: string | null;
  /** Legea în care a devenit, când lista Senatului o spune. */
  law: { n: number; year: number } | null;
  agenda: SenateAgendaHit[];
}

export type OugApproval = OugApprovalCamera | OugApprovalSenat;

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

interface SenatFile {
  items: Record<string, { numar: string; stadiu: string; kind?: 'respingere'; sheet?: Record<string, unknown> }>;
}

/** Ședințele Senatului de azi încolo, după numărul proiectului (billKey: „L640/2026”), cele mai apropiate întâi. */
async function senateAgenda(today: string): Promise<Map<string, SenateAgendaHit[]>> {
  const dir = path.join(process.cwd(), 'data', 'agenda', 'senat');
  const days = (await fs.readdir(dir).catch(() => [] as string[])).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= today);
  const out = new Map<string, SenateAgendaHit[]>();
  for (const zi of days) {
    for (const f of await fs.readdir(path.join(dir, zi)).catch(() => [] as string[])) {
      const j = await readJson<{ comisie?: string; url?: string; sedinte?: { deLa?: string }[]; puncte?: { numar?: string }[] }>(path.join(dir, zi, f));
      if (!j?.puncte) continue;
      const ora = j.sedinte?.map((x) => x.deLa?.match(/^\d{1,2}:\d{2}$/)?.[0]).find(Boolean) ?? null;
      for (const p of j.puncte) {
        const key = billKey(p.numar);
        if (!key) continue;
        const hits = out.get(key) ?? [];
        if (!hits.some((h) => h.zi === zi && h.comisie === j.comisie)) hits.push({ zi, ora: ora ? ora.padStart(5, '0') : null, comisie: j.comisie ?? 'Senatul', url: j.url ?? null });
        out.set(key, hits);
      }
    }
  }
  for (const hits of out.values()) hits.sort((a, b) => a.zi.localeCompare(b.zi) || (a.ora ?? '99').localeCompare(b.ora ?? '99'));
  return out;
}

const senatSheet = (numar: string) => {
  const m = numar.match(/^([BL]\d+)\/(\d{4})$/);
  return m ? `https://www.senat.ro/legis/lista.aspx?nr_cls=${m[1]}&an_cls=${m[2]}` : 'https://www.senat.ro/Legis/Lista.aspx';
};

let approvalsCache: Promise<Map<string, OugApproval>> | null = null;
/**
 * Legea de aprobare (sau de respingere) a fiecărei ordonanțe: proiectul de la Cameră, dacă are număr PL-x în listele
 * Camerei; altfel cel de la Senat, cu stadiul lui și ședințele în care e programat. Fără niciuna, ordonanța lipsește din
 * hartă: pagina spune că n-am găsit-o încă.
 */
export function getOugApprovals(): Promise<Map<string, OugApproval>> {
  approvalsCache ??= (async () => {
    const today = agendaToday();
    const [index, pages, senat, agenda] = await Promise.all([getCdepIndex(), getCdepSlugs(), readJson<SenatFile>(path.join(DIR, 'senat.json')), senateAgenda(today)]);
    const withPage = new Set(pages);
    const out = new Map<string, OugApproval>();
    for (const row of index?.proiecte ?? []) {
      for (const a of approvedOugs(row.titlu) as { slug: string; kind: 'aprobare' | 'respingere' }[]) {
        if (out.has(a.slug)) continue;
        out.set(a.slug, {
          where: 'camera',
          numar: row.numar,
          kind: a.kind,
          stadiu: row.stadiu,
          href: row.senat ? `/legi/${row.senat}` : withPage.has(row.slug) ? `/camera/${row.slug}` : null,
          url: row.url,
        });
      }
    }
    for (const [slug, it] of Object.entries(senat?.items ?? {})) {
      if (out.has(slug)) continue;
      const v = senatStageLabel(it, today) as { stage: string; label: string; note: string | null; law?: { n: number; year: number } };
      out.set(slug, {
        where: 'senat',
        numar: it.numar,
        kind: it.kind ?? 'aprobare',
        url: senatSheet(it.numar),
        stage: v.stage,
        label: v.label,
        note: v.note,
        law: v.law ?? null,
        agenda: agenda.get(billKey(it.numar) ?? '') ?? [],
      });
    }
    return out;
  })();
  return approvalsCache;
}

const WEEKDAY = new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
/** „marți 8 decembrie” */
const dayShort = (iso: string) => WEEKDAY.format(new Date(`${iso}T12:00:00Z`)).replace(',', '');

/**
 * Ședințele, pe zile: „marți 8 decembrie: Comisia pentru administrație publică, 10:00; Comisia pentru buget, finanțe…,
 * 13:30”. Ziua de azi e „azi”.
 */
export function agendaLine(hits: SenateAgendaHit[], today = agendaToday()): string {
  const days = [...new Set(hits.map((h) => h.zi))];
  return days
    .map((zi) => {
      const items = hits.filter((h) => h.zi === zi).map((h) => (h.ora ? `${h.comisie}, ${h.ora}` : h.comisie));
      return `${zi === today ? 'azi' : dayShort(zi)}: ${items.join('; ')}`;
    })
    .join(' · ');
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
