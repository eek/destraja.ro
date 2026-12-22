// Câmpul „Nr. articol” din formularul de pe senat.ro primește cel mult 50 de caractere. O trimitere mai lungă se scrie
// întâi mai scurt („alin. (4)” → „al. 4”), apoi se oprește după ultima trimitere întreagă, nu la mijlocul uneia: B736/2026
// avea „(art. 5 alin.(4), art. 38 alin.”.
export const ARTICLE_MAX = 50;

export function shortArticleRef(ref, max = ARTICLE_MAX) {
  let s = String(ref ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  // „alin. (4)-(5)” și „alin. (3), (5)” își păstrează parantezele: „al. (4)-(5)”.
  s = s.replace(/\balin\.\s*\((\d+(?:\^\d+)?[¹²³⁴⁵⁶⁷⁸⁹⁰]*)\)(?!\s*[-–,]\s*\()/g, 'al. $1').replace(/\balin\.\s*(?=\()/g, 'al. ');
  const count = (x, c) => x.split(c).length - 1;
  const open = (x) => count(x, '(') > count(x, ')');
  if (s.endsWith(')') && count(s, ')') > count(s, '(')) s = s.slice(0, -1);
  if (s.length <= max) return s;
  let cut = s.slice(0, max);
  const at = Math.max(cut.lastIndexOf(';'), cut.lastIndexOf(','), cut.lastIndexOf(' și '), cut.lastIndexOf(' ('));
  cut = (at > 8 ? cut.slice(0, at) : cut.replace(/\s+\S*$/, '')).replace(/[\s,;–-]+$/, '');
  return open(cut) ? `${cut.slice(0, max - 1)})` : cut;
}
