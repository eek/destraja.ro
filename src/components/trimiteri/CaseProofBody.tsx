// Dovada unui caz: desenul mic, ce trebuie știut, textul exact cu trimiterea subliniată și sursa. Aceleași bucăți în panoul
// de pe /trimiteri și pe /trimiteri/cazuri.

import { ExternalLink } from 'lucide-react';
import { btnPrimary } from '@/components/ui';
import type { CaseKind, CaseProof, Quote } from '@/lib/trimiteri-list';
import CaseFix from './CaseFix';
import { Lines } from './Hero';
import { RefLink, RefParts } from './TrimRef';
import Wires from './Wires';
import css from './cases.module.css';

export const kindTone = (kind: CaseKind) => (kind === 'lege' ? '' : css.amber);
const linkCls = 'inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2';

function Out() {
  return (
    <>
      <ExternalLink aria-hidden className="h-4 w-4" />
      <span className="sr-only"> (se deschide într-o filă nouă)</span>
    </>
  );
}

/** Textul citat, cu trimiterea greșită subliniată. */
export function QuoteText({ quote: { text, mark } }: { quote: Quote }) {
  if (!mark) return <>„{text}”</>;
  return (
    <>
      „{text.slice(0, mark[0])}
      <mark className={css.wrong}>{text.slice(...mark)}</mark>
      {text.slice(mark[1])}”
    </>
  );
}

/** Desenul: foaia care trimite, firul și locul spre care trimite, cu ce e acolo azi. */
export function Sketch({ kind, proof }: { kind: CaseKind; proof: CaseProof }) {
  const { shape, from, to, hole, bills } = proof;
  const sheet = (name: string, place: string) => (
    <>
      <p className="text-[14.5px] font-semibold leading-5 text-ink">{name}</p>
      {place && <p className="mt-0.5 text-[13.5px] leading-5 text-muted">{place}</p>}
    </>
  );
  const spot = (
    <p data-wire="to" className={shape === 'ocupat' || shape === 'alta' ? css.taken : css.well}>
      {shape !== 'tot' && shape !== 'alta' && <span className="block font-display text-[1.02rem] leading-[1.3] text-ink">{to[1]}</span>}
      {hole}
    </p>
  );
  if (shape === 'sine')
    return (
      <div className={`${css.sketch} ${css.loop}`}>
        <div className={css.sheet}>
          <p className="text-[14.5px] font-semibold leading-5 text-ink">{from[0]}</p>
          <p data-wire="to" className="mt-0.5 w-fit pr-2 font-display text-[1.1rem] leading-6 text-ink">
            {from[1]}
          </p>
          <span className={`${css.lines} mt-3`} aria-hidden>
            <i style={{ width: '88%' }} />
            <i data-wire="from" className={css.wrong} style={{ width: '46%', padding: 0 }} />
            <i style={{ width: '70%' }} />
          </span>
        </div>
        <p className="text-[14px] leading-5 text-body">{hole}</p>
        <Wires inset={-6} edge={0.5} />
      </div>
    );
  return (
    <div className={`${css.sketch} ${kindTone(kind)}`}>
      {shape === 'loc' ? (
        <div className="grid gap-2.5">
          {bills?.map((b) => (
            <p key={b.id} data-wire="from" className={`${css.sheet} text-[14.5px] font-semibold leading-5 text-ink`}>
              {b.id}
            </p>
          ))}
        </div>
      ) : (
        <div className={css.sheet}>
          {sheet(...from)}
          <span className={`${css.lines} mt-3`} aria-hidden>
            <i style={{ width: '100%' }} />
            <i data-wire="from" className={css.wrong} style={{ width: '64%', padding: 0 }} />
            <i style={{ width: '82%' }} />
          </span>
        </div>
      )}
      <div className={css.sheet}>
        <p className="mb-2.5 text-[14.5px] font-semibold leading-5 text-ink">{to[0]}</p>
        {shape === 'loc' ? (
          <p data-wire="to" className={css.well}>
            <span className="block font-display text-[1.02rem] leading-[1.3] text-ink">{to[1]}</span>
            un singur loc
          </p>
        ) : (
          spot
        )}
        <Lines widths={[100, 62]} className="mt-3" />
      </div>
      <Wires inset={16} at={0.5} margin={12} />
    </div>
  );
}

export default function CaseProofBody({ id, kind, proof }: { id: string; kind: CaseKind; proof: CaseProof }) {
  const [main, ...more] = proof.links;
  return (
    <div className={`space-y-6 ${kindTone(kind)}`}>
      <Sketch kind={kind} proof={proof} />
      {(proof.wants || proof.notes.length > 0) && (
        <div className="space-y-2.5 text-[16px] leading-[1.6] text-body">
          {proof.wants && (
            <p>
              <span className="font-semibold text-ink">Ce vrea proiectul:</span> {proof.wants}
            </p>
          )}
          {proof.notes.map((parts, i) => (
            <p key={i}>
              <RefParts parts={parts} note />
            </p>
          ))}
        </div>
      )}
      {proof.quotes.filter((q) => !q.inFix).map((q) => (
        <figure key={q.label}>
          <figcaption className="text-sm font-semibold text-muted">{q.label}</figcaption>
          <blockquote className="mt-2 rounded-xl border border-line bg-paper px-5 py-4 font-display text-[1.1rem] leading-[1.6] text-ink [overflow-wrap:anywhere]">
            <QuoteText quote={q} />
          </blockquote>
        </figure>
      ))}
      {proof.fix && !proof.bills && <CaseFix id={id} fix={proof.fix} />}
      {proof.bills && (
        <ul className="divide-y divide-line border-y border-line">
          {proof.bills.map((b) => (
            <li key={b.id} className="py-4">
              <p className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="font-display text-[1.15rem] font-semibold text-ink">{b.id}</span>
                {b.stage && <span className="text-sm text-muted">{b.stage}</span>}
              </p>
              <p className="mt-1 text-[15.5px] leading-6 text-body">
                <RefParts parts={b.text} note />
              </p>
              <p className="flex flex-wrap gap-x-6">
                <a href={b.href} className={linkCls}>
                  Vezi proiectul
                </a>
                {b.pdf && (
                  <a href={b.pdf} target="_blank" rel="noopener noreferrer" className={linkCls}>
                    Textul oficial (PDF)
                    <Out />
                  </a>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
      {/* La suprapuneri, soluțiile numesc proiectele de mai sus. */}
      {proof.fix && proof.bills && <CaseFix id={id} fix={proof.fix} rule={false} />}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <RefLink k={main.k} fallback={main.href} className={main.main ? `${btnPrimary} min-h-12 px-5 text-[15px]` : linkCls}>
          {main.label}
        </RefLink>
        {more.map((l) =>
          l.out ? (
            <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className={linkCls}>
              {l.label}
              <Out />
            </a>
          ) : (
            <RefLink key={l.href} k={l.k} fallback={l.href} className={linkCls}>
              {l.label}
            </RefLink>
          ),
        )}
      </div>
    </div>
  );
}
