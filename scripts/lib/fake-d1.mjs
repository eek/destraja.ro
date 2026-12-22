// Un D1 cât le trebuie testelor worker-ului: o bază SQLite în memorie (node:sqlite) cu migrațiile adevărate.
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const DIR = new URL('../../migrations/', import.meta.url);

export function openDb() {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort()) db.exec(fs.readFileSync(new URL(f, DIR), 'utf8'));
  return db;
}

export function fakeD1(db) {
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => ({ success: true, meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    first: async (col) => {
      const row = db.prepare(sql).get(...args);
      return col ? (row?.[col] ?? null) : row ? { ...row } : null;
    },
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
  });
  return { prepare: (sql) => stmt(sql), batch: async (list) => Promise.all(list.map((s) => s.run())) };
}
