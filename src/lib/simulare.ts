// „Cum s-ar modifica legea”: pentru fiecare articol al unei legi în vigoare pe care îl modifică un proiect, textul de
// acum (data/baseline) și cum ar arăta după instrucțiunile proiectului
// („La articolul 18, după alineatul (1) se introduc două alineate noi…”). Determinist, fără modele și fără importuri de
// Node: rulează la build (paginile proiectelor, prin src/lib/simulare-data.ts), în raportul de verificare
// (scripts/straja-simulare-raport.mjs) și în teste.
//
// Regula de bază: un text îmbinat greșit pe un site civic e mai rău decât niciunul. Aplicăm doar câteva operații, după
// regulile de redactare din Legea nr. 24/2000 (art. 59–62): articolul înlocuit, alineatul (sau litera) înlocuit, alineate
// (sau litere) introduse după unul găsit o singură dată și abrogarea. Orice altceva (sintagme înlocuite, puncte, teze,
// anexe, renumerotări, modificări ale altor acte de modificare, ghilimele lipsă, o ancoră negăsită sau găsită de două
// ori) rămâne „proposal_only”: textul în vigoare și pasajul exact din proiect, fără îmbinare. Dacă o singură instrucțiune
// a articolului nu se poate aplica, nu arătăm îmbinate nici celelalte: am ascunde-o pe cea rămasă.
//
// Instrucțiunile le găsim de două ori, independent: o dată aici (secțiunile și punctele din billSections, src/lib/
// citari.ts) și o dată în data/baseline (scripts/lib/baseline.mjs). Îmbinăm doar când cele două citiri sunt de acord:
// aceleași puncte, pentru același articol al aceluiași act.

import { billSections, findMentions, findRefs } from './citari';

// ─── Tipuri ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export type SimOutcome = 'merged' | 'proposal_only' | 'repeal';

/** Operațiile pe care le știm aplica (și cele recunoscute doar ca să le numim). */
export type SimOp =
  | 'articol_inlocuit'
  | 'alineat_inlocuit'
  | 'alineat_introdus'
  | 'litera_inlocuita'
  | 'litera_introdusa'
  | 'articol_abrogat'
  | 'alineat_abrogat'
  | 'litera_abrogata'
  | 'articol_nou';

/** De ce n-am îmbinat (coduri scurte, pentru raport și pentru teste; pagina spune doar că n-am generat simularea). */
export type SimReason =
  | 'articol_nou'
  | 'articol_nou_exista'
  | 'act_de_modificare'
  | 'articol_duplicat'
  | 'fara_text_in_vigoare'
  | 'note_in_text'
  | 'instructiune_negasita'
  | 'instructiuni_diferite'
  | 'sintagma'
  | 'anexa'
  | 'punct'
  | 'teza'
  | 'parte_din_unitate'
  | 'renumerotare'
  | 'titlu'
  | 'mai_multe_articole'
  | 'instructiune_nerecunoscuta'
  | 'ghilimele'
  | 'text_dupa_citat'
  | 'fara_text_nou'
  | 'ocr'
  | 'eticheta_articol'
  | 'ancora_negasita'
  | 'ancora_multipla'
  | 'numar_existent'
  | 'numere_diferite'
  | 'ordine'
  | 'enumerare_lipsa'
  | 'continuare_ambigua'
  | 'abrogare_combinata'
  | 'operatie_oprita';

/** O instrucțiune a proiectului, cum e scrisă (normalizată doar ca litere: ș/ț cu virgulă, „^1” pentru „¹”). */
export interface SimStep {
  /** Unde e în proiect: „Art. I pct. 3”. */
  where: string;
  /** Instrucțiunea, fără textul nou. */
  instruction: string;
  /** Textul nou, rând cu rând, fără ghilimelele de capăt; null la abrogare sau când nu l-am putut delimita. */
  text: string | null;
  /** Tot pasajul din proiect (instrucțiunea și textul nou), pentru afișare când nu îmbinăm. */
  passage: string;
  op: SimOp | null;
  /** Textul nou n-avea ghilimele (pierdute la recunoașterea PDF-ului): l-am luat întreg, cu toate rândurile numerotate. */
  unquoted?: true;
}

export interface ArticleSim {
  /** Numărul articolului, ca șir: „76^1”, niciodată „761”. */
  num: string;
  outcome: SimOutcome;
  reason: SimReason | null;
  ops: SimOp[];
  steps: SimStep[];
  /** Textul în vigoare, fără rândul cu eticheta („Articolul 18”); null la un articol nou. */
  current: string | null;
  /** Articolul simulat, fără eticheta; doar la „merged”. */
  merged: string | null;
  /** Textul simulat e identic cu cel în vigoare (de exemplu, modificarea e deja în forma consolidată). */
  unchanged?: boolean;
  /** Toate instrucțiunile articolului stau în textul ordonanței aprobate: sunt deja în vigoare, nu le propune proiectul. */
  inOrdinance?: boolean;
  /** Pasul (din `steps`) la care n-am mai putut aplica, pentru raport. */
  failedStep?: number;
}

/** Ce ne trebuie din data/baseline/<slug>.json. */
export interface BaselineArticle {
  num: string;
  status: string;
  instructions?: string[];
  label?: string;
  text?: string;
  duplicates?: number;
  exists?: boolean;
  notes?: string[];
  /** Sursa lui, când nu e a actului (scripts/lib/lege-surse.mjs). */
  source?: string;
  /** Actul care l-a schimbat după forma citită: textul de aici nu mai e cel de acum. */
  changedBy?: { cite: string; date: string };
}
export interface BaselineAct {
  reference: string;
  tipAct?: string;
  numar?: string;
  an?: string;
  status?: string;
  source?: string;
  /** Schimbările publicate după forma citită. */
  later?: { repeals?: boolean }[];
  /** Pagina spune că actul e abrogat: textul din bază se arată, ca ultimul lui text. */
  repealShown?: boolean;
  articles?: BaselineArticle[];
}

/** Operațiile oprite după verificare (raportul din destraja-eval/simulare): rămân „proposal_only”. */
export const DISABLED_OPS: ReadonlySet<SimOp> = new Set<SimOp>([]);

// ─── Text ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const SUPERSCRIPT: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };

/**
 * Textul pregătit pentru citire, fără să-i schimbăm înțelesul: ș/ț cu virgulă în loc de sedilă, „^1” în loc de „¹” (și
 * „^{1}” de la recunoașterea formulelor), spațiile fără rupere, liniuța moale și sfârșiturile de rând Windows.
 */
export function prep(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[   \t]/g, ' ')
    .replace(/­/g, '')
    .replace(/ş/g, 'ș')
    .replace(/Ş/g, 'Ș')
    .replace(/ţ/g, 'ț')
    .replace(/Ţ/g, 'Ț')
    .replace(/\^\{(\d+)\}/g, '^$1')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => `^${[...m].map((c) => SUPERSCRIPT[c]).join('')}`)
    .replace(/(\d)[ ]*\^[ ]*(\d)/g, '$1^$2');
}

/** Pentru comparat: fără diacritice, litere mici, ghilimele și liniuțe la fel, spațiile strânse. */
export function fold(s: string): string {
  return prep(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[„“”«»"]/g, '"')
    .replace(/[‘’`´]/g, "'")
    .replace(/[‐‑‒–—―]/g, '-')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+/g, ' ')
    .trim();
}

// Numerele de pagină și antetele lăsate de scanare: „- 5 -”, „5”, „Pagina 5 din 12”, „5/12”.
const PAGE_LINE = /^\s*(?:[-–—]\s*\d{1,3}\s*[-–—]|\d{1,3}|pagina\s+\d+(?:\s+din\s+\d+)?|\d{1,3}\s*\/\s*\d{1,3})\s*$/i;

// Rândurile unui articol: alineat „(2)”, literă „c)”, punct „3.”, liniuță.
const PAR_LINE = /^\((\d+(?:\^\d+)?)\)\s*/;
const LET_LINE = /^([a-z]{1,2}(?:\^\d+)?)\)\s/;
const PCT_LINE = /^(\d+(?:\^\d+)?)\.\s/;
const DASH_LINE = /^[-–—•]\s/;
type Kind = 'par' | 'let' | 'pct' | 'dash' | 'text';
function kindOf(line: string): { kind: Kind; id: string | null } {
  let m;
  if ((m = PAR_LINE.exec(line))) return { kind: 'par', id: m[1] };
  if ((m = LET_LINE.exec(line))) return { kind: 'let', id: m[1] };
  if ((m = PCT_LINE.exec(line))) return { kind: 'pct', id: m[1] };
  if (DASH_LINE.test(line)) return { kind: 'dash', id: null };
  return { kind: 'text', id: null };
}

/** „3^1” → [3, 1]; „b^2” → [2, 2]; „aa” → [27, 0], după „z”: ordinea numerelor de alineat și a literelor. */
function orderKey(id: string): [number, number] {
  const [base, sup] = id.split('^');
  const n = /^\d+$/.test(base) ? Number(base) : [...base].reduce((acc, c) => acc * 26 + c.charCodeAt(0) - 96, 0);
  return [n, sup ? Number(sup) : 0];
}
const before = (a: string, b: string) => {
  const [x, y] = [orderKey(a), orderKey(b)];
  return x[0] < y[0] || (x[0] === y[0] && x[1] < y[1]);
};

/** Un rând curățat pentru afișare: spațiile strânse. */
const tidy = (l: string) => l.replace(/[ ]{2,}/g, ' ').trim();

/** Rândurile unui text, fără rânduri goale și fără numere de pagină. */
function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map(tidy)
    .filter((l) => l && !PAGE_LINE.test(l));
}

// ─── Instrucțiunile ─────────────────────────────────────────────────────────────────────────────────────────────────

type Target = { kind: 'article' } | { kind: 'par'; ids: string[] } | { kind: 'let'; par: string | null; ids: string[] };
type Parsed =
  | { ok: true; nums: string[]; op: SimOp; target: Target; anchor: string | null }
  | { ok: false; reason: SimReason; nums: string[] };

// Pe textul pliat (fold): fără diacritice, litere mici.
const ART = String.raw`(?:art\.?|articolul(?:ui)?)\s*`;
const NUMX = String.raw`(?:\d{1,3}(?:\.\d{3})+|\d+)(?:\^\d+)?`;
const NUM = `(${NUMX})`;
const ALIN1 = String.raw`(?:alin\.?|alineatul(?:ui)?|alineat)\s*`;
const ALINS = String.raw`(?:alin\.?|alineatele|alineatelor)\s*`;
const LIT1 = String.raw`(?:lit\.?|litera)\s*`;
const LITS = String.raw`(?:lit\.?|literele)\s*`;
const PID = String.raw`\d+(?:\^\d+)?`;
const LID = String.raw`[a-z]{1,2}(?:\^\d+)?`;
const PAR = String.raw`\((${PID})\)`;
const LET = String.raw`(${LID})\)`;
// Listele: „(1^1) și (1^2)”, „(2), (3) și alin. (4)”, „(5^1)-(5^5)”, „f)-h)”, „g) h) și i)”.
const SEP = String.raw`\s*(?:,\s*si|,|si|-)\s*`;
const PARLIST = String.raw`(\(${PID}\)(?:${SEP}(?:alin\.?\s*)?\(${PID}\))*)`;
const LETLIST = String.raw`(${LID}\)(?:(?:${SEP}|\s+)(?:lit\.?\s*)?${LID}\))*)`;
const MOD = String.raw`(?:(?:se modifica(?: si se completeaza)?|se completeaza(?=\s*,?\s*si (?:va|vor) avea))(?:\s*,?\s*(?:si\s+)?(?:va|vor) avea urmatorul (?:cuprins|continut))?|(?:va|vor) avea urmatorul (?:cuprins|continut))`;
const INS = String.raw`(?:se introduc(?:e)?|se completeaza cu)`;
// „… se introduce un nou alineat (2^1) și va avea următorul cuprins”.
const INS_TAIL = String.raw`(?:\s*,?\s*si\s+(?:va|vor)\s+avea\s+urmatorul\s+(?:cuprins|continut))?`;
const COUNT = String.raw`(?:(un|o|doua|trei|patru|cinci|sase|sapte|opt|noua|zece|\d+)\s+)?`;
const NEW_PARS = String.raw`${COUNT}(?:(?:noi|nou)\s+)?(?:alineatele|alineatul|alineate|alineat|alin\.)(?:\s+(?:noi|nou))?\s*,?\s*(?:(?:alin\.|alineatele|alineatul)\s*)?${PARLIST}${INS_TAIL}`;
const NEW_LETS = String.raw`${COUNT}(?:(?:noi|noua)\s+)?(?:literele|litera|litere|lit\.)(?:\s+(?:noi|noua))?\s*,?\s*(?:(?:lit\.|literele|litera)\s*)?${LETLIST}${INS_TAIL}`;
const C = String.raw`\s*,?\s*`;
const PARS1 = String.raw`(?:${ALIN1}${PAR}|${ALINS}${PARLIST})`;
const LETS1 = String.raw`(?:${LIT1}${LET}|${LITS}${LETLIST})`;
const IN_PAR = String.raw`(?:(?:la\s+)?${ALIN1}${PAR}${C})?`;

const COUNTS: Record<string, number> = { un: 1, o: 1, doua: 2, trei: 3, patru: 4, cinci: 5, sase: 6, sapte: 7, opt: 8, noua: 9, zece: 10 };
const countOf = (w: string | undefined) => (w === undefined ? null : (COUNTS[w] ?? Number(w)));
const artNum = (s: string) => s.replace(/\.(?=\d{3})/g, '');

/**
 * Numerele dintr-o listă, cu intervalele desfăcute: „(5^1)-(5^3)” → 5^1, 5^2, 5^3; „f)-h)” → f, g, h; „(4)-(6)” → 4, 5,
 * 6. Un interval între numere de alt fel („(5)-(5^3)”, „(3^2)-(4)”) nu-l ghicim: null.
 */
function ids(list: string): string[] | null {
  const toks = [...list.matchAll(/\(?([a-z]{1,2}|\d+)(?:\^(\d+))?\)/g)].map((m) => ({ base: m[1], sup: m[2] ?? null, at: m.index!, end: m.index! + m[0].length }));
  const out: string[] = [];
  const id = (t: { base: string; sup: string | null }) => (t.sup ? `${t.base}^${t.sup}` : t.base);
  toks.forEach((t, i) => {
    const prev = toks[i - 1];
    if (prev && /-/.test(list.slice(prev.end, t.at))) {
      const letters = /^[a-z]$/.test(t.base);
      let from: number;
      let to: number;
      let make: (k: number) => string;
      if (prev.sup && t.sup && prev.base === t.base) {
        [from, to] = [Number(prev.sup), Number(t.sup)];
        make = (k) => `${t.base}^${k}`;
      } else if (!prev.sup && !t.sup && letters === /^[a-z]$/.test(prev.base) && /^(?:[a-z]|\d+)$/.test(prev.base + '') && /^(?:[a-z]|\d+)$/.test(t.base)) {
        [from, to] = letters ? [prev.base.charCodeAt(0), t.base.charCodeAt(0)] : [Number(prev.base), Number(t.base)];
        make = (k) => (letters ? String.fromCharCode(k) : String(k));
      } else {
        out.push('?');
        return;
      }
      if (to <= from || to - from > 30) {
        out.push('?');
        return;
      }
      for (let k = from + 1; k <= to; k++) out.push(make(k));
      return;
    }
    out.push(id(t));
  });
  return out.includes('?') || new Set(out).size !== out.length ? null : out;
}

const G = {
  artRepl: new RegExp(String.raw`^${ART}${NUM}${C}${MOD}$`),
  artRepeal: new RegExp(String.raw`^${ART}${NUM}\s+se abroga$`),
  artsRepeal: new RegExp(String.raw`^(?:articolele|art\.)\s*${NUM}((?:${SEP}${NUMX})+)\s+se abroga$`),
  artIns: new RegExp(
    String.raw`^dupa ${ART}${NUM}${C}${INS}\s+${COUNT}(?:(?:noi|nou)\s+)?(?:articolele|articolul|articole|articol|art\.)(?:\s+(?:noi|nou))?\s*,?\s*(?:(?:art\.|articolele|articolul)\s*)?(${NUMX}(?:${SEP}${NUMX})*)${INS_TAIL}$`,
  ),
  parRepl: new RegExp(String.raw`^la ${ART}${NUM}${C}(?:la\s+)?${PARS1}${C}${MOD}$`),
  parRepeal: new RegExp(String.raw`^la ${ART}${NUM}${C}(?:la\s+)?${PARS1}${C}se abroga$`),
  parIns: new RegExp(String.raw`^la ${ART}${NUM}${C}dupa ${ALIN1}${PAR}${C}${INS}\s+${NEW_PARS}$`),
  // Fără ancoră, la sfârșitul articolului: „La articolul 143 se introduce un nou alineat, alin. (8)”.
  parInsEnd: new RegExp(String.raw`^(?:la )?${ART}${NUM}${C}${INS}\s+${NEW_PARS}$`),
  letRepl: new RegExp(String.raw`^la ${ART}${NUM}${C}${IN_PAR}${LETS1}${C}${MOD}$`),
  letRepeal: new RegExp(String.raw`^la ${ART}${NUM}${C}${IN_PAR}${LETS1}${C}se abroga$`),
  letIns: new RegExp(String.raw`^la ${ART}${NUM}${C}${IN_PAR}dupa ${LIT1}${LET}${C}${INS}\s+${NEW_LETS}$`),
  letInsEnd: new RegExp(String.raw`^la ${ART}${NUM}${C}${IN_PAR}${INS}\s+${NEW_LETS}$`),
};

// Cuvintele care spun ce fel de modificare nu aplicăm, pentru motivul din raport.
const REJECT: [RegExp, SimReason][] = [
  [/\banex/, 'anexa'],
  [/sintagm|\bcuvant|\bcuvintel|\bexpresi|\btextul\b|se inlocuies|\bnota\b|\bnotele\b/, 'sintagma'],
  [/renumerot/, 'renumerotare'],
  [/\bteza|\btezele/, 'teza'],
  [/partea (?:introductiva|dispozitiva|finala)|\bpartea a\b/, 'parte_din_unitate'],
  [/\bpct\.|\bpunct(?:ul|ele|ului|elor)?\b/, 'punct'],
  [/denumirea|\btitlul|\bcapitol|\bsectiun|\bmarginal/, 'titlu'],
];

// Ce urmează după instrucțiune, ca să rămână doar ce spune ea: „…, cu următorul cuprins”, „după cum urmează”, „…, care va
// avea următorul cuprins”, „…, următorul cuprins”; „și va avea următorul cuprins” rămâne (face parte din „se modifică”).
const TAIL =
  /\s*,?\s*(?:(?:cu|avand|care\s+(?:va|vor)\s+avea(?:\s+cu)?)\s+urmatorul\s+(?:cuprins|continut)|dupa\s+cum\s+urmeaza|(?<!avea\s)urmatorul\s+(?:cuprins|continut))\s*$/;

/**
 * Aceeași instrucțiune, în forma obișnuită „la articolul N, …”: „Alineatul (3) al articolului 68 se modifică”, „Alin.
 * (4) de la art. 60…”, „După alin. (2) al art. 10 se introduce…”, „Articolul 68, alineatul (4), litera d)…”; „alin. 1”
 * → „alin. (1)”, „(2)^1” → „(2^1)”, „litera (n^3)” → „litera n^3)”.
 */
function canon(h: string): string {
  let s = h
    .replace(/\((\d+)\)\^(\d+)/g, '($1^$2)')
    .replace(/\b(lit\.?|litera|literele)\s*\(([a-z](?:\^\d+)?)\)/g, '$1 $2)')
    .replace(/\b(alin\.?|alineatul|alineatele|alineat)\s*(\d+(?:\^\d+)?)(?![\d)^.])/g, '$1 ($2)');
  let m = new RegExp(String.raw`^(dupa\s+)?((?:alin|alineat|lit\b|lit\.|litera|literele)[^]*?)\s*,?\s*(?:al|a|ale|de la|din)\s+(?:art\.?|articolul(?:ui)?)\s*(${NUMX})\s*,?\s*((?:se|va|vor)\s[^]*)$`).exec(s);
  if (m) s = `la articolul ${m[3]}, ${m[1] ?? ''}${m[2]} ${m[4]}`;
  else if ((m = new RegExp(String.raw`^(?:art\.?|articolul)\s*(${NUMX})\s*,?\s*((?:alin|alineat|lit\b|lit\.|litera|literele|dupa)[^]*)$`).exec(s))) s = `la articolul ${m[1]}, ${m[2]}`;
  return s;
}

/** Citește o instrucțiune (fără numărul punctului și fără actul numit în ea). */
export function parseInstruction(head: string): Parsed {
  const h = canon(
    fold(head)
      .replace(/[.;:,\s]+$/, '')
      .replace(TAIL, '')
      .replace(/[.;:,\s]+$/, ''),
  );
  const loose = looseNums(head);
  const fail = (reason: SimReason, nums = loose): Parsed => ({ ok: false, reason, nums });
  const one = (m: RegExpExecArray) => [artNum(m[1])];
  let m: RegExpExecArray | null;
  if ((m = G.artRepl.exec(h))) return { ok: true, nums: one(m), op: 'articol_inlocuit', target: { kind: 'article' }, anchor: null };
  if ((m = G.artRepeal.exec(h))) return { ok: true, nums: one(m), op: 'articol_abrogat', target: { kind: 'article' }, anchor: null };
  if ((m = G.artsRepeal.exec(h))) {
    const rest = [...m[2].matchAll(new RegExp(NUMX, 'g'))].map((x) => artNum(x[0]));
    if (/-/.test(m[2])) return fail('numere_diferite');
    return { ok: true, nums: [artNum(m[1]), ...rest], op: 'articol_abrogat', target: { kind: 'article' }, anchor: null };
  }
  if ((m = G.artIns.exec(h))) {
    const list = [...m[3].matchAll(new RegExp(NUMX, 'g'))].map((x) => artNum(x[0]));
    const n = countOf(m[2]);
    if (/-/.test(m[3]) || (n !== null && n !== list.length)) return fail('numere_diferite', list);
    return { ok: true, nums: list, op: 'articol_nou', target: { kind: 'article' }, anchor: artNum(m[1]) };
  }
  // Grupurile: 1 articolul; apoi, după caz, alineatul (unul sau lista), ancora, numărul cuvântului („două”), lista nouă.
  if ((m = G.parRepl.exec(h)) || (m = G.parRepeal.exec(h))) {
    const list = m[2] ? [m[2]] : ids(m[3]);
    if (!list) return fail('numere_diferite', one(m));
    const op = /abroga$/.test(h) ? 'alineat_abrogat' : 'alineat_inlocuit';
    return { ok: true, nums: one(m), op, target: { kind: 'par', ids: list }, anchor: null };
  }
  if ((m = G.parIns.exec(h)) || (m = G.parInsEnd.exec(h))) {
    const anchored = m.length > 4;
    const [word, raw] = anchored ? [m[3], m[4]] : [m[2], m[3]];
    const list = ids(raw);
    const n = countOf(word);
    if (!list || (n !== null && n !== list.length)) return fail('numere_diferite', one(m));
    return { ok: true, nums: one(m), op: 'alineat_introdus', target: { kind: 'par', ids: list }, anchor: anchored ? m[2] : null };
  }
  if ((m = G.letRepl.exec(h)) || (m = G.letRepeal.exec(h))) {
    const list = m[3] ? [m[3]] : ids(m[4]);
    if (!list) return fail('numere_diferite', one(m));
    const op = /abroga$/.test(h) ? 'litera_abrogata' : 'litera_inlocuita';
    return { ok: true, nums: one(m), op, target: { kind: 'let', par: m[2] ?? null, ids: list }, anchor: null };
  }
  if ((m = G.letIns.exec(h))) {
    const list = ids(m[5]);
    const n = countOf(m[4]);
    if (!list || (n !== null && n !== list.length)) return fail('numere_diferite', one(m));
    return { ok: true, nums: one(m), op: 'litera_introdusa', target: { kind: 'let', par: m[2] ?? null, ids: list }, anchor: m[3] };
  }
  if ((m = G.letInsEnd.exec(h))) {
    const list = ids(m[4]);
    const n = countOf(m[3]);
    if (!list || (n !== null && n !== list.length)) return fail('numere_diferite', one(m));
    return { ok: true, nums: one(m), op: 'litera_introdusa', target: { kind: 'let', par: m[2] ?? null, ids: list }, anchor: null };
  }
  for (const [re, reason] of REJECT) if (re.test(h)) return fail(reason);
  if (loose.length > 1) return fail('mai_multe_articole');
  return fail('instructiune_nerecunoscuta');
}

// Verbele unei instrucțiuni de modificare; o dispoziție tranzitorie („Ordinul prevăzut la art. 16 … se aprobă în 90 de
// zile”, „Prin excepție de la art. 3…”) nu le are și nu modifică articolul pe care îl pomenește.
const AMEND_VERB = /se\s+(?:modific|complet|abrog|introduc|înlocui|inlocui|renumerot)|(?:va|vor)\s+avea\s+următorul|următorul\s+(?:cuprins|conținut)/i;

/**
 * Articolele (arabe) pe care pare să le atingă o instrucțiune pe care n-o putem citi, ca să le oprim: cele numite în ea,
 * în afara citatelor („după sintagma „art. 20 alin. (1)”” nu atinge articolul 20), doar dacă e o instrucțiune de modificare.
 */
function looseNums(head: string): string[] {
  const h = prep(head).replace(/[„“"«][^„“”"«»]*[”“"»]/g, ' ');
  if (!AMEND_VERB.test(h)) return [];
  return [...new Set(findRefs(h).filter((r) => r.kind === 'art' && !r.roman).map((r) => r.num))];
}

// ─── Pasajul nou ────────────────────────────────────────────────────────────────────────────────────────────────────

const OPENERS = '„“"«';
const VERBS = /se\s+(?:modific|abrog|introduc|complet|înlocui|inlocui|renumerot)|următorul\s+cuprins|urmatorul\s+cuprins/i;
// Un punct de instrucțiune înghițit de un citat neînchis: „5. La articolul 40, …”.
const SWALLOWED = /\n\s*\d{1,3}(?:\^\d+)?\.\s*(?:La\s+art|După\s+art|Dupa\s+art|Articolul\s+[\d.^]+\s+se\s|Art\.\s*[\d.^]+\s+se\s|Alineatul\s+\()/;

/** Adâncimea ghilimelelor la fiecare semn: „ și « deschid, ” și » închid, “ și " deschid după spațiu și închid altfel. */
function quoteDepth(s: string, from: number, stop: (depth: number, at: number) => boolean): number {
  let depth = 0;
  for (let j = from; j < s.length; j++) {
    const c = s[j];
    const openCtx = /[\s(\[„]/.test(j > 0 ? s[j - 1] : '\n');
    if (c === '„' || c === '«') depth++;
    else if (c === '”' || c === '»') depth--;
    else if (c === '“' || c === '"') depth += openCtx ? 1 : -1;
    else continue;
    if (depth < 0 || stop(depth, j)) return depth < 0 ? -1 : j;
  }
  return depth === 0 ? s.length : -2;
}

/** Ce urmează după instrucțiune, fără numerele de pagină și fără formula de final și semnăturile. */
const cleanRest = (rest: string) =>
  rest
    .split(SIGNATURES)[0]
    .split('\n')
    .filter((l) => !PAGE_LINE.test(l))
    .join('\n')
    .trim();

export type Quoted = { ok: true; text: string; used: string; quoted: boolean } | { ok: false; reason: SimReason };

/**
 * Textul nou de după instrucțiune. Între ghilimele: ele trebuie să se închidă (ținem socoteala celor din interior:
 * „denumită „Agenția””), iar după ele pot veni doar punctuație, alt citat (blocuri citate unul după altul) sau formula
 * de final, fără nicio instrucțiune. Multe texte recunoscute din PDF au pierdut ghilimelele (toate, sau doar pe cele de
 * închidere): atunci textul nou e tot restul punctului (`quoted: false`), iar apelantul cere ca fiecare rând să fie un
 * alineat, o literă sau un punct numerotat, ca nimic străin să nu intre în articol.
 */
export function quotedText(rest: string): Quoted {
  const s = cleanRest(rest);
  if (!s) return { ok: false, reason: 'fara_text_nou' };
  const unquoted = (body: string): Quoted => {
    const text = body.trim();
    if (!text) return { ok: false, reason: 'fara_text_nou' };
    if (SWALLOWED.test(`\n${text}`) && VERBS.test(text)) return { ok: false, reason: 'ghilimele' };
    // Ghilimelele din interior trebuie să fie perechi.
    return quoteDepth(text, 0, () => false) === text.length ? { ok: true, text, used: body, quoted: false } : { ok: false, reason: 'ghilimele' };
  };
  // O ghilimea de închidere rătăcită la capăt, fără cea de deschidere.
  const trimClose = (x: string) => (quoteDepth(x, 0, () => false) === -1 ? x.replace(/[”“"»]([.;]?)\s*$/, '$1') : x);
  if (!OPENERS.includes(s[0])) return unquoted(trimClose(s));
  const blocks: string[] = [];
  let i = 0;
  let last = 0;
  for (;;) {
    const end = quoteDepth(s, i, (d) => d === 0);
    if (end < 0 || end >= s.length) {
      // Deschise o singură dată și niciodată închise (ghilimelele de închidere pierdute): restul punctului, fără ele.
      if (!blocks.length && end === -2 && !/[„“”"«»]/.test(s.slice(1))) return unquoted(s.slice(1));
      return { ok: false, reason: 'ghilimele' };
    }
    const block = s.slice(i + 1, end);
    if (SWALLOWED.test(`\n${block}`) && VERBS.test(block)) return { ok: false, reason: 'ghilimele' };
    blocks.push(block);
    last = end + 1;
    const after = s.slice(end + 1);
    const next = /^[.;,]?[ ]*\n\s*(?=[„“"«])/.exec(after);
    if (next) {
      i = end + 1 + next[0].length;
      continue;
    }
    const tail = after.replace(/^[\s.;,]+/, '');
    if (tail && VERBS.test(tail)) return { ok: false, reason: 'text_dupa_citat' };
    if (/^[„“"«]/.test(tail)) return { ok: false, reason: 'text_dupa_citat' };
    // Alt text după citat (nu formula de final, pe care am tăiat-o): poate fi o parte din textul nou rămasă în afara
    // ghilimelelor. Nu ghicim.
    if (/\p{L}/u.test(tail)) return { ok: false, reason: 'text_dupa_citat' };
    break;
  }
  const text = blocks.join('\n').trim();
  return text ? { ok: true, text, used: s.slice(0, last), quoted: true } : { ok: false, reason: 'fara_text_nou' };
}

/**
 * Rândurile textului nou. Un rând fără marcaj care începe cu literă mică, după unul care nu se încheie cu punctuație,
 * e continuarea lui, ruptă la scanare: îl lipim. O despărțire în silabe la capăt de rând („adminis-” / „trativ”) nu o
 * putem desface sigur („pre- și postangajare” e corect): nu îmbinăm.
 */
function newLines(text: string): { ok: true; lines: string[] } | { ok: false; reason: SimReason } {
  const out: string[] = [];
  for (const line of linesOf(text)) {
    const prev = out.at(-1);
    // Și un rând cu majusculă, când cel de dinainte e numerotat și se rupe în mijlocul frazei („b) … Ordonanței de urgență
    // a” / „Guvernului nr. 50/2010 …”). Sub o denumire (rând fără număr) nu lipim: acolo începe textul articolului.
    const midSentence = prev !== undefined && kindOf(prev).kind !== 'text' && /[a-zăâîșț\d,]$/.test(prev);
    if (prev !== undefined && kindOf(line).kind === 'text' && (/^[a-zăâîșț]/.test(line) || midSentence) && !/[.;:!?]$/.test(prev)) {
      if (/[a-zăâîșț]-$/i.test(prev)) return { ok: false, reason: 'ocr' };
      out[out.length - 1] = `${prev} ${line}`;
    } else out.push(line);
  }
  return out.length ? { ok: true, lines: out } : { ok: false, reason: 'fara_text_nou' };
}

// „Art. 13. - ”, „Articolul 13 – ”, „Art. 76^1. —” la începutul textului nou.
const ART_LABEL = /^(?:Art\.?|Articolul)\s*((?:\d{1,3}(?:\.\d{3})+|\d+)(?:\^\d+)?)\s*\.?\s*(?:[-–—:]\s*)?/i;

// ─── Articolul ca listă de rânduri ──────────────────────────────────────────────────────────────────────────────────

/** Blocul unui alineat sau al unei litere: rândul lui și cele de sub el, până la următorul de același fel. */
interface Block {
  start: number;
  end: number;
  id: string;
}

/** Alineatele articolului (rândurile „(n)” și tot ce e sub ele). */
function parBlocks(lines: string[]): Block[] {
  const out: Block[] = [];
  lines.forEach((l, i) => {
    const k = kindOf(l);
    if (k.kind !== 'par') return;
    if (out.length) out[out.length - 1].end = i;
    out.push({ start: i, end: lines.length, id: k.id! });
  });
  return out;
}

/** Literele dintr-o porțiune [from, to) (un alineat sau tot articolul). */
function letBlocks(lines: string[], from: number, to: number): Block[] {
  const out: Block[] = [];
  for (let i = from; i < to; i++) {
    const k = kindOf(lines[i]);
    if (k.kind === 'par') break;
    if (k.kind !== 'let') continue;
    if (out.length) out[out.length - 1].end = i;
    out.push({ start: i, end: to, id: k.id! });
  }
  return out;
}

const increasing = (list: string[]) => list.every((id, i) => i === 0 || before(list[i - 1], id));

/** Numerotarea e în ordine: alineatele, apoi literele din fiecare alineat (sau din articol). */
function wellNumbered(lines: string[]): boolean {
  const pars = parBlocks(lines);
  if (!increasing(pars.map((p) => p.id))) return false;
  const scopes = pars.length ? pars.map((p) => [p.start + 1, p.end] as const) : [[0, lines.length] as const];
  return scopes.every(([a, b]) => {
    const lets = letBlocks(lines, a, b);
    if (!increasing(lets.map((l) => l.id))) return false;
    // O enumerare începe cu a) și vine după o frază încheiată cu „:”. Altfel litera e, de regulă, un rest dintr-o notă
    // a portalului („c) prevederile art. II pct. 5 … se aplică …”) lipit de alineat.
    if (!lets.length) return true;
    const prev = lines[lets[0].start - 1] ?? '';
    return /^a(?:\^\d+)?$/.test(lets[0].id) && /:\s*$/.test(prev);
  });
}

type Applied = { ok: true; lines: string[] } | { ok: false; reason: SimReason };

/**
 * Numerele de introdus există deja. Dacă fiecare are deja exact textul propus (modificarea e în vigoare, de regulă pentru
 * că legea a fost între timp adoptată), articolul rămâne cum e; altfel nu ghicim.
 */
function already(lines: string[], blocks: Block[], parts: string[][]): Applied {
  const same = parts.every((p) => {
    const b = unique(blocks, kindOf(p[0]).id!);
    return typeof b !== 'string' && fold(lines.slice(b.start, b.end).join(' ')) === fold(p.join(' '));
  });
  return same ? { ok: true, lines } : { ok: false, reason: 'numar_existent' };
}

/** Blocurile cu numărul dat; trebuie să fie exact unul. */
function unique(blocks: Block[], id: string): Block | SimReason {
  const hits = blocks.filter((b) => b.id === id);
  return hits.length === 1 ? hits[0] : hits.length ? 'ancora_multipla' : 'ancora_negasita';
}

/** Textul nou împărțit pe blocuri cu numerele așteptate, exact în ordinea lor. */
function splitNew(lines: string[], kind: 'par' | 'let', want: string[]): string[][] | null {
  const out: string[][] = [];
  for (const l of lines) {
    const k = kindOf(l);
    if (k.kind === kind) out.push([l]);
    else if (!out.length) return null;
    else out[out.length - 1].push(l);
  }
  const got = out.map((b) => kindOf(b[0]).id);
  return got.length === want.length && got.every((id, i) => id === want[i]) ? out : null;
}

/** Literele unui bloc „ambigue”: un rând fără marcaj sub o literă poate fi al literei sau al alineatului. */
const ambiguous = (lines: string[], b: Block) => lines.slice(b.start + 1, b.end).some((l) => kindOf(l).kind === 'text');

/** Unde stau literele: într-un alineat anume, sau direct în articol (doar dacă articolul n-are alineate). */
function letterScope(lines: string[], par: string | null): { from: number; to: number } | SimReason {
  const pars = parBlocks(lines);
  if (par === null) return pars.length ? 'ancora_negasita' : { from: 0, to: lines.length };
  const p = unique(pars, par);
  return typeof p === 'string' ? p : { from: p.start + 1, to: p.end };
}

interface Op {
  op: SimOp;
  target: Target;
  anchor: string | null;
  lines: string[] | null;
}

/** Aplică o instrucțiune pe rândurile articolului (fără eticheta lui). */
function apply(lines: string[], num: string, o: Op): Applied {
  const t = o.target;
  if (o.op === 'articol_inlocuit') {
    const first = o.lines![0];
    const m = ART_LABEL.exec(first);
    if (!m || artNum(m[1]) !== num) return { ok: false, reason: 'eticheta_articol' };
    let rest = first.slice(m[0].length).replace(/^[\s:.\-–—]+/, '').trim();
    // „Art. 279: Realizarea lucrărilor (1) Lucrările …”: denumirea și alineatul (1) pe același rând. Le despărțim doar
    // când denumirea e întocmai cea de acum.
    const head: string[] = [];
    const t1 = /^([^()]{3,200}?)\s+(\(1\)\s.*)$/.exec(rest);
    if (t1 && lines[0] && kindOf(lines[0]).kind === 'text' && fold(lines[0]) === fold(t1[1])) {
      head.push(t1[1]);
      rest = t1[2];
    }
    return { ok: true, lines: [...head, ...(rest ? [rest] : []), ...o.lines!.slice(1)] };
  }
  if (t.kind === 'par') {
    const pars = parBlocks(lines);
    if (o.op === 'alineat_abrogat') {
      let out = lines;
      for (const id of t.ids) {
        const b = unique(parBlocks(out), id);
        if (typeof b === 'string') return { ok: false, reason: b };
        out = [...out.slice(0, b.start), `(${id}) Abrogat.`, ...out.slice(b.end)];
      }
      return { ok: true, lines: out };
    }
    let body = o.lines!;
    // „Art. 1. - (1) Dispozițiile…”: textul alineatului (1) vine uneori cu eticheta articolului în față.
    const m = ART_LABEL.exec(body[0]);
    if (m) {
      if (artNum(m[1]) !== num) return { ok: false, reason: 'eticheta_articol' };
      body = [body[0].slice(m[0].length).trim(), ...body.slice(1)];
    }
    const parts = splitNew(body, 'par', t.ids);
    if (!parts) return { ok: false, reason: 'numere_diferite' };
    if (o.op === 'alineat_inlocuit') {
      let out = lines;
      for (const [i, id] of t.ids.entries()) {
        const b = unique(parBlocks(out), id);
        if (typeof b === 'string') return { ok: false, reason: b };
        // „(2) … următoarele:” fără literele de sub el, când alineatul de acum are o enumerare: pare doar partea
        // introductivă, scrisă greșit ca alineat întreg. Nu ghicim.
        const hasSub = out.slice(b.start + 1, b.end).some((l) => kindOf(l).kind !== 'text');
        if (hasSub && parts[i].length === 1 && /:\s*$/.test(parts[i][0])) return { ok: false, reason: 'enumerare_lipsa' };
        out = [...out.slice(0, b.start), ...parts[i], ...out.slice(b.end)];
      }
      return { ok: true, lines: out };
    }
    // alineat_introdus: după ancoră, cu numere noi care încap între ancoră și alineatul următor. Fără ancoră, la sfârșitul
    // articolului, după ultimul alineat.
    const a = o.anchor ? unique(pars, o.anchor) : (pars.at(-1) ?? 'ancora_negasita');
    if (typeof a === 'string') return { ok: false, reason: a };
    if (t.ids.some((id) => pars.some((p) => p.id === id))) return already(lines, pars, parts);
    const next = pars.find((p) => p.start === a.end);
    const chain = [a.id, ...t.ids, ...(next ? [next.id] : [])];
    if (!increasing(chain)) return { ok: false, reason: 'ordine' };
    return { ok: true, lines: [...lines.slice(0, a.end), ...parts.flat(), ...lines.slice(a.end)] };
  }
  if (t.kind === 'let') {
    const scope = letterScope(lines, t.par);
    if (typeof scope === 'string') return { ok: false, reason: scope };
    const lets = letBlocks(lines, scope.from, scope.to);
    if (o.op === 'litera_abrogata' || o.op === 'litera_inlocuita') {
      const parts = o.op === 'litera_inlocuita' ? splitNew(o.lines!, 'let', t.ids) : null;
      if (o.op === 'litera_inlocuita' && !parts) return { ok: false, reason: 'numere_diferite' };
      const found: { b: Block; repl: string[] }[] = [];
      for (const [i, id] of t.ids.entries()) {
        const b = unique(lets, id);
        if (typeof b === 'string') return { ok: false, reason: b };
        if (ambiguous(lines, b)) return { ok: false, reason: 'continuare_ambigua' };
        found.push({ b, repl: parts ? parts[i] : [`${id}) Abrogată.`] });
      }
      // De la ultima la prima, ca pozițiile celorlalte să rămână valabile.
      let out = lines;
      for (const { b, repl } of found.sort((x, y) => y.b.start - x.b.start)) out = [...out.slice(0, b.start), ...repl, ...out.slice(b.end)];
      return { ok: true, lines: out };
    }
    // litera_introdusa
    const parts = splitNew(o.lines!, 'let', t.ids);
    if (!parts) return { ok: false, reason: 'numere_diferite' };
    const a = o.anchor ? unique(lets, o.anchor) : (lets.at(-1) ?? 'ancora_negasita');
    if (typeof a === 'string') return { ok: false, reason: a };
    if (ambiguous(lines, a)) return { ok: false, reason: 'continuare_ambigua' };
    if (t.ids.some((id) => lets.some((l) => l.id === id))) return already(lines, lets, parts);
    const next = lets.find((l) => l.start === a.end);
    const chain = [a.id, ...t.ids, ...(next ? [next.id] : [])];
    if (!increasing(chain)) return { ok: false, reason: 'ordine' };
    return { ok: true, lines: [...lines.slice(0, a.end), ...parts.flat(), ...lines.slice(a.end)] };
  }
  return { ok: false, reason: 'instructiune_nerecunoscuta' };
}

// ─── Proiectul ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** O instrucțiune din proiect: un punct („3. La articolul 8…”) sau un articol al proiectului fără puncte. */
interface Unit {
  where: string;
  start: number;
  /** Instrucțiunea, fără numărul punctului și fără actul numit în ea. */
  head: string;
  /** Instrucțiunea, cum e scrisă. */
  instruction: string;
  /** Ce urmează după instrucțiune. */
  rest: string;
  /** Textul nou dintre ghilimele, dacă l-am putut delimita. */
  quoted: Quoted;
  /** Punctul următor din aceeași secțiune e și el o instrucțiune (sau nu mai e niciunul): punctul ăsta nu e tăiat la jumătate. */
  nextIsInstruction: boolean;
  /** Tot pasajul, pentru afișare. */
  passage: string;
  /** Pliat, pentru potrivirea cu instrucțiunile din baseline. */
  folded: string;
  parsed: Parsed;
}

// Eticheta articolului proiectului la început de secțiune: „Art. II. –”, „Articol unic.”, „Art. 5. —”.
const BILL_LABEL = /^\s*(?:Art(?:icolul|icol|\.)?\s*(?:[IVXL]+(?:\^\d+)?|unic|\d+(?:\^\d+)?)\b\.?|ARTICOL\s+UNIC\.?)\s*[-–—.:]?\s*/i;
const POINT_NUM = /^\s*\d{1,3}(?:\^\d+)?\.\s*/;
// Instrucțiunea se termină la două puncte înaintea textului nou („…cuprins:”, „…urmează:”, „…: „”).
const HEAD_END = /(?:cuprins|con[țţ]inut|urmeaz[ăa])\s*:|:\s*(?=[„“«"])/i;
// Ce vine după actul numit într-o instrucțiune („…, publicată în Monitorul Oficial…, după alineatul (2) se introduce…”).
const AFTER_ACT = /,?\s*(?:după\s+(?:alin|lit|art)|dupa\s+(?:alin|lit|art)|alineat(?:ul|ele)\s*\(|alin\.\s*\(|liter(?:a|ele)\s+[a-z]{1,2}\)|lit\.\s*[a-z]{1,2}\)|se\s+(?:modific|complet|abrog|introduc)|(?:va|vor)\s+avea\s+urm)/i;
const LINKING = /\s*(?:\b(?:din|al|ale|a|în|in)\s*)?$/i;
// Formula de final a unei legi și semnăturile, după ultimul punct.
const SIGNATURES = /\n\s*(?:Această lege a fost adoptată|Acest proiect de lege a fost adoptat|Această ordonanță|PREȘEDINTELE|PRIM-MINISTRU|Președinte(?:le)?(?: al)? (?:Camerei|Senatului))/;

/** Instrucțiunea fără actul numit în ea: „Articolul 11 din Legea nr. 123/2008 …, se modifică” → „Articolul 11 se modifică”. */
function withoutAct(head: string, acts: ActLike[]): string {
  const m = findMentions(head, acts)[0];
  if (!m) return head;
  const pre = head.slice(0, m.start).replace(LINKING, '');
  const after = head.slice(m.end);
  const k = AFTER_ACT.exec(after);
  if (!k) return head;
  const post = after.slice(k.index).replace(/^\s*,\s*/, '').trim();
  // „Articolul 46^2 [din …] se abrogă”: verbul se lipește fără virgulă; „La articolul 56 [din …], alineatele …”: cu virgulă.
  const glue = /^(?:se|va|vor)\s/i.test(post) ? ' ' : ', ';
  return pre.trim() ? `${pre.trim()}${glue}${post}` : post;
}

type ActLike = { key: string; aliases?: string[] };
export const actKeyOf = (a: Pick<BaselineAct, 'tipAct' | 'numar' | 'an'>) => `${a.tipAct} ${a.numar}/${a.an}`;

/** Instrucțiunile pentru fiecare act (indicele din `acts`), în ordinea din proiect. */
function unitsByAct(text: string, acts: ActLike[]): Map<number, Unit[]> {
  const { sections } = billSections(text, acts);
  const out = new Map<number, Unit[]>();
  for (const s of sections) {
    if (s.act === null) continue;
    const list = out.get(s.act) ?? [];
    out.set(s.act, list);
    // Antetul cu un articol („Art. I. – Articolul 5 din Legea nr. … se modifică după cum urmează:”): punctele fără
    // articol („1. Alineatul (2) va avea…”) sunt ale lui.
    const headerEnd = s.points.length ? s.points[0].start : s.end;
    const header = text.slice(s.start, headerEnd).replace(BILL_LABEL, '');
    const hm = findMentions(header, acts)[0];
    const headerNums = hm ? findRefs(header.slice(0, hm.start)).filter((r) => r.kind === 'art' && !r.roman) : [];
    const headerArt = headerNums.length === 1 ? headerNums[0].num : null;
    const pieces = s.points.length
      ? s.points.map((p) => ({ where: p.label, start: p.start, end: p.end, label: POINT_NUM }))
      : [{ where: s.label, start: s.start, end: s.end, label: BILL_LABEL }];
    for (const p of pieces) {
      const raw = text.slice(p.start, p.end);
      const body = raw.replace(p.label, '');
      const cut = HEAD_END.exec(body);
      // Fără două puncte (abrogările): instrucțiunea e primul paragraf.
      const headEnd = cut ? cut.index + cut[0].length : (/\n\s*\n|\n/.exec(body)?.index ?? body.length);
      const instruction = body.slice(0, headEnd).replace(/\s+/g, ' ').trim();
      let head = withoutAct(instruction.replace(/:\s*$/, ''), acts);
      if (s.points.length && headerArt && /^(?:alineatul|alin\.|după\s+(?:alin|lit)|dupa\s+(?:alin|lit)|litera|lit\.|la\s+alin|la\s+lit)/i.test(head))
        head = `La articolul ${headerArt}, ${head}`;
      const rest = body.slice(headEnd);
      const quoted = quotedText(rest);
      // Pasajul de arătat: instrucțiunea și textul nou, fără formula de final și semnăturile de după ultimul punct.
      const tail = quoted.ok ? quoted.used : rest.split(SIGNATURES)[0];
      const passage = [instruction, ...linesOf(tail)].join('\n');
      out.get(s.act)!.push({
        nextIsInstruction: true,
        where: p.where,
        start: p.start,
        head,
        instruction,
        rest,
        quoted,
        passage,
        folded: fold(raw),
        parsed: parseInstruction(head),
      });
    }
    // Un „punct” care nu e instrucțiune („2. La nivel central, …” dintr-un text nou fără ghilimele) înseamnă că punctul
    // de dinainte a fost tăiat greșit.
    const mine = out.get(s.act)!;
    for (let i = mine.length - pieces.length; i < mine.length - 1; i++) mine[i].nextIsInstruction = AMEND_VERB.test(mine[i + 1].instruction);
  }
  return out;
}

/** Punctul din proiect al unei instrucțiuni din baseline (textul ei, tăiat la 300 de caractere). */
function findUnit(units: Unit[], instruction: string, taken: Set<Unit>): Unit | null {
  const want = fold(instruction.replace(/…$/, '')).slice(0, 200);
  if (want.length < 8) return null;
  const hits = units.filter((u) => {
    const at = u.folded.indexOf(want);
    return at >= 0 && at < 40;
  });
  return hits.find((u) => !taken.has(u)) ?? null;
}

// ─── Simularea ──────────────────────────────────────────────────────────────────────────────────────────────────────

const ROMAN_NUM = /^(?:[ivxl]+|unic)(?:\^\d+)?$/;
// Notele portalului lăsate în text: „-------------”, „**) A se vedea…”, „(la 01-01-2024, … a fost modificat…)”.
const PORTAL_NOTE = /^-{4,}|^\*+\)|^\(la \d{2}[-.]\d{2}[-.]\d{4}|^Not[ăa]\b/m;

const stepOf = (u: Unit, op: SimOp | null, text: string | null): SimStep => ({ where: u.where, instruction: u.instruction, text, passage: u.passage, op });

/** Fiecare rând al textului nou e numerotat; la un articol întreg, primul rând e eticheta, urmată eventual de denumire. */
function allMarked(lines: string[], op: SimOp): boolean {
  let rest = lines;
  if (op === 'articol_inlocuit') {
    const m = ART_LABEL.exec(lines[0]);
    if (!m) return false;
    // „Art. 701 – Restrângerea și limitarea executării” / „(1) …”: denumirea e pe rândul etichetei sau imediat sub ea.
    const own = lines[0].slice(m[0].length).trim();
    rest = lines.slice(own ? 1 : 2);
    if (!own && lines[1] && kindOf(lines[1]).kind === 'text' && (lines[1].length > 150 || /[.;:]$/.test(lines[1]))) return false;
  } else if (ART_LABEL.test(lines[0])) rest = [lines[0].replace(ART_LABEL, ''), ...lines.slice(1)];
  return rest.every((l) => kindOf(l).kind !== 'text');
}

/** Textul în vigoare fără rândul cu eticheta („Articolul 18”). */
function currentLines(a: BaselineArticle): string[] {
  const lines = linesOf(prep(a.text ?? ''));
  return /^(?:Articolul|Art\.|ARTICOL)\b/i.test(lines[0] ?? '') ? lines.slice(1) : lines;
}

/**
 * Textul din bază e chiar cel de acum? Unul schimbat între timp nu e, nici al unui act abrogat (în afară de cazul în care
 * pagina o spune și îl arată ca ultimul text). La textele de la Consiliul Legislativ, notele cu
 * „Notă:” spun că litera lui diferă: o expresie înlocuită peste tot, o schimbare care se aplică abia mai târziu.
 */
const isCurrent = (act: BaselineAct, a: BaselineArticle) => !a.changedBy && (act.repealShown || !act.later?.some((c) => c.repeals)) && !((a.source ?? act.source) === 'consiliu' && a.notes?.some((n) => n.startsWith('Notă: ')));

/** Un articol: toate instrucțiunile lui din proiect, aplicate în ordine, sau motivul pentru care nu le îmbinăm. */
function simulateArticle(a: BaselineArticle, units: Unit[], matched: Unit[] | null, missing: boolean, ordinance: boolean): ArticleSim {
  const num = a.num;
  const own = units.filter((u) => (u.parsed.ok ? u.parsed.nums : u.parsed.nums).includes(num));
  const all = [...new Set([...(matched ?? []), ...own])].sort((x, y) => x.start - y.start);
  const steps: SimStep[] = all.map((u) => stepOf(u, u.parsed.ok ? u.parsed.op : null, null));
  const current = a.text ? currentLines(a).join('\n') : null;
  const base = { num, steps, current, merged: null, ops: [] as SimOp[] };
  const fail = (reason: SimReason, ops: SimOp[] = [], at?: number): ArticleSim => ({ ...base, ops, outcome: 'proposal_only', reason, ...(at !== undefined && { failedStep: at }) });
  if (ordinance) return { ...fail('instructiune_negasita'), inOrdinance: true };
  if (ROMAN_NUM.test(num)) return fail('act_de_modificare');
  if (a.status === 'new') return { ...fail(a.exists ? 'articol_nou_exista' : 'articol_nou', ['articol_nou']), current: null };
  if (a.status !== 'found' || !a.text) return fail('fara_text_in_vigoare');
  if (a.duplicates) return fail('articol_duplicat');
  if (missing || !matched?.length) return fail('instructiune_negasita');
  // Cele două citiri trebuie să dea aceleași puncte pentru articol.
  const same = matched.length === own.length && matched.every((u) => own.includes(u));
  const badAt = all.findIndex((u) => !u.parsed.ok);
  const bad = all[badAt];
  if (bad && !bad.parsed.ok) return fail(bad.parsed.reason, [], badAt);
  const ops = all.map((u) => (u.parsed.ok ? u.parsed.op : null)).filter((o): o is SimOp => o !== null);
  if (!same) return fail('instructiuni_diferite', ops);
  if (ops.some((o) => DISABLED_OPS.has(o))) return fail('operatie_oprita', ops);
  if (ops.includes('articol_abrogat')) {
    return ops.length === 1 ? { ...base, ops, outcome: 'repeal', reason: null } : fail('abrogare_combinata', ops);
  }
  if (PORTAL_NOTE.test(current ?? '')) return fail('note_in_text', ops);

  let lines = current!.split('\n');
  if (!wellNumbered(lines)) return fail('ordine', ops);
  for (const [i, u] of all.entries()) {
    const p = u.parsed;
    if (!p.ok) return fail('instructiune_nerecunoscuta', ops, i);
    let body: string[] | null = null;
    if (!/abrogat/.test(p.op)) {
      const q = u.quoted;
      if (!q.ok) return fail(q.reason, ops, i);
      const nl = newLines(q.text);
      if (!nl.ok) return fail(nl.reason, ops, i);
      body = nl.lines;
      // Fără ghilimele, textul nou e tot restul punctului: îl primim doar dacă fiecare rând e numerotat (alineat, literă,
      // punct, liniuță), în afara etichetei și a denumirii articolului, și dacă punctul următor e o instrucțiune.
      if (!q.quoted && (!u.nextIsInstruction || !allMarked(body, p.op))) return fail('ghilimele', ops, i);
      steps[i] = { ...stepOf(u, p.op, body.join('\n')), ...(!q.quoted && { unquoted: true as const }) };
    } else if (/\p{L}/u.test(cleanRest(u.rest))) return fail('text_dupa_citat', ops, i);
    const r = apply(lines, num, { op: p.op, target: p.target, anchor: p.anchor, lines: body });
    if (!r.ok) return fail(r.reason, ops, i);
    lines = r.lines;
  }
  if (!wellNumbered(lines)) return fail('ordine', ops);
  const merged = lines.join('\n');
  return { ...base, steps, ops, outcome: 'merged', reason: null, merged, unchanged: fold(merged) === fold(current!) };
}

export interface ActSim {
  /** Indicele actului în baseline. */
  act: number;
  sims: ArticleSim[];
}

/**
 * Toate articolele modificate ale unui proiect, pe forma din baseline. `text` e textul formei (cu ordonanța aprobată
 * după „[TEXTUL ORDONANȚEI]”, ca în baseline); `aliases` sunt numele codurilor („Codul fiscal”), dacă le știm.
 */
export function simulateBill(text: string, acts: BaselineAct[], aliases: (string[] | undefined)[] = [], opts: { scanned?: boolean } = {}): ActSim[] {
  const t = prep(text);
  const like: ActLike[] = acts.map((a, i) => ({ key: actKeyOf(a), aliases: aliases[i] }));
  const units = unitsByAct(t, like);
  const oug = t.indexOf('[TEXTUL ORDONANȚEI]');
  const ougFolded = oug >= 0 ? fold(t.slice(oug)) : '';
  const out: ActSim[] = [];
  acts.forEach((act, k) => {
    if (act.status !== 'found') return;
    const list = units.get(k) ?? [];
    const taken = new Set<Unit>();
    const sims: ArticleSim[] = [];
    for (const a of act.articles ?? []) {
      const matched: Unit[] = [];
      let missing = false;
      let inOug = 0;
      for (const ins of a.instructions ?? []) {
        const u = findUnit(list, ins, taken);
        if (u) {
          matched.push(u);
          // Aceeași instrucțiune poate atinge mai multe articole („Articolele 10 și 11 se abrogă”).
          if (!u.parsed.ok || u.parsed.nums.length <= 1) taken.add(u);
          continue;
        }
        // Instrucțiunile ordonanței aprobate sunt deja în vigoare: nu le propune proiectul.
        const at = ougFolded ? ougFolded.indexOf(fold(ins.replace(/…$/, '')).slice(0, 120)) : -1;
        if (at >= 0) inOug++;
        else missing = true;
      }
      const ordinance = inOug > 0 && !matched.length && !missing;
      if (inOug > 0 && !ordinance) missing = true;
      const sim = simulateArticle(a.status === 'found' && !isCurrent(act, a) ? { ...a, status: 'not-found', text: undefined } : a, list, matched.length ? matched : null, missing, ordinance);
      // Textul proiectului recunoscut dintr-o scanare: o literă citită greșit („depuis” în loc de „depus”) ar apărea ca
      // modificare propusă. Nu îmbinăm; arătăm pasajul, ca la orice instrucțiune pe care n-o aplicăm.
      sims.push(opts.scanned && sim.outcome === 'merged' ? { ...sim, outcome: 'proposal_only', reason: 'ocr', merged: null, unchanged: undefined } : sim);
    }
    // În ordinea din proiect: după prima instrucțiune a fiecărui articol.
    const first = (s: ArticleSim) => Math.min(...s.steps.map((st) => list.findIndex((u) => u.where === st.where && u.instruction === st.instruction)).filter((x) => x >= 0), Infinity);
    sims.sort((x, y) => first(x) - first(y));
    out.push({ act: k, sims });
  });
  return out;
}

// ─── Diferențele, cuvânt cu cuvânt ──────────────────────────────────────────────────────────────────────────────────

/** O bucată de text: la fel în ambele, scoasă sau adăugată. La „eq”, `a` e textul de acum și `b` cel nou. */
export type Seg = { t: 'eq'; a: string; b: string } | { t: 'del'; s: string } | { t: 'ins'; s: string };
/** Un rând (alineat, literă) al comparației. */
export interface DiffRow {
  kind: 'same' | 'changed' | 'added' | 'removed';
  segs: Seg[];
}

// Cuvinte (cu „^” pentru „3^1”) și semne, fiecare cu spațiile de după el.
const ATOM = /[\p{L}\p{N}^]+\s*|[^\p{L}\p{N}\s]\s*|\s+/gu;
const atoms = (s: string) => s.match(ATOM) ?? [];
const atomKey = (s: string) => fold(s.trim());

/**
 * Myers (O(ND)) pe două liste de chei: perechile de indici egali, în ordine. Peste `maxD` diferențe renunță (null):
 * atunci rândul se arată întreg scos și întreg adăugat, nu bucățele fără sens.
 */
function myers(a: string[], b: string[], maxD: number): [number, number][] | null {
  const n = a.length;
  const m = b.length;
  const max = Math.min(n + m, maxD);
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  let found = -1;
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[off + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
    if (found >= 0) break;
  }
  if (found < 0) return null;
  const pairs: [number, number][] = [];
  let x = n;
  let y = m;
  for (let d = found; d > 0; d--) {
    const vv = trace[d];
    const k = x - y;
    const prevK = k === -d || (k !== d && vv[off + k - 1] < vv[off + k + 1]) ? k + 1 : k - 1;
    const px = vv[off + prevK];
    const py = px - prevK;
    while (x > px && y > py) {
      pairs.push([x - 1, y - 1]);
      x--;
      y--;
    }
    x = px;
    y = py;
  }
  while (x > 0 && y > 0) {
    pairs.push([x - 1, y - 1]);
    x--;
    y--;
  }
  return pairs.reverse();
}

const push = (out: Seg[], s: Seg) => {
  const last = out.at(-1);
  if (last && last.t === s.t) {
    if (s.t === 'eq' && last.t === 'eq') {
      last.a += s.a;
      last.b += s.b;
    } else if (s.t !== 'eq' && last.t !== 'eq') last.s += s.s;
  } else out.push(s);
};

/** Diferențele dintre două rânduri, cuvânt cu cuvânt. */
export function diffWords(a: string, b: string): Seg[] {
  const A = atoms(a);
  const B = atoms(b);
  const ka = A.map(atomKey);
  const kb = B.map(atomKey);
  const pairs = myers(ka, kb, 800);
  const out: Seg[] = [];
  if (!pairs) {
    if (a) push(out, { t: 'del', s: a });
    if (b) push(out, { t: 'ins', s: b });
    return out;
  }
  let i = 0;
  let j = 0;
  for (const [x, y] of [...pairs, [A.length, B.length] as [number, number]]) {
    if (i < x) push(out, { t: 'del', s: A.slice(i, x).join('') });
    if (j < y) push(out, { t: 'ins', s: B.slice(j, y).join('') });
    if (x < A.length) push(out, { t: 'eq', a: A[x], b: B[y] });
    i = x + 1;
    j = y + 1;
  }
  // Bucățele egale prea mici între schimbări mari fac textul greu de citit: sub un sfert egal, rândul e rescris.
  const same = out.reduce((n, s) => n + (s.t === 'eq' ? s.b.trim().length : 0), 0);
  if (same < 0.25 * Math.max(a.length, b.length)) {
    return [...(a ? [{ t: 'del', s: a } as Seg] : []), ...(b ? [{ t: 'ins', s: b } as Seg] : [])];
  }
  return out;
}

const marker = (l: string) => {
  const k = kindOf(l);
  return k.id ? `${k.kind}:${k.id}` : null;
};

/**
 * Comparația a două texte de articol, rând cu rând (alineate, litere), apoi cuvânt cu cuvânt în rândurile schimbate.
 * Rândurile cu același marcaj („(2)” și „(2)”) se compară între ele; restul apar întregi, scoase sau adăugate.
 */
export function diffArticle(before: string, after: string): DiffRow[] {
  const A = before ? before.split('\n') : [];
  const B = after ? after.split('\n') : [];
  const pairs = myers(A.map(fold), B.map(fold), 4000) ?? [];
  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  const hunk = (a: string[], b: string[]) => {
    // În bucata schimbată, perechile după marcaj (în ordine); un singur rând fără marcaj de fiecare parte face pereche.
    const ma = a.map(marker);
    const mb = b.map(marker);
    const link = myers(
      ma.map((m, x) => m ?? `#a${x}`),
      mb.map((m, x) => m ?? `#b${x}`),
      400,
    ) ?? [];
    if (!link.length && a.length === 1 && b.length === 1 && !ma[0] && !mb[0]) link.push([0, 0]);
    let x = 0;
    let y = 0;
    for (const [p, q] of [...link, [a.length, b.length] as [number, number]]) {
      for (; x < p; x++) rows.push({ kind: 'removed', segs: [{ t: 'del', s: a[x] }] });
      for (; y < q; y++) rows.push({ kind: 'added', segs: [{ t: 'ins', s: b[y] }] });
      if (p < a.length) rows.push({ kind: 'changed', segs: diffWords(a[p], b[q]) });
      x = p + 1;
      y = q + 1;
    }
  };
  for (const [x, y] of [...pairs, [A.length, B.length] as [number, number]]) {
    if (i < x || j < y) hunk(A.slice(i, x), B.slice(j, y));
    // Perechile sunt egale după fold (aceleași cuvinte, ghilimele sau ș/ț scrise altfel): rândul nu s-a schimbat.
    if (x < A.length) rows.push({ kind: 'same', segs: [{ t: 'eq', a: A[x], b: B[y] }] });
    i = x + 1;
    j = y + 1;
  }
  return rows;
}
