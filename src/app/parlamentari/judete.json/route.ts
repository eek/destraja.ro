import { getMpContacts } from '@/lib/mp-contacts';
import { slugify } from '@/lib/format';

// Circumscripția fiecărui parlamentar în funcție, după slugul paginii lui: județul (sau București, Diaspora) ori
// „minoritati” la deputații minorităților naționale. Citit în browser de filtrul „Județul” din listele nominale ale
// voturilor (src/components/bills/NominalList.tsx), o singură dată pentru toate paginile. Fișier static, făcut la build.
export const dynamic = 'force-static';

export async function GET() {
  const contacts = await getMpContacts();
  const seats: Record<string, string> = {};
  for (const [name, c] of Object.entries(contacts)) {
    if (!c.matched) continue;
    const seat = c.constituency?.name ?? (c.constituency?.national ? 'minoritati' : null);
    if (seat) seats[slugify(name)] = seat;
  }
  return Response.json(seats);
}
