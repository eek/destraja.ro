'use client';

import { useEffect, useRef, useState } from 'react';
import Link from '@/components/site/Link';
import { ArrowDown, ArrowRight } from 'lucide-react';
import type { RiskLevel } from '@/lib/types';
import { RISK } from '@/lib/risk';
import { countWord, fmt } from '@/lib/format';
import { shortDate } from '@/lib/cdep-text';
import { attentionText, daysBetween, DEADLINE_TEXT, type AziItem, type RankedItem } from '@/lib/azi';
import type { OpenDeadline } from '@/lib/termene';
import { trackAttrs } from '@/lib/analytics';
import { Glyph, segCls } from '@/components/ui';

/** Pentru statistici: „B522/2026” fără numărul de la Cameră, iar la ministere, adresa proiectului (`numar` e felul actului). */
const billId = (p: Pick<AziItem, 'key' | 'chamber' | 'numar'>) => (p.chamber === 'guvern' ? p.key : p.numar.replace(/ \(.*$/, ''));

const titleCls = 'mt-1 block font-display text-[1.1rem] leading-snug text-ink decoration-1 underline-offset-[3px] group-hover:underline sm:text-[1.2rem]';

/** „▲ Risc ridicat · 7,7 din 10”: forma, eticheta și scorul, cu tot cu scară, ca cifra să nu stea singură. */
function RiskText({ level, score }: { level: RiskLevel; score: number }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap font-semibold ${RISK[level].text}`}>
      <Glyph level={level} className="h-2 w-2" />
      <span className="tabular-nums">
        {RISK[level].label} · {fmt(score)} din 10
      </span>
    </span>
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

const LONG = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const longDate = (iso: string) => LONG.format(new Date(`${iso}T12:00:00Z`));

/**
 * Un termen deschis: data, ce fel de termen, numărul și cât mai e, titlul pe înțeles și riscul estimat (cu eticheta, nu
 * doar culoarea) sau „Fără analiză încă”. Același rând pe prima pagină și pe /termene; cu `action`, spune și ce poți face,
 * iar cât mai e stă lângă asta.
 */
export function DeadlineRow({ d, from, action }: { d: OpenDeadline; from: string; action?: boolean }) {
  const it = d.item;
  const remaining = (
    <span className="whitespace-nowrap">
      <span className="sr-only">termen {longDate(d.date)}, </span>
      {left(d.days)}
    </span>
  );
  return (
    <li className="border-t border-line">
      <Link
        href={d.href}
        {...trackAttrs('home_azi_open', { bill_id: billId(it), from })}
        className="group grid grid-cols-[52px_minmax(0,1fr)] items-start gap-x-4 py-4 sm:grid-cols-[56px_minmax(0,1fr)] sm:gap-x-5"
      >
        <DateBadge date={d.date} days={d.days} />
        <span className="min-w-0">
          <span className="block text-[13.5px] leading-[1.45] text-muted">
            <span className="font-semibold text-ink">{DEADLINE_TEXT[d.kind]}</span>
            {'\u00a0· '}
            <span className={it.chamber === 'guvern' ? '' : 'whitespace-nowrap tabular-nums'}>{it.numar}</span>
            {!action && <>{'\u00a0· '}{remaining}</>}
          </span>
          <span className={titleCls}>{it.title}</span>
          <span className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12.5px]">
            {it.level !== null && it.score !== null ? <RiskText level={it.level} score={it.score} /> : <span className="font-semibold text-muted">Fără analiză încă</span>}
            {action && (
              <span className="inline-flex items-center gap-1 whitespace-nowrap text-[13.5px] text-muted">
                {/* Amendamentele le depun deputații din comisie: lor le scrii. */}
                <span className="font-semibold text-link">{d.kind === 'amendamente' ? 'Scrie comisiei' : 'Spune-ți părerea'}</span> · {remaining}
                <ArrowRight className="h-3.5 w-3.5 text-link" aria-hidden />
              </span>
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** „azi”, „ieri” sau „24 nov.”: data pasului, față de ziua de azi. */
function when(date: string, today: string) {
  const d = daysBetween(date, today);
  return d === 0 ? 'azi' : d === 1 ? 'ieri' : shortDate(date);
}

/** Un rând din „Ce e nou”: ce s-a întâmplat, numărul și data, titlul pe înțeles, riscul și cât se vorbește despre el. */
function NewsRow({ p, today }: { p: RankedItem; today: string }) {
  const attention = attentionText(p.main.kind === 'presa' ? { ...p.attention, press: 0 } : p.attention);
  return (
    <li className="border-t border-line">
      <Link href={p.href} {...trackAttrs('home_azi_open', { bill_id: billId(p), from: 'lista', tier: String(p.tier) })} className="group block py-4">
        <span className="block text-[13.5px] leading-[1.45] text-muted">
          <span className="font-semibold text-ink">{p.main.text}</span>
          {'\u00a0· '}
          <span className="whitespace-nowrap tabular-nums">
            {p.numar} · {when(p.main.date, today)}
          </span>
        </span>
        <span className={titleCls}>{p.title}</span>
        <span className="mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[12.5px] text-muted">
          <RiskText level={p.level} score={p.score} />
          {attention && <span>· {attention}</span>}
        </span>
      </Link>
    </li>
  );
}

const FILTERS = [
  { key: 'toate', label: 'Toate' },
  { key: 'nou', label: 'Noi' },
  { key: 'etapa', label: 'Etape' },
  { key: 'analiza', label: 'Analize' },
] as const;
type Filter = (typeof FILTERS)[number]['key'];

const matches = (p: RankedItem, f: Filter) => f === 'toate' || p.events.some((e) => e.kind === f);

const FIRST = 6;

/** „Ce e nou”: primele șase, apoi, la cerere și pe loc, toată săptămâna, cu filtrele pe feluri de noutăți. */
export function NewsList({ news, today }: { news: RankedItem[]; today: string }) {
  const [filter, setFilter] = useState<Filter>('toate');
  const [all, setAll] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  // Butonul dispare când lista se deschide: focusul trece pe primul rând nou.
  useEffect(() => {
    if (all) list.current?.children[FIRST]?.querySelector('a')?.focus({ preventScroll: true });
  }, [all]);
  if (!news.length) return <p className="border-y border-line py-5 text-[15px] text-body">Nimic nou în ultima săptămână la proiectele cu analiză.</p>;
  const shown = all ? news.filter((p) => matches(p, filter)) : news.slice(0, FIRST);
  return (
    <>
      {all && (
        <div role="group" aria-label="Ce fel de noutăți" className="no-scrollbar -mx-4 mb-4 flex overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <div className="flex gap-1 rounded-lg bg-sunken p-1">
            {FILTERS.map((f) => {
              const n = news.filter((p) => matches(p, f.key)).length;
              return (
                <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)} disabled={!n} className={`${segCls(filter === f.key)} min-h-9 disabled:opacity-40`}>
                  {f.label}
                  <span className="font-normal tabular-nums">{n}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <ol ref={list} className="border-b border-line md:grid md:grid-cols-2 md:gap-x-14">
        {shown.map((p) => (
          <NewsRow key={p.key} p={p} today={today} />
        ))}
      </ol>
      {!all && news.length > FIRST && (
        <button type="button" onClick={() => setAll(true)} className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2">
          Toate cele {countWord(news.length, 'noutate', 'noutăți')} ale săptămânii
          <ArrowDown className="h-4 w-4" aria-hidden />
        </button>
      )}
    </>
  );
}
