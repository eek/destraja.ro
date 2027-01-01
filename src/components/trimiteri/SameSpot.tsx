'use client';

// „Trei proiecte, același loc în lege”: cum arată o suprapunere, pe cazul trotinetelor electrice.

import { useEffect, useRef } from 'react';
import { Container } from '@/components/ui';
import { casePath } from '@/lib/trimiteri-list';
import Wires from './Wires';
import css from './cases.module.css';

export default function SameSpot({ caseId, slips, place, law, total }: { caseId: string; slips: { bill: string; text: string }[]; place: string; law: string; total: string }) {
  const ref = useRef<HTMLDivElement>(null);

  // Desenul e gata de la început; cine derulează până la el îl vede făcându-se. Clasa se pune doar după prima derulare și
  // doar dacă secțiunea e încă sub ecran, ca pagina tipărită sau capturată să nu rămână goală.
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let watch: IntersectionObserver | null = null;
    const arm = () => {
      if (el.getBoundingClientRect().top < window.innerHeight * 0.95) return;
      el.classList.add(css.waiting);
      watch = new IntersectionObserver(
        ([e]) => {
          if (!e.isIntersecting) return;
          el.classList.remove(css.waiting);
          el.classList.add(css.landed);
          watch?.disconnect();
        },
        { threshold: 0.35 },
      );
      watch.observe(el);
    };
    window.addEventListener('scroll', arm, { once: true, passive: true });
    return () => {
      window.removeEventListener('scroll', arm);
      watch?.disconnect();
    };
  }, []);

  return (
    <section aria-labelledby="acelasi-loc" className="overflow-x-clip border-t border-line bg-sunken/60">
      <Container className="grid items-center gap-x-16 gap-y-4 py-7 sm:gap-y-7 sm:py-14 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="lg:order-2">
          <h2 id="acelasi-loc" className="font-display text-[1.8rem] font-normal leading-[1.08] tracking-[-0.025em] text-ink sm:text-[2.4rem]">
            Trei proiecte, același loc în lege
          </h2>
          <p className="mt-3 max-w-[40ch] text-[16.5px] leading-7 text-body">
            Toate vor să fie alineatul {place}, dar un alineat nu poate avea trei texte.
          </p>
          <p className="mt-2 flex flex-wrap gap-x-7">
            <a href={casePath(caseId)} data-case={caseId} className={link}>
              Vezi cazul
            </a>
            <a href="/trimiteri/cazuri#suprapuneri" data-kind="loc" className={link}>
              {total}
            </a>
          </p>
        </div>
        <div ref={ref} className={`${css.pile} ${css.amber}`}>
          {slips.map((s) => (
            <p key={s.bill} data-wire="from" className={`${css.sheet} ${css.slip}`}>
              <b className="block text-[13.5px] font-semibold leading-5 text-muted">{s.bill}</b>
              <span className="mt-0.5 block font-display text-[1.06rem] leading-[1.28] text-ink sm:mt-2 sm:text-[1.15rem]">{s.text}</span>
            </p>
          ))}
          <div className={`${css.sheet} ${css.slot}`}>
            <div data-wire="to" className={css.well}>
              {place}
            </div>
            <p className="text-sm font-semibold text-muted">{law}</p>
          </div>
          <Wires drop />
        </div>
      </Container>
    </section>
  );
}

const link = 'inline-flex min-h-11 items-center font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2';
