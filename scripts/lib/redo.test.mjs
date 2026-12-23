import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analysesWithoutLaw } from './redo.mjs';

test('analizele făcute fără lege: Senatul întâi, apoi cele mai vechi; cele fără act numit, la zi sau cu legea încă neadusă nu intră', (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'redo-'));
  t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  fs.mkdirSync(path.join(data, 'analyses', 'balance'), { recursive: true });
  const down = "legislatie.just.ro nu a răspuns: HTTP 500 pentru https://legislatie.just.ro/Public/DetaliiDocument/171282";
  const put = (slug, updatedAt, baseline) => fs.writeFileSync(path.join(data, 'analyses', `${slug}.json`), JSON.stringify({ slug, updatedAt, baseline }));
  put('oug-88-2025', '2026-12-21T14:35:00Z', { included: false, reason: down });
  put('plx-147-2025', '2026-12-08T10:00:00Z', { included: false, reason: 'textul în vigoare nu a putut fi citit: Consiliul Legislativ n-a răspuns (HTTP 500); legislatie.just.ro: HTTP 403' });
  put('b739-2026', '2026-12-21T07:57:27Z', { included: false, reason: down });
  put('plx-785-2026', '2026-12-01T10:00:00Z', { included: false, reason: down });
  put('plx-1-2026', '2026-12-08T10:00:00Z', { included: false, reason: 'proiectul nu modifică un act numit în text' });
  put('plx-2-2026', '2026-12-08T10:00:00Z', { included: true, key: 'x', note: 'Ministerul nu a răspuns' });
  fs.mkdirSync(path.join(data, 'baseline'));
  for (const slug of ['b739-2026', 'plx-147-2025', 'plx-1-2026']) fs.writeFileSync(path.join(data, 'baseline', `${slug}.json`), '{}');
  assert.deepEqual(analysesWithoutLaw(data), ['b739-2026', 'plx-147-2025', 'oug-88-2025']);
});
