// O arhivă de câteva rânduri, în memorie, pentru un caz real păstrat ca JSON lângă ea (og-18-2009.json): aceleași tabele ca
// în arhiva actelor, cu aceeași interfață ca openStore din store.mjs. Pentru testele care au nevoie de un singur act.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ROOT, TEST_ACTE_DIR } from '../paths.mjs';

/** `without`: sluguri lăsate pe dinafară, pentru cazul în care arhiva nu are actul. */
export function miniStore(file, { without = [] } = {}) {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/trimiteri/fixtures', file), 'utf8'));
  const real = new DatabaseSync(path.join(TEST_ACTE_DIR, 'current/meta.sqlite'), { readOnly: true });
  const tables = real.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'").all();
  real.close();
  const meta = new DatabaseSync(':memory:');
  for (const { sql } of tables) meta.exec(sql);
  const skip = new Set(data.acts.filter((a) => without.includes(a.slug)).map((a) => a.id));
  for (const { name } of tables) {
    for (const row of data[name] ?? []) {
      if (skip.has(name === 'acts' ? row.id : row.act_id)) continue;
      const cols = Object.keys(row);
      meta.prepare(`INSERT INTO ${name} (${cols}) VALUES (${cols.map(() => '?')})`).run(...Object.values(row));
    }
  }
  const units = (doc) => doc.items.map((it) => ({ id: it.id, unit: it.u }));
  const last = meta.prepare('SELECT * FROM versions WHERE act_id = ? ORDER BY seq DESC LIMIT 1');
  const latestDoc = (id) => {
    const version = last.get(id);
    return version ? { source: 'consolidated', docHash: version.doc, doc: data.docs[version.doc], version, text: null } : null;
  };
  return { meta, blob: (hash) => data.docs[hash], units, latestDoc, close: () => meta.close() };
}
