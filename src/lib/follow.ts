// „Urmărește acest proiect”, fără cont: lista stă în localStorage-ul cititorului, iar ce s-a schimbat se află comparând ce
// a văzut ultima dată (instantaneul) cu /urmarite/stare.json, scris la build (src/lib/follow-data.ts). Aici e partea pură,
// aceeași în browser și la build: id-urile pașilor oficiali, instantaneul, ce socotim schimbare, lista salvată, linkul de
// rezervă (/urmarite#p=…) și evenimentul de calendar (.ics). Fără importuri de cod, ca testul (scripts/lib/follow.test.mjs)
// să-l încarce direct în node. Designul: recenzia lui Neon și Sol (14 decembrie 2026).
//
// Ce e „nou” ține doar de procedură: stadiul, pașii oficiali din fișe și termenele. Scorul și presa nu intră: o analiză
// refăcută sau o potrivire nouă în presă ar aprinde „schimbări” la toate proiectele deodată.

/** Versiunea id-urilor și a instantaneului; un instantaneu din altă versiune nu se compară la pași (vezi detectChanges). */
export const FOLLOW_VERSION = 1;
export const FOLLOW_KEY = 'lastraja-urmarite';
/** Câți pași oficiali recenți are fiecare proiect în stare.json și cât de vechi pot fi (zile); restul doar se numără. */
export const EVENTS_KEPT = 5;
export const EVENTS_DAYS = 60;
/** Cât încape în linkul de rezervă; o listă mai lungă nu e a unui cititor. */
export const MAX_FOLLOWED = 300;

export type FollowChamber = 'senat' | 'camera';
export type FollowDeadlineType = 'public_consultation' | 'amendments' | 'committee_report' | 'plenary_scheduled';

export interface FollowDeadline {
  type: FollowDeadlineType;
  chamber: FollowChamber;
  /** YYYY-MM-DD */
  date: string;
}

export interface FollowEvent {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  text: string;
}

/** Un proiect în stare.json: doar ce arată /urmarite. */
export interface FollowEntry {
  id: string;
  /** Pagina proiectului pe site (/legi/…, /camera/…). */
  url: string;
  title: string;
  risk: 'red' | 'yellow' | 'green' | null;
  phase: string;
  chamber: FollowChamber | null;
  status: string;
  deadlines: FollowDeadline[];
  /** Cei mai noi pași oficiali (cel mult EVENTS_KEPT, din ultimele EVENTS_DAYS zile), cei mai noi întâi. */
  events: FollowEvent[];
  /** Câți pași oficiali are proiectul în total și data celui mai nou. */
  n: number;
  last: string | null;
}

export interface FollowManifest {
  v: number;
  built_at: string;
  bills: Record<string, FollowEntry>;
}

/**
 * Fișierul /urmarite/stare.json, mai mic decât intrările întregi (sunt ~2.700 de proiecte cu pagină, cele mai multe la
 * Camera, din anii trecuți): chei scurte, stadiul (faza, camera, textul) ca indice într-o listă comună, adresa lipsă când
 * e pagina obișnuită de la Cameră (/camera/<slug>), ca în /uitate/proiecte.json, și ziua fiecărui pas citită din id.
 */
export interface FollowFile {
  v: number;
  built_at: string;
  /** [faza, camera sau "", stadiul] */
  stages: [string, string, string][];
  bills: Record<
    string,
    {
      i: string;
      t: string;
      h?: string;
      r?: 'red' | 'yellow' | 'green';
      s: number;
      d?: [FollowDeadlineType, FollowChamber, string][];
      /** [id, text] */
      e?: [string, string][];
      n: number;
      l?: string;
    }
  >;
}

/** Ziua unui pas, din id-ul lui (s20261127-aviz-1 → 2026-11-27). */
export const eventDate = (id: string) => id.replace(/^[a-z]+(\d{4})(\d{2})(\d{2})-.*$/, '$1-$2-$3');

export function packManifest(m: FollowManifest): FollowFile {
  const stages: FollowFile['stages'] = [];
  const at = new Map<string, number>();
  const bills: FollowFile['bills'] = {};
  for (const [slug, b] of Object.entries(m.bills)) {
    const stage: [string, string, string] = [b.phase, b.chamber ?? '', b.status];
    const key = stage.join('\u0000');
    if (!at.has(key)) at.set(key, stages.push(stage) - 1);
    bills[slug] = {
      i: b.id,
      t: b.title,
      ...(b.url === `/camera/${slug}` ? {} : { h: b.url }),
      ...(b.risk ? { r: b.risk } : {}),
      s: at.get(key)!,
      ...(b.deadlines.length ? { d: b.deadlines.map((d): [FollowDeadlineType, FollowChamber, string] => [d.type, d.chamber, d.date]) } : {}),
      ...(b.events.length ? { e: b.events.map((e): [string, string] => [e.id, e.text]) } : {}),
      n: b.n,
      ...(b.last ? { l: b.last } : {}),
    };
  }
  return { v: m.v, built_at: m.built_at, stages, bills };
}

export function unpackManifest(f: FollowFile): FollowManifest {
  const bills: FollowManifest['bills'] = {};
  for (const [slug, b] of Object.entries(f.bills)) {
    const [phase, chamber, status] = f.stages[b.s] ?? ['', '', ''];
    bills[slug] = {
      id: b.i,
      url: b.h ?? `/camera/${slug}`,
      title: b.t,
      risk: b.r ?? null,
      phase,
      chamber: chamber === 'senat' || chamber === 'camera' ? chamber : null,
      status,
      deadlines: (b.d ?? []).map(([type, chamber, date]) => ({ type, chamber, date })),
      events: (b.e ?? []).map(([id, text]) => ({ id, date: eventDate(id), text })),
      n: b.n,
      last: b.l ?? null,
    };
  }
  return { v: f.v, built_at: f.built_at, bills };
}

/** Ce a văzut cititorul ultima dată, scris la „Urmărește” și la „Marchează ca văzut”. */
export interface Snapshot {
  v: number;
  /** Ziua în care a văzut (YYYY-MM-DD). */
  at: string;
  phase: string;
  chamber: FollowChamber | null;
  status: string;
  deadlines: FollowDeadline[];
  /** Id-urile pașilor recenți, ca să-i recunoaștem pe cei noi, și câți pași avea în total. */
  ids: string[];
  n: number;
}

export interface FollowedItem {
  slug: string;
  /** YYYY-MM-DD */
  followedAt: string;
  /** null: încă fără instantaneu (adăugat din linkul de rezervă sau starea nu s-a putut încărca la „Urmărește”). */
  seen: Snapshot | null;
}

export interface FollowList {
  v: 1;
  items: FollowedItem[];
}

// ─── Pașii oficiali și id-urile lor ──────────────────────────────────────────────────────────────────────────────

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Felul pasului, din începutul rândului oficial (fără diacritice). Ordinea contează: prima potrivire câștigă.
const STEP_TYPES: [string, RegExp][] = [
  ['initiatori', /lista? (de )?initiatori|listei de initiatori/],
  ['retras', /retras de (catre )?initiator|retragerea initiativei|solicita retragerea|aproba retragerea/],
  ['inregistrat', /^inregistrat/],
  ['birou', /^prezentare in birou|^biroul permanent/],
  ['cerere-aviz', /^(trimis|solicitare|solicitarea) (pentru )?(aviz|punct de vedere|informare|fisa)/],
  ['aviz', /^primire (aviz|punct de vedere|hotarare)/],
  ['trimis-raport', /^trimis pentru (raport|un)/],
  ['raport', /raport/],
  ['ordine-zi', /ordinea de zi/],
  ['termen', /^termen|prelungire termen/],
  ['dezbatere', /^dezbatere/],
  ['ccr', /constitutional/],
  ['reexaminare', /reexamin/],
  ['promulgare', /promulga|presedinte/],
  ['lege', /devine legea|legea nr/],
  ['secretar', /secretar/],
  ['vot', /adoptat|respins|vot final|aproba/],
  ['trimis', /^(inaintat|trimis|transmis|primit de la)/],
];

/** Felul unui pas din fișa oficială („aviz”, „raport”, „vot”…): partea stabilă a id-ului. */
export function stepType(action: string): string {
  const p = fold(action);
  return STEP_TYPES.find(([, re]) => re.test(p))?.[0] ?? 'alt';
}

/**
 * Id-ul fiecărui pas: sursa (s = fișa Senatului, c = fișa Camerei), ziua, felul și al câtelea pas de același fel din
 * aceeași zi și sursă. Nu din textul rândului (fișele își mai schimbă formularea, iar cititorul nostru și-a schimbat-o
 * pe 23 noiembrie 2026) și nu din locul în listă: ordinea fișei contează doar între pașii de același fel din aceeași zi.
 * `steps` vin în ordinea din fișă, cu data YYYY-MM-DD.
 */
export function stepIds(steps: { date: string; action: string }[], source: 's' | 'c'): string[] {
  const seen = new Map<string, number>();
  return steps.map((s) => {
    const key = `${source}${s.date.replace(/-/g, '')}-${stepType(s.action)}`;
    const k = (seen.get(key) ?? 0) + 1;
    seen.set(key, k);
    return `${key}-${k}`;
  });
}

// ─── Instantaneul și schimbările ─────────────────────────────────────────────────────────────────────────────────

export function snapshotOf(entry: FollowEntry, at: string): Snapshot {
  return {
    v: FOLLOW_VERSION,
    at,
    phase: entry.phase,
    chamber: entry.chamber,
    status: entry.status,
    deadlines: entry.deadlines.map(({ type, chamber, date }) => ({ type, chamber, date })),
    ids: entry.events.map((e) => e.id),
    n: entry.n,
  };
}

export interface DeadlineChange {
  kind: 'new' | 'moved';
  deadline: FollowDeadline;
  /** Data de dinainte, la un termen mutat. */
  from?: string;
}

export interface Changes {
  /** Stadiul de atunci și cel de acum, dacă s-a schimbat faza sau camera. */
  stage: { from: string; to: string } | null;
  /** Pașii noi pe care îi putem arăta (cei din stare.json), cei mai noi întâi. */
  events: FollowEvent[];
  /** Pași noi mai vechi decât cei din stare.json: doar numărul lor. */
  more: number;
  deadlines: DeadlineChange[];
  any: boolean;
}

const deadlineKey = (d: Pick<FollowDeadline, 'type' | 'chamber'>) => `${d.type}:${d.chamber}`;

/** Termenele de azi încolo; cele trecute nu mai sunt „următoarele”. */
export const upcoming = (deadlines: FollowDeadline[], today: string) => deadlines.filter((d) => d.date >= today).sort((a, b) => a.date.localeCompare(b.date));

/**
 * Ce s-a schimbat de la instantaneu: faza sau camera (nu și formularea stadiului, care ține de codul nostru), pașii oficiali
 * cu id nou și termenele noi sau mutate. Un pas e nou dacă id-ul lui nu era printre cei văzuți; cei văzuți atunci erau
 * cei mai noi pași, iar pașii noi îi împing pe cei vechi afară, deci un pas vechi nu poate reapărea ca nou. Pașii noi
 * prea vechi ca să mai fie în stare.json (cititorul a lipsit mult) se numără din diferența totalurilor. Un termen e nou
 * dacă nu-l aveam (sau cel de atunci a trecut: o ședință nouă, un termen nou de amendamente) și mutat dacă avea altă dată.
 */
export function detectChanges(seen: Snapshot, now: FollowEntry, today: string): Changes {
  const stage = seen.phase !== now.phase || seen.chamber !== now.chamber ? { from: seen.status, to: now.status } : null;
  let events: FollowEvent[] = [];
  let more = 0;
  if (seen.v === FOLLOW_VERSION) {
    const known = new Set(seen.ids);
    events = now.events.filter((e) => !known.has(e.id));
    more = Math.max(0, now.n - seen.n - events.length);
  }
  const before = new Map(seen.deadlines.map((d) => [deadlineKey(d), d]));
  const deadlines: DeadlineChange[] = [];
  for (const d of upcoming(now.deadlines, today)) {
    const prev = before.get(deadlineKey(d));
    if (!prev || (prev.date !== d.date && prev.date < today)) deadlines.push({ kind: 'new', deadline: d });
    else if (prev.date !== d.date) deadlines.push({ kind: 'moved', deadline: d, from: prev.date });
  }
  return { stage, events, more, deadlines, any: Boolean(stage) || events.length + more > 0 || deadlines.length > 0 };
}

// ─── Lista salvată ───────────────────────────────────────────────────────────────────────────────────────────────

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const isSlug = (s: unknown): s is string => typeof s === 'string' && s.length <= 40 && SLUG.test(s);
const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

function validSnapshot(s: unknown): Snapshot | null {
  const x = s as Snapshot | null;
  if (!x || typeof x !== 'object' || typeof x.v !== 'number' || !isDay(x.at) || typeof x.phase !== 'string' || typeof x.status !== 'string') return null;
  if (!Array.isArray(x.deadlines) || !Array.isArray(x.ids) || typeof x.n !== 'number') return null;
  return {
    v: x.v,
    at: x.at,
    phase: x.phase,
    chamber: x.chamber === 'senat' || x.chamber === 'camera' ? x.chamber : null,
    status: x.status,
    deadlines: x.deadlines.filter((d) => d && typeof d.type === 'string' && (d.chamber === 'senat' || d.chamber === 'camera') && isDay(d.date)),
    ids: x.ids.filter((i) => typeof i === 'string'),
    n: x.n,
  };
}

/** Lista din localStorage; orice nu se poate citi se lasă deoparte, fără să strice restul. */
export function parseList(raw: string | null): FollowList {
  let data: unknown = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }
  const items: FollowedItem[] = [];
  const done = new Set<string>();
  const stored = (data as { items?: unknown } | null)?.items;
  for (const it of Array.isArray(stored) ? stored : []) {
    const x = it as FollowedItem;
    if (!x || !isSlug(x.slug) || done.has(x.slug)) continue;
    done.add(x.slug);
    items.push({ slug: x.slug, followedAt: isDay(x.followedAt) ? x.followedAt : '1970-01-01', seen: validSnapshot(x.seen) });
  }
  return { v: 1, items: items.slice(0, MAX_FOLLOWED) };
}

export const EMPTY_LIST: FollowList = { v: 1, items: [] };

export function addFollow(list: FollowList, slug: string, at: string, seen: Snapshot | null): FollowList {
  if (list.items.some((i) => i.slug === slug)) return list;
  return { v: 1, items: [{ slug, followedAt: at, seen }, ...list.items].slice(0, MAX_FOLLOWED) };
}

export function removeFollow(list: FollowList, slug: string): FollowList {
  return { v: 1, items: list.items.filter((i) => i.slug !== slug) };
}

/** Instantaneul nou pentru proiectele date (doar la cererea cititorului sau pentru cele încă nevăzute). */
export function markSeen(list: FollowList, seen: Record<string, Snapshot>): FollowList {
  return { v: 1, items: list.items.map((i) => (seen[i.slug] ? { ...i, seen: seen[i.slug] } : i)) };
}

// ─── Linkul de rezervă: /urmarite#p=b632-2026,plx-530-2026 ───────────────────────────────────────────────────────

/** Partea de după # (nu ajunge la server): doar slug-urile, în ordinea listei. */
export const listHash = (slugs: string[]) => `#p=${slugs.join(',')}`;

/** Slug-urile din #p=…, fără dubluri și fără ce nu arată a slug; null dacă adresa n-are listă. */
export function parseHash(hash: string): string[] | null {
  const m = /(?:^#|&)p=([^&]*)/.exec(hash);
  if (!m) return null;
  let value = m[1];
  try {
    value = decodeURIComponent(value);
  } catch {
    // Rămâne textul brut; slug-urile n-au caractere codate.
  }
  return [...new Set(value.split(',').map((s) => s.trim().toLowerCase()).filter(isSlug))].slice(0, MAX_FOLLOWED);
}

/** Adaugă proiectele din link la lista existentă, fără să schimbe nimic la cele deja urmărite. */
export function mergeSlugs(list: FollowList, slugs: string[], at: string): { list: FollowList; added: string[] } {
  const have = new Set(list.items.map((i) => i.slug));
  const added = slugs.filter((s) => !have.has(s));
  const items = [...list.items, ...added.map((slug) => ({ slug, followedAt: at, seen: null }))].slice(0, MAX_FOLLOWED);
  return { list: { v: 1, items }, added: added.filter((s) => items.some((i) => i.slug === s)) };
}

// ─── Termenele pe înțeles și în calendar ─────────────────────────────────────────────────────────────────────────

const AT: Record<FollowChamber, string> = { senat: 'la Senat', camera: 'la Camera Deputaților' };

/**
 * Ce înseamnă un termen, pentru /urmarite și pentru calendar. O ședință e doar „pe ordinea de zi publicată”: ordinea de zi
 * se schimbă des, deci nu spunem că proiectul se dezbate sau se votează atunci.
 */
export function deadlineText(d: Pick<FollowDeadline, 'type' | 'chamber'>): { title: string; note: string; short: string } {
  switch (d.type) {
    case 'public_consultation':
      return {
        title: `Ultima zi a consultării publice ${AT[d.chamber]}`,
        note: 'Până atunci, inclusiv, poți trimite o opinie prin formularul oficial.',
        short: 'consultare',
      };
    case 'amendments':
      return { title: `Termenul pentru amendamente ${AT[d.chamber]}`, note: 'Amendamentele le depun deputații.', short: 'amendamente' };
    case 'committee_report':
      return { title: `Termenul raportului comisiei ${AT[d.chamber]}`, note: 'Comisia poate cere prelungirea termenului.', short: 'raport' };
    case 'plenary_scheduled':
      return {
        title: `Pe ordinea de zi publicată a plenului ${d.chamber === 'senat' ? 'Senatului' : 'Camerei Deputaților'}`,
        note: 'Ordinea de zi se poate schimba.',
        short: 'plen',
      };
  }
}

// Textul din .ics: \ ; , și rândurile noi se scriu cu \ (RFC 5545, 3.3.11).
const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Rândurile mai lungi de 75 de octeți se rup, iar continuarea începe cu un spațiu (RFC 5545, 3.1); nu rupem un caracter. */
function fold75(line: string): string {
  const enc = new TextEncoder();
  const parts: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const max = parts.length ? 74 : 75;
    if (bytes + n > max) {
      parts.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

const icsDay = (iso: string) => iso.replace(/-/g, '');
const nextDay = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);

/**
 * Un singur eveniment de o zi întreagă pentru un termen, făcut în browser. UID-ul e același pentru același proiect și
 * același fel de termen, ca un calendar care îl primește din nou (cu data mutată) să-l poată înlocui; descărcat o dată,
 * evenimentul nu se mai actualizează singur.
 */
export function deadlineIcs(input: { slug: string; billId: string; title: string; url: string; deadline: FollowDeadline; stamp: Date }): { filename: string; text: string } {
  const { slug, billId, title, url, deadline: d, stamp } = input;
  const t = deadlineText(d);
  const summary = d.type === 'plenary_scheduled' ? `${billId} e pe ordinea de zi publicată a plenului ${d.chamber === 'senat' ? 'Senatului' : 'Camerei'}` : `${t.title}: ${billId}`;
  const description = [title, t.note, 'Evenimentul descărcat nu se actualizează singur dacă data se schimbă. Verifică data pe destrajă.ro.', url].join('\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//destraja.ro//Proiecte urmarite//RO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${slug}-${d.type}-${d.chamber}@destraja.ro`,
    `DTSTAMP:${stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
    `DTSTART;VALUE=DATE:${icsDay(d.date)}`,
    `DTEND;VALUE=DATE:${icsDay(nextDay(d.date))}`,
    `SUMMARY:${icsText(summary)}`,
    `DESCRIPTION:${icsText(description)}`,
    `URL:${url}`,
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return { filename: `${slug}-${t.short}.ics`, text: `${lines.map(fold75).join('\r\n')}\r\n` };
}
