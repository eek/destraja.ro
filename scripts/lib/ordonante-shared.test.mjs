import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { agendaLine } = await import('../../src/lib/ordonante-shared.ts');
const { stateLabel } = await import('../../src/lib/ordonante.ts');

// OUG nr. 52/2026: legea de aprobare, pe ordinea de zi a două comisii ale Senatului pe 21 decembrie 2026.
const hits = [
  { zi: '2026-12-21', ora: '10:00', comisie: 'Comisia pentru administrație publică', url: null },
  { zi: '2026-12-21', ora: '13:30', comisie: 'Comisia pentru buget', url: null },
  { zi: '2026-12-23', ora: null, comisie: 'Plenul Senatului', url: null },
];

test('ședințele: „azi” doar în ziua lor, iar cele trecute dispar', () => {
  assert.equal(agendaLine(hits, '2026-12-21'), 'azi: Comisia pentru administrație publică, 10:00; Comisia pentru buget, 13:30 · miercuri 23 decembrie: Plenul Senatului');
  assert.equal(agendaLine(hits, '2026-12-22'), 'miercuri 23 decembrie: Plenul Senatului');
  assert.equal(agendaLine(hits, '2026-12-24'), null);
});

test('starea unei ordonanțe respinse spune prin ce lege', () => {
  assert.deepEqual(stateLabel({ value: 'respins', by: { slug: 'lege-326-2024', cite: 'Legea nr. 326/2024' } }), { label: 'Respinsă de Parlament prin Legea nr. 326/2024', tone: 'red' });
  assert.equal(stateLabel({ value: 'necunoscut' }), null);
});
