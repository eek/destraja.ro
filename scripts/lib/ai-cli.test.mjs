// Apelurile modelelor, fără niciun apel: ce citim din ieșirea lor. node --test scripts/lib/
import test from 'node:test';
import assert from 'node:assert/strict';
import { MODEL_IDS, claudeCliModel, searchFailed, silentModels } from './ai-cli.mjs';

test('ChatGPT fără căutare: eroarea din stderr, nu „ok” cu o listă goală (presa din 21 decembrie 2026)', () => {
  const stderr = '2026-12-21T07:31:02Z ERROR codex_core::tools::router: error=code-mode host is disabled\n';
  const answer = '{"type":"item.completed","item":{"id":"item_1","type":"agent_message","text":"{\\"articles\\":[]}"}}\n';
  assert.equal(searchFailed({ raw: answer, stderr }), true);
  assert.equal(searchFailed({ raw: answer, stderr: '' }), false);
  // O căutare reușită după o eroare trecătoare e o căutare.
  assert.equal(searchFailed({ raw: `{"type":"item.completed","item":{"id":"item_0","type":"web_search","query":"B731/2026"}}\n${answer}`, stderr }), false);
});

test('un model fără niciun link la zeci de proiecte e stricat, nu „ok”', () => {
  const run = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const mixed = run(64, (i) => ({ claude: { found: i % 3 }, agy: { found: 0 }, codex: { found: 0 } }));
  mixed[5].agy = { found: 2 };
  assert.deepEqual(silentModels(mixed), [{ model: 'codex', why: 'nu a găsit niciun link (proiecte verificate: 64)', quota: false }]);
  // Puține proiecte: o listă goală poate fi adevărată.
  assert.deepEqual(silentModels(run(4, () => ({ codex: { found: 0 } }))), []);
  // La poziții listele sunt goale pe drept; contează doar erorile.
  assert.deepEqual(silentModels(run(13, () => ({ codex: {}, claude: {} }))), []);
  assert.deepEqual(silentModels(run(13, () => ({ codex: { error: 'căutarea pe web nu a pornit' }, claude: {} }))).map((x) => [x.model, x.quota]), [['codex', false]]);
  assert.deepEqual(silentModels(run(3, () => ({ claude: { error: "You've hit your weekly limit" } }))).map((x) => x.quota), [true]);
});

test('Opus 5.6 cere fereastra mare, iar în analize rămâne numele simplu', () => {
  assert.equal(claudeCliModel('claude-opus-5-6'), 'claude-opus-5-6[1m]');
  assert.equal(claudeCliModel('claude-opus-5-5'), 'claude-opus-5-5');
  assert.ok(!MODEL_IDS.claude.includes('['));
});
