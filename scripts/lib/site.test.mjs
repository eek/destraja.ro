// Ce spune site-ul despre modele și despre limite, față de codul care le folosește (/metodologie, src/lib/site.ts).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { AGY_MODEL, CODEX_MODEL } from './ai-cli.mjs';
import { MODELS, modelFullName } from '../../src/lib/site.ts';
import { ANALYSIS_LIMITS } from '../../src/lib/tech-limits.ts';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const fullName = (key) => MODELS.find((m) => m.key === key).fullName;
/** „gpt-6.1-sol” → „gpt61sol”, ca să comparăm numele scris pe site cu cel din comandă. */
const flat = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

test('modelele numite pe site sunt cele cu care rulează analizele', () => {
  // Până pe 22 decembrie 2026, /metodologie spunea „Gemini 4 Hydrogen”, deși analizele se făceau cu Neon din 19 noiembrie.
  assert.equal(fullName('agy'), modelFullName('agy', AGY_MODEL));
  assert.ok(flat(fullName('codex')).includes(flat(CODEX_MODEL)), `${fullName('codex')} / ${CODEX_MODEL}`);
  const claude = /'(claude-[a-z]+-[\d-]+)'/.exec(read('lib/ai-cli.mjs'))[1];
  assert.equal(flat(fullName('claude')), flat(claude));
});

test('modelFullName: versiunea Gemini care a scris analiza', () => {
  assert.equal(modelFullName('agy', 'gemini-4-hydrogen-high'), 'Gemini 4 Hydrogen');
  assert.equal(modelFullName('agy', 'gemini-4-neon-high'), 'Gemini 4 Neon');
  assert.equal(modelFullName('agy'), 'Gemini 4 Argon');
  assert.equal(modelFullName('claude'), 'Claude Opus 5.5');
  assert.equal(modelFullName('claude', 'claude-opus-5-6'), 'Claude Opus 5.6');
});

test('limitele scrise pe /metodologie sunt cele din scripturi', () => {
  const num = (s) => Number(s.replaceAll('_', ''));
  const council = read('straja-council.mjs');
  assert.equal(num(/const EXPUNERE_MAX = ([\d_]+)/.exec(council)[1]), ANALYSIS_LIMITS.memoChars);
  assert.equal(num(/const HOLD_DAYS = (\d+)/.exec(council)[1]), ANALYSIS_LIMITS.holdDays);
  assert.equal(num(/CDEP_PAUSE_MS\) \|\| ([\d_]+)/.exec(read('lib/cdep.mjs'))[1]), ANALYSIS_LIMITS.cdepPauseSeconds * 1000);
  const daily = read('straja-daily.mjs');
  assert.equal(num(/'--camera', '--due', '--max=(\d+)'/.exec(daily)[1]), ANALYSIS_LIMITS.chamberPerDay);
  assert.equal(num(/const LISTS_PER_DAY = (\d+)/.exec(daily)[1]), ANALYSIS_LIMITS.balancePerDay);
});
