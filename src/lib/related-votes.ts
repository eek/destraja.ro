// Ce s-a votat la un proiect, pe scurt, pentru rândul lui din „Proiecte din Parlament care modifică aceeași lege”.
import type { PlenaryVote } from './types';
import { getCdepBill } from './cdep';
import { formatDateRo } from './format';
import { readVotes } from './votes';
import { senateOutcome, voteLine } from './vote-text';

/**
 * Votul final din fiecare cameră, după toate numerele proiectului (Senat și Cameră), în ordinea în care s-a votat. Fără
 * votul nominal al Senatului, fișa Camerei spune doar rezultatul: îl scriem fără dată, fiindcă datele ei sunt uneori
 * greșite (la Pl-x 804/2026 scrie 7 septembrie, iar Senatul a votat pe 7 decembrie).
 */
export async function voteLines(slugs: string[], active: boolean): Promise<string[]> {
  const files = await Promise.all(slugs.map(readVotes));
  const sheets = await Promise.all(slugs.filter((s) => !/^b\d/.test(s)).map(getCdepBill));
  const last = new Map<string, PlenaryVote>();
  for (const v of files.flatMap((f) => f?.votes ?? []).sort((a, b) => a.date.localeCompare(b.date))) last.set(v.joint ? 'comun' : v.chamber, v);
  const lines = [...last.values()].map((v) => voteLine(v, formatDateRo(v.date)));
  const senate = last.has('senat') ? null : sheets.map((s) => senateOutcome(s?.fisa.timeline ?? [])).find(Boolean);
  if (senate) lines.unshift(senate);
  // Respins sau adoptat de Senat nu înseamnă încheiat: la multe proiecte hotărăște Camera.
  const decides = active && !last.has('cdep') && sheets.some((s) => /camera deputa/i.test(s?.fisa.cameraDecizionala ?? ''));
  if (decides && lines.length) lines.push('Acum e la Camera Deputaților, care decide');
  return lines;
}
