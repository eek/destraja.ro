// CNP-urile din acte nu se arată. Partea I a Monitorului Oficial le-a tipărit ani la rând: listele donatorilor partidelor
// („Cuantumul cotizațiilor…”), inițiativele cetățenești, ordine și decizii cu persoane numite. Pe 23 decembrie 2026 erau
// peste 11.500 de CNP-uri diferite, în 325 de acte. Textul actului rămâne întreg, doar numărul e înlocuit.
//
// Ascundem orice număr de 13 cifre care are pe locurile din CNP o dată și un județ posibile, și când cifra de control nu se
// potrivește: greșelile de tipar tot spre o persoană duc. Un alt număr de 13 cifre trece rar de regula asta, iar dacă
// trece, dintr-un act lipsește un cod, nu un text. Excepție: ISBN-urile (978…, 979…), dacă nu scrie „CNP” în față.
//
// Rămân la vedere numerele personale din listele de sancțiuni ale Uniunii Europene (fugari căutați pentru crime de război,
// cu numere bosniace, în alt format): acolo sunt publicate tocmai ca să arate despre cine e vorba.

export const CNP_MASK = '[CNP ascuns]';

const THIRTEEN = /(?<!\d)[1-9]\d{12}(?!\d)/g;
// Scris pe bucăți („CNP 1 650101 …”, „1650101.400010”), cu „CNP” sau „cod numeric personal” chiar în față.
// „[CNP ascuns]” pus de noi nu e o etichetă: sumele de după el rămân.
const SPACED = /((?:(?<!\[)\bC\.?\s?N\.?\s?P\.?|numeric personal)[^0-9]{0,25})((?:\d[ .\u00a0-]?){12}\d)(?!\d)/gi;
// Greșite la tipar, cu o cifră în plus sau în minus ori cu o dată imposibilă: tot ce urmează după „CNP”.
const AFTER_LABEL = /((?<!\[)\bC\.?\s?N\.?\s?P\.?[^0-9\n]{0,15})\d{10,16}(?!\d)/g;
const ISBN = /^97[89]/;
const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function looksLikeCnp(s) {
  const month = Number(s.slice(3, 5));
  const day = Number(s.slice(5, 7));
  const county = Number(s.slice(7, 9));
  return s[0] !== '0' && month >= 1 && month <= 12 && day >= 1 && day <= DAYS[month - 1] && ((county >= 1 && county <= 52) || county === 70 || county >= 80);
}

const maskWhole = (text) =>
  text
    .replace(AFTER_LABEL, (all, before) => before + CNP_MASK)
    .replace(THIRTEEN, (s) => (looksLikeCnp(s) && !ISBN.test(s) ? CNP_MASK : s))
    .replace(SPACED, (all, before, digits) => (looksLikeCnp(digits.replace(/\D/g, '')) ? before + CNP_MASK : all));

// ─── Scrise pe bucăți, fără „CNP” în față ─────────────────────────────────────────────────────────────────────────────
// „1 99 01 31 400010”, „1990131-40-0010”, „1.99.01.31.40.00.10”: așa le-au tipărit două decrete de decorare din 2004, câte
// 1.261 în fiecare, și câteva liste de donatori (găsite pe 1 ianuarie 2027). Un tabel de sume are și el numere de 13 cifre
// despărțite, așa că ne uităm unde cad tăieturile (sexul, anul, luna, ziua, județul, numărul, controlul) și dacă restul
// numerelor scrise la fel în același text sunt tot CNP-uri.
const SPLIT = /(?<![\d.,])[1-9](?:[ .\-/\u00a0]{0,2}\d){12}(?![ .\-/,\u00a0]?\d)/g;
const EDGES = new Set([1, 3, 5, 7, 9, 10, 11, 12]);
// Forme cu data tăiată la locul ei, în care nu se scrie nimic altceva: una singură ajunge.
const SURE = new Set([...[' ', '-', '.'].map((a) => `9${a}99${a}99${a}99${a}999999`), '9-999999-999999', '9.999999.999999', '9999999-99-9999', '9999999-999999', '9999999-99-999-9']);
// Așa se scriu și numerele cadastrale sau seriile de mașini, unul lângă altul: aici trebuie și cifra de control.
const LIKELY = new Set(['9 999999 999999', '9999999 999999']);
// Greșite la tipar după „cod numeric personal”, care nu trec de regulile de sus. „1234567890123” și „10 11 12 13 …” sunt
// din instrucțiuni și din capul tabelelor.
const TYPO = /((?:(?<!\[)\bC\s?\.?\s?N\s?\.?\s?P\b\.?|numeric[\p{L}]*\s+personal[\p{L}]*)[^\d\n[]{0,25})(\d(?:[ .-]?\d){9,15})(?!\d)/giu;
// Numerele bosniace și sârbești (ziua, luna, anul fără prima cifră, șase cifre) din listele de sancțiuni: vezi sus.
const FOREIGN = /^(?:0[1-9]|[12]\d|3[01])(?:0[1-9]|1[0-2])[09]\d{8}$/;
const LONG = /(?<![\d.,/A-Z])[1-8]\d{10,14}(?![\d.,/])/g;
const WEIGHTS = [2, 7, 9, 1, 4, 6, 3, 5, 8, 2, 7, 9];
// Liste de sancțiuni ale Uniunii Europene și ale ONU: vezi sus de ce rămân.
const SANCTIONS = /al[- ]?qaida|talib[ae]n|tribunalul[\p{L}]* penal[\p{L}]* interna[țţt]ional|m[ăa]suri(?:lor)? restrictive|sanc[țţt]iuni(?:lor)? interna[țţt]ionale|Radovan|Osama/iu;

const checks = (d) => {
  const r = WEIGHTS.reduce((sum, w, i) => sum + Number(d[i]) * w, 0) % 11;
  return Number(d[12]) === (r === 10 ? 1 : r);
};
/** Forma numărului: cifrele ca 9, despărțitorii cum sunt; null dacă tăieturile nu cad între părțile unui CNP. */
function shapeOf(s) {
  const cuts = [...s.matchAll(/\D+/g)].map((m) => s.slice(0, m.index).replace(/\D/g, '').length);
  return cuts.length && cuts.every((c) => EDGES.has(c)) ? s.replace(/\u00a0/g, ' ').replace(/\d/g, '9') : null;
}
const split = (text) =>
  [...text.matchAll(SPLIT)].flatMap(([s]) => {
    const d = s.replace(/\D/g, '');
    const shape = d.length < s.length && looksLikeCnp(d) ? shapeOf(s) : null;
    return shape ? [{ s, shape, ok: checks(d) }] : [];
  });

/** Ce e de ascuns în plus în textele aceluiași act, sau null. `texts`: toate, ca să se vadă listele. */
function secondMask(texts) {
  const groups = new Map();
  let typos = false;
  let masked = 0;
  let long = 0;
  for (const text of texts) {
    masked += text.split(CNP_MASK).length - 1;
    for (const h of split(text)) {
      const g = groups.get(h.shape) ?? groups.set(h.shape, { n: 0, ok: 0, alone: false }).get(h.shape);
      g.n++;
      if (h.ok) g.ok++;
      // Singur în celula lui de tabel și cu cifra de control bună.
      if (h.ok && text.trim() === h.s) g.alone = true;
    }
    typos ||= text.search(TYPO) >= 0;
    long += text.match(LONG)?.length ?? 0;
  }
  // Într-un tabel de numere, cifra de control se potrivește din întâmplare la unul din 11; într-o listă de CNP-uri, la aproape toate.
  const shapes = [...groups].filter(([shape, g]) => SURE.has(shape) || g.alone || (LIKELY.has(shape) && g.ok / g.n > 0.4) || (g.ok >= 3 && g.ok / g.n > 0.4)).map(([shape]) => shape);
  const lists = [...groups].filter(([, g]) => g.ok >= 3 && g.ok / g.n > 0.4);
  masked += lists.reduce((n, [, g]) => n + g.n, 0);
  // Într-o listă cu măcar cinci CNP-uri ascunse, și cele cu o cifră în plus sau în minus; dacă numerele lungi sunt mai multe decât
  // ele, tabelul are și alt fel de coduri (exploatații agricole, conturi), care rămân.
  const withLong = masked >= 5 && long > 0 && long < masked / 2;
  if (!shapes.length && !typos && !withLong) return null;
  // Aceeași formă, în aceeași listă, dar cu o dată imposibilă: tot un CNP, greșit la tipar.
  const like = lists.map(([shape]) => shape.replace(/[.\-/]/g, '\\$&').replace(/ /g, '[ \\u00a0]').replaceAll('9', '\\d'));
  const list = like.length ? new RegExp(`(?<![\\d.,])(?:${like.join('|')})(?![ .\\-/,]?\\d)`, 'g') : null;
  const keepTypos = texts.some((t) => SANCTIONS.test(t));
  return (text) => {
    let out = shapes.length
      ? text.replace(SPLIT, (s) => {
          const d = s.replace(/\D/g, '');
          return d.length < s.length && looksLikeCnp(d) && shapes.includes(shapeOf(s)) ? CNP_MASK : s;
        })
      : text;
    if (list) out = out.replace(list, CNP_MASK);
    if (typos && !keepTypos)
      out = out.replace(TYPO, (all, before, n) => {
        const d = n.replace(/\D/g, '');
        return new Set(d).size > 1 && !FOREIGN.test(d) && !'12345678901234567890'.startsWith(d) && !/^\d\d(?: \d\d){3,}$/.test(n) ? before + CNP_MASK : all;
      });
    return withLong ? out.replace(LONG, (s) => (ISBN.test(s) ? s : CNP_MASK)) : out;
  };
}

/** Textul cu CNP-urile ascunse. */
export function maskCnp(text) {
  const out = maskWhole(text);
  return secondMask([out])?.(out) ?? out;
}

// Amprentele fragmentelor (sha-256): 13 cifre la rând dintr-una nu sunt un CNP, iar schimbate ar rupe legătura spre text.
const HASH = /^[0-9a-f]{32,}$/i;

const mapTexts = (value, f) => {
  if (typeof value === 'string') return HASH.test(value) ? value : f(value);
  if (Array.isArray(value)) return value.map((v) => mapTexts(v, f));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapTexts(v, f)]));
  return value;
};

/** Textele dintr-un obiect JSON, cu CNP-urile ascunse. Numerele, cheile și amprentele rămân cum sunt. */
export function maskDeep(value) {
  const texts = [];
  const out = mapTexts(value, (s) => {
    const m = maskWhole(s);
    if (/\d/.test(m)) texts.push(m);
    return m;
  });
  const more = secondMask(texts);
  return more ? mapTexts(out, more) : out;
}

/** JSON.parse, cu CNP-urile din texte ascunse. Obiectul se parcurge doar când textul brut are ce ascunde. */
export function parseMasked(json) {
  const value = JSON.parse(json);
  return maskWhole(json) === json && json.search(TYPO) < 0 && !split(json).length ? value : maskDeep(value);
}
