import { Check, X } from 'lucide-react';
import type { BalanceItem, BillBalance as Balance, RiskLevel } from '@/lib/types';
import { summarize } from '@/lib/balance-summary';
import { BalanceBar, balanceVerdict } from './BalanceBlock';
import { RISK, fixLevel } from '@/lib/risk';
import { fmt } from '@/lib/format';
import { modelFullName } from '@/lib/site';
import Cited from '@/components/cite/Cited';
import StaleNote from './StaleNote';

const SHOWN = 3;

function Item({ item, kind, slug }: { item: BalanceItem; kind: 'good' | 'bad'; slug: string }) {
  return (
    <li className="grid grid-cols-[20px_minmax(0,1fr)] gap-2.5 py-3">
      {kind === 'good' ? (
        <Check className="mt-1 h-4 w-4 text-risk-green-text" strokeWidth={3} aria-label="Bine" />
      ) : (
        <X className="mt-1 h-4 w-4 text-risk-red-text" strokeWidth={3} aria-label="Problemă" />
      )}
      <div className="min-w-0">
        <p className={`text-[15.5px] leading-relaxed text-ink ${item.weight === 3 ? 'font-semibold' : ''}`}>
          <Cited slug={slug} text={item.text} role="balance" />
        </p>
        {item.quote || item.lawQuote ? (
          <details className="group mt-1">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[13px] text-muted underline decoration-line-strong underline-offset-4 hover:text-ink [&::-webkit-details-marker]:hidden">
              {item.article ?? 'În text'} · <span className="group-open:hidden">ce scrie în lege</span>
              <span className="hidden group-open:inline">ascunde</span>
            </summary>
            {item.quote && (
              <blockquote className="mt-2 border-l-2 border-line-strong pl-3 text-sm leading-relaxed text-body">
                „<Cited slug={slug} text={item.quote} role="balance" quote />”
              </blockquote>
            )}
            {item.lawQuote && (
              <div className="mt-2">
                <p className="text-[12.5px] text-muted">Legea în vigoare acum:</p>
                <blockquote className="mt-1 border-l-2 border-line pl-3 text-sm leading-relaxed text-muted">
                  „<Cited slug={slug} text={item.lawQuote} role="balance" law />”
                </blockquote>
              </div>
            )}
          </details>
        ) : (
          item.article && (
            <p className="mt-1 text-[13px] text-muted">
              <Cited slug={slug} text={item.article} role="balance" />
            </p>
          )
        )}
      </div>
    </li>
  );
}

function Column({ items, kind, slug }: { items: BalanceItem[]; kind: 'good' | 'bad'; slug: string }) {
  const title = kind === 'good' ? 'Ce e bine' : 'Ce strică';
  return (
    <div className={`border-t-[3px] pt-3 ${kind === 'good' ? 'border-risk-green' : 'border-risk-red'}`}>
      <h3 className="font-display text-lg font-semibold text-ink">
        {title} <span className="font-sans text-sm font-normal text-muted tabular-nums">{items.length}</span>
      </h3>
      {items.length ? (
        <>
          <ul className="divide-y divide-line">
            {items.slice(0, SHOWN).map((it, i) => (
              <Item key={i} item={it} kind={kind} slug={slug} />
            ))}
          </ul>
          {items.length > SHOWN && (
            <details className="group">
              <summary className="mt-1 inline-flex min-h-10 cursor-pointer list-none items-center text-sm font-semibold text-link underline underline-offset-4 [&::-webkit-details-marker]:hidden">
                <span className="group-open:hidden">Arată toate cele {items.length}</span>
                <span className="hidden group-open:inline">Arată mai puține</span>
              </summary>
              <ul className="divide-y divide-line border-t border-line">
                {items.slice(SHOWN).map((it, i) => (
                  <Item key={i} item={it} kind={kind} slug={slug} />
                ))}
              </ul>
            </details>
          )}
        </>
      ) : (
        <p className="py-3 text-[15px] text-muted">{kind === 'good' ? 'N-am găsit prevederi bune în text.' : 'N-am găsit probleme în text.'}</p>
      )}
    </div>
  );
}

// Ce e bine și ce strică tot: toate prevederile, primele trei la vedere, plus schimbarea care ar face proiectul acceptabil.
// stale: făcută din altă analiză, alt text sau fără legea în vigoare (src/lib/fresh.ts); rămâne vizibilă, cu notă.
export default function BillBalance({ data, level, stale = false, docOf = 'proiectului' }: { data: Balance; level: RiskLevel; stale?: boolean; docOf?: string }) {
  const after = fixLevel(data.fix);
  const sum = summarize(data);
  return (
    <section aria-labelledby="bine-rau" className="mt-6 rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="bine-rau" className="font-display text-2xl font-semibold text-ink sm:text-[1.75rem]">
          Ce e bine și ce strică
        </h2>
        <p className="text-sm font-semibold tabular-nums">
          <span className={data.good.length ? 'text-risk-green-text' : 'text-muted'}>{data.good.length === 1 ? '1 lucru bun' : `${data.good.length} lucruri bune`}</span>
          <span className="text-muted"> · </span>
          <span className="text-risk-red-text">{data.bad.length === 1 ? '1 problemă' : `${data.bad.length} probleme`}</span>
        </p>
      </div>
      {stale && <StaleNote className="mt-1" />}
      <p className="mt-3 text-lg font-bold text-ink">{balanceVerdict(sum, level)}</p>
      <BalanceBar b={sum} />
      {data.summary && <p className="mt-3 max-w-[70ch] text-base leading-relaxed text-body">{data.summary}</p>}
      <div className="mt-5 grid gap-6 md:grid-cols-2 md:gap-8">
        <Column items={data.good} kind="good" slug={data.slug} />
        <Column items={data.bad} kind="bad" slug={data.slug} />
      </div>
      {data.fix && (
        <div className="mt-6 rounded-2xl bg-band p-5 text-on-band sm:p-6">
          <h3 className="font-display text-lg font-semibold text-on-band">O schimbare care l-ar face acceptabil</h3>
          <p className="mt-2 text-[15.5px] leading-relaxed">
            <Cited slug={data.slug} text={data.fix.text} role="balance" />
          </p>
          {after && (
            <p className="mt-2 text-sm text-on-band-muted">
              Ce ar rămâne: {RISK[after].label.toLowerCase()}
              {data.fix.scoreAfter !== null && `, cam ${fmt(data.fix.scoreAfter)} din 10`} (estimare).
            </p>
          )}
        </div>
      )}
      <p className="mt-4 text-xs leading-5 text-muted">
        Lista e făcută de {modelFullName(data.model, data.modelId)} din textul {docOf}. Citatele sunt verificate automat, cuvânt cu cuvânt, în text.
      </p>
    </section>
  );
}
