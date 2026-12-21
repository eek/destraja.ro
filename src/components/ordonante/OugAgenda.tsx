'use client';

import { agendaLine, type SenateAgendaHit } from '@/lib/ordonante-shared';
import { useToday } from '@/lib/useLiveBills';

/**
 * Ședințele Senatului în care e programată legea ordonanței. Pagina e statică: „azi” e ziua build-ului doar până se încarcă
 * în browser, iar o ședință trecută dispare (pe 22 decembrie 2026, OUG nr. 52/2026 era încă „azi” la ședința din 21).
 */
export default function OugAgenda({ hits, builtOn, block = false }: { hits: SenateAgendaHit[]; builtOn: string; block?: boolean }) {
  const line = agendaLine(hits, useToday(builtOn));
  if (!line) return null;
  return block ? <span className="mt-1 block text-xs font-normal leading-5 text-body">Pe ordinea de zi {line}</span> : <> · pe ordinea de zi {line}</>;
}
