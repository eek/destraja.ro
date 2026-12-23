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
// Scris pe bucăți („CNP 1 650101 …”, „1650101.400010”): doar cu „CNP” sau „cod numeric personal” chiar în față.
const SPACED = /((?:\bC\.?\s?N\.?\s?P\.?|numeric personal)[^0-9]{0,25})((?:\d[ .\u00a0-]?){12}\d)(?!\d)/gi;
// Greșite la tipar, cu o cifră în plus sau în minus ori cu o dată imposibilă: tot ce urmează după „CNP”.
const AFTER_LABEL = /(\bC\.?\s?N\.?\s?P\.?[^0-9\n]{0,15})\d{10,16}(?!\d)/g;
const ISBN = /^97[89]/;
const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function looksLikeCnp(s) {
  const month = Number(s.slice(3, 5));
  const day = Number(s.slice(5, 7));
  const county = Number(s.slice(7, 9));
  return s[0] !== '0' && month >= 1 && month <= 12 && day >= 1 && day <= DAYS[month - 1] && ((county >= 1 && county <= 52) || county === 70 || county >= 80);
}

export function maskCnp(text) {
  return text
    .replace(AFTER_LABEL, (all, before) => before + CNP_MASK)
    .replace(THIRTEEN, (s) => (looksLikeCnp(s) && !ISBN.test(s) ? CNP_MASK : s))
    .replace(SPACED, (all, before, digits) => (looksLikeCnp(digits.replace(/\D/g, '')) ? before + CNP_MASK : all));
}

// Amprentele fragmentelor (sha-256): 13 cifre la rând dintr-una nu sunt un CNP, iar schimbate ar rupe legătura spre text.
const HASH = /^[0-9a-f]{32,}$/i;

/** Textele dintr-un obiect JSON, cu CNP-urile ascunse. Numerele, cheile și amprentele rămân cum sunt. */
export function maskDeep(value) {
  if (typeof value === 'string') return HASH.test(value) ? value : maskCnp(value);
  if (Array.isArray(value)) return value.map(maskDeep);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskDeep(v)]));
  return value;
}

/** JSON.parse, cu CNP-urile din texte ascunse. Obiectul se parcurge doar când textul brut are ce ascunde. */
export function parseMasked(json) {
  const value = JSON.parse(json);
  return maskCnp(json) === json ? value : maskDeep(value);
}
