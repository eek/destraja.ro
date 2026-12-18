'use client';

import { useEffect, useMemo, useState } from 'react';
import { countWord } from '@/lib/format';
import { DEADLINE_TEXT, type AziDeadlineKind, type AziItem } from '@/lib/azi';
import { openDeadlines } from '@/lib/termene';
import { useToday } from '@/lib/useLiveBills';
import { segCls } from '@/components/ui';
import { DeadlineRow } from './Azi';
import HowToAct from './HowToAct';
import GuvernDeadlines from '@/components/guvern/GuvernDeadlines';
import type { GuvernRow } from '@/lib/guvern-shared';

type Filter = 'toate' | AziDeadlineKind;

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'toate', label: 'Toate' },
  { key: 'consultare-senat', label: 'Consultare la Senat' },
  { key: 'consultare-camera', label: 'Consultare la Cameră' },
  { key: 'amendamente', label: 'Amendamente la Cameră' },
];
const isFilter = (v: string | null): v is Filter => FILTERS.some((f) => f.key === v);

/** /termene: lista întreagă, cu un filtru după felul termenului (ținut în adresă, `?fel=`, ca să poată fi trimis). */
export default function TermeneClient({ items, guvern, builtOn }: { items: AziItem[]; guvern: GuvernRow[]; builtOn: string }) {
  const today = useToday(builtOn);
  const all = useMemo(() => openDeadlines(items, today), [items, today]);
  const [filter, setFilter] = useState<Filter>('toate');

  useEffect(() => {
    const fel = new URLSearchParams(location.search).get('fel');
    if (isFilter(fel)) setFilter(fel);
  }, []);
  const choose = (f: Filter) => {
    setFilter(f);
    const url = new URL(location.href);
    if (f === 'toate') url.searchParams.delete('fel');
    else url.searchParams.set('fel', f);
    history.replaceState(null, '', url);
  };

  const shown = filter === 'toate' ? all : all.filter((d) => d.kind === filter);
  return (
    <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] lg:items-start lg:gap-14">
      {/* min-w-0: fără el, banda de filtre (care nu se rupe pe rânduri) lățește coloana peste ecranul telefonului. */}
      <div className="min-w-0">
        <div role="group" aria-label="Ce fel de termen" className="no-scrollbar -mx-4 flex overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <div className="flex gap-1 rounded-lg bg-sunken p-1">
            {FILTERS.map((f) => {
              const n = f.key === 'toate' ? all.length : all.filter((d) => d.kind === f.key).length;
              return (
                <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => choose(f.key)} disabled={!n} className={`${segCls(filter === f.key)} min-h-9 disabled:opacity-40`}>
                  {f.label}
                  <span className="font-normal tabular-nums">{n}</span>
                </button>
              );
            })}
          </div>
        </div>
        <p aria-live="polite" className="mt-5 text-sm text-muted">
          {filter === 'toate' ? countWord(shown.length, 'termen deschis', 'termene deschise') : `${DEADLINE_TEXT[filter]}: ${countWord(shown.length, 'termen deschis', 'termene deschise')}`}
        </p>
        {shown.length > 0 ? (
          <ol className="mt-2 border-y border-line">
            {shown.map((d) => (
              <DeadlineRow key={d.key} d={d} from="pagina-termene" />
            ))}
          </ol>
        ) : (
          <p className="mt-3 rounded-2xl border border-dashed border-line-strong px-5 py-6 text-[15px] leading-7 text-body">
            Niciun termen deschis acum. Lista se actualizează în fiecare zi lucrătoare.
          </p>
        )}
        <GuvernDeadlines rows={guvern} builtOn={builtOn} shown={Infinity} heading="h2" />
      </div>
      <HowToAct className="lg:sticky lg:top-24" />
    </div>
  );
}
