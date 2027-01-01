// Citirea datelor destraja.ro/acte copiate local (contract monitorul-oficial/docs/acte/contract.md §3–§5):
// meta.sqlite și blob-urile din shard-uri, doar citire.
import { DatabaseSync } from 'node:sqlite';
import { inflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { contractAtLeast } from '../lib/contract-acte.mjs';

/** Găsește directorul generației: explicit (`gen-40`), `current`, sau cel mai mare `gen-<n>`. */
function resolveGenDir(dir, gen) {
  if (gen) return path.join(dir, typeof gen === 'number' ? `gen-${gen}` : gen);
  const current = path.join(dir, 'current');
  if (fs.existsSync(path.join(current, 'meta.sqlite'))) return current;
  const gens = fs
    .readdirSync(dir)
    .filter((name) => /^gen-\d+$/.test(name) && fs.existsSync(path.join(dir, name, 'meta.sqlite')))
    .sort((a, b) => Number(b.slice(4)) - Number(a.slice(4)));
  if (!gens.length) throw new Error(`no gen-<n>/meta.sqlite found in ${dir}`);
  return path.join(dir, gens[0]);
}

export function openStore(dir, { gen = null, verify = false } = {}) {
  const genDir = resolveGenDir(dir, gen);
  const meta = new DatabaseSync(path.join(genDir, 'meta.sqlite'), { readOnly: true });
  const shards = new Map(); // seq -> { db, stmt }
  const structured = contractAtLeast(meta.prepare("SELECT value FROM meta WHERE key = 'contract'").get()?.value, 14);

  const shard = (n) => {
    if (!shards.has(n)) {
      const db = new DatabaseSync(path.join(dir, 'blobs', `${String(n).padStart(6, '0')}.sqlite`), { readOnly: true });
      shards.set(n, { db, stmt: db.prepare('SELECT n, z FROM blob WHERE hash = ?') });
    }
    return shards.get(n).stmt;
  };

  const where = meta.prepare('SELECT shard FROM blob_index WHERE hash = ?');
  const qLatestVer = meta.prepare(
    'SELECT form_id, act_id, era, valid_from, seq, stated_date, integrated, doc, chars, quality FROM versions WHERE act_id = ? AND doc IS NOT NULL ORDER BY seq DESC LIMIT 1',
  );
  const qVerAt = meta.prepare(
    'SELECT form_id, act_id, era, valid_from, seq, stated_date, integrated, doc, chars, quality FROM versions WHERE act_id = ? AND doc IS NOT NULL AND valid_from <= ? ORDER BY seq DESC LIMIT 1',
  );
  const qLatestText = meta.prepare(
    'SELECT id, act_id, portal_id, era, doc, chars, units, completeness, origin, quality FROM texts WHERE act_id = ? ORDER BY era DESC, id DESC LIMIT 1',
  );

  function blob(hash) {
    if (!hash || typeof hash !== 'string') throw new Error(`invalid blob hash: ${hash}`);
    const w = where.get(hash);
    if (!w) throw new Error(`blob ${hash} not in blob_index`);
    const row = shard(w.shard).get(hash);
    if (!row) throw new Error(`blob ${hash} missing from shard ${w.shard}`);
    const buf = inflateSync(row.z);
    if (verify) {
      if (buf.length !== row.n) throw new Error(`blob ${hash}: uncompressed length ${buf.length} != ${row.n}`);
      if (createHash('sha256').update(buf).digest('hex') !== hash) throw new Error(`blob ${hash}: sha256 mismatch`);
    }
    return JSON.parse(buf.toString('utf8'));
  }

  /**
   * Unitățile unui doc, în ordine, cu blob-ul fiecăreia încărcat. `structured` pe listă: datele au contractul 1.14 sau mai
   * nou, deci parseDocument le ia așa cum sunt, fără să caute articolele în text.
   */
  function units(doc) {
    if (!doc || !Array.isArray(doc.items)) throw new Error('invalid doc: missing items array');
    const list = doc.items
      .filter((it) => it.k === 'u')
      .map((it) => {
        if (it.u != null) return { id: it.id, unit: it.u };
        if (!it.h) throw new Error(`unit ${it.id} has neither inline u nor hash h`);
        return { id: it.id, unit: blob(it.h) };
      });
    return Object.assign(list, { structured });
  }

  /**
   * Ultima formă consolidată cu doc (cel mai mare `seq`), sau textul publicat dacă nu există formă consolidată.
   * Întoarce null dacă actul nu are niciun text (de ex. `too_large` sau CCR fără text). Cu `day`, forma din ziua aceea.
   */
  function latestDoc(actId, day = null) {
    const version = (day ? qVerAt.get(actId, day) : qLatestVer.get(actId)) ?? null;
    if (version?.doc) {
      return { source: 'consolidated', docHash: version.doc, doc: blob(version.doc), version, text: null };
    }
    const text = qLatestText.get(actId) ?? null;
    if (text?.doc) {
      return { source: 'published', docHash: text.doc, doc: blob(text.doc), version: null, text };
    }
    return null;
  }

  function close() {
    for (const { db } of shards.values()) db.close();
    shards.clear();
    meta.close();
  }

  return { meta, genDir, blob, units, latestDoc, close };
}
