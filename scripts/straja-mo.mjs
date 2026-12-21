#!/usr/bin/env node
// Monitorul Oficial, Partea I → data/mo/stats.json (agregatele pentru /monitorul-oficial), data/mo/legi.json (publicarea
// legilor în care s-au transformat proiectele noastre) și data/mo/pre1990.json. Sursa e exportul public al bibliotecii
// destraja.ro/acte (scripts/lib/acte-export.mjs), aceleași acte pe care le deschid paginile /acte. Până pe 22 decembrie 2026
// citea o copie făcută de mână pe 25 noiembrie, iar cifrele au stat pe loc o lună.
//
//   node scripts/straja-mo.mjs            # aduce exportul dacă s-a schimbat, scrie fișierele
//   node scripts/straja-mo.mjs --offline  # doar cu exportul din .cache
//
// Rulat zilnic de straja-daily.mjs. Fără export iese cu eroare și rămân fișierele de ieri; cu un export mai vechi de
// STALE_DAYS scrie fișierele, dar iese tot cu eroare, ca raportul zilei să spună că biblioteca n-a mai fost actualizată.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportFile, readExport, refreshExport } from './lib/acte-export.mjs';
import { writeFileAtomic } from './lib/atomic.mjs';
import { actOfExport, addDays, aggregate, daysBetween, decreeIndex, lawIndex, lawOfSheet, matchBills } from './lib/mo.mjs';
import { pre1990, pre1990Date } from './lib/mo-pre1990.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'mo');
const FROM = '1990-01-01';
const STALE_DAYS = 10;
const today = new Date().toISOString().slice(0, 10);

const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
};

const fetched = await refreshExport(ROOT, { offline: process.argv.includes('--offline') });
if (!fs.existsSync(exportFile(ROOT))) {
  console.error(`[mo] exportul bibliotecii lipsește (${fetched}). Rămân fișierele de ieri.`);
  process.exit(1);
}

const table = { generation: null, dataDate: null, rows: 0, buletinOficial: 0, before1990: 0, parteaV: 0, unpublished: 0, partNull: 0, undatedWithYear: 0, undatedNoYear: 0, future: 0, consolidations: 0 };
const byDate = new Map();
const undated = [];
const preRows = [];
for await (const row of readExport(ROOT)) {
  if (row.kind === 'acte-site-export') {
    table.generation = row.generation;
    table.dataDate = row.data_date;
    continue;
  }
  table.rows++;
  // O formă consolidată luată drept act, încă neverificată pe pagina ei: nu e o publicare.
  if (row.flags?.includes('suspect_consolidation')) {
    table.consolidations++;
    continue;
  }
  const a = actOfExport(row);
  // Și actele semnate înainte de 1990, dar publicate după: pagina le numără separat.
  if (pre1990Date(a) || (a.actDate && a.actDate < FROM)) preRows.push(a);
  const part = a.mo?.part ?? null;
  // Buletinul Oficial (înainte de 1990) și broșurile: în afara zidului, doar numărate în notă.
  if (part === 'BO' || part === 'Broșură') table.buletinOficial++;
  else if (part && part !== 'I') table.parteaV++;
  // „GUVERNUL NEPUBLICAT”, „CONSILIUL DE STAT NEPUBLICAT”: acte care n-au apărut în Monitor.
  else if (a.issuers.some((i) => /nepublicat/i.test(i))) table.unpublished++;
  else {
    if (a.mo && !part) table.partNull++;
    const d = a.mo?.date;
    if (d && d > today) table.future++;
    else if (d && d < FROM) table.before1990++;
    else if (d) byDate.set(d, [...(byDate.get(d) ?? []), a]);
    else if (a.year) {
      table.undatedWithYear++;
      undated.push(a);
    } else table.undatedNoYear++;
  }
}
const to = [...byDate.keys()].sort().at(-1);
if (!to) {
  console.error('[mo] exportul bibliotecii nu are niciun act datat. Rămân fișierele de ieri.');
  process.exit(1);
}
const days = [];
for (let d = FROM; d <= to; d = addDays(d, 1)) days.push({ date: d, status: 'ok', acts: byDate.get(d) ?? [] });
console.log(`[mo] biblioteca (${fetched}), ultima zi ${to}: ${JSON.stringify(table)}`);

const generatedAt = new Date().toISOString();
const source = {
  name: 'Portalul Legislativ (legislatie.just.ro), Ministerul Justiției',
  note: 'Indexul portalului, nu Monitorul Oficial însuși: actele apar cu întârziere și nu orice element al unui număr e indexat. Doar Monitorul Oficial tipărit e autentic.',
};
const stats = aggregate(days, { from: FROM, to, undated, quality: true });
const statsText = JSON.stringify({ generatedAt, source, mode: 'tabel', table, ...stats }) + '\n';

// Titlurile și citările vin din data/mo/pre1990-citari.json (scripts/mo-pre1990-citari.py, rulat de mână); fără el, pagina
// are doar cifrele din tabel.
const citari = readJson(path.join(OUT, 'pre1990-citari.json'));
const pre = pre1990(preRows, citari, { tableGeneratedAt: table.dataDate });
const preText = JSON.stringify({ generatedAt, source: source.name, ...pre }) + '\n';
console.log(`[mo] înainte de 1990: ${pre.totals.acts} acte (${pre.totals.withText} cu text), ${pre.cited?.top.length ?? 0} citate${citari ? '' : ' (lipsește pre1990-citari.json)'}`);

// Legăturile cu proiectele: fișele Camerei și, pentru Senat, fișa Camerei a proiectului legat.
const bills = [];
for (const [dir, chamber] of [[path.join('cdep', 'proiecte'), 'camera'], ['camera', 'senat']]) {
  const abs = path.join(ROOT, 'data', dir);
  for (const f of fs.existsSync(abs) ? fs.readdirSync(abs).filter((x) => x.endsWith('.json')) : []) {
    const b = readJson(path.join(abs, f));
    if (b?.fisa) bills.push({ slug: b.slug, chamber, law: lawOfSheet(b.fisa, b.stadiu) });
  }
}
// Legile fără dată de publicare n-au Monitor de arătat: indexul legilor folosește doar actele datate.
const allActs = days.flatMap((d) => d.acts);
const covered = new Set(stats.coverage.filter((c) => (c.acts ?? 0) > 0).map((c) => c.year));
const { matched, misses } = matchBills(bills, lawIndex(allActs), { coveredYear: (y) => covered.has(y), decrees: decreeIndex(allActs) });
const withLaw = bills.filter((b) => b.law).length;
const legiText = JSON.stringify({ generatedAt, source, samplesTo: to, billsWithLaw: withLaw, matchedCount: Object.keys(matched).length, bills: matched, misses }, null, 1) + '\n';
// Fișierele din aceeași rulare, scrise abia după ce s-au calculat toate.
writeFileAtomic(path.join(OUT, 'stats.json'), statsText);
writeFileAtomic(path.join(OUT, 'legi.json'), legiText);
writeFileAtomic(path.join(OUT, 'pre1990.json'), preText);
console.log(`[mo] proiecte devenite lege: ${withLaw}; găsite în Monitor: ${Object.keys(matched).length}; nepotriviri: ${misses.length}`);
for (const m of misses) console.log(`[mo]   ${m.slug} ${m.law}: ${m.reason}`);
const age = table.dataDate ? daysBetween(table.dataDate, today) : null;
if (age == null || age > STALE_DAYS) {
  console.error(`[mo] biblioteca de acte are date până pe ${table.dataDate ?? 'o zi necunoscută'} (${age ?? '?'} zile): trebuie o generație nouă.`);
  process.exit(1);
}
