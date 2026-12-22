import type { BillAnalysis, BillVersion, BillVersions, RiskLevel } from './types';
import type { ModelKey } from './site';

/**
 * De ce s-a mișcat scorul față de analiza de dinainte (scripts/lib/score-history.mjs): o formă nouă a textului, citirea
 * metoda actualizată, alt model Gemini sau Claude, o corectură sau doar o reluare a analizei.
 */
export type ScoreReason = 'text' | 'metoda' | 'model' | 'corectura' | 'reluare';

/** Un rezultat vechi al analizei, păstrat când a fost refăcută (`history` din data/analyses/<slug>.json, cel mai nou primul). */
export interface ScoreHistoryEntry {
  riskScore: number;
  riskLevel: RiskLevel;
  analyzedAt: string;
  method: string;
  textChars: number | null;
  form: string | null;
  agyModel: string | null;
  /** Din 22 decembrie 2026; mai vechi, e mereu Opus 5.5. */
  claudeModel?: string | null;
  scores: Record<ModelKey, number | null>;
  corrections: number;
  /** Când l-a înlocuit rezultatul următor și de ce s-a schimbat față de el. */
  replacedAt: string;
  reasons: ScoreReason[];
  backfilled?: boolean;
}

export const REASON_LABEL: Record<ScoreReason, string> = {
  text: 'Formă nouă',
  metoda: 'Metodă actualizată',
  model: 'Alt model',
  corectura: 'Corectură',
  reluare: 'Reanaliză',
};

const r1 = (n: number) => Math.round(n * 10) / 10;
/** Ziua din București a unui moment ISO (o analiză de la 23:30 UTC e deja a doua zi în România). */
export const bucharestDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(iso));

export interface ScoreMove {
  from: number;
  fromLevel: RiskLevel;
  to: number;
  toLevel: RiskLevel;
  delta: number;
  /** Ziua analizei noi (AAAA-LL-ZZ) și a celei de dinainte. */
  date: string;
  fromDate: string;
  /** Motivele arătate cititorului (modelul doar când explică ceva, vezi shownReasons); `all` le are pe toate. */
  reasons: ScoreReason[];
  all: ScoreReason[];
  /** text = proiectul s-a schimbat; recalc = același text, citit altfel (metodă, model, corectură, reluare). */
  kind: 'text' | 'recalc';
  /** Peste prag: cel puțin un punct, sau o jumătate de punct care trece scorul în altă zonă de risc. */
  notable: boolean;
  /** Scorul fiecărui model înainte și acum; null dacă n-a răspuns. */
  scores: { before: Record<ModelKey, number | null>; after: Record<ModelKey, number | null> };
  /** Modelele înlocuite cu alt model între cele două analize, cu versiunea de dinainte și cea de acum. */
  models: { key: ModelKey; before: string; after: string }[];
}

// Analizele de dinainte de 13 noiembrie 2026 n-au modelId: Gemini era Argon (ca în scripts/lib/score-history.mjs).
export const agyOf = (an: BillAnalysis) =>
  an.council.agy?.status === 'ok' ? (an.council.agy.modelId ?? (an.updatedAt < '2026-11-13' ? 'gemini-4-argon-high' : null)) : null;
// Răspunsurile Claude fără modelId sunt toate ale lui Opus 5.5 (ca în scripts/lib/score-history.mjs).
const CLAUDE_BEFORE_IDS = 'claude-opus-5-5';
export const claudeOf = (an: BillAnalysis) => (an.council.claude?.status === 'ok' ? (an.council.claude.modelId ?? CLAUDE_BEFORE_IDS) : null);
export const claudeOfEntry = (h: ScoreHistoryEntry) => h.claudeModel ?? (h.scores.claude != null ? CLAUDE_BEFORE_IDS : null);
const scoresOf = (an: BillAnalysis): Record<ModelKey, number | null> => ({
  agy: an.council.agy?.status === 'ok' ? an.council.agy.riskScore : null,
  claude: an.council.claude?.status === 'ok' ? an.council.claude.riskScore : null,
  codex: an.council.codex?.status === 'ok' ? an.council.codex.riskScore : null,
});

/**
 * „Alt model” îl arătăm doar când explică schimbarea: modelul înlocuit s-a mișcat mult (cel puțin 2,5 puncte), iar cele
 * rămase la fel, sub un punct. Când toate trei reacționează la textul citit acum întreg, schimbarea e a
 * citirii; modelul rămâne în istoricul detaliat. Regula: Carbon (destraja-eval/istoric-scor). Fără alt motiv cunoscut,
 * analiza a fost pur și simplu refăcută: la B571/2026 Gemini s-a mișcat cu 0,4, Claude cu 3,2 și ChatGPT cu 2, iar pagina
 * dădea vina pe Gemini.
 */
function shownReasons(all: ScoreReason[], changed: ModelKey[], before: Record<ModelKey, number | null>, after: Record<ModelKey, number | null>) {
  if (!all.includes('model')) return all;
  const others = all.filter((r) => r !== 'model' && r !== 'reluare');
  // În zecimi, ca 2,5 sau 1,0 să nu cadă pe partea greșită din cauza virgulei mobile; modelele rămase la fel trebuie să
  // fi răspuns de fiecare dată, altfel nu știm dacă doar cel înlocuit s-a mișcat.
  const moved = (k: ModelKey) => (before[k] != null && after[k] != null ? Math.abs(Math.round(after[k]! * 10) - Math.round(before[k]! * 10)) : null);
  const rest = (['agy', 'claude', 'codex'] as const).filter((k) => !changed.includes(k)).map(moved);
  return changed.some((k) => (moved(k) ?? 0) >= 25) && rest.every((x) => x !== null && x < 10) ? all : others.length ? others : ['reluare' as const];
}

/** Ultima mișcare a scorului unei analize, din `history[0]`; null fără istorie. */
export function scoreMove(an: BillAnalysis | null | undefined): ScoreMove | null {
  const prev = (an as (BillAnalysis & { history?: ScoreHistoryEntry[] }) | null | undefined)?.history?.[0];
  if (!an || !prev) return null;
  const to = an.consensus.riskScore;
  const delta = r1(to - prev.riskScore);
  const crossed = prev.riskLevel !== an.consensus.riskLevel;
  const models = ([['agy', prev.agyModel, agyOf(an)], ['claude', claudeOfEntry(prev), claudeOf(an)]] as const).flatMap(([key, before, after]) =>
    before && after && before !== after ? [{ key, before, after }] : [],
  );
  const scores = { before: prev.scores, after: scoresOf(an) };
  return {
    from: prev.riskScore,
    fromLevel: prev.riskLevel,
    to,
    toLevel: an.consensus.riskLevel,
    delta,
    date: bucharestDay(prev.replacedAt ?? an.updatedAt),
    fromDate: bucharestDay(prev.analyzedAt),
    reasons: shownReasons(prev.reasons, models.map((x) => x.key), scores.before, scores.after),
    all: prev.reasons,
    kind: prev.reasons.includes('text') ? 'text' : 'recalc',
    notable: Math.abs(delta) >= 1 || (crossed && Math.abs(delta) >= 0.5),
    scores,
    models,
  };
}

/** Pe pagina proiectului: mișcările peste prag și orice formă nouă (chiar cu același scor, e o veste). */
export const showOnPage = (m: ScoreMove | null): m is ScoreMove => Boolean(m && (m.notable || m.kind === 'text'));

/** Cât stă mișcarea pe listele de proiecte. */
export const LIST_DAYS = 30;
/** Pe rândurile din liste: doar mișcările peste prag, în primele LIST_DAYS zile. */
export function listMove(an: BillAnalysis | null | undefined, today: string) {
  const m = scoreMove(an);
  if (!m || !m.notable) return null;
  const age = (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${m.date}T12:00:00Z`)) / 86_400_000;
  return age >= 0 && age <= LIST_DAYS ? { from: m.from, kind: m.kind, reasons: m.reasons } : null;
}
export type ListMove = NonNullable<ReturnType<typeof listMove>>;

/** Două forme citite la fel: aceeași metodă și aceleași versiuni de Gemini și Claude. */
export const readAlike = (a: BillVersion, b: BillVersion) =>
  a.method === b.method && (a.agyModel ?? null) === (b.agyModel ?? null) && (a.claudeModel ?? CLAUDE_BEFORE_IDS) === (b.claudeModel ?? CLAUDE_BEFORE_IDS);

/**
 * Scorurile celor două forme din traiectorie (`from` → `to`), citite la fel și de toate trei modelele pe amândouă. null dacă formele comparate nu sunt exact cele din traiectorie sau n-au fost citite la fel.
 */
export function sameMethodPair(v: BillVersions | null, from: string | null, to: string | null) {
  const a = v?.versions.find((x) => x.key === from);
  const b = v?.versions.find((x) => x.key === to);
  if (!a || !b || a === b || !a.method || !readAlike(a, b)) return null;
  const all = (x: typeof a) => Object.values(x.scores).every((s) => s !== null);
  return all(a) && all(b) ? { from: a, to: b } : null;
}
