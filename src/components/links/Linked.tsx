import type { ReactNode } from 'react';
import { getLinkMaps } from '@/lib/link-maps';
import { selfHrefs } from '@/lib/linkify';
import { normalizeId } from '@/lib/bill-ids';
import LinkedText from './LinkedText';

/**
 * Pe server: textul cu trimiterile la acte și la proiecte legate (LinkedText cu hărțile întregi). Proiectul paginii nu
 * trimite la el însuși: `slug` sau numărul lui (`billId`, „PL-x 530/2026”), oricare e la îndemână.
 */
export default async function Linked({ text, slug, billId }: { text: string | null | undefined; slug?: string | null; billId?: string | null }): Promise<ReactNode> {
  if (!text) return text ?? null;
  const maps = await getLinkMaps();
  const self = selfHrefs(slug);
  const own = billId ? maps.bills[normalizeId(billId)] : undefined;
  if (own) self.push(own);
  return <LinkedText text={text} maps={maps} self={self} />;
}
