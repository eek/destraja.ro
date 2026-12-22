import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Ultimul rând din capul unui proiect: titlul oficial, ce scrie pe fișă, inițiatorii și partidele lor, strânse sub o
 * singură linie, ca să nu împingă „Ce e bine și ce strică” sub prima vedere. Ce trebuie văzut fără clic (termenul,
 * riscul, prospețimea analizei, semnalele) rămâne deasupra, deschis.
 */
export default function HeaderDetails({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details id="titlu-initiatori" className="group mt-5 scroll-mt-20 border-t border-line pt-1">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-semibold text-link [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDown className="chevron h-4 w-4 shrink-0 text-muted" aria-hidden />
      </summary>
      <div className="pb-1">{children}</div>
    </details>
  );
}
