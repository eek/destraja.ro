import { getFollowManifest } from '@/lib/follow-data';
import { packManifest } from '@/lib/follow';

// Starea proiectelor cu pagină pe site, pentru lista „Proiecte urmărite” (/urmarite), scrisă la build ca fișier static:
// stadiul, termenele și cei mai noi pași oficiali (src/lib/follow-data.ts), în forma scurtă din src/lib/follow.ts. Lista
// cititorului nu ajunge aici: rămâne în browserul lui, iar pagina doar citește fișierul acesta, același pentru toți.
export const dynamic = 'force-static';

export async function GET() {
  return Response.json(packManifest(await getFollowManifest()));
}
