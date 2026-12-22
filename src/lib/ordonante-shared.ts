// Ce folosesc și paginile, și componentele din browser (/ordonante): ședințele Senatului în care e programată legea unei
// ordonanțe, fără citiri de pe disc (acelea stau în src/lib/ordonante.ts).

/** O ședință viitoare (sau de azi) a Senatului în care e programată legea de aprobare. */
export interface SenateAgendaHit {
  zi: string;
  ora: string | null;
  /** Numele comisiei sau „Plenul Senatului”. */
  comisie: string;
  url: string | null;
}

const WEEKDAY = new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
/** „marți 8 decembrie” */
const dayShort = (iso: string) => WEEKDAY.format(new Date(`${iso}T12:00:00Z`)).replace(',', '');

/**
 * Ședințele de la `today` încolo, pe zile: „marți 8 decembrie: Comisia pentru administrație publică, 10:00; Comisia
 * pentru buget, finanțe…, 13:30”. Ziua de azi e „azi”; null când au trecut toate.
 */
export function agendaLine(hits: SenateAgendaHit[], today: string): string | null {
  const days = [...new Set(hits.map((h) => h.zi))].filter((zi) => zi >= today);
  if (!days.length) return null;
  return days
    .map((zi) => {
      const items = hits.filter((h) => h.zi === zi).map((h) => (h.ora ? `${h.comisie}, ${h.ora}` : h.comisie));
      return `${zi === today ? 'azi' : dayShort(zi)}: ${items.join('; ')}`;
    })
    .join(' · ');
}
