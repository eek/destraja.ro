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
