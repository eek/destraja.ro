import { getCdepList } from '@/lib/cdep';

// Cardurile tuturor proiectelor din lista de pe /camera, scrise la build ca fișier static, /camera/proiecte.json. Pagina
// are doar primele carduri și un rând scurt pentru celelalte (src/lib/camera-list.ts); restul vine de aici, la nevoie.
export const dynamic = 'force-static';

export async function GET() {
  return Response.json(await getCdepList());
}
