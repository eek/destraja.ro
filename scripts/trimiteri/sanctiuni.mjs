// Amenzile și pedepsele cu închisoarea scrise ca interval („amendă de la 1.000 lei la 5.000 lei”, „închisoare de la 6
// luni la 3 ani”). Minimul peste maxim e fie o greșeală în lege, fie text citit prost: scan.mjs le strânge, iar
// straja-trimiteri-daily.mjs le scrie în jurnal ca avertisment. Nu ajung pe pagină și nu opresc nimic.

const LEI = String.raw`(\d{1,3}(?:\.\d{3})+|\d+)\s*(?:de\s+)?lei`;
const FINE = new RegExp(String.raw`amend[ăa]\s+(?:contraven[țţ]ional[ăa]\s+)?de\s+la\s+${LEI}\s+(?:p[âa]n[ăa]\s+)?la\s+${LEI}`, 'giu');

const WORDS = { un: 1, unu: 1, una: 1, o: 1, doi: 2, doua: 2, trei: 3, patru: 4, cinci: 5, sase: 6, sapte: 7, opt: 8, noua: 9, zece: 10 };
const NUM = String.raw`(\d{1,2}|unu|una|un|o|doi|dou[ăa]|trei|patru|cinci|[șs]ase|[șs]apte|opt|nou[ăa]|zece)`;
const UNIT = '(ani|an|luni|lun[ăa])';
const AND_MONTHS = String.raw`(?:\s+[șs]i\s+${NUM}\s+lun[ăai])?`;
const PRISON = new RegExp(
  String.raw`[îi]nchisoare(?:a)?\s+de\s+la\s+${NUM}(?:\s+${UNIT})?${AND_MONTHS}\s+(?:p[âa]n[ăa]\s+)?la\s+${NUM}\s+${UNIT}${AND_MONTHS}`,
  'giu',
);

const lei = (s) => Number(s.replace(/\./g, ''));
const small = (s) => (/^\d+$/.test(s) ? Number(s) : WORDS[s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')]);
const months = (n, unit, extra) => small(n) * (/^an/i.test(unit) ? 12 : 1) + (extra ? small(extra) : 0);

/** Intervalele din text: { kind: 'amendă' | 'închisoare', min, max (lei, respectiv luni), raw }. */
export function sanctionRanges(text) {
  const s = String(text ?? '');
  const raw = (m) => m[0].replace(/\s+/g, ' ');
  return [
    ...[...s.matchAll(FINE)].map((m) => ({ kind: 'amendă', min: lei(m[1]), max: lei(m[2]), raw: raw(m) })),
    // „de la 2 la 7 ani”: unitatea scrisă o singură dată e a amândurora.
    ...[...s.matchAll(PRISON)].map((m) => ({ kind: 'închisoare', min: months(m[1], m[2] ?? m[5], m[3]), max: months(m[4], m[5], m[6]), raw: raw(m) })),
  ];
}
