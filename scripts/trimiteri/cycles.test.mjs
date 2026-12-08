import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractDefinedTerm,
  findLexicalDefinitionCycles,
  tarjanSCC,
  findShortCycles,
} from './cycles.mjs';

describe('extractDefinedTerm', () => {
  it('extracts dash-delimited and "prin X se înțelege" terms', () => {
    const a = extractDefinedTerm('supraveghere vamală - orice acțiune a autorității vamale pentru mărfurilor aflate sub supraveghere vamală;');
    assert.equal(a?.term, 'supraveghere vamală');
    assert.ok(a?.definiens.startsWith('orice acțiune'));

    const b = extractDefinedTerm('prin sistem informatic se înțelege orice dispozitiv care asigură prelucrarea cu ajutorul unui program informatic;');
    assert.equal(b?.term, 'sistem informatic');
    assert.ok(b?.definiens.includes('program informatic'));
  });
});

describe('findLexicalDefinitionCycles', () => {
  it('detects both self-definitions and mutual 2-term cycles while ignoring external delegations', () => {
    const defNodes = [
      {
        key: '1:art-4/pct-17',
        unitPath: 'art-4/pct-17',
        isDef: true,
        definedTerm: 'supraveghere vamală',
        definiens: 'orice acțiune a autorității vamale aplicabilă mărfurilor aflate sub supraveghere vamală;',
        rawText: '17. supraveghere vamală - orice acțiune a autorității vamale aplicabilă mărfurilor aflate sub supraveghere vamală;',
      },
      {
        key: '1:art-4/pct-99',
        unitPath: 'art-4/pct-99',
        isDef: true,
        definedTerm: 'firmă de investiții',
        definiens: 'o firmă de investiții, astfel cum este definită la art. 4 alin. (1) pct. 22 din Regulamentul (UE) 2019/2.033;',
        rawText: '99. firmă de investiții - o firmă de investiții, astfel cum este definită la art. 4 din Regulamentul (UE) 2019/2.033;',
      },
      {
        key: '2:art-35/lit-a',
        unitPath: 'art-35/lit-a',
        isDef: true,
        definedTerm: 'sistem informatic',
        definiens: 'orice dispozitiv care asigură prelucrarea automată a datelor cu ajutorul unui program informatic;',
        rawText: 'a) prin sistem informatic se înțelege orice dispozitiv cu ajutorul unui program informatic;',
      },
      {
        key: '2:art-35/lit-c',
        unitPath: 'art-35/lit-c',
        isDef: true,
        definedTerm: 'program informatic',
        definiens: 'un ansamblu de instrucțiuni care pot fi executate de un sistem informatic în vederea obținerii unui rezultat determinat;',
        rawText: 'c) prin program informatic se înțelege un ansamblu de instrucțiuni executate de un sistem informatic;',
      },
    ];

    const { selfHits, pairHits } = findLexicalDefinitionCycles(defNodes);
    assert.equal(selfHits.length, 1);
    assert.equal(selfHits[0].termRaw, 'supraveghere vamală');
    assert.equal(pairHits.length, 1);
    assert.deepEqual(pairHits[0].map((x) => x.termRaw), ['sistem informatic', 'program informatic']);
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
