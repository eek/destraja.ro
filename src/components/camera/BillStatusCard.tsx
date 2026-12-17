import type { ReactNode } from 'react';
import { CalendarClock, ChevronDown, CircleAlert, Info } from 'lucide-react';
import type { BillStatus } from '@/lib/bill-status';
import { dayDiff } from '@/lib/cdep-text';
import { formatDateRo } from '@/lib/format';
import LiveDayCount from './LiveDayCount';
import { panel } from '@/components/ui';
import type { Stillness } from '@/lib/uitate';
import { StuckBand } from './StuckNote';
import Linked from '@/components/links/Linked';

const KIND = { procedural: 'termen de procedură', programat: 'programat, se poate schimba' } as const;

/**
 * „Unde e acum”: stadiul dovedit de fișa Camerei, ultimul pas cu data, ce urmează și termenele, fiecare cu felul lui.
 * Nu promite când va fi adoptat proiectul: pentru asta nu există, de regulă, o dată. Un proiect care stă pe loc de peste
 * șase luni (`still`) primește banda „Niciun pas procedural din …”, cu termenul trecut și data verificării fișei în ea.
 * `route` (pașii de la depunere la Monitorul Oficial) stă strâns sub „Tot drumul proiectului” (#traseu): cardul ține locul
 * fostei secțiuni „Unde este proiectul” și stă alături de „Ce s-a mai întâmplat”, deci nu-și pune singur marginea de sus.
 */
export default function BillStatusCard({
  status,
  readAt,
  builtOn,
  still = null,
  slug = null,
  route = null,
  className = '',
}: {
  status: BillStatus;
  readAt: string;
  builtOn: string;
  still?: Stillness | null;
  /** Proiectul paginii: actele și proiectele pomenite în stadiu devin legături, afară de el însuși. */
  slug?: string | null;
  route?: ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby="unde-e-acum" className={`${panel} p-6 ${className}`}>
      <p id="unde-e-acum" className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
        Unde e acum
      </p>
      <h2 className="mt-2 text-xl font-semibold leading-7 text-ink">
        <Linked text={status.title} slug={slug} />
      </h2>
      {status.role && <p className="mt-1 text-sm text-muted">{status.role}</p>}
      {status.detail && (
        <p className="mt-1.5 text-[15px] leading-7 text-body">
          <Linked text={status.detail} slug={slug} />
        </p>
      )}
      {status.nextLabel && status.next && (
        <p className="mt-4 text-[15px] leading-7 text-body">
          <span className="font-semibold text-ink">{status.nextLabel}: </span>
          <Linked text={status.next} slug={slug} />
        </p>
      )}
      {still && <StuckBand still={still} overdue={status.overdue} slug={slug} />}
      {status.deadlines.length > 0 && (
        <ul className="mt-4 grid gap-2 border-t border-line pt-4">
          {status.deadlines.map((d) => (
            <li key={d.label} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[15px]">
              <CalendarClock className="h-4 w-4 shrink-0 translate-y-0.5 text-muted" aria-hidden />
              <span className="font-semibold text-ink">
                {d.label}: {formatDateRo(d.date)}
              </span>
              <span className="text-sm">
                <LiveDayCount date={d.date} days={dayDiff(d.date, builtOn)} />
              </span>
              <span className="text-sm text-muted">{KIND[d.kind]}</span>
            </li>
          ))}
        </ul>
      )}
      {status.overdue && !still && (
        <p className="mt-4 flex gap-2 text-sm leading-6 text-body">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
          <span>
            <Linked text={status.overdue} slug={slug} />
          </span>
        </p>
      )}
      {status.note && (
        <p className="mt-4 flex gap-2 rounded-xl bg-sunken px-4 py-3 text-sm leading-6 text-body">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
          <span>
            <Linked text={status.note} slug={slug} />
          </span>
        </p>
      )}
      {route && (
        <details id="traseu" className="group mt-4 scroll-mt-20 border-t border-line pt-1">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-semibold text-link [&::-webkit-details-marker]:hidden">
            Tot drumul proiectului
            <ChevronDown className="chevron h-4 w-4 shrink-0 text-muted" aria-hidden />
          </summary>
          <div className="pb-2">{route}</div>
        </details>
      )}
      <p className="mt-4 text-xs leading-5 text-muted">
        {!still && `Din fișa Camerei Deputaților, citită pe ${formatDateRo(readAt.slice(0, 10))}. `}Pașii care nu apar încă în fișă nu
        înseamnă că nu s-au întâmplat.
      </p>
    </section>
  );
}
