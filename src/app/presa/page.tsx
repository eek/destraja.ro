import type { Metadata } from 'next';
import { getAllBills, toLite } from '@/lib/bills';
import { getPressCoverage, oncePerArticle } from '@/lib/press-coverage';
import { addDays, todayISO } from '@/lib/format';
import { PRESS_RECENT_DAYS } from '@/lib/stats';
import PressClient from '@/components/data/PressClient';
import type { Coverage } from '@/components/data/PressCoverage';

// Câte articole sunt în pagină; restul vin din /presa/articole.json.
const SHOWN = 8;

export const metadata: Metadata = {
  alternates: { canonical: '/presa' },
  title: 'Camera de presă',
  description: 'Partidele inițiatorilor, coalițiile, avizele negative CES, ce scrie presa și tabelul complet al proiectelor din consultare, cu rezumat de presă și export CSV.',
};

export default async function PressPage() {
  const [bills, articles] = await Promise.all([getAllBills(), getPressCoverage()]);
  const today = todayISO();
  const since = addDays(today, 1 - PRESS_RECENT_DAYS);
  const once = oncePerArticle(articles);
  const coverage: Coverage = {
    first: articles.slice(0, SHOWN),
    total: once.length,
    bills: new Set(articles.map((a) => a.href)).size,
    outlets: new Set(articles.map((a) => a.outlet)).size,
    recent: once.flatMap((a) => (a.publishedAt && a.publishedAt >= since ? [a.publishedAt] : [])),
  };
  return <PressClient bills={bills.map(toLite)} coverage={coverage} builtOn={today} />;
}
