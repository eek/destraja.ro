// Un document înlocuit la sursă: s-a schimbat conținutul sau doar ștampila? Când un proiect primește numărul de la Senat
// („L682/2026”), avizele și adresele lui se pun din nou pe site, scanate încă o dată cu ștampila nouă. Textul recunoscut diferă
// la fiecare scanare prin câteva litere, deci o comparație la caracter le socotea pe toate schimbate: 24 și 25 decembrie 2026,
// 24 de documente, niciunul cu alt conținut.
//
// La îndoială, schimbarea e adevărată: o analiză refăcută degeaba costă mai puțin decât un aviz nou nebăgat în seamă.

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 's');

// Ștampila de înregistrare, cum o citește MinerU: „Biroul permanent al Senatului”, „L682/2026”, „Bp. 598/28.10.2026”, „L.S.”.
const STAMP = [
  /bir[a-z0-9]{1,4}\s+perman[a-z]{2,5}\s+al\s+s[a-z]{4,9}/g,
  /\b(?:bp|b\.p|l)\s*[.\s…]*\d{1,4}\s*\/\s*(?:\d{1,2}\s*\.\s*\d{1,2}\s*\.\s*)?\d{4}\b/g,
];
/** Textul fără ștampilă, fără semne și fără punctele repetate la nesfârșit („Bp..../..../….”), ca listă de cuvinte. */
export function words(text) {
  let s = plain(text ?? '');
  for (const re of STAMP) s = s.replace(re, ' ');
  return s.split(/[^a-z0-9]+/).filter(Boolean);
}

/** Bucățile diferite dintre două liste de cuvinte: [{ at, out: [...], in: [...] }], `at` = al câtelea cuvânt din prima listă. */
export function hunks(a, b) {
  let from = 0;
  while (from < a.length && from < b.length && a[from] === b[from]) from++;
  let [ea, eb] = [a.length, b.length];
  while (ea > from && eb > from && a[ea - 1] === b[eb - 1]) [ea, eb] = [ea - 1, eb - 1];
  const [x, y] = [a.slice(from, ea), b.slice(from, eb)];
  const w = y.length + 1;
  const len = new Uint32Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) len[i * w + j] = x[i] === y[j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
  }
  const out = [];
  let open = null;
  for (let i = 0, j = 0; i < x.length || j < y.length; ) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      open = null;
      [i, j] = [i + 1, j + 1];
      continue;
    }
    if (!open) out.push((open = { at: from + i, out: [], in: [] }));
    if (j >= y.length || (i < x.length && len[(i + 1) * w + j] >= len[i * w + j + 1])) open.out.push(x[i++]);
    else open.in.push(y[j++]);
  }
  return out;
}

/** Cât seamănă două șiruri: 1 la fel, 0 nimic comun (distanța de editare față de cel mai lung). */
export function alike(a, b) {
  if (!a.length || !b.length) return 0;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length);
}

// Cuvinte care schimbă înțelesul și diferă de altele printr-o literă-două: „favorabil” și „nefavorabil” seamănă în proporție de
// 82%. Oriunde apar într-o diferență, schimbarea e adevărată.
const MEANING = /^(?:nu|n|ne|nici|fara|cu|sau|si|doar|numai|minim|maxim|minimum|maximum|ne?favorabil\w*|\w*favorabil\w*|respin\w*|adopt\w*|admi[st]\w*|aprob\w*|abrog\w*|interzi\w*|permi[st]\w*)$/;
// Antetul: siglă, adrese, ștampile, numărul de înregistrare. La scanare rândurile lui își schimbă ordinea și cifrele.
const HEAD_WORDS = 100;
const HEAD_MAX = 24;
const STAMP_MAX = 9;

/** Numerele din ștampila unui document, după adresa lui: „b600-2026/aviz_26L684LG.PDF” → 600 și 684. */
export function stampNumbers(relPath) {
  return [/^b(\d+)-\d{4}\//.exec(relPath)?.[1], /_\d{2}[LlBb](\d+)/.exec(relPath)?.[1]].filter(Boolean);
}
/** Forma proiectului sau expunerea de motive: ce citește analiza. Celelalte (avize, adrese) au pașii lor. */
export const readByAnalysis = (relPath) => /\/(?:forma_|expunere_motive|ordonanta|proiect)/.test(relPath);

/**
 * Au două citiri ale aceluiași document alt conținut? `strict`, la formele proiectului și la expunerea de motive: acolo și
 * primele rânduri sunt text de lege, deci antetul nu scuză nimic. `numbers`: numerele proiectului (stampNumbers), care în
 * document apar doar în ștampilă. Întoarce bucățile cu alt înțeles; [] înseamnă doar altă ștampilă sau altă citire a
 * acelorași cuvinte.
 */
export function realChanges(before, after, { strict = false, numbers = [] } = {}) {
  const own = new Set(numbers.flatMap((n) => [n, `l${n}`]));
  return hunks(words(before), words(after)).filter((h) => {
    const digits = (ws) => ws.join(' ').replace(/\D+/g, ' ').trim();
    const all = [...h.out, ...h.in];
    if (all.some((w) => MEANING.test(w)) && (strict || h.at >= HEAD_WORDS || all.some((w) => /favorabil|respin|abrog/.test(w)))) return true;
    if (all.length <= STAMP_MAX && all.some((w) => own.has(w))) return false;
    // Resturi de o literă-două dintr-o semnătură sau dintr-o siglă.
    if (!strict && all.every((w) => /^[a-z]{1,3}$/.test(w))) return false;
    if (digits(h.out) === digits(h.in) && alike(h.out.join(''), h.in.join('')) >= 0.5) return false;
    return strict || h.at >= HEAD_WORDS || h.out.length > HEAD_MAX || h.in.length > HEAD_MAX;
  });
}
