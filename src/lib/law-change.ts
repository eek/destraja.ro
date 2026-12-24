import fs from 'node:fs';
import path from 'node:path';
import type { BillAnalysis } from './types';
import type { Staleness } from './fresh';
import { formatDateRo } from './format';

/**
 * Ce s-a schimbat de la analiză încoace, spus cititorului doar când avem dovada. Până pe 22 decembrie 2026 pagina scria
 * „Analiza se reface: legea modificată sau textul proiectului s-au schimbat” la 496 de analize; la 467 dintre ele niciun
 * articol atins de proiect nu avea o modificare mai nouă, iar rularea zilnică reface trei pe zi.
 */

type Act = { reference?: string; articles?: { label?: string; notes?: string[] }[] };
type BaselineFile = { form?: string; acts?: Act[] };

/**
 * Ultima modificare de după `since` (AAAA-LL-ZZ) a unui articol din listă, din notele Portalului Legislativ: „(la
 * 11-12-2026, Articolul 469 … a fost completat de Punctul 10., Articolul I din ORDONANȚA DE URGENȚĂ nr. 52 …)”.
 */
export function latestChange(acts: Act[], since: string): { act: string; article: string; date: string } | null {
  let last: { act: string; article: string; date: string } | null = null;
  for (const act of acts)
    for (const art of act.articles ?? [])
      for (const note of art.notes ?? []) {
        const m = note.match(/^\(la (\d{2})-(\d{2})-(\d{4})/);
        const date = m && `${m[3]}-${m[2]}-${m[1]}`;
        if (!date || date <= since || (last && date <= last.date)) continue;
        last = {
          // „Legea nr. nr. 227/2015”, „Legea nr.161/2003”: cum le-a citit scriptul din textul proiectului.
          act: (act.reference ?? '').replace(/(?:nr\.\s*)+/, 'nr. ').trim(),
          article: (art.label ?? '').replace(/^Articolul\s+/, 'art. '),
          date,
        };
      }
  return last;
}

function baselineActs(slug: string, form: string | undefined): Act[] {
  const dir = path.join(process.cwd(), 'data', 'baseline');
  // Aceleași două locuri ca în scripts/lib/fresh.mjs: baza principală, apoi cea a formei.
  for (const file of [path.join(dir, `${slug}.json`), path.join(dir, 'versions', slug, `${form}.json`)]) {
    if (!fs.existsSync(file)) continue;
    const b = JSON.parse(fs.readFileSync(file, 'utf8')) as BaselineFile;
    if (!form || b.form === form) return b.acts ?? [];
  }
  return [];
}

/** Texte corectate de noi: actul e același, doar copia noastră pierduse o parte din el. */
const CORRECTED: Record<string, string> = {
  // Textul dintre „<” și următorul „>” a căzut la citirea paginii; la fel în pagina 316685 a Portalului Legislativ.
  'oug-47-2026': 'pe o copie incompletă a ordonanței: lipsea o parte din pct. 5^1 lit. b). Textul e acum întreg.',
};

/** Propoziția pentru o analiză depășită, sau null când nu știm nimic schimbat. */
export function outdatedWhy(analysis: Pick<BillAnalysis, 'slug' | 'updatedAt' | 'coverage'>, fresh: Staleness): string | null {
  const reasons = fresh.analysis ?? [];
  const day = formatDateRo(analysis.updatedAt);
  if (reasons.includes('text') && CORRECTED[analysis.slug]) return `Analiza din ${day} s-a făcut ${CORRECTED[analysis.slug]}`;
  if (reasons.includes('text')) return `Textul proiectului s-a schimbat după analiza noastră din ${day}.`;
  // Analizată fără articolele legii pe care o modifică, pentru că portalul n-a răspuns atunci; de când le avem, se reface.
  if (reasons.includes('fără-lege')) return `Analiza din ${day} s-a făcut fără articolele în vigoare ale legii modificate; le avem acum și o refacem.`;
  if (!reasons.includes('legea-în-vigoare')) return null;
  const c = latestChange(baselineActs(analysis.slug, analysis.coverage?.form), analysis.updatedAt.slice(0, 10));
  return c && `${c.act} (${c.article}) s-a schimbat pe ${formatDateRo(c.date)}, după analiza noastră din ${day}.`;
}
