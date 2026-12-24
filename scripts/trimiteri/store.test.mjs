import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { contractAtLeast } from '../lib/contract-acte.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
import { TEST_ACTE_DIR as ACTE_DIR } from './paths.mjs';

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

    const us = store.units(latest.doc);
    assert.equal(us.length, latest.doc.items.length);
    assert.ok(us.some((u) => u.id === 'art-1' && Array.isArray(u.unit.blocks)));

    // Un act doar cu textul publicat (fără formă consolidată) -> fallback la textul publicat. Ales din date, nu fixat:
    // Codul penal avea doar textul publicat în gen-40 și a primit formă consolidată în gen-43.
    const pub = store.meta
      .prepare(
        "SELECT a.id FROM acts a WHERE EXISTS (SELECT 1 FROM texts t WHERE t.act_id = a.id AND t.doc IS NOT NULL AND t.units > 1) AND NOT EXISTS (SELECT 1 FROM versions v WHERE v.act_id = a.id AND v.doc IS NOT NULL) LIMIT 1",
      )
      .get();
    assert.ok(pub);
    const pubLatest = store.latestDoc(pub.id);
    assert.ok(pubLatest);
    assert.equal(pubLatest.source, "published");
    assert.ok(store.units(pubLatest.doc).length > 0);

    // Nonexistent hash throws clearly
    assert.throws(() => store.blob('0'.repeat(64)), /not in blob_index/);
  } finally {
    store.close();
  }
});

test('contractul datelor hotărăște cum se citesc unitățile; fără el, ca până acum', () => {
  for (const c of ['1.14', '1.15', '2.0']) assert.ok(contractAtLeast(c, 14), c);
  for (const c of [undefined, null, '', '1.9', '1.13', '0.99']) assert.ok(!contractAtLeast(c, 14), String(c));
});
