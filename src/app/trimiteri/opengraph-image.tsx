import { getTrimiteriData } from '@/lib/trimiteri';
import { OG_SIZE } from '@/og/og';
import { trimiteriImage } from '@/og/trimiteri';

export const dynamic = 'force-static';
export const alt = 
  'Trimiteri rupte în legislație, pe destrajă.ro: legi în vigoare care trimit la articole abrogate sau inexistente și proiecte din Parlament cu aceeași problemă, verificate caz cu caz';
export const size = OG_SIZE;
export const contentType = 'image/png';

const nr = (n: number) => n.toLocaleString('ro-RO');

export default async function Image() {
  const data = await getTrimiteriData();
  // Doar cele rupte efectiv; cele acoperite de o clauză de redirecționare (cl = 'r') nu sunt rupte.
  const laws = data?.verified_rows.broken.filter((r) => r.cl === 'b').length ?? 0;
  // Fără proiectele depășite de o lege nouă: acelea erau corecte când au fost depuse.
  const bills = data?.verified_rows.bills.filter((r) => !r.dp).length ?? 0;
  return trimiteriImage({
    url: 'destraja.ro/trimiteri',
    title: 'Legi care trimit la articole care nu mai există',
    lead: `${nr(laws)} trimiteri rupte în legile în vigoare și ${nr(bills)} greșeli de trimitere în proiectele din Parlament, fiecare cu textul și sursa.`,
    card: {
      where: 'Legea nr. 265/2022, art. 90',
      quote: '„… sunt cele prevăzute la art. 90”',
      note: 'Articolul 90 trimite la el însuși, așa cum a apărut în Monitorul Oficial.',
    },
  });
}
