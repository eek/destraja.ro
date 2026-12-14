import { getSimulareFile, getSimulareFileSlugs } from '@/lib/simulare-data';

// Articolele din „Cum s-ar modifica legea” care nu încap în pagina proiectului (src/lib/simulare-split.ts):
// /simulare/<slug>.json, citit în browser când cititorul deschide un astfel de articol. Fișier static, făcut la build.
export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams() {
  return (await getSimulareFileSlugs()).map((slug) => ({ file: `${slug}.json` }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const data = await getSimulareFile(file.replace(/\.json$/, ''));
  return data ? Response.json(data) : Response.json({ error: 'not_found' }, { status: 404 });
}
