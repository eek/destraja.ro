// Ziua în care o abrogare se aplică. Arhiva actelor știe doar când a apărut legea care abrogă, iar între apariție și
// aplicare pot trece ani: Legea nr. 196/2016 abrogă Legea nr. 277/2010 abia de la 1 ianuarie 2024. Până pe 23 decembrie
// 2026 luam ziua apariției sau ziua ultimei forme a legii abrogate, iar un caz spunea că o trimitere din iulie 2023 a fost
// scrisă după abrogare.
//
// În datele cu contractul 1.14 sau mai nou, ziua e a bibliotecii (`status_from`), iar când n-o dă, nu știm ziua: ea ține cont și
// de amânările de mai târziu. OG nr. 15/2002 e abrogată de Legea nr. 226/2023 de la 1 ianuarie 2026, dar două acte au mutat
// termenul, ultima oară la 1 octombrie 2026; clauza singură nu o poate spune. Cele de mai jos sunt pentru datele vechi.
//
// De unde o luăm, în ordine:
//   1. registrul citit de om, audits/date-legi.json, cu fraza din lege pentru fiecare zi;
//   2. textul legii care abrogă: articolul cu abrogarea și cel cu intrarea în vigoare, dacă spun un singur lucru și se
//      potrivesc cu ziua din Portalul Legislativ.
// Orice îndoială (o excepție care atinge abrogarea, două termene, „la data intrării în vigoare a Codului civil”, o formă
// mai nouă a legii abrogate) înseamnă null: nu arătăm nicio zi și nu spunem că ceva a fost scris „după”.

import fs from 'node:fs';
import path from 'node:path';
import { contractAtLeast } from '../lib/contract-acte.mjs';
import { TRIMITERI_AUDIT_DIR } from './paths.mjs';

const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const DAY = `(\\d{1,2})\\s+(${MONTHS.join('|')})\\s+(\\d{4})`;
const WORDS = { o: 1, una: 1, două: 2, trei: 3, patru: 4, cinci: 5, șase: 6, zece: 10 };
const COUNT = `(\\d+|${Object.keys(WORDS).join('|')})\\s*(?:de\\s+)?(zile|luni|lună|ani|an)`;
const countOf = (n, unit) => ({ n: Number(n) || WORDS[n.toLowerCase()], unit: /^z/i.test(unit) ? 'zi' : /^l/i.test(unit) ? 'luna' : 'an' });
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '');
const iso = (d, m, y) => `${y}-${String(MONTHS.indexOf(m.toLowerCase()) + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

function shift(day, n, unit) {
  const [y, m, d] = day.split('-').map(Number);
  if (unit === 'zi') return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  const months = unit === 'an' ? n * 12 : n;
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** „la 30 de zile de la data publicării”, „la data de 1 ianuarie 2016”, „la data publicării” → ziua, sau null. */
export function termDay(sentence, published) {
  const s = String(sentence ?? '').replace(/\s+/g, ' ');
  const fixed = s.match(new RegExp(`(?:la|cu|de la)\\s+(?:data\\s+de\\s+)?${DAY}`, 'iu'));
  if (fixed) return iso(fixed[1], fixed[2], fixed[3]);
  if (!isDay(published)) return null;
  const after = s.match(new RegExp(`${COUNT}\\s+de\\s+la\\s+(?:data\\s+)?public[aă]r`, 'iu'));
  if (after) {
    const { n, unit } = countOf(after[1], after[2]);
    return shift(published, n, unit);
  }
  return /(?<!de\s+)la\s+(?:data\s+)?public[aă]r/iu.test(s) ? published : null;
}

const SELF = String.raw`(?:prezent|acest)\p{L}*\s+(?:leg\p{L}*|cod\p{L}*|ordonanț\p{L}*(?:\s+de\s+urgență)?|hotărâr\p{L}*|act\p{L}*)`;
const ENTRY_RE = new RegExp(String.raw`(?<!\p{L})${SELF}\s+(?:intră|va\s+intra)\s+în\s+vigoare|(?<!\p{L})${SELF}\s+se\s+aplică\s+(?:începând\s+)?(?:cu|de\s+la)(?!\p{L})`, 'iu');

/** Fraza pomenește articolul `n`: „art. 94 și 96”, „art. 90-97”, „art. XII”? */
function namesArticle(text, n) {
  const list = String(text).replace(/\b(alin|lit|pct|nr)\.\s*/giu, '$1 ').replace(/\s*\^\s*/g, '^');
  for (const [, items] of list.matchAll(/(?<!\p{L})(?:art\.|articol\p{L}*)\s*([^.;:]*)/giu)) {
    if (new RegExp(`(?<![\\d^\\p{L}])${n.replace('^', '\\^')}(?![\\d^\\p{L}])`, 'iu').test(items)) return true;
    for (const [, a, b] of items.matchAll(/(?<![\d^])(\d+)\s*[-–]\s*(\d+)/g)) if (Number(a) <= parseInt(n, 10) && parseInt(n, 10) <= Number(b)) return true;
  }
  return false;
}

/**
 * Ziua în care intră în vigoare actul, din textul lui. `lines`: [{ art, text }]. `art`: articolul care ne interesează
 * (cel cu abrogarea); dacă legea îi dă alt termen sau îl trece la excepții, întoarce null. `whole`: null dacă orice
 * parte din act are alt termen.
 */
export function entryDay(lines, { kind, published, portal = null, art = null, whole = false }) {
  const own = [...new Set(lines.filter((l) => ENTRY_RE.test(l.text)).map((l) => l.text.replace(/\s+/g, ' ').trim()))];
  if (own.length > 1) return null;
  // „cu excepția art. 94 și 96, care se aplică de la 1 ianuarie 2024”, „Prevederile art. 96 intră în vigoare la …”
  const TERM = /(?:intră|intra)\s+în\s+vigoare|se\s+aplică\s+(?:începând|de\s+la)/iu;
  if (whole && lines.some((l) => TERM.test(l.text) && (!ENTRY_RE.test(l.text) || /excepți/iu.test(l.text)))) return null;
  if (art && lines.some((l) => TERM.test(l.text) && namesArticle(l.text, art.replace(/^art-/, '')))) return null;
  const day = own.length
    ? termDay(own[0].split(/,?\s*cu\s+(?:excepția|următoarele\s+excepții)/iu)[0], published)
    : !isDay(published)
      ? null
      : // Constituția, art. 78 și 115: legile și ordonanțele simple după trei zile, restul la publicare.
        /^(?:lege|og|cod)$/.test(kind) ? shift(published, 3, 'zi') : published;
  return day && (!isDay(portal) || portal === day) ? day : null;
}

const SENTENCE = /(?<=(?:\p{L}{4}|\d|\)|\.\.)[.;])\s+(?=\p{Lu}|\(\d)|(?<=[.;])(?<!alin\.)\s+(?=\(\d+(?:\^\d+)?\)\s+\p{Lu})/u;
const CLAUSE_DAY = new RegExp(`^\\s*(?:\\(\\d+\\)\\s*)?(?:La|De\\s+la|Pe|(?:Începând|Începînd)\\s+(?:cu|de\\s+la))\\s+${DAY}|se\\s+abrogă\\s*,?\\s+(?:(?:începând|începînd)\\s+)?(?:la|cu|de\\s+la|pe)\\s+${DAY}`, 'iu');
const CLAUSE_TERM = new RegExp(`(?:la|după)\\s+${COUNT}\\s+de\\s+la\\s+(?:data\\s+)?(?:intr(?:ării|area)\\s+în\\s+vigoare\\s+a|aplic(?:ării|area))\\s+(?:prezent|acest)`, 'iu');
// O ultimă zi („în termen de 60 de zile”, „până la data de …”) sau un termen pe care nu-l citim: abrogarea nu are o zi din text.
const CLAUSE_OPEN = /(?<!\p{L})(?:în\s+(?:maximum\s+|cel\s+mult\s+)?(?:termen(?:ul)?|\d+)|până\s+(?:cel\s+t[âî]rziu\s+)?la|cel\s+t[âî]rziu)(?!\p{L})|(?<![\p{L}\d./])(?:\d+|o|una|două|trei|patru|cinci|șase|zece)\s*(?:de\s+)?(?:zile|luni|lună|ani|an)(?!\p{L})/iu;
// „La data aderării României la Uniunea Europeană se abrogă”: ziua nu e în lege.
const CLAUSE_EVENT = /(?<!\p{L})data\s+(?!(?:de|la)(?!\p{L})|intr|aplic|public)\p{L}/iu;

/** Ce spune fraza despre ziua abrogării, fără titlul actului abrogat: partea dinaintea numărului lui și cea de după „se abrogă”. */
function clauseFrame(head, line, num) {
  const at = line.search(num);
  const before = line.slice(0, at).split(SENTENCE).at(-1);
  const lead = `${head.split(SENTENCE).at(-1)} ${before}`;
  // „se abrogă Legea nr. 304/2004, cu excepția art. 66^1 care se abrogă la 90 de zile …”: al doilea termen e al excepției.
  const rest = line.slice(at).split(SENTENCE)[0].split(/,?\s*cu\s+(?:următoarele\s+)?excepți/iu)[0];
  const verb = /se\s+abrogă/iu.test(lead) ? -1 : rest.search(/se\s+abrogă/iu);
  const frame = `${lead} ${verb < 0 ? '' : rest.slice(verb)}`.replace(/\s+/g, ' ').trim();
  // „Prezenta lege intră în vigoare în termen de 30 de zile …, dată la care se abrogă”: termenul e al intrării în vigoare.
  return ENTRY_RE.test(frame) ? '' : frame;
}

/**
 * Locurile din lege care abrogă actul cu numărul dat (sau părți din el) și de când: [{ art, when, after? }], cu when = o zi,
 * „intrare” (odată cu legea care abrogă; `after`: la atâtea zile sau luni de la intrarea ei în vigoare, ca la art. 12 din OUG
 * nr. 4/2026) sau „alta” (legată de altceva ori cu un termen pe care nu-l citim).
 */
export function repealClauses(lines, { number, year }) {
  const digits = String(number).replace(/\D/g, '');
  if (!digits || !year) return [];
  const num = new RegExp(`nr\\.\\s*${digits.replace(/(\d)(?=(\d{3})+$)/g, '$1\\.?')}\\s*/\\s*${year}(?!\\d)`, 'iu');
  let head = { art: null, text: '' };
  const found = [];
  for (const l of lines) {
    // Capul de listă: „(1) La data intrării în vigoare a prezentei legi se abrogă:”.
    if (l.art !== head.art || /^\(\d/.test(l.text) || /:\s*(?:\.\.\.)?\s*$/.test(l.text)) head = l;
    if (!num.test(l.text)) continue;
    const list = head !== l && /:\s*(?:\.\.\.)?\s*$/.test(head.text) && /se\s+abrogă/iu.test(head.text);
    if (!list && !/se\s+abrogă/iu.test(l.text)) continue;
    const text = `${list ? head.text : ''} ${l.text}`.replace(/\s+/g, ' ');
    const frame = clauseFrame(list ? head.text : '', l.text, num);
    const open = CLAUSE_OPEN.test(frame);
    const term = frame.match(CLAUSE_TERM);
    const day = (open ? null : text.match(new RegExp(`(?:la|cu|de la|pe)\\s+data\\s+de\\s+${DAY}|^\\s*(?:\\(\\d+\\)\\s*)?La\\s+${DAY}`, 'iu')) ?? frame.match(CLAUSE_DAY));
    const tied = text.match(/data\s+(?:intrării\s+în\s+vigoare|aplicării)\s+a?\s*(\p{L}+)/iu);
    const when = day
      ? iso(...(day[1] ? day.slice(1, 4) : day.slice(4, 7)))
      : (open && !term) || (tied && !/^(?:prezent|acest)/iu.test(tied[1])) || /data\s+prevăzută/iu.test(text) || CLAUSE_EVENT.test(frame)
        ? 'alta'
        : 'intrare';
    const after = when === 'intrare' && term ? countOf(term[1], term[2]) : null;
    if (!found.some((f) => f.art === l.art && f.when === when && f.after?.n === after?.n)) found.push({ art: l.art, when, ...(after && { after }) });
  }
  return found;
}

const REGISTER_PATH = path.join(TRIMITERI_AUDIT_DIR, 'date-legi.json');
export const readRegister = (file = REGISTER_PATH) => new Map(Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')).items));

/** Zilele schimbărilor din legi, din registru și din textul legilor. */
export function createDates(store, actIndex, { register = readRegister() } = {}) {
  const qRepeals = store.meta.prepare("SELECT DISTINCT from_id, published_on FROM relations WHERE to_id = ? AND effect = 'abroga' AND scope = 'total'");
  const settled = contractAtLeast(store.meta.prepare("SELECT value FROM meta WHERE key = 'contract'").get()?.value, 14);
  const qLastForm = store.meta.prepare('SELECT max(valid_from) AS day FROM versions WHERE act_id = ?');
  const pairOf = (act) => [act, actIndex.codeBodyByWrapper.get(act.id) ?? actIndex.wrapperByCodeBody.get(act.id)].filter(Boolean);
  const bySlug = (slug) => (slug ? (actIndex.bySlug.get(slug) ?? null) : null);

  const textCache = new Map();
  /** Rândurile actului, fără notele portalului. `glued` pe listă: un paragraf amestecat cu o notă poate da alt termen. */
  function linesOf(act) {
    const text = actIndex.textTargetOf(act);
    if (textCache.has(text.id)) return textCache.get(text.id);
    if (textCache.size > 150) textCache.clear();
    const latest = store.latestDoc(text.id);
    const lines = [];
    for (const { id, unit } of latest ? store.units(latest.doc) : []) {
      let art = id;
      for (const b of unit.blocks ?? []) {
        if (b.t === 'note' || b.note) continue;
        if (b.glued) {
          lines.glued = true;
          continue;
        }
        const t = String(b.text ?? '').trim();
        // Portalul ține uneori toate articolele într-o singură bucată („preambul”, „formula”).
        const h = t.match(/^Articolul\s+([\d.]+(?:\^\d+[a-z]?)?|[IVXLC]+)$/);
        if (h) art = `art-${h[1].replace(/\./g, '').toLowerCase()}`;
        else if (t && !/^\(la\s+\d{2}-\d{2}-\d{4}/.test(t)) lines.push({ art, text: t });
      }
    }
    textCache.set(text.id, lines);
    return lines;
  }

  /**
   * Rândul din registru pentru un act întreg sau pentru o prevedere („lege-114-1996#art-32” ține și pentru părțile ei).
   * `what` = 'numar': de când e ocupat numărul, nu de când e abrogat textul.
   */
  function registered(act, unit = null, what = undefined) {
    for (const a of pairOf(act)) {
      const keys = unit ? unit.split('/').map((_, i, parts) => `${a.slug}#${parts.slice(0, parts.length - i).join('/')}`) : [a.slug];
      const key = keys.find((k) => register.has(k) && register.get(k).what === what);
      if (key) return register.get(key);
    }
    return null;
  }

  const fromRegister = (r) => ({ on: r.on, by: bySlug(r.by), from: r.published ?? r.on, source: 'registru' });

  const cache = new Map();
  /** { on, by, from, source }: ziua sigură a abrogării (sau null), cine a abrogat, ziua dinaintea căreia sigur nu era abrogat. */
  function repealOf(act) {
    if (cache.has(act.id)) return cache.get(act.id);
    const done = (r) => (cache.set(act.id, r), r);
    const pair = pairOf(act);
    const eff = actIndex.effectiveStatusOf(act);
    const rels = pair.flatMap((a) => qRepeals.all(a.id));
    const by = eff?.by ? (actIndex.byId.get(eff.by) ?? null) : null;
    if (settled) {
      if (eff?.status !== 'abrogat') return done({ on: null, by: null, from: null, source: null });
      const published = [by && (actIndex.adoptingActOf(by) ?? by).mo_date, ...rels.filter((r) => r.from_id === eff.by).map((r) => r.published_on)].filter(isDay).sort()[0] ?? null;
      return done({ on: isDay(eff.from) ? eff.from : null, by, from: published, source: isDay(eff.from) ? 'biblioteca' : null });
    }
    const reg = registered(act);
    if (reg) return done(fromRegister(reg));
    const from = [eff?.from, ...rels.map((r) => r.published_on)].filter(isDay).sort()[0] ?? null;
    const none = { on: null, by, from, source: null };
    if (!by) return done(none);
    // Două legi care abrogă același act: nu știm care a ajuns prima să se aplice.
    if (rels.some((r) => actIndex.byId.get(r.from_id) && !actIndex.isSameAct(actIndex.byId.get(r.from_id), by))) return done(none);
    const adopting = actIndex.adoptingActOf(act) ?? act;
    const base = actIndex.adoptingActOf(by) ?? by;
    const lines = linesOf(by);
    const [clause, ...more] = repealClauses(lines, { number: adopting.number_norm, year: adopting.year });
    if (lines.glued || !clause || more.length || clause.when === 'alta') return done(none);
    const entry = clause.when === 'intrare' ? entryDay(lines, { kind: base.kind, published: base.mo_date, portal: base.in_force_from, art: clause.art }) : null;
    const on = clause.when !== 'intrare' ? clause.when : entry && clause.after ? shift(entry, clause.after.n, clause.after.unit) : entry;
    // O formă mai nouă a legii abrogate spune că se aplica încă.
    if (!on || (from && on < from) || pair.some((a) => (qLastForm.get(a.id)?.day ?? '') > on)) return done(none);
    return done({ on, by, from, source: 'text' });
  }

  /** Nota portalului dă ziua intrării în vigoare a legii care abrogă; abrogarea poate fi legată însă de altă zi. */
  function noteHolds(by, target, day) {
    if (!by) return true;
    const adopting = actIndex.adoptingActOf(target) ?? target;
    const lines = linesOf(by);
    if (lines.glued) return false;
    const clauses = repealClauses(lines, { number: adopting.number_norm, year: adopting.year });
    return !clauses.length || (!clauses.some((c) => c.when === 'alta') && clauses.some((c) => (c.when === 'intrare' && !c.after) || c.when === day));
  }

  const entryCache = new Map();
  /** Ziua din care se aplică tot actul; null dacă o parte din el are alt termen. */
  function entryOf(act) {
    if (!entryCache.has(act.id)) {
      const base = actIndex.adoptingActOf(act) ?? act;
      const lines = linesOf(act);
      entryCache.set(act.id, lines.glued ? null : entryDay(lines, { kind: base.kind, published: base.mo_date, portal: base.in_force_from, whole: true }));
    }
    return entryCache.get(act.id);
  }

  return { repealOf, registered, fromRegister, noteHolds, entryOf };
}
