// Analizele făcute fără legea în vigoare pentru că sursele ei n-au răspuns în ziua aceea: rularea zilnică le reface
// primele, când legea se poate citi iar. B739/2026 a fost analizat pe 21 decembrie 2026 fără Codul fiscal, iar în coada
// analizelor învechite, ordonată după risc, un proiect cu scor 2 ar fi așteptat luni.
import fs from 'node:fs';
import path from 'node:path';

/**
 * Slug-urile acestor analize, după câmpul `baseline` scris de baselineForAnalysis() (lib/baseline.mjs): întâi proiectele
 * de la Senat, apoi cele mai vechi. O analiză refăcută tot fără lege primește ziua de azi și trece la coadă. Proiectele din
 * Parlament intră abia când pasul „Textul în vigoare” a adus legea (data/baseline/<slug>.json): altfel n-ar avea ce să se
 * schimbe. Ordonanțele și proiectele ministerelor își iau legea chiar la analiză.
 */
export function analysesWithoutLaw(dataDir) {
  const dir = path.join(dataDir, 'analyses');
  const found = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    // Sunt aproape 3.000 de fișiere: doar cele cu textul căutat se citesc ca JSON.
    if (!/nu a (?:răspuns|putut fi citit)/.test(text)) continue;
    let a;
    try {
      a = JSON.parse(text);
    } catch {
      continue; // stricat: îl pune la loc poarta datelor (lib/publish-gate.mjs)
    }
    if (a.baseline?.included === false && /^(?:legislatie\.just\.ro nu a răspuns|textul în vigoare nu a putut fi citit)/.test(a.baseline.reason ?? '')) found.push({ slug: f.slice(0, -5), at: a.updatedAt ?? '' });
  }
  const senate = (x) => /^b\d/.test(x.slug);
  const lawIsHere = (x) => !/^(b\d|plx-)/.test(x.slug) || fs.existsSync(path.join(dataDir, 'baseline', `${x.slug}.json`));
  return found.filter(lawIsHere).sort((a, b) => Number(senate(b)) - Number(senate(a)) || a.at.localeCompare(b.at)).map((x) => x.slug);
}
