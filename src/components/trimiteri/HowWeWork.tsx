// „Cum am lucrat”, pe scurt: pașii și cele două unelte, cu ce e fiecare. Amănuntele sunt pe /trimiteri/metoda și pe
// /trimiteri/legi-ca-date; cifrele vin din aceleași fișiere ca acolo.

import Link from '@/components/site/Link';
import { Container, linkCls } from '@/components/ui';
import { many } from '@/components/uitate/parts';
import type { LawsAsData } from '@/lib/legi-ca-date';
import type { TrimiteriData } from '@/lib/trimiteri-shared';

export default function HowWeWork({ kpis, laws }: { kpis: TrimiteriData['kpis']; laws: LawsAsData | null }) {
  const steps = [
    { t: 'Luăm legile de azi', d: `${many(kpis.active_group.acts_total, 'lege, ordonanță sau hotărâre', 'legi, ordonanțe și hotărâri')}.` },
    { t: 'Urmăm fiecare trimitere', d: 'Un program vede dacă articolul citat mai există.' },
    { t: 'Citim proiectele', d: `${many(kpis.bills.pending_linted, 'proiect', 'proiecte')} din Parlament.` },
    { t: 'Verificăm fiecare caz', d: 'Un model AI îl compară cu sursa. Publicăm doar ce se confirmă.' },
  ];
  return (
    <section aria-labelledby="cum" className="border-t border-line">
      <Container className="py-8 sm:py-14">
        <h2 id="cum" className="scroll-mt-4 font-display text-[1.8rem] font-normal leading-[1.08] tracking-[-0.025em] text-ink sm:text-[2.4rem]">
          Cum am lucrat
        </h2>
        <ol className="mt-5 grid gap-x-10 gap-y-3 sm:mt-7 sm:gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.t} className="border-t border-line-strong pt-2.5 sm:pt-3">
              <h3 className="text-[16px] font-semibold leading-6 text-ink">
                {i + 1}. {s.t}
              </h3>
              <p className="mt-0.5 text-[15.5px] leading-6 text-body">{s.d}</p>
            </li>
          ))}
        </ol>
        {laws && (
          <dl className="mt-5 grid gap-x-10 gap-y-3 border-t border-line pt-4 sm:pt-6 sm:mt-9 lg:grid-cols-2">
            <div>
              <dt className="font-display text-[1.3rem] leading-7 text-ink">Akoma Ntoso 3.0</dt>
              <dd className="mt-1 max-w-[58ch] text-[15.5px] leading-6 text-body">
                Standardul internațional în care am scris legile ca date.
              </dd>
            </div>
            <div>
              <dt className="font-display text-[1.3rem] leading-7 text-ink">Lean 4</dt>
              <dd className="mt-1 max-w-[58ch] text-[15.5px] leading-6 text-body">
                Un program care verifică demonstrații: {many(laws.lean.theorems, 'teoremă', 'teoreme')} despre aceste legi.
              </dd>
            </div>
          </dl>
        )}
        <p className="mt-2 flex flex-wrap gap-x-8 sm:mt-5">
          <Link href="/trimiteri/metoda" className={`inline-flex min-h-11 items-center ${linkCls}`}>
            Metoda, pe larg
          </Link>
          <Link href="/trimiteri/legi-ca-date" className={`inline-flex min-h-11 items-center ${linkCls}`}>
            Legile ca date
          </Link>
        </p>
      </Container>
    </section>
  );
}
