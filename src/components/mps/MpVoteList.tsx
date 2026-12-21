'use client';

import { useId } from 'react';
import Link from 'next/link';
import type { VoteChoice } from '@/lib/types';
import type { MpListsFile, MpVoteItem } from '@/lib/liste';
import { useMoreRows } from '@/lib/useLazyList';
import { voteLabel } from '@/lib/vote-text';
import { shortDate } from '@/lib/cdep-text';
import { countWord } from '@/lib/format';
import { RiskChip, panel } from '@/components/ui';
import MoreButton from './MoreButton';

// Aceleași culori ca în „Cum s-a votat” de pe pagina proiectului; textul spune votul, culoarea doar îl repetă.
const DOT: Record<VoteChoice, string> = {
  pentru: 'bg-brand',
  contra: 'bg-cross',
  abtinere: 'bg-faint',
  'nu a votat': 'bg-line-strong',
  'fără vot': 'bg-line',
};
const pickVotes = (f: MpListsFile) => f.voturi;

function Row({ v, firstNew }: { v: MpVoteItem; firstNew: boolean }) {
  return (
    <li data-first-new={firstNew || undefined}>
      {/* Fără preîncărcare: sute de rânduri ar cere fiecare pagina proiectului lor când ajung pe ecran. */}
      <Link
        href={v.href}
        prefetch={false}
        className="group grid gap-x-4 gap-y-1 px-4 py-3.5 transition-colors hover:bg-sunken/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus sm:grid-cols-[5.5rem_minmax(0,1fr)_11rem] sm:items-baseline sm:px-6"
      >
        <span className="text-xs tabular-nums text-muted">
          {shortDate(v.date)} {v.date.slice(0, 4)}
        </span>
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="font-semibold tabular-nums text-ink">{v.billNumber}</span>
            {v.risk && <RiskChip level={v.risk.level} score={v.risk.score} />}
          </span>
          <span className="mt-1 line-clamp-2 block text-[15px] font-semibold leading-6 text-ink group-hover:underline group-hover:underline-offset-4">{v.title}</span>
        </span>
        <span className="flex flex-wrap items-center gap-x-3 text-sm sm:flex-col sm:items-end">
          <span className="flex items-center gap-2 font-semibold text-ink">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[v.vote]}`} aria-hidden />
            {voteLabel(v.vote, v.question)}
          </span>
          <span className="text-xs text-muted">{v.outcome}</span>
        </span>
      </Link>
    </li>
  );
}

/**
 * Voturile parlamentarului: primele în pagină, restul din /parlamentari/<slug>/liste.json la „Arată toate”, adăugate la
 * capătul aceleiași liste.
 */
export default function MpVoteList({ first, total, src }: { first: MpVoteItem[]; total: number; src: string }) {
  const id = useId();
  const more = useMoreRows(src, id, pickVotes);
  const rows = more.expanded && more.rest ? [...first, ...more.rest] : first;
  return (
    <>
      <ul id={id} className={`${panel} divide-y divide-line overflow-hidden`}>
        {rows.map((v, i) => (
          <Row key={i} v={v} firstNew={i === first.length} />
        ))}
      </ul>
      {total > first.length && (
        <MoreButton
          controls={id}
          label={`Arată toate cele ${countWord(total, 'vot', 'voturi')}`}
          expanded={more.expanded}
          status={more.list.status}
          button={more.button}
          onToggle={more.toggle}
          onRetry={more.retry}
          onWarm={more.list.warm}
        />
      )}
    </>
  );
}
