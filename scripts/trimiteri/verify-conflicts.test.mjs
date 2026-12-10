import test from 'node:test';
import assert from 'node:assert/strict';
import { applyVerdict, fold, pageNeedles, pickPages, unitLabel } from './verify-conflicts.mjs';
import { sentenceAround } from './scan.mjs';

test('unitLabel scrie prevederea cum apare în lege', () => {
  assert.equal(unitLabel('art-108/lit-a^1'), 'art. 108 lit. a^1)');
  assert.equal(unitLabel('art-i/pct-5'), 'art. I pct. 5');
  assert.equal(unitLabel('art-782/alin-1^1'), 'art. 782 alin. (1^1)');
});

test('pickPages alege pagina cu articolul și începutul punctului, cu vecinele ei', () => {
  const pages = ['LEGE pentru modificarea Codului penal', 'Art. I. 1. La articolul 108, după litera a) se introduce', 'Art. II. Intră în vigoare'];
  assert.deepEqual(pickPages(pages, pageNeedles('art-108/lit-a^1', '1. La articolul 108, după litera a) se introduce o nouă literă')), [1, 2, 3]);
});

test('pickPages fără potrivire dă primele pagini', () => {
  assert.deepEqual(pickPages(['', '', ''], pageNeedles('art-5', '')), [1, 2, 3]);
});

test('fold ignoră diacriticele și sedilele', () => {
  assert.equal(fold('Şi  ȘTIINȚĂ ţară'), 'si stiinta tara');
});

const conflict = {
  natural_key: 'concurrent_unit_modification|lege-1-2000|art-5|a,b',
  conflict_kind: 'concurrent_unit_modification',
  target_slug: 'lege-1-2000',
  target_cite: 'Legea nr. 1/2000',
  target_unit: 'art-5',
  divergent_texts: true,
  bills: [
    { slug: 'a', bill_id: 'A', op: 'modifica', unit_id: 'art-i/pct-1' },
    { slug: 'b', bill_id: 'B', op: 'modifica', unit_id: 'art-i/pct-2' },
  ],
};
const pages = [
  { slug: 'a', pdf: '/x/forma_initiatorului_a.pdf', images: [{ page: 2 }, { page: 3 }] },
  { slug: 'b', pdf: '/x/forma_initiatorului_b.pdf', images: [{ page: 1 }] },
];

test('applyVerdict publică un TP doar cu pagina și rezumatul fiecărui proiect', () => {
  const audit = { items: [{ id: 'BC-0045' }], fixed_false_positives: [] };
  const partial = { verdict: 'TP', bills: [{ slug: 'a', found: true, pdf_page: 2, summary: 'x' }, { slug: 'b', found: false }], note: 'n' };
  assert.equal(applyVerdict(audit, conflict, pages, partial, { model: 'm', day: '2026-12-10' }), null);
  assert.equal(audit.items.length, 1);
  const full = { verdict: 'TP', divergent_texts: false, bills: [{ slug: 'a', found: true, pdf_page: 2, summary: 'x' }, { slug: 'b', found: true, pdf_page: 1, summary: 'y' }], note: 'n' };
  assert.equal(applyVerdict(audit, conflict, pages, full, { model: 'm', day: '2026-12-10' }), 'tp');
  const it = audit.items.at(-1);
  assert.equal(it.id, 'BC-0046');
  assert.equal(it.divergent_texts, false);
  assert.deepEqual(it.bills.map((b) => [b.pdf_file, b.pdf_page]), [['forma_initiatorului_a.pdf', '2'], ['forma_initiatorului_b.pdf', '1']]);
});

test('applyVerdict nu ia o pagină pe care modelul n-a văzut-o', () => {
  const audit = { items: [], fixed_false_positives: [] };
  const res = { verdict: 'TP', bills: [{ slug: 'a', found: true, pdf_page: 7, summary: 'x' }, { slug: 'b', found: true, pdf_page: 1, summary: 'y' }], note: 'n' };
  assert.equal(applyVerdict(audit, conflict, pages, res, { model: 'm', day: 'd' }), null);
});

test('applyVerdict pune un FP în rejected', () => {
  const audit = { items: [], fixed_false_positives: [] };
  assert.equal(applyVerdict(audit, conflict, pages, { verdict: 'FP', reason: 'alt articol' }, { model: 'm', day: 'd' }), 'fp');
  assert.equal(audit.rejected[0].natural_key, conflict.natural_key);
});

test('sentenceAround păstrează trimiterea dintr-o frază lungă', () => {
  const long = `${'a '.repeat(500)}Hotărârea Guvernului nr. 729/2018 ${'b '.repeat(300)}`;
  const w = sentenceAround(long, 'Hotărârea Guvernului nr. 729/2018');
  assert.ok(w.includes('Hotărârea Guvernului nr. 729/2018'));
  assert.ok(w.length <= 602);
  assert.ok(w.startsWith('…') && w.endsWith('…'));
});
