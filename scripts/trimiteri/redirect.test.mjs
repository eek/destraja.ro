import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { parseDocument, checkUnitPath } from './doc.mjs';
import { buildActIndex } from './resolver.mjs';
import { createRedirectFinder, createBlameTracer } from './redirect.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
import { TEST_ACTE_DIR as ACTE_DIR } from './paths.mjs';
import { miniStore } from './fixtures/mini-store.mjs';

test('createRedirectFinder classifies top repealed acts with vs without redirect clauses', () => {
  const store = openStore(ACTE_DIR);
  try {
    const idx = buildActIndex(store.meta);
    const cache = new Map();
    const getParsedDoc = (id) => {
      if (cache.has(id)) return cache.get(id);
      const d = store.latestDoc(id);
      const pd = d ? parseDocument(d.doc, store.units(d.doc)) : null;
      cache.set(id, pd);
      return pd;
    };
    const { findRedirect } = createRedirectFinder(store, idx, getParsedDoc);

    // Acts WITH explicit redirect clauses in their replacing acts:
    const r571 = findRedirect(idx.bySlug.get('lege-571-2003'));
    assert.ok(r571?.found);
    assert.equal(r571.act_slug, 'cod-fiscal-2015');
    assert.equal(r571.unit_id, 'art-502');

    const r677 = findRedirect(idx.bySlug.get('lege-677-2001'));
    assert.ok(r677?.found);
    assert.equal(r677.act_slug, 'lege-129-2018');
    assert.equal(r677.unit_id, 'art-v');

    const r92 = findRedirect(idx.bySlug.get('og-92-2003'));
    assert.ok(r92?.found);
    assert.equal(r92.act_slug, 'cod-de-procedura-fiscala-2015');
    assert.equal(r92.unit_id, 'art-346');

    const r32 = findRedirect(idx.bySlug.get('lege-32-1968'));
    assert.ok(r32?.found);
    assert.equal(r32.act_slug, 'og-2-2001');
    assert.equal(r32.unit_id, 'art-48');

    // Unit-scoped redirect: Codul silvic 2024 art. 164 alin. (13) redirects ONLY art. 36-42 of Legea nr. 46/2008
    const r46Scoped = findRedirect(idx.bySlug.get('lege-46-2008'), 'art-40/alin-1');
    assert.ok(r46Scoped?.found);
    assert.equal(r46Scoped.kind, 'unit_scoped');
    assert.equal(r46Scoped.act_slug, 'cod-silvic-2024');
    assert.equal(findRedirect(idx.bySlug.get('lege-46-2008'), 'art-100'), null);
    assert.equal(findRedirect(idx.bySlug.get('lege-46-2008'), null), null);

    // Explicit redirect with target before verb: OUG 103/2006 -> Legea 51/2025 art. 61
    const r103 = findRedirect(idx.bySlug.get('oug-103-2006'));
    assert.ok(r103?.found);
    assert.equal(r103.act_slug, 'lege-51-2025');

    // Acts WITHOUT redirect clauses:
    assert.equal(findRedirect(idx.bySlug.get('oug-34-2006')), null);
    assert.equal(findRedirect(idx.bySlug.get('lege-90-2001')), null);
    assert.equal(findRedirect(idx.bySlug.get('lege-263-2010')), null);
  } finally {
    store.close();
  }
});

test('createBlameTracer traces act repeals and unit-level repeals with exact date and repealing act', () => {
  const store = openStore(ACTE_DIR);
  try {
    const idx = buildActIndex(store.meta);
    const tracer = createBlameTracer(store, idx);

    // Whole-act repeal: OUG 34/2006 -> repealed by Legea 98/2016
    const b34 = tracer.traceActBreak(idx.bySlug.get('oug-34-2006'));
    assert.equal(b34.broken_by_slug, 'lege-98-2016');
    assert.equal(b34.published_on, '2016-05-23');
    assert.ok(b34.broken_on === null || b34.broken_on > b34.published_on, 'ziua apariției nu e ziua abrogării');

    // Unit-level repeal from portal note: Legea 95/2006 art. 28 -> OG 18/2021 on 2021-09-03
    const l95 = idx.bySlug.get('lege-95-2006');
    const d95 = store.latestDoc(l95.id);
    const pd95 = parseDocument(d95.doc, store.units(d95.doc));
    const chk28 = checkUnitPath(pd95, 'art-28');
    assert.equal(chk28.status, 'repealed');
    const b28 = tracer.traceUnitBreak(l95, 'art-28', chk28);
    assert.equal(b28.broken_by_slug, 'og-18-2021');
    assert.equal(b28.broken_on, '2021-09-03');
    assert.equal(b28.blame_source, 'portal_unit_note');

    // Suspect `abrogat` acts in meta.sqlite (actually still in force): Legea 2/1968, Legea 94/1992, OG 15/2002
    assert.equal(tracer.traceActBreak(idx.bySlug.get('lege-2-1968')).repeal_suspect, true);
    assert.equal(tracer.traceActBreak(idx.bySlug.get('lege-94-1992')).repeal_suspect, true);
    assert.equal(tracer.traceActBreak(idx.bySlug.get('og-15-2002')).repeal_suspect, true);
    // Truly repealed acts: OUG 34/2006 and Decretul 92/1976 (cod-muncii partial CCR rulings must NOT mark it suspect)
    assert.equal(b34.repeal_suspect, false);
    assert.equal(tracer.traceActBreak(idx.bySlug.get('decret-92-1976')).repeal_suspect, false);
    // Legea nr. 196/2016 a apărut în 2016, dar abrogă Legea nr. 277/2010 abia de la 1 ianuarie 2024. Ziua ultimei forme a
    // legii vechi (16 martie 2023) nu e ziua abrogării.
    const b277 = tracer.traceActBreak(idx.bySlug.get('lege-277-2010'));
    assert.equal(b277.repeal_suspect, false);
    assert.equal(b277.broken_on, '2024-01-01');
    assert.equal(b277.published_on, '2016-11-03');
    assert.equal(tracer.traceActBreak(idx.bySlug.get('lege-277-2010'), '2023-12-01').repeal_suspect, true, 'până în 2024 legea veche se aplica');
  } finally {
    store.close();
  }
});

test('clauzele de înlocuire, în toate formulările găsite, și pentru o singură prevedere abrogată', () => {
  const store = openStore(ACTE_DIR);
  try {
    const idx = buildActIndex(store.meta);
    const parsed = (id) => {
      const d = store.latestDoc(id);
      return d ? parseDocument(d.doc, store.units(d.doc)) : null;
    };
    const { findRedirect, findUnitRedirect } = createRedirectFinder(store, idx, parsed);
    const act = (slug) => idx.bySlug.get(slug);
    // Legea abrogată toată → legea și articolul cu clauza
    for (const [old, now, unit] of [
      ['lege-455-2001', 'lege-214-2024', 'art-35'], // „sunt interpretate ca făcând trimitere”
      ['hg-780-2006', 'hg-907-2025', 'art-63'], // „se înlocuiește cu trimiterea”
      ['lege-85-2006', 'oug-91-2013', 'art-345'],
      ['og-79-2003', 'oug-66-2011', 'art-65'],
      ['lege-105-1992', 'lege-76-2012', 'art-2'], // „la dispoziții abrogate prin prezenta lege”
      ['og-130-2000', 'oug-34-2014', 'art-32'],
    ]) {
      const r = findRedirect(act(old));
      assert.deepEqual([r?.act_slug, r?.unit_id], [now, unit], old);
    }
    // Doar o prevedere abrogată (sau o lege abrogată pe bucăți): clauza actului care a abrogat-o
    assert.equal(findUnitRedirect(act('lege-211-2011'), 'art-2', act('oug-92-2021').id)?.unit_id, 'art-71');
    assert.equal(findUnitRedirect(act('oug-40-1999'), 'art-14/alin-2/lit-a', act('lege-71-2011').id)?.act_slug, 'lege-71-2011');
    assert.equal(findUnitRedirect(act('lege-10-1995'), 'art-17', act('cod-amenajarii-2026').id)?.act_slug, 'cod-amenajarii-2026');
    // Legea nr. 312/2015 înlocuiește trimiterile numai la articolele pe care le numește, nu la toată OUG nr. 99/2006.
    assert.equal(findUnitRedirect(act('oug-99-2006'), 'art-23', act('lege-312-2015').id) ?? null, null);
  } finally {
    store.close();
  }
});

test('ziua în care un număr a fost ocupat (Legea nr. 69/2000, art. 88 lit. q)', () => {
  const store = openStore(ACTE_DIR);
  try {
    const idx = buildActIndex(store.meta);
    const { traceUnitAdded } = createBlameTracer(store, idx);
    assert.equal(traceUnitAdded(idx.bySlug.get('lege-69-2000'), 'art-88/lit-q').on, '2026-01-15');
    assert.equal(traceUnitAdded(idx.bySlug.get('lege-69-2000'), 'art-88/lit-a').always, true, 'era acolo de la prima formă');
  } finally {
    store.close();
  }
});

test('un alineat abrogat printr-un ordin: ziua și ordinul din nota de sub articol (OG nr. 18/2009, art. 3 alin. (1))', () => {
  const store = miniStore('og-18-2009.json');
  try {
    const idx = buildActIndex(store.meta);
    const og = idx.bySlug.get('og-18-2009');
    const d = store.latestDoc(og.id);
    const check = checkUnitPath(parseDocument(d.doc, store.units(d.doc)), 'art-3/alin-1');
    assert.equal(check.status, 'repealed');
    const b = createBlameTracer(store, idx).traceUnitBreak(og, 'art-3/alin-1', check);
    assert.deepEqual([b.broken_on, b.broken_by_slug, b.broken_by_cite, b.published_on, b.date_source], ['2025-08-03', 'ordin-ms-1066-2025', 'Ordinul nr. 1.066/2025', '2025-05-05', 'nota']);
  } finally {
    store.close();
  }
});
