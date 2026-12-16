// Căutarea de pe site: un singur câmp care înțelege numere de proiect, nume de parlamentari și întrebări pe înțeles.
// Parlamentarii se caută aici, în browser, în lista de la /cauta/oameni.json (făcută la build din aceiași inițiatori ca
// /parlamentari). Proiectele se caută după sens la cauta.destraja.ro (~/work/destraja-search), care pune primele
// numerele de proiect potrivite exact („B598”, „PL-x 136/2026”) și întoarce pasajul din text care se potrivește. Tot
// de acolo vine presa: articolele despre ce cauți, din indexul nostru de știri, doar cu titlul, publicația, data și
// linkul (fără textul articolului); /cauta/presa.json adaugă numele publicațiilor și proiectul, la articolele verificate.
// O adresă lipită în câmp (fișa de pe senat.ro sau cdep.ro, pagina de pe destrajă.ro) nu se caută după sens: o citim cu
// parseBillRef, ca MCP-ul, și găsim proiectul în /date/index-id.json; rezultatul spune că adresa s-a potrivit exact.
// Jurnalul căutărilor merge la Worker-ul nostru (/api/cauta, worker/search.ts), niciodată la Google Analytics.

import { billsFromLink, isLink, type IdIndex, type LinkMatch } from './bill-ids';
import { EMPTY_MAPS, type LinkMaps } from './linkify';
import { normalize } from './format';

export type { LinkMatch };
import type { RiskLevel } from './types';

export const SEARCH_API = 'https://cauta.destraja.ro/api/cauta';

/** Un parlamentar din /cauta/oameni.json: nume, slug, partid, rol, câte proiecte a semnat ca inițiator (toate, ca pe pagina lui). */
export type Person = { n: string; s: string; p: string; r: string; b: number };

export type BillHit = {
  slug: string;
  id: string;
  title: string;
  official: string;
  url: string;
  stage: string | null;
  source: 'senat' | 'camera';
  risk: RiskLevel | null;
  score: number | null;
  exact: boolean;
  /** De ce a venit primul: e inițiat de omul căutat sau se referă la legea căutată (lipsește la API-ul vechi). */
  why?: { kind: 'person' | 'law'; label: string } | null;
  /** Pus de noi, nu de API: site-ul adresei lipite în căutare care a dus exact la proiect („senat.ro”). */
  via?: string;
  /** `terms`: cuvintele din pasaj (fără diacritice) care se potrivesc cu căutarea, după aceeași regulă ca în API (aceeași
   *  rădăcină, același cuvânt sau rădăcina lungă în interior: „anticomuniste” la „comunism”); lipsește la API-ul vechi. */
  match: { score: number; text: string; where: string; terms?: string[] } | null;
};

/** Un articol de presă găsit de căutare: titlul, publicația, data și linkul, niciodată textul. */
export type PressHit = { url: string; title: string; domain: string; outlet: string | null; published: string | null };

/** /cauta/presa.json: domeniu → numele publicației; slug → proiectul și articolele verificate la el ([url, titlu, domeniu, data]). */
export type PressIndex = {
  outlets: Record<string, string>;
  bills: Record<string, { id: string; href: string; articles: [string, string, string, string | null][] }>;
};

/** Adresa unui articol fără protocol, www, parametri și bară finală, ca aceeași pagină să se potrivească oricum ar fi scrisă. */
export const pressKey = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();

export class SearchError extends Error {
  constructor(public kind: 'rate' | 'down') {
    super(kind);
  }
}

const words = (s: string) => normalize(s).split(/[^a-z0-9]+/).filter(Boolean);

/** Parlamentarii al căror nume conține fiecare cuvânt căutat (ca început de cuvânt), cu sau fără diacritice. */
/** Etapa unui proiect din căutare, la zi: indexul (cauta.destraja.ro) scrie „în consultare la Senat până pe 27.11.2026”
 *  și nu mai schimbă textul după termen, așa că pe 13 decembrie un proiect închis părea încă deschis. Dacă termenul a
 *  trecut (după ora României), spunem că s-a încheiat; altfel textul rămâne cum e. `today` e „YYYY-MM-DD”. */
export function currentStage(stage: string | null, today: string): string | null {
  const m = stage?.match(/^în consultare la Senat până pe (\d{2})[.-](\d{2})[.-](\d{4})$/i);
  if (!m) return stage;
  const [, d, mo, y] = m;
  return `${y}-${mo}-${d}` < today ? `consultarea publică la Senat s-a încheiat pe ${d}.${mo}.${y}` : stage;
}

export function matchPeople(people: Person[], q: string, limit = 6): Person[] {
  const qw = words(q);
  if (!qw.length || q.trim().length < 2) return [];
  return people
    .flatMap((p) => {
      const pw = words(p.n);
      if (!qw.every((w) => pw.some((x) => x.startsWith(w)))) return [];
      // Cuvintele întregi înaintea începuturilor de cuvânt („pop” găsește întâi Pop, apoi Popescu).
      return [{ p, whole: qw.every((w) => pw.includes(w)) }];
    })
    .sort((a, b) => Number(b.whole) - Number(a.whole) || b.p.b - a.p.b || a.p.n.localeCompare(b.p.n, 'ro'))
    .slice(0, limit)
    .map((x) => x.p);
}

let people: Promise<Person[]> | null = null;
/** Lista parlamentarilor, cerută o singură dată, la primul semn că cineva caută. */
export function loadPeople(): Promise<Person[]> {
  people ??= fetch('/cauta/oameni.json')
    .then((r) => (r.ok ? (r.json() as Promise<Person[]>) : []))
    .catch(() => {
      people = null;
      return [];
    });
  return people;
}

let pressIndex: Promise<PressIndex> | null = null;
export function loadPressIndex(): Promise<PressIndex> {
  pressIndex ??= fetch('/cauta/presa.json')
    .then((r) => (r.ok ? (r.json() as Promise<PressIndex>) : { outlets: {}, bills: {} }))
    .catch(() => {
      pressIndex = null;
      return { outlets: {}, bills: {} };
    });
  return pressIndex;
}

let linkMaps: Promise<LinkMaps> | null = null;
/** Actele și proiectele cu pagină (/cauta/legaturi.json), ca trimiterile din pasaje să devină legături; o dată pe pagină. */
export function loadLinkMaps(): Promise<LinkMaps> {
  linkMaps ??= fetch('/cauta/legaturi.json')
    .then((r) => (r.ok ? (r.json() as Promise<{ same: string[]; other: Record<string, string>; bills: Record<string, string> }>) : null))
    .then((d) => (d ? { acts: { ...Object.fromEntries(d.same.map((k) => [k, k])), ...d.other }, bills: d.bills } : EMPTY_MAPS))
    .catch(() => {
      linkMaps = null;
      return EMPTY_MAPS;
    });
  return linkMaps;
}

/** Articol (pressKey) → proiectele la care l-am verificat: [numărul, pagina]. */
export function pressAbout(index: PressIndex): Record<string, [string, string][]> {
  const about: Record<string, [string, string][]> = {};
  for (const b of Object.values(index.bills)) for (const [url] of b.articles) (about[pressKey(url)] ??= []).push([b.id, b.href]);
  return about;
}

/** Presa de arătat: întâi articolele verificate la proiectele cu numărul căutat, apoi ce a găsit căutarea, fără dubluri. */
export function mergePress(found: PressHit[], exactSlugs: string[], index: PressIndex | null): PressHit[] {
  const verified: PressHit[] = exactSlugs.flatMap((slug) =>
    (index?.bills[slug]?.articles ?? []).map(([url, title, domain, published]) => ({ url, title, domain, outlet: null, published })),
  );
  const seen = new Set<string>();
  return [...verified, ...found].filter((a) => {
    const key = pressKey(a.url);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

let idIndex: Promise<IdIndex | null> | null = null;
/** Indexul de numere, o singură dată pe pagină și doar când cineva lipește o adresă; la eroare, căutarea merge mai departe după sens. */
function loadIdIndex(): Promise<IdIndex | null> {
  idIndex ??= fetch('/date/index-id.json')
    .then((r) => (r.ok ? (r.json() as Promise<IdIndex>) : null))
    .catch(() => null);
  return idIndex;
}

async function askApi(q: string, signal?: AbortSignal): Promise<{ results: BillHit[]; presa?: PressHit[] }> {
  const r = await fetch(`${SEARCH_API}?${new URLSearchParams({ q, n: '20', presa: '1' })}`, { signal });
  if (r.status === 429) throw new SearchError('rate');
  if (!r.ok) throw new SearchError('down');
  return (await r.json()) as { results: BillHit[]; presa?: PressHit[] };
}

/** Proiectele și presa pentru o căutare, într-o singură cerere (vectorul întrebării se calculează o dată). La o adresă:
 *  doar proiectele de la ea, marcate cu site-ul ei, sau niciunul cu `link` pus, ca pagina să spună că adresa nu e cunoscută. */
export async function searchSite(q: string, signal?: AbortSignal): Promise<{ bills: BillHit[]; press: PressHit[]; link: LinkMatch | null }> {
  const index = isLink(q) ? await loadIdIndex() : null;
  const link = index ? billsFromLink(q, index) : null;
  if (!link) {
    const body = await askApi(q, signal);
    return { bills: body.results, press: body.presa ?? [], link: null };
  }
  if (!link.slugs.length) return { bills: [], press: [], link };
  const bodies = await Promise.all(link.slugs.slice(0, 4).map((slug) => askApi(slug, signal)));
  const bills = bodies.flatMap((body, i) => body.results.filter((b) => b.slug === link.slugs[i]).map((b) => ({ ...b, exact: true, via: link.host })));
  return { bills, press: bodies[0]?.presa ?? [], link };
}

// Starea unei legi, doar când arhiva o dă confirmată; „necunoscut” nu se arată (nu afirmăm nici că e în vigoare).
export const ACT_STATUS: Record<string, string> = { abrogat: 'Nu mai e în vigoare', suspendat: 'Aplicarea e suspendată', respins: 'Respinsă de Parlament' };

/** O lege găsită în arhiva actelor (destrajă.ro/acte/api/cauta, același API ca uneltele MCP): `exact` când căutarea e
 *  chiar citarea ei („Legea 101/2006”, „OUG 57/2019”, „Codul muncii”), altfel s-a potrivit doar titlul. */
export type ActHit = { slug: string; cite: string; title: string | null; status: string; path: string; exact: boolean };

type ActsBody = { results: { act_id: string; cite: string; title: string | null; kind: string; status: string; url: string; match: 'exact' | 'title'; minor: boolean }[] };

// După titlu, căutarea actelor găsește și hotărâri de numire („Popescu”), comunicate și legi care doar au modificat
// alta: le arătăm doar legile, codurile și ordonanțele încă în vigoare, și doar când nu există o potrivire exactă.
const TITLE_KINDS = new Set(['lege', 'cod', 'oug', 'og', 'constitutie']);
const TITLE_GONE = new Set(['abrogat', 'incorporat', 'urmeaza_ordonanta', 'respins', 'suspendat']);
// O lege care doar schimbă alta („pentru modificarea și completarea Legii nr. 101/2006”) nu e ce caută cine scrie un subiect.
const AMENDING = /^(?:pentru|privind)\s+(?:modificarea|completarea|aprobarea|abrogarea|respingerea|prorogarea)/i;
const actSearches = new Map<string, Promise<ActHit[]>>();

/** Legile pentru o căutare: potrivirile exacte, iar dacă nu sunt, cel mult trei legi în vigoare după titlu. O singură
 *  cerere pe text (și eticheta „Se referă la” a proiectelor o refolosește); la eroare, nicio lege, căutarea merge mai departe. */
export function searchActs(q: string): Promise<ActHit[]> {
  const key = normalize(q).replace(/\s+/g, ' ').trim();
  if (key.length < 2) return Promise.resolve([]);
  let found = actSearches.get(key);
  if (!found) {
    found = fetch(`/acte/api/cauta?${new URLSearchParams({ q: q.slice(0, 200), limit: '8' })}`)
      .then((r) => {
        if (!r.ok) throw new Error(`acte ${r.status}`);
        return r.json() as Promise<ActsBody>;
      })
      .then(({ results }) => {
        const hits = results.map((a) => ({
          slug: a.act_id,
          cite: a.cite,
          title: a.title,
          status: a.status,
          path: a.url.replace(/^https?:\/\/[^/]+/, ''),
          exact: a.match === 'exact',
          ok: TITLE_KINDS.has(a.kind) && !a.minor && !TITLE_GONE.has(a.status) && !AMENDING.test(a.title ?? ''),
        }));
        const exact = hits.filter((a) => a.exact);
        return (exact.length ? exact : hits.filter((a) => a.ok)).slice(0, 3).map(({ ok: _ok, ...a }) => a);
      })
      .catch(() => {
        actSearches.delete(key);
        return [];
      });
    actSearches.set(key, found);
  }
  return found;
}

/** Legea pe care o numește eticheta „Se referă la Legea 101/2006” a unui proiect, dacă o avem în arhivă. */
export const actForLabel = (label: string): Promise<ActHit | null> => searchActs(label).then((hits) => hits.find((a) => a.exact) ?? null);

/** Cuvintele căutate care merită evidențiate în pasaj: fără diacritice, de cel puțin 3 litere. */
export const highlightWords = (q: string) => words(q).filter((w) => w.length >= 3);

export const searchHref = (q: string) => `/cauta?q=${encodeURIComponent(q.trim())}`;
/** Toate actele găsite pentru un text, pe pagina de căutare a arhivei actelor (destrajă.ro/acte/cauta). */
export const actSearchHref = (q: string) => `/acte/cauta?${new URLSearchParams({ q: q.trim() })}`;

// La un articol de presă deschis, ținta e doar publicația („presa:hotnews.ro”), nu adresa articolului.
type LogBody = { kind: 'search'; q: string; people: number; bills: number; press: number; exact: boolean } | { kind: 'open'; q: string; target: string; rank: number };

/** Jurnalul căutărilor (worker/search.ts): fără nimic despre vizitator; o eroare aici nu oprește nimic. */
export function logSearch(body: LogBody) {
  fetch('/api/cauta', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
}
