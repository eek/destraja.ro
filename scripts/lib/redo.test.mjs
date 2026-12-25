import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analysesWithoutLaw, redoChanged } from './redo.mjs';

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

/** Rularea, cu pașii doar notați; `updated`: analizele pe care pasul chiar le-a rescris. */
function daily({ updated = [], fail = [] } = {}) {
  const steps = [];
  const at = { 'b563-2026': 'vechi', 'b647-2026': 'vechi' };
  return {
    steps,
    analysedAt: (slug) => at[slug] ?? null,
    run: async (name, [script, ...rest]) => {
      steps.push([script.replace(/^.*straja-|\.mjs$/g, ''), ...rest.filter((a) => !/^--(?:senat|yield)/.test(a))].join(' '));
      const slug = rest.find((a) => !a.startsWith('--'));
      if (script.includes('council') && updated.includes(slug)) at[slug] = 'nou';
      return { ok: !fail.some((f) => script.includes(f)) };
    },
  };
}

test('redoChanged: o expunere schimbată reface analiza și listele, un aviz doar citirea lui, o ștampilă nimic', async () => {
  const d = daily({ updated: ['b647-2026'] });
  const r = await redoChanged({
    ...d,
    changed: [
      { path: 'b647-2026/expunere_motive_26b647EM.PDF', text: true },
      { path: 'b563-2026/aviz_26L653CC.pdf', text: true },
      { path: 'b563-2026/aviz_26L653ES.PDF', text: true },
      { path: 'b591-2026/aviz_26L681LG.PDF', text: false, stamp: true },
    ],
  });
  assert.deepEqual(d.steps, ['council --stale b647-2026', 'balance --force b647-2026', 'ces b563-2026', 'avize b563-2026']);
  assert.deepEqual([...r.done], ['b647-2026', 'b563-2026']);
  assert.equal(r.analysed, true);
  assert.deepEqual(r.waiting, {});
});

test('redoChanged: o analiză care așteaptă un model rămâne pentru mâine, cu cele peste limita zilei', async () => {
  const changed = [
    { path: 'b647-2026/forma_initiatorului_26b647FG.PDF', text: true },
    { path: 'b563-2026/aviz_26L653CC.pdf', text: true },
  ];
  const first = await redoChanged({ ...daily(), changed, max: 1 });
  assert.deepEqual([...first.done], []);
  assert.deepEqual(first.waiting, { 'b647-2026': [changed[0].path], 'b563-2026': [changed[1].path] });
  // A doua zi, fără nimic nou la sursă.
  const next = await redoChanged({ ...daily({ updated: ['b647-2026'] }), changed: [], waiting: first.waiting });
  assert.deepEqual([...next.done], ['b647-2026', 'b563-2026']);
  assert.deepEqual(next.waiting, {});
});
