import { many } from '@/components/uitate/parts';
import { getCases } from '@/lib/trimiteri';
import { OG_SIZE } from '@/og/og';
import { trimiteriImage } from '@/og/trimiteri';

export const dynamic = 'force-static';
export const alt =
  'Legi care trimit în gol, pe destrajă.ro: Legea nr. 56/2010 dă amendă pentru o regulă care a dispărut în 2025';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image() {
  const { rows } = await getCases();
  return trimiteriImage({
    url: 'destraja.ro/trimiteri',
    title: 'Legi care trimit\u00a0în\u00a0gol',
    lead: `Citează articole care nu mai există. ${many(rows.length, 'caz verificat', 'cazuri verificate')}, în legi și în proiecte, cu textul și sursa.`,
    card: {
      where: 'Legea nr. 56/2010, art. 8',
      quote: '„…încălcarea prevederilor art. 5 alin. (1) […] cu amendă de la 15.000 lei la 30.000 lei”',
      note: 'Regula a dispărut în 2025. Amenda a rămas.',
    },
  });
}
