'use client';

import Link from '@/components/site/Link';
import { ArrowRight } from 'lucide-react';
import { RISK } from '@/lib/risk';
import { countWord, fmt } from '@/lib/format';
import { dayDiff } from '@/lib/cdep-text';
import { shortInstitution, tipLabel, type GuvernRow } from '@/lib/guvern-shared';
import { useToday } from '@/lib/useLiveBills';
import { trackAttrs } from '@/lib/analytics';
import { Glyph } from '@/components/ui';
import { DateBadge, left } from '@/components/home/Azi';

/**
 * „La ministere, înainte de Guvern”: proiectele încă în consultare la ministere, de la termenul cel mai apropiat, cu
 * același rând ca termenele de la Senat și Cameră (ziua în stânga, ministerul, tipul, cât mai e, titlul, riscul). Pe
 * prima pagină și pe /termene; zilele rămase se refac în browser pentru ziua de azi.
 */
export default function GuvernDeadlines({ rows, builtOn, shown = 4, heading: H = 'h3' }: { rows: GuvernRow[]; builtOn: string; shown?: number; heading?: 'h2' | 'h3' }) {
  const today = useToday(builtOn);
  const open = rows.filter((r) => dayDiff(r.termen, today) >= 0);
  if (!open.length) return null;
  const list = open.length <= shown + 2 ? open : open.slice(0, shown);
  return (
    <section aria-labelledby="la-ministere" className="mt-10">
      <H id="la-ministere" className="font-display text-[1.35rem] font-semibold text-ink">
        La ministere, înainte de Guvern
      </H>
      <p className="mt-1 max-w-[60ch] text-[15px] leading-relaxed text-body">Proiecte de ordonanțe, hotărâri și ordine în consultare publică. Propunerile se trimit pe e-mail.</p>
      <ol className="mt-3 border-y border-line">
        {list.map((r) => {
          const days = dayDiff(r.termen, today);
          return (
            <li key={r.slug} className="border-t border-line first:border-t-0">
              <Link
                href={`/guvern/${r.slug}`}
                {...trackAttrs('home_azi_open', { bill_id: r.slug, from: 'guvern' })}
                className="group grid grid-cols-[52px_minmax(0,1fr)] items-start gap-x-4 py-4 sm:grid-cols-[56px_minmax(0,1fr)] sm:gap-x-5"
              >
                <DateBadge date={r.termen} days={days} />
                <span className="min-w-0">
                  <span className="block text-[13.5px] leading-[1.45] text-muted">
                    <span className="font-semibold text-ink">{shortInstitution(r.institutie)}</span>
                    {' · '}
                    <span>{tipLabel(r.tip)}</span>
                    {' · '}
                    <span className="whitespace-nowrap">{left(days)}</span>
                  </span>
                  <span className={`mt-1 block font-display text-[1.1rem] leading-snug text-ink decoration-1 underline-offset-[3px] group-hover:underline sm:text-[1.2rem] ${r.risk ? '' : 'line-clamp-3'}`}>
                    {r.risk?.plainTitle ?? r.titlu}
                  </span>
                  {r.risk ? (
                    <span className={`mt-1.5 flex items-center gap-1.5 text-[12.5px] font-semibold ${RISK[r.risk.level].text}`}>
                      <Glyph level={r.risk.level} className="h-2 w-2" />
                      {RISK[r.risk.level].label} <span className="font-normal text-muted">·</span> <span className="tabular-nums">{fmt(r.risk.score)}</span>
                    </span>
                  ) : (
                    <span className="mt-1.5 block text-[12.5px] font-semibold text-muted">Neanalizat încă</span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      <Link
        href="/guvern"
        className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
      >
        {list.length < open.length ? `Toate cele ${countWord(open.length, 'proiect', 'proiecte')} de la ministere` : 'Proiectele de la ministere'}
        <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </section>
  );
}
