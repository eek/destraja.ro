'use client';

// Panoul din dreapta în care se deschide un caz. E un <dialog> nativ: Esc îl închide, focusul rămâne în el și se întoarce
// la rândul de la care ai plecat. Săgețile stânga și dreapta trec la cazul vecin din listă.

import { useEffect, useRef } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { casePath, KIND, type CaseProof, type CaseRow } from '@/lib/trimiteri-list';
import CaseMark from './CaseMark';
import CaseProofBody from './CaseProofBody';
import ShareCase from './ShareCase';
import css from './cases.module.css';

const icon = 'inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink transition-colors hover:bg-sunken';

export default function CasePanel({
  row,
  proof,
  failed,
  place,
  onClose,
  onStep,
}: {
  row: CaseRow | undefined;
  proof: CaseProof | undefined;
  failed: boolean;
  place: [at: number, of: number];
  onClose: () => void;
  onStep: (d: 1 | -1) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const id = row?.id;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const root = document.documentElement;
    if (!id) {
      if (d.open) d.close();
      root.style.overflow = '';
      return;
    }
    if (!d.open) {
      d.showModal();
      root.style.overflow = 'hidden';
      title.current?.focus({ preventScroll: true });
    }
    body.current?.scrollTo(0, 0);
  }, [id]);
  useEffect(() => () => void (document.documentElement.style.overflow = ''), []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="caz-titlu"
      className={css.panel}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          onStep(e.key === 'ArrowRight' ? 1 : -1);
        }
      }}
    >
      {row && (
        <>
          <div className="flex shrink-0 items-center gap-3 border-b border-line bg-paper py-2 pl-5 pr-2 sm:pl-7 sm:pr-3">
            <p className={`mr-auto inline-flex min-w-0 items-center gap-2 text-[15px] font-semibold ${row.kind === 'lege' ? 'text-risk-red-text' : 'text-risk-amber-text'}`}>
              <CaseMark kind={row.kind} />
              {KIND[row.kind].one}
            </p>
            <span className="hidden text-sm tabular-nums text-muted sm:inline">
              {place[0]} din {place[1]}
            </span>
            <span className="flex">
              <button type="button" aria-label="Cazul dinainte" onClick={() => onStep(-1)} className={icon}>
                <ChevronLeft aria-hidden className="h-5 w-5" />
              </button>
              <button type="button" aria-label="Cazul următor" onClick={() => onStep(1)} className={icon}>
                <ChevronRight aria-hidden className="h-5 w-5" />
              </button>
              <button type="button" aria-label="Închide" onClick={onClose} className={icon}>
                <X aria-hidden className="h-5 w-5" />
              </button>
            </span>
          </div>
          <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-10 pt-6 sm:px-7">
            <h2 id="caz-titlu" ref={title} tabIndex={-1} style={{ outline: 'none' }} className="font-display text-[1.7rem] font-normal leading-[1.12] tracking-[-0.02em] text-ink sm:text-[2rem]">
              {row.name}
            </h2>
            <p className="mt-1.5 text-sm font-semibold text-muted">{row.place}</p>
            <p className="mt-3 text-[17px] leading-7 text-ink">{row.text}</p>
            <ShareCase key={`trimite-${row.id}`} row={row} place="panel" className="mb-6 mt-4" />
            {proof ? (
              <CaseProofBody key={row.id} id={row.id} kind={row.kind} proof={proof} />
            ) : failed ? (
              <p className="text-[15.5px] leading-6 text-body">
                Dovada nu s-a încărcat acum. O găsești și pe{' '}
                <a href={casePath(row.id)} className="font-semibold text-link underline underline-offset-4">
                  pagina cazului
                </a>
                .
              </p>
            ) : (
              <p className="text-[15.5px] text-muted">Se încarcă dovada…</p>
            )}
            <p className="mt-6 flex flex-wrap items-center gap-x-6 border-t border-line pt-3 text-sm text-muted">
              {/* Încărcare întreagă: adresa din bară e deja a cazului, iar o navigare spre ea n-ar schimba nimic. */}
              <a href={casePath(row.id)} className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-link hover:underline">
                Pagina cazului
                <ArrowRight aria-hidden className="h-4 w-4" />
              </a>
              <span className="tabular-nums">Cazul {row.id}</span>
            </p>
          </div>
        </>
      )}
    </dialog>
  );
}
