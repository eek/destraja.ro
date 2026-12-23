import { getCases } from '@/lib/trimiteri';

// Dovada fiecărui caz de pe /trimiteri (textul citat, explicația, sursele) și cuvintele după care se caută. Pagina o cere
// abia la primul caz deschis sau la prima căutare, ca lista să nu care cu ea toate citatele.
export const dynamic = 'force-static';

export async function GET() {
  const { proofs } = await getCases();
  return new Response(JSON.stringify(proofs), { headers: { 'content-type': 'application/json; charset=utf-8' } });
}
