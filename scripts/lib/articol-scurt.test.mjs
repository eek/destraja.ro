import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shortArticleRef } from './articol-scurt.mjs';

test('trimiterea la articol încape în 50 de caractere fără să se taie la mijloc', () => {
  assert.equal(shortArticleRef('Art. 3 alin. (2)'), 'Art. 3 alin. (2)');
  assert.equal(shortArticleRef('Art. I pct. 1 și 3 (art. 5 alin.(4), art. 38 alin.(8))'), 'Art. I pct. 1 și 3 (art. 5 al. 4, art. 38 al. 8)');
  assert.equal(shortArticleRef('Art. unic pct. 1 – art. 3 alin. (4)-(5) OUG 170/2020'), 'Art. unic pct. 1 – art. 3 al. (4)-(5) OUG 170/2020');
  const long = shortArticleRef('Art. I pct. 12 (art. 291 alin. (2) lit. a) și b), art. 292 alin. (1) și art. 307 alin. (6))');
  assert.ok(long.length <= 50 && !/(?:art|alin|al|lit|pct)\.?\)?$/.test(long), long);
});
