import type { Metadata } from 'next';
import { getAllBills, toLite } from '@/lib/bills';
import { getChamberPress } from '@/lib/camera-press';
import { pressCheckedAt } from '@/lib/press';
import { todayISO } from '@/lib/format';
import PressClient from '@/components/data/PressClient';
import type { CoverageItem } from '@/components/data/PressCoverage';

export const metadata: Metadata = {
  alternates: { canonical: '/presa' },
  title: 'Camera de presă',
  description: 'Partidele inițiatorilor, coalițiile, avizele negative CES, ce scrie presa și tabelul complet al proiectelor din consultare, cu rezumat de presă și export CSV.',
};

export default async function PressPage() {
  const bills = await getAllBills();
  // Presa de la Senat și de la Cameră (proiectele cu analiză, inclusiv legile ieșite din ele).
  const sources = [
    ...bills.map((b) => ({ id: b.id, href: `/legi/${b.slug}`, plainTitle: b.analysis.consensus.plainTitle, riskLevel: b.analysis.consensus.riskLevel, news: b.news })),
    ...(await getChamberPress()).values(),
  ];
  const coverage: CoverageItem[] = sources
    .flatMap((b) =>
      (b.news?.articles ?? []).map((a) => ({
        ...a,
        billId: b.id,
        href: b.href,
        plainTitle: b.plainTitle,
        riskLevel: b.riskLevel,
        checkedAt: pressCheckedAt(b.news!),
      })),
    )
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') || a.billId.localeCompare(b.billId, 'ro', { numeric: true }));
  return <PressClient bills={bills.map(toLite)} coverage={coverage} builtOn={todayISO()} />;
}
