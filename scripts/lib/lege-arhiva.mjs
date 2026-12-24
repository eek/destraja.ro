// Textul în vigoare din biblioteca noastră de acte (destraja.ro/acte), citit din copia locală a arhivei
// (scripts/trimiteri/sync-acte.mjs), fără rețea. Un act iese ca listă de articole, cu forma ca pe portal:
// { num, label, content, notes }.
//
// Copia are defecte de convertire: articole rămase în preambul sau lipite în articolul dinaintea lor, note ale portalului
// urmate de textul altui act, ca rânduri obișnuite, articole citate luate drept ale actului. Un articol pe care nu-l putem
// separa sigur iese cu `unsure` și motivul, nu cu textul: poate îl are sursa următoare (lege-surse.mjs), iar dacă nu,
// analiza află că lipsește. Pe 23 decembrie 2026 erau așa 1 din 5 articole atinse de proiecte.
import path from 'node:path';
import { ACTE_DIR, hasActeArchive } from '../trimiteri/paths.mjs';
import { Generation } from '../../acte-server/lib/data.mjs';
import { numberNorm } from '../../acte-server/lib/norm.mjs';
import { romanToInt } from '../../acte-server/lib/textul.mjs';

/** Tipul actului din baza analizei → felul lui în arhivă. */
export const KIND = { LEGE: 'lege', 'ORDONANȚĂ DE URGENȚĂ': 'oug', ORDONANȚĂ: 'og', HOTĂRÂRE: 'hg', 'DECRET-LEGE': 'decret-lege' };

/** Generația din copia locală, deschisă doar pentru citire; null fără copie. */
export function openArchive(dir = ACTE_DIR) {
  return hasActeArchive(dir) ? new Generation(path.join(dir, 'current'), path.join(dir, 'blobs')).open() : null;
}

/** Actul din arhivă, sau null când lipsește ori sunt mai multe cu același număr. Textul unui cod e pe rândul codului. */
export function findAct(g, { tipAct, numar, an }) {
  const ids = new Set(g.q.cite.all(KIND[tipAct] ?? '', numberNorm(numar), Number(an), Number(an)).map((r) => r.id));
  if (ids.size !== 1) return null;
  const act = g.byId([...ids][0]);
  return g.codePair(act)?.code ?? act;
}

// ─── Rândurile unui articol ─────────────────────────────────────────────────────────────────────────────────────

// Alineatul „(2^1)”, litera „a)”, „aa)”, „d^1)”, punctul „12.” de la începutul rândului.
const MARK = /^(?:\((\d{1,3})(?:\^(\d+))?\)|([a-zăâîșț]{1,2})(?:\^(\d+))?\)|(\d{1,3})(?:\^(\d+))?[.)](?=\s))/u;
const LETTERS = 'aăâbcdefghiîjklmnopqrsștțuvwxyz';
function markOf(line) {
  const m = MARK.exec(line);
  if (!m) return null;
  const [kind, base, sup] = m[1] ? ['alin', Number(m[1]), m[2]] : m[3] ? ['lit', (m[3].length - 1) * 100 + LETTERS.indexOf(m[3].at(-1)), m[4]] : ['pct', Number(m[5]), m[6]];
  return { kind, base, sup: Number(sup ?? 0) };
}
/** Marcajul continuă numerotarea articolului de până acum: „(3)” după „(2)”, „(2^1)” după „(2)”, „c)” după „b)”. */
function follows(m, last) {
  const prev = last[m.kind];
  if (!prev) return m.kind !== 'alin' && m.sup === 0 && m.base === (m.kind === 'lit' ? 0 : 1);
  // „ă)” și „â)” lipsesc din multe enumerări: de la „a)” la „b)” sunt trei litere.
  return m.base === prev.base ? m.sup > prev.sup : m.sup <= 1 && m.base > prev.base && m.base <= prev.base + (m.kind === 'lit' ? 3 : 1);
}

// Butonul de pliere al portalului, rămas între două puncte lipite: „…comun; ... 3. dialog social…”.
const FOLD = /\s\.\.\.\s+(?=\(?(?:\d{1,3}|[a-zăâîșț]{1,2}|[ivx]{1,4})(?:\^\d+)?[.)]\s)/gu;
const FOLDED = new RegExp(FOLD.source, 'u');
const FOLD_ENDS = /^(?:\.\.\.\s+)+|(?:\s+\.\.\.)+$/g;
const AMEND_NOTE = /^\(la \d{2}-\d{2}-\d{4}\b/;
// „Articolul 7” sau „Art. 7. - …” pe rândul lui, în alt articol: articolul următor, lipit la convertire.
const INNER_HEAD = /^(?:Articolul|ARTICOLUL|Art\.|ART\.)\s+(?:\d{1,3}(?:\.\d{3})+|\d+|([IVXLC]+)|unic)(?:\s*\^\s*\d+[a-z]?)?(?:\s*[a-z]\))?\s*(?:$|\.?\s*[-–—]\s|\.\s*$)/u;
// Un articol care schimbă alte legi le citează articolele, cu titlurile lor cu tot. Un „Articolul I^1” în „Articolul I” e însă
// chiar următorul: legile citate au articolele cu cifre arabe.
const AMENDS_OTHER = /\bse\s+(?:modific|complet|introduc|abrog|înlocui)|\b(?:va|vor)\s+avea\s+următo|următo\p{L}+\s+(?:cuprins|conținut)/iu;
const ANNOUNCES = /(?:cuprins|conținut|urmează)[^:]{0,40}:\s*$/iu;

// Titlul care urmează după articol („§ 3. Depășirea”, „Rolul Guvernului”, „B. Organizarea la nivel național”) a rămas uneori
// la coada lui: rânduri scurte, fără punct la sfârșit, după o propoziție încheiată.
const NEXT_TITLE = /^(?:\*+$|(?:§|PARAGRAFUL|Paragraful|Secțiunea)\s*\d|(?:§|\p{Lu}|\d+\.\s+\p{Lu})[^\n]{0,300}(?<![.;:,!?)”"»\d])$)/u;
// Mențiunea despre directive și formula de adoptare de la sfârșitul legii nu sunt textul ultimului articol.
const CLOSING = /^(?:\*?\)?\s*Prezent(?:a|ul)\s+(?:\p{L}+\s+){1,5}transpun(?:e|\s)|Aceast[ăa] lege a fost adoptat[ăa] de)/u;
const ADOPTED = /\s+(?=Aceast[ăa] lege a fost adoptat[ăa] de)/gu;
function withoutTail(lines) {
  let end = lines.length;
  while (end > 1 && end > lines.length - 4 && NEXT_TITLE.test(lines[end - 1])) end--;
  if (end < lines.length && !/[.;!?”"»)]$/.test(lines[end - 1])) end = lines.length;
  const closing = lines.findIndex((l, i) => i > 0 && CLOSING.test(l));
  return lines.slice(0, closing > 0 ? Math.min(end, closing) : end);
}

/**
 * Textul și notele unui articol, din blocurile lui. `unsure`: de ce nu putem spune unde se termină legea și unde începe o
 * notă sau alt articol; atunci textul nu se dă nimănui.
 */
export function articleOf(unit) {
  const lines = [];
  const notes = [];
  const last = {};
  let afterNote = null;
  let unsure = null;
  const mixed = 'o notă a portalului e amestecată cu textul articolului';
  const addNote = (text) => {
    notes.push(text.replace(/\s+([,;.)])/g, '$1'));
    // „(la 26-11-2022, … a fost modificat de …)” e închisă în paranteza ei; o „Notă:” poate continua pe rândurile următoare.
    if (AMEND_NOTE.test(text)) {
      if (!/\)$/.test(text)) unsure ??= mixed;
      return;
    }
    // „Notă: Decizie de respingere: … 2026. ... 5. pe data depunerii…”: punctele articolului au rămas în notă.
    if (FOLDED.test(text)) unsure ??= mixed;
    afterNote = { open: /:$/.test(text) };
  };
  for (const b of unit.blocks ?? []) {
    if (b.t === 'note') {
      addNote(String(b.text ?? '').trim());
      continue;
    }
    // Tabelul sau imaginea dintr-o notă (`note`) e tot al ei; un paragraf lipit de o notă (`glued`) nu dovedește nimic.
    if (b.note) continue;
    if (b.glued) unsure ??= mixed;
    if (b.t === 'missing') {
      unsure ??= 'o parte din articol lipsește din copia noastră';
      continue;
    }
    const table = b.t === 'table' || b.t === 'pre'; // o schemă desenată din linii nu are alineate, ca un tabel
    const text = b.t === 'pre' ? String(b.text ?? '') : table ? (b.rows ?? []).map((r) => r.join(' | ')).join('\n') : String(b.text ?? '').replace(FOLD, '\n').replace(ADOPTED, '\n');
    for (const raw of text.split('\n')) {
      const line = raw.replace(FOLD_ENDS, '').trim();
      if (!line || line === '...') continue;
      if (AMEND_NOTE.test(line)) {
        addNote(line);
        continue;
      }
      const mark = table ? null : markOf(line);
      if (afterNote) {
        if (afterNote.open || !mark || !follows(mark, last)) unsure ??= mixed;
        afterNote = null;
      }
      const inner = INNER_HEAD.exec(line);
      if (inner && ((inner[1] && isRoman(labelNum(unit.label) ?? '')) || !AMENDS_OTHER.test(lines.join('\n')))) unsure ??= 'alt articol e lipit de el în copia noastră';
      if (mark) {
        if (mark.kind === 'alin') delete last.lit, delete last.pct;
        last[mark.kind] = mark;
      }
      lines.push(line);
    }
  }
  return { content: withoutTail(lines).join('\n'), notes, ...(unsure && { unsure }) };
}

// ─── Articolele actului ─────────────────────────────────────────────────────────────────────────────────────────

const LABEL_NUM = /^(?:articol(?:ul)?|art\.?)\s*((?:[0-9]{1,3}(?:\.[0-9]{3})+|[0-9]+)(?:\^[0-9]+[a-z]?)?|[IVXLCDM]+(?:\^[0-9]+)?|unic)(?![\p{L}\d])/iu;
/** Numărul din eticheta articolului, ca în amendedArticles: „7^1”, „1270”, „iii”, „unic”. */
export const labelNum = (label) => LABEL_NUM.exec(label ?? '')?.[1].toLowerCase().replace(/\./g, '') ?? null;
const isRoman = (num) => /^[ivxlcdm]+(?:\^|$)/.test(num);
/** Numărul articolului ca în id-urile arhivei: „iii” → „3”, „unic” → „1”, „7^1” → „7^1”. */
export const plainNum = (num) => (num === 'unic' ? '1' : isRoman(num) ? num.replace(/^[a-z]+/, (r) => String(romanToInt(r))) : num);
function rankOf(num) {
  const [base, sup] = plainNum(num).split('^');
  // „295^28a” stă între 295^28 și 295^29.
  const [, n, letter] = /^(\d+)([a-z]?)$/.exec(sup ?? '0') ?? [, NaN, ''];
  return Number(base) + (Number(n) + (letter ? (letter.charCodeAt(0) - 96) / 27 : 0)) / 1000;
}

/**
 * Articolele care nu sunt ale actului: citate de o lege de modificare sau de o notă, ele ies din numerotare („17, 291, 18”)
 * ori au alte cifre (arabe între cele romane). Articolul dinaintea unuia citat e trunchiat: restul lui e după citat.
 * @returns {{ foreign: Set<number>, cut: Set<number>, broken: boolean }} poziții în `list`; `broken`: niciunul nu e sigur.
 */
export function strangers(list) {
  const foreign = new Set();
  const roman = list.filter((a) => isRoman(a.num)).length;
  const minority = Math.min(roman, list.length - roman);
  if (minority > 2) return { foreign, cut: new Set(), broken: true };
  if (minority) list.forEach((a, i) => isRoman(a.num) !== roman > list.length / 2 && foreign.add(i));
  for (let i = 1, prev = foreign.has(0) ? -1 : 0; i < list.length; i++) {
    if (foreign.has(i)) continue;
    const rank = rankOf(list[i].num);
    if (prev < 0 || rank > rankOf(list[prev].num)) {
      prev = i;
      continue;
    }
    // Numerotarea scade: sunt străine fie articolele dinainte cu numere mai mari, fie cele de după, care sunt mai puține.
    const before = [];
    for (let k = i - 1; k >= 0; k--) if (!foreign.has(k) && rankOf(list[k].num) >= rank) before.push(k);
    const after = [];
    for (let k = i; k < list.length && !(rankOf(list[k].num) > rankOf(list[prev].num)); k++) if (!foreign.has(k)) after.push(k);
    if (before.length < after.length) {
      before.forEach((k) => foreign.add(k));
      prev = i;
    } else after.forEach((k) => foreign.add(k));
  }
  const cut = new Set();
  for (const i of foreign) {
    let k = i - 1;
    while (k >= 0 && foreign.has(k)) k--;
    if (k >= 0) cut.add(k);
  }
  return { foreign, cut, broken: foreign.size > Math.max(4, list.length / 4) };
}

/**
 * Articolele unui document din arhivă (Generation.doc). Cele din anexe nu sunt ale actului și nu apar.
 * @returns {{ articles: { num, label, content, notes, unsure? }[], broken: string | null }}
 */
export function articlesOf(doc) {
  const units = (doc.items ?? []).filter((it) => it.k === 'u');
  const list = [];
  for (const it of units) {
    const label = it.u.label ?? it.label;
    const num = it.u.kind === 'articol' ? labelNum(label) : null;
    if (num) list.push({ num, label, ...articleOf(it.u) });
  }
  const unsplit = 'articolele actului nu sunt despărțite în copia noastră';
  // Articolul 1 a rămas în preambul: cele despărțite după el pot fi citate dintr-o notă, nu ale actului.
  const preamble = units.find((it) => it.id === 'preambul');
  const inPreamble = (preamble?.u.blocks ?? []).some((b) => (!b.t || b.t === 'p') && String(b.text ?? '').split('\n').some((l) => INNER_HEAD.test(l.trim()) || /^Articolul\s+(?:1|I|unic)\s/u.test(l.trim())));
  if (!list.length || (inPreamble && rankOf(list[0].num) > 1)) return { articles: [], broken: unsplit };
  const { foreign, cut, broken } = strangers(list);
  if (broken) return { articles: [], broken: unsplit };
  // „Contrasemnează^13):” dintr-un formular a fost luat drept sfârșitul legii: restul articolului a ajuns în formula finală.
  const formula = units.find((it) => it.id === 'formula')?.u.blocks ?? [];
  if (formula.reduce((n, b) => n + (b.t === 'note' ? 0 : JSON.stringify(b.text ?? b.rows ?? '').length), 0) > 3000) cut.add(list.length - 1);
  const articles = list.map((a, i) => (cut.has(i) ? { ...a, unsure: a.unsure ?? 'articolul citează alte legi și nu e întreg în copia noastră' } : a)).filter((a, i) => !foreign.has(i));
  // Textul nou al altei legi, despărțit ca articol: „… va avea următorul cuprins:” și, după el, „Articolul 46^1”.
  for (let i = 0; i < articles.length - 1; i++) if (ANNOUNCES.test(articles[i].content)) articles[i + 1].unsure ??= 'poate fi un articol citat din altă lege';
  return { articles, broken: null };
}

// ─── Ce s-a schimbat după formă ─────────────────────────────────────────────────────────────────────────────────

const EFFECTS = new Set(['modifica', 'completeaza', 'abroga', 'suspenda', 'proroga', 'rectifica', 'aproba_cu_modificari', 'ccr_admite']);
// Relațiile lipsesc uneori la actele recente (pe 23 decembrie 2026, OUG nr. 52/2026 nu avea niciuna, deși schimbă Codul
// fiscal): de aceea citim și textele din ultimul an, ca pe ale proiectelor.
const SCAN_DAYS = 365;
/**
 * Abrogări căzute, pe care biblioteca le dă încă drept bune: „actul abrogat ← actul care abrogă”. Decizia CCR nr. 198/2021
 * (M. Of. nr. 421 din 21 aprilie 2021): legea de aprobare a OUG nr. 91/2019 și ordonanța „sunt neconstituționale, în ansamblul
 * lor”, deci Legea nr. 556/2004 (Institutul Revoluției Române) n-a fost abrogată.
 */
const FALLEN_REPEALS = new Set(['lege-556-2004 ← oug-91-2019']);
export const repealFell = (act, by) => FALLEN_REPEALS.has(`${act.slug} ← ${by.slug}`);
const addDays = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Textul unui document, pentru changedArticles: rândurile, cu titlurile articolelor, fără note, câte o instrucțiune pe rând. */
const plainDoc = (doc) =>
  (doc.items ?? [])
    .map((it) => (it.k === 'u' ? [it.u.label, ...(it.u.blocks ?? []).filter((b) => b.t !== 'note').map((b) => b.text ?? '')].join('\n') : [it.label, it.title].filter(Boolean).join(' ')))
    .join('\n')
    .replace(FOLD, '\n')
    // „Articolul XVIII” și „din Ordonanța… se abrogă” au ajuns pe două rânduri: altfel ar părea abrogată toată ordonanța.
    .replace(/^(Articolul\s+[IVXLC\d]+(?:\^\d+)?)\n(?=(?:din|al|ale)\s)/gm, '$1 ')
    .replace(/(urmează\s*:)\s+(?=1\.\s)/g, '$1\n');
/**
 * Articolele schimbate de o țintă citită cu changedArticles; null: nu știm care (un capitol înlocuit, o expresie din toată
 * legea); undefined: actul e doar pomenit („se realizează potrivit prevederilor Legii nr. …”). Un capitol nou, titlul legii
 * și anexele nu schimbă articolele de acum.
 */
function changedNums({ articles, unresolved, repealed }) {
  if (repealed) return null;
  if (unresolved.some((u) => /^(?:nu e un articol|punctul)/.test(u.reason) && !/\bse\s+introduc|\btitlul\s+(?:legii|ordonan|hot)|\bmen[țţ]iun/i.test(u.instruction))) return null;
  if (articles.length) return articles.map((a) => plainNum(a.num));
  return unresolved.some((u) => !/^instruc/.test(u.reason)) ? [] : undefined;
}

/**
 * Actele schimbate de legile, ordonanțele și hotărârile din ultimul an, din textul lor. `read`: changedArticles
 * (lib/baseline.mjs); `extra`: ordonanțe care nu sunt încă în arhivă, { slug, cite, date, text }.
 * @returns {Map<number, { slug, cite, date, nums: string[] | null, repeals? }[]>} după id-ul actului schimbat; `nums` null: nu știm
 *   ce articole; `repeals`: tot actul e abrogat
 */
export function recentChanges(g, read, { today, extra = [] }) {
  const out = new Map();
  const add = (from, text) => {
    for (const target of read(text)) {
      const act = findAct(g, target);
      const nums = changedNums(target);
      // O hotărâre nu schimbă o lege: dacă pare, o citează.
      if (!act || act.slug === from.slug || nums === undefined || (from.kind === 'hg' && act.kind !== 'hg')) continue;
      if (!out.has(act.id)) out.set(act.id, []);
      out.get(act.id).push({ slug: from.slug, cite: from.cite, date: from.date, nums, ...(target.repealed && { repeals: true }) });
    }
  };
  const rows = g.db.prepare("SELECT id FROM acts WHERE kind IN ('lege', 'oug', 'og', 'hg') AND mo_date >= ? ORDER BY mo_date").all(addDays(today, -SCAN_DAYS));
  for (const { id } of rows) {
    const act = g.byId(id);
    // Textul unui cod e pe rândul codului, nu al legii care l-a adoptat.
    const text = g.texts(g.codePair(act)?.code.id ?? id).at(-1);
    if (text?.doc) add({ slug: act.slug, kind: act.kind, cite: act.cite, date: act.mo_date }, plainDoc(g.doc(text.doc)));
  }
  for (const { text, ...from } of extra) if (!g.bySlug(from.slug)) add(from, text);
  return out;
}

/**
 * Schimbările actului publicate după `since` (și înainte de `before`, la o ordonanță), cele mai noi întâi, câte una pe actul
 * care schimbă: { slug, cite, date, effect, nums }. `sure: false`: o singură sursă o spune, neconfirmată.
 */
export function changesSince(g, act, since, { recent = new Map(), before = null } = {}) {
  const byAct = new Map();
  const inRange = (date) => date && (!since || date > since) && (!before || date < before);
  for (const r of g.incoming(act.id)) {
    if (!EFFECTS.has(r.effect) || g.confidence(r) === 'contested' || !inRange(r.published_on)) continue;
    const from = g.byId(r.from_id);
    if (!from || (r.effect === 'abroga' && repealFell(act, from))) continue;
    const c = byAct.get(from.slug) ?? { slug: from.slug, cite: from.cite, date: r.published_on, effect: r.effect, nums: [], sure: false };
    c.sure ||= g.isConfirmed(r);
    if (r.effect === 'abroga' && r.scope === 'total') c.effect = 'abroga_total';
    const units = r.units ? JSON.parse(r.units) : null;
    // „anexa-2”: niciun articol al actului. Fără unități nu știm ce articole schimbă.
    if (!units || c.effect === 'abroga_total') c.nums = null;
    else c.nums?.push(...units.map((u) => /^art-([^/]+)/.exec(u)?.[1]).filter(Boolean));
    byAct.set(from.slug, c);
  }
  for (const x of recent.get(act.id) ?? []) {
    if (!inRange(x.date)) continue;
    const c = byAct.get(x.slug);
    if (c && x.repeals) c.effect = 'abroga_total';
    // Textul actului care schimbă spune articolele; relația le știe uneori doar pe o parte.
    if (c) Object.assign(c, { sure: true, nums: x.nums && c.effect !== 'abroga_total' ? [...(c.nums ?? []), ...x.nums] : c.nums });
    else byAct.set(x.slug, { slug: x.slug, cite: x.cite, date: x.date, effect: x.repeals ? 'abroga_total' : 'modifica', nums: x.nums, sure: true });
  }
  return [...byAct.values()].map((c) => ({ ...c, nums: c.nums && [...new Set(c.nums)] })).sort((a, b) => b.date.localeCompare(a.date));
}
/** Schimbarea atinge articolul? „art. 93” și „art. 93^1” se confundă în unele relații, deci le luăm împreună. */
export const touches = (change, num) => change.nums === null || change.nums.some((n) => n.split('^')[0] === plainNum(num).split('^')[0]);

/**
 * Actul din arhivă, cu articolele formei care se aplica în ziua `day`; null când nu-l avem sau n-are text de arătat.
 * `form.kind`: consolidated | republished | published; `form.date`: de când se aplică forma, sau ziua publicării.
 */
export function archiveAct(g, wanted, { day }) {
  const act = findAct(g, wanted);
  if (!act || act.text_policy !== 'show') return null;
  const cur = g.currentText(act, day, { articles: true });
  if (!cur) return null;
  const date = cur.since ?? cur.publication?.mo_date ?? act.mo_date;
  if (date > day) return null;
  // Un cod are numele și adresa lui; legea care l-a adoptat e tot actul citat în proiect.
  return { id: act.id, act, portalId: cur.form?.form_id ?? cur.text?.portal_id ?? act.portal_id, title: act.designation ? `${act.designation} ${act.title ?? ''}`.trim() : act.title, form: { kind: cur.kind, date }, ...articlesOf(g.doc(cur.doc)) };
}
