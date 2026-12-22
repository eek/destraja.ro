import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readJsonWhole, writeFileAtomic } from './atomic.mjs';

test('un istoric stricat nu e luat drept gol: scrierea următoare l-ar șterge', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomic-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'data', 'documente-schimbate.json');
  assert.deepEqual(readJsonWhole(file, []), [], 'fișierul care nu există încă');
  writeFileAtomic(file, '[{"path":"b660-2026/doc_1.pdf"}]');
  assert.equal(readJsonWhole(file, []).length, 1);
  fs.writeFileSync(file, '[{"path":"b660-20');
  assert.throws(() => readJsonWhole(file, []), /documente-schimbate\.json e stricat/);
});
