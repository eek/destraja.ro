import { getCalendarData } from '@/lib/agenda-calendar';
import { todayISO } from '@/lib/format';

// Agenda întreagă, cu lunile trecute, pe care /agenda n-o are în pagină (recentDays în src/components/agenda/cal.ts).
// Fișier static, făcut la build, citit de calendar când cineva deschide o lună sau o zi trecută.
export const dynamic = 'force-static';

export async function GET() {
  return Response.json(await getCalendarData(todayISO()));
}
