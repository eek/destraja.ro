#!/usr/bin/env node
// Arhiva mică din teste (scripts/trimiteri/fixtures/acte): aceleași tabele și blob-uri ca la destraja.ro/acte, dar numai cu
// actele și articolele de mai jos, tăiate din documentele reale, ca testele să nu depindă de arhiva vie, care se schimbă
// zilnic. Se rulează doar când un test nou are nevoie de alt text:
//
//   TRIMITERI_ACTE_DIR=<arhiva> node scripts/trimiteri/fixtures/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { deflateSync } from 'node:zlib';
import { openStore } from '../store.mjs';
import { ACTE_DIR, TEST_ACTE_DIR } from '../paths.mjs';

/**
 * slug → ce bucăți din document rămân: „*” (tot) sau unitățile. { bucată: ['art. 370', …] } păstrează dintr-o bucată mare
 * doar începutul și articolele numite (portalul ține sute de articole la rând într-una singură).
 */
const TEXTS = {
  // Unitățile sărite odinioară de parser: note ale portalului, articole citate, numerotări lipite
  'cod-fiscal-2015': ['art-1', 'art-6', 'art-13', 'art-18^2', 'art-25', 'art-27', 'art-47', 'art-76', 'art-78', 'art-153', 'art-291', 'art-502', 'art-503'],
  'oug-57-2019': ['art-1', 'art-8', 'art-369', { formula: ['370', '371', '465', '466', '468', '469', '638', 'anexa 5'] }],
  'cod-civil-2009': ['art-1', 'art-106', { 'art-999': ['1000', '1001', '1270', '1271'] }],
  'hg-1275-2000': '*',
  'cod-muncii-2003': ['art-1', 'art-56'],
  'lege-500-2002': ['art-1', 'art-2', 'art-47', 'art-47^1', 'art-48'],
  'og-27-2011': ['art-1', 'art-3'],
  'hg-29-2018': '*',
  'hg-1079-2013': '*',
  'og-2-2018': '*',
  'oug-98-2006': '*',
  'lege-153-2017': ['art-1', 'art-37', 'art-38', 'art-unic', 'art-39'],
  'oug-61-2024': '*',
  'hg-301-2012': '*',
  'og-26-2000': ['art-1', 'art-1^1', 'art-2'],
  'lege-18-1991': ['art-1', 'art-92'],
  'lege-61-1991': '*',
  'lege-504-2002': ['art-1'],
  'lege-114-1996': ['art-1', 'art-53'],
  'hg-1516-2004': '*',
  'lege-35-1994': '*',
  'oug-120-2021': '*',
  'lege-199-2023': ['art-1', 'art-128'],
  'lege-21-1991': '*',
  'lege-141-2025': '*',
  'oug-95-2021': '*',
  // Clauzele de înlocuire și actele abrogate
  'lege-129-2018': '*',
  'cod-de-procedura-fiscala-2015': ['art-1', 'art-346'],
  'og-2-2001': '*',
  'cod-silvic-2024': ['art-1', 'art-164', 'art-167'],
  'lege-51-2025': '*',
  'lege-98-2016': ['art-1', 'art-238', 'art-239', 'art-240'],
  'lege-214-2024': ['art-1', 'art-34', 'art-35'],
  'lege-196-2016': ['art-1', 'art-96', 'art-97'],
  'hg-907-2025': ['art-1', 'art-63'],
  'oug-34-2014': '*',
  'lege-71-2011': ['art-1', 'art-2', 'art-230'],
  'cod-amenajarii-2026': ['art-1', 'art-583'],
  'lege-10-1995': ['art-1', 'art-17'],
  'oug-40-1999': ['art-1', 'art-14'],
  'oug-91-2013': ['art-1', 'art-345'],
  'lege-76-2012': ['art-1', 'art-2'],
  'oug-92-2021': ['art-1', 'art-71'],
  'oug-66-2011': ['art-1', 'art-65'],
  'lege-95-2006': ['art-1', 'art-28'],
  'lege-312-2015': '*',
  'lege-265-2022': '*',
  // Legile schimbate de proiectele din fixtures/data
  'lege-243-2021': '*',
  'lege-50-1991': ['art-1', 'art-2'],
  'lege-406-2001': ['art-1'],
};
/** Formele mai vechi de care au nevoie testele care caută ziua unei schimbări. */
const OLD_FORMS = {
  'cod-silvic-2008': { from: '2024-01-01', units: ['art-36', 'art-68'] },
  'cod-fiscal-2015': { from: '2025-04-01', units: ['art-291'] },
  'lege-69-2000': { from: '2024-01-01', units: ['art-88'] },
  'oug-60-2022': { from: '2022-10-01', units: '*' },
  'cod-muncii-2003': { from: '2011-01-01', units: ['art-56'] },
};
/** Acte fără text, doar pomenite în teste. */
const NAMED = [
  'lege-227-2015', 'lege-134-2010', 'cod-de-procedura-civila-2010', 'hg-1265-2010', 'lege-571-2003', 'oug-34-2006', 'lege-337-2006', 'hg-1391-2006',
  'lege-126-2018', 'lege-198-2023', 'lege-677-2001', 'og-92-2003', 'lege-32-1968', 'lege-46-2008', 'lege-331-2024', 'oug-103-2006', 'lege-90-2001',
  'lege-263-2010', 'lege-2-1968', 'lege-94-1992', 'og-15-2002', 'decret-92-1976', 'lege-277-2010', 'og-18-2021', 'oug-138-2022', 'oug-91-2024', 'oug-32-2026', 'lege-227-2025', 'lege-455-2001',
  'hg-780-2006', 'og-106-1999', 'og-130-2000', 'lege-85-2006', 'lege-105-1992', 'lege-211-2011', 'og-79-2003', 'lege-19-2000', 'cod-penal-2009',
  'lege-286-2009', 'lege-287-2009', 'oug-41-2022', 'oug-130-2021', 'lege-250-2022', 'cod-silvic-2008', 'lege-187-2012', 'lege-80-1992', 'lege-272-2004', 'oug-195-2002', 'oug-99-2006',
]; // prettier-ignore

const src = openStore(ACTE_DIR);
const q = (sql) => src.meta.prepare(sql);
const actBySlug = q('SELECT * FROM acts WHERE slug = ?');
const actById = q('SELECT * FROM acts WHERE id = ?');

fs.rmSync(TEST_ACTE_DIR, { recursive: true, force: true });
fs.mkdirSync(path.join(TEST_ACTE_DIR, 'current'), { recursive: true });
fs.mkdirSync(path.join(TEST_ACTE_DIR, 'blobs'), { recursive: true });
const meta = new DatabaseSync(path.join(TEST_ACTE_DIR, 'current', 'meta.sqlite'));
const shard = new DatabaseSync(path.join(TEST_ACTE_DIR, 'blobs', '000001.sqlite'));
shard.exec('CREATE TABLE blob (hash TEXT PRIMARY KEY, n INTEGER NOT NULL, z BLOB NOT NULL)');
const TABLES = ['meta', 'acts', 'act_numbers', 'relations', 'versions', 'texts', 'publications', 'version_includes', 'blob_index'];
for (const t of TABLES) meta.exec(q("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(t).sql);
const inserts = new Map();
const insert = (table, row) => {
  const cols = Object.keys(row);
  if (!inserts.has(table)) inserts.set(table, meta.prepare(`INSERT OR IGNORE INTO ${table} (${cols}) VALUES (${cols.map(() => '?')})`));
  inserts.get(table).run(...Object.values(row));
};
const putBlob = (obj) => {
  const buf = Buffer.from(JSON.stringify(obj));
  const hash = createHash('sha256').update(buf).digest('hex');
  shard.prepare('INSERT OR IGNORE INTO blob VALUES (?, ?, ?)').run(hash, buf.length, deflateSync(buf, { level: 9 }));
  insert('blob_index', { ...q('SELECT * FROM blob_index LIMIT 1').get(), hash, shard: 1 });
  return hash;
};

/** Dintr-o bucată cu multe articole la rând rămân primele rânduri și articolele numite. */
function cutArticles(unit, articles) {
  let keep = true;
  let seen = 0;
  const blocks = (unit.blocks ?? []).flatMap((b) => {
    const text = String(b.text ?? '')
      .split('\n')
      .filter((line) => {
        const art = /^(?:Articolul|Art\.)\s+([\d.]+(?:\^\d+)?)/u.exec(line);
        const anx = /^Anexa\s+(?:nr\.\s*)?(\d+)/iu.exec(line);
        if (art) keep = articles.includes(art[1].replace(/\.(?=\d{3})/g, '').replace(/\.$/, ''));
        else if (anx) keep = articles.includes(`anexa ${anx[1]}`);
        return keep || seen++ < 3;
      })
      .join('\n');
    return text ? [{ ...b, text }] : [];
  });
  return { ...unit, blocks };
}

function trimDoc(hash, wanted) {
  const doc = src.blob(hash);
  if (wanted === '*') {
    return putBlob({ ...doc, items: doc.items.map((it) => (it.h ? { ...it, h: putBlob(src.blob(it.h)) } : it)) });
  }
  const whole = new Set(wanted.filter((w) => typeof w === 'string'));
  const cut = Object.assign({}, ...wanted.filter((w) => typeof w === 'object'));
  const items = doc.items.flatMap((it) => {
    if (it.k !== 'u' || (!whole.has(it.id) && !cut[it.id])) return [];
    const unit = it.u ?? src.blob(it.h);
    const { h, u, ...rest } = it;
    return [{ ...rest, h: putBlob(cut[it.id] ? cutArticles(unit, cut[it.id]) : unit) }];
  });
  const missing = [...whole, ...Object.keys(cut)].filter((id) => !items.some((it) => it.id === id));
  if (missing.length) console.warn(`  lipsesc din document: ${missing.join(', ')}`);
  return putBlob({ ...doc, items });
}

for (const row of q('SELECT * FROM meta').all()) insert('meta', row);
const ids = new Set();
const addAct = (act) => {
  if (!act || ids.has(act.id)) return;
  ids.add(act.id);
  insert('acts', act);
  for (const n of q('SELECT * FROM act_numbers WHERE act_id = ?').all(act.id)) insert('act_numbers', n);
  addAct(act.code_of && actById.get(act.code_of));
};
for (const slug of [...Object.keys(TEXTS), ...Object.keys(OLD_FORMS), ...NAMED]) {
  const act = actBySlug.get(slug);
  if (!act) console.warn(`${slug}: nu e în arhivă`);
  addAct(act);
}
for (const n of q("SELECT act_id FROM act_numbers WHERE kind = 'hg' AND number_norm = '291' AND year = 1992").all()) addAct(actById.get(n.act_id));
// Cine a abrogat, a respins sau a schimbat ultima oară actele de mai sus
for (const id of [...ids]) {
  for (const r of q(
    "SELECT * FROM relations WHERE to_id = ? AND ((effect = 'abroga' AND scope = 'total') OR effect IN ('ccr_admite', 'respinge'))",
  ).all(id)) addAct(actById.get(r.from_id)); // prettier-ignore
  const last = q(
    "SELECT * FROM relations WHERE to_id = ? AND confidence = 'confirmed' AND effect IN ('modifica', 'completeaza', 'republica') ORDER BY coalesce(effective_on, published_on) DESC LIMIT 1",
  ).get(id); // prettier-ignore
  if (last) addAct(actById.get(last.from_id));
}
const list = [...ids].join(',');
for (const r of q(`SELECT * FROM relations WHERE to_id IN (${list}) AND from_id IN (${list})`).all()) insert('relations', r);
for (const r of q(`SELECT * FROM publications WHERE act_id IN (${list}) AND kind = 'republicare'`).all()) insert('publications', r);

const addVersion = ({ form_id }, wanted) => {
  const v = q('SELECT * FROM versions WHERE form_id = ?').get(form_id);
  insert('versions', { ...v, doc: trimDoc(v.doc, wanted) });
  for (const r of q('SELECT * FROM version_includes WHERE form_id = ?').all(v.form_id)) insert('version_includes', r);
};
for (const [slug, wanted] of Object.entries(TEXTS)) {
  const act = actBySlug.get(slug);
  // La HG nr. 1275/2000 testul e pe textul publicat, cu anexa lipită de articole.
  const version = slug === 'hg-1275-2000' ? null : src.latestDoc(act.id).version;
  if (version) addVersion(version, wanted);
  else {
    const t = q('SELECT * FROM texts WHERE act_id = ? ORDER BY era DESC, id DESC LIMIT 1').get(act.id);
    insert('texts', { ...t, doc: trimDoc(t.doc, wanted) });
  }
}
for (const [slug, { from, units }] of Object.entries(OLD_FORMS)) {
  const id = actBySlug.get(slug).id;
  for (const v of q('SELECT * FROM versions WHERE act_id = ? AND doc IS NOT NULL AND valid_from >= ? ORDER BY seq').all(id, from)) addVersion(v, units);
}

// Actele fără text păstrează doar ziua ultimei forme (un act „abrogat” schimbat și după aceea e suspect).
for (const id of ids) {
  const v = q('SELECT * FROM versions WHERE act_id = ? AND valid_from IS NOT NULL ORDER BY valid_from DESC LIMIT 1').get(id);
  if (v) insert('versions', { ...v, doc: null });
}

meta.exec('VACUUM');
shard.exec('VACUUM');
meta.close();
shard.close();
src.close();
const size = ['current/meta.sqlite', 'blobs/000001.sqlite'].map((f) => fs.statSync(path.join(TEST_ACTE_DIR, f)).size);
console.log(`${ids.size} de acte, ${Math.round((size[0] + size[1]) / 1024)} KB în ${TEST_ACTE_DIR}`);
