import fs from 'node:fs/promises';
import path from 'node:path';
import type { PressIndex } from '@/lib/search';
import { getPressCoverage } from '@/lib/press-coverage';

// Pentru grupul „Presă” de pe /cauta (src/lib/search.ts): numele publicațiilor și articolele despre fiecare proiect, cele
// de pe pagina lui (src/lib/press.ts: fără reclame, liste de articole și articole care doar îl pomenesc). La un articol
// găsit de căutare arătăm proiectul despre care e; la o căutare după numărul proiectului, articolele lui (presa rar scrie
// „B598/2026”). Fișier static, făcut la build.
export const dynamic = 'force-static';

export async function GET() {
  const outlets = JSON.parse(await fs.readFile(path.join(process.cwd(), 'data', 'news-outlets.json'), 'utf8')) as Record<string, string>;
  const bills: PressIndex['bills'] = {};
  for (const a of await getPressCoverage()) {
    const slug = a.href.split('/').at(-1)!;
    (bills[slug] ??= { id: a.billId, href: a.href, articles: [] }).articles.push([a.url, a.title, a.outlet, a.domain, a.publishedAt]);
  }
  return Response.json({ outlets, bills } satisfies PressIndex);
}
