import { getLinkMaps } from '@/lib/link-maps';

// Pentru pasajele de pe /cauta (src/components/search/SearchResults.tsx): actele cu pagină în biblioteca /acte și
// numerele proiectelor cu pagină pe site, ca trimiterile din pasaje să ducă la ele (src/lib/linkify.ts). Se încarcă doar
// când un pasaj are o trimitere. Fișier static, făcut la build.
export const dynamic = 'force-static';

export async function GET() {
  const { acts, bills } = await getLinkMaps();
  // Cele mai multe acte au slug-ul chiar cheia („lege-180-2026”): pe acestea le trimitem doar ca listă.
  const same: string[] = [];
  const other: Record<string, string> = {};
  for (const [key, slug] of Object.entries(acts)) {
    if (key === slug) same.push(key);
    else other[key] = slug;
  }
  return Response.json({ same, other, bills });
}
