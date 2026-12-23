import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import CaseExplorer from '@/components/trimiteri/CaseExplorer';
import Hero from '@/components/trimiteri/Hero';
import HowWeWork from '@/components/trimiteri/HowWeWork';
import SameSpot from '@/components/trimiteri/SameSpot';
import WhereItBreaks from '@/components/trimiteri/WhereItBreaks';
import { getLawsAsData } from '@/lib/legi-ca-date';
import { getCases, getTrimiteriData } from '@/lib/trimiteri';
import { caseIdAt, TOPICS } from '@/lib/trimiteri-cases';
import { EXAMPLES, HERO_CASE, SAME_SPOT } from '@/lib/trimiteri-topics';

const DESCRIPTION =
  'Legi în vigoare și proiecte din Parlament care citează articole dispărute sau care n-au existat. Cauți legea care te interesează și vezi textul exact, cu sursa oficială.';

export const metadata: Metadata = {
  alternates: { canonical: '/trimiteri' },
  title: 'Legi care trimit la articole care nu mai există',
  description: DESCRIPTION,
  openGraph: { title: 'Legi care trimit în gol · destrajă.ro', description: DESCRIPTION },
};

export default async function TrimiteriPage() {
  const [data, { rows }, laws] = await Promise.all([getTrimiteriData(), getCases(), getLawsAsData()]);
  if (!data || !rows.length) notFound();

  const examples = EXAMPLES.flatMap(({ kind, at, text }) => {
    const id = caseIdAt(data, at);
    const own = rows.find((r) => r.id === id && r.kind === kind);
    const row = own ?? rows.find((r) => r.kind === kind);
    return row ? [{ row, text: own ? text : `${row.name}: ${row.text}` }] : [];
  });
  // Când unul dintre cele trei proiecte iese, povestea nu mai e adevărată și secțiunea dispare.
  const spot = data.verified_rows.conflicts?.find((c) => c.id === SAME_SPOT.id);
  const slips = Object.entries(SAME_SPOT.slips).flatMap(([slug, text]) => {
    const bill = spot?.bills.find((b) => b.slug === slug);
    return bill ? [{ bill: bill.bill_id, text }] : [];
  });
  const topics = TOPICS.filter((t) => rows.some((r) => r.topic === t));

  return (
    <>
      <Hero caseId={caseIdAt(data, HERO_CASE)} />
      <WhereItBreaks examples={examples} />
      <CaseExplorer rows={rows} topics={topics} />
      {slips.length === 3 && (
        <SameSpot
          caseId={SAME_SPOT.id}
          slips={slips}
          place={SAME_SPOT.place}
          law={SAME_SPOT.law}
          total="Toate suprapunerile"
        />
      )}
      <HowWeWork kpis={data.kpis} laws={laws} />
    </>
  );
}
