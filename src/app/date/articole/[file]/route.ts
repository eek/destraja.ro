import { getActArticles, getArticleActIds } from '@/lib/articole';
import { BUILT_AT } from '@/lib/open-data';

// Articolele unui act vizate de proiecte aflate încă în Parlament: /date/articole/<id pe Portalul Legislativ>.json
// (src/lib/articole.ts). Le citește biblioteca de acte, ca să arate sub fiecare articol „Acest articol ar putea fi
// modificat”; tot ce e aici e public și vine din datele deschise ale proiectelor.
export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams() {
  return (await getArticleActIds()).map((id) => ({ file: `${id}.json` }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const act = await getActArticles(Number(file.replace(/\.json$/, '')));
  if (!act) return Response.json({ error: 'not_found' }, { status: 404 });
  return Response.json({
    schema: 1,
    generated_at: BUILT_AT,
    note: 'Proiectele aflate încă în Parlament (sau adoptate, înainte de promulgare) care modifică articolele actului, găsite automat în textul proiectelor. Textele se pot schimba în dezbatere; legea în vigoare rămâne cea publicată.',
    ...act,
  });
}
