import { getNominalFile, getNominalSlugs } from '@/lib/liste-data';

// Lista nominală a voturilor unui proiect, pentru „Cum a votat fiecare deputat” (src/components/bills/NominalList.tsx):
// /voturi/<slug>.json, citit în browser când cititorul deschide lista. Fișier static, făcut la build.
export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams() {
  return (await getNominalSlugs()).map((slug) => ({ file: `${slug}.json` }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const data = await getNominalFile(file.replace(/\.json$/, ''));
  return data ? Response.json(data) : Response.json({ error: 'not_found' }, { status: 404 });
}
