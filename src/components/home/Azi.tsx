'use client';

import { useState, type ReactNode } from 'react';
import Link from '@/components/site/Link';
import { ArrowDown, ArrowRight } from 'lucide-react';
import type { RiskLevel } from '@/lib/types';
import { RISK } from '@/lib/risk';
import { countWord, fmt } from '@/lib/format';
import { shortDate } from '@/lib/cdep-text';
import { attentionText, daysBetween, whenText, DEADLINE_TEXT, type AziItem, type RankedItem } from '@/lib/azi';
import type { OpenDeadline } from '@/lib/termene';
import { trackAttrs } from '@/lib/analytics';
import { Glyph, segCls } from '@/components/ui';

/** „azi”, „ieri” sau „24 nov.”: data pasului, față de ziua de azi. */
function when(date: string, today: string) {
  const d = daysBetween(date, today);
  return d === 0 ? 'azi' : d === 1 ? 'ieri' : shortDate(date);
}

/** Pentru statistici: „B522/2026” fără numărul de la Cameră, iar la ministere, adresa proiectului (`numar` e ministerul). */
const billId = (p: Pick<AziItem, 'key' | 'chamber' | 'numar'>) => (p.chamber === 'guvern' ? p.key : p.numar.replace(/ \(.*$/, ''));

const CHAMBER = { senat: 'Senat', camera: 'Cameră', guvern: 'Guvern' } as const;

/** Scorul și nivelul, în coloana din stânga: cifra, apoi forma și eticheta (riscul nu stă doar în culoare). */
function Score({ level, score }: { level: RiskLevel; score: number }) {
  return (
    <span className="pt-0.5">
      <span className="block text-[17px] font-semibold leading-none tabular-nums text-ink">{fmt(score)}</span>
      <span className={`mt-1.5 flex items-center gap-1 text-[11.5px] font-semibold leading-none ${RISK[level].text}`}>
        <Glyph level={level} className="h-2 w-2" />
        {RISK[level].short}
      </span>
    </span>
  );
}

const Fresh = () => <span className="mr-1.5 inline-block rounded bg-brand-soft px-1.5 py-px text-[11.5px] font-semibold text-ink">nou</span>;

/**
 * Un rând din „Ce s-a schimbat în ultima săptămână”: scorul, titlul pe înțeles, ce s-a schimbat (cu eticheta „nou” dacă e
 * de la ultima actualizare), numărul, camera și data; apoi termenul deschis și atenția (presa, organizațiile, opiniile).
 */
function NewsRow({ p, today }: { p: RankedItem; today: string }) {
  const next = p.next && p.next.days <= 14 ? p.next : null;
  const attention = attentionText(p.main.kind === 'presa' ? { ...p.attention, press: 0 } : p.attention);
  return (
    <li className="border-t border-line first:border-t-0">
      <Link href={p.href} {...trackAttrs('home_azi_open', { bill_id: billId(p), from: 'lista', tier: String(p.tier) })} className="group grid grid-cols-[52px_minmax(0,1fr)] gap-x-3 py-4 sm:grid-cols-[64px_minmax(0,1fr)] sm:gap-x-4">
        <Score level={p.level} score={p.score} />
        <span className="min-w-0">
          <span className="block font-display text-[1.1rem] leading-snug text-ink decoration-1 underline-offset-[3px] group-hover:underline sm:text-[1.2rem]">{p.title}</span>
          <span className="mt-1 block text-[13.5px] leading-[1.45] text-body">
            {p.main.fresh && <Fresh />}
            <span className="font-semibold text-ink">{p.main.text}</span>
            <span className="text-muted">
              {' · '}
              <span className="whitespace-nowrap tabular-nums">{p.numar}</span> · {CHAMBER[p.chamber]} · {when(p.main.date, today)}
            </span>
          </span>
          {(next || attention) && (
            <span className="mt-1 block text-[13px] leading-5 text-muted">
              {next && (
                <span className="font-semibold text-ink">
                  {DEADLINE_TEXT[next.kind]}: {next.days <= 1 ? `se închide ${whenText(next.days)}` : `încă ${countWord(next.days, 'zi', 'zile')}`}
                </span>
              )}
              {next && attention && ' · '}
              {attention}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

/** Un rând scurt din caseta de sus: scorul, titlul pe cel mult două rânduri și o linie despre termen sau despre pas. */
function StripRow({ href, id, level, score, title, tier, className, children }: { href: string; id: string; level: RiskLevel; score: number; title: string; tier?: string; className: string; children: ReactNode }) {
  return (
    <li className={`border-t border-line first:border-t-0 ${className}`}>
      <Link href={href} {...trackAttrs('home_azi_open', { bill_id: id, from: 'strip', ...(tier ? { tier } : {}) })} className="group grid grid-cols-[52px_minmax(0,1fr)] gap-x-3 py-2.5 lg:py-3">
        <Score level={level} score={score} />
        <span className="min-w-0">
          <span className="line-clamp-2 font-display text-[1.02rem] leading-[1.3] text-ink decoration-1 underline-offset-[3px] group-hover:underline lg:text-[1.07rem]">{title}</span>
          <span className="mt-1 block text-[13px] leading-[1.45] text-body lg:text-[13.5px]">{children}</span>
        </span>
      </Link>
    </li>
  );
}

const DAY_LABEL = new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/**
 * Caseta de sus, în două: ce se închide în cel mult CLOSING_DAYS zile (Senat, Cameră, ministere) și ce s-a schimbat, cu
 * ziua în care am preluat datele. Până pe 22 decembrie 2026 era una singură, „Ce e nou azi”, cu data cititorului: între
 * două actualizări arăta doar termene vechi drept noutăți.
 */
export function TodayStrip({ closing, ranked, today, updatedOn }: { closing: OpenDeadline[]; ranked: RankedItem[]; today: string; updatedOn: string }) {
  const above = new Set(closing.slice(0, 3).map((d) => d.item.key));
  // Întâi ce a adus ultima actualizare; ordinea din fiecare grup rămâne cea a listei.
  const news = ranked.filter((p) => !above.has(p.key)).sort((a, b) => Number(b.main.fresh) - Number(a.main.fresh));
  const title = 'font-display text-[1.35rem] leading-tight text-ink lg:text-[1.6rem]';
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 pt-3 pb-0.5 sm:px-5 lg:px-6 lg:pt-5 lg:pb-1.5">
      {closing.length > 0 && (
        <section aria-labelledby="curand-title" className="mb-3 border-b border-line pb-1 lg:mb-4">
          <h2 id="curand-title" className={title}>
            Se închide curând
          </h2>
          <ol className="mt-1">
            {closing.slice(0, 3).map((d, i) => (
              <StripRow key={d.key} href={d.href} id={billId(d.item)} level={d.item.level!} score={d.item.score!} title={d.item.title} className={i >= 2 ? 'hidden lg:block' : ''}>
                <span className="font-semibold text-ink">
                  {DEADLINE_TEXT[d.kind]} se închide {whenText(d.days)}
                </span>
                <span className="text-muted">
                  {'\u00a0· '}
                  <span className="whitespace-nowrap tabular-nums">{d.item.numar}</span>
                </span>
              </StripRow>
            ))}
          </ol>
        </section>
      )}
      <section aria-labelledby="azi-title">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 id="azi-title" className={title}>
            Ce e nou
          </h2>
          <p className="text-[13px] text-muted">Actualizat {DAY_LABEL.format(new Date(`${updatedOn}T00:00:00Z`))}</p>
        </div>
        {news.length ? (
          <ol className="mt-1">
            {news.slice(0, 3).map((p, i) => (
              <StripRow key={p.key} href={p.href} id={billId(p)} level={p.level} score={p.score} title={p.title} tier={String(p.tier)} className={i >= 2 ? 'hidden lg:block' : ''}>
                {p.main.fresh && <Fresh />}
                <span className="font-semibold text-ink">{p.main.text}</span>
                <span className="text-muted">
                  {'\u00a0· '}
                  <span className="whitespace-nowrap tabular-nums">{p.numar}</span> · {when(p.main.date, today)}
                </span>
              </StripRow>
            ))}
          </ol>
        ) : (
          <p className="py-4 text-[15px] text-body">Nimic nou în ultima săptămână la proiectele cu analiză.</p>
        )}
      </section>
      {ranked.length > 0 && (
        <a href="#noutati" className="flex min-h-11 items-center gap-1.5 border-t border-line text-[14px] font-semibold text-link">
          {ranked.length === 1 ? 'Noutatea săptămânii' : `Toate cele ${countWord(ranked.length, 'noutate', 'noutăți')} ale săptămânii`}
          <ArrowDown className="h-4 w-4" aria-hidden />
        </a>
      )}
    </div>
  );
}

const FILTERS = [
  { key: 'toate', label: 'Toate' },
  { key: 'nou', label: 'Proiecte noi' },
  { key: 'etapa', label: 'Etape' },
  { key: 'analiza', label: 'Analize' },
] as const;
type Filter = (typeof FILTERS)[number]['key'];

const matches = (p: RankedItem, f: Filter) =>
  f === 'toate' || p.events.some((e) => e.kind === f);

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
          <NewsRow key={p.key} p={p} today={today} />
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
 * doar culoarea) sau „Fără analiză încă”. Același rând pe prima pagină și pe /termene.
 */
export function DeadlineRow({ d, from }: { d: OpenDeadline; from: string }) {
  const it = d.item;
  return (
    <li className="border-t border-line first:border-t-0">
      <Link
        href={d.href}
        {...trackAttrs('home_azi_open', { bill_id: billId(it), from })}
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
          {it.level !== null && it.score !== null ? (
            <span className={`mt-1.5 flex items-center gap-1.5 text-[12.5px] font-semibold ${RISK[it.level].text}`}>
              <Glyph level={it.level} className="h-2 w-2" />
              {RISK[it.level].label} <span className="font-normal text-muted">·</span> <span className="tabular-nums">{fmt(it.score)}</span>
            </span>
          ) : (
            <span className="mt-1.5 block text-[12.5px] font-semibold text-muted">Fără analiză încă</span>
          )}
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
