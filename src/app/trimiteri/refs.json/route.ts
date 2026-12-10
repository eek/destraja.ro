import fs from 'node:fs/promises';
import path from 'node:path';

// Fișele trimiterilor din frazele de pe /trimiteri și de pe paginile proiectelor (ce scria, cine a abrogat, unde duce):
// data/trimiteri-refs.json, scris de scripts/trimiteri/build-site-data.mjs. Pagina îl cere abia când e nevoie.
export const dynamic = 'force-static';

export async function GET() {
  const body = await fs.readFile(path.join(process.cwd(), 'data', 'trimiteri-refs.json'), 'utf8').catch(() => '{}');
  return new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8' } });
}
