import { getTrimiteriData } from '@/lib/trimiteri';
import { OG_SIZE } from '@/og/og';
import { trimiteriImage } from '@/og/trimiteri';

export const dynamic = 'force-static';
export const alt = 'Cum căutăm trimiterile rupte din legi, pe destrajă.ro: un program le găsește, apoi fiecare caz e verificat separat';
export const size = OG_SIZE;
export const contentType = 'image/png';

const pct = (v: number) => `${Math.round(v * 100)}%`;

export default async function Image() {
  const k = (await getTrimiteriData())?.kpis;
  return trimiteriImage({
    url: 'destraja.ro/trimiteri/metoda',
    title: 'Cum căutăm trimiterile rupte',
    lead: 'Un program citește legile și proiectele și găsește trimiterile care par rupte. Apoi fiecare caz e verificat separat.',
    card: {
      where: 'Din semnalările trase la întâmplare s-au confirmat',
      quote: `${pct(k?.active_group.precision ?? 0)} la legi, ${pct(k?.bills.precision ?? 0)} la proiecte`,
      note: 'De aceea publicăm doar cazurile verificate, nu tot ce semnalează programul.',
    },
  });
}
