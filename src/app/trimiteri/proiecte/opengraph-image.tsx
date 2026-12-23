import { billHeadline, getTrimiteriData, plainNote } from '@/lib/trimiteri';
import { OG_SIZE, clip } from '@/og/og';
import { trimiteriImage } from '@/og/trimiteri';

export const dynamic = 'force-static';
export const alt = 'Proiecte de corectat înainte de vot, pe destrajă.ro: proiecte din Parlament care vor să schimbe un articol abrogat, un articol care nu există sau un număr deja folosit';
export const size = OG_SIZE;
export const contentType = 'image/png';

const nr = (n: number) => n.toLocaleString('ro-RO');

export default async function Image() {
  const wrong = (await getTrimiteriData())?.verified_rows.bills.filter((r) => !r.dp) ?? [];
  const r = wrong[0];
  return trimiteriImage({
    url: 'destraja.ro/trimiteri/proiecte',
    title: 'Proiecte de corectat înainte de vot',
    lead: `${nr(wrong.length)} de greșeli de trimitere în proiectele din Parlament. La comisie se pot îndrepta; după vot, rămân în lege.`,
    card: {
      where: r ? r.bi : 'Proiecte din Parlament',
      quote: r ? clip(plainNote(billHeadline(r)), 130) : 'Trimiteri la articole care nu mai există',
      note: 'Fiecare caz are linkul spre PDF-ul oficial, la pagina cu textul.',
    },
  });
}
