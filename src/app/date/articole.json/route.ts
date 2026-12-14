import { getActArticles, getArticleActIds } from '@/lib/articole';
import { BUILT_AT } from '@/lib/open-data';

// Lista actelor cu articole vizate de proiecte în curs: /date/articole.json; detaliile, în /date/articole/<id>.json.
export const dynamic = 'force-static';

export async function GET() {
  const acts = [];
  for (const id of await getArticleActIds()) {
    const a = (await getActArticles(id))!;
    const units = Object.values(a.units);
    acts.push({
      id: a.id,
      portal_id: a.portal_id,
      reference: a.reference,
      articles: units.length,
      bills: new Set(units.flat().map((b) => b.slug)).size,
      url: `/date/articole/${id}.json`,
    });
  }
  acts.sort((x, y) => y.bills - x.bills || x.portal_id - y.portal_id);
  return Response.json({ schema: 1, generated_at: BUILT_AT, acts });
}
