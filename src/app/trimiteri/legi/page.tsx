import type { Metadata } from 'next';
import Link from '@/components/site/Link';
import { notFound } from 'next/navigation';
import { Container, linkCls } from '@/components/ui';
import { Bar, BarRow, PAINT, SectionTitle, nr } from '@/components/uitate/parts';
import BrokenGraph from '@/components/trimiteri/BrokenGraph';
import CaseList from '@/components/trimiteri/CaseList';
import TrimiteriNav, { NoJs, PageTitle } from '@/components/trimiteri/TrimiteriNav';
import { getTrimiteriData } from '@/lib/trimiteri';

const DESCRIPTION =
  'Articole din legi în vigoare care trimit la o lege abrogată, la un articol care nu există sau la ele însele. Fiecare caz e verificat, cu textul și linkul spre lege.';

export const metadata: Metadata = {
  alternates: { canonical: '/trimiteri/legi' },
  title: 'Greșeli de trimitere în legi în vigoare',
  description: DESCRIPTION,
  openGraph: { title: 'Greșeli de trimitere în legi în vigoare · destrajă.ro', description: DESCRIPTION },
};

/** Tipurile de semnalări automate, spuse simplu (cheile din data/trimiteri.json → breakdown). */
const BREAKDOWN_LABEL: Record<string, string> = {
  repealed_act: 'Trimit la o lege abrogată',
  repealed_unit: 'Trimit la o prevedere abrogată din altă lege',
  internal_repealed_unit: 'Trimit la o prevedere abrogată din aceeași lege',
  missing_unit: 'Trimit la o prevedere care nu există',
  stale_redirected: 'Trimit la o lege înlocuită, dar legea nouă le acoperă',
};
const sampleRo = (s: string) => s.replace(/^(\d+)\/(\d+)$/, '$1 din $2');

export default async function GreseliInLegiPage() {
  const data = await getTrimiteriData();
  if (!data) notFound();
  const { broken, cycles } = data.verified_rows;
  const ag = data.kpis.active_group;
  const wrong = broken.filter((r) => r.cl === 'b').length + cycles.length;
  const covered = broken.length - broken.filter((r) => r.cl === 'b').length;
  const breakMax = Math.max(...data.breakdown.map((b) => b.count), 1);

  return (
    <>
      <TrimiteriNav current="/trimiteri/legi" />
      <NoJs />
      <section aria-labelledby="legi-title">
        <Container className="py-10 sm:py-14">
          <PageTitle id="legi-title" title="Greșeli în legi în vigoare">
            <p>
              {nr(wrong)} de trimiteri duc la un text abrogat, la unul care nu există sau înapoi la același articol. Cine le citește nu
              mai știe ce se cere. Alte {nr(covered)} trimit la o lege înlocuită, dar legea nouă spune unde se citește acum.
            </p>
          </PageTitle>
          <div className="mt-8">
            <CaseList kind="legi" broken={broken} cycles={cycles} label="Caută în legile în vigoare" placeholder="Codul fiscal, Legea nr. 277/2010, art. 79" />
          </div>
        </Container>
      </section>

      <section aria-labelledby="in-timp" className="border-t border-line bg-sunken/60">
        <Container className="py-10 sm:py-14">
          <SectionTitle id="in-timp" lead="Unele trimiteri erau deja rupte când au fost scrise: textul la care duc fusese abrogat înainte.">
            Scrise după abrogare
          </SectionTitle>
          <div className="mt-6">
            <BrokenGraph brokenRows={broken} />
          </div>
        </Container>
      </section>

      <section aria-labelledby="semnalari" className="border-t border-line">
        <Container className="grid grid-cols-[minmax(0,1fr)] gap-8 py-10 sm:py-14 lg:grid-cols-2 lg:gap-14">
          <div>
            <SectionTitle
              id="semnalari"
              lead={`Programul a semnalat singur ${nr(ag.broken_high_precision)} de trimiteri rupte în ${nr(ag.acts_total)} de legi, ordonanțe și hotărâri. Cele mai multe nu sunt verificate, așa că aici le numărăm, dar nu le arătăm.`}
            >
              Câte mai pot fi
            </SectionTitle>
            <p className="mt-3 max-w-[66ch] text-sm leading-6 text-muted">
              În dreapta, câte s-au confirmat din cele trase la întâmplare. Ultimul rând nu intră în total: legea nouă spune că
              trimiterile la cea veche se consideră făcute la ea.{' '}
              <Link href="/trimiteri/metoda" className={linkCls}>
                Cum am lucrat
              </Link>
            </p>
          </div>
          <ul className="space-y-3 self-center">
            {data.breakdown.map((b) => (
              <BarRow key={b.key} label={BREAKDOWN_LABEL[b.key]} value={nr(b.count)} note={b.sample ? `${sampleRo(b.sample)} confirmate` : undefined}>
                <Bar
                  label={`${BREAKDOWN_LABEL[b.key]}: ${nr(b.count)}`}
                  parts={[{ value: b.count, paint: b.key === 'stale_redirected' ? PAINT.incheiat : PAINT.nemiscat }]}
                  scale={breakMax}
                  h={8}
                />
              </BarRow>
            ))}
          </ul>
        </Container>
      </section>
    </>
  );
}
