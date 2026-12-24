// Regulamentele abrogate odată cu ordinul lor și tratatele cu legea care le ratifică (contract §3.1, §3.3).
//   node --test acte-server/test/regulamente.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Generation } from '../lib/data.mjs';
import * as R from '../lib/render.mjs';
import { actJson, relationsJson, textJson } from '../lib/api.mjs';
import { statusProblems } from '../lib/status.mjs';
import { buildFixture } from '../tools/build-fixture.mjs';
import { addRel, bySlug, synthAct } from './new-statuses.mjs';

const { ACT_HANDLERS } = await import('../../worker/mcp-acts.ts');
const TODAY = '2026-12-22';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acte-regulamente-'));
const mutate = (ctx) => {
  const base = bySlug(ctx, 'lege-48-2026');
  const act = (id, number, more = {}) => synthAct(ctx, base, { id, number, year: 2020, title: `privind proba ${number}`, mo_date: '2020-02-03', has_text: 1, portal_id: id, ...more });
  const page = (id, kind, label, cite, more) => act(id, null, { kind, kind_label: label, slug: `act-${id}`, cite, number_raw: null, number_norm: null, ...more });
  const ordin = { kind: 'ordin', kind_label: 'Ordinul' };
  act(9900950, 950, { ...ordin, slug: 'ordin-mf-950-2015', cite: 'Ordinul nr. 950/2015', year: 2015 });
  act(9900951, 951, { ...ordin, slug: 'ordin-mf-951-2008', cite: 'Ordinul nr. 951/2008', year: 2008, status: 'abrogat', status_source: 'portal', status_by: 9900950, status_from: '2016-01-01' });
  addRel(ctx, 9900950, 9900951, 'abroga', 'total', '2015-12-09');
  const falls = { status: 'abrogat', status_source: 'approving_act', status_by: 9900950, status_from: '2016-01-01' };
  const rel = (id, from = '2016-01-01') => addRel(ctx, 9900950, id, 'abroga', 'total', '2015-12-09', { evidence_sources: '["approving_act"]', effective_on: from });
  page(9900952, 'norme', 'Normele', 'Normele din 27 noiembrie 2008', falls), rel(9900952);
  page(9900953, 'regulament', 'Regulamentul', 'Regulamentul din 27 noiembrie 2008', { ...falls, status_from: null }), rel(9900953, null);
  page(9900954, 'metodologie', 'Metodologia', 'Metodologia din 27 noiembrie 2008', falls), rel(9900954);
  // Al căror ordin nu e la noi: annex_of null.
  page(9900961, 'instructiuni', 'Instrucțiunile', 'Instrucțiunile din 27 noiembrie 2008', falls), rel(9900961);
  page(9900962, 'regulament', 'Regulamentul', 'Regulamentul din 28 noiembrie 2008', { ...falls, status_from: null }), rel(9900962, null);
  page(9900955, 'acord', 'Acordul', 'Acordul din 23 martie 2023', { title: 'în domeniul securității sociale' });
  act(9900956, 956, { title: 'pentru ratificarea Acordului în domeniul securității sociale', status: 'ratificat', status_source: 'title', status_from: '2020-05-20' });
  addRel(ctx, 9900956, 9900955, 'aproba', null, '2020-02-03', { evidence_sources: '["text"]' });
  for (const [id, kind, label] of [[9900957, 'conventie', 'Convenția'], [9900958, 'amendamente', 'Amendamentele'], [9900959, 'contract-de-finantare', 'Contractul de finanțare'], [9900960, 'oug', 'Ordonanța de urgență a Guvernului'], [9900963, 'og', 'Ordonanța Guvernului']])
    page(id, kind, label, `${label} din 22 martie 1985`), addRel(ctx, 9900956, id, 'aproba', null, '2020-02-03', { evidence_sources: '["text"]' });
};
const fx = buildFixture({ outDir: path.join(tmp, 'fx'), generation: 59, synthetic: false, mutate });
{
  // Datele de test n-au coloana (contract v1.7); o adăugăm, ca în acte.test.mjs.
  const db = new DatabaseSync(path.join(fx.genDir, 'meta.sqlite'));
  db.exec('ALTER TABLE acts ADD COLUMN annex_of INTEGER; UPDATE acts SET annex_of = 9900951 WHERE id IN (9900952, 9900953, 9900954)');
  db.close();
}
const g = new Generation(fx.genDir, path.join(fx.dataDir, 'blobs')).open();
test.after(() => (g.close(), fs.rmSync(tmp, { recursive: true, force: true })));
const evidence = g.evidence.bind(g);
const LABELS = {
  9900955: 'Se ratifica Acordul în domeniul securității sociale, semnat la 23 martie 2023', // textele vechi n-au diacritice peste tot
  9900957: 'Republica Socialistă România adera la Convenția privind protecția stratului de ozon, adoptată la Viena la 22 martie 1985',
  9900958: 'Acceptate prin LEGEA nr. 956 din 3 februarie 2020',
  9900959: 'Se aprobă Contractul de finanțare dintre România și Banca Europeană de Investiții, semnat la 22 martie 1985',
  9900963: 'Se aprobă O.G. nr. 6/1985 pentru aderarea României la Convenția de la Viena', // OG nr. 40/2006
  9900960: 'Se aprobă Ordonanța de urgență a Guvernului nr. 5/1985',
};
g.evidence = (id) => {
  const label = LABELS[g.db.prepare('SELECT to_id FROM relations WHERE id = ?').get(id)?.to_id];
  return label ? [{ source: 'text', label }] : evidence(id);
};

const page = (slug) => String(R.actPage(R.FALLBACK_TEMPLATE, g, g.bySlug(slug), { today: TODAY }));
const strip = (h) => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
const chip = (slug) => strip(/<span class="inline-flex[^>]*>[^<]*<\/span>/.exec(page(slug))[0]);
const line = (slug) => strip(/<p data-stare [^>]*>(.*?)<\/p>/.exec(page(slug))[1]);

test('regulamentul abrogat odată cu ordinul: pagina spune că ordinul a fost abrogat, nu regulamentul pe numele lui', () => {
  assert.equal(line('act-9900952'), 'Abrogate de la 1 ianuarie 2016 odată cu Ordinul nr. 951/2008, prin care au fost aprobate: ordinul a fost abrogat prin Ordinul nr. 950/2015');
  assert.equal(line('act-9900954'), 'Abrogată de la 1 ianuarie 2016 odată cu Ordinul nr. 951/2008, prin care a fost aprobată: ordinul a fost abrogat prin Ordinul nr. 950/2015');
  assert.equal(line('act-9900953'), 'Abrogat odată cu Ordinul nr. 951/2008, prin care a fost aprobat: ordinul a fost abrogat prin Ordinul nr. 950/2015; nu știm din ce zi');
  assert.equal(line('ordin-mf-951-2008'), 'Abrogat de la 1 ianuarie 2016 prin Ordinul nr. 950/2015');
  assert.match(strip(page('act-9900952')), /Ordinul nr\. 950\/2015 abrogă în întregime Ordinul nr\. 951\/2008, prin care a fost aprobat acest act/);
  assert.match(strip(page('ordin-mf-950-2015')), /abrogă în întregime Metodologia din 27 noiembrie 2008, odată cu Ordinul nr\. 951\/2008/);
  assert.deepEqual(statusProblems(g.db), []);
});

test('regulamentul al cărui ordin nu e la noi: tot ordinul a fost abrogat, chiar dacă nu-l putem numi', () => {
  assert.equal(line('act-9900961'), 'Abrogate de la 1 ianuarie 2016 odată cu actul prin care au fost aprobate, abrogat prin Ordinul nr. 950/2015');
  assert.equal(line('act-9900962'), 'Abrogat odată cu actul prin care a fost aprobat, abrogat prin Ordinul nr. 950/2015; nu știm din ce zi');
  assert.match(strip(page('act-9900961')), /Ordinul nr\. 950\/2015 abrogă în întregime actul prin care a fost aprobat acest act/);
  assert.match(strip(page('ordin-mf-950-2015')), /abrogă în întregime Instrucțiunile din 27 noiembrie 2008, odată cu actul prin care au fost aprobate/);
  const st = actJson(g, g.bySlug('act-9900961'), {}, TODAY).act.status;
  assert.deepEqual([st.with, st.note], [null, `${line('act-9900961')}.`]);
});

test('eticheta stării se acordă și ea: „Abrogate” la Normele, „Abrogată” la Metodologia', () => {
  assert.deepEqual(['act-9900952', 'act-9900953', 'act-9900954', 'act-9900961', 'ordin-mf-951-2008'].map(chip), ['Abrogate', 'Abrogat', 'Abrogată', 'Abrogate', 'Abrogat']);
});

test('API-ul și MCP-ul spun același lucru', async () => {
  const st = actJson(g, g.bySlug('act-9900952'), {}, TODAY).act.status;
  assert.deepEqual([st.value, st.source, st.by.act_id, st.with.act_id, st.from], ['abrogat', 'approving_act', 'ordin-mf-950-2015', 'ordin-mf-951-2008', '2016-01-01']);
  assert.equal(st.note, `${line('act-9900952')}.`);
  const ctx = { acts: async (p, q = {}) => { const [, slug, what] = /^\/api\/acte\/([^/]+)(?:\/(\w+))?$/.exec(p), a = g.bySlug(slug); return JSON.parse(JSON.stringify(what === 'text' ? textJson(g, a, q, TODAY) : what === 'relatii' ? relationsJson(g, a, q) : actJson(g, a, q, TODAY))); } };
  const said = JSON.stringify(await ACT_HANDLERS.get('get_act')(ctx, { id: 'act-9900952' }));
  assert.match(said, /repealed_with/), assert.match(said, /odată cu Ordinul nr\. 951\/2008/), assert.ok(!said.includes('approving_act'));
  const alone = JSON.stringify(await ACT_HANDLERS.get('get_act')(ctx, { id: 'act-9900961' }));
  assert.match(alone, /odată cu actul prin care au fost aprobate/), assert.ok(!/repealed_with/.test(alone));
});

test('tratatul: „Ratificat prin Legea nr. …”, iar legea îl ratifică, nu îl aprobă', () => {
  assert.match(strip(page('act-9900955')), /Ratificat prin Legea nr\. 956\/2020\./);
  assert.match(strip(page('act-9900955')), /Legea nr\. 956\/2020 ratifică acest act/);
  assert.match(strip(page('lege-956-2020')), /ratifică Acordul din 23 martie 2023/);
  assert.match(strip(page('act-9900957')), /România a aderat prin Legea nr\. 956\/2020\..*Legea nr\. 956\/2020 aderă la acest act/);
  assert.match(strip(page('act-9900958')), /Acceptate prin Legea nr\. 956\/2020\./);
  assert.match(strip(page('act-9900959')), /Aprobat prin Legea nr\. 956\/2020\./);
  assert.doesNotMatch(strip(page('act-9900960')), /Aprobată prin/); // legea de aprobare a unei ordonanțe se spune ca până acum
  assert.match(strip(page('act-9900960')), /Legea nr\. 956\/2020 aprobă acest act/);
  assert.doesNotMatch(strip(page('act-9900963')), /a aderat|aderă la/, 'ordonanța pentru aderare nu e tratatul');
  assert.match(strip(page('act-9900963')), /Legea nr\. 956\/2020 aprobă acest act/);
});
