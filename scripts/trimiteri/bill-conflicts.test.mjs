import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInitiativeGroups,
  classifyUnitOperations,
  normalizeProposalText,
} from './bill-conflicts.mjs';
import { TEST_DATA_DIR } from './paths.mjs';

describe('classifyUnitOperations', () => {
  it('detects concurrent_insert_collision between two distinct initiatives inserting the same new unit', () => {
    const res = classifyUnitOperations([
      { initiative: 'plx-100-2026', slug: 'plx-100-2026', op: 'introduce', body: 'Varianta A a art. 12^1.' },
      { initiative: 'plx-200-2026', slug: 'plx-200-2026', op: 'introduce', body: 'Varianta B a art. 12^1.' },
    ]);
    assert.equal(res.length, 1);
    assert.equal(res[0].conflict_kind, 'concurrent_insert_collision');
    assert.equal(res[0].divergent_texts, true);
    assert.equal(res[0].bills.length, 2);
  });

  it('ignores duplicate points belonging to the same initiative', () => {
    const res = classifyUnitOperations([
      { initiative: 'plx-100-2026', slug: 'plx-100-2026', op: 'introduce', body: 'Varianta A' },
      { initiative: 'plx-100-2026', slug: 'b100-2026', op: 'introduce', body: 'Varianta A' },
    ]);
    assert.equal(res.length, 0);
  });

  it('detects concurrent_repeal_vs_modify when one initiative repeals and another modifies the same unit', () => {
    const res = classifyUnitOperations([
      { initiative: 'plx-10-2026', slug: 'plx-10-2026', op: 'abroga', body: '' },
      { initiative: 'plx-20-2026', slug: 'plx-20-2026', op: 'modifica', body: 'Text nou pentru art. 5.' },
    ]);
    assert.equal(res.length, 1);
    assert.equal(res[0].conflict_kind, 'concurrent_repeal_vs_modify');
    assert.equal(res[0].severity, 'error');
  });

  it('detects concurrent_unit_modification and distinguishes identical vs divergent proposal bodies', () => {
    const same = classifyUnitOperations([
      { initiative: 'plx-1-2026', slug: 'plx-1-2026', op: 'modifica', body: '„Text identic.”' },
      { initiative: 'plx-2-2026', slug: 'plx-2-2026', op: 'modifica', body: 'Text identic.' },
    ]);
    assert.equal(same.length, 1);
    assert.equal(same[0].conflict_kind, 'concurrent_unit_modification');
    assert.equal(same[0].divergent_texts, false);

    const diff = classifyUnitOperations([
      { initiative: 'plx-1-2026', slug: 'plx-1-2026', op: 'modifica', body: 'Cota este 19%.' },
      { initiative: 'plx-2-2026', slug: 'plx-2-2026', op: 'modifica', body: 'Cota este 11%.' },
    ]);
    assert.equal(diff[0].divergent_texts, true);
  });
});

describe('buildInitiativeGroups & normalizeProposalText', () => {
  it('merges cross-chamber pairs when present and normalizes quotes/whitespace', () => {
    const g = buildInitiativeGroups(TEST_DATA_DIR);
    assert.equal(g.sameInitiative('plx-242-2021', 'plx-242-2021'), true);
    assert.equal(g.sameInitiative('plx-242-2021', 'plx-119-2022'), false);
    assert.equal(normalizeProposalText('„Text   cu\n  ghilimele”'), 'text cu ghilimele');
    assert.equal(normalizeProposalText('alin.(1) și art.28 lit.a)'), 'alin. (1) și art. 28 lit. a)');
  });

  it('un proiect nu se suprapune cu el însuși după ce trece de la Senat la Cameră (B552/2026 și Pl-x 809/2026)', () => {
    const { canonicalOf, sameInitiative } = buildInitiativeGroups(TEST_DATA_DIR);
    assert.equal(sameInitiative('b552-2026', 'plx-809-2026'), true);
    const op = (slug) => ({ initiative: canonicalOf(slug), slug, op: 'introduce', body: 'c) bursele de excelență olimpică I și II' });
    assert.deepEqual(classifyUnitOperations([op('b552-2026'), op('plx-809-2026')]), []);
    assert.equal(classifyUnitOperations([op('b552-2026'), op('plx-576-2025')]).length, 1);
  });

  it('detects divergence beyond the first 200 characters (BC-0046 regression)', () => {
    const prefix = 'a'.repeat(230);
    const res = classifyUnitOperations([
      { initiative: 'plx-365-2026', slug: 'plx-365-2026', op: 'modifica', body: `${prefix} lit. d) și f)-j) și grupa II` },
      { initiative: 'plx-553-2024', slug: 'plx-553-2024', op: 'modifica', body: `${prefix} lit. d), f), g), i) și j)` },
    ]);
    assert.equal(res[0].divergent_texts, true);
  });
});
