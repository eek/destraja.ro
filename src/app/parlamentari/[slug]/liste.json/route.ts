import { getMpListSlugs, getMpListsFile } from '@/lib/liste-data';

// Restul proiectelor semnate și al voturilor unui parlamentar, după primele rânduri din pagină (src/lib/liste.ts):
// /parlamentari/<slug>/liste.json, citit în browser la „Arată toate”. Fișier static, făcut la build, doar pentru cei
// cu liste mai lungi decât începutul din pagină.
export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams() {
  return (await getMpListSlugs()).map((slug) => ({ slug }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await getMpListsFile(slug);
  return data ? Response.json(data) : Response.json({ error: 'not_found' }, { status: 404 });
}
