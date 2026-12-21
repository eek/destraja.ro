// Ce spune fiecare act din datele de test despre starea lui: antetul paginii (eticheta și fraza de stare), starea din
// API și faptele imaginii de previzualizare. Instantaneul din snapshots/status-gen34.json prinde orice schimbare nevoită
// la o generație fără stările din contractul v1.6 (incorporat, ratificat, expirat, legile de aprobare).
//   node acte-server/test/status-snapshot.mjs --write    rescrie instantaneul (doar la o schimbare voită)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildFixture } from '../tools/build-fixture.mjs';
import { Generation } from '../lib/data.mjs';
import * as R from '../lib/render.mjs';
import { actJson } from '../lib/api.mjs';
import { actFacts } from '../lib/og.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SNAPSHOT = path.join(HERE, 'snapshots', 'status-gen34.json');

export function statusSnapshot(g) {
  const out = {};
  for (const { slug } of g.db.prepare('SELECT slug FROM acts ORDER BY slug').all()) {
    const a = g.bySlug(slug);
    const page = String(R.actPage(R.FALLBACK_TEMPLATE, g, a, { today: '2026-12-22' }));
    const header = page.slice(page.indexOf('<header'), page.indexOf('</header>') + 9);
    out[slug] = {
      header: crypto.createHash('sha256').update(header).digest('hex').slice(0, 16),
      status: actJson(g, a).act.status,
      facts: actFacts(g, a),
    };
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv.includes('--write')) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acte-snap-'));
  const fx = buildFixture({ outDir: path.join(tmp, 'fx'), generation: 34, synthetic: false });
  const g = new Generation(fx.genDir, path.join(fx.dataDir, 'blobs')).open();
  fs.writeFileSync(SNAPSHOT, `${JSON.stringify(statusSnapshot(g), null, 1)}\n`);
  g.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(SNAPSHOT);
}
