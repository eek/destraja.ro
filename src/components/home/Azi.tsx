'use client';

import { useState } from 'react';
import Link from '@/components/site/Link';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { RISK } from '@/lib/risk';
import { countWord, fmt } from '@/lib/format';
import { shortDate } from '@/lib/cdep-text';
import { attentionText, daysBetween, whenText, DEADLINE_TEXT, type RankedItem } from '@/lib/azi';
import type { OpenDeadline } from '@/lib/termene';
import { trackAttrs } from '@/lib/analytics';
import { Glyph, segCls } from '@/components/ui';

/** „azi”, „ieri” sau „24 nov.”: data pasului, față de ziua de azi. */
function when(date: string, today: string) {
  const d = daysBetween(date, today);
  return d === 0 ? 'azi' : d === 1 ? 'ieri' : shortDate(date);
}

const CHAMBER = { senat: 'Senat', camera: 'Cameră' } as const;

/** Scorul și nivelul, în coloana din stânga: cifra, apoi forma și eticheta (riscul nu stă doar în culoare). */
function Score({ p }: { p: RankedItem }) {
  return (
    <span className="pt-0.5">
      <span className="block text-[17px] font-semibold leading-none tabular-nums text-ink">{fmt(p.score)}</span>
      <span className={`mt-1.5 flex items-center gap-1 text-[11.5px] font-semibold leading-none ${RISK[p.level].text}`}>
        <Glyph level={p.level} className="h-2 w-2" />
        {RISK[p.level].short}
      </span>
    </span>
  );
}

/**
 * Un rând: scorul, titlul pe înțeles, ce s-a schimbat (cu eticheta „nou” dacă e de la ultima actualizare), numărul,
 * camera și data. `full` adaugă atenția (presa, organizațiile, opiniile) și termenul deschis, pentru lista întreagă.
 */
export function AziRow({ p, today, full = false, from, className = '' }: { p: RankedItem; today: string; full?: boolean; from: string; className?: string }) {
  const showNext = full && p.next && p.main.kind !== 'termen' && p.next.days <= 14;
  const attention = full ? attentionText(p.main.kind === 'presa' ? { ...p.attention, press: 0 } : p.attention) : '';
  return (
    <li className={`border-t border-line first:border-t-0 ${className}`}>
      <Link
        href={p.main.kind === 'termen' && p.next ? p.next.href : p.href}
        {...trackAttrs('home_azi_open', { bill_id: p.numar, from, tier: String(p.tier) })}
        className={`group grid grid-cols-[52px_minmax(0,1fr)] gap-x-3 ${full ? 'py-4 sm:grid-cols-[64px_minmax(0,1fr)] sm:gap-x-4' : 'py-2.5 lg:py-3'}`}
      >
        <Score p={p} />
        <span className="min-w-0">
          <span
            className={`font-display text-ink decoration-1 underline-offset-[3px] group-hover:underline ${
              full ? 'block text-[1.1rem] leading-snug sm:text-[1.2rem]' : 'line-clamp-2 text-[1.02rem] leading-[1.3] lg:text-[1.07rem]'
            }`}
          >
            {p.title}
          </span>
          <span className={`mt-1 block leading-[1.45] text-body ${full ? 'text-[13.5px]' : 'text-[13px] lg:text-[13.5px]'}`}>
            {p.fresh && p.main.kind !== 'termen' && p.main.kind !== 'presa' && (
              <span className="mr-1.5 inline-block rounded bg-brand-soft px-1.5 py-px text-[11.5px] font-semibold text-ink">nou</span>
            )}
            <span className="font-semibold text-ink">{p.main.text}</span>
            <span className="text-muted">
              {' · '}
              <span className="whitespace-nowrap tabular-nums">{p.numar}</span> · {CHAMBER[p.chamber]}
              {p.main.kind !== 'termen' && <> · {when(p.main.date, today)}</>}
            </span>
          </span>
          {(showNext || attention) && (
            <span className="mt-1 block text-[13px] leading-5 text-muted">
              {showNext && (
                <span className="font-semibold text-ink">
                  {DEADLINE_TEXT[p.next!.kind]}: {p.next!.days <= 1 ? `se închide ${whenText(p.next!.days)}` : `încă ${countWord(p.next!.days, 'zi', 'zile')}`}
                </span>
              )}
              {showNext && attention && ' · '}
              {attention}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

/** Banda de sus: primele rânduri din „Ce e nou azi”, trei pe telefon și cinci de la 1024px. */
export function TodayStrip({ ranked, today, syncedLabel }: { ranked: RankedItem[]; today: string; syncedLabel: string | null }) {
  const label = new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${today}T00:00:00Z`));
  return (
    <section aria-labelledby="azi-title" className="rounded-2xl border border-line bg-surface px-4 pt-3 pb-0.5 sm:px-5 lg:px-6 lg:pt-5 lg:pb-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="azi-title" className="font-display text-[1.35rem] leading-tight text-ink lg:text-[1.6rem]">
          Ce e nou azi
        </h2>
        <p className="text-[13px] text-muted first-letter:uppercase" title={syncedLabel ? `Date preluate la ${syncedLabel}` : undefined}>
          {label}
        </p>
      </div>
      {ranked.length ? (
        <ol className="mt-1">
          {ranked.slice(0, 5).map((p, i) => (
            <AziRow key={p.key} p={p} today={today} from="strip" className={i >= 3 ? 'hidden lg:block' : ''} />
          ))}
        </ol>
      ) : (
        <p className="py-4 text-[15px] text-body">Nimic nou în ultima săptămână la proiectele cu analiză.</p>
      )}
      <a href="#noutati" className="flex min-h-11 items-center gap-1.5 border-t border-line text-[14px] font-semibold text-link">
        {ranked.length > 5 ? `Toate cele ${countWord(ranked.length, 'noutate', 'noutăți')} ale săptămânii` : 'Toate noutățile și termenele'}
        <ArrowDown className="h-4 w-4" aria-hidden />
      </a>
    </section>
  );
}

const FILTERS = [
  { key: 'toate', label: 'Toate' },
  { key: 'nou', label: 'Proiecte noi' },
  { key: 'etapa', label: 'Etape' },
  { key: 'termen', label: 'Termene' },
  { key: 'analiza', label: 'Analize' },
] as const;
type Filter = (typeof FILTERS)[number]['key'];

const matches = (p: RankedItem, f: Filter) =>
  f === 'toate' ? true : f === 'termen' ? p.next !== null && p.next.days <= 7 : p.events.some((e) => e.kind === f);

const FIRST = 12;

/** Lista întreagă, cu filtrele pe feluri de noutăți și regula de ordonare spusă pe față. */
export function NewsList({ ranked, today }: { ranked: RankedItem[]; today: string }) {
  const [filter, setFilter] = useState<Filter>('toate');
  const [all, setAll] = useState(false);
  const list = ranked.filter((p) => matches(p, filter));
  const shown = all || list.length <= FIRST + 3 ? list : list.slice(0, FIRST);
  return (
    <div>
      <div role="group" aria-label="Ce fel de noutăți" className="no-scrollbar -mx-4 flex overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="flex gap-1 rounded-lg bg-sunken p-1">
          {FILTERS.map((f) => {
            const n = ranked.filter((p) => matches(p, f.key)).length;
            return (
              <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)} disabled={!n} className={`${segCls(filter === f.key)} min-h-9 disabled:opacity-40`}>
                {f.label}
                <span className="font-normal tabular-nums">{n}</span>
              </button>
            );
          })}
        </div>
      </div>
      <ol className="mt-4 border-y border-line">
        {shown.map((p) => (
          <AziRow key={p.key} p={p} today={today} full from="lista" />
        ))}
      </ol>
      {shown.length < list.length && (
        <button type="button" onClick={() => setAll(true)} className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2">
          Arată toate cele {list.length}
          <ArrowDown className="h-4 w-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

const MONTH = new Intl.DateTimeFormat('ro-RO', { month: 'short', timeZone: 'UTC' });

/** Ziua și luna termenului, în coloana din stânga; ultima zi și ziua dinainte ies în bleumarin, ca să le vezi primele. */
export function DateBadge({ date, days }: { date: string; days: number }) {
  const soon = days <= 1;
  return (
    <span
      className={`flex h-[52px] w-[52px] flex-col items-center justify-center rounded-lg tabular-nums sm:h-14 sm:w-14 ${soon ? 'bg-brand text-on-brand' : 'bg-sunken text-ink'}`}
      aria-hidden
    >
      <span className="text-[19px] font-semibold leading-none sm:text-xl">{Number(date.slice(8, 10))}</span>
      <span className={`mt-1 text-[11.5px] font-medium leading-none ${soon ? 'text-on-brand' : 'text-muted'}`}>{MONTH.format(new Date(`${date}T12:00:00Z`))}</span>
    </span>
  );
}

export const left = (days: number) => (days === 0 ? 'azi e ultima zi' : days === 1 ? 'se închide mâine' : `încă ${countWord(days, 'zi', 'zile')}`);

/**
 * Un termen deschis: data, ce fel de termen, numărul și cât mai e, titlul pe înțeles și riscul estimat (cu eticheta, nu
 * doar culoarea). Același rând pe prima pagină și pe /termene.
 */
export function DeadlineRow({ d, from }: { d: OpenDeadline; from: string }) {
  const it = d.item;
  return (
    <li className="border-t border-line first:border-t-0">
      <Link
        href={d.href}
        {...trackAttrs('home_azi_open', { bill_id: it.numar, from })}
        className="group grid grid-cols-[52px_minmax(0,1fr)] items-start gap-x-4 py-4 sm:grid-cols-[56px_minmax(0,1fr)] sm:gap-x-5"
      >
        <DateBadge date={d.date} days={d.days} />
        <span className="min-w-0">
          <span className="block text-[13.5px] leading-[1.45] text-muted">
            <span className="font-semibold text-ink">{DEADLINE_TEXT[d.kind]}</span>
            {' · '}
            <span className="whitespace-nowrap tabular-nums">{it.numar}</span>
            {' · '}
            <span className="whitespace-nowrap">
              <span className="sr-only">termen {longDate(d.date)}, </span>
              {left(d.days)}
            </span>
          </span>
          <span className="mt-1 block font-display text-[1.1rem] leading-snug text-ink decoration-1 underline-offset-[3px] group-hover:underline sm:text-[1.2rem]">
            {it.title}
          </span>
          <span className={`mt-1.5 flex items-center gap-1.5 text-[12.5px] font-semibold ${RISK[it.level].text}`}>
            <Glyph level={it.level} className="h-2 w-2" />
            {RISK[it.level].label} <span className="font-normal text-muted">·</span> <span className="tabular-nums">{fmt(it.score)}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}

const LONG = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const longDate = (iso: string) => LONG.format(new Date(`${iso}T12:00:00Z`));

/** Pe prima pagină: termenele care se închid primele, apoi legătura spre lista întreagă de pe /termene. */
export function DeadlineList({ deadlines, total, shown = 8 }: { deadlines: OpenDeadline[]; total: number; shown?: number }) {
  // Dacă ar rămâne ascunse doar două-trei, le arătăm pe toate.
  const rows = deadlines.length <= shown + 3 ? deadlines : deadlines.slice(0, shown);
  return (
    <>
      <ol className="border-y border-line">
        {rows.map((d) => (
          <DeadlineRow key={d.key} d={d} from="termene" />
        ))}
      </ol>
      {total > rows.length && (
        <Link
          href="/termene"
          className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
        >
          Toate cele {countWord(total, 'termen deschis', 'termene deschise')}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      )}
    </>
  );
}
