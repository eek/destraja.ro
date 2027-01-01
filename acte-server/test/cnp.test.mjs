import assert from 'node:assert/strict';
import test from 'node:test';
import { CNP_MASK, looksLikeCnp, maskCnp, maskDeep, parseMasked } from '../lib/cnp.mjs';

// Numere inventate: data, județul și cifra de control sunt compuse aici, nu luate dintr-un act.
const WEIGHTS = [2, 7, 9, 1, 4, 6, 3, 5, 8, 2, 7, 9];
const made = (twelve) => {
  const r = [...twelve].reduce((sum, d, i) => sum + Number(d) * WEIGHTS[i], 0) % 11;
  return twelve + (r === 10 ? 1 : r);
};
const A = made('199013140999');
const B = made('299123152998');

test('CNP-ul dispare, restul textului rămâne', () => {
  assert.ok(looksLikeCnp(A) && looksLikeCnp(B));
  assert.equal(maskCnp(`Popescu Ion, CNP ${A}, cetățean român, 1.200 lei`), `Popescu Ion, CNP ${CNP_MASK}, cetățean român, 1.200 lei`);
  assert.equal(maskCnp(`${A}\t${B}`), `${CNP_MASK}\t${CNP_MASK}`);
  assert.equal(maskCnp(`CNP${A}.`), `CNP${CNP_MASK}.`);
});

test('și cu cifra de control greșită ori scris pe bucăți după „CNP”', () => {
  const typo = A.slice(0, 12) + ((Number(A[12]) + 1) % 10);
  assert.equal(maskCnp(typo), CNP_MASK);
  assert.equal(maskCnp(`C.N.P. ${A[0]} ${A.slice(1, 7)} ${A.slice(7)};`), `C.N.P. ${CNP_MASK};`);
  assert.equal(maskCnp(`cod numeric personal: ${[...A].join(' ')}`), `cod numeric personal: ${CNP_MASK}`);
});

test('după „CNP” dispar și numerele cu greșeli de tipar, dar nu alte coduri și nici ISBN-urile', () => {
  assert.equal(maskCnp(`Ionescu Ana, CNP ${A.slice(0, 12)}, 500 lei`), `Ionescu Ana, CNP ${CNP_MASK}, 500 lei`);
  assert.equal(maskCnp('CNP: 1991399123456'), `CNP: ${CNP_MASK}`);
  assert.equal(maskCnp('https://example.org/book/9780128123454'), 'https://example.org/book/9780128123454');
  assert.equal(maskCnp('Cod numeric personal: 0112955100063'), 'Cod numeric personal: 0112955100063');
  assert.equal(maskCnp('CNP și CUI 12345678'), 'CNP și CUI 12345678');
});

test('alte numere rămân: coduri de 13 cifre fără dată posibilă, sume, numere mai lungi, telefoane', () => {
  for (const s of ['5940000000000', '1999999999999', `${A}0`, '0212345678', '1.234.567.890.123 lei', '1 000 000 000 000']) assert.equal(maskCnp(s), s);
});

test('în JSON: doar textele; numerele și amprentele fragmentelor nu se ating', () => {
  const hash = `ab${A}`.padEnd(64, 'c');
  const doc = { items: [{ k: 'u', h: hash, n: Number(A) }, { k: 'p', text: `CNP ${A}`, cells: [['Nume', B]] }] };
  assert.deepEqual(parseMasked(JSON.stringify(doc)), { items: [{ k: 'u', h: hash, n: Number(A) }, { k: 'p', text: `CNP ${CNP_MASK}`, cells: [['Nume', CNP_MASK]] }] });
  assert.equal(maskDeep(null), null);
});

// Opt coduri inventate, din aceeași zi, scrise ca în decretele din 2004.
const LIST = Array.from({ length: 8 }, (_, i) => made(`19901314010${i}`));
const WAYS = {
  'cu spații': (c) => [c[0], c.slice(1, 3), c.slice(3, 5), c.slice(5, 7), c.slice(7)].join(' '),
  'cu liniuțe': (c) => [c.slice(0, 7), c.slice(7, 9), c.slice(9)].join('-'),
  'cu puncte': (c) => [c[0], ...c.slice(1).match(/../g)].join('.'),
  'două cu spațiu': (c) => [c.slice(0, 7), c.slice(7)].join('\u00a0'),
};

test('pe bucăți, fără „CNP” în față: în listă, în celule de tabel și singure', () => {
  for (const [name, way] of Object.entries(WAYS)) {
    const list = LIST.map((c, i) => `${i + 1}. Nume Prenume ${way(c)} română 1.250,00`).join('\n');
    const out = maskCnp(list);
    assert.equal(out.split(CNP_MASK).length - 1, LIST.length, name);
    assert.equal(out.match(/1\.250,00/g).length, LIST.length, name);
    const doc = { items: LIST.map((c, i) => ({ k: 'u', cells: [[String(i + 1), 'Nume Prenume', way(c), '1.250,00']] })) };
    const masked = JSON.stringify(parseMasked(JSON.stringify(doc)));
    assert.equal(masked.split(CNP_MASK).length - 1, LIST.length, name);
    assert.deepEqual(parseMasked(JSON.stringify({ cells: [[way(LIST[0])]] })), { cells: [[CNP_MASK]] }, name);
  }
});

test('în aceeași listă, și cele greșite la tipar', () => {
  const way = WAYS['cu liniuțe'];
  const wrongDate = way(`${LIST[0].slice(0, 3)}99${LIST[0].slice(5)}`);
  const long = `${LIST[1]}5`;
  const out = maskCnp([...LIST.map(way), wrongDate, long].join('\n'));
  assert.equal(out, Array(LIST.length + 2).fill(CNP_MASK).join('\n'));
  assert.equal(maskCnp('cod numeric personal 199013140999, în calitate de alegător'), `cod numeric personal ${CNP_MASK}, în calitate de alegător`);
});

test('tabelele de sume, capetele de tabel, conturile și numerele străine din listele de sancțiuni rămân', () => {
  const sums = ['1 650 101 400 010', '1 234 567 890 123', '2 991 231 529 981'].map((s) => `Total ${s} lei`).join('\n');
  for (const s of [sums, '4 1 0 1 08 09 10 11 12 13 999.999', 'coloanele 10 11 12 13 14 15 16 17 18 19 20 21 22', 'cod numeric personal 000000000000', 'CNP 10 11 12 13 14 15', 'tel. 021.312.34.56, cont 1234567890',
    'Sânpetru 101/2 455/1/3 1 990131 400015 - Teren 1.250,00', 'S.C. Exemplu S.A. 1990131 400015 din 9 septembrie 2004',
    [...LIST.slice(0, 5).map(() => CNP_MASK), ...Array.from({ length: 9 }, (_, i) => `RO ${47000000000 + i * 7}`)].join('\n'),
    'Tribunalul Penal Internațional; cod numeric personal 1307950123456', `${CNP_MASK} română 1.000 12.10.2008 2.500 3.11.2008`])
    assert.equal(maskCnp(s), s);
});
