import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeReasons, nextHistory, sameModels, snapshot } from './score-history.mjs';

register('./ts-resolve.mjs', import.meta.url);
const { readAlike, scoreMove } = await import('../../src/lib/score-history.ts');

const an = ({ score = 5, method, chars, form = 'initiator', agy = 'gemini-4-hydrogen-high', at = '2026-11-15T10:00:00Z', corrections = 0, scores } = {}) => ({
  updatedAt: at,
  ...(method && { coverage: { method, form, billChars: chars, ordinanceChars: 0 } }),
  ...(!method && { version: form }),
  consensus: { riskScore: score, riskLevel: score >= 6.8 ? 'red' : score >= 3.8 ? 'yellow' : 'green' },
  council: Object.fromEntries(['agy', 'claude', 'codex'].map((m) => [m, { status: 'ok', riskScore: scores?.[m] ?? score, ...(m === 'agy' && agy && { modelId: agy }) }])),
  corrections: Array(corrections).fill({}),
});

test('B563: formă nouă, citire integrală și alt Gemini, toate odată', () => {
  const before = snapshot(an({ score: 9.8, agy: null, at: '2026-10-23T11:00:00Z' }), 'initiator');
  assert.equal(before.agyModel, 'gemini-4-argon-high');
  assert.deepEqual(changeReasons(before, an({ score: 7, method: 'whole-text-v1', chars: 31_076, form: 'actualizata' })), ['text', 'metoda', 'model']);
});

test('un text scurt era citit tot și înainte: metoda nu e un motiv', () => {
  const before = snapshot(an({ score: 3 }));
  assert.deepEqual(changeReasons(before, an({ score: 3.7, method: 'whole-text-v1', chars: 9_000 })), ['reluare']);
  assert.deepEqual(changeReasons(before, an({ score: 7.3, method: 'whole-text-v1', chars: 38_000 })), ['metoda']);
});

test('aceeași rulare cu o corectură nouă; o reluare simplă', () => {
  const base = an({ method: 'whole-text-v1', chars: 20_000 });
  assert.deepEqual(changeReasons(snapshot(base), { ...base, corrections: [{}] }), ['corectura']);
  assert.deepEqual(changeReasons(snapshot(base), an({ score: 6, method: 'whole-text-v1', chars: 20_000 })), ['reluare']);
});

test('nextHistory: cel mai nou primul, cel mult șase', () => {
  let prev = an({ score: 1, method: 'whole-text-v1', chars: 20_000 });
  for (let i = 2; i <= 9; i++) {
    const next = an({ score: i, method: 'whole-text-v1', chars: 20_000, at: `2026-11-${10 + i}T10:00:00Z` });
    next.history = nextHistory(prev, next);
    prev = next;
  }
  assert.equal(prev.history.length, 6);
  assert.equal(prev.history[0].riskScore, 8);
  assert.equal(nextHistory(null, prev), null);
});

/** Mișcarea arătată pe pagină: aceeași formă și metodă, alt Gemini, cu scorurile fiecărui model înainte și acum. */
function moveOf(before, after) {
  const mean = (s) => Math.round(((s.agy + s.claude + s.codex) / 3) * 10) / 10;
  const old = an({ score: mean(before), scores: before, method: 'whole-text-v1', chars: 20_000, agy: 'gemini-4-hydrogen-high' });
  const next = an({ score: mean(after), scores: after, method: 'whole-text-v1', chars: 20_000, agy: 'gemini-4-neon-high', at: '2026-12-01T10:00:00Z' });
  next.history = nextHistory(old, next);
  return scoreMove(next);
}

test('B571/2026: Gemini e alt model, dar s-au mișcat Claude și ChatGPT: analiză refăcută, nu „alt model”', () => {
  const m = moveOf({ agy: 6, claude: 8.6, codex: 7 }, { agy: 5.6, claude: 5.4, codex: 5 });
  assert.deepEqual(m.all, ['model']);
  assert.deepEqual(m.reasons, ['reluare']);
  assert.deepEqual([m.scores.before.claude, m.scores.after.claude], [8.6, 5.4]);
});

test('Pl-x 157/2026: s-a mișcat doar Gemini, cu trei puncte: „alt model”', () => {
  assert.deepEqual(moveOf({ agy: 2, claude: 3, codex: 3 }, { agy: 5, claude: 3, codex: 3 }).reasons, ['model']);
});

/** Aceeași analiză, cu Claude în versiunea dată. */
const withClaude = (a, modelId) => ({ ...a, council: { ...a.council, claude: { ...a.council.claude, modelId } } });

test('Claude trece de la Opus 5.5 la 5.6: e un motiv, iar răspunsurile fără modelId sunt ale lui 5.5', () => {
  const base = an({ method: 'whole-text-v1', chars: 20_000 });
  assert.equal(snapshot(base).claudeModel, 'claude-opus-5-5');
  assert.deepEqual(changeReasons(snapshot(base), withClaude(base, 'claude-opus-5-5')), ['reluare']);
  assert.deepEqual(changeReasons(snapshot(base), withClaude(base, 'claude-opus-5-6')), ['model']);
  // Istoria scrisă până pe 22 decembrie 2026 n-are câmpul claudeModel.
  const { claudeModel: _, ...old } = snapshot(base);
  assert.deepEqual(changeReasons(old, withClaude(base, 'claude-opus-5-6')), ['model']);
  assert.equal(sameModels(base, withClaude(base, 'claude-opus-5-6')), false);
  assert.equal(sameModels(base, withClaude(base, 'claude-opus-5-5')), true);
});

test('doar Claude s-a mișcat, cu trei puncte, după ce a fost înlocuit: „alt model”, cu numele lui', () => {
  const before = { agy: 4, claude: 3, codex: 4 };
  const old = an({ score: 3.7, scores: before, method: 'whole-text-v1', chars: 20_000 });
  const next = withClaude(an({ score: 4.7, scores: { ...before, claude: 6 }, method: 'whole-text-v1', chars: 20_000, at: '2026-12-23T10:00:00Z' }), 'claude-opus-5-6');
  next.history = nextHistory(old, next);
  const m = scoreMove(next);
  assert.deepEqual(m.reasons, ['model']);
  assert.deepEqual(m.models, [{ key: 'claude', before: 'claude-opus-5-5', after: 'claude-opus-5-6' }]);
});

test('două forme citite de versiuni diferite de Claude nu se compară direct', () => {
  const form = { method: 'whole-text-v1', agyModel: 'gemini-4-neon-high' };
  assert.equal(readAlike(form, { ...form, claudeModel: 'claude-opus-5-5' }), true);
  assert.equal(readAlike(form, { ...form, claudeModel: 'claude-opus-5-6' }), false);
});
