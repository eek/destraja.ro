import type { SignedRow } from '@/lib/signed';
import { splitFirst, toSignedItem } from '@/lib/liste';
import { countWord } from '@/lib/format';
import SignedList from './SignedList';
import { CURRENT_LEG } from '../../../scripts/lib/semnaturi.mjs';

/**
 * Toate proiectele semnate de parlamentar, pe ani, cele mai noi întâi: numărul, titlul (pe înțeles când avem analiza,
 * altfel cel oficial), stadiul și riscul, doar unde există analiza. În pagină stau primele rânduri; restul le aduce
 * SignedList din /parlamentari/<slug>/liste.json, la „Arată toate” sau la primul filtru (analiză, stadiu).
 */
export default function SignedBills({ rows, analysedCount, src }: { rows: SignedRow[]; analysedCount: number; src: string }) {
  if (!rows.length) return null;
  const analysed = rows.filter((r) => r.analysed).length;
  const older = rows.filter((r) => r.leg < CURRENT_LEG).length;
  const counts = {
    all: rows.length,
    yes: analysed,
    no: rows.length - analysed,
    dezbatere: rows.filter((r) => r.outcome === 'dezbatere').length,
    adoptat: rows.filter((r) => r.outcome === 'adoptat').length,
    oprit: rows.filter((r) => r.outcome === 'oprit').length,
  };
  const years = new Map<string, number>();
  for (const r of rows) years.set(r.registered.slice(0, 4), (years.get(r.registered.slice(0, 4)) ?? 0) + 1);
  const [first, rest] = splitFirst(rows);

  return (
    <div id="toate-semnate" className="mt-10">
      <h3 className="text-lg font-semibold text-ink">Toate proiectele semnate</h3>
      <p className="mt-2 max-w-[70ch] text-sm leading-6 text-muted">
        {countWord(rows.length, 'proiect', 'proiecte')} cu semnătura de inițiator
        {older > 0 && <>; {older === 1 ? 'unul e dintr-un mandat de dinainte' : `${older} dintre ele sunt din mandate de dinainte`}</>}. Riscul
        apare doar la {analysed === 1 ? 'cel' : 'cele'} {analysed} pe care {analysed === 1 ? 'l-am' : 'le-am'} analizat; restul sunt marcate „fără
        analiză”. Cifrele de sus numără doar{' '}
        {analysedCount === 1 ? 'proiectul analizat din 2026 încoace' : `cele ${countWord(analysedCount, 'proiect analizat', 'proiecte analizate')} din 2026 încoace`}.
      </p>

      <SignedList first={first.map(toSignedItem)} total={rows.length} years={[...years]} counts={counts} src={rest.length ? src : ''} />
    </div>
  );
}
