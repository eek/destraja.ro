import type { Metadata } from 'next';
import { changeMonths } from '@/lib/changelog-months';
import ChangeMonthPage from '@/components/site/ChangeMonthPage';

export const metadata: Metadata = {
  alternates: { canonical: '/noutati' },
  title: 'Ce e nou',
  description: 'Ce am adăugat, schimbat și corectat pe destrajă.ro, pe înțelesul tuturor, cel mai nou întâi.',
  openGraph: { title: 'Ce e nou · destrajă.ro', description: 'Ce am adăugat, schimbat și corectat pe destrajă.ro, pe înțelesul tuturor, cel mai nou întâi.' },
};

export default function ChangelogPage() {
  return <ChangeMonthPage month={changeMonths()[0].key} />;
}
