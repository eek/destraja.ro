import type { ReactNode } from 'react';
import { CalendarClock, CalendarDays, ChevronDown, CircleAlert, Info } from 'lucide-react';
import type { AgendaAppearance } from '@/lib/agenda';
import { dayDiff } from '@/lib/cdep-text';
import { shortDateRo } from '@/lib/format';
import { nextMeeting, type CardStatus } from '@/lib/unde-e-acum';
import LiveDayCount from './LiveDayCount';
import { panel } from '@/components/ui';
import type { Stillness } from '@/lib/uitate';
import { StuckBand } from './StuckNote';
import Linked from '@/components/links/Linked';

/**
 * „Unde e acum”: stadiul, ultimul pas cu data, ce urmează, următoarea ședință și termenele, fiecare cu felul lui.
 * Nu promite când va fi adoptat proiectul: pentru asta nu există, de regulă, o dată. Un proiect care stă pe loc de peste
 * șase luni (`still`) primește banda „Niciun pas procedural din …”, cu termenul trecut și data verificării fișei în ea.
 * `bar` (drumul pe un rând, `RouteBar`) stă sus, mereu la vedere; `route` (pașii cu detalii) stă strâns sub „Tot drumul
 * proiectului” (#traseu). Stă alături de „Ce s-a mai întâmplat”, deci nu-și pune singur marginea de sus. Pe pagina de la
 * Cameră și, prin BillRoute, pe cea de la Senat.
 */
export default function BillStatusCard({
  status,
  readAt,
  builtOn,
  still = null,
  slug = null,
  agenda,
  bar = null,
  route = null,
  source = null,
}: {
  status: CardStatus;
  /** Când am citit fișa Camerei, dacă stadiul vine din ea. */
  readAt?: string;
  builtOn: string;
  still?: Stillness | null;
  /** Proiectul paginii: actele și proiectele pomenite în stadiu devin legături, afară de el însuși. */
  slug?: string | null;
  /** Ședințele viitoare cu proiectul pe ordinea de zi (getBillAgenda); aici intră prima, toate sunt la #agenda. */
  agenda: AgendaAppearance[];
  bar?: ReactNode;
  route?: ReactNode;
  /** Pe ultimul rând: stadiul scris de Senat și legătura spre fișa Camerei, pe pagina de la Senat. */
  source?: ReactNode;
}) {
  const meeting = nextMeeting(agenda, status.deadlines);
  return (
    <section aria-labelledby="unde-e-acum" className={`${panel} p-6`}>
      <p id="unde-e-acum" className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
        Unde e acum
      </p>
      {bar}
      <h2 className={`${bar ? 'mt-5' : 'mt-2'} text-lg font-semibold leading-7 text-ink`}>
        <Linked text={status.title} slug={slug} />
      </h2>
      {!route && status.role && <p className="mt-0.5 text-sm text-muted">{status.role}</p>}
      {status.detail && (
        <p className="mt-0.5 text-sm leading-6 text-muted">
          <Linked text={status.detail} slug={slug} />
        </p>
      )}
      {status.nextLabel && status.next && (
        <p className="mt-3 text-[15px] leading-6 text-body">
          <span className="font-semibold text-ink">{status.nextLabel}: </span>
          <Linked text={status.next} slug={slug} />
        </p>
      )}
      {still && <StuckBand still={still} overdue={status.overdue} slug={slug} />}
      {(meeting || status.deadlines.length > 0) && (
        <ul className="mt-3 grid gap-1.5 border-t border-line pt-3">
          {meeting && (
            <li className="flex gap-2 text-[15px] leading-6 text-body">
              <CalendarDays className="mt-1 h-4 w-4 shrink-0 text-muted" aria-hidden />
              <span>
                Ședință:{' '}
                <span className="font-semibold text-ink">
                  {shortDateRo(meeting.zi)}
                  {meeting.ora && `, ora ${meeting.ora}`}
                </span>{' '}
                <span className="text-sm">
                  · <LiveDayCount date={meeting.zi} days={dayDiff(meeting.zi, builtOn)} />
                </span>
                <a href="#agenda" className="block text-sm text-link underline underline-offset-4">
                  {meeting.comisie}
                </a>
              </span>
            </li>
          )}
          {status.deadlines.map((d) => (
            <li key={d.label} className="flex flex-wrap items-baseline gap-x-1 text-[15px] leading-6">
              <CalendarClock className="mr-1 h-4 w-4 shrink-0 translate-y-0.5 text-muted" aria-hidden />
              <span className="text-body">
                {d.label.replace(/^Termen pentru /, '').replace(/^./, (c) => c.toUpperCase())}:{' '}
                <span className="font-semibold text-ink">{shortDateRo(d.date)}</span>
              </span>
              <span className="text-sm">
                · <LiveDayCount date={d.date} days={dayDiff(d.date, builtOn)} />
              </span>
              {d.kind === 'programat' && <span className="text-sm text-muted">· programat, se poate schimba</span>}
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
        <details id="traseu" className="group mt-3 scroll-mt-20 border-t border-line pt-1">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-semibold text-link [&::-webkit-details-marker]:hidden">
            Tot drumul proiectului
            <ChevronDown className="chevron h-4 w-4 shrink-0 text-muted" aria-hidden />
          </summary>
          <div className="pb-2">
            {route}
            {readAt && <p className="mt-2 text-xs leading-5 text-muted">Pașii care nu apar încă în fișa Camerei nu înseamnă că nu s-au întâmplat.</p>}
          </div>
        </details>
      )}
      <p className="mt-2 text-xs leading-5 text-muted">
        {status.deadlines.some((d) => d.kind === 'procedural') && 'Termene de procedură. '}
        {readAt && !still && `Din fișa Camerei, citită pe ${shortDateRo(readAt).replace(/\.?$/, '.')} `}
        {source}
      </p>
    </section>
  );
}
