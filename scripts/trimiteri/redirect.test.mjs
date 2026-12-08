import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { parseDocument, checkUnitPath } from './doc.mjs';
import { buildActIndex } from './resolver.mjs';
import { createRedirectFinder, createBlameTracer } from './redirect.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ACTE_DIR = path.join(ROOT, '.cache/acte');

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
    assert.ok(b34.broken_on?.startsWith('2016-'));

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
    // Deferred repeal (Legea 196/2016 effective 2024, not 2016): effective_broken_on advances past 2016
    const b277 = tracer.traceActBreak(idx.bySlug.get('lege-277-2010'));
    assert.equal(b277.repeal_suspect, false);
    assert.ok(b277.effective_broken_on >= '2023-03-16');
  } finally {
    store.close();
  }
});
