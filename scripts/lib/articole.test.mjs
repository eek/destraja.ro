// „Acest articol ar putea fi modificat” (src/lib/articole.ts): indexul act → articol → proiecte, pe datele reale din data/.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./ts-resolve.mjs', import.meta.url);
const { getArticleIndex, unitId, unitLabel, sharedArticles } = await import('../../src/lib/articole.ts');

test('numerotarea cu indice rămâne text', () => {
  assert.equal(unitId('76^1'), 'art-76^1');
  assert.equal(unitLabel('art-76^1'), 'art. 76¹');
  assert.equal(unitLabel('art-456'), 'art. 456');
  assert.equal(unitLabel('art-xxi'), 'art. XXI');
});

test('indexul are doar proiecte în Parlament, cu instrucțiunea citată', async () => {
  const idx = await getArticleIndex();
  assert.ok(idx.size > 0);
  const phases = new Set();
  for (const act of idx.values()) {
    for (const [unit, bills] of Object.entries(act.units)) {
      assert.match(unit, /^art-[0-9a-z^]+$/);
      for (const b of bills) {
        phases.add(b.phase);
        assert.ok(!['law', 'rejected', 'withdrawn', 'closed'].includes(b.phase), `${b.id} ${b.phase}`);
        assert.ok(b.url.startsWith('/') || b.url.startsWith('https://'));
      }
      assert.equal(new Set(bills.map((b) => b.slug)).size, bills.length, `${act.id} ${unit}: proiect dublat`);
    }
  }
  assert.ok(!phases.has('law'));
});

test('proiectele adoptate stau primele, cele vechi și blocate la urmă', async () => {
  for (const act of (await getArticleIndex()).values()) {
    for (const bills of Object.values(act.units)) {
      const firstOpen = bills.findIndex((b) => !b.adopted);
      if (firstOpen >= 0) assert.ok(bills.slice(firstOpen).every((b) => !b.adopted));
      const firstStalled = bills.findIndex((b) => b.stalled);
      if (firstStalled >= 0) assert.ok(bills.slice(firstStalled).every((b) => b.stalled));
      for (const b of bills) if (b.adopted) assert.equal(b.stalled, false);
    }
  }
});

test('articolele comune sunt simetrice', async () => {
  const idx = await getArticleIndex();
  const act = [...idx.values()].find((a) => a.key && Object.values(a.units).some((b) => b.length > 1));
  if (!act) return;
  const [unit, bills] = Object.entries(act.units).find(([, b]) => b.length > 1);
  const [a, b] = bills;
  assert.ok((await sharedArticles(a.slug)).get(act.key)?.get(b.slug)?.includes(unit));
  assert.ok((await sharedArticles(b.slug)).get(act.key)?.get(a.slug)?.includes(unit));
});
