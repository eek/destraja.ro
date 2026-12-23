import type { Metadata } from 'next';
import { ArrowRight } from 'lucide-react';
import Link from '@/components/site/Link';
import { Container, linkCls, panel } from '@/components/ui';
import { nr } from '@/components/uitate/parts';
import CaseSearch, { type CaseHit } from '@/components/trimiteri/CaseSearch';
import OldAnchors from '@/components/trimiteri/OldAnchors';
import { NoJs } from '@/components/trimiteri/TrimiteriNav';
import { BrokenFindingCard, selfReferenceHeadline } from '@/components/trimiteri/FindingCards';
import { getLawsAsData } from '@/lib/legi-ca-date';
import {
  BILL_CHECK_LABEL,
  BROKEN_CHECK_LABEL,
  OVERTAKEN_LABEL,
  billHeadline,
  brokenHeadline,
  conflictHeadline,
  conflictLabel,
  getTrimiteriData,
  matchesQuery,
  plainNote,
  supText,
  type TrimiteriData,
} from '@/lib/trimiteri';

const DESCRIPTION =
  'Legi în vigoare și proiecte din Parlament care trimit la articole abrogate sau care nu există. Fiecare caz publicat e verificat, cu textul exact și linkul spre lege sau spre PDF-ul oficial.';

export const metadata: Metadata = {
  alternates: { canonical: '/trimiteri' },
  title: 'Legi care trimit la articole care nu mai există',
  description: DESCRIPTION,
  openGraph: { title: 'Legi care trimit la articole care nu mai există · destrajă.ro', description: DESCRIPTION },
};

/** Toate cazurile, cât le trebuie căutării: propoziția, eticheta, pagina lor și cuvintele care nu se văd în propoziție. */
function allCases({ verified_rows: v }: TrimiteriData): CaseHit[] {
  return [
    ...v.broken.map((r) => ({
      href: `/trimiteri/legi#${r.id}`,
      chip: r.cl === 'r' ? 'Trimite la o lege înlocuită' : BROKEN_CHECK_LABEL[r.ch],
      title: supText(brokenHeadline(r)),
      hay: `${r.sc} ${r.tc}`,
    })),
    ...v.cycles.map((r) => ({ href: `/trimiteri/legi#${r.id}`, chip: 'Trimite la el însuși', title: supText(selfReferenceHeadline(r)), hay: r.ns.map((n) => n.c).join(' ') })),
    ...v.bills.map((r) => ({
      href: `/trimiteri/proiecte#${r.id}`,
      chip: `${r.bi} · ${r.dp ? OVERTAKEN_LABEL : BILL_CHECK_LABEL[r.ch]}`,
      title: plainNote(billHeadline(r)),
      hay: `${r.bt} ${r.tc}`,
    })),
    ...(v.conflicts ?? []).map((c) => ({
      href: `/trimiteri/suprapuneri#${c.id}`,
      chip: `${c.bills.map((b) => b.bill_id).join(', ')} · ${conflictLabel(c)}`,
      title: supText(conflictHeadline(c)),
      hay: c.target_cite,
    })),
  ];
}

export default async function TrimiteriPage() {
  const [data, laws] = await Promise.all([getTrimiteriData(), getLawsAsData()]);
  if (!data) {
    return (
      <Container className="py-16">
        <p className="text-sm text-muted">Datele pentru această pagină nu au fost generate încă.</p>
      </Container>
    );
  }
  const v = data.verified_rows;
  const conflicts = v.conflicts ?? [];
  const cases = allCases(data);
  const broken = v.broken.filter((r) => r.cl === 'b');
  const covered = v.broken.length - broken.length;
  const wrongBills = v.bills.filter((r) => !r.dp).length;
  const overtaken = v.bills.length - wrongBills;
  const example = broken.find((r) => r.ss === 'cod-amenajarii-2026') ?? broken[0];
  // Doar exemple care chiar găsesc ceva în datele de azi.
  const examples = ['Codul fiscal', 'Legea nr. 143/2000', v.bills[0]?.bi, 'Codul muncii']
    .filter((e): e is string => Boolean(e) && cases.some((c) => matchesQuery(`${c.title} ${c.chip} ${c.hay}`, e!)))
    .slice(0, 3);

  const cards = [
    {
      href: '/trimiteri/legi',
      ids: ['legi', 'rupte', 'autoreferinte'],
      title: 'Greșeli în legi în vigoare',
      count: broken.length + v.cycles.length,
      text: `Articole care trimit la o lege abrogată, la un articol care nu există sau la ele însele.${covered ? ` Alte ${nr(covered)} trimit la o lege înlocuită, dar legea nouă le acoperă.` : ''}`,
    },
    {
      href: '/trimiteri/proiecte',
      ids: ['proiecte'],
      title: 'Proiecte de corectat înainte de vot',
      count: v.bills.length,
      text: `${nr(wrongBills)} de greșeli și ${nr(overtaken)} de cazuri în care legea s-a schimbat după ce proiectul a fost depus.`,
    },
    {
      href: '/trimiteri/suprapuneri',
      ids: ['conflicte', 'graf'],
      title: 'Proiecte care schimbă același text',
      count: conflicts.length,
      text: 'Prevederile pe care două sau mai multe proiecte vor să le schimbe deodată, pe o hartă și într-o listă.',
    },
    {
      href: '/trimiteri/legi-ca-date',
      ids: ['formal', 'detalii'],
      title: 'Legile ca date',
      count: null,
      text: `Cum arată o lege scrisă ca să o poată citi un program, lângă textul ei. Cu ${laws?.files.length ?? 0} de fișiere de descărcat.`,
    },
  ].filter((c) => c.href !== '/trimiteri/legi-ca-date' || laws);

  return (
    <>
      <OldAnchors />
      <NoJs />
      <section aria-labelledby="trimiteri-title">
        <Container className="grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-10 py-10 sm:py-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
          <div className="min-w-0">
            <h1
              id="trimiteri-title"
              className="font-display text-[clamp(2.2rem,4.6vw,3.4rem)] font-normal leading-[1.04] tracking-[-0.03em] text-ink [text-wrap:balance]"
            >
              Legi care trimit la articole care nu mai există
            </h1>
            <p className="mt-5 max-w-[54ch] text-[17px] leading-7 text-body">
              O lege spune „potrivit art. 7 din Legea X”, dar art. 7 a fost abrogat sau n-a existat niciodată. Aici sunt{' '}
              {nr(cases.length)} de cazuri din legi și din proiecte, verificate unul câte unul, cu textul și sursa.
            </p>
            {/* Adresele vechi ale listei complete. */}
            <span id="verificate" className="block scroll-mt-24" aria-hidden />
            <div id="toate" className="mt-7 max-w-xl scroll-mt-24">
              <CaseSearch cases={cases} examples={examples} />
            </div>
          </div>
          {example && (
            <div className="min-w-0 self-start">
              <p className="mb-2 text-sm font-semibold text-muted">Un exemplu</p>
              <BrokenFindingCard r={example} framed />
            </div>
          )}
        </Container>
      </section>

      <section aria-label="Ce găsești aici" className="border-y border-line bg-sunken/60">
        <Container className="py-10 sm:py-14">
          <ul className={`${panel} grid overflow-hidden md:grid-cols-2`}>
            {cards.map((c, i) => (
              <li
                key={c.href}
                className={`relative border-line ${i > 0 ? 'border-t' : ''} ${i === 1 ? 'md:border-t-0' : ''} ${i % 2 === 1 ? 'md:border-l' : ''}`}
              >
                {c.ids.map((id) => (
                  <span key={id} id={id} className="absolute -top-24" aria-hidden />
                ))}
                <Link href={c.href} className="group flex h-full flex-col p-5 transition-colors hover:bg-sunken/50 focus-visible:-outline-offset-2 sm:p-7">
                  <span className="flex items-baseline justify-between gap-4">
                    <span className="font-display text-[1.35rem] leading-[1.25] text-ink decoration-1 underline-offset-4 group-hover:underline sm:text-[1.5rem]">
                      {c.title}
                    </span>
                    {c.count === null ? (
                      <ArrowRight aria-hidden className="h-5 w-5 shrink-0 self-center text-muted" />
                    ) : (
                      <span className="font-display text-[1.5rem] leading-none tabular-nums text-muted sm:text-[1.7rem]">{nr(c.count)}</span>
                    )}
                  </span>
                  <span className="mt-2 block max-w-[52ch] text-[15px] leading-6 text-body">{c.text}</span>
                </Link>
              </li>
            ))}
          </ul>
          <span id="metodologie" className="block scroll-mt-24" aria-hidden />
          <p id="cum" className="mt-6 max-w-[72ch] scroll-mt-24 text-[15px] leading-7 text-body">
            Un program caută trimiterile rupte, iar un model AI verifică separat fiecare caz înainte să-l publicăm: la legi pe textul din
            arhivă, la proiecte pe PDF-ul oficial.{' '}
            <Link href="/trimiteri/metoda" className={linkCls}>
              Cum am lucrat și cât de des greșește programul
            </Link>
          </p>
        </Container>
      </section>
    </>
  );
}
