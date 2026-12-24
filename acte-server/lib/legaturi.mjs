// Legăturile din textul actelor: „art. 84”, „art. 10 din Legea nr. 24/2000”, „Codul fiscal”. Trimiterile le găsește și le
// rezolvă același cod ca pentru „Trimiteri rupte” (scripts/trimiteri/resolver.mjs, src/lib/citari.ts), cu regula lui: nu
// ghicim. Aici doar îi dăm actele generației, după nevoie (indexul lui întreg cere 300 MB), și facem adresele.

import { extractReferences } from '../../scripts/trimiteri/resolver.mjs';
import { html, richText } from './html.mjs';
import { norm, numberNorm } from './norm.mjs';
import { innerArticles, romanToInt } from './textul.mjs';

// resolver.mjs a pornit deja citirea fișierelor .ts ale site-ului.
const { aliasPattern } = await import('../../src/lib/citari.ts');

// Codurile numite în texte doar cu numele; fiecare duce la ediția aliasului lui („codul-penal”), dacă nu e abrogată.
const CODES = [
  'Codul de procedură fiscală', 'Codul de procedură civilă', 'Codul de procedură penală', 'Codul administrativ', 'Codul fiscal', 'Codul civil', 'Codul penal',
  'Codul muncii', 'Codul silvic', 'Codul vamal', 'Codul aerian', 'Codul consumului',
];
// O unitate cu mult peste orice articol real sunt articole lipite de convertor: trimiterile ei s-ar lega greșit.
const MAX_CHARS = 200_000;

/** Codul penal din 2009 se aplică din 2014: până atunci „Codul penal” era cel vechi. Data poate fi la cod sau la legea lui. */
const inForce = (g, act) => {
  const pair = g.codePair(act);
  return pair?.code?.in_force_from ?? pair?.law?.in_force_from ?? act.in_force_from ?? act.mo_date;
};

const indexes = new WeakMap();
function indexOf(g) {
  if (indexes.has(g)) return indexes.get(g);
  const found = new Map();
  const targets = new Map();
  const ix = {
    articles: new Map(),
    older: new Map(),
    codeMatchers: CODES.map((name) => ({ name, act: g.resolve(norm(name).replace(/ /g, '-'))?.act, re: new RegExp(`(?<![\\p{L}])${aliasPattern(name)}`, 'giu') })).filter((c) => c.act && c.act.status !== 'abrogat').map((c) => ({ ...c, from: inForce(g, c.act) })),
    lookupNumber(kind, raw, year) {
      const key = `${kind}:${numberNorm(raw)}:${year}`;
      if (!found.has(key)) {
        const ids = [...new Set(g.q.cite.all(kind, numberNorm(raw), Number(year), Number(year)).map((r) => r.id))];
        found.set(key, ids.length === 1 ? { status: 'resolved', act: g.byId(ids[0]) } : { status: ids.length ? 'ambiguous' : 'unresolved' });
      }
      return found.get(key);
    },
    isSameAct: (a, b) => a.id === b.id || g.family(a.id).includes(b.id),
    // Contează doar pentru clasificarea contextului (abrogare, trimitere istorică), de care legătura nu are nevoie.
    repealsAct: () => false,
    /** Actul cu textul: legea care a adoptat un cod duce la cod. */
    textOf(act) {
      if (!targets.has(act.id)) targets.set(act.id, g.codePair(act)?.code ?? act);
      return targets.get(act.id);
    },
  };
  indexes.set(g, ix);
  return ix;
}

/**
 * Ce ediție a codului numește textul ({ year, published, from }: anul ediției de azi, ziua Monitorului ei, ziua din care se
 * aplică): 'veche', 'de azi' sau null. O spune ce urmează după nume: anul („din 1968”), legea lui („- Legea nr. 571/2003”),
 * Monitorul în care a apărut („republicat în Monitorul Oficial nr. 45 din 24 februarie 1948”) sau, la o lege care îl
 * schimbă, Monitorul ei („modificarea Codului penal, publicată în Monitorul Oficial nr. 601 din 12 iulie 2006”).
 */
const OWN_YEAR = /^\s+(?:român\s+)?(?:din|de\s+la)\s+(?:anul\s+)?(1[89]\d{2})(?!\d)/iu;
const OWN_LAW = /^(?:\s+al\s+României)?\s*(?:[-–(]|,?\s*(?:adoptat|aprobat)\p{L}*\s+prin)\s*(?:Legea|Decretul(?:-Lege)?|Ordonan[țţ]a(?:\s+de\s+urgen[țţ][ăa])?(?:\s+a)?(?:\s+Guvernului)?)\s+nr\.\s*[\d.]+\s*\/\s*(\d{4})/iu;
// Între nume și Monitor nu e numit alt act și nu începe altă propoziție: „Codul fiscal și Legea nr. 31/1990, republicată în …”.
const IN_GAZETTE = /^(?:(?![;\n]|\.\s+["„]?\p{Lu}|(?<!\p{L})(?:[Ll]eg(?:ea|ii)|LEG(?:EA|II)|[Oo]rdonan|ORDONAN|HG|[Hh]ot[ăa]r|HOT[ĂA]R|[Dd]eciz|DECIZ|Decret|DECRET|Ordin|ORDIN|Codul(?!ui)|Codicele|art\.))[^]){0,110}?publicat([ăe]?)\s*\**\)?,?\s+în\s+(?:Monitorul\s+Oficial|MONITORUL\s+OFICIAL|Buletinul\s+Oficial|BULETINUL\s+OFICIAL)[^;\n]{0,70}?\sdin\s+(\d{1,2}\s+\p{L}+\s+\d{4})/u;
export function editionNamed(after, { year, published, from }) {
  const own = OWN_YEAR.exec(after) ?? OWN_LAW.exec(after);
  if (own) return Number(own[1]) < year ? 'veche' : Number(own[1]) === year ? 'de azi' : null;
  const m = IN_GAZETTE.exec(after);
  const day = m && writtenOn(m[2]);
  if (!day) return null;
  if (day === published) return 'de azi';
  return Number(day.slice(0, 4)) < year || (m[1] && from && Number(day.slice(0, 4)) < Number(from.slice(0, 4)) - 1) ? 'veche' : null;
}

// Ediția unui cod numit doar cu numele. „Art. 998 din Codul civil”, într-o ordonanță din 2004 pe care nimeni n-a schimbat-o
// de atunci, e articolul Codului din 1864, chiar dacă forma ei consolidată e de anul trecut.
const MONTHS = 'ianuarie februarie martie aprilie mai iunie iulie august septembrie octombrie noiembrie decembrie'.split(' ');
const CHANGED = /\s(?:a|au)\s+fost\s+(?:modificat|introdus|completat|înlocuit|reintrodus)/iu;
const CHANGED_BY = /((?:LEG(?:EA|II)|ORDONAN[ȚŢ](?:A|EI)(?:\s+DE\s+URGEN[ȚŢ][ĂA])?|HOT[ĂA]R[ÂÎ]R(?:EA|II)|ORDIN(?:UL(?:UI)?)?|DECIZI(?:A|EI)|DECRET(?:UL)?|REGULAMENT(?:UL)?|INSTRUC[ȚŢ]IUN\p{Lu}+|NORM\p{Lu}+|CIRCULARA|ACT(?:UL)?\s+ADI[ȚŢ]IONAL))\s+nr\.\s*([\d.]+)(?:\s*\/\s*[\p{L}\d.\/-]+|[A-Z])?\s+din\s+(\d{1,2})\s+(\p{Ll}+)\s+(\d{4})/u;
const KIND_WORD = [[/^LEG/, 'lege'], [/URGEN/, 'oug'], [/^ORDONAN/, 'og'], [/^HOT/, 'hg']];
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '');
const latest = (days) => days.filter(isDay).sort().at(-1) ?? null;
/** De când se aplică un act; o dată dinaintea anului din numele lui e o greșeală a sursei. */
const bornOn = (g, act) => latest([inForce(g, act), act.mo_date, act.act_date].filter((d) => !act.year || Number(d?.slice(0, 4)) >= act.year)) ?? (act.year ? `${act.year}-12-31` : null);

/**
 * Schimbările scrise în notele unei unități: { day, alin, lit }, cu ziua din care se aplică („(la 01-02-2014, Alineatul (2) …
 * a fost modificat”, „Art. 5 a fost modificat de … LEGEA nr. 187 din 24 octombrie 2012”) și ce anume numesc.
 */
function changesOf(g, ix, blocks) {
  return blocks.flatMap((b) => {
    const text = String(b.text ?? '');
    const at = text.search(CHANGED);
    if (at < 0 || (b.t !== 'note' && !/MONITORUL\s+OFICIAL/u.test(text))) return [];
    const la = /^\(la\s+(\d{2})-(\d{2})-(\d{4})/i.exec(text.trim());
    const by = CHANGED_BY.exec(text.slice(at));
    const kind = by && KIND_WORD.find(([re]) => re.test(by[1]))?.[1];
    const law = kind && ix.lookupNumber(kind, by[2], by[5]);
    // Un ordin sau un regulament: ziua lui și a Monitorului în care nota spune că a apărut.
    const printed = by && !law?.act ? writtenOn(/^[^;]{0,160}/u.exec(text.slice(at + by.index + by[0].length))[0]) : null;
    const month = by ? MONTHS.indexOf(by[4]) + 1 : 0;
    const day = latest([la && `${la[3]}-${la[2]}-${la[1]}`, month && `${by[5]}-${String(month).padStart(2, '0')}-${by[3].padStart(2, '0')}`, law?.act && bornOn(g, law.act), printed]);
    const subject = text.slice(0, at).replace(/\s+\^/g, '^');
    const named = (re) => new Set([...subject.matchAll(re)].map((m) => m[1]));
    return day ? [{ day, alin: named(/\((\d{1,3}(?:\^\d+)?)\)/g), lit: named(/(?<![\p{L}\d^])([a-zăâîșț](?:\^\d+)?)\)/gu) }] : [];
  });
}
/** O notă care nu spune ce s-a schimbat (o decizie, textul altui act) e din ziua cea mai nouă pe care o numește. */
const writtenOn = (text) => latest([...text.matchAll(/(?<!\d)(\d{1,2})\s+(\p{Ll}+)\s+(\d{4})(?!\d)/gu)].map((m) => (MONTHS.includes(m[2]) ? `${m[3]}-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}` : null)));
/** Alineatul și litera în care stă fiecare paragraf al unității. */
function placesOf(blocks) {
  let alin = null;
  let lit = null;
  return blocks.map((b) => {
    if (b.t && b.t !== 'p') return null;
    const text = String(b.text ?? '');
    const a = /^\((\d{1,3}(?:\^\d+)?)\)/.exec(text);
    const l = /^([a-zăâîșț](?:\^\d+)?)\)/u.exec(text);
    if (a) [alin, lit] = [a[1], null];
    if (l) lit = l[1];
    return { alin, lit };
  });
}
/** Articolele unui cod, în textul de azi. */
function articlesOf(g, ix, code) {
  if (!ix.articles.has(code.id)) {
    const cur = g.currentText(code, new Date().toISOString().slice(0, 10));
    ix.articles.set(code.id, new Set((cur ? g.docShallow(cur.doc).items || [] : []).map((it) => it.u?.id || it.id)));
  }
  return ix.articles.get(code.id);
}
/** Codurile dinaintea acestuia, cu același nume: Codul civil din 1864 pentru cel din 2009. */
function olderCodes(g, ix, code) {
  const bare = (act) => norm(act.code_name ?? '').replace(/^codul (?:de )?|(?: de| din)?(?: \d{4})+$/g, '');
  if (!ix.older.has(code.id)) {
    const all = g.db.prepare("SELECT id FROM acts WHERE kind = 'cod' AND has_text = 1 AND year < ?").all(code.year ?? 0);
    ix.older.set(code.id, all.map((r) => g.byId(r.id)).filter((x) => x && bare(x) && bare(x) === bare(code)));
  }
  return ix.older.get(code.id);
}
// „În interpretarea și aplicarea dispozițiilor art. 413 …”: o hotărâre a unei instanțe, pusă de portal între rândurile articolului.
const RULING = /^(?:Not[ăa]\s*:\s*)?(?:În\s+interpretarea\s+și\s+aplicarea|Decizi[ea]\s+de\s+(?:admitere|respingere)|(?:RIL|HP)\s+nr\.)|\s(?:sunt|este)\s+(?:ne)?constituțional\p{L}*,?\s+în\s+raport/iu;

// „art. 100-104 din Legea nr. 302/2004”, „art. III-X”, „alin. (2^1)-(2^3)”, „alin. 1-3”, „anexele nr. 1-4”: capătul intervalului, după felul unității.
const SUPN = String.raw`(?:\s*\^\s*\d+)?`;
const RANGE_END = {
  art: new RegExp(String.raw`^[^\S\n]*[-–—][^\S\n]*(\d{1,4}${SUPN}|[IVXLC]+${SUPN})(?![\p{L}\d^]|[.,]\d|\s*\/\s*\d)`, 'u'),
  alin: new RegExp(String.raw`^[^\S\n]*[-–—][^\S\n]*(?:\((?=\d{1,3}${SUPN}\)))?(\d{1,3}${SUPN})(?![\p{L}\d^]|[.,]\d|\s*\/\s*\d)\)?`, 'u'),
  lit: new RegExp(String.raw`^[^\S\n]*[-–—][^\S\n]*([a-zăâîșț]{1,2}${SUPN})\)`, 'u'),
  anexa: /^[^\S\n]*[-–—][^\S\n]*(\d{1,3})(?![\p{L}\d^]|[.,]\d|\s*\/\s*\d)/u,
};
/** Capătul intervalului care începe la unitatea `id`: { id, length }, sau null. `after`: textul de după ea. */
function rangeEnd(id, after) {
  const [, parent, kind, from] = /^(.*?)(art|alin|lit|anexa)-([^/]+)$/.exec(id ?? '') ?? [];
  const m = kind ? RANGE_END[kind].exec(after) : null;
  if (!m) return null;
  const to = m[1].replace(/\s+/g, '').toLowerCase();
  const order = (n) => {
    const [base, sup = 0] = n.split('^');
    return (/^\d/.test(base) ? Number(base) : kind === 'art' ? romanToInt(base) : base.length * 1000 + base.normalize('NFD').charCodeAt(0)) + Number(sup) / 100;
  };
  return /^\d/.test(to) === /^\d/.test(from) && order(to) > order(from) ? { id: `${parent}${kind}-${to}`, length: m[0].length } : null;
}

/**
 * „din prezenta lege” într-o notă a portalului: actul nostru, afară de cazul în care nota redă prevederea altui act
 * („Conform art. 14 din ORDONANȚA DE URGENȚĂ nr. 163/1999, …”, „Articolul III din LEGEA nr. 105/2022 … prevede: …”) sau
 * numește alt fel de act decât al nostru. „Prezentul act normativ” e felul în care portalul numește chiar actul, iar „această
 * lege” e cea numită ultima. Un articol numit chiar în nota lui („Conform art. II din Legea nr. 344/2018, … art. 11 alin. (3)
 * din prezenta lege intră în vigoare…”, la art. 11) e al nostru: `own`, id-ul articolului cu nota, cu cifrele textului.
 */
const PRESENT = /^[^;:]{0,60}?(?<!\p{L})(prezent\p{L}*|aceast[ăa]|acest(?:ei|ui)?)\s+(act\s+normativ|leg|ordonan[țţ]\p{L}*\s+de\s+urgen|ordonan|hot[ăa]r|cod)/iu;
const QUOTES = /(?:(?<!\p{L})(?:conform|potrivit|reproducem|[îi]n\s+conformitate\s+cu|[îi]n\s+temeiul)(?!\p{L})[^:]{0,200}?|(?<!\p{L})(?:articol|alineat|liter|punct|art\.|alin\.|lit\.|pct\.)[^:]{0,200}?)(?<!(?:prezent\p{L}*|aceast[ăa]|acestei)\s+)(?:LEG(?:EA|II)|ORDONAN[ȚŢ]|HOT[ĂA]R[ÂÎ]R|DECRET|ORDIN)/iu;
const SAYS = /(?:prev[ăe]d|dispun|stabil|stipul)\p{L}*\s*(?:c[ăa](?!\p{L})|:|astfel|urm[ăa]toarele)/iu;
const NAMED_ACT = /(leg|ordonan|hot[ăa]r|cod)\p{L}*(?:\s+(?:de\s+urgen\p{L}*|a?\s*guvernului))*\s+nr\.\s*([\d.]+)(?:\s*\/\s*|\s+din\s+(?:\d{1,2}\s+\p{L}+\s+)?)(\d{4})/giu;
function hostNamed(text, r, act, own) {
  const [, word, noun] = PRESENT.exec(text.slice(r.end, r.end + 110)) ?? [];
  if (!noun || /^act/i.test(noun)) return true;
  const kinds = /^leg/i.test(noun) ? ['lege'] : /urgen/i.test(noun) ? ['oug'] : /^ordon/i.test(noun) ? ['og', 'oug'] : /^hot/i.test(noun) ? ['hg'] : ['cod'];
  // „Prezentul cod”, în nota unui acord internațional, e codul pe care îl cuprinde el.
  if (!kinds.includes(act.kind)) return kinds[0] === 'cod' && !['lege', 'oug', 'og', 'hg'].includes(act.kind);
  if (own && r.unitIds?.[0]?.split('/')[0] === own) return true;
  const before = text.slice(0, r.start).replace(/^\s*Not[ăa]\s*:\s*/iu, '');
  const last = /^a/i.test(word) ? [...before.matchAll(NAMED_ACT)].findLast((m) => norm(noun).startsWith(norm(m[1]))) : null;
  if (last) return numberNorm(last[2]) === act.number_norm && Number(last[3]) === act.year;
  const named = QUOTES.exec(before);
  return !named || !(/^(?:conform|potrivit|reproducem|[îi]n)/iu.test(named[0]) || SAYS.test(before.slice(named.index)));
}

// „art. 5 din prezentul regulament”, scris în regulament: articolul lui, nu al ordinului care îl aprobă.
const OWN_TEXT = /^[^;:.]{0,60}?(?<!\p{L})prezent\p{L}*\s+(?:regulament|statut|norm|metodolog|instruc|anex|conven|acord|protocol|tratat|memorandum|titl|capitol|sec[țţt]iun|contract|procedur|ghid)/iu;
// „art. 3 lit. c) în prezenta ordonanță”, „art. 20 sau 27, după caz, din lege”: articolul actului, oriunde e scris.
const OF_ACT = /^[^;:.]{0,40}?\s(?:din|[îi]n|la|a|ale?)\s+(?:(?:prezent\p{L}*|aceast[ăa]|acest(?:ei|ui))\s+)?(?:leg(?:e|ea|ii)|ordonan[țţ]\p{L}*|hot[ăa]r[âî]r\p{L}*|ordin(?:ul|ului)?|act(?:ul|ului)?\s+normativ)(?!\p{L}|\s+nr)/iu;
// Într-un regulament anexat, „art. 7, paragraful 4 din Protocolul de la Kyoto” (Legea nr. 587/2004) nu e articolul 7 al anexei.
const OF_OTHER = /^[^;:.]{0,45}?\s(?:din|al|ale)\s+(?!prezent|acest|același|aceeași)[„"]?(?:anex\p{L}*\s+(?:nr|\d)|proced|metodolog|regul|statut|conven|directiv|decizi|tratat|acord|protocol)/iu;
// „art. 1, art. 2 și art. 9 din prezentele norme”: actul numit la sfârșit e al tuturor. Aici, restul listei de după o trimitere.
const LISTED = /^(?:\s*(?:,|și|sau|ori|respectiv|[-–])\s*|[^\S\n]+)(?:(?:art|alin|lit|pct)\.\s*|articol\p{L}*\s+)?(?:\d[\d^]*|\([\d^]+\)|[a-z]\))(?![\p{L}\d^])/u;
function afterList(text) {
  for (let rest = text; ; ) {
    const m = LISTED.exec(rest);
    if (!m) return rest;
    rest = rest.slice(m[0].length);
  }
}
// Un șir foarte lung de goluri ar ține serverul secunde întregi (tiparele cu \s* îl iau de la capăt din fiecare loc). Pozițiile
// rămân aceleași; în textele noastre, cel mai lung are 33.
const calm = (text) => text.replace(/\s{40,}/g, (m) => `${m[0]}${'\0'.repeat(m.length - 2)}${m.at(-1)}`);
// Un număr se ia întreg (?![\d^]): altfel, un șir de 28 de cifre s-ar împărți în toate felurile posibile, 16 secunde.
const FORMER = /(?<!\p{L})fost(?:ul|a|ele|ului|ei|elor)\s+(?:(?:art|alin|lit|pct|nr)\.\s*|articol\p{L}*\s+|[\d^]+(?![\d^])\s*|\([\d^]+\)\s*|[a-z]\)\s*|,\s*|(?:și|sau)\s+|[-–]\s*)*$/iu;

/** Articolele scrise cu cifre romane au în pagini id-ul cu cifre arabe: art-xxi → art-21. */
const pageId = (id) => id.replace(/^art-([ivxlc]+)(?=$|[\^/])/, (_, r) => `art-${romanToInt(r)}`);

/**
 * Trimiterile din blocurile unei unități: pentru fiecare bloc, lista { start, end, href, bare?, units? } în textul lui, sau
 * null la cele fără text. `units`: toate prevederile unei trimiteri care numește mai multe (la „art. 100-104”, primul și
 * ultimul). Paginile (linker) și XML-ul (akn.mjs) citesc aceleași trimiteri.
 * Funcția primește blocurile și id-ul unității în care stau.
 *   here(id)                 adresa unei unități din textul arătat, sau null
 *   inner                    true: articolele scrise într-o anexă au pe pagină adresa anexei (textul.mjs, innerArticles);
 *                            altfel, trimiterile spre ele poartă doar `bare`
 *   actHref(act, id, scris)  adresa altui act; `scris`: id-ul cu cifrele romane ale textului
 *   roman                    id-urile articolelor cu cifre romane (textul.mjs, romanArticles), sau null
 *   added                    notele din afara articolelor (textul.mjs, addedNotes), sau nimic
 *   date                     data textului: numele unui cod duce la ediția de azi doar într-un text mai nou decât ea
 */
export function refFinder(g, act, { here, actHref, roman, added, inner, date }) {
  const all = indexOf(g);
  // Codul publicat, dar care nu se aplica încă la data textului, nu primește legătură; numele lui se citește totuși: în
  // „infracțiunile prevăzute de Codul penal în art. 174”, din forma din 2013 a Codului de procedură penală din 1968, art. 174
  // nu e al codului de procedură.
  const known = all.codeMatchers.filter((c) => date && c.act.mo_date && c.act.mo_date <= date);
  const ix = { ...all, codeMatchers: known };
  // Un ordin apărut cu două zile înaintea codului, dar care se aplică odată cu el, vorbește despre codul nou.
  const applied = latest([date, inForce(g, act)]);
  const tooNew = new Set(known.filter((c) => !(c.from && c.from <= applied)).map((c) => c.act.id));
  const born = bornOn(g, act);
  // „art. 6 din noul Cod penal”, „până la data intrării în vigoare a Codului de procedură penală”, scrise după publicarea lui.
  const saysNew = (r, text) => Boolean(born && r.targetAct.mo_date && born >= r.targetAct.mo_date) && /(?<!\p{L})(?:nou(?:l|lui)|intr[ăa]r(?:ea|ii)\s+[îi]n\s+vigoare\s+a|promulg\p{L}*\s+Legea\s+(?:privind|-))\s+Cod/iu.test(text.slice(Math.max(0, r.start - 40), r.end));
  // „pentru punerea în aplicare a Legii nr. 287/2009 privind Codul civil”, „de aplicare a Codului vamal al României”.
  const enacts = (code) => {
    const [, how] = /(?<!\p{L})(punerea\s+[îi]n\s+aplicare|aplicare\s+a\s+Codului)/iu.exec(act.title ?? '') ?? [];
    const name = norm((all.textOf(code).code_name ?? '').replace(/\s*\(.*$/, ''));
    return Boolean(how && name && born && code.mo_date && born >= code.mo_date) && (norm(act.title).includes(name) || norm(act.title).includes(name.replace(/^codul /, 'codului ')));
  };
  const republished = latest(g.publications(act.id).filter((p) => p.kind === 'republicare' && (!date || p.mo_date <= date)).map((p) => p.mo_date));
  /**
   * „art. 998 din Codul civil”: al codului de azi? Doar dacă textul în care stă e scris sau schimbat de când se aplică el,
   * sau dacă vechiul cod nu avea articolul („art. 2.380”).
   */
  const ofToday = (r, unit, raw, next) => {
    const from = inForce(g, r.targetAct);
    if (!born || !from || born >= from || /^\s+actual(?!\p{L})/u.test(next)) return true;
    const code = all.textOf(r.targetAct);
    const old = olderCodes(g, all, code);
    if (!old.length) return true;
    const article = pageId(r.unitIds[0]).split('/')[0];
    if (articlesOf(g, all, code).size && !articlesOf(g, all, code).has(article)) return false;
    // Codul civil din 2009 își scrie numerele cu punct, cel din 1864 nu.
    if (!old.some((x) => articlesOf(g, all, x).has(article)) || (code.year >= 2009 && /\d\.\d{3}(?!\d)/.test(raw))) return true;
    // O republicare nu schimbă clauza de abrogare a legii vechi.
    if (republished >= from && r.context !== 'repeal_clause') return true;
    const { alin, lit } = unit.at(r.start) ?? {};
    return unit.ruling?.(r.start) >= from || unit.changes().some((c) => c.day >= from && (!c.alin.size || !alin || c.alin.has(alin)) && (!c.lit.size || !lit || c.lit.has(lit)));
  };
  const spans = (raw, note, unit) => {
    if (raw.length > MAX_CHARS) return [];
    const text = calm(raw);
    const { refs } = extractReferences(text, ix, act, { numbering: roman ? 'roman' : 'arabic', allowBareInternal: !note });
    const out = [];
    refs.sort((a, b) => a.start - b.start || a.end - b.end);
    refs.forEach((r, i) => {
      let newCode = false;
      if (r.byCodeName && r.kind !== 'internal') {
        // „Codul de procedură civilă, republicat în Monitorul Oficial nr. 45 din 24 februarie 1948” nu e cel din 2010.
        const edition = editionNamed(text.slice(r.end, r.end + 260), { year: r.targetAct.year, published: r.targetAct.mo_date, from: inForce(g, r.targetAct) });
        if (edition === 'veche') return;
        newCode = edition === 'de azi' || saysNew(r, text) || enacts(r.targetAct);
        if (tooNew.has(r.targetAct.id) && !newCode) return;
      }
      // „codul fiscal” al unei firme e un număr, nu Codul fiscal.
      if (/^codul(?:ui)?\s+fiscal/.test(text.slice(r.start, r.start + 20)) && !/(?:din|al|potrivit|conform|condi[țţ]iile|prevederil\p{L}+|dispozi[țţ]iil\p{L}+|normel\p{L}+|sensul|temeiul|baza|aplicarea|modificarea|completarea)\s*$/iu.test(text.slice(0, r.start))) return;
      // „art. 1.113” citit doar până la punct ar duce la articolul 1.
      if (/\d$/.test(text.slice(r.start, r.end)) && /^\.\d{3}(?!\d)/.test(text.slice(r.end, r.end + 5))) return;
      // „fostul art. 12”: numărul dinainte de republicare. În alt act, legătura duce la actul lui.
      const former = r.unitIds?.length && FORMER.test(text.slice(Math.max(0, r.start - 120), r.start));
      if (former && r.kind === 'internal') return;
      const id = former ? null : r.unitIds?.[0];
      if (r.byCodeName && r.kind === 'external' && id && !newCode && !ofToday(r, unit, text.slice(r.start, r.end), text.slice(r.end, r.end + 10))) return;
      const written = r.start + r.refRaw.length;
      // „art. 295^28a”, „art. 5 bis”: alt articol decât 295^28 și 5.
      const annex = /^anex/iu.test(r.refRaw);
      if (!annex && /\d$/.test(r.refRaw) && /^(?:\p{Ll}(?![\p{L})])|\s?(?:bis|ter)(?!\p{L}))/u.test(text.slice(written, written + 6))) return;
      // „art. 13 din prezenta ordonanță”, în textul altui act redat de o notă.
      if (note && r.via === 'explicit_self' && !hostNamed(text, r, act, unit.own)) return;
      // „art. 5”, „art. 5 din prezenta lege” într-un act cu articole romane nu e articolul V: textul e al legii modificate.
      if (r.kind === 'internal' && (!id || (roman && /^art-\d/.test(id) && (r.via === 'bare_internal' || roman.has(id.split('/')[0]))))) return;
      // Într-un regulament anexat, „art. 5” e articolul lui, dacă are unul singur cu acest număr. Titlul „Articolul 5” nu
      // trimite la el însuși.
      const next = text.slice(r.end, r.end + 110);
      const after = afterList(next);
      const ofText = OWN_TEXT.test(after);
      const bare = !OF_ACT.test(after) && (r.via === 'bare_internal' || (r.via === 'explicit_self' && ofText));
      // Într-un titlu care își numerotează articolele din nou (`partea-7`), „art. 9” nu e al legii, dar nici sigur al titlului:
      // „La articolul 7 alineatul (2) se abrogă …” e al legii modificate. Rămâne text. La fel „art. X din prezentul act
      // normativ”, când și titlul are un articol cu acest număr.
      if (r.kind === 'internal' && /^art-/.test(id) && unit.again && (bare || unit.again().has(pageId(id).split('/')[0]))) return;
      const inside = bare && r.kind === 'internal' && /^art-/.test(id) && !note ? unit.annex?.() : null;
      const printed = inside?.get(pageId(id).split('/')[0]);
      const heading = /^[\s„"”«]*$/u.test(text.slice(text.lastIndexOf('\n', r.start - 1) + 1, r.start)) && !/^\s*\p{Ll}/u.test(next);
      if (printed && OF_OTHER.test(after)) return;
      if (inner && (printed > 1 || (printed && heading) || (inside?.size && ofText && !printed))) return;
      const at = (x) => (r.kind === 'internal' ? here(inner && printed ? `${unit.id}/${pageId(x)}` : pageId(x)) : actHref(ix.textOf(r.targetAct), x ? pageId(x) : null, x));
      // „anexa nr. 2a a aceleiași hotărâri”, într-o ordonanță.
      if (annex && r.kind === 'internal' && act.kind !== 'hg' && /^\p{L}?\)?\s+(?:a|la|din)\s+acelea?i?a[șş]i\s+hot[ăa]r/iu.test(text.slice(written, written + 24))) return;
      // „Anexele nr. 1A și 1B”, „anexa nr. 5a)”: anexa cu litera ei, când textul o are.
      const letter = annex && r.kind === 'internal' && /\d$/.test(r.refRaw) ? /^(\p{L})(?!\p{L})/u.exec(text.slice(written, written + 2))?.[1].toLowerCase() : null;
      const lettered = letter && at(`${id}${letter}`);
      const href = lettered || at(id ?? null);
      if (!href) return;
      // „art. 47, 52 și 54 din Legea nr. 227/2015”: actul numit la sfârșit aparține ultimei trimiteri.
      // „alin. 1-3”, fără paranteze: capătul e deja în ce a citit resolverul, dar nu și între unități.
      const from = written - (/[\d)](\s*[-–—]\s*(?:\(?[\d^]+\)?|[a-z]{1,2}\)))$/u.exec(r.refRaw)?.[1].length ?? 0);
      const range = id && r.unitIds.length === 1 && !lettered ? rangeEnd(id, text.slice(from, from + 16)) : null;
      const end = Math.max(refs[i + 1]?.start < r.end ? written : r.end, range ? from + range.length : 0, lettered ? written + 1 : 0);
      if (r.start < (out.at(-1)?.end ?? 0) || end <= r.start) return;
      // „alin. (2) și (3)”: pagina duce la prima, XML-ul le leagă pe toate (`units`).
      const units = (range ? [id, range.id] : id && r.unitIds.length > 1 ? r.unitIds : []).map((x) => ({ id: x, href: at(x) })).filter((x) => x.href);
      // `bare`: „art. 5”, fără actul lui. Într-o anexă cu articole proprii, e articolul anexei.
      out.push({ start: r.start, end, href, ...(bare && { bare: true }), ...(units.length > 1 && { units }) });
    });
    return out;
  };
  /** Articolele scrise într-o unitate: „art-5” → de câte ori e tipărit titlul lui. */
  const headingsIn = (blocks) => {
    const found = new Map();
    for (const b of blocks) for (const line of b.t && b.t !== 'p' ? [] : String(b.text ?? '').split('\n')) {
      const id = innerArticles('x', [{ t: 'p', text: line }])[0]?.slice(2);
      if (id) found.set(id, (found.get(id) ?? 0) + 1);
    }
    return found;
  };
  return (blocks, unitId = '') => {
    // Paragrafele se citesc împreună (o listă își ia actul din rândul de deasupra ei); fiecare notă, singură.
    const text = [];
    let at = 0;
    const starts = blocks.map((b) => {
      if (b.t && b.t !== 'p') return null;
      const s = at;
      text.push(b.text ?? '');
      at += (b.text ?? '').length + 1;
      return s;
    });
    const own = /^art-[^/]+/.exec(unitId)?.[0];
    let changes = null;
    let places = null;
    let inside = null;
    const printed = () => (inside ??= headingsIn(blocks));
    const again = /^partea-\d+$/.test(unitId) ? printed : null;
    const blockAt = (start) => starts.findLastIndex((s) => s != null && s <= start);
    const unit = {
      id: unitId,
      again,
      // Doar în anexe: în preambulul unei decizii, articolele scrise sunt citate din legi.
      annex: /^anexa/.test(unitId) ? printed : null,
      changes: () => (changes ??= changesOf(g, all, [...blocks, ...(added?.get(unitId) ?? [])])),
      at: (start) => (places ??= placesOf(blocks))[blockAt(start)],
      // Ziua hotărârii: scrisă în rândul ei sau în cele de deasupra.
      ruling: (start) => {
        const i = blockAt(start);
        const rows = blocks.slice(Math.max(0, i - 3), i + 1).map((b) => String(b.text ?? '').trim());
        return !/^(?:\(\d|[a-z]\))/.test(rows.at(-1)) && rows.some((t) => RULING.test(t)) ? writtenOn(rows.join(' ')) : null;
      },
    };
    const list = spans(text.join('\n'), false, unit);
    return blocks.map((b, i) => {
      if (b.t === 'note') return spans(b.text ?? '', true, { changes: () => [{ day: writtenOn(b.text ?? '') ?? '', alin: new Set(), lit: new Set() }], at: () => null, own, again });
      if (starts[i] == null) return null;
      const length = (b.text ?? '').length;
      return list.filter((s) => s.start < starts[i] + length && s.end > starts[i]).map((s) => ({ start: Math.max(0, s.start - starts[i]), end: Math.min(length, s.end - starts[i]), href: s.href, ...(s.bare && { bare: true }), ...(s.units && { units: s.units }) }));
    });
  };
}

/** Cel care pune legăturile pe pagină: textul fiecărui bloc ca HTML, sau null pentru cele fără legături. */
export function linker(g, act, opts) {
  const find = refFinder(g, act, opts);
  const linked = (text, list) => {
    const parts = [];
    let pos = 0;
    for (const s of list ?? []) {
      if (s.end <= s.start || s.start < pos) continue;
      parts.push(richText(text.slice(pos, s.start)), html`<a href="${s.href}">${richText(text.slice(s.start, s.end))}</a>`);
      pos = s.end;
    }
    return parts.length ? [...parts, richText(text.slice(pos))] : null;
  };
  return (blocks, unitId) => find(blocks, unitId).map((list, i) => linked(blocks[i].text ?? '', list));
}
