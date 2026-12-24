// Cazurile de pe /trimiteri, pe înțelesul tuturor: un nume de zi cu zi, o frază despre ce nu se potrivește, domeniul și
// categoria, plus dovada fiecăruia. Totul se socotește la build din data/trimiteri.json (getCases din trimiteri.ts);
// numele scrise de mână stau în trimiteri-topics.ts, iar ce folosește browserul, în trimiteri-list.ts.

import {
  dateLong,
  formatUnitId,
  overtakenText,
  shortCite,
  spanParts,
  supText,
  type RefPart,
  type TrimiteriData,
  type VerifiedBillRow,
  type VerifiedBrokenRow,
  type VerifiedConflictRow,
  type VerifiedCycleRow,
} from './trimiteri-shared';
import { flat, KINDS, type CaseProof, type CaseProofs, type CaseRow, type Quote, type Span } from './trimiteri-list';
import { BILL_NAMES, BILL_TEXTS, FIRST, LAWS, OTHER_TOPIC, OVERLAP_TEXTS, PLACE_NAMES, SOURCE_NAMES, TOPIC_WORDS } from './trimiteri-topics';

type Titles = Record<string, { n?: string | null } | null | undefined>;
type Rows = Pick<TrimiteriData, 'verified_rows'>;

const upperFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const year = (iso?: string) => (iso && /^\d{4}/.test(iso) ? iso.slice(0, 4) : '');

// ─── Domeniul și numele ───────────────────────────────────────────────────────────────────────────────────────────────

const LAW_TOPIC = new Map(Object.entries(LAWS).flatMap(([topic, laws]) => Object.keys(laws).map((slug) => [slug, topic] as const)));
const lawInfo = (slug: string) => LAWS[LAW_TOPIC.get(slug) ?? '']?.[slug];
/** Cuvintele scrise de mână pentru o lege („codul rutier circulație permis”), pentru căutare. */
const lawWords = (slug: string) => lawInfo(slug)?.join(' ') ?? '';

/** Domeniile, în ordinea de pe pagină; „Alte domenii” e mereu ultimul. */
export const TOPICS = [...Object.keys(LAWS), OTHER_TOPIC];
/** Domeniul legii; pentru una nouă, după cuvintele din titlul ei oficial, apoi din titlul proiectului. */
export function topicOf(slug: string, ...titles: (string | null | undefined)[]): string {
  const known = LAW_TOPIC.get(slug);
  if (known) return known;
  for (const title of titles) {
    const hit = title && TOPIC_WORDS.find(([re]) => re.test(title));
    if (hit) return hit[1];
  }
  return OTHER_TOPIC;
}

/** Cea mai lungă potrivire: „art-291/alin-3/lit-r”, apoi „art-291/alin-3”, apoi „art-291”. */
function byPlace(names: Record<string, string>, slug: string, unit: string): string | undefined {
  for (let u = unit; u; u = u.includes('/') ? u.slice(0, u.lastIndexOf('/')) : '') {
    const hit = names[`${slug}/${u}`];
    if (hit) return hit;
  }
  return undefined;
}

/** „privind alocația pentru susținerea familiei, republicată” → „Alocația pentru susținerea familiei”. */
function titleName(title: string | null | undefined): string | undefined {
  if (!title || !/^\p{L}/u.test(title)) return undefined;
  const t = title.replace(/^(privind|pentru|referitoare la)\s+/i, '').replace(/[…;(].*$/, '').split(', ')[0].trim();
  if (!t) return undefined;
  const words = t.split(' ');
  let out = '';
  for (const w of words) {
    if (`${out} ${w}`.length > 52) return `${upperFirst(out.trim())}…`;
    out += ` ${w}`;
  }
  return upperFirst(out.trim());
}

/** Numele de rezervă al unei legi: codurile rămân „Codul fiscal”, restul se numesc după ce reglementează. */
export function lawName(slug: string, cite: string, titles: Titles = {}): string {
  const short = shortCite(cite);
  if (/^Codul/.test(short)) return short;
  const about = lawInfo(slug)?.[0];
  return about ? upperFirst(about) : (titleName(titles[slug]?.n) ?? short);
}

// ─── Fraza ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const actWord = (cite: string) => (/^(Ordonanța|OUG|OG)/.test(cite) ? 'o ordonanță' : /^(Hotărârea|HG)/.test(cite) ? 'o hotărâre' : 'o lege');

export function brokenText(r: VerifiedBrokenRow): string {
  const law = shortCite(r.tc);
  if (r.cl === 'r') return `Trimite la ${law}. Între timp, ${r.rd ? shortCite(r.rd) : 'o lege nouă'} i-a luat locul.`;
  if (r.ch === 'repealed_act') return `Trimite la ${law}, care nu mai e în vigoare.`;
  const place = r.ss === r.ts ? formatUnitId(r.tu) : `${formatUnitId(r.tu)} din ${law}`;
  const gone = r.ch !== 'missing_unit' || r.bb;
  return `Trimite la ${place}, care ${gone ? (year(r.bo) ? `a dispărut în ${year(r.bo)}` : 'a dispărut') : 'nu există'}.`;
}

export function cycleText(r: VerifiedCycleRow): string {
  const last = r.ns[0]?.u.split('/').pop() ?? '';
  const n = supText(last.replace(/^[a-z]+-/, ''));
  if (last.startsWith('alin-')) return `Alineatul (${n}) trimite la el însuși.`;
  return last.startsWith('art-') ? `Articolul ${n} trimite la el însuși.` : 'Trimite la el însuși.';
}

export function billText(r: VerifiedBillRow): string {
  const own = BILL_TEXTS[r.id] ?? r.hl;
  if (own) return supText(own);
  const unit = formatUnitId(r.tu);
  const verb = /\bse abrogă/.test(r.q) ? 'Vrea să scoată' : 'Vrea să schimbe';
  const y = year(r.bo);
  /** „o lege scoasă din vigoare între timp de Legea nr. 360/2023” */
  const oldLaw = `${actWord(r.tc)} ${r.dp ? `scoasă din vigoare între timp${r.bb ? ` de ${shortCite(r.bb)}` : ''}` : 'care nu mai e în vigoare'}`;
  switch (r.ch) {
    case 'bill_amends_repealed_act':
      return `Schimbă ${oldLaw}.`;
    case 'bill_insert_collision':
      return r.dp ? `Adaugă ${unit}, dar o lege nouă a ocupat între timp numărul.` : `Adaugă ${unit}, dar numărul e deja ocupat.`;
    case 'bill_targets_missing_unit':
      return `${verb} ${unit}, care nu ${r.dp ? 'mai ' : ''}există.`;
    case 'bill_targets_repealed_unit':
      if (r.dp) return `${verb} ${unit}, ${/\/lit-[^/]+$|^anexa-/.test(r.tu) ? 'dispărută' : 'dispărut'} după depunerea proiectului.`;
      return `${verb} ${unit}, care a dispărut ${y ? `în ${y}` : 'din lege'}.`;
    case 'bill_introduces_broken_ref':
      return r.tu ? `Trimite la ${unit} din ${shortCite(r.tc)}, care ${r.dp ? 'a ieșit din vigoare între timp' : 'nu mai e în vigoare'}.` : `Trimite la ${oldLaw}.`;
  }
}

const COUNT = ['', 'Un proiect', 'Două proiecte', 'Trei proiecte', 'Patru proiecte', 'Cinci proiecte', 'Șase proiecte'];

export function overlapText(c: VerifiedConflictRow): string {
  const known = OVERLAP_TEXTS[c.id];
  if (known) return known;
  const n = COUNT[c.bills.length] ?? `${c.bills.length} proiecte`;
  if (c.conflict_kind === 'concurrent_repeal_vs_modify') return 'Un proiect scoate textul din lege, altul îl schimbă.';
  if (c.divergent_texts === false) return `${n} fac aceeași schimbare.`;
  return c.conflict_kind === 'concurrent_insert_collision' ? `${n} vor același număr nou, cu texte diferite.` : `${n} schimbă același text, fiecare altfel.`;
}

// ─── Lista ────────────────────────────────────────────────────────────────────────────────────────────────────────────

export function caseRows(data: Rows, titles: Titles = {}): CaseRow[] {
  const v = data.verified_rows;
  const title = (slug: string) => titles[slug]?.n;
  const rows: CaseRow[] = [
    ...v.broken.map((r) => ({
      id: r.id,
      kind: 'lege' as const,
      topic: topicOf(r.ss, title(r.ss)),
      name: byPlace(SOURCE_NAMES, r.ss, r.su) ?? lawName(r.ss, r.sc, titles),
      place: `${shortCite(r.sc)} · ${formatUnitId(r.su)}`,
      text: brokenText(r),
    })),
    ...v.cycles.map((r) => ({
      id: r.id,
      kind: 'lege' as const,
      topic: topicOf(r.ns[0].s, title(r.ns[0].s)),
      name: byPlace(SOURCE_NAMES, r.ns[0].s, r.ns[0].u) ?? lawName(r.ns[0].s, r.ns[0].c, titles),
      place: `${shortCite(r.ns[0].c)} · ${formatUnitId(r.ns[0].u)}`,
      text: cycleText(r),
    })),
    ...v.bills.map((r) => ({
      id: r.id,
      kind: r.dp ? ('depasit' as const) : ('proiect' as const),
      topic: topicOf(r.ts, title(r.ts), r.bt),
      name: BILL_NAMES[r.bs] ?? lawName(r.ts, r.tc, titles),
      place: r.wl ? r.bi : `${r.bi} · ${shortCite(r.tc)}`,
      text: billText(r),
    })),
    ...(v.conflicts ?? []).map((c) => ({
      id: c.id,
      kind: 'loc' as const,
      topic: topicOf(c.target_slug, title(c.target_slug)),
      name: byPlace(PLACE_NAMES, c.target_slug, c.target_unit) ?? lawName(c.target_slug, c.target_cite, titles),
      place: `${shortCite(c.target_cite)} · ${formatUnitId(c.target_unit)}`,
      text: overlapText(c),
    })),
  ];
  const picked = FIRST.flatMap((key) => rows.find((r) => r.id === caseIdAt(data, key)) ?? []);
  const rest = rows.filter((r) => !picked.includes(r)).sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  return [...picked, ...rest];
}

/** Legile din cazurile de azi care n-au nume și domeniu scrise de mână, cu numele și domeniul de rezervă. */
export function missingLaws({ verified_rows: v }: Rows, titles: Titles = {}) {
  const laws = new Map<string, { cite: string; bill?: string }>();
  for (const r of v.broken) laws.set(r.ss, { cite: r.sc });
  for (const r of v.cycles) laws.set(r.ns[0].s, { cite: r.ns[0].c });
  for (const r of v.bills) laws.set(r.ts, { cite: r.tc, bill: r.bt });
  for (const r of v.conflicts ?? []) laws.set(r.target_slug, { cite: r.target_cite });
  return [...laws]
    .filter(([slug]) => !LAW_TOPIC.has(slug))
    .map(([slug, { cite, bill }]) => ({ slug, cite, name: lawName(slug, cite, titles), topic: topicOf(slug, titles[slug]?.n, bill) }));
}

// ─── Unde e greșeala în citat ─────────────────────────────────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Cum scriu proiectele o prevedere: „art.”, „articolul”, „alineatele (1)”, „lit.j)”, „art. 96^2”. */
function unitRegexes(unit: string): string[] {
  return unit.split('/').flatMap((seg) => {
    const [, kind, num] = seg.match(/^(art|alin|lit|pct|anexa)-(.+)$/) ?? [];
    if (!kind) return [];
    // „art. I” e scris cu majuscule; altfel „articolul” ar trece drept „art. i”.
    const n = kind === 'art' && /^[ivxlcdm]+$/.test(num) ? `${num.toUpperCase()}(?!\\p{L})` : esc(num).replace('\\^', '\\s?\\^?\\s?');
    return [
      {
        art: `(?:[Aa]rt\\.?|[Aa]rticol(?:ul|ului|ele|elor)?)\\s*${n}(?![\\d^])`,
        alin: `(?:[Aa]lin\\.?|[Aa]lineat(?:ul|ului|ele|elor)?)\\s*\\(?${n}\\)`,
        lit: `(?:[Ll]it\\.?|[Ll]iter(?:a|ei|ele))\\s*${n}\\)`,
        pct: `(?:[Pp]ct\\.?|[Pp]unct(?:ul|ului)?)\\s*${n}(?!\\d)`,
        anexa: `[Aa]nex(?:a|ei)\\s*(?:nr\\.\\s*)?${n}`,
      }[kind]!,
    ];
  });
}

/** „Legea nr. 263/2010”, „nr.263 din 16 decembrie 2010”, „Legii nr.46/2008”: numărul legii, cu cuvântul dinainte. */
export function lawNumberSpan(text: string, cite: string): Span | null {
  const m = cite.match(/nr\. ([\d.]+)\/(\d{4})/);
  if (!m) return null;
  const n = esc(m[1]).replace(/\\\./g, '\\.?');
  const re = new RegExp(
    `(?:(?:Leg(?:ea|ii)|Ordonanț(?:a|ei)(?: de [Uu]rgență)?(?: a Guvernului)?|OUG|O\\.U\\.G\\.|Hotărâr(?:ea|ii) Guvernului)[^,;.–„]{0,28}?)?(?:nr\\.?\\s*)?(?<!\\d)${n}(?:\\s*\\/\\s*|\\s+din\\s+\\d+\\s+\\p{L}+\\s+)${m[2]}`,
    'u',
  );
  const hit = re.exec(text);
  return hit && [hit.index, hit.index + hit[0].length];
}

/** Trimiterea greșită din citatul unui proiect, sau null când bucata citată n-o cuprinde. */
export function billSpan(r: Pick<VerifiedBillRow, 'ch' | 'tu' | 'tc' | 'mk'>, quote: string): Span | null {
  if (r.mk) {
    const i = quote.indexOf(r.mk);
    return i < 0 ? null : [i, i + r.mk.length];
  }
  const q = flat(quote);
  // Pozițiile din textul fără indici (118^1) și din cel afișat (118¹) nu coincid; le găsim din nou în cel afișat.
  const back = (s: Span | null): Span | null => (s ? [supText(q.slice(0, s[0])).length, supText(q.slice(0, s[1])).length] : null);
  const law = lawNumberSpan(q, r.tc);
  if (!r.tu) return back(law);
  const res = unitRegexes(r.tu);
  let from = 0;
  const hits = res.map((re): Span | null => {
    const g = new RegExp(re, 'gu');
    g.lastIndex = from;
    const m = g.exec(q);
    if (m) from = m.index;
    return m && [m.index, m.index + m[0].length];
  });
  let last = hits.at(-1) ?? null;
  if (!last) {
    const m = new RegExp(res.at(-1) ?? '$^', 'u').exec(q);
    if (m) last = [m.index, m.index + m[0].length];
  }
  // „alineatele (1), (3), (4) se abrogă”: doar numărul din listă.
  if (!last) {
    const n = r.tu.match(/\/alin-([^/]+)$/);
    const i = n ? q.indexOf(`(${n[1]})`) : -1;
    if (n && i >= 0) return back([i, i + n[1].length + 2]);
  }
  if (!last) return back(hits.findLast(Boolean) ?? law);
  const out: Span = [...last];
  // „art. 24 alin. (2) lit. b)” se subliniază întreg, dacă părțile sunt lipite; la un număr ocupat, doar el.
  if (r.ch !== 'bill_insert_collision')
    for (let i = hits.length - 2; i >= 0; i--) {
      const h = hits[i];
      if (h && h[1] <= out[0] && out[0] - h[1] <= 4) out[0] = h[0];
      else break;
    }
  if (law && law[0] >= out[1] && law[0] - out[1] <= 6) out[1] = law[1];
  return back(out);
}

// ─── Dovada: ce arată panoul și pagina cu toate cazurile ──────────────────────────────────────────────────────────────

const STAGES: Record<string, string> = { raport: 'are raport de la comisie', retrimis: 'retrimis la comisie', '-': '', 'la Secretarul': '' };
/** Stadiul, fără prescurtările din fișa oficială („înregistrat la Senat pt. dezbatere”, „BP851/2026 · la Senat”). */
export const stageText = (s: string) => STAGES[s] ?? s.replace(/^.*· /, '').replace('pt.', 'pentru');

const clean = (s: string) => supText(s.replace(/\s+/g, ' ').trim());
const at = (text: string, needle: string): Span | null => {
  const i = needle ? text.indexOf(needle) : -1;
  return i < 0 ? null : [i, i + needle.length];
};

export function brokenProof(r: VerifiedBrokenRow): CaseProof {
  const text = clean(r.q);
  const whole = r.ch === 'repealed_act';
  const missing = r.ch === 'missing_unit';
  const law = shortCite(r.tc);
  const on = dateLong(r.bo);
  const notes: RefPart[][] = [];
  if (r.vn) notes.push(spanParts(r.vn, r.vnr));
  else if (r.cl === 'b') notes.push([`Cine citește ${formatUnitId(r.su)} și caută ${r.tu ? formatUnitId(r.tu) : law} ${whole ? 'găsește un text care nu se mai aplică' : 'nu mai găsește regula'}.`]);
  // Cine a scos textul, dacă nota nu spune deja.
  const by = r.bb && shortCite(r.bb).match(/[\d.]+\/\d{4}/)?.[0];
  if (r.bb && !(by && r.vn.includes(by))) notes.push([`${missing ? 'Textul a fost schimbat' : 'A ieșit din vigoare prin'} ${missing ? `de ${shortCite(r.bb)}` : shortCite(r.bb)}${on ? `, pe ${on}` : ''}.`]);
  if (r.ab && r.ib && !r.vn) notes.push([`Trimiterea a fost scrisă după aceea, de ${shortCite(r.ib)}${r.io ? `, pe ${dateLong(r.io)}` : ''}.`]);
  if (r.cl === 'r') notes.push([`Regula încă se aplică: ${r.rd ? shortCite(r.rd) : 'legea nouă'} spune unde duc acum trimiterile la textul vechi. Doar textul de aici a rămas neactualizat.`]);
  return {
    shape: whole ? 'tot' : missing && !r.bb ? 'lipsa' : 'gol',
    from: [shortCite(r.sc), formatUnitId(r.su)],
    to: [law, r.tu ? formatUnitId(r.tu) : ''],
    hole: missing && !r.bb ? 'nu există' : !whole && year(r.bo) ? `a dispărut în ${year(r.bo)}` : 'nu mai e în vigoare',
    quotes: [{ label: `Ce scrie în ${shortCite(r.sc)}, ${formatUnitId(r.su)}`, text, mark: at(text, clean(r.rw)) }],
    notes,
    links: [
      { label: `Citește ${formatUnitId(r.su)}`, href: actPath(r.ss, r.su), k: r.ks, main: true },
      { label: missing && r.tu ? `Vezi ce cuprinde ${formatUnitId(r.tu.split('/')[0])}` : `Vezi ${law}`, href: actPath(r.ts, missing ? r.tu?.split('/')[0] : r.tu), k: missing ? undefined : r.kt },
    ],
    words: [r.sc, r.tc, r.q, r.vn, r.bb, r.rd].join(' '),
    own: lawWords(r.ss),
  };
}

export function cycleProof(r: VerifiedCycleRow): CaseProof {
  const n = r.ns[0];
  const e = r.es[0];
  const text = clean(e?.s || n.tx);
  const own = clean(e?.r ?? '');
  const i = own ? text.lastIndexOf(own) : -1;
  return {
    shape: 'sine',
    from: [shortCite(n.c), formatUnitId(n.u)],
    to: [shortCite(n.c), formatUnitId(n.u)],
    hole: 'Trimiterea se întoarce la propriul text.',
    quotes: [{ label: `Ce scrie în ${shortCite(n.c)}, ${formatUnitId(n.u)}`, text, mark: i < 0 ? null : [i, i + own.length] }],
    notes: [spanParts(r.vn, r.vnr), [r.mo]].filter((p) => p[0]),
    links: [{ label: `Citește ${formatUnitId(n.u.split('/')[0])}`, href: actPath(n.s, n.u), main: true }],
    words: [n.c, text, r.vn].join(' '),
    own: lawWords(n.s),
  };
}

/** `more`: rândul din proiect care cuprinde trimiterea, când citatul nu o cuprinde (src/lib/trimiteri.ts îl ia din textul lui). */
export function billProof(r: VerifiedBillRow, more: Quote | null, wants?: string): CaseProof {
  const text = clean(r.q);
  const quotes: Quote[] = [];
  const mark = billSpan(r, text);
  if (!mark && more) quotes.push(more);
  quotes.push({ label: `Ce scrie în proiect${r.bu ? `, la ${formatUnitId(r.bu)}` : ''}`, text, mark });
  if (r.ex && r.ch === 'bill_insert_collision') quotes.push({ label: `Ce scrie deja în ${shortCite(r.tc)}, la ${formatUnitId(r.tu)}`, text: clean(r.ex), mark: null });
  const notes: RefPart[][] = [];
  if (!mark && !more) notes.push(['Bucata citată nu cuprinde trimiterea greșită; o găsești în textul întreg al proiectului.']);
  if (r.vn) notes.push(spanParts(r.vn, r.vnr));
  if (r.dp) notes.push([overtakenText(r)]);
  else if (r.bb && !r.vn.includes('abrog')) notes.push([`Textul la care se referă a fost scos din vigoare de ${shortCite(r.bb)}${r.bo ? `, pe ${dateLong(r.bo)}` : ''}.`]);
  const missing = r.ch === 'bill_targets_missing_unit';
  const whole = r.ch === 'bill_amends_repealed_act' || !r.tu;
  const stage = stageText(r.st);
  return {
    shape: r.wl ? 'alta' : r.ch === 'bill_insert_collision' ? 'ocupat' : whole ? 'tot' : missing && !r.dp ? 'lipsa' : 'gol',
    from: [r.bi, stage],
    to: [shortCite(r.tc), r.tu && !r.wl ? formatUnitId(r.tu) : ''],
    hole: r.wl ? 'e altă lege' : r.ch === 'bill_insert_collision' ? 'e deja ocupat' : missing && !r.dp ? 'nu există' : !whole && year(r.bo) ? `a dispărut în ${year(r.bo)}` : 'nu mai e în vigoare',
    quotes,
    notes,
    wants: wants && (/[.!?…]$/.test(wants) ? wants : `${wants}.`),
    links: [
      { label: 'Vezi proiectul', href: r.bp, main: true },
      ...(r.pu ? [{ label: `Textul oficial${r.pg ? `, pagina ${r.pg}` : ''} (PDF)`, href: r.pg ? `${r.pu}#page=${r.pg}` : r.pu, out: true as const }] : []),
      ...(r.wl ? [] : [{ label: `Vezi ${shortCite(r.tc)}`, href: actPath(r.ts, missing ? r.tu.split('/')[0] : r.tu), k: missing ? undefined : r.kt }]),
    ],
    words: [r.bi, r.bt, r.tc, formatUnitId(r.tu), r.q, r.vn, wants].join(' '),
    own: lawWords(r.ts),
  };
}

export function overlapProof(c: VerifiedConflictRow): CaseProof {
  return {
    shape: 'loc',
    from: ['', ''],
    to: [shortCite(c.target_cite), formatUnitId(c.target_unit)],
    hole: '',
    quotes: [],
    notes: c.note ? [spanParts(c.note, c.nr)] : [],
    bills: c.bills.map((b) => ({
      id: b.bill_id,
      href: b.bill_path,
      stage: stageText(b.stage),
      text: spanParts(b.summary, b.sr),
      ...(b.pdf_url ? { pdf: b.pdf_page ? `${b.pdf_url}#page=${b.pdf_page}` : b.pdf_url } : {}),
    })),
    links: [{ label: `Vezi legea de azi: ${shortCite(c.target_cite)}`, href: actPath(c.target_slug, c.target_unit.split('/')[0]) }],
    words: [c.target_cite, c.note, ...c.bills.flatMap((b) => [b.bill_id, b.summary])].join(' '),
    own: lawWords(c.target_slug),
  };
}

const actPath = (slug: string, unit?: string | null) => (unit ? `/acte/${slug}#${unit}` : `/acte/${slug}`);

/** Dovezile tuturor cazurilor. `find` caută în textul proiectului trimiterea care lipsește din citat; `wants` spune ce vrea el. */
export function caseProofs(
  { verified_rows: v }: Rows,
  find: (r: VerifiedBillRow) => Quote | null = () => null,
  wants: (slug: string) => string | undefined = () => undefined,
): CaseProofs {
  return Object.fromEntries([
    ...v.broken.map((r) => [r.id, brokenProof(r)] as const),
    ...v.cycles.map((r) => [r.id, cycleProof(r)] as const),
    ...v.bills.map((r) => [r.id, billProof(r, billSpan(r, clean(r.q)) ? null : find(r), wants(r.bs))] as const),
    ...(v.conflicts ?? []).map((c) => [c.id, overlapProof(c)] as const),
  ]);
}

/**
 * Trimiterea greșită, căutată în textul proiectului rând cu rând, când citatul se oprește înaintea ei sau e luat din altă
 * parte. Întoarce doar text din proiect, tăiat la cuvinte; dacă legea nu apare nicăieri, null.
 */
export function findReference(r: VerifiedBillRow, source: string): Quote | null {
  if (r.aq && r.mk) return { label: 'Ce scrie în proiect, la art. I', text: clean(r.aq), mark: at(clean(r.aq), clean(r.mk)) };
  const lines = source.split('\n').map(clean).filter(Boolean);
  const start = clean(r.q).slice(0, 40);
  const hits = lines.flatMap((line) => {
    const law = lawNumberSpan(line, r.tc);
    const mark = law && billSpan(r, line);
    // Întâi rândul din care vine citatul, apoi cele care chiar schimbă legea („Art. I. Legea nr. …”), apoi titlul.
    return law && mark ? [{ line, law, mark, rank: line.startsWith(start) ? 0 : /^Art/i.test(line) ? 1 : 2 }] : [];
  });
  const best = hits.sort((a, b) => a.rank - b.rank)[0];
  if (!best) return null;
  const { line, law, mark } = best;
  const near = law[0] < mark[0] && mark[0] - law[0] < 320 ? law[0] : mark[0];
  let from = Math.max(0, near - 90);
  let to = Math.min(line.length, Math.max(mark[1], law[1] - mark[1] < 60 ? law[1] : 0) + 130);
  if (from) from = line.indexOf(' ', from) + 1;
  if (to < line.length) to = line.lastIndexOf(' ', to);
  const lead = from ? '…' : '';
  return {
    label: 'Unde apare trimiterea, în același proiect',
    text: `${lead}${line.slice(from, to).replace(/[,;:]$/, '')}${to < line.length ? '…' : ''}`,
    mark: [mark[0] - from + lead.length, mark[1] - from + lead.length],
  };
}

/**
 * Cazul unei povești alese de mână: după locul din lege („lege-56-2010/art-8”) sau după numărul din registru („BC-0055”).
 * Numerele F-… se schimbă de la o zi la alta, deci pe ele nu ne putem baza. null când cazul nu mai e pe pagină.
 */
export function caseIdAt({ verified_rows: v }: Rows, key: string): string | null {
  const law = v.broken.find((r) => `${r.ss}/${r.su}` === key);
  if (law) return law.id;
  // Numerele CY-… se schimbă când apare un caz nou de același fel: și acestea se găsesc după lege și articol.
  const cycle = v.cycles.find((r) => `${r.ns[0].s}/${r.ns[0].u}` === key);
  if (cycle) return cycle.id;
  return [...v.bills, ...(v.conflicts ?? []), ...v.cycles].some((r) => r.id === key) ? key : null;
}
