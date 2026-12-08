import { getTrimiteriData } from '@/lib/trimiteri';

// Fișier static servit la build (`/trimiteri/date.json`) cu toate rândurile compacte pentru exploratorul interactiv.
export const dynamic = 'force-static';

export async function GET() {
  const data = await getTrimiteriData();
  if (!data) return Response.json({ broken: [], bills: [], cycles: [] });
  return Response.json(data.rows);
}
