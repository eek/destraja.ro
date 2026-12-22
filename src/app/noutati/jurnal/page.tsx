import type { Metadata } from 'next';
import Link from '@/components/site/Link';
import ChangeJournal from '@/components/site/ChangeJournal';
import { Container, linkCls } from '@/components/ui';
import { getJournal } from '@/lib/jurnal';

export const metadata: Metadata = {
  alternates: { canonical: '/noutati/jurnal' },
  title: 'Jurnalul complet al schimbărilor',
  description: 'Fiecare schimbare făcută pe destrajă.ro de la lansare, câte un rând, pe zile.',
  robots: { index: false, follow: true },
};

export default async function JournalPage() {
  return (
    <Container className="py-12 sm:py-16">
      <ChangeJournal days={await getJournal()} />
      <p className="mt-10">
        <Link href="/noutati" className={linkCls}>
          Ce e nou, pe scurt
        </Link>
      </p>
    </Container>
  );
}
