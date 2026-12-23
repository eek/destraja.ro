// Ziua în care a fost depus un proiect. La cele trecute întâi pe la Senat, fișa Camerei spune când au ajuns la a doua
// cameră, uneori la un an după depunere: Pl-x 176/2024 e din 28 noiembrie 2023, înainte ca legea pe care o schimbă să fie
// abrogată, iar noi îl arătam ca greșit de la început. Ziua lor o luăm din fișa Senatului și o ținem în registrul
// audits/depuneri.json.

import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { DATA_DIR, TRIMITERI_AUDIT_DIR } from './paths.mjs';

register('../lib/ts-resolve.mjs', import.meta.url);

const FILE = path.join(TRIMITERI_AUDIT_DIR, 'depuneri.json');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const isoDays = (text) => [...String(text ?? '').matchAll(/(\d{2})[.-](\d{2})[.-](\d{4})/g)].map(([, d, m, y]) => `${y}-${m}-${d}`);

export const readFilings = (file = FILE) => (fs.existsSync(file) ? readJson(file).items : {});

/** Din fișa Camerei: { on } dacă proiectul a pornit de aici, { senat: ['L403', '2024'] } dacă a trecut întâi pe la Senat. */
export function cameraFiling(sheet) {
  const f = sheet?.fisa;
  if (!f) return {};
  const steps = f.timeline ?? [];
  const fromHere = steps.some((t) => /[îi]naintat la Senat/i.test(t?.actiune ?? ''));
  const senat = String(f.numarSenat ?? '').match(/L\s*(\d+)\/(?:\d{2}\.\d{2}\.)?(\d{4})/);
  if (f.numarSenat && !fromHere) return senat ? { senat: [`L${senat[1]}`, senat[2]] } : {};
  const days = [...steps.flatMap((t) => isoDays(t?.data)), ...isoDays(f.bpi), sheet.inregistrat].filter(Boolean).sort();
  return days.length ? { on: days[0] } : {};
}

const sheetOf = (slug, dataDir) => {
  const file = path.join(dataDir, 'cdep/proiecte', `${slug}.json`);
  return fs.existsSync(file) ? readJson(file) : null;
};

/** Ziua depunerii unui proiect din `bill` (rândul din bill-lint), sau null dacă n-o știm sigur. */
export function filedOn(bill, { items = readFilings(), dataDir = DATA_DIR } = {}) {
  if (items[bill.slug]) return items[bill.slug].on;
  if (bill.chamber !== 'camera') return bill.registered ?? null;
  return cameraFiling(sheetOf(bill.slug, dataDir)).on ?? null;
}

/**
 * Ziua din fișa Senatului: cea mai veche din „Derularea procedurii”. Dacă fișa are numărul de la Cameră,
 * trebuie să fie al proiectului: L48 din decembrie 2021 e L48/2022, iar cu anul greșit ajungi la altă lege.
 */
export function senateFiling(sheet, slug) {
  const [, n, year] = slug.match(/^plx-(\d+)-(\d{4})$/) ?? [];
  if (!n || !sheet?.timeline?.length || (sheet.cdepNr && !sheet.cdepNr.endsWith(` ${n}/${year}`))) return null;
  return sheet.timeline.map((t) => t.date).sort()[0];
}

/** Adaugă în registru proiectele `bills` care n-au încă o zi sigură. O fișă care nu se poate citi rămâne pe data viitoare. */
export async function refreshFilings(bills, { max = 15, log = console.log, file = FILE, dataDir = DATA_DIR } = {}) {
  const reg = fs.existsSync(file) ? readJson(file) : { items: {} };
  const missing = [...new Map(bills.map((b) => [b.slug, b])).values()].filter((b) => !filedOn(b, { items: reg.items, dataDir }));
  if (!missing.length) return 0;
  const { fetchSenat, senatSheetUrl } = await import('../lib/senat-votes.mjs');
  const { parseSenatSheet } = await import('../lib/oug-senat.mjs');
  let added = 0;
  for (const { slug } of missing.slice(0, max)) {
    const { senat } = cameraFiling(sheetOf(slug, dataDir));
    if (!senat) continue;
    try {
      const url = senatSheetUrl(...senat);
      const on = senateFiling(parseSenatSheet(await fetchSenat(url)), slug);
      if (!on) {
        log(`trimiteri: fișa ${senat.join('/')} de la Senat nu e a proiectului ${slug}; ziua depunerii rămâne necunoscută`);
        continue;
      }
      reg.items[slug] = { on, senat: senat.join('/'), url };
      added++;
    } catch (err) {
      log(`trimiteri: n-am putut citi ziua depunerii pentru ${slug} (${err.message}); încerc din nou la rularea următoare`);
    }
  }
  if (added) fs.writeFileSync(file, `${JSON.stringify({ ...reg, items: Object.fromEntries(Object.entries(reg.items).sort()) }, null, 2)}\n`);
  return added;
}
