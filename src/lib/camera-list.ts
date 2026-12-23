// Lista cu filtre de pe /camera: filtrele și adresa lor, căutarea, ordinea și fișierul /camera/proiecte.json. Fără acces la
// fișiere, ca să meargă și în browser; testată în scripts/lib/camera-list.test.mjs.
//
// Pagina vine cu primele carduri întregi și cu un rând scurt pentru fiecare proiect (etapa, riscul, datele), din care ies
// cifrele și graficele; titlurile și textele cardurilor se aduc din fișier la prima folosire a listei. Cu toate
// proiectele în ea, pagina avea 4,8 MB (21 decembrie 2026) și creștea cu fiecare analiză.
import type { CdepListItem } from './cdep';
import type { RiskLevel } from './types';
import { STAGES, type StageKey } from './cdep-text';
import { normalize } from './format';

export type Sort = 'risc' | 'risc_mic' | 'noi' | 'termen';
export type Drum = 'mai_riscant' | 'mai_putin_riscant';

export interface CameraFilters {
  /** „acum”: aflate la Cameră, din orice an; „toate”: tot ce s-a înregistrat în anul listei. */
  scope: 'acum' | 'toate';
  stage: StageKey | null;
  risk: RiskLevel | null;
  drum: Drum | null;
  /** Luna înregistrării („2026-11”). */
  month: string | null;
  /** Termenul pentru amendamente: o zi anume sau oricare încă deschis. */
  deadline: string | 'deschis' | null;
  /** Doar proiectele la care o schimbare punctuală ar face legea acceptabilă (scripts/straja-balance.mjs). */
  fixable: boolean;
  /** Doar cele cu o consultare publică deschisă: la Cameră, când e prima sesizată, sau la Senat, când i le-a dat Camera. */
  consulting: boolean;
  /** Doar cele înregistrate în anii trecuți și încă în dezbatere (scripts/straja-cdep-vechi.mjs). */
  older: boolean;
  sort: Sort;
  q: string;
}

export const EMPTY: CameraFilters = {
  scope: 'acum',
  stage: null,
  risk: null,
  drum: null,
  month: null,
  deadline: null,
  fixable: false,
  consulting: false,
  older: false,
  sort: 'risc',
  q: '',
};

export const RISK_PARAM: Record<RiskLevel, string> = { red: 'ridicat', yellow: 'moderat', green: 'redus' };
const DRUM_PARAM: Record<Drum, string> = { mai_riscant: 'mai-riscant', mai_putin_riscant: 'mai-putin-riscant' };
export const find = <T extends string>(map: Record<T, string>, v: string | null) => (Object.keys(map) as T[]).find((k) => map[k] === v) ?? null;
export const SORTS: { key: Sort; label: string }[] = [
  { key: 'risc', label: 'Cele mai riscante' },
  { key: 'risc_mic', label: 'Cele mai puțin riscante' },
  { key: 'noi', label: 'Cele mai noi' },
  { key: 'termen', label: 'Termen apropiat' },
];
const AT_CHAMBER = new Set(STAGES.filter((s) => s.atChamber).map((s) => s.key));

/** Filtrele din adresă (/camera?risc=ridicat&etapa=plen), ca o listă să poată fi trimisă cuiva. */
export function fromQuery(q: URLSearchParams): CameraFilters {
  const etapa = q.get('etapa');
  const stage = STAGES.find((s) => s.key === etapa)?.key ?? null;
  const termen = q.get('termen');
  return {
    scope: etapa === 'toate' || q.get('domeniu') === 'toate' || (stage && !AT_CHAMBER.has(stage)) ? 'toate' : 'acum',
    stage,
    risk: find(RISK_PARAM, q.get('risc')),
    drum: find(DRUM_PARAM, q.get('drum')),
    month: /^\d{4}-\d{2}$/.test(q.get('luna') ?? '') ? q.get('luna') : null,
    deadline: termen === 'deschis' || /^\d{4}-\d{2}-\d{2}$/.test(termen ?? '') ? termen : null,
    fixable: q.get('reparabile') === 'da',
    consulting: q.get('consultare') === 'deschisa',
    older: q.get('an') === 'vechi',
    sort: SORTS.find((s) => s.key === q.get('ordine'))?.key ?? 'risc',
    q: q.get('q') ?? '',
  };
}

export function toQuery(f: CameraFilters): URLSearchParams {
  const q = new URLSearchParams();
  if (f.scope === 'toate') q.set('domeniu', 'toate');
  if (f.stage) q.set('etapa', f.stage);
  if (f.risk) q.set('risc', RISK_PARAM[f.risk]);
  if (f.drum) q.set('drum', DRUM_PARAM[f.drum]);
  if (f.month) q.set('luna', f.month);
  if (f.deadline) q.set('termen', f.deadline);
  if (f.fixable) q.set('reparabile', 'da');
  if (f.consulting) q.set('consultare', 'deschisa');
  if (f.older) q.set('an', 'vechi');
  if (f.sort !== 'risc') q.set('ordine', f.sort);
  if (f.q.trim()) q.set('q', f.q.trim());
  return q;
}

export const isAtChamber = (p: CdepListItem) => AT_CHAMBER.has(p.stage);
export const canAmend = (p: CdepListItem, today: string) => p.termenAmendamente !== null && p.termenAmendamente >= today;
export const isConsulting = (p: CdepListItem, today: string) => p.consultare !== null && p.consultare.termen >= today;

/**
 * Proiectele din universul ales. La filtrul consultărilor intră în „acum” și cele date de Cameră Senatului (etapa „senat”),
 * cât consultarea lui e deschisă: tot de pe pagina lor de la Cameră se ajunge la ea.
 */
export const inScope = (p: CdepListItem, scope: CameraFilters['scope'], { year, consulting = false }: { year: number; consulting?: boolean }) =>
  scope === 'toate' ? p.an === year : isAtChamber(p) || (consulting && p.stage === 'senat');

// Numărul în toate scrierile: „PL-x 353/2023”, „plx 353”, „353/2023”, plus numerele de la Senat (L621/2026, B522/2026).
const numbers = (p: CdepListItem) => `${p.numar} ${p.numar.replace('-', '')} ${p.numar.replace(/[-\s]/g, '')} ${p.senatNr ?? ''} ${p.senat?.replace('-', '/') ?? ''}`;
// Un termen care începe cu o cifră se potrivește doar de la începutul unui număr: „353” nu găsește PL-x 1353.
const matches = (hay: string, term: string) => (/^\d/.test(term) ? new RegExp(`(^|\\D)${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(hay) : hay.includes(term));

export function applyFilters(items: CdepListItem[], f: CameraFilters, { today, year }: { today: string; year: number }): CdepListItem[] {
  const terms = normalize(f.q.trim()).replace(/\bnr\.?\s*(?=\d)/g, '').split(/\s+/).filter(Boolean);
  const deadline = (p: CdepListItem) => (canAmend(p, today) ? p.termenAmendamente! : '9999');
  // Fără analiză = la coada listei, în ambele ordini după risc. La același scor, întâi cel dat de mai multe modele.
  const byScore = (a: CdepListItem, b: CdepListItem) => {
    if (!a.risk || !b.risk) return (a.risk ? 0 : 1) - (b.risk ? 0 : 1);
    return (f.sort === 'risc_mic' ? a.risk.score - b.risk.score : b.risk.score - a.risk.score) || b.risk.models - a.risk.models;
  };
  return items
    .filter(
      (p) =>
        inScope(p, f.scope, { year, consulting: f.consulting }) &&
        (!f.stage || p.stage === f.stage) &&
        (!f.risk || p.risk?.level === f.risk) &&
        (!f.drum || p.textChange?.direction === f.drum) &&
        (!f.month || p.inregistrat.startsWith(f.month)) &&
        (!f.deadline || (f.deadline === 'deschis' ? canAmend(p, today) : p.termenAmendamente === f.deadline)) &&
        (!f.fixable || Boolean(p.balance?.fix)) &&
        (!f.consulting || isConsulting(p, today)) &&
        (!f.older || p.an < year),
    )
    .filter((p) => {
      if (!terms.length) return true;
      const text = normalize(`${numbers(p)} ${p.titlu} ${p.risk?.plainTitle ?? ''} ${p.raport.join(' ')}`);
      return terms.every((t) => matches(text, t));
    })
    .sort((a, b) => (f.sort === 'termen' ? deadline(a).localeCompare(deadline(b)) : f.sort === 'noi' ? 0 : byScore(a, b)) || b.inregistrat.localeCompare(a.inregistrat) || b.idp - a.idp);
}

// ─── Rândurile scurte ────────────────────────────────────────────────────────────────────────────────────────────

const LEVEL_KEYS: RiskLevel[] = ['red', 'yellow', 'green'];
const DRUMS: Drum[] = ['mai_riscant', 'mai_putin_riscant'];

/** Etapa, nivelul (-1 fără analiză), scorul, câte modele, data înregistrării, idp, drumul (-1 fără), reparabil, apoi termenele. */
export type LightRow = [stage: number, level: number, score: number, models: number, on: string, idp: number, drum: number, fix: 0 | 1, amend?: string | 0, consult?: string];

export const toLight = (p: CdepListItem): LightRow => [
  STAGES.findIndex((s) => s.key === p.stage),
  p.risk ? LEVEL_KEYS.indexOf(p.risk.level) : -1,
  p.risk?.score ?? 0,
  p.risk?.models ?? 0,
  p.inregistrat,
  p.idp,
  p.textChange ? DRUMS.indexOf(p.textChange.direction) : -1,
  p.balance?.fix ? 1 : 0,
  ...((p.consultare ? [p.termenAmendamente ?? 0, p.consultare.termen] : p.termenAmendamente ? [p.termenAmendamente] : []) as [string | 0, string]),
];

/** Rândul scurt ca element de listă, fără texte: destul pentru cifre, grafice, filtre și ordine. `slug` gol = fără card. */
export const fromLight = ([stage, level, score, models, on, idp, drum, fix, amend, consult]: LightRow): CdepListItem => ({
  slug: '',
  idp,
  numar: '',
  inregistrat: on,
  titlu: '',
  url: '',
  an: Number(on.slice(0, 4)),
  stage: STAGES[stage].key,
  page: null,
  senatNr: null,
  initiator: null,
  raport: [],
  termenAmendamente: amend || null,
  risk: level < 0 ? null : { level: LEVEL_KEYS[level], score, plainTitle: '', oneLiner: '', move: null, models },
  textChange: drum < 0 ? null : { direction: DRUMS[drum], after: 'senat' },
  balance: fix ? { good: [], bad: [], worst: null, fix: { text: '', removes: [], levelAfter: null, scoreAfter: null } } : null,
  consultare: consult ? { termen: consult, propuneri: 0 } : null,
});

/** Are textele cardului (din pagină sau din fișier), nu doar rândul scurt. */
export const hasCard = (p: CdepListItem) => p.slug !== '';

/** Câte carduri vin în pagină și câte adaugă „Arată încă”. */
export const FIRST = 12;
export const STEP = 24;

/** Ce vine în pagină: toate rândurile scurte și, întregi, primele carduri plus cele cu un termen deschis (cronologia). */
export function split(items: CdepListItem[], at: { today: string; year: number }): { rows: LightRow[]; cards: CdepListItem[] } {
  const first = new Set(applyFilters(items, EMPTY, at).slice(0, FIRST));
  return { rows: items.map(toLight), cards: items.filter((p) => first.has(p) || canAmend(p, at.today)) };
}

/** Invers: rândurile scurte, cu cardurile întregi la locul lor. */
export function join(rows: LightRow[], cards: CdepListItem[]): CdepListItem[] {
  const full = new Map(cards.map((p) => [p.idp, p]));
  return rows.map((r) => full.get(r[5]) ?? fromLight(r));
}
