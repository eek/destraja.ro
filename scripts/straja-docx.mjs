#!/usr/bin/env node
// Memoriile Word gata făcute, câte unul pentru fiecare proiect de la Senat cu analiză (public/docs). Documentul e cel din
// src/lib/memoriu.ts, același pe care îl face și browserul când cititorul își pune numele sau schimbă textele.
//
//   node scripts/straja-docx.mjs              toate
//   node scripts/straja-docx.mjs b731-2026 …  doar acele proiecte
import fs from 'node:fs/promises';
import { register } from 'node:module';
import path from 'node:path';
import { Packer } from 'docx';
import { DOCX_VERSION, docxDigest } from './lib/fresh.mjs';

// memoriu.ts importă fără extensii, ca restul site-ului: ts-resolve le găsește.
register('./lib/ts-resolve.mjs', import.meta.url);
const { buildMemo } = await import('../src/lib/memoriu.ts');

const ROOT = process.cwd();
const ANALYSES_DIR = path.join(ROOT, 'data', 'analyses');
const BILLS_FILE = path.join(ROOT, 'data', 'senat-bills.json');
const OUT_DIR = path.join(ROOT, 'public', 'docs');
// Din ce analiză e făcut fiecare memoriu (scripts/lib/fresh.mjs): un memoriu al altei analize e învechit, se reface
// în rularea zilnică, iar până atunci pagina nu-l oferă.
const BASIS_FILE = path.join(ROOT, 'data', 'docs-basis.json');

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const billsRaw = JSON.parse(await fs.readFile(BILLS_FILE, 'utf8'));
  const all = Array.isArray(billsRaw) ? billsRaw : billsRaw.bills;
  // Cu argumente (slug-uri) regenerăm doar acele proiecte; fără, pe toate.
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const bills = only.length ? all.filter((b) => only.includes(b.slug)) : all;
  let count = 0;
  const basis = JSON.parse(await fs.readFile(BASIS_FILE, 'utf8').catch(() => '{}'));

  for (const bill of bills) {
    const analysisPath = path.join(ANALYSES_DIR, `${bill.slug}.json`);
    let analysis;
    try {
      analysis = JSON.parse(await fs.readFile(analysisPath, 'utf8'));
    } catch {
      console.warn(`⚠️ ${bill.id} nu are încă analiză; sar peste .docx`);
      continue;
    }
    const buf = await Packer.toBuffer(buildMemo({ bill, analysis, form: analysis.consensus.senatForm }));
    const fileName = `Punct_de_vedere_${bill.slug.toUpperCase()}.docx`;
    await fs.writeFile(path.join(OUT_DIR, fileName), buf);
    basis[bill.slug] = { analysis: docxDigest(bill, analysis), prompt: DOCX_VERSION, at: new Date().toISOString() };
    count++;
  }
  const sorted = Object.fromEntries(Object.entries(basis).sort(([a], [b]) => a.localeCompare(b, 'ro', { numeric: true })));
  await fs.writeFile(BASIS_FILE, `${JSON.stringify(sorted, null, 1)}\n`);

  console.log(`✅ Generat ${count} fișiere Word (.docx) în ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
