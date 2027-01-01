import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Container, linkCls } from '@/components/ui';
import { many } from '@/components/uitate/parts';
import CaseMark from '@/components/trimiteri/CaseMark';
import { kindTone, QuoteText } from '@/components/trimiteri/CaseProofBody';
import TrimiteriNav, { PageTitle } from '@/components/trimiteri/TrimiteriNav';
import { getCases } from '@/lib/trimiteri';
import { casePath, KIND, KINDS } from '@/lib/trimiteri-list';

// Toate cazurile, scrise întregi în pagină: pentru motoarele de căutare, pentru cine n-are JavaScript și pentru Ctrl+F.
// Fiecare caz are și pagina lui (/trimiteri/bc-0055), spre care trimit rândurile din /trimiteri; cu JavaScript, ele deschid panoul.

const DESCRIPTION = 'Lista întreagă a trimiterilor greșite găsite în legi și în proiectele din Parlament, fiecare cu textul citat și cu sursa oficială.';

export const metadata: Metadata = {
  alternates: { canonical: '/trimiteri/cazuri' },
  title: 'Toate trimiterile greșite, pe o pagină',
  description: DESCRIPTION,
  openGraph: { title: 'Toate trimiterile greșite, pe o pagină · destrajă.ro', description: DESCRIPTION },
};

export default async function CazuriPage() {
  const { rows, proofs } = await getCases();
  if (!rows.length) notFound();
  return (
    <>
      <TrimiteriNav current="/trimiteri/cazuri" />
      <Container className="py-10 sm:py-14">
        <PageTitle id="cazuri-title" title="Toate cazurile">
          <p>{many(rows.length, 'caz verificat', 'cazuri verificate')}, cu textul exact și sursa fiecăruia.</p>
        </PageTitle>
        <ul className="mt-4 flex flex-wrap gap-x-7">
          {KINDS.map((k) => (
            <li key={k}>
              <a href={`#${KIND[k].param}`} className={`inline-flex min-h-11 items-center gap-2 ${linkCls}`}>
                <CaseMark kind={k} />
                {KIND[k].label}
              </a>
            </li>
          ))}
        </ul>
        {KINDS.map((k) => (
          <section key={k} aria-labelledby={KIND[k].param} className={`mt-10 ${kindTone(k)}`}>
            <h2 id={KIND[k].param} className="scroll-mt-4 font-display text-[1.6rem] leading-tight text-ink sm:text-[2rem]">
              {KIND[k].label}
            </h2>
            <p className="mt-1 text-[15.5px] text-body">{KIND[k].note}</p>
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {rows
                .filter((r) => r.kind === k)
                .map((r) => {
                  const p = proofs[r.id];
                  return (
                    <li key={r.id} id={r.id} className="py-4">
                      <h3 className="font-display text-[1.14rem] font-semibold text-ink">{r.name}</h3>
                      <p className="text-sm text-muted">{r.place}</p>
                      <p className="mt-1 max-w-[78ch]">{r.text}</p>
                      {p.quotes.slice(0, 1).map((q) => (
                        <blockquote key={q.label} className="mt-1 max-w-[78ch] text-[15px] leading-6 text-muted">
                          <QuoteText quote={q} />
                        </blockquote>
                      ))}
                      <p className="mt-1 flex flex-wrap gap-x-5 text-[15px]">
                        <a href={casePath(r.id)} className={linkCls}>
                          Pagina cazului
                        </a>
                        {[...(p.bills ?? []).map((b) => ({ label: b.id, href: b.href })), ...p.links].map((l) => (
                          <a key={l.href} href={l.href} className={linkCls}>
                            {l.label}
                          </a>
                        ))}
                      </p>
                    </li>
                  );
                })}
            </ul>
          </section>
        ))}
      </Container>
    </>
  );
}
