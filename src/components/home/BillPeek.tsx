'use client';

import Link from '@/components/site/Link';
import { ArrowRight, Clock } from 'lucide-react';
import { deadlineInfo, daysUntil, DEADLINE_TONE } from '@/lib/format';
import { RiskChip } from '@/components/ui';
import { trackAttrs } from '@/lib/analytics';
import type { HomeSenItem } from './types';

/** Fișa proiectului ales pe avizier: riscul, titlul pe înțeles, termenul și drumul spre analiză. */
export default function BillPeek({ bill, today }: { bill: HomeSenItem; today: string }) {
  const dl = deadlineInfo(daysUntil(bill.deadline, today));
  return (
    <div className="mt-4 border-t border-line pt-4" aria-live="polite">
      <div className="flex items-center justify-between gap-2">
        <RiskChip level={bill.level} score={bill.score} />
        <span className="text-xs tabular-nums text-muted">{bill.numar}</span>
      </div>
      <p className="font-display mt-2.5 line-clamp-2 min-h-[2.6em] text-lg leading-snug text-ink">{bill.title}</p>
      <div className="mt-3 flex items-center justify-between gap-3 text-xs">
        <span className={`inline-flex items-center gap-1.5 font-semibold ${DEADLINE_TONE[dl.tone]}`}>
          <Clock className="h-3.5 w-3.5" aria-hidden />
          {dl.label}
        </span>
        <Link
          href={`/legi/${bill.slug}`}
          {...trackAttrs('bill_open', { bill_id: bill.numar, source: 'sat' })}
          className="inline-flex items-center gap-1 text-sm font-semibold text-link hover:underline underline-offset-4"
        >
          {bill.level === 'red' ? 'Vezi și obiectează' : 'Vezi și spune-ți părerea'}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
