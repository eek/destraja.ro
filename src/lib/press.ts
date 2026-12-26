import type { PressArticle, PressMention, PressStance } from './types';

// Pragurile pentru clasificarea făcută de cei trei cititori (scripts/straja-stance.mjs): GLiDE, mobius-1 și GPT-6 Luna
// (până pe 6 noiembrie 2026, Clef în locul lui GLiDE; până pe 15 decembrie 2026, d1-3B, apoi până
// pe 23 decembrie d3-ultra, în locul lui mobius-1; articolele citite atunci își păstrează răspunsurile).
// Punem o etichetă doar unde cel puțin doi cititori sunt de acord, cum scrie pe pagină; cu un singur răspuns, niciuna.
const READERS_MIN = 2;
const AGREE_MIN = 0.6;
const ABOUT_MIN = 0.5;
const RELEASE_MIN = 0.5;

export const STANCES: PressStance[] = ['critical', 'supportive', 'neutral', 'mixed'];

// Eticheta spune ce predomină în articol, nu ce crede publicația: o știre despre o contestație la CCR e „critical”
// pentru cititori (relatează obiecții), dar criticul e altcineva, nu ziarul.
export const STANCE: Record<PressStance, { label: string; one: string; many: string }> = {
  critical: { label: 'Relatează critici', one: 'cu critici', many: 'cu critici' },
  supportive: { label: 'Relatează susținere', one: 'cu susținere', many: 'cu susținere' },
  neutral: { label: 'Neutru', one: 'neutru', many: 'neutre' },
  mixed: { label: 'Critici și susținere', one: 'cu ambele', many: 'cu ambele' },
};

interface ModelAnswer {
  stance: PressStance;
  stanceP: number;
  source: string;
  sourceP: number;
  about: number;
  release: number;
}

export interface RawPressItem {
  url: string;
  title: string;
  outlet: string;
  domain: string;
  publishedAt?: string | null;
  decision?: { models: Record<string, ModelAnswer> };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Varianta aleasă de cel puțin doi cititori, fiecare peste prag; altfel null. */
function agreed<T>(answers: ModelAnswer[], pick: (a: ModelAnswer) => T, confidence: (a: ModelAnswer) => number): T | null {
  const votes = new Map<T, number>();
  for (const a of answers) if (confidence(a) >= AGREE_MIN) votes.set(pick(a), (votes.get(pick(a)) ?? 0) + 1);
  for (const [choice, n] of votes) if (n >= READERS_MIN) return choice;
  return null;
}

const AD_TITLE = /^\s*(?:[([]\s*(?:P|publicitate|advertorial)\s*[)\]]|advertorial\s*[:|–-])/i;
const AD_PATH = /\/(?:advertorial(?:e|s)?|publicitate)\//i;
const LIST_PATH = /\/(?:category|categorie|tag|tags|eticheta|etichete|author|autor)\//i;

/**
 * Adresa e a unui articol de presă, nu o reclamă marcată („(P) De la 5.000 la 25.000 de lei…”, /advertoriale/) și nici o
 * pagină cu mai multe articole: prima pagină a site-ului, o categorie („/category/investigatii”), o secțiune
 * („/actualitate/national”) sau o listă numerotată („agerpres.ro/comunicate/183”).
 */
export function isPressArticle({ url, title }: { url: string; title: string }): boolean {
  let page: URL;
  try {
    page = new URL(url);
  } catch {
    return false;
  }
  if (AD_TITLE.test(title) || AD_PATH.test(page.pathname) || LIST_PATH.test(page.pathname)) return false;
  // „cotidianul.ro/?p=1026366” e articolul cu numărul acela, nu prima pagină.
  if (/^\d+$/.test(page.searchParams.get('p') ?? '')) return true;
  const last = page.pathname.split('/').filter((s) => s && s !== 'amp').at(-1) ?? '';
  return !/^(?:[a-z]*|\d{1,4})$/i.test(last);
}

const answersOf = (raw: RawPressItem) => Object.values(raw.decision?.models ?? {});
/** Cititorii spun, în medie, că articolul e chiar despre proiect; null când nu l-a citit niciunul. */
const aboutBill = (answers: ModelAnswer[]) => (answers.length ? mean(answers.map((a) => a.about)) >= ABOUT_MIN : null);

/**
 * Un articol despre proiect, așa cum îl afișăm; null dacă nu e articol sau dacă doar pomenește proiectul (pressMention).
 * La publicațiile din listă, un articol încă necitit de clasificatori e luat drept „despre proiect”: așa l-a confirmat
 * cine l-a găsit. Celelalte apar doar dacă l-au citit cel puțin doi și nu cad de acord că e o simplă preluare.
 *
 * Un articol care doar preia un comunicat nu primește o poziție, ci „Doar comunicat”: duce mai departe cazul cuiva fără
 * alte voci și fără opinie proprie, așa că „susținere” sau „neutru” ar spune despre publicație ceva ce nu a spus (decizia
 * din 15 decembrie 2026). Și aici trebuie doi cititori: cu media lor, același comunicat al CCIR despre B616/2026 era „doar
 * comunicat” la trei publicații și „favorabil” la alte trei.
 */
export function pressArticle(raw: RawPressItem, listed: boolean, title: string): PressArticle | null {
  if (!isPressArticle({ url: raw.url, title })) return null;
  const answers = answersOf(raw);
  const about = aboutBill(answers);
  if (about === false) return null;
  if (!listed && (answers.length < READERS_MIN || agreed(answers, (a) => a.source, (a) => a.sourceP) === 'aggregator')) return null;
  const release = answers.filter((a) => a.release >= RELEASE_MIN).length >= READERS_MIN;
  return {
    url: raw.url,
    title,
    outlet: raw.outlet,
    domain: raw.domain,
    publishedAt: raw.publishedAt ?? null,
    stance: release ? null : agreed(answers, (a) => a.stance, (a) => a.stanceP),
    release,
  };
}

/** Un articol dintr-o publicație din listă care doar pomenește proiectul (o trecere în revistă, alt subiect): fără etichetă și nenumărat. */
export function pressMention(raw: RawPressItem, title: string): PressMention | null {
  if (!isPressArticle({ url: raw.url, title }) || aboutBill(answersOf(raw)) !== false) return null;
  return { url: raw.url, title, outlet: raw.outlet, domain: raw.domain, publishedAt: raw.publishedAt ?? null };
}

export function stanceCounts(articles: PressArticle[]): Record<PressStance, number> {
  const counts = { critical: 0, supportive: 0, neutral: 0, mixed: 0 };
  for (const a of articles) if (a.stance) counts[a.stance]++;
  return counts;
}

/** „14 cu critici, 2 cu susținere”: fără neutre, în ordinea critici → susținere → ambele. */
export function stanceLine(counts: Record<PressStance, number>): string {
  return (['critical', 'supportive', 'mixed'] as const)
    .filter((s) => counts[s] > 0)
    .map((s) => `${counts[s]} ${counts[s] === 1 ? STANCE[s].one : STANCE[s].many}`)
    .join(', ');
}

/** Ultima verificare a presei unui proiect: căutarea pe web sau, mai nouă, rularea indexului de știri. */
export const pressCheckedAt = (news: { checkedAt: string | null; indexCheckedAt?: string }): string =>
  [news.checkedAt, news.indexCheckedAt].filter((d): d is string => Boolean(d)).sort().at(-1) ?? '';
