import type { Metadata } from 'next';
import Link from '@/components/site/Link';
import { notFound } from 'next/navigation';
import { Container, linkCls } from '@/components/ui';
import { nr } from '@/components/uitate/parts';
import CaseList from '@/components/trimiteri/CaseList';
import TrimiteriNav, { NoJs, PageTitle } from '@/components/trimiteri/TrimiteriNav';
import { getTrimiteriData } from '@/lib/trimiteri';

const DESCRIPTION =
  'Proiecte aflate acum în Parlament care vor să schimbe un articol abrogat, un articol care nu există sau un număr deja folosit. Fiecare caz are linkul spre PDF-ul oficial, la pagina cu textul.';

export const metadata: Metadata = {
  alternates: { canonical: '/trimiteri/proiecte' },
  title: 'Proiecte de corectat înainte de vot',
  description: DESCRIPTION,
  openGraph: { title: 'Proiecte de corectat înainte de vot · destrajă.ro', description: DESCRIPTION },
};

export default async function ProiecteDeCorectatPage() {
  const data = await getTrimiteriData();
  if (!data) notFound();
  const { bills } = data.verified_rows;
  const wrong = bills.filter((r) => !r.dp).length;

  return (
    <>
      <TrimiteriNav current="/trimiteri/proiecte" />
      <NoJs />
      <section aria-labelledby="proiecte-title">
        <Container className="py-10 sm:py-14">
          <PageTitle id="proiecte-title" title="Proiecte de corectat înainte de vot">
            <p>
              O trimitere greșită dintr-un proiect se poate îndrepta la comisie. După vot, rămâne în lege. Am găsit {nr(wrong)} de
              greșeli în proiectele aflate acum în dezbatere.
            </p>
            <p>
              Alte {nr(bills.length - wrong)} de cazuri nu sunt greșeli ale autorilor: proiectul era corect la depunere, dar legea s-a
              schimbat între timp și textul trebuie adus la zi.{' '}
              <Link href="/trimiteri/metoda" className={linkCls}>
                Cum am verificat
              </Link>
            </p>
          </PageTitle>
          <div className="mt-8">
            <CaseList kind="proiecte" bills={bills} label="Caută în proiectele din Parlament" placeholder="Pl-x 138/2026, B606/2026 sau Codul fiscal" />
          </div>
        </Container>
      </section>
    </>
  );
}
