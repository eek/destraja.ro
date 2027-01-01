// Banda din capul unui proiect (/legi/[slug], /camera/[slug]), sub titlu: ce am găsit că nu se potrivește în text, cu
// legătura spre pagina cazului. Dovezile întregi rămân mai jos, în BillLintNotice.

import { Fragment } from 'react';
import { ArrowRight } from 'lucide-react';
import Link from '@/components/site/Link';
import { trackAttrs } from '@/lib/analytics';
import { casePath, type CaseKind } from '@/lib/trimiteri-list';
import type { getBillCases } from '@/lib/trimiteri';
import CaseMark from './CaseMark';

type BillCase = Awaited<ReturnType<typeof getBillCases>>[number];

/** Câte cazuri încap în cap, ca titlul, rezumatul și butoanele să rămână pe primul ecran. */
const SHOWN = 2;
const LABEL: Record<Exclude<CaseKind, 'loc'>, string> = {
  lege: 'Trimitere greșită',
  proiect: 'Greșeală în textul proiectului',
  depasit: 'Legea s-a schimbat după depunere',
};
/** Numărul unui proiect nu se rupe la cratimă („Pl-” pe un rând, „x 672/2026” pe altul). */
const Id = ({ id }: { id: string }) => <span className="whitespace-nowrap">{id}</span>;

/** „Se suprapune cu Pl-x 267/2026 și Pl-x 672/2026” (de la patru în sus, doar câte sunt); la o greșeală, și legea vizată. */
function Label({ c }: { c: BillCase }) {
  if (c.kind !== 'loc') {
    const law = c.place.split(' · ')[1];
    return (
      <span>
        {LABEL[c.kind]}
        {law && ` · ${law}`}
      </span>
    );
  }
  if (c.others.length > 3) return <span>Se suprapune cu alte {c.others.length} proiecte</span>;
  return (
    <span>
      Se suprapune cu{' '}
      {c.others.map((id, i) => (
        <Fragment key={id}>
          {i > 0 && (i === c.others.length - 1 ? ' și ' : ', ')}
          <Id id={id} />
        </Fragment>
      ))}
    </span>
  );
}

export default function CaseCallout({ cases, billId }: { cases: BillCase[]; billId: string }) {
  if (!cases.length) return null;
  const shown = cases.slice(0, SHOWN);
  const more = cases.length - shown.length;
  // Un proiect doar rămas în urmă n-are greșeli: banda e gri, nu galbenă.
  const late = cases.every((c) => c.kind === 'depasit');
  const line = late ? 'border-line' : 'border-risk-amber/35';
  return (
    <aside aria-label="Ce am găsit în textul proiectului" className={`mt-5 overflow-hidden rounded-xl border ${late ? 'border-line-strong bg-sunken' : 'border-risk-amber/60 bg-risk-amber-soft'}`}>
      <ul>
        {shown.map((c, i) => (
          <li key={c.id} className={i ? `border-t ${line}` : ''}>
            <Link
              href={casePath(c.id)}
              {...trackAttrs('case_open', { bill_id: billId, case_id: c.id })}
              className="group flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3.5 no-underline sm:flex-nowrap sm:px-5 sm:py-4"
            >
              <span className="min-w-0 flex-1 basis-full sm:basis-0">
                <span className={`flex items-center gap-2 text-sm font-semibold leading-5 ${late ? 'text-body' : 'text-risk-amber-text'}`}>
                  <CaseMark kind={c.kind} />
                  <Label c={c} />
                </span>
                <span className="mt-1 block font-display text-[1.15rem] font-semibold leading-[1.35] tracking-[-0.01em] text-ink sm:text-[1.3rem]">{c.text}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5 text-[15px] font-semibold text-link underline decoration-1 underline-offset-4 group-hover:decoration-2">
                Vezi cazul
                <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {more > 0 && (
        <a href="#verificare-trimiteri" className={`flex min-h-11 items-center border-t px-4 text-[15px] font-semibold text-link hover:underline sm:px-5 ${line}`}>
          {more === 1 ? 'Încă un caz' : `Încă ${more} cazuri`}, mai jos pe pagină
        </a>
      )}
    </aside>
  );
}
