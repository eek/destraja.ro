import { getMpStats } from '@/lib/mp-pages';
import type { Person } from '@/lib/search';
import { getSignedByMp } from '@/lib/signed';

// Lista parlamentarilor pentru căutare (src/lib/search.ts): aceiași inițiatori ca pe /parlamentari, scrisă la build ca
// fișier static, /cauta/oameni.json. Câmpuri scurte, ca fișierul să rămână mic. `b` numără toate proiectele semnate, ca
// lista de pe pagina parlamentarului (src/lib/signed.ts), nu doar pe cele analizate din statistici.
export const dynamic = 'force-static';

export async function GET() {
  const [stats, signed] = await Promise.all([getMpStats(), getSignedByMp()]);
  const people: Person[] = stats.map((m) => ({
    n: m.name,
    s: m.slug,
    p: m.party,
    r: m.role,
    b: Math.max(signed.byMp.get(m.slug)?.length ?? 0, m.billsCount),
  }));
  return Response.json(people);
}
