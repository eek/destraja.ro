#!/usr/bin/env node
// Monitorul Oficial, Partea I → data/mo/stats.json (agregatele pentru /monitorul-oficial), data/mo/pre1990.json (actele
// de dinainte de 1990) și data/mo/legi.json (publicarea legilor în care s-au transformat proiectele noastre).
//
// Citește doar exportul bibliotecii de acte pe care îl aduce scripts/acte-links.mjs înaintea lui, în
// .cache/acte-site-export.ndjson.gz; nu cere nimic din rețea. Exportul spune până în ce zi are Monitorul întreg
// (data_date). Mai vechi de 3 zile lucrătoare: cifrele se scriu, dar pasul iese cu eroare, ca rularea să anunțe că
// biblioteca a rămas în urmă (între 25 noiembrie și 21 decembrie 2026 pasul citea un tabel vechi și ieșea cu bine).
//
//   node scripts/straja-mo.mjs
//
// Rulat zilnic de straja-daily.mjs.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { guardArgs } from './lib/args.mjs';
import { writeFileAtomic } from './lib/atomic.mjs';
import { actOfExport, aggregate, decreeIndex, lawIndex, lawOfSheet, matchBills, workdaysSince } from './lib/mo.mjs';
import { pre1990, pre1990Date } from './lib/mo-pre1990.mjs';
import { dayRo } from './lib/mo-pdf.mjs';

guardArgs(import.meta.url);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'mo');
const EXPORT_FILE = path.join(ROOT, '.cache', 'acte-site-export.ndjson.gz');
const FROM = '1990-01-01';
const MAX_WORKDAYS_OLD = 3;

const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
};

if (!fs.existsSync(EXPORT_FILE)) {
  console.error('⚠️ mo: lipsește exportul bibliotecii de acte (.cache/acte-site-export.ndjson.gz); rămân cifrele de ieri');
  process.exit(1);
}

const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });
let library = null;
const dated = [];
const undated = [];
const old = [];
for await (const line of readline.createInterface({ input: fs.createReadStream(EXPORT_FILE).pipe(zlib.createGunzip()), crlfDelay: Infinity })) {
  if (!line) continue;
  const row = JSON.parse(line);
  if (!library) {
    if (row.kind !== 'acte-site-export' || !row.data_date) throw new Error('exportul bibliotecii nu are antetul așteptat');
    library = { generation: row.generation, dataDate: row.data_date, acts: row.count, partNull: 0, unpublished: 0, undatedWithYear: 0, undatedNoYear: 0 };
    continue;
  }
  // Forme consolidate încă neverificate, nu publicări.
  if (row.flags.includes('suspect_consolidation')) continue;
  const act = actOfExport(row);
  // Și actele semnate înainte de 1990, dar publicate după: pagina le numără separat.
  if (pre1990Date(act) || (act.actDate && act.actDate < FROM)) old.push(act);
  // Buletinul Oficial, broșurile și Partea a V-a nu intră în cifrele Părții I.
  if (row.mo?.part && row.mo.part !== 'I') continue;
  // „GUVERNUL NEPUBLICAT”, „CONSILIUL DE STAT NEPUBLICAT”: acte care n-au apărut în Monitor.
  if (act.issuers.some((i) => /nepublicat/i.test(i))) {
    library.unpublished++;
    continue;
  }
  const date = act.mo?.date;
  if (date) {
    if (date < FROM || date > today) continue;
    if (!row.mo.part) library.partNull++;
    dated.push(act);
  } else if (act.year) {
    if (act.year >= 1990) library.undatedWithYear++;
    undated.push(act);
  } else library.undatedNoYear++;
}
// După data_date, zilele pot fi pe jumătate în index: nu le numărăm.
const to = library.dataDate;
const stats = aggregate(dated, { from: FROM, to, undated });

const generatedAt = new Date().toISOString();
const source = {
  name: 'Portalul Legislativ (legislatie.just.ro), Ministerul Justiției',
  note: 'Indexul portalului, nu Monitorul Oficial însuși: actele apar cu întârziere și nu orice element al unui număr e indexat. Doar Monitorul Oficial tipărit e autentic.',
};
// Cine citează actele vechi: data/mo/pre1990-citari.json (scripts/mo-pre1990-citari.py, rulat de mână).
const citari = readJson(path.join(OUT, 'pre1990-citari.json'));
const pre = { generatedAt, source: source.name, ...pre1990(old, citari, { tableGeneratedAt: library.dataDate }) };

// Legăturile cu proiectele: fișele Camerei și, pentru Senat, fișa Camerei a proiectului legat.
const bills = [];
for (const [dir, chamber] of [['cdep/proiecte', 'camera'], ['camera', 'senat']]) {
  const from = path.join(ROOT, 'data', dir);
  for (const f of fs.readdirSync(from).filter((x) => x.endsWith('.json'))) {
    const b = readJson(path.join(from, f));
    if (b?.fisa) bills.push({ slug: b.slug, chamber, law: lawOfSheet(b.fisa, b.stadiu) });
  }
}
const { matched, misses } = matchBills(bills, lawIndex(dated), { decrees: decreeIndex(dated) });
const withLaw = bills.filter((b) => b.law).length;
const laws = { generatedAt, source, samplesTo: to, billsWithLaw: withLaw, matchedCount: Object.keys(matched).length, bills: matched, misses };

// Fișierele aceleiași rulări, scrise abia după ce s-au calculat toate.
writeFileAtomic(path.join(OUT, 'stats.json'), JSON.stringify({ generatedAt, source, library, ...stats }) + '\n');
writeFileAtomic(path.join(OUT, 'legi.json'), JSON.stringify(laws, null, 1) + '\n');
writeFileAtomic(path.join(OUT, 'pre1990.json'), JSON.stringify(pre) + '\n');

console.log(`[mo] biblioteca, generația ${library.generation}, Monitorul întreg până pe ${library.dataDate}: ${JSON.stringify(library)}`);
console.log(`[mo] ${stats.totals.acts} acte din Partea I, ${FROM} … ${to}; înainte de 1990: ${pre.totals.acts} (${pre.totals.withText} cu text)`);
console.log(`[mo] proiecte devenite lege: ${withLaw}; găsite în Monitor: ${laws.matchedCount}; nepotriviri: ${misses.length}`);
for (const m of misses) console.log(`[mo]   ${m.slug} ${m.law}: ${m.reason}`);
if (workdaysSince(library.dataDate, today) > MAX_WORKDAYS_OLD) {
  console.error(`⚠️ mo: Biblioteca noastră de acte are Monitorul Oficial doar până pe ${dayRo(library.dataDate)}; cifrele și datele de publicare se opresc acolo.`);
  process.exitCode = 1;
}
