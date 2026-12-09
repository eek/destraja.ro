import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractDefinedTerm,
  extractNodeEdges,
  tarjanSCC,
  findShortCycles,
} from './cycles.mjs';

describe('extractDefinedTerm', () => {
  it('extracts dash-delimited and "prin X se înțelege" terms', () => {
    const a = extractDefinedTerm('domiciliu fiscal - locul unde contribuabilul are sediul principal;');
    assert.equal(a?.term, 'domiciliu fiscal');
    assert.ok(a?.definiens.startsWith('locul unde'));

    const b = extractDefinedTerm('prin autoritate competentă se înțelege ministerul de resort;');
    assert.equal(b?.term, 'autoritate competentă');
    assert.ok(b?.definiens.includes('ministerul de resort'));
  });
});

describe('extractNodeEdges self-reference filtering', () => {
  const dummyAct = { id: 1, slug: 'lege-1-2020', cite: 'Legea nr. 1/2020', kind: 'lege', number: 1, year: 2020 };
  const dummyIndex = {
    codeMatchers: [],
    lookup: () => null,
    resolve: () => null,
    getAct: () => dummyAct,
  };

  it('catches explicit self-references on the same paragraph or article', () => {
    const edges = extractNodeEdges(
      {
        unitPath: 'art-31/alin-12',
        artId: 'art-31',
        textNoMark: 'Prevederile alin. (12) nu aduc atingere dreptului coordonatorilor de reforme.',
      },
      dummyAct,
      dummyIndex,
    );
    assert.ok(edges.some((e) => e.targetUnitId === 'art-31/alin-12'));
  });

  it('does not treat "alin. (1), cu excepția lit. b)" inside alin. (2) lit. b) as a self-reference', () => {
    const edges = extractNodeEdges(
      {
        unitPath: 'art-86/alin-2/lit-b',
        artId: 'art-86',
        textNoMark: 'inspectorii sociali, pentru contravențiile prevăzute la alin. (1), cu excepția lit. b);',
      },
      dummyAct,
      dummyIndex,
    );
    assert.ok(!edges.some((e) => e.targetUnitId === 'art-86/alin-2/lit-b'));
  });

  it('does not treat "art. 79 alin. (1) lit. c) și alin. (2)" inside art. 82 alin. (2) as a self-reference', () => {
    const edges = extractNodeEdges(
      {
        unitPath: 'art-82/alin-2',
        artId: 'art-82',
        textNoMark: 'Contribuțiile persoanelor prevăzute la art. 79 alin. (1) lit. c) și alin. (2) sunt virate direct.',
      },
      dummyAct,
      dummyIndex,
    );
    assert.ok(!edges.some((e) => e.targetUnitId === 'art-82/alin-2'));
  });
});

describe('tarjanSCC and findShortCycles', () => {
  it('finds 2-cycles and 3-cycles canonically without duplicates', () => {
    const adj = new Map([
      ['A', [{ to: 'B', raw: 'B' }]],
      ['B', [{ to: 'C', raw: 'C' }, { to: 'A', raw: 'A' }]],
      ['C', [{ to: 'A', raw: 'A' }]],
      ['D', [{ to: 'E', raw: 'E' }]],
      ['E', []],
    ]);
    const sccs = tarjanSCC(adj).filter((c) => c.length >= 2);
    assert.equal(sccs.length, 1);
    assert.deepEqual(sccs[0].sort(), ['A', 'B', 'C']);

    const cycles = findShortCycles(adj, 3);
    const sigs = cycles.map((c) => c.nodes.join('->')).sort();
    assert.deepEqual(sigs, ['A->B', 'A->B->C']);
  });
});
