import { getDataSyncedAt } from '@/lib/bills';

// Data ultimei preluări, pentru subsolul paginilor (src/components/site/SyncedAt.tsx). Stă într-un fișier separat ca
// să nu schimbe zilnic fiecare pagină: cu data scrisă în subsol, toate cele ~17.000 de fișiere se urcau din nou la
// fiecare publicare. Fișier static, făcut la build.
export const dynamic = 'force-static';

export async function GET() {
  return Response.json({ syncedAt: await getDataSyncedAt() });
}
