// Textul unui act, pregătit pentru citit: notele portalului strânse într-un rând, semnele lui de pliere scoase, id-uri pe
// titluri și capitole, paginile, cuprinsul cu articolele fiecărui capitol și articolul cerut („15”, „5 indice 1”).
// Fără HTML: paginile (render.mjs) și API-ul (api.mjs) citesc același text de aici, prin Generation (data.mjs).

import { commaBelow, norm } from './norm.mjs';

const PAGE_CHARS = 300_000; // peste atât, textul se împarte în pagini

// ---------------------------------------------------------------- unitățile

const NOTE_OPEN = /^\(la \d{2}-\d{2}-\d{4},$/;
// Butonul de pliere al portalului: un spațiu și exact trei puncte la capătul paragrafului. „Nr. ......” e un loc de completat.
const FOLD_MARK = /(?<=\S)(?: \.\.\.)+$/;
// Într-o anexă, „Subsemnatul ...” și „str. ...” pot fi locuri de completat: acolo le scoatem doar după o propoziție încheiată.
const FOLD_MARK_ANNEX = /(?<=[;:,)”"]|(?:\p{L}{4}|[\d)])\.)(?: \.\.\.)+$/u;
// Spațiul rămas din legăturile portalului: „prevăzute la lit. f) , semințe”.
const STRAY_SPACE = / (?=[,;.](?:\s|$))/g;

// ---- unde se termină nota de sub „Notă ...”

const AFTER_SENTENCE = '(?<=[.;)”"]\\s|\\s\\.\\.\\.\\s)';
// „Decizie de respingere: HP nr. 115/2024, publicată în Monitorul Oficial nr. 666 din 16 iulie 2025.”: nota are mereu forma asta.
const REJECTION = /^Decizi[ei] de respingere:.*?\sdin\s\d{1,2}\s\p{Ll}+\s\d{4}(?:\s?\.)?\s+/su;
// Nimeni nu semnează o notă: urmează formula finală a actului, sau completul care a dat decizia Curții Constituționale.
const SIGNATURE = new RegExp(`${AFTER_SENTENCE}(?=(?:p\\. )?(?:PRIM-MINISTRU|PREȘEDINTELE) \\p{Lu}|Contrasemnează:)`, 'u');
const COURT = /\s(?=(?:\p{Lu}[\p{L}.-]+\s){2,4}-\s(?:președinte|judecător)(?!\p{L})|Completul de judecată,)/u;
const LETTERS = [...'abcdefghijklmnopqrsștțuvwxyz'];
// Numerotarea unui text: „(4) Statul …”, „d) …”, „12. Societățile …”; „art. 144 lit. c) din …” nu e numerotare.
const REFERENCE = '(?<!(?:[Nn]r|[Aa]rt|[Aa]lin|[Ll]it|[Pp]ct|[Pp]ag|[Cc]ap)\\.\\s)';
const NUMBERINGS = [
  { mark: '\\((\\d+)(?:\\^\\d+)?\\)\\s+["„]?\\p{Lu}', from: '(?:^|\\s)', next: (n) => Number(n) + 1 },
  { mark: '([a-zșț])(?:\\^\\d+)?\\)\\s+\\S', from: '(?:^|[.;:]\\s)', next: (x) => LETTERS[LETTERS.indexOf(x) + 1] },
  { mark: '(\\d+)\\.\\s+["„]?\\p{Lu}', from: '(?:^|[.;:]\\s|-\\s)', next: (n) => Number(n) + 1 },
].map(({ mark, from, next }) => ({ first: new RegExp(AFTER_SENTENCE + REFERENCE + mark, 'u'), all: new RegExp(from + REFERENCE + mark, 'gu'), next }));

/** În citat: s-a deschis o ghilimea care nu s-a închis („Reproducem art. 40: "Art. 40 - (1) …”). */
function insideQuote(t) {
  let depth = 0;
  for (const m of t.matchAll(/[„“”"«»]/g)) {
    const opens = m[0] === '„' || m[0] === '«' || (m[0] === '"' && /^$|[\s(]/.test(t[m.index - 1] ?? '') && /\S/.test(t[m.index + 1] ?? ''));
    depth = Math.max(0, depth + (opens ? 1 : -1));
  }
  return depth > 0;
}

/**
 * Unde se termină nota, în paragraful de sub „Notă ...”; lungimea lui, dacă e toată notă. În textele preluate dintr-o copie a
 * portalului, paragraful are și ce urma în act: „… nr. 666 din 16 iulie 2025. (5) În România, respectarea Constituției …”.
 * Îl tăiem doar unde se vede că vorbește iar actul: numerotarea merge mai departe de unde rămăsese deasupra notei
 * (`before`), urmează semnătura sau nota are o formă cunoscută. Un alineat citat în notă rămâne în notă.
 */
function noteEnd(t, before) {
  const ends = [REJECTION.exec(t)?.[0].length, SIGNATURE.exec(t)?.index, COURT.exec(t)?.index].filter((x) => x > 0);
  for (const { first, all, next } of NUMBERINGS) {
    const m = first.exec(t);
    // Numerele care încep în notă („… se aplică astfel: a) …; b) …”) sunt ale ei.
    if (!m || t.slice(0, m.index).match(all) || insideQuote(t.slice(0, m.index))) continue;
    const last = [...before.matchAll(all)].at(-1)?.[1];
    const due = last == null ? null : String(next(last));
    // Nota despre alin. 4, scos din text: urmează (5), nu (4).
    const skipped = due != null && new RegExp(`alin\\S*\\s\\(?${due}(?!\\d)`).test(t.slice(0, m.index)) ? String(next(due)) : null;
    // La începutul textului sau după două puncte („… care vor cuprinde: ----”) numerotarea începe.
    const starts = (!before || /:[\s─_=*.-]*$/.test(before)) && /^[1a]$/.test(m[1]);
    if (starts || (due != null && [due, skipped].includes(m[1]))) ends.push(m.index);
  }
  return ends.length ? Math.min(...ends) : t.length;
}

// O „notă” mai lungă are aproape sigur și text din act: rămâne paragraf obișnuit, cu `glued` (ca în date, contract v1.14), iar
// pagina spune că la început poate fi nota.
const LONG_NOTE = 2000;
const LIST_DASH = new RegExp(`${AFTER_SENTENCE}(?=- \\p{Ll})`, 'u');
/**
 * „Notă ...” de două ori la rând: sub al doilea stă de obicei o notă scurtă, „*) Funcționează la nivel de direcție generală.”,
 * dar uneori toată anexa („*) - probe de lucru ale instalațiilor …”, 19.349 de caractere la act-51955). Ce e lung rămâne text.
 */
function doubledNoteEnd(t, before) {
  const dash = LIST_DASH.exec(t)?.index;
  const end = Math.min(noteEnd(t, before), dash > 3 ? dash : t.length);
  return end <= 300 ? end : 0;
}

/**
 * Blocurile fără urmele paginii portalului: nota „(la 26-11-2022,” / „Litera i) … a fost modificată de …” / „)”, venită ca
 * trei paragrafe (și cu „...” după ea), devine un singur bloc `note` (cu `amend`); „Notă ...” devine începutul notei de sub
 * el (noteEnd), iar ce urmează după ea rămâne textul actului; „ ...” de la capătul paragrafelor dispare. Tabelele rămân cum sunt.
 */
export function tidyBlocks(blocks, { annex = false } = {}) {
  const out = [];
  const isP = (b) => b && (!b.t || b.t === 'p');
  const text = (b) => String(b.text ?? '').trim();
  const tidy = (b) => {
    const t = text(b);
    const cut = t.replace(annex ? FOLD_MARK_ANNEX : FOLD_MARK, '').replace(STRAY_SPACE, '');
    return cut === t ? b : { ...b, text: cut };
  };
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (!isP(b)) {
      out.push(b);
      continue;
    }
    const close = NOTE_OPEN.test(text(b)) && [1, 2].find((k) => isP(blocks[i + k]) && text(blocks[i + k]) === ')');
    if (close) {
      // „(la …,” și „)” fără nimic între ele: nota era despre un capitol și a rămas ca titlu (isNoteHeading).
      if (close === 2) out.push({ t: 'note', amend: true, text: `${text(b)} ${text(blocks[i + 1])})` });
      i += close;
      if (isP(blocks[i + 1]) && text(blocks[i + 1]) === '...') i++;
    } else if (text(b) === 'Notă ...') {
      if (!isP(blocks[i + 1]) || NOTE_OPEN.test(text(blocks[i + 1])) || text(blocks[i + 1]) === 'Notă ...') continue;
      // Marcat deja în date: nu-l mai tăiem, altfel amândouă bucățile ar avea `glued`, iar pagina ar spune de două ori același lucru.
      if (blocks[i + 1].glued) continue;
      const before = blocks.slice(0, i).filter(isP).map(text).join(' ');
      const t = text(blocks[++i]);
      const end = i > 1 && text(blocks[i - 2] ?? {}) === 'Notă ...' ? doubledNoteEnd(t, before) : noteEnd(t, before);
      if (end > LONG_NOTE) out.push(tidy({ ...blocks[i], text: t.slice(0, end).trim(), glued: true }));
      else if (end) out.push({ t: 'note', text: `Notă: ${text(tidy({ text: t.slice(0, end).trim() }))}` });
      if (end < t.length) out.push(tidy({ ...blocks[i], text: t.slice(end).trim() }));
    } else out.push(tidy(b));
  }
  return out;
}

/**
 * Cât din textul unor elemente e notă a portalului (0–1). Istoricul modificărilor („(la …)”) și ce lipsește din copia noastră nu
 * intră în socoteală; un tabel e text al actului, dacă datele nu-l dau ca parte a unei note. Peste jumătate, nota e tot ce are
 * cititorul de citit („Raportul se publică în Monitorul Oficial nr. 775 bis”) și pagina o scrie cu litera textului.
 */
export function noteShare(items) {
  let notes = 0;
  let law = 0;
  const walk = (u) => {
    for (const b of u?.blocks || []) {
      if (b.amend || b.t === 'missing') continue;
      const chars = b.t === 'table' ? (b.rows || []).flat().join(' ').length : (b.text || '').length;
      if (b.t === 'note' || b.note) notes += chars;
      else law += chars;
    }
    (u?.children || []).forEach(walk);
  };
  for (const it of items) walk(it.u);
  return notes / (notes + law || 1);
}

export function tidyUnit(u, annex = /^anexa/.test(u?.id ?? '')) {
  if (!u || typeof u !== 'object') return u;
  return {
    ...u,
    ...(u.blocks ? { blocks: tidyBlocks(u.blocks, { annex }) } : {}),
    ...(u.children?.length ? { children: u.children.map((c) => tidyUnit(c, annex)) } : {}),
  };
}

// ---------------------------------------------------------------- titlurile

/** O notă de modificare citită de convertor ca titlu: „Capitolul I | din Titlul II a fost completat de Punctul 2 …”. */
export const isNoteHeading = (it) => /(?:^|\s)a(?:u)? fost (?:modificat|completat|introdus|abrogat|eliminat|renumerotat|înlocuit|reintrodus|suspendat)/i.test(it.title || '');

/** Eticheta și denumirea unui titlu; „Capitolul III | ^1 Norme …” e Capitolul III^1. */
function headingText(it) {
  const m = /^(\^\d+)\s*(.*)$/s.exec(it.title || '');
  return m ? { label: `${it.label}${m[1]}`, title: m[2] } : { label: it.label || '', title: it.title || '' };
}

/** Șirurile lungi de goluri, scurtate: pe zeci de mii de rânduri goale la rând, o căutare cu `\s*` ar ține serverul secunde întregi. */
export const squeeze = (t) => t.replace(/\s{20,}/g, (m) => (m.includes('\n') ? '\n' : ' '));

const ROMAN = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
export const romanToInt = (r) => [...r.toLowerCase()].reduce((n, ch, i, a) => (ROMAN[ch] < (ROMAN[a[i + 1]] ?? 0) ? n - ROMAN[ch] : n + ROMAN[ch]), 0);

// „Partea civil(ă)” nu e Partea a CLIII-a: literele trebuie să fie chiar un număr roman.
const ROMAN_NUMBER = /^m{0,3}(?:cm|cd|d?c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})$/;

/** „Capitolul l”, scris cu litera l în loc de I. */
export const romanLabel = (label) => label.replace(/(?<=\s)[IVXl]*l[IVXl]*(?![\p{L}\d])/gu, (x) => x.replaceAll('l', 'I'));

function headingSegment(label) {
  // „Titlul c)” e o literă, nu suta romană.
  const [name, sup] = romanLabel(label).split('^');
  if (/\s[cdm](?![\p{L}\d])/u.test(name)) return null;
  const m = /^(partea|cartea|titlul|capitolul|sectiunea|subsectiunea|paragraful) (?:a )?([ivxlcdm]+|\d+)\b/.exec(norm(name));
  if (!m || !/^\d/.test(m[2]) && !ROMAN_NUMBER.test(m[2])) return null;
  // „Secțiunea C”, după A și B, nu e a suta: niciun act nu are atâtea, iar C, D, L și M singure sunt mereu litere.
  return `${m[1]}-${/^(?:\d|[cdlm]$)/.test(m[2]) ? m[2] : romanToInt(m[2])}${sup ? `^${parseInt(sup, 10)}` : ''}`;
}

/** Titlurile primesc id-uri după locul lor („titlul-4/capitolul-3”), ca să se poată lega; notele citite ca titluri, `note`. */
export function withHeadings(items) {
  const at = [];
  const seen = new Set();
  let n = 0;
  return items.map((it) => {
    if (it.k !== 'h') return it;
    if (isNoteHeading(it)) return { k: 'note', text: `${it.label} ${it.title}`.replace(/\s+,/g, ',') };
    n++;
    const { label, title } = headingText(it);
    const level = Math.max(1, it.level || 1);
    at.length = level;
    at[level - 1] = headingSegment(label) ?? `parte-${n}`;
    let id = at.filter(Boolean).join('/');
    if (seen.has(id)) id = `${id}-${n}`;
    seen.add(id);
    return { k: 'h', level, label, title, id };
  });
}

// ---------------------------------------------------------------- paginile

const idOf = (it) => it.u?.id || it.id;
const sizeOf = (it) => (it.k === 'u' ? (it.u ? JSON.stringify(it.u).length : it.n || 0) : 100);

/** Împarte elementele documentului în pagini de ~PAGE_CHARS, la granița unităților de vârf; titlurile rămân cu ce urmează. */
export function paginate(items) {
  const pages = [[]];
  let size = 0;
  for (const it of items) {
    const n = sizeOf(it);
    const page = pages[pages.length - 1];
    if (size + n > PAGE_CHARS && page.some((x) => x.k === 'u')) {
      const next = [];
      while (page[page.length - 1].k !== 'u') next.unshift(page.pop());
      pages.push(next);
      size = 0;
    }
    pages[pages.length - 1].push(it);
    size += n;
  }
  return pages;
}

/** Eticheta unei unități din id, când unitatea nu e încărcată: art-5^1 → Articolul 5^1. */
export function labelFromId(id) {
  let m;
  if (id === 'art-unic') return 'Articol unic';
  if ((m = /^art-(.+)$/.exec(id))) return `Articolul ${m[1]}`;
  if (id === 'anexa') return 'Anexa';
  if ((m = /^anexa-([^/]+)$/.exec(id))) return `Anexa nr. ${m[1]}`;
  if (id === 'preambul') return 'Preambul';
  if (id === 'formula') return 'Formula de încheiere';
  if (id === 'dispozitiv') return 'Ce a hotărât Curtea';
  if ((m = /^opinie-(\d+)$/.exec(id))) return `Opinia nr. ${m[1]}`;
  return id;
}
// Deciziile instanțelor: motivarea stă în `preambul`, ce a hotărât Curtea în `dispozitiv`, semnăturile în `formula`, iar
// opiniile judecătorilor în `opinie-1`, `opinie-2` … („Opinie separată”, „Opinie concurentă”). Datele de dinainte nu au
// `dispozitiv`: acolo nimic nu se schimbă.
const COURT_LABELS = { preambul: 'Motivarea', formula: 'Semnăturile' };
export const hasRuling = (items) => items.some((it) => it.k === 'u' && (it.u?.id ?? it.id) === 'dispozitiv');
/** Într-o decizie, „Preambul” și „Formula finală” au nume pe înțeles (`as`, luat și de unitatea încărcată). */
export const courtLabels = (items) => (hasRuling(items) ? items.map((it) => (it.k === 'u' && COURT_LABELS[it.u?.id ?? it.id] ? { ...it, as: COURT_LABELS[it.u?.id ?? it.id] } : it)) : items);

/** Eticheta unei unități din cuprins: a unității încărcate, a elementului (v1.8, „Articolul I”), altfel din id. */
export const itemLabel = (it) => it.as || it.u?.label || it.label || labelFromId(idOf(it));
export const isArticle = (it) => it.k === 'u' && (it.u ? it.u.kind === 'articol' : /^art-/.test(it.id || ''));

/** Id-urile articolelor scrise cu cifre romane („Articolul II” e art-2), sau null când actul nu are. */
export function romanArticles(items) {
  const ids = items.filter((it) => isArticle(it) && /^Articolul [IVXLC]+(?:\^\d+)?$/.test(itemLabel(it))).map(idOf);
  return ids.length ? new Set(ids) : null;
}

/**
 * Notele care spun când a intrat un articol în text, dar stau în afara lui: „Capitolul IV a fost completat de … LEGEA nr. 58
 * din 8 aprilie 2019” urmează după articolul adăugat; sub un titlu, e a tuturor articolelor lui. Id-ul articolului → notele.
 */
export function addedNotes(items) {
  const out = new Map();
  let above = [];
  let last = null;
  const add = (it, notes) => out.set(idOf(it), [...(out.get(idOf(it)) ?? []), ...notes]);
  for (const it of items) {
    if (it.k === 'note') {
      if (!/\sa\s+fost\s+(?:introdus|completat|modificat)/u.test(it.text ?? '')) continue;
      if (last?.k === 'h') above.push({ level: last.level, note: it });
      else if (last && isArticle(last)) add(last, [it]);
      continue;
    }
    if (it.k === 'h') above = above.filter((x) => x.level < it.level);
    else if (isArticle(it) && above.length) add(it, above.map((x) => x.note));
    last = it;
  }
  return out;
}

/** „art. 7–12”, „art. 7”, sau null, pentru articolele dintr-o listă de elemente. */
export function articleRange(items) {
  const arts = items.filter(isArticle).map((it) => itemLabel(it).replace(/^Articolul?\s+/i, ''));
  if (!arts.length) return null;
  const [a, b] = [arts[0], arts[arts.length - 1]];
  return a === b ? `art. ${a}` : `art. ${a}–${b}`;
}

export const isAnnex = (it) => it.k === 'u' && /^anexa/.test(idOf(it) ?? '');

/** „anexele 5–12”, „anexa 5”, sau null, pentru anexele numerotate dintr-o listă de elemente. */
export function annexRange(items) {
  const ns = items.filter(isAnnex).map((it) => /^anexa-([^/]+)$/.exec(idOf(it))?.[1]).filter(Boolean);
  if (!ns.length) return null;
  return ns.length === 1 ? `anexa ${ns[0]}` : `anexele ${ns[0]}–${ns.at(-1)}`;
}

/**
 * Un document deschis pentru pagini: elementele cu id-uri pe titluri, paginile și pagina fiecărui id. Unitățile grele
 * rămân referințe (docShallow); pagina le încarcă doar pe ale ei.
 */
export function openText(g, hash) {
  const doc = g.docShallow(hash);
  const items = withHeadings(doc.items || []);
  const pages = paginate(items);
  const pageOf = new Map();
  pages.forEach((page, i) => page.forEach((it) => idOf(it) && !pageOf.has(idOf(it)) && pageOf.set(idOf(it), i + 1)));
  return { doc, items, pages, pageOf, articles: items.filter(isArticle).length };
}

/** Elementele cuprinsului: titlurile cu articolele lor, și unitățile din afara articolelor; fără titluri, toate unitățile. */
export function contents(items) {
  const hasHeadings = items.some((it) => it.k === 'h');
  const out = [];
  items.forEach((it, i) => {
    if (it.k === 'h') {
      let j = i + 1;
      while (j < items.length && !(items[j].k === 'h' && items[j].level <= it.level)) j++;
      out.push({ id: it.id, level: it.level, label: it.label, title: it.title, range: articleRange(items.slice(i + 1, j)) });
    } else if (it.k === 'u' && (!hasHeadings || !isArticle(it))) out.push({ id: idOf(it), article: isArticle(it), annex: isAnnex(it), label: itemLabel(it) });
  });
  return out;
}

// ---------------------------------------------------------------- articolul cerut

/** Id-ul unei unități; literele „ș)” și „ț)” își țin diacriticele (`art-7/alin-1/lit-ș`), ca „s)” și „t)” să rămână altele. */
export const UNIT_ID = /^[a-z0-9ăâîșț^/-]{1,80}$/;
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** Ce scrie cititorul în „Mergi la articolul” („15”, „art. 5^1”, „5 indice 1”, „IV”, „anexa 2”) sau un id („art-15/alin-2”) → id. */
export function askedUnit(q) {
  const t = commaBelow(String(q ?? '').normalize('NFC').trim().toLowerCase())
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (s) => `^${[...s].map((c) => SUP.indexOf(c)).join('')}`)
    .replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1')
    .replace(/\s*(?:\^|indice)\s*/g, '^')
    .replace(/\s+/g, ' ');
  if (!t || t.length > 80) return null;
  if (/^(?:[a-z]+-.+|anexa(?:\/.+)?|preambul|formula|dispozitiv(?:\/.+)?)$/.test(t) && UNIT_ID.test(t)) return t;
  const court = askedCourtUnit(norm(t));
  if (court) return court;
  let m;
  if ((m = /^anexa (?:nr\.? ?)?(\d+(?:\^\d+)?)$/.exec(t))) return `anexa-${m[1]}`;
  if ((m = /^(?:art(?:icolul|icol)?\.? ?)?(\d+(?:\^(?:\d+[a-z]?|[a-z]))?|unic|[ivxlc]+)(?:,? ?alin(?:eatul)?\.? ?\(?(\d+(?:\^\d+)?)\)?)?$/.exec(t)))
    return `art-${/^[ivxlc]+$/.test(m[1]) ? romanToInt(m[1]) : m[1]}${m[2] ? `/alin-${m[2]}` : ''}`;
  return null;
}

/** Părțile unei decizii, cerute pe nume: „dispozitivul”, „ce a hotărât Curtea”, „motivarea”, „opinia separată 2”. */
function askedCourtUnit(t) {
  if (/^(?:dispozitiv(?:ul)?|(?:ce a )?hotarat(?: curtea)?|hotararea curtii)$/.test(t)) return 'dispozitiv';
  if (/^(?:motivarea?|considerente(?:le)?)$/.test(t)) return 'preambul';
  if (/^semnaturi(?:le)?$/.test(t)) return 'formula';
  const m = /^opini[ea](?: (separata|concurenta))?(?: (\d+))?$/.exec(t);
  return m && (m[1] ? `opinie-${m[1]}${m[2] ? `-${m[2]}` : ''}` : `opinie-${m[2] ?? 1}`);
}

/** Numărul din numele unei anexe („Anexa nr. IV” → „4”), sau null. */
function annexNumber(label) {
  const m = /^anex\S*\s+(?:nr\.?\s*)?(\d+(?:\^\d+)?[a-z]?|[ivxlc]+)(?![\p{L}\d])/iu.exec(label ?? '');
  return m && (/^\d/.test(m[1]) ? m[1].toLowerCase() : String(romanToInt(m[1])));
}

/**
 * Id-ul de azi al unei anexe cerute cu cel vechi: „anexa”, când anexele au acum numere, e prima dintre ele; „anexa-1”, când
 * textul are o singură anexă, „anexa”, e ea, dacă numele ei nu poartă alt număr. Celelalte id-uri rămân cum sunt.
 */
export function currentId(items, id) {
  const [head, ...rest] = (id ?? '').split('/');
  // „opinie-separata-2”: a doua opinie cu numele acesta; id-ul ei numără toate opiniile.
  const opinion = /^opinie-(separata|concurenta)(?:-(\d+))?$/.exec(head);
  if (opinion) {
    const named = items.filter((it) => /^opinie-/.test(idOf(it) ?? '') && norm(itemLabel(it)).split(' ')[1] === opinion[1]);
    const it = named[Number(opinion[2] ?? 1) - 1];
    return it ? [idOf(it), ...rest].join('/') : id;
  }
  if (!/^anexa(?:-|$)/.test(head)) return id;
  const annexes = items.filter(isAnnex);
  if (annexes.some((it) => idOf(it) === head)) return id;
  let now = null;
  if (head === 'anexa') now = annexes[0];
  else if (annexes.length === 1 && idOf(annexes[0]) === 'anexa' && [null, head.slice(6)].includes(annexNumber(itemLabel(annexes[0])))) now = annexes[0];
  return now ? [idOf(now), ...rest].join('/') : id;
}

/** Pagina unui id cerut: a lui, dacă e unitate de vârf sau titlu, altfel a unității care îl conține; null dacă nu e în text. */
export function pageOfUnit(text, id) {
  const segs = id.split('/');
  for (let n = segs.length; n > 0; n--) {
    const page = text.pageOf.get(segs.slice(0, n).join('/'));
    if (page) return page;
  }
  return null;
}

// Începutul unui articol scris în alt loc decât la rândul lui: „Art. 12. - (1) …”, „Articolul II Formele cooperării”,
// „„Articolul 12” singur pe rând. „Articolul 12 se modifică …” și „art. 12 din Legea nr. …” sunt trimiteri.
const INNER_ARTICLE = /^[„"”«]?\s*(?:Articolul|ARTICOLUL|Articol|ARTICOL|Art\.?|ART\.?)\s+(\d+(?:\.\d{3})?(?:\^\d+[a-z]?)?|[IVXLC]+(?:\^\d+)?|unic|UNIC)(?:\s*(?:[.:–—-]|$|\(\d)|\s+(?:[„"”«]?\p{Lu}|\d+\.\s))/u;

/**
 * Articolele din interiorul unei unități, pe blocuri: ale regulamentului dintr-o anexă, ale protocolului aprobat sau citate
 * din legea pe care actul o modifică ori într-o notă. Id-ul spune unde stau, `anexa-1/art-12`, `art-2/art-12` (contract
 * §4.3), ca să nu treacă drept articole ale actului.
 */
export function innerArticles(unitId, blocks) {
  const seen = new Set();
  return (blocks || []).map((b) => {
    if (b.t && b.t !== 'p' && b.t !== 'note') return null;
    for (const line of String(b.text ?? '').split('\n')) {
      const m = INNER_ARTICLE.exec(line.trimStart());
      if (!m) continue;
      const id = `${unitId}/art-${m[1].replace('.', '').replace(/^[IVXLC]+/, (r) => romanToInt(r)).toLowerCase()}`;
      if (seen.has(id)) continue;
      seen.add(id);
      return id;
    }
    return null;
  });
}

/**
 * Unde mai e scris articolul cerut, când actul nu are unul al lui: în ce unități (încărcate), cu id-ul de acolo. `own`: e al
 * actului, fiindcă doar una dintre anexele lui (un regulament, niște norme) are un articol cu acest număr.
 */
export function articleElsewhere(items, id) {
  const article = /^art-[^/]+/.exec(id ?? '')?.[0];
  const list = !article ? [] : items.flatMap((it) => (it.k === 'u' && it.u && innerArticles(it.u.id, it.u.blocks).includes(`${it.u.id}/${article}`) ? [{ id: `${it.u.id}/${article}`, unit: it.u.id, label: itemLabel(it) }] : []));
  return { list, own: list.length === 1 && /^anexa/.test(list[0].unit) ? list[0] : null };
}

/** Unitățile atât de mari încât conțin sigur mai mult decât spune numele lor (articole pe care convertorul nu le-a despărțit). */
const OVERSIZED = 60_000;
export const oversizedUnits = (items) =>
  items.filter((it) => it.k === 'u' && !/^anexa/.test(idOf(it)) && sizeOf(it) > OVERSIZED).map((it) => ({ id: idOf(it), label: itemLabel(it), chars: sizeOf(it) }));

// ---------------------------------------------------------------- deciziile Curții Constituționale

/** Ce a hotărât Curtea, din dispozitiv: „admite excepția de neconstituționalitate”; soluțiile diferite, unite; altfel null. */
export function courtOutcome(items) {
  // Contract v1.14: hotărârea are unitatea ei; se citește numai ea, de la început: sunt și „Decide:”, „HOTĂRĂȘTE:”.
  const part = items.filter((it) => it.u?.id === 'dispozitiv');
  const text = (part.length ? part : items).flatMap((it) => (it.u?.blocks || []).map((b) => squeeze(b.text || ''))).join('\n');
  const at = part.length ? 0 : text.search(/D\s?E\s?C\s?I\s?D\s?E\s*:?\s/);
  if (at < 0) return null;
  // „Admite, în parte, excepția”, „Respinge ca vădit nefondată excepția”, „Respinge recursul” (deciziile de până în 1997)
  // Opinia separată vine după dispozitiv și poate spune contrariul („Admite sesizarea”, la decizie-ccr-455-2021).
  const opinion = text.slice(at).search(/\bOPINI[EI]\s+(?:SEPARAT|CONCUREN)|(?<=^|\n)\s*Opini[ei] (?:separat|concuren)/);
  const ruling = opinion > 0 ? text.slice(at, at + opinion) : text.slice(at);
  const said = ruling.matchAll(/(?<!\p{L})(Admite|Respinge)((?: ?,? în parte ?,?)?(?: ?,? cu (?:majoritate|unanimitate) de voturi ?,?)?(?: ?,? ca [\p{L}, ]{3,60}?)?) (excep[țţ]i(?:a|ile)|obiec[țţ]i(?:a|ile)|sesiz[ăa]r(?:ea|ile)|cerer(?:ea|ile)|contesta[țţ]i(?:a|ile)|recurs(?:ul|urile))(?!\p{L})((?: de neconstitu[țţ]ionalitate)?)/gu);
  const tidy = (s) => s.replace(/ţ/g, 'ț').replace(/ ,/g, ',');
  return [...new Set([...said].map(([, verb, as, what, of]) => tidy(`${verb.toLowerCase()}${as} ${what}${of}`)))].join('; ') || null;
}
