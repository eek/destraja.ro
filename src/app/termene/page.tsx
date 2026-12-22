import type { Metadata } from 'next';
import { getTodayItems } from '@/lib/azi-data';
import { todayISO } from '@/lib/format';
import { Container } from '@/components/ui';
import TermeneClient from '@/components/home/TermeneClient';
import { getGuvernRows } from '@/lib/guvern';

const DESCRIPTION =
  'Toate termenele încă deschise la Senat și la Cameră, de la cel care se închide primul: consultările publice, unde oricine poate trimite o opinie, și amendamentele de la Cameră.';

export const metadata: Metadata = {
  alternates: { canonical: '/termene' },
  title: 'Unde poți interveni acum',
  description: DESCRIPTION,
  openGraph: { title: 'Unde poți interveni acum · destrajă.ro', description: DESCRIPTION },
};

// Toate termenele; prima pagină arată patru, în „Se închide curând”. Ordinea și zilele rămase se refac în browser pentru
// ziua de azi (src/lib/azi.ts, openDeadlines): între două actualizări, termenele trecute ies din listă.
export default async function TermenePage() {
  const builtOn = todayISO();
  // Doar proiectele cu un termen încă deschis la build, fără pașii lor din ultimele zile: lista nu-i arată.
  const items = (await getTodayItems(builtOn)).filter((i) => i.deadlines.some((d) => d.date >= builtOn)).map((i) => ({ ...i, events: [] }));
  const guvern = (await getGuvernRows(builtOn)).filter((r) => r.deschis);
  return (
    <Container className="py-10 sm:py-14">
      <header className="max-w-[46rem]">
        <h1 className="font-display text-[clamp(2.3rem,5.6vw,4rem)] font-normal leading-[1.02] tracking-[-0.03em]">Unde poți interveni acum</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-body sm:text-lg">
          Toate termenele încă deschise, la Senat și la Cameră, de la cel care se închide primul, apoi proiectele în consultare la ministere. Ultima zi e inclusă. Pe pagina proiectului găsești ce
          poți trimite și unde.
        </p>
      </header>
      <TermeneClient items={items} guvern={guvern} builtOn={builtOn} />
    </Container>
  );
}
