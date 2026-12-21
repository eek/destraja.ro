import { getMpSeats } from '@/lib/mp-contacts';

// Circumscripția fiecărui parlamentar în funcție, după slugul paginii lui: județul (sau București, Diaspora) ori
// „minoritati” la deputații minorităților naționale. Citit în browser de filtrul „Județul” din listele nominale ale
// voturilor (src/components/bills/NominalList.tsx), o singură dată pentru toate paginile. Fișier static, făcut la build.
export const dynamic = 'force-static';

export async function GET() {
  const seats = Object.entries(await getMpSeats()).map(([slug, s]) => [slug, s.county ?? 'minoritati']);
  return Response.json(Object.fromEntries(seats));
}
