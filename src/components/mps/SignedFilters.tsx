'use client';

import { FilterChip } from '@/components/bills/RiskFilter';

export type Analysis = 'all' | 'yes' | 'no';
export type Outcome = 'all' | 'dezbatere' | 'adoptat' | 'oprit';
export type Counts = Record<Exclude<Analysis, 'all'> | Exclude<Outcome, 'all'>, number> & { all: number };

// Pe telefon, fiecare grup pe un singur rând care se derulează lateral (ca segmentele de pe site); de la 640px, rânduri.
const ROW = 'no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 [&>button]:shrink-0 [&>button]:whitespace-nowrap sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0';

const OUTCOMES: { key: Exclude<Outcome, 'all'>; label: string }[] = [
  { key: 'dezbatere', label: 'În dezbatere' },
  { key: 'adoptat', label: 'Adoptate' },
  { key: 'oprit', label: 'Respinse sau oprite' },
];

/**
 * Filtrele listei de proiecte semnate (SignedList): după analiză și după stadiu. Cifrele numără toată lista, nu doar
 * rândurile din pagină; cu un filtru ales, SignedList încarcă restul listei, ca potrivirile să fie toate.
 */
export default function SignedFilters({
  counts,
  analysis,
  outcome,
  onAnalysis,
  onOutcome,
}: {
  counts: Counts;
  analysis: Analysis;
  outcome: Outcome;
  onAnalysis: (a: Analysis) => void;
  onOutcome: (o: Outcome) => void;
}) {
  return (
    <div className="mt-5 flex flex-col gap-2.5">
      <div role="group" aria-label="Filtrează după analiză" className={ROW}>
        <FilterChip on={analysis === 'all'} onClick={() => onAnalysis('all')} count={counts.all}>
          Toate
        </FilterChip>
        <FilterChip on={analysis === 'yes'} onClick={() => onAnalysis(analysis === 'yes' ? 'all' : 'yes')} count={counts.yes}>
          Cu analiză
        </FilterChip>
        <FilterChip on={analysis === 'no'} onClick={() => onAnalysis(analysis === 'no' ? 'all' : 'no')} count={counts.no}>
          Fără analiză
        </FilterChip>
      </div>
      <div role="group" aria-label="Filtrează după stadiu" className={ROW}>
        {OUTCOMES.filter((o) => counts[o.key] > 0).map((o) => (
          <FilterChip key={o.key} on={outcome === o.key} onClick={() => onOutcome(outcome === o.key ? 'all' : o.key)} count={counts[o.key]}>
            {o.label}
          </FilterChip>
        ))}
      </div>
    </div>
  );
}
