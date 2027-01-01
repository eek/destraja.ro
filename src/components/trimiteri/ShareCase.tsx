import ShareControls from '@/components/ShareControls';
import { plainMessage } from '@/lib/share';
import { SITE_URL } from '@/lib/site';
import { caseMessage, casePath, type CaseRow } from '@/lib/trimiteri-list';

/** Trimite un caz cuiva, cu mesajul gata scris și linkul paginii lui. `place`: pagina cazului sau panoul de pe /trimiteri. */
export default function ShareCase({ row, place, className = '' }: { row: CaseRow; place: 'page' | 'panel'; className?: string }) {
  return (
    <div role="group" aria-label="Distribuie cazul" className={`flex flex-wrap items-center gap-2 ${className}`}>
      <ShareControls msg={plainMessage(caseMessage(row), `${SITE_URL}${casePath(row.id)}`)} title={row.name} sheet="Distribuie cazul" event="case_share" params={{ case_id: row.id, place }} />
    </div>
  );
}
