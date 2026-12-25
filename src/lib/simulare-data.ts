import fs from 'node:fs/promises';
import path from 'node:path';
import { type ActSim, type ArticleSim, type BaselineAct, type DiffRow, diffArticle, simulateBill } from './simulare';
import { FORM_LABEL, anchorFor, type CiteFile, type CiteForm } from './citari-text';
import { inlineKeys, keyOf, type SimulareFile } from './simulare-split';
import { getRepealedActs } from './act-abrogat';
import { type RepealedAct, amendsAct, repealKey } from './act-abrogat-text';

// „Cum s-ar modifica legea”, la build: baza proiectului (data/baseline/<slug>.json, forma cea mai nouă citită de
// scripts/lib/baseline.mjs), textul acelei forme (data/texts/<slug>/) și numele codurilor din data/citari, apoi
// simularea (src/lib/simulare.ts). Doar citește; raportul de verificare (scripts/straja-simulare-raport.mjs) folosește
// aceeași funcție, ca să verifice exact ce apare pe pagină.

const ROOT = process.cwd();
const BASELINE = path.join(ROOT, 'data', 'baseline');
const TEXTS = path.join(ROOT, 'data', 'texts');
const CITARI = path.join(ROOT, 'data', 'citari');

export interface BaselineFile {
  billId?: string;
  slug?: string;
  form?: string;
  textFile?: string;
  textHash?: string;
  acts?: (BaselineAct & { url?: string; title?: string; fetchedAt?: string; repealed?: boolean; unresolved?: { reason?: string; instruction?: string }[] })[];
}
const readBaseline = (slug: string) => readJson<BaselineFile>(path.join(BASELINE, `${slug}.json`));

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T;
  } catch {
    return null;
  }
}
const readText = (file: string) => fs.readFile(file, 'utf8').catch(() => null);

/** Amprenta textului, ca textHashOf din scripts/lib/baseline.mjs: baza e a acestui text sau a unuia mai vechi. */
async function textHash(text: string): Promise<string> {
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

export interface Simulated {
  baseline: BaselineFile;
  acts: ActSim[];
}

/**
 * Simularea pe forma din baseline, sau null dacă lipsește ceva: baza, textul formei, ori textul s-a schimbat de când a
 * fost citită baza (atunci instrucțiunile din bază pot fi ale altui text și nu le folosim până se reface).
 */
export async function simulateSlug(slug: string): Promise<Simulated | null> {
  const baseline = await readBaseline(slug);
  if (!baseline?.acts?.length || !baseline.textFile) return null;
  const main = await readText(path.join(TEXTS, slug, `${baseline.textFile}.txt`));
  if (!main?.trim()) return null;
  // Ca formText din scripts/lib/baseline.mjs: la legile de aprobare, textul ordonanței vine după lege.
  const oug = (await readText(path.join(TEXTS, slug, 'forma_ordonanta.txt'))) ?? '';
  const text = oug && baseline.textFile !== 'forma_ordonanta' ? `${main}\n\n[TEXTUL ORDONANȚEI]\n${oug}` : main;
  if (baseline.textHash && (await textHash(text)) !== baseline.textHash) return null;
  const cite = await readJson<CiteFile>(path.join(CITARI, `${slug}.json`));
  const aliases = baseline.acts.map((a) => cite?.acts.find((c) => c.key === `${a.tipAct} ${a.numar}/${a.an}`)?.aliases);
  // Cum a fost citit PDF-ul (data/texts/<slug>/_meta.json): „ocr”, „mineru+ocr” = recunoaștere de caractere pe scanare.
  const meta = await readJson<Record<string, string>>(path.join(TEXTS, slug, '_meta.json'));
  const scanned = /ocr/.test(meta?.[baseline.textFile] ?? '') || (!!oug && /ocr/.test(meta?.forma_ordonanta ?? ''));
  const repealed = await getRepealedActs();
  const known = baseline.acts.map((a) => (repealed[repealKey(a)] ? { ...a, repealShown: true } : a));
  return { baseline, acts: simulateBill(text, known, aliases, { scanned }) };
}

// ─── Ce arată pagina ────────────────────────────────────────────────────────────────────────────────────────────────

/** Un rând al comparației, sau un șir de rânduri neschimbate strânse într-unul („alin. (1)–(3), neschimbate”). */
export type ViewRow = DiffRow | { kind: 'skip'; label: string };

export interface ArticleView {
  num: string;
  /** „Art. 76^1”. */
  label: string;
  outcome: ArticleSim['outcome'];
  reason: ArticleSim['reason'];
  /** Ce face proiectul cu articolul, pe scurt: „alineatul (2) modificat; alineatul (3^1) introdus”. */
  summary: string;
  rows: ViewRow[] | null;
  unchanged: boolean;
  /** Textul în vigoare (fără simulare: modificarea n-am îmbinat-o). */
  current: string | null;
  /** Instrucțiunile din proiect: unde sunt și textul lor (doar instrucțiunea la „merged”, tot pasajul altfel). */
  steps: { where: string; text: string }[];
  acteUrl: string | null;
}

export interface ActView {
  reference: string;
  /** Ziua în care am citit forma consolidată (AAAA-LL-ZZ). */
  readOn: string | null;
  portalUrl: string | null;
  articles: ArticleView[];
  /** Abrogarea actului, dacă e abrogat sau se abrogă de la o zi viitoare (data/acte-abrogate.json). */
  repeal: RepealedAct | null;
}

export interface SimulareView {
  form: CiteForm | null;
  formLabel: string;
  acts: ActView[];
  /** Actele abrogate pe care proiectul le schimbă fără să avem un articol de comparat: o anexă, un capitol, actul întreg. */
  repealed: RepealedAct[];
  counts: Record<ArticleSim['outcome'], number>;
}

const label = (num: string) => `Art. ${num}`;

// Pe scurt, ce face fiecare instrucțiune; din instrucțiunea citită, nu din textul nou.
function summaryOf(s: ArticleSim): string {
  if (s.outcome === 'repeal') return 'abrogat';
  if (s.ops.includes('articol_nou')) return 'articol nou';
  if (s.outcome !== 'merged') return s.steps.length > 1 ? `${s.steps.length} modificări` : 'modificat';
  const parts = new Set<string>();
  for (const op of s.ops) {
    parts.add(
      {
        articol_inlocuit: 'înlocuit în întregime',
        alineat_inlocuit: 'alineat modificat',
        alineat_introdus: 'alineat nou',
        litera_inlocuita: 'literă modificată',
        litera_introdusa: 'literă nouă',
        articol_abrogat: 'abrogat',
        alineat_abrogat: 'alineat abrogat',
        litera_abrogata: 'literă abrogată',
        articol_nou: 'articol nou',
      }[op],
    );
  }
  return [...parts].join(', ');
}

/** Sub cât text un articol se arată întreg; peste, rândurile neschimbate departe de o modificare se strâng. */
const SHOW_ALL = 900;
/** Câte rânduri neschimbate rămân, ca context, înainte și după fiecare modificare. */
const CONTEXT = 1;

/** Marcajul de la începutul rândului: „(3^1)”, „b)”, „12.”. */
const markOf = (r: DiffRow) => {
  const t = r.segs[0]?.t === 'eq' ? r.segs[0].b : '';
  return /^(\(\d+(?:\^\d+)?\)|[a-z]{1,2}(?:\^\d+)?\)|\d+(?:\^\d+)?\.)\s/.exec(t)?.[1] ?? null;
};

/** Ce scrie în locul unui șir de rânduri neschimbate: „Alineatele (1)–(3), neschimbate”, „Literele a)–f), neschimbate”. */
function skipLabel(run: DiffRow[]): string {
  const marks = run.map(markOf);
  const [first, last] = [marks[0], marks.at(-1)];
  if (marks.every((m) => m && m.startsWith('('))) return `Alineatele ${first}–${last}, neschimbate`;
  if (marks.every((m) => m && /^[a-z]/.test(m))) return `Literele ${first}–${last}, neschimbate`;
  return first && last ? `${run.length} rânduri neschimbate, de la ${first} la ${last}` : `${run.length} rânduri neschimbate`;
}

/** Rândurile neschimbate departe de orice modificare, strânse într-un rând de text (doar la articolele lungi). */
export function compactRows(rows: DiffRow[]): ViewRow[] {
  const size = rows.reduce((n, r) => n + r.segs.reduce((m, s) => m + (s.t === 'eq' ? s.b.length : s.s.length), 0), 0);
  if (size <= SHOW_ALL) return rows;
  const near = rows.map((_, i) => rows.slice(Math.max(0, i - CONTEXT), i + CONTEXT + 1).some((r) => r.kind !== 'same'));
  const out: ViewRow[] = [];
  let run: DiffRow[] = [];
  const flush = () => {
    if (run.length === 1) out.push(run[0]);
    else if (run.length) out.push({ kind: 'skip', label: skipLabel(run) });
    run = [];
  };
  rows.forEach((r, i) => {
    if (r.kind === 'same' && !near[i]) run.push(r);
    else {
      flush();
      out.push(r);
    }
  });
  flush();
  return out;
}

const dayOf = (iso: string | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null);

// Pagina și fișierul ei (/simulare/<slug>.json) cer aceeași simulare la build: o facem o dată pe proiect.
const views = new Map<string, Promise<SimulareView | null>>();

/** Ce arată secțiunea „Cum s-ar modifica legea” pe pagina proiectului; null când n-are ce arăta. */
export function getSimulare(slug: string): Promise<SimulareView | null> {
  let v = views.get(slug);
  if (!v) views.set(slug, (v = buildSimulare(slug)));
  return v;
}

/** Proiectele cu articole care nu încap în pagină (src/lib/simulare-split.ts), pentru /simulare/<slug>.json. */
export async function getSimulareFileSlugs(): Promise<string[]> {
  const slugs = (await fs.readdir(BASELINE).catch(() => [] as string[])).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
  const out: string[] = [];
  for (const slug of slugs) if (await getSimulareFile(slug)) out.push(slug);
  return out;
}

/** Articolele care nu sunt în pagina proiectului, sau null când încap toate. */
export async function getSimulareFile(slug: string): Promise<SimulareFile | null> {
  const view = await getSimulare(slug);
  if (!view) return null;
  const inline = inlineKeys(view);
  const a: SimulareFile['a'] = {};
  view.acts.forEach((act, i) =>
    act.articles.forEach((art) => {
      const k = keyOf(i, art.num);
      if (!inline.has(k)) a[k] = art;
    }),
  );
  return Object.keys(a).length ? { a } : null;
}

async function buildSimulare(slug: string): Promise<SimulareView | null> {
  const [sim, repealedActs] = await Promise.all([simulateSlug(slug), getRepealedActs()]);
  const baseline = sim?.baseline ?? (await readBaseline(slug));
  if (!baseline?.acts?.length) return null;
  const form = (['initiator', 'senat', 'camera'] as const).find((f) => f === baseline.form) ?? null;
  const counts: SimulareView['counts'] = { merged: 0, proposal_only: 0, repeal: 0 };
  const acts: ActView[] = [];
  const shown = new Set<string>();
  for (const { act, sims } of sim?.acts ?? []) {
    const a = baseline.acts[act];
    const pid = Number(/DetaliiDocument(?:Afis)?\/(\d{1,9})/.exec(a.url ?? '')?.[1]) || null;
    const articles: ArticleView[] = [];
    for (const s of sims) {
      // Fără nimic de arătat: instrucțiuni negăsite în proiect, ale ordonanței aprobate (deja în vigoare) sau articole
      // ale altor acte de modificare, pe care nu le putem lega de textul în vigoare.
      if (s.inOrdinance || !s.steps.length) continue;
      counts[s.outcome]++;
      const merged = s.outcome === 'merged' && s.merged !== null && s.current !== null;
      articles.push({
        num: s.num,
        label: label(s.num),
        outcome: s.outcome,
        reason: s.reason,
        summary: summaryOf(s),
        rows: merged ? compactRows(diffArticle(s.current!, s.merged!)) : null,
        unchanged: Boolean(s.unchanged),
        current: merged ? null : s.current,
        steps: s.steps.map((st) => ({ where: st.where, text: merged || s.outcome === 'repeal' ? st.instruction : st.passage })),
        acteUrl: pid && !/^[ivxl]+$|^unic$/.test(s.num) ? `https://destraja.ro/acte/p/${pid}${anchorFor(`art-${s.num}`, false)}` : null,
      });
    }
    if (!articles.length) continue;
    shown.add(repealKey(a));
    acts.push({ reference: a.reference.replace(/\s+/g, ' ').trim(), readOn: dayOf(a.fetchedAt), portalUrl: a.url ?? null, articles, repeal: repealedActs[repealKey(a)] ?? null });
  }
  const rest = new Map(baseline.acts.filter((a) => amendsAct(a) && !shown.has(repealKey(a))).map((a) => [repealKey(a), repealedActs[repealKey(a)]]));
  const repealed = [...rest.values()].filter(Boolean);
  if (!acts.length && !repealed.length) return null;
  return { form, formLabel: form ? FORM_LABEL[form] : 'forma proiectului', acts, repealed, counts };
}
