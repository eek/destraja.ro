// Trimiterile din frazele de pe /trimiteri (titluri, note, rezumate): fiecare act sau articol pomenit devine o legătură
// spre textul lui pe destraja.ro/acte, cu o fișă pentru hover: ce scria (înainte de abrogare, dacă a fost abrogat), cine
// l-a abrogat și cu ce prevedere. Totul din arhiva actelor (.cache/acte-arhiva), la build; fișele merg în
// data/trimiteri-refs.json, pe care pagina îl încarcă abia la primul hover.
//
// Legăturile duc la forma consolidată (/acte/<act>/forma/<zi>#<unitate>), singura pagină cu tot textul și ancore pe
// alineate și litere: la forma de azi pentru textul în vigoare, la forma din ziua dinaintea abrogării pentru cel abrogat.

import { register } from 'node:module';
import { parseDocument, checkUnitPath } from './doc.mjs';
import { buildActIndex } from './resolver.mjs';
import { createBlameTracer } from './redirect.mjs';
import { createDates } from './vigoare.mjs';

register('../lib/ts-resolve.mjs', import.meta.url);
const { LETTER, anchorFor, idPart } = await import('../../src/lib/citari-text.ts');

const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
export const dayRo = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso ?? '')) return iso ?? '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
const dayBefore = (iso) => {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const ACT_WORDS = [
  ['oug', ['Ordonanța de urgență a Guvernului', 'Ordonanței de urgență a Guvernului', 'Ordonanța de urgență', 'Ordonanței de urgență', 'OUG', 'O.U.G.']],
  ['og', ['Ordonanța Guvernului', 'Ordonanței Guvernului', 'OG', 'O.G.']],
  ['hg', ['Hotărârea Guvernului', 'Hotărârii Guvernului', 'HG', 'H.G.']],
  ['lege', ['Legea-cadru', 'Legii-cadru', 'Legea', 'Legii', 'legea', 'legii']],
  ['decret', ['Decretul-lege', 'Decretului-lege', 'Decretul', 'Decretului']],
];
const KIND_OF_WORD = new Map(ACT_WORDS.flatMap(([k, ws]) => ws.map((w) => [w, k])));
const ACT_SRC = `(?<!\\p{L})(${[...KIND_OF_WORD.keys()].sort((a, b) => b.length - a.length).map(esc).join('|')})\\s+(?:(?:[a-zăâîșț]+\\s+){0,3}nr\\.\\s*)?(\\d{1,3}(?:\\.\\d{3})+|\\d+)\\s*\\/\\s*(\\d{4})(?!\\d)`;

// Codurile pomenite după nume („Codul fiscal”, „vechiul Cod silvic”); cele lungi întâi.
const CODE_NAMES = ['de procedură fiscală', 'de procedură civilă', 'de procedură penală', 'fiscal', 'civil', 'penal', 'muncii', 'silvic', 'vamal', 'aerian', 'amenajării'];
const CODE_SRC = `(?<!\\p{L})(?:(vechiul|noul|vechiului|noului)\\s+)?(?:Codul|Codului|Cod|codul|codului)\\s+(${CODE_NAMES.map(esc).join('|')})(?!\\p{L})(?:\\s*\\((\\d{4})\\))?`;

const NUM = '\\d+(?:\\^\\d+)?';
// „art. 295^28a”; urmată de „)”, litera e a articolului doar în paranteza deschisă înaintea lui: „(art. 295^28a)”
const ART_NUM = '\\d+(?:\\^\\d+(?:[a-z](?!\\))|(?<=\\([^()]*)[a-z](?=\\)))?)?';
const UNIT_SRC =
  `(?<!\\p{L})(?:art\\.|Art\\.|articolul|Articolul|articolului)\\s*(${ART_NUM}|[IVXLC]+)(?![\\p{L}\\d^])` +
  `((?:\\s*alin\\.\\s*\\(${NUM}\\)(?:\\s*[–-]\\s*\\(${NUM}\\))?)?` +
  `(?:\\s*lit\\.\\s*${LETTER}(?:\\^\\d+)?\\)(?:\\s*[–-]\\s*${LETTER}(?:\\^\\d+)?\\))?)?` +
  `(?:\\s*pct\\.\\s*${NUM})?)`;
const BIND_RE = /^\s*,?\s*(?:din|al|a|ale|la)\s+/u;
const SAME_RE = /^(?:același cod|aceeași lege|aceeași ordonanță|aceeași hotărâre|același act)(?!\p{L})/u;
const BILL_SRC = '(?<![\\p{L}\\d])(Pl-x|PL-x|PLx|B|L)\\s?(\\d+)\\/(\\d{4})(?!\\d)';
/** „Pl-x 141/2026” → „plx141/2026”: cheia unui proiect, aceeași pentru mențiunile din text și pentru numerele din date. */
export function billKey(raw) {
  const m = String(raw ?? '').match(new RegExp(BILL_SRC, 'u'));
  return m ? `${m[1].toLowerCase().replace('-', '')}${m[2]}/${m[3]}` : null;
}

/** „art-68/alin-2^1/lit-a” → „art. 68 alin. (2^1) lit. a)”. */
export function unitLabel(uid) {
  return String(uid ?? '')
    .split('/')
    .map((seg) => {
      const [, kind, n] = seg.match(/^(art|alin|lit|pct|anexa)-(.+)$/) ?? [];
      if (!kind) return seg;
      if (kind === 'art') return n === 'unic' ? 'articolul unic' : `art. ${/^[ivxlcdm]+$/.test(n) ? n.toUpperCase() : n}`;
      if (kind === 'alin') return `alin. (${n})`;
      if (kind === 'lit') return `lit. ${n})`;
      if (kind === 'pct') return `pct. ${n}`;
      return `anexa ${n}`;
    })
    .join(' ');
}
const upperFirst = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Unitatea scrisă în text („art. 7 alin. (4)–(6) lit. b)”) ca id (`art-7/alin-4/lit-b`); dintr-un interval, prima. */
export function unitIdOf(art, tail) {
  const parts = [`art-${/^[IVXLC]+$/.test(art) ? art.toLowerCase() : art}`];
  const alin = tail.match(/alin\.\s*\((\d+(?:\^\d+)?)\)/);
  const lit = tail.match(new RegExp(`lit\\.\\s*(${LETTER}(?:\\^\\d+)?)\\)`));
  const pct = tail.match(/pct\.\s*(\d+(?:\^\d+)?)/);
  if (alin) parts.push(`alin-${alin[1]}`);
  if (lit) parts.push(`lit-${idPart(lit[1])}`);
  if (pct) parts.push(`pct-${pct[1]}`);
  return parts.join('/');
}

/** Mențiunile dintr-un text, fără să le rezolve: acte, coduri, unități legate de un act, proiecte. */
export function findMentions(text) {
  const t = String(text ?? '');
  const acts = [...t.matchAll(new RegExp(ACT_SRC, 'gu'))].map((m) => ({
    type: 'act',
    s: m.index,
    e: m.index + m[0].length,
    kind: KIND_OF_WORD.get(m[1]),
    num: m[2].replace(/\./g, ''),
    year: Number(m[3]),
  }));
  const codes = [...t.matchAll(new RegExp(CODE_SRC, 'gu'))].map((m) => ({
    type: 'code',
    s: m.index,
    e: m.index + m[0].length,
    name: `Codul ${m[2]}`,
    age: m[1] ? (/^vech/.test(m[1]) ? 'old' : 'new') : null,
    year: m[3] ? Number(m[3]) : null,
  }));
  // „Codul amenajării (Legea nr. 169/2026)”: un singur loc, după actul scris între paranteze.
  for (const c of codes) {
    const after = t.slice(c.e).match(/^\s*\(/);
    if (!after) continue;
    const inner = acts.find((a) => a.s === c.e + after[0].length && t[a.e] === ')');
    if (inner) {
      c.e = inner.e + 1;
      c.act = inner;
      inner.inside = true;
    }
  }
  // „Legea nr. 46/2008 – Codul silvic”: numele de după liniuță e titlul actului, nu alt cod.
  for (const a of acts) {
    const dash = t.slice(a.e).match(/^\s*[–-]\s*/);
    const c = dash && codes.find((x) => x.s === a.e + dash[0].length && !x.act);
    if (c) {
      a.e = c.e;
      c.absorbed = true;
    }
  }
  const named = [...acts.filter((a) => !a.inside), ...codes.filter((c) => !c.absorbed)].sort((a, b) => a.s - b.s);
  const startingAt = (pos) => named.find((m) => m.s === pos);

  const units = [];
  for (const m of t.matchAll(new RegExp(UNIT_SRC, 'gu'))) {
    const e = m.index + m[0].length;
    const bind = t.slice(e).match(BIND_RE);
    const at = bind ? e + bind[0].length : -1;
    const owner = bind ? startingAt(at) : null;
    if (owner) units.push({ type: 'unit', s: m.index, e, unit: unitIdOf(m[1], m[2]), owner });
    else if (bind && SAME_RE.test(t.slice(at))) units.push({ type: 'unit', s: m.index, e, unit: unitIdOf(m[1], m[2]), same: true });
    else units.push({ type: 'unit', s: m.index, e, unit: unitIdOf(m[1], m[2]), bare: true });
  }
  const bills = [...t.matchAll(new RegExp(BILL_SRC, 'gu'))].map((m) => ({
    type: 'bill',
    s: m.index,
    e: m.index + m[0].length,
    id: billKey(m[0]),
  }));
  const all = [...named, ...units, ...bills].sort((a, b) => a.s - b.s || b.e - a.e);
  const out = [];
  for (const m of all) if (!out.length || m.s >= out[out.length - 1].e) out.push(m);
  return out;
}

const cut = (text, max = 700) => {
  const t = String(text ?? '').trim();
  if (t.length <= max) return { x: t, more: false };
  const end = t.lastIndexOf(' ', max);
  return { x: `${t.slice(0, end > max * 0.6 ? end : max).replace(/[,;:]$/, '')}…`, more: true };
};
const ROMAN = { i: 1, v: 5, x: 10, l: 50, c: 100 };
const romanToInt = (r) => [...r].reduce((n, ch, i, a) => (ROMAN[ch] < (ROMAN[a[i + 1]] ?? 0) ? n - ROMAN[ch] : n + ROMAN[ch]), 0);
/** Ancora pe pagina actului: „Articolul II” are acolo id-ul art-2. */
const anchor = (uid) => {
  if (!uid) return '';
  const [top, ...rest] = uid.split('/');
  const m = top.match(/^art-([ivxlc]+)$/);
  const id = [m ? `art-${romanToInt(m[1])}` : top, ...rest].join('/');
  return anchorFor(id, true);
};
const feminine = (act) => /^(Legea|Ordonanța|Hotărârea|Decizia|Hotararea)/.test(act.kind_label ?? act.cite ?? '');
const unitFeminine = (uid) => /(^|\/)lit-[^/]+$/.test(uid ?? '');

/**
 * Rezolvă mențiunile pe arhivă și ține fișele. `dataDate`: ziua datelor (forma „de azi”).
 * spans(text, ctx) → [[start, end, cheie]], unde cheia e a unei fișe sau „@/cale” pentru un proiect.
 */
export function createTextRefs(store, { dataDate, billPaths = new Map() } = {}) {
  const meta = store.meta;
  // Zilele și legile care abrogă, aceleași ca în cazuri: o fișă nu poate spune altceva decât rândul de lângă ea.
  const actIndex = buildActIndex(meta);
  const dates = createDates(store, actIndex);
  const tracer = createBlameTracer(store, actIndex, { dates });
  const q = {
    byNumber: meta.prepare(
      "SELECT a.* FROM act_numbers n JOIN acts a ON a.id = n.act_id WHERE n.kind = ? AND n.number_norm = ? AND n.year = ? AND a.annex_of IS NULL",
    ),
    bySlug: meta.prepare('SELECT * FROM acts WHERE slug = ?'),
    byId: meta.prepare('SELECT * FROM acts WHERE id = ?'),
    codeOf: meta.prepare('SELECT * FROM acts WHERE code_of = ? AND is_code = 1 ORDER BY id LIMIT 1'),
    codesNamed: meta.prepare('SELECT * FROM acts WHERE code_name = ? AND is_code = 1'),
    versions: meta.prepare('SELECT valid_from, doc, form_id FROM versions WHERE act_id = ? AND doc IS NOT NULL ORDER BY seq'),
  };
  const today = dataDate ?? new Date().toISOString().slice(0, 10);
  const cards = new Map();
  const actCache = new Map();

  // ── Actele ─────────────────────────────────────────────────────────────────────────────────────────────────
  const pickOne = (rows) => {
    const rank = (a) => (a.is_code ? 2 : 0) + (a.minor ? 1 : 0) + (a.status === 'necunoscut' ? 0.5 : 0);
    return rows.slice().sort((a, b) => rank(a) - rank(b) || a.id - b.id)[0] ?? null;
  };
  function actByNumber(kind, num, year) {
    const key = `${kind}|${num}|${year}`;
    if (!actCache.has(key)) {
      const kinds = kind === 'decret' ? ['decret', 'decret-lege'] : [kind];
      actCache.set(key, pickOne(kinds.flatMap((k) => q.byNumber.all(k, num, year))));
    }
    return actCache.get(key);
  }
  function codeByName(name, age, year) {
    const rows = q.codesNamed.all(name);
    if (!rows.length) return null;
    if (year) return rows.find((r) => r.year === year) ?? null;
    const byYear = (a, b) => (b.year ?? 0) - (a.year ?? 0);
    if (age === 'old') return rows.filter((r) => r.status === 'abrogat').sort(byYear)[0] ?? null;
    return rows.filter((r) => r.status === 'in_vigoare').sort(byYear)[0] ?? rows.sort(byYear)[0];
  }
  /** Actul cu textul (codul, pentru legea care l-a adoptat) și actul cu numărul (legea), pentru nume. */
  function pair(act) {
    if (!act) return null;
    if (act.is_code) return { text: act, adopt: (act.code_of && q.byId.get(act.code_of)) || act };
    return { text: q.codeOf.get(act.id) ?? act, adopt: act };
  }
  const pairBySlug = (slug) => pair(q.bySlug.get(slug) ?? null);
  const shortCite = (cite) =>
    String(cite ?? '')
      .replace(/^Ordonanța de urgență a Guvernului/, 'OUG')
      .replace(/^Ordonanța Guvernului/, 'OG')
      .replace(/^Hotărârea Guvernului/, 'HG');
  /** „Codul silvic (Legea nr. 46/2008)”, „OUG nr. 103/2024”. */
  const nameOf = (p) => (p.text.is_code ? `${p.text.code_name} (${p.adopt.cite})` : shortCite(p.adopt.cite));
  const titleOf = (p) => {
    if (p.text.is_code) return null;
    const t = String(p.adopt.title ?? '').trim();
    return t && !/^(Legea|Ordonanța|Hotărârea) nr\./.test(t) ? cut(t, 160).x : null;
  };

  // ── Textele (forme consolidate, cu un mic cache de documente parsate) ────────────────────────────────────────
  const parsedCache = new Map();
  function parsedOf(hash) {
    if (parsedCache.has(hash)) return parsedCache.get(hash);
    let parsed = null;
    try {
      const doc = store.blob(hash);
      parsed = parseDocument(doc, store.units(doc));
    } catch {
      parsed = null;
    }
    parsedCache.set(hash, parsed);
    if (parsedCache.size > 8) parsedCache.delete(parsedCache.keys().next().value);
    return parsed;
  }
  const versionsCache = new Map();
  const versionsOf = (actId) => {
    if (!versionsCache.has(actId)) versionsCache.set(actId, q.versions.all(actId));
    return versionsCache.get(actId);
  };
  const look = (v, uid) => {
    const p = v && parsedOf(v.doc);
    if (!p || !p.mainUnits?.length) return { status: 'notext' };
    return checkUnitPath(p, uid);
  };
  const hasText = (actId) => {
    const vs = versionsOf(actId);
    const p = vs.length ? parsedOf(vs[vs.length - 1].doc) : null;
    return Boolean(p?.mainUnits?.length);
  };

  /** Ce s-a întâmplat cu o unitate: textul de azi, cel de dinaintea abrogării sau al articolului din care ar face parte. */
  function unitState(textAct, uid) {
    const vs = versionsOf(textAct.id);
    if (!vs.length) return { status: 'notext' };
    const last = vs[vs.length - 1];
    const now = look(last, uid);
    if (now.status === 'notext') return now;
    if (textAct.status === 'abrogat') {
      if (now.status === 'ok' || now.status === 'repealed') return { status: 'act_repealed', text: now.text, form: last.valid_from, unitRepealed: now.status === 'repealed' };
      const parent = look(last, uid.split('/')[0]);
      return { status: 'act_repealed_missing', text: parent.text ?? null, form: last.valid_from };
    }
    if (now.status === 'ok') return { status: 'ok', text: now.text, form: last.valid_from };
    if (now.status !== 'repealed' && now.status !== 'missing') {
      const parent = look(last, uid.split('/')[0]);
      return { status: 'unclear', text: parent.text ?? null, form: last.valid_from };
    }
    // Ultima formă în care unitatea mai era în vigoare (căutare binară: odată abrogată, rămâne așa).
    const first = look(vs[0], uid).status;
    if (first !== 'ok') {
      // Introdusă mai târziu și apoi abrogată (art. 64^1 din OUG nr. 109/2011): forma de dinaintea abrogării.
      const on = unitRepealer({ text: textAct }, uid)?.on;
      const i = on ? vs.findLastIndex((v) => v.valid_from < on) : -1;
      const before = i >= 0 ? look(vs[i], uid) : null;
      if (before?.status === 'ok') return { status: now.status === 'repealed' ? 'repealed' : 'gone', text: before.text, form: vs[i].valid_from, changedFrom: vs[i + 1].valid_from };
      const parent = look(last, uid.split('/')[0]);
      return { status: now.status === 'missing' ? 'missing' : 'repealed_always', text: now.status === 'missing' ? parent.text ?? null : now.text, form: last.valid_from, firstForm: first === 'repealed' ? vs[0].valid_from : null };
    }
    let lo = 0;
    let hi = vs.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (look(vs[mid], uid).status === 'ok') lo = mid;
      else hi = mid;
    }
    return {
      status: now.status === 'repealed' ? 'repealed' : 'gone',
      text: look(vs[lo], uid).text,
      form: vs[lo].valid_from,
      changedFrom: vs[hi].valid_from,
    };
  }

  // ── Cine a abrogat și cu ce prevedere ────────────────────────────────────────────────────────────────────────
  /** Actul care a abrogat un act întreg și ziua din care se aplică (null când nu e sigură). */
  function actRepeal(act) {
    const { by, on } = dates.repealOf(actIndex.byId.get(act.id) ?? act);
    return { act: by ? q.byId.get(by.id) : act.status_by ? q.byId.get(act.status_by) : null, on };
  }
  /** Actul care a scos o unitate din lege și ziua; `act` e null când nota dă doar ziua, null cu totul când nu știm nimic. */
  function unitRepealer(p, uid) {
    const act = actIndex.byId.get(p.text.id);
    if (!act) return null;
    const b = tracer.traceUnitBreak(act, uid, look(versionsOf(act.id).at(-1), uid));
    return b.broken_by_id || b.broken_on ? { act: b.broken_by_id ? q.byId.get(b.broken_by_id) : null, on: b.broken_on } : null;
  }

  /**
   * Prevederea din actul care abrogă unde e scrisă abrogarea: articolul care spune „se abrogă” și pomenește actul (sau,
   * pentru o unitate, articolul ei), apoi cea mai adâncă parte a lui care o pomenește („art. 167 lit. a)”, „art. I pct. 45”).
   */
  function findProvision(repealerPair, targetPair, uid) {
    const vs = versionsOf(repealerPair.text.id);
    const p = vs.length ? parsedOf(vs[vs.length - 1].doc) : null;
    if (!p?.mainUnits?.length) return null;
    const num = targetPair.adopt.number_raw ?? targetPair.adopt.number_norm;
    const numSrc = num ? `\\b${esc(String(num))}\\s*\\/\\s*${targetPair.adopt.year}\\b` : null;
    const numRe = numSrc ? new RegExp(numSrc) : null;
    const segs = uid ? uid.split('/') : [];
    const art = segs[0]?.replace(/^art-/, '');
    const artRe = art ? new RegExp(`(?:articolul|art\\.)\\s*${esc(art)}(?![\\d^])`, 'i') : null;
    const alin = segs.find((x) => x.startsWith('alin-'))?.slice(5);
    const lit = segs.find((x) => x.startsWith('lit-'))?.slice(4);
    const alinRe = alin ? new RegExp(`(?:alineatul|alin\\.)\\s*\\(${esc(alin)}\\)`, 'i') : null;
    const litRe = lit ? new RegExp(`(?:litera|lit\\.)\\s*${esc(lit)}\\)`, 'i') : null;
    const sameAct = repealerPair.text.id === targetPair.text.id;
    const flat = (n) => [...n.lines, ...n.children.flatMap(flat)].join('\n');

    let best = null;
    p.mainUnits.forEach((u, order) => {
      const all = u.parsed?.fullText ?? '';
      if (!/abrog/i.test(all)) return;
      if (artRe ? !artRe.test(all) || (numRe && !numRe.test(all) && !sameAct) : !numRe?.test(all)) return;
      let score = 1;
      if (numSrc && new RegExp(`se\\s+abrog\\S*[\\s\\S]{0,400}?${numSrc}`, 'i').test(all)) score += 2;
      if (/abrog/i.test(u.parsed?.title ?? '')) score += 1;
      if (!best || score >= best.score) best = { u, score, order };
    });
    if (!best) return null;
    const { u } = best;
    const fits = (txt) => (artRe ? artRe.test(txt) && /abrog/i.test(txt) : numRe.test(txt));
    const nodeScore = (txt) => (alinRe?.test(txt) ? 1 : 0) + (litRe?.test(txt) ? 1 : 0);
    let path = [];
    let text = u.parsed.fullText;
    let node = u.parsed.root;
    for (;;) {
      const kids = (node.children ?? []).map((c) => ({ c, txt: flat(c) })).filter((k) => fits(k.txt));
      if (!kids.length) break;
      kids.sort((a, b) => nodeScore(b.txt) - nodeScore(a.txt));
      node = kids[0].c;
      path = [...path, node.id];
      text = kids[0].txt;
    }
    // Într-o lege de modificare, punctul („43. La articolul 291, alineatul (3) se abrogă.”) e în articolul de modificare,
    // oricât de adânc l-a pus parserul printre textele citate: „art. II pct. 43”, cu începutul articolului înainte.
    const lastPct = [...path].reverse().find((x) => x.startsWith('pct-'));
    const intro = (u.parsed.root.lines ?? []).join(' ').trim();
    const amending = Boolean(lastPct);
    if (amending) path = [lastPct];
    const lead = path.length && intro && !text.startsWith(intro) ? `${cut(intro, 260).x}\n` : '';
    return { uid: [u.id, ...path].join('/'), text: `${lead}${text}`, amending };
  }

  // ── Fișele ─────────────────────────────────────────────────────────────────────────────────────────────────
  const formHref = (slug, day, uid) => `/acte/${slug}/forma/${day}${anchor(uid)}`;
  const portalHref = (act) => `https://legislatie.just.ro/Public/DetaliiDocument/${act.latest_form_id ?? act.portal_id}`;

  /** Fișa prevederii care abrogă (în actul care abrogă), cu cheia ei; null dacă n-o găsim. */
  function provisionCard(repealerPair, targetPair, uid) {
    const prov = findProvision(repealerPair, targetPair, uid);
    if (!prov) return null;
    const key = `${repealerPair.text.slug}|${prov.uid}`;
    if (!cards.has(key)) {
      const c = cut(prov.text, 600);
      cards.set(key, {
        t: `${upperFirst(unitLabel(prov.uid))} din ${nameOf(repealerPair)}`,
        n: titleOf(repealerPair),
        l: 'Ce scrie acum',
        x: c.x,
        more: c.more,
        h: formHref(repealerPair.text.slug, today, prov.amending ? prov.uid.split('/')[0] : prov.uid),
        hl: 'Deschide articolul',
      });
    }
    return { key, card: cards.get(key) };
  }

  /** Fișa unui act (uid gol) sau a unei unități din el; întoarce cheia. */
  function cardKey(p, uid = '') {
    if (!p) return null;
    const key = uid ? `${p.text.slug}|${uid}` : p.text.slug;
    if (cards.has(key)) return key;
    const act = p.text;
    const name = nameOf(p);
    const card = { t: uid ? `${upperFirst(unitLabel(uid))} din ${name}` : name, n: titleOf(p) };
    const textOk = hasText(act.id);
    const repeal = act.status === 'abrogat' ? actRepeal(act) : null;
    // O abrogare care se aplică abia de la anul: legea e încă în vigoare.
    const actRepealed = Boolean(repeal) && !(repeal.on > today);
    const repealer = repeal?.act ? pair(repeal.act) : null;
    // Ultima zi în care legea era în vigoare; fără ziua abrogării, ultima formă pe care o avem.
    const lastDay = repeal?.on ? dayBefore(repeal.on) : act.latest_form_from;
    const repealSentence = () =>
      `${name} a fost ${!p.text.is_code && feminine(p.adopt) ? 'abrogată' : 'abrogat'}` +
      `${repeal.on ? ` la ${dayRo(repeal.on)}` : ''}${repealer ? ` prin ${nameOf(repealer)}` : ''}.`;
    const addProvision = (rp, target, unit) => {
      const pc = rp && provisionCard(rp, target, unit);
      if (pc) Object.assign(card, { rt: pc.card.t, rx: pc.card.x, rh: pc.card.h });
    };

    if (!uid) {
      if (actRepealed) {
        card.s = repealSentence();
        addProvision(repealer, p, null);
        Object.assign(card, textOk && lastDay ? { h: formHref(act.slug, lastDay), hl: 'Deschide legea abrogată' } : { h: portalHref(act), hl: 'Legea, pe legislatie.just.ro', e: 1 });
      } else {
        if (act.status === 'in_vigoare') card.s = `În vigoare${act.in_force_from ? ` din ${dayRo(act.in_force_from)}` : ''}.`;
        Object.assign(card, { h: `/acte/${act.slug}`, hl: 'Deschide legea' });
      }
      cards.set(key, card);
      return key;
    }

    const st = textOk ? unitState(act, uid) : { status: 'notext' };
    const label = upperFirst(unitLabel(uid));
    switch (st.status) {
      case 'ok': {
        const c = cut(st.text);
        Object.assign(card, { l: `Ce scrie acum (forma din ${dayRo(st.form)})`, x: c.x, more: c.more, h: formHref(act.slug, today, uid), hl: 'Deschide articolul' });
        break;
      }
      case 'act_repealed':
      case 'act_repealed_missing': {
        card.s = repealSentence();
        addProvision(repealer, p, null);
        const c = cut(st.text);
        const what = st.status === 'act_repealed' ? (st.unitRepealed ? `${label} era deja abrogat` : 'Ce scria înainte de abrogare') : `Ce scria la ${unitLabel(uid.split('/')[0])} înainte de abrogare`;
        Object.assign(card, {
          l: `${what} (forma din ${dayRo(st.form)})`,
          x: c.x || null,
          more: c.more,
          h: formHref(act.slug, lastDay ?? st.form, st.status === 'act_repealed' ? uid : uid.split('/')[0]),
          hl: 'Deschide legea abrogată',
        });
        break;
      }
      case 'repealed':
      case 'gone': {
        const who = unitRepealer(p, uid);
        const whoPair = who?.act ? pair(who.act) : null;
        card.s =
          st.status === 'repealed'
            ? `${label} a fost ${unitFeminine(uid) ? 'abrogată' : 'abrogat'}${who?.on ? ` la ${dayRo(who.on)}` : ` (nu mai apare din forma din ${dayRo(st.changedFrom)})`}${whoPair ? ` prin ${nameOf(whoPair)}` : ''}.`
            : `${label} nu mai apare din forma din ${dayRo(st.changedFrom)}${whoPair ? `, după ${nameOf(whoPair)}` : ''}.`;
        if (whoPair) addProvision(whoPair, p, uid);
        // Un articol abrogat întreg își păstrează uneori literele în formele de după: textul de dinainte e din ziua abrogării.
        const early = who?.on && who.on < st.changedFrom ? versionsOf(act.id).findLast((v) => v.valid_from < who.on) : null;
        const c = cut((early && look(early, uid).text) || st.text);
        const day = dayBefore(early ? who.on : st.changedFrom);
        Object.assign(card, { l: `Ce scria înainte (forma din ${dayRo(early?.valid_from ?? st.form)})`, x: c.x, more: c.more, h: formHref(act.slug, day, uid), hl: 'Deschide forma de dinainte' });
        break;
      }
      case 'repealed_always': {
        // Abrogată deja în cea mai veche formă pe care o avem: textul de dinainte e doar în forma publicată inițial.
        const who = unitRepealer(p, uid);
        const whoPair = who?.act ? pair(who.act) : null;
        const gone = unitFeminine(uid) ? 'abrogată' : 'abrogat';
        card.s = st.firstForm
          ? `${label} era ${gone} deja în cea mai veche formă din arhiva noastră (${dayRo(st.firstForm)})${whoPair ? `; abrogarea vine din ${nameOf(whoPair)}` : ''}.`
          : `${label} a fost ${gone}${who?.on ? ` la ${dayRo(who.on)}` : ''}${whoPair ? ` prin ${nameOf(whoPair)}` : ''}.`;
        if (whoPair) addProvision(whoPair, p, uid);
        Object.assign(card, {
          l: null,
          x: null,
          note: 'Textul de dinainte de abrogare e în forma publicată inițial, pe legislatie.just.ro.',
          h: `https://legislatie.just.ro/Public/DetaliiDocumentAfis/${act.portal_id ?? act.latest_form_id}`,
          hl: 'Textul inițial, pe legislatie.just.ro',
          e: 1,
        });
        break;
      }
      case 'missing':
      case 'unclear': {
        const top = uid.split('/')[0];
        if (st.status === 'missing') card.s = `${label} nu există în forma de azi.`;
        const c = cut(st.text);
        Object.assign(card, {
          l: st.text ? `Ce scrie acum la ${unitLabel(top)} (forma din ${dayRo(st.form)})` : null,
          x: c.x || null,
          more: c.more,
          h: formHref(act.slug, today, top),
          hl: 'Deschide articolul',
        });
        break;
      }
      default: {
        if (actRepealed) {
          card.s = repealSentence();
          addProvision(repealer, p, null);
        }
        Object.assign(card, { l: null, x: null, note: 'Textul acestui act nu e în arhiva noastră.', h: portalHref(act), hl: 'Pe legislatie.just.ro', e: 1 });
      }
    }
    cards.set(key, card);
    return key;
  }

  /** Cheia fișei pentru actul (și unitatea) unui rând din date, după slug. */
  const keyFor = (slug, uid = '') => cardKey(pairBySlug(slug), uid || '');

  /** Cheia prevederii care a abrogat actul (sau unitatea) — „Scos din vigoare de …”. */
  function repealKeyFor(slug, uid = '') {
    const p = pairBySlug(slug);
    if (!p) return null;
    if (p.text.status === 'abrogat' && p.text.status_by) {
      const rp = pair(actRepeal(p.text).act);
      return provisionCard(rp, p, null)?.key ?? cardKey(rp);
    }
    if (!uid) return null;
    const st = unitState(p.text, uid);
    const who = st.changedFrom ? unitRepealer(p, uid) : null;
    if (!who?.act) return null;
    const rp = pair(who.act);
    return provisionCard(rp, p, uid)?.key ?? cardKey(rp);
  }

  /**
   * Legăturile dintr-o frază. ctx.slug: actul la care se referă „același cod / aceeași lege”. ctx.bareSlug + ctx.bareArt:
   * un articol pomenit fără act („la art. 782”) e al acestui act dacă are numărul ctx.bareArt („art-782”), sau oricare
   * cu „*” (frazele despre un singur act). Altfel nu-l legăm: „Art. II pct. 2” poate fi chiar articolul proiectului.
   */
  function spans(text, ctx = {}) {
    const ms = findMentions(text);
    if (!ms.length) return [];
    const resolved = [];
    let lastPair = ctx.slug ? pairBySlug(ctx.slug) : null;
    const pairOf = (m) => {
      if (m.type === 'act') return pair(actByNumber(m.kind, m.num, m.year));
      if (m.type === 'code') return m.act ? pair(actByNumber(m.act.kind, m.act.num, m.act.year)) : pair(codeByName(m.name, m.age, m.year));
      return null;
    };
    for (const m of ms) {
      if (m.type === 'bill') {
        const path = billPaths.get(m.id);
        if (path) resolved.push({ m, key: `@${path}` });
        continue;
      }
      if (m.type === 'unit') {
        if (m.bare && !(ctx.bareSlug && (ctx.bareArt === '*' || m.unit.split('/')[0] === ctx.bareArt))) continue;
        const p = m.bare ? pairBySlug(ctx.bareSlug) : m.same ? lastPair : pairOf(m.owner);
        if (p) resolved.push({ m, p, uid: m.unit });
        continue;
      }
      const p = pairOf(m);
      if (p) {
        resolved.push({ m, p, uid: '' });
        lastPair = p;
      }
    }
    // Actul care a abrogat ce mai e pomenit în frază duce la prevederea cu abrogarea („… prin Legea nr. 331/2024”).
    const isRepealer = (r, ids) => ids.has(r.p.text.id) || ids.has(r.p.adopt.id);
    for (const r of resolved) {
      if (!r.p || r.uid) continue;
      const ids = new Set([r.p.text.id, r.p.adopt.id]);
      const actHit = resolved.find((o) => o !== r && o.p && o.p.text.id !== r.p.text.id && (ids.has(o.p.text.status_by) || ids.has(o.p.adopt.status_by)));
      if (actHit) {
        const pc = provisionCard(r.p, actHit.p, null);
        if (pc) r.key = pc.key;
        continue;
      }
      // O unitate abrogată de acest act, pomenită în aceeași frază.
      for (const o of resolved) {
        if (o === r || !o.p || !o.uid || o.p.text.status === 'abrogat') continue;
        const st = unitState(o.p.text, o.uid);
        const who = st.changedFrom ? unitRepealer(o.p, o.uid, st) : null;
        if (who?.act && isRepealer({ p: pair(who.act) }, ids)) {
          const pc = provisionCard(r.p, o.p, o.uid);
          if (pc) {
            r.key = pc.key;
            break;
          }
        }
      }
    }
    return resolved.map((r) => [r.m.s, r.m.e, r.key ?? cardKey(r.p, r.uid)]).filter((s) => s[2]);
  }

  return { spans, keyFor, repealKeyFor, cards: () => Object.fromEntries(cards) };
}
