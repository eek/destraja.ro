import { conflictHeadline, getTrimiteriData, plainNote } from '@/lib/trimiteri';
import { OG_SIZE, clip } from '@/og/og';
import { trimiteriImage } from '@/og/trimiteri';

export const dynamic = 'force-static';
export const alt = 'Proiecte care schimbă același text, pe destrajă.ro: harta prevederilor pe care două sau mai multe proiecte vor să le schimbe deodată';
export const size = OG_SIZE;
export const contentType = 'image/png';

const nr = (n: number) => n.toLocaleString('ro-RO');

export default async function Image() {
  const all = (await getTrimiteriData())?.verified_rows.conflicts ?? [];
  const c = all.find((x) => x.conflict_kind === 'concurrent_insert_collision' && x.divergent_texts) ?? all[0];
  return trimiteriImage({
    url: 'destraja.ro/trimiteri/suprapuneri',
    title: 'Proiecte care schimbă același text',
    lead: `În ${nr(all.length)} de locuri din legi, două sau mai multe proiecte din Parlament schimbă aceeași prevedere.`,
    card: {
      where: c ? c.bills.map((b) => b.bill_id).join(' și ') : 'Proiecte din Parlament',
      quote: c ? clip(plainNote(conflictHeadline(c)), 130) : 'Aceeași prevedere, texte diferite',
      note: 'Dacă trec amândouă, legea finală depinde de ordinea în care sunt adoptate.',
    },
  });
}
