// Ziua de azi din browser (src/lib/useLiveBills.ts): se recitește la miezul nopții, ora României, și când fila revine.
import { register } from 'node:module';
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';

register('./ts-resolve.mjs', import.meta.url);

// Un minim de browser: doar ascultătorii.
const target = () => {
  const on = new Map();
  return {
    addEventListener: (type, fn) => on.set(type, fn),
    removeEventListener: (type) => on.delete(type),
    fire: (type) => on.get(type)?.(),
    size: () => on.size,
  };
};
globalThis.document = target();
globalThis.window = target();
const { readDay, subscribeDay } = await import('../../src/lib/useLiveBills.ts');

test('fila lăsată deschisă pe 23 decembrie seara arată ziua de 24 după miezul nopții și la întoarcere', () => {
  // 20:00 la București, 18:00 UTC.
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-12-23T18:00:00Z') });
  let changes = 0;
  const stop = subscribeDay(() => changes++);
  assert.equal(readDay(), '2026-12-23');

  mock.timers.tick(4 * 3600_000 - 1000);
  assert.equal(readDay(), '2026-12-23');
  mock.timers.tick(1000);
  assert.equal(readDay(), '2026-12-24');
  assert.equal(changes, 1);

  // Laptopul a dormit: ceasul a sărit, cronometrul nu.
  mock.timers.setTime(Date.parse('2026-12-28T07:00:00Z'));
  document.fire('visibilitychange');
  assert.equal(readDay(), '2026-12-28');
  assert.equal(changes, 2);
  // Aceeași zi: nimic de redesenat.
  window.fire('pageshow');
  assert.equal(changes, 2);

  stop();
  assert.equal(document.size() + window.size(), 0);
  mock.timers.reset();
});

test('o pagină deschisă din site a doua zi citește ziua din nou, chiar dacă nimeni n-o urmărea între timp', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-12-28T10:00:00Z') });
  subscribeDay(() => {})();
  mock.timers.setTime(Date.parse('2026-12-29T10:00:00Z'));
  const stop = subscribeDay(() => {});
  assert.equal(readDay(), '2026-12-29');
  stop();
  mock.timers.reset();
});
