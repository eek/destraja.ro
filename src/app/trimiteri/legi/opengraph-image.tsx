import { getTrimiteriData } from '@/lib/trimiteri';
import { OG_SIZE } from '@/og/og';
import { trimiteriImage } from '@/og/trimiteri';

export const dynamic = 'force-static';
export const alt = 'Greșeli de trimitere în legi în vigoare, pe destrajă.ro: articole care trimit la o lege abrogată, la un articol care nu există sau la ele însele';
export const size = OG_SIZE;
export const contentType = 'image/png';

const nr = (n: number) => n.toLocaleString('ro-RO');

export default async function Image() {
  const v = (await getTrimiteriData())?.verified_rows;
  const n = (v?.broken.filter((r) => r.cl === 'b').length ?? 0) + (v?.cycles.length ?? 0);
  return trimiteriImage({
    url: 'destraja.ro/trimiteri/legi',
    title: 'Greșeli în legi în vigoare',
    lead: `${nr(n)} de trimiteri duc la un text abrogat, la unul care nu există sau înapoi la același articol. Fiecare, cu textul și linkul spre lege.`,
    card: {
      where: 'Codul muncii, art. 118¹',
      quote: '„… art. 3 din Legea nr. 277/2010”',
      note: 'Legea nr. 277/2010 nu mai e în vigoare. Era deja abrogată când a fost scris articolul.',
    },
  });
}
