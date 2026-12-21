import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';

register('./ts-resolve.mjs', import.meta.url);
const { CHANGELOG } = await import('../../src/lib/changelog.ts');
const { changeMonths, splitLead } = await import('../../src/lib/changelog-months.ts');

test('„Ce e nou” pe luni: nicio intrare pierdută, cea mai nouă lună prima', () => {
  const months = changeMonths();
  assert.equal(months.reduce((n, m) => n + m.count, 0), CHANGELOG.flatMap((d) => d.items).length);
  assert.deepEqual(months.map((m) => m.key), months.map((m) => m.key).sort().reverse());
  assert.equal(months.find((m) => m.key === '2026-11').label, 'noiembrie 2026');
});

test('splitLead: prima propoziție întreagă, fără să taie la „nr.” sau „art.”', () => {
  const rest = ` ${'Restul explicației, pe larg. '.repeat(12)}`.trimEnd();
  const lead = 'Pagina proiectului arată acum ce schimbă Legea nr. 51 din 1995 la art. 5 și de ce contează.';
  assert.deepEqual(splitLead(lead + rest), [lead, rest.trim()]);
  assert.deepEqual(splitLead('O intrare scurtă. Rămâne întreagă.'), ['O intrare scurtă. Rămâne întreagă.', '']);
  for (const { text, title } of CHANGELOG.flatMap((d) => d.items)) {
    const [first, more] = splitLead(text);
    assert.equal([first, more].filter(Boolean).join(' '), text, title);
    assert.doesNotMatch(first, /(?:^|\s)(?:nr|art|alin|lit|pct)\.$/, title);
  }
});
