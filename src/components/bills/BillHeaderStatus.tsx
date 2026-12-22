import type { ReactNode } from 'react';
import { CircleCheck, History } from 'lucide-react';
import { formatDateRo } from '@/lib/format';
import { isStale, type Staleness } from '@/lib/fresh';
import { outdatedWhy } from '@/lib/law-change';
import type { BillAnalysis } from '@/lib/types';

// Rândurile de stare din antetul unui proiect (/legi/[slug] și /camera/[slug]), sub rândul cu riscul estimat, după
// titlu, fraza „ce schimbă” și butoane. Fiecare rând e un copil: prospețimea analizei
// (FreshnessStatus) și, alături, alte semnale despre proiect (StuckLine, „niciun pas din …”, src/components/camera/StuckNote.tsx, care vine primul).
export function BillHeaderStatus({ children }: { children: ReactNode }) {
  // [&>*]:mt-0: rândurile își aduc marginea lor (StuckLine are mt-3); aici distanța o dă gap.
  return <div className="mt-3 flex flex-col gap-1 text-sm leading-6 [&>*]:mt-0">{children}</div>;
}

type Analysis = Pick<BillAnalysis, 'slug' | 'updatedAt' | 'coverage'> & { baseline?: { included?: boolean; articlesShown?: number } };

/** Ce e încă din analiza anterioară, în ordinea paginii, cu ancora secțiunii. */
function staleParts(fresh: Staleness, has: { versions: boolean; balance: boolean }) {
  const parts: { label: string; href: string }[] = [];
  if (has.versions && isStale(fresh.versions)) parts.push({ label: 'comparația dintre forme', href: '#versiuni' });
  else if (has.versions && isStale(fresh.amendments)) parts.push({ label: 'legăturile amendamentelor cu schimbările', href: '#amendamente' });
  if (has.balance && isStale(fresh.balance)) parts.push({ label: 'ce e bine și ce strică', href: '#bine-rau' });
  return parts;
}

/**
 * Cât de proaspătă e analiza: ce s-a schimbat după ea, dacă avem dovada (src/lib/law-change.ts), altfel ce părți ale
 * paginii sunt din analiza anterioară (cu legături la secțiuni), altfel ziua ei și ce a citit. Nu promitem când se reface.
 */
export function FreshnessStatus({
  analysis,
  fresh,
  has,
  law: lawWords = 'legea în vigoare la acea dată',
}: {
  analysis: Analysis;
  fresh: Staleness;
  has: { versions: boolean; balance: boolean };
  /**
   * Ce text de lege a citit analiza, în fraza „cu tot textul și …”. La ordonanțe: legile de dinainte de ea, spuse doar
   * dacă baza a avut măcar un articol (după ce portalul consolidează ordonanța, forma de dinainte nu mai e acolo).
   */
  law?: string;
}) {
  const changed = outdatedWhy(analysis, fresh);
  if (changed) {
    return (
      <p className="flex items-start gap-2 font-semibold text-ink">
        <History className="mt-1 h-4 w-4 shrink-0 text-risk-amber-text" aria-hidden />
        <span>{changed}</span>
      </p>
    );
  }
  const parts = staleParts(fresh, has);
  if (parts.length) {
    return (
      <p className="flex items-start gap-2 text-body">
        <History className="mt-1 h-4 w-4 shrink-0 text-muted" aria-hidden />
        <span>
          <span className="font-semibold text-ink">Din analiza anterioară:</span>{' '}
          {parts.map((p, i) => (
            <span key={p.href}>
              {i > 0 && ' și '}
              <a href={p.href} className="text-link underline underline-offset-4">
                {p.label}
              </a>
            </span>
          ))}
        </span>
      </p>
    );
  }
  const whole = analysis.coverage?.method === 'whole-text-v1';
  const law = analysis.baseline?.included === true;
  return (
    <p className="flex items-start gap-2 text-muted">
      <CircleCheck className="mt-1 h-4 w-4 shrink-0 text-risk-green-text" aria-hidden />
      <span>
        Analizat pe {formatDateRo(analysis.updatedAt)}
        {whole ? (law ? `, cu tot textul și ${lawWords}` : ', cu tot textul') : ''}
      </span>
    </p>
  );
}
