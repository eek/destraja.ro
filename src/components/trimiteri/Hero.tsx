// Primul ecran: ce înseamnă o trimitere în gol, arătat pe un caz adevărat. Amenda din Legea nr. 56/2010 e încă în lege,
// dar o parte din regula pentru care se dă a fost scoasă de Codul silvic din 2024. Întâi cade bucata, apoi se trage firul.

import { btnPrimary, btnSecondary, Container } from '@/components/ui';
import { casePath } from '@/lib/trimiteri-list';
import Wires from './Wires';
import css from './cases.module.css';

export default function Hero({ caseId }: { caseId: string | null }) {
  return (
    <section aria-labelledby="trimiteri-title" className="relative z-[2]">
      <Container className="grid items-center gap-x-12 gap-y-6 pb-3 pt-7 lg:grid-cols-[minmax(0,0.62fr)_minmax(0,1fr)] lg:pb-0 lg:pt-11 xl:gap-x-16">
        <div className="lg:-mt-24">
          <h1
            id="trimiteri-title"
            className="font-display text-[clamp(2.65rem,5.2vw,4.6rem)] font-normal leading-[0.98] tracking-[-0.035em] text-ink"
          >
            Legi care trimit&nbsp;în&nbsp;gol
          </h1>
          <p className="mt-3 text-[1.1rem] leading-7 text-body lg:mt-5 lg:text-[1.25rem]">Citează articole care nu mai există.</p>
          <p className="mt-4 flex flex-wrap gap-3 lg:mt-7">
            <a href="#cazuri" data-search="" className={`${btnPrimary} min-h-12 px-6 text-[15px]`}>
              Caută o lege
            </a>
            {caseId && (
              <a href={casePath(caseId)} data-case={caseId} className={`${btnSecondary} min-h-12 px-6 text-[15px] max-sm:sr-only`}>
                Vezi cazul
              </a>
            )}
          </p>
        </div>

        {/* Și desenul deschide cazul; butonul de alături face același lucru pentru tastatură. */}
        <div className={`${css.story} ${caseId ? 'cursor-pointer' : ''}`} data-case={caseId ?? undefined}>
          <blockquote className={`${css.sheet} ${css.quote}`}>
            <cite className="block text-sm font-semibold not-italic text-muted">Legea nr. 56/2010</cite>
            <p>
              „…încălcarea prevederilor{' '}
              <mark data-wire="from" className={css.wrong}>
                art. 5 alin. (1)
              </mark>{' '}
              […] cu <strong className="font-semibold text-ink">amendă de la 15.000 lei la 30.000 lei</strong>”
            </p>
          </blockquote>
          <div className={`${css.sheet} ${css.law}`}>
            <p className="font-display text-[1.6rem] leading-none text-ink">Art. 5</p>
            <div className={css.cut}>
              <p data-wire="to" className={css.well}>
                <span>Regula a dispărut în 2025.</span>
                <span>Amenda a rămas.</span>
              </p>
              <div aria-hidden className={css.piece}>
                <Lines widths={[100, 92, 96, 58]} />
              </div>
            </div>
            <Lines widths={[100, 94, 62]} />
          </div>
          <Wires inset={52} at={0.3} margin={8} />
        </div>
      </Container>
    </section>
  );
}

/** Text văzut de departe. */
export function Lines({ widths, className = '' }: { widths: number[]; className?: string }) {
  return (
    <span aria-hidden className={`${css.lines} ${className}`}>
      {widths.map((w, i) => (
        <i key={i} style={{ width: `${w}%` }} />
      ))}
    </span>
  );
}
