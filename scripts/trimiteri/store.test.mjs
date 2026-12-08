import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ACTE_DIR = path.join(ROOT, '.cache/acte');

test('openStore reads meta, verifies blobs, loads doc units, and closes cleanly', () => {
  const store = openStore(ACTE_DIR, { verify: true });
  try {
    const schema = store.meta.prepare("SELECT value FROM meta WHERE key = 'schema'").get();
    assert.equal(schema?.value, '1');

    // Codul fiscal (cod-fiscal-2015, id 171282) has consolidated versions
    const cf = store.meta.prepare("SELECT id, slug FROM acts WHERE slug = 'cod-fiscal-2015'").get();
    assert.ok(cf);
    const latest = store.latestDoc(cf.id);
    assert.ok(latest);
    assert.equal(latest.source, 'consolidated');
    assert.ok(latest.version);
    assert.ok(latest.doc.items.length > 500);

    const us = store.units(latest.doc);
    assert.ok(us.length > 500);
    assert.ok(us.some((u) => u.id === 'art-1' && Array.isArray(u.unit.blocks)));

    // Codul penal (cod-penal-2009, id 109855) has published text only -> fallback works
    const cp = store.meta.prepare("SELECT id FROM acts WHERE slug = 'cod-penal-2009'").get();
    const cpLatest = store.latestDoc(cp.id);
    assert.ok(cpLatest);
    assert.equal(cpLatest.source, 'published');
    assert.ok(store.units(cpLatest.doc).length > 400);

    // Nonexistent hash throws clearly
    assert.throws(() => store.blob('0'.repeat(64)), /not in blob_index/);
  } finally {
    store.close();
  }
});
