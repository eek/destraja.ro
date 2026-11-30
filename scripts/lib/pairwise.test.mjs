import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitTheta, positions, pRiskier, client, place, EndpointDown } from './pairwise.mjs';

const anchors = [-3, -2, -1, 0, 1, 2, 3].map((theta, i) => ({ slug: `a${i}`, id: `A${i}`, theta, card: `reper ${i}` }));

test('fitTheta: câștigă la toate reperele de sub 0 și pierde la cele de peste: θ lângă 0', () => {
  const r = fitTheta(anchors.map((a) => ({ theta: a.theta, s: a.theta < 0 ? 0.95 : a.theta > 0 ? 0.05 : 0.5, n: 2 })));
  assert.ok(Math.abs(r.theta) < 1e-6);
  assert.ok(r.se > 0 && r.se < 1.5);
});

test('fitTheta: mai multe câștiguri înseamnă un θ mai mare', () => {
  const low = fitTheta(anchors.map((a) => ({ theta: a.theta, s: a.theta < -1 ? 0.9 : 0.1, n: 2 })));
  const high = fitTheta(anchors.map((a) => ({ theta: a.theta, s: a.theta < 2 ? 0.9 : 0.1, n: 2 })));
  assert.ok(high.theta > low.theta + 2);
});

test('pRiskier: litera proiectului plus jumătate din „la fel”', () => {
  assert.equal(pRiskier({ A: 0.6, B: 0.2, equal: 0.2 }, true), 0.7);
  assert.equal(pRiskier({ A: 0.6, B: 0.2, equal: 0.2 }, false), 0.30000000000000004);
});

test('positions: procentul celor de dedesubt, fără proiectul însuși, și reperele vecine', () => {
  const data = {
    anchors: [{ slug: 'r1', theta: -1 }, { slug: 'r2', theta: 1 }],
    bills: {
      r1: { theta: -1, se: 0.1 },
      r2: { theta: 1, se: 0.1 },
      x: { theta: 0, se: 0.1 },
      y: { theta: 2, se: 0.1 },
      z: { theta: -2, se: 0.1 },
    },
  };
  positions(data);
  assert.equal(data.bills.y.pct, 100);
  assert.equal(data.bills.z.pct, 0);
  assert.equal(data.bills.x.pct, 50);
  assert.equal(data.bills.x.lo, 50, 'nimeni între -0,1 și 0');
  assert.equal(data.bills.x.hi, 50, 'proiectul nu se numără pe el însuși la capătul de sus');
  assert.equal(data.bills.y.hi, 100);
  assert.equal(data.bills.x.below, 'r1');
  assert.equal(data.bills.x.above, 'r2');
  assert.equal(data.bills.y.above, null);
  assert.equal(data.bills.r1.below, null, 'un reper nu e vecinul lui însuși');
  assert.equal(data.bills.r1.above, 'r2');
  assert.equal(data.anchors[1].pct, 75);
});

test('client: serviciul căzut dă EndpointDown, nu o eroare oarecare', async () => {
  process.env.VLLM_API_KEY = 'test';
  let calls = 0;
  const api = client({
    fetchImpl: async () => {
      calls++;
      throw new TypeError('fetch failed');
    },
  });
  const orig = setTimeout;
  globalThis.setTimeout = (fn) => orig(fn, 0); // fără pauzele de reîncercare
  try {
    await assert.rejects(api.ask('x'), EndpointDown);
  } finally {
    globalThis.setTimeout = orig;
  }
  assert.equal(calls, 4);
});

test('place: 24 de cereri pentru 12 repere, ambele ordini, θ din media lor', async () => {
  const twelve = Array.from({ length: 12 }, (_, i) => ({ slug: `r${i}`, theta: i - 5.5, card: `R${i}` }));
  const seen = [];
  // Proiectul e mai riscant decât reperele cu θ < 0, oricare ar fi ordinea.
  const ask = async (st) => {
    seen.push(st);
    const [, a, b] = st.match(/### Proiectul A\n(.*)\n\n### Proiectul B\n(.*)/s);
    const ref = twelve.find((r) => r.card === (a === 'P' ? b : a));
    const billRiskier = ref.theta < 0;
    const billIsA = a === 'P';
    return billRiskier === billIsA ? { A: 0.9, B: 0.05, equal: 0.05 } : { A: 0.05, B: 0.9, equal: 0.05 };
  };
  const r = await place('p', 'P', twelve, ask);
  assert.equal(seen.length, 24);
  assert.equal(r.n, 24);
  assert.ok(Math.abs(r.theta) < 0.5);
});

test('levelBands: percentilele 5 și 95 ale fiecărei culori, doar cu cel puțin 20 de proiecte', async () => {
  const { levelBands } = await import('./pairwise.mjs');
  const bills = {};
  for (let i = 0; i < 100; i++) bills[`g${i}`] = { pct: i };
  for (let i = 0; i < 5; i++) bills[`r${i}`] = { pct: 90 + i };
  const data = levelBands({ bills }, (s) => (s.startsWith('g') ? 'green' : 'red'));
  assert.deepEqual(data.bands.green, [5, 94]);
  assert.equal(data.bands.red, undefined);
});
