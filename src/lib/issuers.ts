// Numele emitenților unei poziții (data/positions): ce organizații au semnat împreună și când două nume sunt ale aceluiași
// emitent. Fără importuri: îl folosesc site-ul (src/lib/positions.ts) și scripts/straja-positions.mjs.

const ORG_START = 'Asocia|Funda|Federa|Confedera|Uniun|Sindicat|Patronat|Camer|Alian|Lig[ai]|Institut|Societ|Organiza|Colegi|Ordin|Consili|Coali|Centr|Grup|Re[țţt]ea';
// O organizație nouă începe după „,” sau „și” cu un cuvânt de felul „Fundația”, ori cu un nume scris cu majuscule înăuntru
// („ActiveWatch”, „RESTO”, „PEN România”). „Sindicatul din Comerț, Turism și Servicii” rămâne un singur nume.
const NEXT_ORG = new RegExp(`(?:,|\\s+și)\\s+(?=(?:${ORG_START})\\p{L}*(?!\\p{L})|\\p{Lu}\\p{L}*\\p{Lu}[\\p{L}\\p{N}]*)`, 'u');
// „… și organizațiile neguvernamentale semnatare”, „… și peste 1.100 de organizații…”: semnatari fără nume.
const UNNAMED = /(?:,|\s+și)\s+(?:(?:peste|alte|celelalte|încă)\s+)?(?:\d[\d.]*\s+(?:de\s+)?)?(?:organiza[țţ]i|asocia[țţ]i|ONG-uri|semnatar).*$/u;

/** Numele unei organizații, ca să-l comparăm: fără acronimul din paranteză, diacritice și semne. */
export const orgKey = (name: string) =>
  name
    .replace(/\([^)]*\)/g, ' ')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Organizațiile numite într-un emitent, pe orgKey. */
export const issuerNames = (issuer: string): string[] => issuer.replace(UNNAMED, '').split(NEXT_ORG).map(orgKey).filter(Boolean);

/** Emitentul are și semnatari fără nume („și organizațiile semnatare”). */
export const hasUnnamed = (issuer: string) => UNNAMED.test(issuer);

/** Același emitent, chiar dacă o sursă scrie și cine a mai semnat: scrisoarea ARC despre B616/2026 are trei nume în presă. */
export function sameIssuer(a: string, b: string): boolean {
  const [x, y] = [issuerNames(a)[0], issuerNames(b)[0]];
  if (!x || !y) return false;
  return x === y || (Math.min(x.length, y.length) >= 8 && (x.includes(y) || y.includes(x)));
}
