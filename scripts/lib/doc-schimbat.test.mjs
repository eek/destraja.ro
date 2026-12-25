import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alike, hunks, readByAnalysis, realChanges, stampNumbers, words } from './doc-schimbat.mjs';

// Bucăți din documentele puse din nou pe senat.ro în decembrie 2026.
const HEAD = 'Cod fiscal: 10464660 www.ces.ro Membru fondator al Asociației Internaționale a Consiliilor Economice și Sociale. Nr. 7421/11.11.2026';
const BODY = 'referitor la propunerea legislativă pentru completarea Legii nr.76/2002 privind sistemul asigurărilor pentru șomaj și stimularea ocupării forței de muncă (b598/28.10.2026). În temeiul art. 5 lit. a) din Legea nr. 248/2013 privind organizarea și funcționarea Consiliului Economic și Social, republicată, cu modificările și completările ulterioare, în ședința din data de 11.11.2026, desfășurată online, conform prevederilor art. 30 alin. (1) din Regulamentul de organizare și funcționare, avizează FAVORABIL prezentul proiect de act normativ.';
const B598 = { numbers: stampNumbers('b598-2026/aviz_26L683ES.PDF') };

test('stampNumbers și readByAnalysis: din adresa documentului', () => {
  assert.deepEqual(stampNumbers('b600-2026/aviz_26L684LG.PDF'), ['600', '684']);
  assert.deepEqual(stampNumbers('plx-540-2026/expunere_motive_em624.pdf'), []);
  assert.ok(readByAnalysis('b1-2026/forma_initiatorului_26L1FG.PDF') && readByAnalysis('b1-2026/expunere_motive_26L1EM.PDF'));
  assert.ok(!readByAnalysis('b1-2026/aviz_26L1ES.PDF') && !readByAnalysis('b1-2026/adresa_inaintare_26L1AD.PDF'));
});

test('B598/2026, avizul CES: ștampila nouă, citită ca 20.000 de caractere „..../”, nu e o schimbare', () => {
  const before = `${HEAD} Biroui permanent al Senatului AVIZ ${BODY} Președinte, Sterică FUDULEA`;
  const after = `${HEAD.replace('10464660', '10464660 E-mail: ces@ces.ro')} Biroui permanent al Senatului AVIZ Bp${'..../'.repeat(4000)} L683/7.12.2026 ${BODY} Președinte, Sterică FUDULEA`;
  assert.deepEqual(realChanges(before, after, B598), []);
});

test('aceleași cuvinte citite altfel („IQRD ACHE” → „IORDACHE”) și ștampila din mijlocul paginii', () => {
  const before = `${HEAD} ${BODY} ${BODY} PREȘEDINTE Florin IQRD'ACHE`;
  const after = `${HEAD} ${BODY} L 683 / 7.52.2026 ${BODY.replace('ulterioare', 'ulteriare')} PREȘEDINTE Florin IORDACHE`;
  assert.deepEqual(realChanges(before, after, B598), []);
});

test('un verdict întors e o schimbare, deși „favorabil” și „nefavorabil” seamănă', () => {
  assert.ok(alike('favorabil', 'nefavorabil') > 0.8);
  for (const text of [`${HEAD} ${BODY}`, `AVIZ FAVORABIL ${BODY}`]) {
    assert.equal(realChanges(text, text.replace('FAVORABIL', 'NEFAVORABIL'), B598).length, 1);
  }
});

test('un număr, un „nu” sau un pasaj nou în text sunt schimbări', () => {
  const text = `${HEAD} ${BODY} ${BODY}`;
  const last = (from, to) => text.slice(0, HEAD.length + BODY.length) + text.slice(HEAD.length + BODY.length).replace(from, to);
  assert.ok(realChanges(text, last('art. 30', 'art. 31'), B598).length);
  assert.ok(realChanges(text, last('avizează', 'nu avizează'), B598).length);
  // B563/2026, 16 decembrie: scrisoarea Consiliului Concurenței înlocuită cu un punct de vedere întreg.
  assert.ok(realChanges(text, `${text} Din perspectiva incidenței normelor de concurență, vă comunicăm următoarele observații privind modificarea legii.`, B598).length);
});

test('la formă și la expunere nici primele rânduri nu scuză nimic: acolo e text de lege', () => {
  const [before, after] = ['Articol unic. La articolul 5 alineatul (2) termenul de 30 de zile se înlocuiește.', 'Articol unic. La articolul 5 alineatul (2) termenul de 90 de zile se înlocuiește.'];
  assert.equal(realChanges(before, after, { strict: true }).length, 1);
  assert.deepEqual(realChanges(before, before.replace('înlocuiește', 'înlocuieste'), { strict: true }), []);
});

test('hunks: bucățile, cu locul lor în textul vechi', () => {
  assert.deepEqual(hunks(['a', 'b', 'c', 'd'], ['a', 'x', 'c', 'd', 'e']), [
    { at: 1, out: ['b'], in: ['x'] },
    { at: 4, out: [], in: ['e'] },
  ]);
  assert.deepEqual(words('Biroul permanent al Senatului L682/2026 AVIZ'), ['aviz']);
});
