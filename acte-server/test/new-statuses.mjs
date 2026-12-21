// Datele de test pentru stările din contractul v1.6, puse peste generația de test (buildFixture({ mutate })). Folosite de
// teste și de capturile locale (node acte-server/test/new-statuses.mjs --out <dir> scrie generația).
//
//   - lege-3-2026 aprobă OUG 109/2024 (urmeaza_ordonanta); ordonanța e abrogată (total, confirmat) de o lege de test;
//   - lege-5-2026 doar modifică Legea 446/2006: incorporat, cu actul modificat;
//   - lege-180-2026 modifică două legi: incorporat, fără act (status_by NULL);
//   - lege-901-2026 (de test): ratificarea unui acord;
//   - lege-902-2023 (de test): bugetul pe 2024, expirat la 31 decembrie 2024; lege-903-2025: bugetul pe 2026, în vigoare.
// Numerele 900+ sunt inventate: actele de test nu sunt legi reale.

import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { norm } from '../lib/norm.mjs';

export const IDS = { ord: 288278, approval: 306261, repealer: 9900900, amending: null, ratification: 9900901, budgetOld: 9900902, budgetNow: 9900903 };

export const bySlug = (ctx, slug) => [...ctx.acts.values()].find((a) => a.slug === slug);

export function synthAct(ctx, base, { id, number, year, title, mo_date, ...rest }) {
  const row = {
    ...base,
    id, slug: `lege-${number}-${year}`, number_raw: String(number), number_norm: String(number), year, act_date: mo_date,
    cite: `Legea nr. ${number}/${year}`, designation: `LEGE nr. ${number} din ${year}`, title,
    title_norm: norm(title), cite_norm: norm(`Legea ${number} ${year} lege ${number} ${year}`),
    mo_part: 'I', mo_number: 900, mo_bis: 0, mo_date, in_force_from: null, in_force_source: null,
    status: 'necunoscut', status_source: null, status_by: null, status_from: null, has_text: 0, minor: 0, indexable: 0,
    is_code: 0, code_of: null, code_name: null, portal_id: null, latest_form_id: null, latest_form_from: null,
    flags: null, ...rest,
  };
  ctx.acts.set(id, row);
  ctx.numbers.push({ act_id: id, kind: 'lege', issuer_key: '', number_norm: String(number), number_raw: String(number), year });
  return row;
}

export function addRel(ctx, from, to, effect, scope, published_on, more = {}) {
  const tpl = ctx.rels.values().next().value;
  const id = crypto.createHash('sha256').update(`test|${from}|${to}|${effect}|${more.units_raw ?? ''}`).digest('hex').slice(0, 32);
  ctx.rels.set(id, {
    ...tpl, id, from_id: from, to_id: to, to_cite: null, effect, scope, units: null, units_raw: null, era: 0, published_on,
    effective_on: null, effective_source: 'unknown', via_id: null, evidence: new Map([['portal', `${effect} (test)`], ['scriptogre', `${effect} (test)`]]),
    evidence_sources: JSON.stringify(['portal', 'scriptogre']), confidence: 'confirmed', target_ambiguous: 0, ...more,
  });
}

/** mutate pentru buildFixture: stările v1.6 pe actele de mai sus, în forma din contract (§3.3). */
export function withNewStatuses(ctx) {
  const law = bySlug(ctx, 'lege-3-2026');
  const ord = bySlug(ctx, 'oug-109-2024');
  const base = bySlug(ctx, 'lege-48-2026');

  // 1. Legea de aprobare urmează ordonanța abrogată.
  synthAct(ctx, base, { id: IDS.repealer, number: 900, year: 2026, title: 'pentru abrogarea unor ordonanțe (act de test)', mo_date: '2026-06-10' });
  addRel(ctx, IDS.repealer, ord.id, 'abroga', 'total', '2026-06-10');
  Object.assign(ord, { status: 'abrogat', status_source: 'portal', status_by: IDS.repealer, status_from: '2026-06-13' });
  Object.assign(law, { status: 'urmeaza_ordonanta', status_source: 'ordinance', status_by: ord.id, status_from: law.in_force_from });

  // 2. Legea care doar modifică o lege: încorporată în ea.
  const amending = bySlug(ctx, 'lege-5-2026');
  const amended = bySlug(ctx, 'lege-446-2006');
  Object.assign(amending, { status: 'incorporat', status_source: 'amended_act', status_by: amended.id, status_from: amending.in_force_from });

  // 2b. Legea care modifică mai multe legi: încorporată în actele pe care le modifică.
  const omnibus = bySlug(ctx, 'lege-180-2026');
  Object.assign(omnibus, { status: 'incorporat', status_source: 'amended_act', status_by: null, status_from: omnibus.in_force_from });

  // 3. Ratificarea.
  synthAct(ctx, base, {
    id: IDS.ratification, number: 901, year: 2026, mo_date: '2026-05-20',
    title: 'pentru ratificarea Acordului dintre România și Republica Moldova privind recunoașterea reciprocă a permiselor de conducere (act de test)',
    status: 'ratificat', status_source: 'title', status_from: '2026-05-20',
  });

  // 4. Bugetul unui an trecut, expirat; cel al anului curent, în vigoare.
  synthAct(ctx, base, { id: IDS.budgetOld, number: 902, year: 2023, mo_date: '2023-12-28', title: 'bugetului de stat pe anul 2024 (act de test)', status: 'expirat', status_source: 'budget_year', status_from: '2024-12-31' });
  synthAct(ctx, base, { id: IDS.budgetNow, number: 903, year: 2025, mo_date: '2025-12-29', title: 'bugetului de stat pe anul 2026 (act de test)', status: 'in_vigoare', status_source: 'budget_year', status_from: '2026-01-01' });
  IDS.amending = amending.id;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { buildFixture } = await import('../tools/build-fixture.mjs');
  const i = process.argv.indexOf('--out');
  const out = path.resolve(i > 0 ? process.argv[i + 1] : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.fixture', 'statuses'));
  const r = buildFixture({ outDir: out, generation: 35, synthetic: false, mutate: withNewStatuses });
  console.log(r.dataDir);
}
