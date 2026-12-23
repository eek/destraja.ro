import { getLawsAsData } from '@/lib/legi-ca-date';
import { OG_SIZE } from '@/og/og';
import { trimiteriImage } from '@/og/trimiteri';

export const dynamic = 'force-static';
export const alt = 'Legile ca date, pe destrajă.ro: textul din lege lângă XML-ul Akoma Ntoso, fișiere de descărcat și ce a verificat Lean 4';
export const size = OG_SIZE;
export const contentType = 'image/png';

const nr = (n: number) => n.toLocaleString('ro-RO');

export default async function Image() {
  const d = await getLawsAsData();
  return trimiteriImage({
    url: 'destraja.ro/trimiteri/legi-ca-date',
    title: 'Legile ca date',
    lead: `${nr(d?.whole.acts ?? 0)} de legi, ordonanțe și hotărâri, scrise ca să le poată citi un program. Textul, XML-ul și fișierele de descărcat.`,
    card: {
      where: 'Legea nr. 265/2022, art. 90, în XML',
      quote: '<article eId="art_90"> … <ref href="#art_90">',
      note: 'Trimiterea și articolul au aceeași adresă: articolul trimite la el însuși.',
    },
  });
}
