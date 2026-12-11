// Trimiterile la acte și la proiecte dintr-un text oarecare de pe site („Legea nr. 180/2026”, „OUG 57/2019”, „Codul
// penal”, „Decizia Curții Constituționale nr. 390/2021”, „Pl-x 530/2026”, „B563/2026”), cu pozițiile lor, ca să devină
// legături. Legăm doar ce știm sigur că are pagină: actele din data/acte-links.json (scris de scripts/acte-links.mjs din
// biblioteca destraja.ro/acte), proiectele din indexul numerelor (src/lib/link-maps.ts). Restul rămâne text: fără 404.
// Fără importuri de Node: rulează la build, în componentele client și în scriptul care adună trimiterile.

import { CODES, HEADS, NUMBER, actKey, cedillas, type ActKind } from './acts';
import { normalizeId } from './bill-ids';

/** Felurile de acte pe care le recunoaștem în text; cheia lor e `<fel>-<număr>-<an>` (`lege-180-2026`). */
export type CiteKind = ActKind | 'decizie-ccr';

export interface Found {
  start: number;
  end: number;
  type: 'act' | 'bill';
  /** Act: `lege-180-2026`, `decizie-ccr-390-2021`, `constitutia-1991`. Proiect: cheia normalizeId (`plx5302026`, `b5632026`). */
  key: string;
}

/** Ce putem lega: cheia actului → slug-ul din bibliotecă; cheia proiectului → adresa paginii lui. */
export interface LinkMaps {
  acts: Record<string, string>;
  bills: Record<string, string>;
}

export interface LinkSpan extends Found {
  href: string;
}

export const EMPTY_MAPS: LinkMaps = { acts: {}, bills: {} };

// Între „Legea” și număr poate sta numele, la genitiv și cu literă mică („Legea educației naționale nr. 1/2011”), dar nu
// un verb sau o prepoziție: „Legea a fost publicată în … nr. 5/2026” nu e Legea nr. 5/2026.
const MID_STOP = '(?:a|al|ale|ai|fost|este|era|va|vor|fi|au|prin|în|in|din|cu|la|de|pe|și|si|sau|care|după|dupa|iar|nu|se|mai|nr|art|alin|lit|pct)';
const MID = `(?<mid>(?:\\s+(?!${MID_STOP}(?![\\p{L}\\d]))\\p{Ll}[^\\s\\d,;:()„”"]*){0,5}?)`;
// Fără steagul „i”: cu el, \p{Ll} prinde și majusculele. Doar inițialele cuvintelor pot fi mici („legea”, „ordonanța de
// urgență a guvernului”); „nr.” poate fi „Nr.”. Fișele Camerei scriu fără diacritice și fără articol („promulgata prin
// Decret nr. 733/2026”, „Lege nr. 180/2026”): diacriticele devin opționale, iar formele fără articol se adaugă.
const anyCase = (re: string) => re.replace(/(?<![\\\p{L}])(\p{Lu})/gu, (c) => `[${c}${c.toLowerCase()}]`);
const FOLD: Record<string, string> = { ț: '[țt]', ș: '[șs]', ă: '[ăa]', â: '[âa]', î: '[îi]' };
const loose = (re: string) => anyCase(re).replace(/[țșăâî]/g, (c) => FOLD[c]);
const FREE_HEADS: [string, ActKind][] = [
  ...HEADS,
  ['Ordonanță\\s+de\\s+urgență(?:\\s+a\\s+Guvernului(?:\\s+României)?)?', 'oug'],
  ['Ordonanță(?:\\s+a)?\\s+Guvernului(?:\\s+României)?', 'og'],
  ['Hotărâre(?:\\s+a)?\\s+Guvernului(?:\\s+României)?', 'hg'],
  ['Decret(?:ului|ul)?-Lege', 'decret-lege'],
  ['Decret', 'decret'],
  ['Lege', 'lege'],
];
const HEAD_TESTS = FREE_HEADS.map(([h, kind]) => [new RegExp(`^(?:${loose(h)})$`, 'u'), kind] as const);
const HEAD_RE = FREE_HEADS.map(([h]) => `(?:${loose(h)})`).join('|');
const NUMBER_ANY = NUMBER.replace(/nr\\\./g, '[Nn]r\\.');
const CCR = loose('Decizi(?:a|ei)\\s+(?:Curții\\s+Constituționale(?:\\s+a\\s+României)?|CCR)');
// Nici după cratimă: „Decretul-Lege nr. 118/1990” nu conține o „Lege nr. 118/1990”.
const ACT = new RegExp(`(?<![\\p{L}\\d-])(?:(?<ccr>${CCR})|(?<head>${HEAD_RE})${MID})\\s+${NUMBER_ANY}`, 'gu');
// „Decizia nr. 390/2021 a Curții Constituționale”: numărul înaintea instanței.
const CCR_AFTER = /(?<![\p{L}\d])Decizi(?:a|ei)\s+nr\.?\s*(?<nr>\d{1,4})\s*\/\s*(?<year>\d{4})\s+a\s+(?:Cur[țt]ii\s+Constitu[țt]ionale|CCR)(?![\p{L}])/gu;
const ABBR = /(?<![\p{L}\d.])(?<abbr>OUG|O\.U\.G\.|OG|O\.G\.|HG|H\.G\.)\s*(?:nr\.?\s*)?(?<nr>\d{1,4})\s*\/\s*(?<year>\d{4})(?!\d)/gu;
const ABBR_KIND: Record<string, ActKind> = { OUG: 'oug', 'O.U.G.': 'oug', OG: 'og', 'O.G.': 'og', HG: 'hg', 'H.G.': 'hg' };
// Constituția, cu majusculă: „contrar Constituției”, „Constituția României”.
const CONSTITUTION = /(?<![\p{L}])Constituți(?:a|ei|e)(?:\s+României)?(?![\p{L}])/gu;
export const CONSTITUTION_KEY = 'constitutia-1991';

// PL-x de la Cameră (cu orice fel de cratimă, „nr.” opțional), B, L și BP de la Senat; data înregistrării de la Senat
// („L630/22.12.2025”) nu face parte din cheie.
const BILL = /(?<![\p{L}\d-])(?:P[Ll]\s?[-‐‑–]?\s?[xX]\s*(?:nr\.?\s*)?|BP|B|L)(?<n>\d{1,5})\s*\/\s*(?:\d{1,2}\.\d{1,2}\.)?(?<y>\d{4})(?!\d)/gu;

function headKind(head: string): ActKind {
  for (const [re, kind] of HEAD_TESTS) if (re.test(head)) return kind;
  return 'lege';
}

const okYear = (y: number) => y >= 1860 && y <= 2100;

/** Toate trimiterile la acte și la proiecte din text, rezolvate sau nu, fără suprapuneri, în ordine. */
export function findCites(raw: string): Found[] {
  if (!raw) return [];
  const text = cedillas(raw);
  const out: Found[] = [];
  const push = (f: Found) => out.push(f);
  if (/\d/.test(text)) {
    for (const m of text.matchAll(ACT)) {
      const g = m.groups!;
      const kind: CiteKind = g.ccr ? 'decizie-ccr' : headKind(g.head);
      const number = Number(g.nr ?? g.bare);
      const year = Number(g.year);
      if (!number || !okYear(year)) continue;
      push({ start: m.index!, end: m.index! + m[0].length, type: 'act', key: `${kind}-${number}-${year}` });
    }
    for (const m of text.matchAll(CCR_AFTER)) {
      const year = Number(m.groups!.year);
      if (okYear(year)) push({ start: m.index!, end: m.index! + m[0].length, type: 'act', key: `decizie-ccr-${Number(m.groups!.nr)}-${year}` });
    }
    for (const m of text.matchAll(ABBR)) {
      const g = m.groups!;
      if (okYear(+g.year)) push({ start: m.index!, end: m.index! + m[0].length, type: 'act', key: actKey(ABBR_KIND[g.abbr], +g.nr, +g.year) });
    }
    for (const m of text.matchAll(BILL)) {
      push({ start: m.index!, end: m.index! + m[0].length, type: 'bill', key: normalizeId(m[0]) });
    }
  }
  for (const c of CODES) {
    const re = new RegExp(c.match.source, 'giu');
    for (const m of text.matchAll(re)) {
      const end = m.index! + m[0].length;
      // „Codul penal din 1968”, „Codul penal anterior”, „vechiul Cod civil”: alt cod decât cel în vigoare.
      const year = text.slice(end, end + 20).match(/^\s+din\s+(?:anul\s+)?(\d{4})/u)?.[1];
      if ((year && Number(year) !== c.year) || /^\s+(?:anterior|vechi|abrogat)/iu.test(text.slice(end, end + 12))) continue;
      if (/(?:vechiul|fostul|vechiului|fostului|anteriorul)\s+$/iu.test(text.slice(Math.max(0, m.index! - 14), m.index!))) continue;
      push({ start: m.index!, end, type: 'act', key: actKey(c.kind, c.number, c.year) });
    }
  }
  for (const m of text.matchAll(CONSTITUTION)) {
    const end = m.index! + m[0].length;
    // „Constituția din 1965”, „Constituția Republicii Moldova”: nu e cea în vigoare.
    const year = text.slice(end, end + 20).match(/^\s+din\s+(?:anul\s+)?(\d{4})/u)?.[1];
    if ((year && year !== '1991' && year !== '2003') || /^\s+(?:Republicii|Uniunii|Statelor|Franței|Germaniei|Italiei|Spaniei)/u.test(text.slice(end, end + 14))) continue;
    push({ start: m.index!, end, type: 'act', key: CONSTITUTION_KEY });
  }

  // Prima trimitere câștigă; la același început, cea mai lungă („Decizia Curții Constituționale nr. 3/2020” înaintea
  // oricărei bucăți din ea).
  out.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: Found[] = [];
  for (const f of out) {
    const last = kept[kept.length - 1];
    if (last && f.start < last.end) continue;
    // „Legea nr. 286/2009 privind Codul penal”: codul e același act, legat deja chiar înainte.
    if (last && last.key === f.key && f.start - last.end < 60) continue;
    kept.push(f);
  }
  return kept;
}

/**
 * Trimiterile care au pagină: actele din bibliotecă și proiectele cu pagină pe site. `self` sunt adresele paginii pe
 * care stă textul (un proiect nu trimite la el însuși).
 */
export function linkSpans(text: string | null | undefined, maps: LinkMaps, self: readonly string[] = []): LinkSpan[] {
  if (!text) return [];
  const out: LinkSpan[] = [];
  for (const f of findCites(text)) {
    let href: string | undefined;
    if (f.type === 'act') {
      const slug = Object.hasOwn(maps.acts, f.key) ? maps.acts[f.key] : undefined;
      if (slug) href = `/acte/${slug}`;
    } else if (Object.hasOwn(maps.bills, f.key)) href = maps.bills[f.key];
    if (href && !self.includes(href)) out.push({ ...f, href });
  }
  return out;
}

/** Textul tăiat în bucăți: șiruri simple și legături. */
export function splitLinks(text: string, maps: LinkMaps, self: readonly string[] = []): (string | (LinkSpan & { text: string }))[] {
  const spans = linkSpans(text, maps, self);
  if (!spans.length) return [text];
  const out: (string | (LinkSpan & { text: string }))[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.start > at) out.push(text.slice(at, s.start));
    out.push({ ...s, text: text.slice(s.start, s.end) });
    at = s.end;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

/** Doar intrările de care au nevoie textele date (pentru componentele client: nu trimitem tot indexul în pagină). */
export function pickMaps(maps: LinkMaps, texts: Iterable<string | null | undefined>): LinkMaps {
  const out: LinkMaps = { acts: {}, bills: {} };
  for (const t of texts) {
    if (!t) continue;
    for (const f of findCites(t)) {
      if (f.type === 'act' && Object.hasOwn(maps.acts, f.key)) out.acts[f.key] = maps.acts[f.key];
      if (f.type === 'bill' && Object.hasOwn(maps.bills, f.key)) out.bills[f.key] = maps.bills[f.key];
    }
  }
  return out;
}

/** Adresele pe care le are un proiect pe site, ca să nu trimită la el însuși. */
export const selfHrefs = (slug: string | null | undefined): string[] => (slug ? [`/camera/${slug}`, `/legi/${slug}`] : []);
