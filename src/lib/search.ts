// Căutarea de pe site: un singur câmp care înțelege numere de proiect, nume de parlamentari și întrebări pe înțeles.
// Parlamentarii se caută aici, în browser, în lista de la /cauta/oameni.json (făcută la build din aceiași inițiatori ca
// /parlamentari). Proiectele se caută după sens la cauta.destraja.ro (~/work/destraja-search), care pune primele
// proiectele omului sau ale legii căutate și întoarce pasajul din text care se potrivește. Tot de acolo vine presa: articolele despre ce cauți, din indexul nostru de știri, doar cu titlul, publicația, data și
// linkul (fără textul articolului); /cauta/presa.json adaugă numele publicațiilor și proiectul, la articolele verificate.
// Un număr de proiect („B598”, „L180/2026”, „PL-x nr. 136/2026”) sau o adresă lipită în câmp (fișa de pe senat.ro sau
// cdep.ro, pagina de pe destrajă.ro) nu se caută după sens: le citim cu parseBillRef, ca MCP-ul, și găsim proiectul în
// /date/index-id.json, iar fișa lui în /date/proiecte/<slug>.json. Merg și când serverul de căutare e oprit; atunci
// cuvintele se caută în titluri, din /date/proiecte.json. Stadiul și ordonanțele analizate vin din /cauta/stadii.json.
// Jurnalul căutărilor merge la Worker-ul nostru (/api/cauta, worker/search.ts), niciodată la Google Analytics.

import { billsFromLink, isLink, normalizeId, parseBillRef, type IdIndex, type LinkMatch } from './bill-ids';
import { EMPTY_MAPS, type LinkMaps } from './linkify';
import { formatDateRo, normalize } from './format';
import { isPressArticle } from './press';
import { SITE_URL } from './site';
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
  source: 'senat' | 'camera';
  risk: RiskLevel | null;
  score: number | null;
  exact: boolean;
  /** Celelalte numere ale proiectului („L180/2026” la Pl-x 333/2026), când a fost găsit după număr. */
  numbers?: string[];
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

/** /cauta/presa.json: domeniu → numele publicației; slug → proiectul și articolele despre el ([url, titlu, publicația, domeniu, data]). */
export type PressIndex = {
  outlets: Record<string, string>;
  bills: Record<string, { id: string; href: string; articles: [string, string, string, string, string | null][] }>;
};

export type Ordinance = { n: number; year: number; id: string; url: string; title: string; official: string; risk: RiskLevel; score: number; stage: string | null };

/** /cauta/stadii.json: slug → [locul stadiului în `statuses`, e în dezbatere, ultima zi a consultării publice deschise]. */
export type SiteIndex = { statuses: string[]; bills: Record<string, [number, 0 | 1, string?]>; ordinances: Ordinance[] };

/** Adresa unui articol fără protocol, www, parametri și bară finală, ca aceeași pagină să se potrivească oricum ar fi scrisă. */
export const pressKey = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();

const words = (s: string) => normalize(s).split(/[^a-z0-9]+/).filter(Boolean);

/** Ce arătăm despre stadiul unui proiect: textul și dacă se mai pot trimite opinii. `today` e „YYYY-MM-DD”, ziua cititorului:
 *  o consultare încheiată de la build încoace nu mai apare deschisă. Null la un proiect pe care indexul nu-l are. */
export function stageOf(index: SiteIndex | null, slug: string, today: string): { text: string; debate: boolean; open: boolean } | null {
  const row = index && Object.hasOwn(index.bills, slug) ? index.bills[slug] : null;
  if (!row) return null;
  const [at, debate, closes] = row;
  const status = index!.statuses[at];
  const consultation = /^în consultare/i.test(status);
  const open = Boolean(closes && closes >= today);
  const text = !closes
    ? status
    : open
      ? `${status}${consultation ? '' : '; consultare publică'} până pe ${formatDateRo(closes)}`
      : consultation
        ? `Consultarea publică s-a încheiat pe ${formatDateRo(closes)}`
        : status;
  return { text, debate: Boolean(debate), open };
}

/** Parlamentarii al căror nume conține fiecare cuvânt căutat (ca început de cuvânt), cu sau fără diacritice. */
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

let siteIndex: Promise<SiteIndex | null> | null = null;
export function loadSiteIndex(): Promise<SiteIndex | null> {
  siteIndex ??= fetch('/cauta/stadii.json')
    .then((r) => (r.ok ? (r.json() as Promise<SiteIndex>) : null))
    .catch(() => {
      siteIndex = null;
      return null;
    });
  return siteIndex;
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

/** Presa de arătat: întâi articolele despre proiectele cu numărul căutat, apoi ce a găsit căutarea, fără dubluri și reclame. */
export function mergePress(found: PressHit[], exactSlugs: string[], index: PressIndex | null): PressHit[] {
  const verified: PressHit[] = exactSlugs.flatMap((slug) =>
    (index?.bills[slug]?.articles ?? []).map(([url, title, outlet, domain, published]) => ({ url, title, domain, outlet, published })),
  );
  const seen = new Set<string>();
  return [...verified, ...found.filter(isPressArticle)].filter((a) => {
    const key = pressKey(a.url);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

let idIndex: Promise<IdIndex | null> | null = null;
/** Indexul de numere, o singură dată pe pagină și doar când cineva scrie un număr sau lipește o adresă. */
function loadIdIndex(): Promise<IdIndex | null> {
  idIndex ??= fetch('/date/index-id.json')
    .then((r) => (r.ok ? (r.json() as Promise<IdIndex>) : null))
    .catch(() => {
      idIndex = null;
      return null;
    });
  return idIndex;
}

// „B571”, „PL-x nr. 530”: numărul fără an, la proiectele din orice an.
const NO_YEAR = /^(b|l|bp|pl\s*-?\s*x)\s*-?\s*(?:nr\.?\s*)?(\d{1,5})$/i;

/** Proiectele cu numărul căutat, cele mai noi întâi; null când textul nu e doar un număr. `bare`: fără prefix („530/2026”),
 *  deci poate fi al unui proiect de la oricare cameră sau al unui act. */
export function billsByNumber(q: string, index: IdIndex): { slugs: string[]; bare: boolean } | null {
  const at = (key: string) => (Object.hasOwn(index.ids, key) ? [index.ids[key]] : (index.ambiguous?.[key] ?? []));
  const ref = parseBillRef(q);
  if (ref?.kind === 'keys') return { slugs: [...new Set(ref.keys.flatMap(at))], bare: ref.any };
  const m = q.trim().replace(/[‐-―−]/g, '-').match(NO_YEAR);
  if (!m) return null;
  const key = `${normalizeId(m[1])}${Number(m[2])}`;
  const years = [...Object.keys(index.ids), ...Object.keys(index.ambiguous ?? {})].filter((k) => k.startsWith(key) && /^20\d{2}$/.test(k.slice(key.length)));
  return { slugs: [...new Set(years.sort().reverse().flatMap(at))], bare: false };
}

// Un server care nu răspunde nu trebuie să lase pagina în așteptare: după atât, căutăm în titluri.
const API_TIMEOUT_MS = 8000;

async function askApi(q: string, signal: AbortSignal): Promise<{ results: BillHit[]; presa?: PressHit[] }> {
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  signal.addEventListener('abort', stop);
  const timer = setTimeout(stop, API_TIMEOUT_MS);
  try {
    const r = await fetch(`${SEARCH_API}?${new URLSearchParams({ q, n: String(MAX_BILLS), presa: '1' })}`, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`cauta ${r.status}`);
    return (await r.json()) as { results: BillHit[]; presa?: PressHit[] };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

/** Un proiect din datele deschise (/date/proiecte.json și /date/proiecte/<slug>.json, src/lib/open-data.ts). */
type OpenBill = {
  id: string;
  slug: string;
  page_chamber: 'senat' | 'camera';
  numbers: string[];
  title: string;
  plain_title: string | null;
  risk: { score: number; level: RiskLevel } | null;
  in_debate: boolean;
  url: string;
};

const fromOpenData = (b: OpenBill, more: Partial<BillHit> = {}): BillHit => ({
  slug: b.slug,
  id: b.id,
  title: b.plain_title ?? b.title,
  official: b.title,
  url: b.url.replace(SITE_URL, ''),
  source: b.page_chamber,
  risk: b.risk?.level ?? null,
  score: b.risk?.score ?? null,
  exact: false,
  match: null,
  ...more,
});

async function openBill(slug: string, signal: AbortSignal, via?: string): Promise<BillHit> {
  const r = await fetch(`/date/proiecte/${slug}.json`, { signal });
  // Indexul are proiectul: o fișă care nu se încarcă e o eroare, nu „niciun proiect cu numărul acesta”.
  if (!r.ok) throw new Error(`${slug} ${r.status}`);
  const b = (await r.json()) as OpenBill;
  return fromOpenData(b, { exact: true, via, numbers: b.numbers.filter((n) => n !== b.id) });
}

// Cuvinte din aproape orice titlu: fără ele, „proiect de lege pentru…” s-ar potrivi cu tot.
const TITLE_STOP = new Set(
  'lege legea legii legilor proiect proiecte propunere legislativa pentru privind modificarea completarea aprobarea ordonanta ordonantei urgenta guvernului din care este sunt sau mai ale cele cel prin catre dupa intre fara cum vreau despre ceva'.split(' '),
);

/** Cuvintele căutate care contează într-un titlu, fără terminație („chirii” → „chir”, ca să prindă și „chirie”). */
const titleWords = (q: string) => [...new Set(words(q).filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !TITLE_STOP.has(w)))].map((w) => (w.length > 5 ? w.slice(0, -2) : w.length > 4 ? w.slice(0, -1) : w));
const hitsIn = (wanted: string[], title: string) => {
  const tw = words(title);
  return wanted.filter((w) => tw.some((t) => t.startsWith(w))).length;
};

/** Căutarea în titluri, când serverul de căutare nu răspunde: proiectele cu cele mai multe dintre cuvinte și cu toate
 *  numerele căutate („Legea 95/2006”), întâi cele în dezbatere. */
export function searchTitles(all: OpenBill[], q: string, limit = 20): BillHit[] {
  const wanted = titleWords(q);
  const digits = words(q).filter((w) => /^\d+$/.test(w));
  if (!wanted.length && !digits.length) return [];
  const scored = all.flatMap((b) => {
    const title = `${b.title} ${b.plain_title ?? ''}`;
    return digits.every((d) => words(title).includes(d)) ? [{ b, hits: hitsIn(wanted, title) }] : [];
  });
  const best = Math.max(0, ...scored.map((x) => x.hits));
  if (wanted.length && !best) return [];
  const year = (b: OpenBill) => b.id.slice(-4);
  return scored
    .filter((x) => x.hits === best)
    .sort((x, y) => Number(y.b.in_debate) - Number(x.b.in_debate) || year(y.b).localeCompare(year(x.b)))
    .slice(0, limit)
    .map((x) => fromOpenData(x.b));
}

const OUG = /^(?:oug|ordonant[a-z]*(?: de urgenta)?(?: a guvernului)?) (?:nr )?(\d{1,3})(?: (?:din )?(\d{4}))?$/;

/** Ordonanțele analizate de noi, după număr („OUG 53/2026”) sau cu toate cuvintele căutate în titlu; cel mult trei. */
export function matchOrdinances(list: Ordinance[], q: string): { hits: Ordinance[]; exact: boolean } {
  const number = words(q).join(' ').match(OUG);
  const wanted = titleWords(q);
  const fits = (o: Ordinance) =>
    number ? o.n === Number(number[1]) && (!number[2] || o.year === Number(number[2])) : wanted.length > 0 && hitsIn(wanted, `${o.title} ${o.official}`) === wanted.length;
  return { hits: list.filter(fits).slice(0, 3), exact: Boolean(number) };
}

/** Câte proiecte cerem serverului de căutare. */
export const MAX_BILLS = 30;

export type Found = {
  bills: BillHit[];
  press: PressHit[];
  /** Căutarea era o adresă: site-ul ei și proiectele la care duce (poate niciunul). */
  link: LinkMatch | null;
  /** Căutarea era doar numărul unui proiect („L180/2026”), pe care îl avem sau nu. */
  number: 'found' | 'missing' | null;
  /** Serverul de căutare n-a răspuns: rezultatele sunt doar din titluri. */
  partial: boolean;
};

/** Proiectele și presa pentru o căutare. Un număr sau o adresă duc exact la proiectul lor, fără serverul de căutare. */
export async function searchSite(q: string, signal: AbortSignal): Promise<Found> {
  const none: Found = { bills: [], press: [], link: null, number: null, partial: false };
  const index = isLink(q) || /\d/.test(q) ? await loadIdIndex() : null;
  const link = index && billsFromLink(q, index);
  const number = index && !link ? billsByNumber(q, index) : null;
  const slugs = (link ?? number)?.slugs.slice(0, 8) ?? [];
  const exact = await Promise.all(slugs.map((slug) => openBill(slug, signal, link?.host)));
  // „530/2026”: întâi PL-x 530/2026, apoi PL-x 664/2026, care are numărul L530/2026 la Senat.
  const own = (b: BillHit) => Number(b.id.replace(/^\D+/, '') === q.replace(/^\D+|\s/g, ''));
  if (number?.bare) exact.sort((a, b) => own(b) - own(a));
  if (link) return { ...none, bills: exact, link };
  if (number && !number.bare) return { ...none, bills: exact, number: exact.length ? 'found' : 'missing' };
  try {
    const body = await askApi(q, signal);
    // La „530/2026” rămân, lângă proiectele cu numărul acesta, doar cele care se referă la actul cu același număr.
    const rest = body.results.filter((b) => !exact.some((x) => x.slug === b.slug) && (!number || b.why));
    return { ...none, bills: [...exact, ...rest], press: body.presa ?? [], number: exact.length ? 'found' : null };
  } catch (err) {
    if (signal.aborted) throw err;
    const r = await fetch('/date/proiecte.json', { signal });
    if (!r.ok && !exact.length) throw err;
    const all = r.ok ? ((await r.json()) as { bills: OpenBill[] }).bills : [];
    return { ...none, bills: exact.length ? exact : searchTitles(all, q), number: exact.length ? 'found' : null, partial: true };
  }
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
