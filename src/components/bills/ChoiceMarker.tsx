import type { VoteChoice } from '@/lib/types';

// Varianta propusă de Gemini (design/voturi), aleasă pe 5 noiembrie 2026. Votul are doar tonuri de bleumarin și ardezie,
// cu forme diferite (pătrat plin, cerc, linie, punct) și mereu cu etichetă: roșul, galbenul și verdele înseamnă riscul
// proiectului, iar albastrul și violetul, coalițiile. Comun paginii (BillVotes) și listei nominale încărcate la cerere
// (NominalList).
export default function ChoiceMarker({ choice }: { choice: VoteChoice }) {
  if (choice === 'pentru') {
    return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-[2px] bg-brand" aria-hidden />;
  }
  if (choice === 'contra') {
    return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-brand/45" aria-hidden />;
  }
  if (choice === 'abtinere') {
    return <span className="inline-block h-1.5 w-3 shrink-0 rounded-full bg-faint" aria-hidden />;
  }
  if (choice === 'nu a votat') {
    return <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-line-strong" aria-hidden />;
  }
  return <span className="inline-block h-2 w-2 shrink-0 rounded-[2px] bg-line" aria-hidden />;
}
