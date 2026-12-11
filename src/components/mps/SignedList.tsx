'use client';

import { useId, useState } from 'react';
import type { MpListsFile, SignedItem } from '@/lib/liste';
import { useMoreRows } from '@/lib/useLazyList';
import { countWord } from '@/lib/format';
import { RiskChip, panel } from '@/components/ui';
import MoreButton from './MoreButton';
import SignedFilters, { type Analysis, type Counts, type Outcome } from './SignedFilters';
import { CURRENT_LEG, legLabel } from '../../../scripts/lib/semnaturi.mjs';

const dayFmt = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const day = (iso: string) => dayFmt.format(new Date(`${iso}T00:00:00Z`));
const pickSigned = (f: MpListsFile) => f.semnate;

/**
 * Lista „Toate proiectele semnate”, pe ani, cele mai noi întâi. Primele rânduri sunt în pagină; restul vin din
 * /parlamentari/<slug>/liste.json la „Arată toate” sau la primul filtru ales (filtrele cuprind toată lista).
 */
export default function SignedList({
  first,
  total,
  years,
  counts,
  src,
}: {
  first: SignedItem[];
  total: number;
  /** Câte proiecte are fiecare an, în toată lista, cel mai nou întâi. */
  years: [string, number][];
  counts: Counts;
  src: string;
}) {
  const id = useId();
  const [analysis, setAnalysis] = useState<Analysis>('all');
  const [outcome, setOutcome] = useState<Outcome>('all');
  const more = useMoreRows(src, id, pickSigned);
  const partial = total > first.length;
  const filtering = analysis !== 'all' || outcome !== 'all';
  // Un filtru caută în toată lista, deci cere și restul ei.
  const filter = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    if (partial && more.list.status === 'idle') more.list.load();
  };

  const all = more.rest ? [...first, ...more.rest] : first;
  const shown = filtering
    ? all.filter((r) => (analysis === 'all' || (analysis === 'yes') === r.analysed) && (outcome === 'all' || r.outcome === outcome))
    : more.expanded
      ? all
      : first;
  const firstNew = !filtering && more.expanded ? more.rest?.[0] : undefined;
  const totals = new Map(years);
  const groups: { year: string; rows: SignedItem[] }[] = [];
  for (const r of shown) {
    const year = r.registered.slice(0, 4);
    const g = groups.at(-1);
    if (g?.year === year) g.rows.push(r);
    else groups.push({ year, rows: [r] });
  }
  const settled = !partial || more.list.status === 'ready';

  return (
    <>
      <SignedFilters counts={counts} analysis={analysis} outcome={outcome} onAnalysis={filter(setAnalysis)} onOutcome={filter(setOutcome)} />

      <div id={id} className="mt-6 space-y-8">
        {groups.map(({ year, rows }, i) => (
          <section key={year} aria-labelledby={`semnate-${year}`} className={i > 0 ? 'deferred' : undefined}>
            <h4 id={`semnate-${year}`} className="mb-3 flex items-baseline justify-between gap-3">
              <span className="text-base font-semibold tabular-nums text-ink">{year}</span>
              <span className="text-xs tabular-nums text-muted">{countWord(filtering ? rows.length : (totals.get(year) ?? rows.length), 'proiect', 'proiecte')}</span>
            </h4>
            <ul className={`${panel} divide-y divide-line overflow-hidden`}>
              {rows.map((r) => (
                <Row key={r.href} r={r} firstNew={r === firstNew} />
              ))}
            </ul>
          </section>
        ))}
        {filtering && settled && !shown.length && (
          <p className="rounded-2xl border border-dashed border-line-strong px-6 py-10 text-center text-sm text-muted">
            Niciun proiect semnat nu se potrivește filtrelor.
          </p>
        )}
      </div>

      {partial && (
        <MoreButton
          controls={id}
          label={`Arată toate cele ${countWord(total, 'proiect', 'proiecte')}`}
          expanded={more.expanded}
          status={more.list.status}
          hideButton={filtering}
          button={more.button}
          onToggle={more.toggle}
          onRetry={more.retry}
          onWarm={more.list.warm}
        />
      )}
    </>
  );
}

function Row({ r, firstNew }: { r: SignedItem; firstNew: boolean }) {
  // <a>, nu <Link>: sute de rânduri ar preîncărca fiecare pagina lor când ajung pe ecran.
  return (
    <li data-a={r.analysed ? 'yes' : 'no'} data-first-new={firstNew || undefined}>
      <a href={r.href} className="signed-row">
        <span className="signed-id">{r.id}</span>
        <span className="signed-stage">
          <b>{r.stage}</b>
          {r.stageDate && <span className="tabular-nums">{day(r.stageDate)}</span>}
        </span>
        <span className="signed-title">{r.title}</span>
        <span className="signed-meta">
          {r.risk ? <RiskChip level={r.risk.level} score={r.risk.score} /> : <span>fără analiză</span>}
          {r.textChange && (
            <span className={`font-semibold ${r.textChange.direction === 'mai_putin_riscant' ? 'text-risk-green-text' : 'text-risk-red-text'}`}>
              {r.textChange.direction === 'mai_putin_riscant' ? '↘ mai puțin riscant' : '↗ mai riscant'} după {r.textChange.after === 'senat' ? 'Senat' : 'Cameră'}
            </span>
          )}
          {r.leg < CURRENT_LEG && <span>· semnat în mandatul {legLabel(r.leg)}</span>}
        </span>
      </a>
    </li>
  );
}
