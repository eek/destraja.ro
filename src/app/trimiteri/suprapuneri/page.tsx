import type { Metadata } from 'next';
import Link from '@/components/site/Link';
import { notFound } from 'next/navigation';
import { Container, linkCls } from '@/components/ui';
import { SectionTitle, nr } from '@/components/uitate/parts';
import CaseList from '@/components/trimiteri/CaseList';
import ConflictMap from '@/components/trimiteri/ConflictMap';
import TrimiteriNav, { NoJs, PageTitle } from '@/components/trimiteri/TrimiteriNav';
import { getTrimiteriData } from '@/lib/trimiteri';

const DESCRIPTION =
  'Harta prevederilor pe care două sau mai multe proiecte din Parlament vor să le schimbe în același timp, cu ce propune fiecare și linkul spre PDF-ul oficial.';

export const metadata: Metadata = {
  alternates: { canonical: '/trimiteri/suprapuneri' },
  title: 'Proiecte care schimbă același text',
  description: DESCRIPTION,
  openGraph: { title: 'Proiecte care schimbă același text · destrajă.ro', description: DESCRIPTION },
};

export default async function SuprapuneriPage() {
  const data = await getTrimiteriData();
  const conflicts = data?.verified_rows.conflicts ?? [];
  if (!conflicts.length) notFound();
  const acts = new Set(conflicts.map((c) => c.target_slug)).size;

  return (
    <>
      <TrimiteriNav current="/trimiteri/suprapuneri" />
      <NoJs />
      <section aria-labelledby="harta-title">
        <Container className="py-10 max-md:pb-8 sm:py-14">
          <PageTitle id="harta-title" title="Proiecte care schimbă același text">
            <p>
              În {nr(conflicts.length)} de locuri din {nr(acts)} de legi, două sau mai multe proiecte schimbă aceeași prevedere. Dacă trec
              amândouă, legea poate ajunge cu două alineate cu același număr sau un text îl șterge pe celălalt. Comisiile le pot discuta
              împreună.{' '}
              <Link href="/trimiteri/metoda" className={linkCls}>
                Cum am verificat
              </Link>
            </p>
            <p className="text-sm text-muted md:hidden">Harta se vede doar pe un ecran mai lat. Aici ai lista întreagă.</p>
          </PageTitle>
          <div className="mt-8 hidden md:block">
            <ConflictMap conflicts={conflicts} />
          </div>
        </Container>
      </section>

      <section aria-labelledby="lista" className="border-t border-line bg-sunken/60">
        <Container className="py-10 sm:py-14">
          <SectionTitle id="lista" lead="Fiecare caz, cu ce propune fiecare proiect și linkul spre PDF-ul oficial, la pagina cu textul.">
            Toate cazurile
          </SectionTitle>
          <div className="mt-6">
            <CaseList kind="suprapuneri" conflicts={conflicts} label="Caută în proiectele care schimbă același text" placeholder="Codul muncii, Pl-x 353/2026, art. 260" />
          </div>
        </Container>
      </section>
    </>
  );
}
