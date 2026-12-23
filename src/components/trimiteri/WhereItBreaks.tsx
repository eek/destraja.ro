// „Unde apare problema”: cele patru categorii, fiecare cu desenul ei și cu un caz adevărat. Rândurile deschid cazul, iar
// semnele de aici sunt aceleași din listă.

import { ArrowRight } from 'lucide-react';
import { Container } from '@/components/ui';
import { KIND, type CaseKind, type CaseRow } from '@/lib/trimiteri-list';
import CaseMark from './CaseMark';
import css from './cases.module.css';

export default function WhereItBreaks({ examples }: { examples: { row: CaseRow; text: string }[] }) {
  return (
    <section aria-labelledby="unde" className={`bg-band text-on-band ${css.band}`}>
      <Container className="py-7 sm:py-12">
        <h2 id="unde" className="font-display text-[1.6rem] font-normal leading-tight tracking-[-0.02em] text-on-band sm:text-[2rem]">
          Unde apare problema
        </h2>
        <ul className="mt-4 divide-y divide-on-band/15 border-y border-on-band/15 sm:mt-5">
          {examples.map(({ row, text }) => (
            <li key={row.kind}>
              <a
                href={`/trimiteri/cazuri#${row.id}`}
                data-case={row.id}
                className="group grid grid-cols-[52px_minmax(0,1fr)] items-center gap-x-4 gap-y-0.5 py-3.5 no-underline transition-colors hover:bg-on-band/5 focus-visible:outline-on-band sm:py-4 md:grid-cols-[72px_minmax(0,17.5rem)_minmax(0,1fr)_24px]"
              >
                <Icon kind={row.kind} />
                <span className="flex items-center gap-2 font-display text-[1.15rem] leading-6 text-on-band sm:text-[1.3rem]">
                  <span className="flex w-3.5 shrink-0 justify-center">
                    <CaseMark kind={row.kind} />
                  </span>
                  {KIND[row.kind].label}
                </span>
                <span className="col-start-2 text-[15px] leading-6 text-on-band-muted md:col-start-3 md:text-[16.5px]">{text}</span>
                <ArrowRight aria-hidden className="hidden h-5 w-5 text-on-band-muted transition-transform group-hover:translate-x-1 group-hover:text-on-band md:block" />
              </a>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

const box = { width: 17, height: 21, rx: 2, strokeWidth: 1.6 };
const RED = 'var(--risk-red)';
const AMBER = 'var(--risk-amber)';

/** Desenele categoriilor: firul rupt, trimiterea la altă lege, legea care s-a mutat, drumurile care dau unul peste altul. */
function Icon({ kind }: { kind: CaseKind }) {
  return (
    <svg viewBox="0 0 56 34" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-8 w-[52px] text-on-band md:h-[38px] md:w-[62px]">
      {kind !== 'loc' && <rect x="1.5" y="6.5" {...box} />}
      {kind === 'lege' && (
        <>
          <rect x="37.5" y="6.5" {...box} opacity="0.55" strokeDasharray="3 3" />
          <g stroke={RED} strokeWidth="2.2">
            <path d="M19 17h7M28.5 11l3 12" />
          </g>
        </>
      )}
      {kind === 'proiect' && (
        <>
          <rect x="37.5" y="6.5" {...box} stroke={AMBER} strokeDasharray="3 3" />
          <path d="M19 17h14M29 12.5l4.5 4.5-4.5 4.5" stroke={AMBER} strokeWidth="2.2" />
        </>
      )}
      {kind === 'depasit' && (
        <>
          <rect x="31.5" y="11.5" width="15" height="19" rx="2" strokeWidth="1.6" opacity="0.55" strokeDasharray="3 3" />
          <rect x="39" y="3" width="15" height="19" rx="2" strokeWidth="1.6" fill="var(--band)" />
          <path d="M19 21h9M24 16.5l4.5 4.5-4.5 4.5" stroke={AMBER} strokeWidth="2.2" />
        </>
      )}
      {kind === 'loc' && (
        <>
          <rect x="37.5" y="6.5" {...box} />
          <path d="M3 6h9c7 0 10 11 18 11M3 17h27M3 28h9c7 0 10-11 18-11" stroke={AMBER} strokeWidth="2" />
          <circle cx="31" cy="17" r="3.2" fill={AMBER} stroke="none" />
        </>
      )}
    </svg>
  );
}
