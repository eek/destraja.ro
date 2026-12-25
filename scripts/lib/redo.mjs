// Analizele făcute fără legea în vigoare pentru că sursele ei n-au răspuns în ziua aceea: rularea zilnică le reface
// primele, când legea se poate citi iar. B739/2026 a fost analizat pe 21 decembrie 2026 fără Codul fiscal, iar în coada
// analizelor învechite, ordonată după risc, un proiect cu scor 2 ar fi așteptat luni.
import fs from 'node:fs';
import path from 'node:path';
import { readByAnalysis } from './doc-schimbat.mjs';
import { billLabel } from './run-facts.mjs';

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

// Câte proiecte cu documente schimbate se refac într-o zi; restul, mâine.
const CHANGED_PER_DAY = 5;

/**
 * Ce s-a făcut dintr-un document al cărui conținut s-a schimbat la sursă se reface pe loc, înaintea celei de-a doua publicări:
 * analiza și „ce e bine și ce strică”, când s-a schimbat forma sau expunerea de motive; citirea avizului, când s-a schimbat
 * un aviz. Până pe 25 decembrie 2026 o formă schimbată aștepta la coada analizelor învechite, trei pe zi, după risc, iar un
 * aviz sau o expunere nici nu ajungeau acolo. Un proiect la care un pas n-a mers rămâne în `waiting`, pentru mâine.
 * `changed`: rândurile lui straja-documente --verifica; `run(nume, argumente)`: un pas al rulării, { ok }; `analysedAt(slug)`:
 * când a fost scrisă analiza, sau null fără analiză.
 */
export async function redoChanged({ changed, waiting: before = {}, max = CHANGED_PER_DAY, run, analysedAt }) {
  const waiting = { ...before };
  for (const c of changed.filter((x) => x.text === true)) {
    const slug = c.path.split('/')[0];
    waiting[slug] = [...new Set([...(waiting[slug] ?? []), c.path])];
  }
  const done = new Set();
  let analysed = false;
  for (const [slug, docs] of Object.entries(waiting).slice(0, max)) {
    const label = billLabel(slug);
    const ok = [];
    if (docs.some(readByAnalysis) && analysedAt(slug)) {
      const old = analysedAt(slug);
      const r = await run(`Analiză refăcută, document schimbat: ${label}`, ['scripts/straja-council.mjs', '--stale', slug]);
      // O analiză care așteaptă un model iese tot cu 0, dar fișierul rămâne cel vechi.
      const fresh = r.ok && analysedAt(slug) !== old;
      ok.push(fresh);
      if (fresh) {
        analysed = true;
        ok.push((await run(`Ce e bine și ce strică, document schimbat: ${label}`, ['scripts/straja-balance.mjs', '--force', slug])).ok);
      }
    }
    if (docs.some((d) => /ES\.pdf$/i.test(d))) ok.push((await run(`Aviz CES recitit: ${label}`, ['scripts/straja-ces.mjs', slug])).ok);
    if (docs.some((d) => /\/(?:aviz|other)_/.test(d))) ok.push((await run(`Avize recitite: ${label}`, ['scripts/straja-avize.mjs', slug, '--senat', '--yield-to=nimic'])).ok);
    if (ok.includes(false)) continue;
    done.add(slug);
    delete waiting[slug];
  }
  return { done, analysed, waiting };
}
