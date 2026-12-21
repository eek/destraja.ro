import { getPressCoverage } from '@/lib/press-coverage';

// Toate articolele din „Ce scrie presa despre proiecte”, pe /presa: pagina are doar primele câteva, iar lista întreagă
// (peste două mii) se cere când cineva o deschide sau descarcă CSV-ul. Fișier static, făcut la build.
export const dynamic = 'force-static';

export async function GET() {
  return Response.json(await getPressCoverage());
}
