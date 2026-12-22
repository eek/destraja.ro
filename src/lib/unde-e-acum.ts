import type { AgendaAppearance } from './agenda';
import { isoDate } from './bill-ids';
import type { BillStatus, StatusDeadline } from './bill-status';
import { formatDateRo, formatDeadline } from './format';
import { publishedLaw, type Stage } from './open-data-stage';
import type { EnrichedBill } from './types';

/**
 * Textele cardului „Unde e acum” (src/components/camera/BillStatusCard.tsx) pentru un proiect care nu e (încă) la Cameră
 * sau a devenit lege, din stadiul hotărât de senateStage; cât e la Cameră, le dă resolveStatus. Funcții pure, testate în
 * scripts/lib/unde-e-acum.test.mjs.
 */
export type CardStatus = Pick<BillStatus, 'title' | 'detail' | 'nextLabel' | 'next' | 'deadlines'> & Partial<Pick<BillStatus, 'role' | 'overdue' | 'note'>>;

/** Ce urmează; nimic după votul final sau când procedura s-a încheiat. */
function nextStep({ phase, current_chamber }: Stage): string | null {
  if (phase === 'public_consultation') return 'Avizele și raportul comisiilor, apoi votul Senatului.';
  if (phase === 'sent_to_other_chamber') return 'Raportul comisiei de la Cameră, apoi votul în plen.';
  if (phase === 'committees') return current_chamber === 'camera' ? 'Comisiile și votul Camerei, apoi Senatul, care decide la final.' : 'Raportul comisiei, apoi votul Senatului.';
  return phase === 'report' || phase === 'plenary' ? 'Votul Senatului, apoi Camera Deputaților, care decide la final.' : null;
}

/** `chamberDetail`: ultimul pas de pe fișa Camerei („Promulgată prin Decretul nr. …”), pentru legile fără Monitorul Oficial pe fișa Senatului. */
export function senateNow(
  bill: Pick<EnrichedBill, 'stage' | 'timeline' | 'consultationDeadline' | 'leftListAt' | 'announcedDeadline'>,
  stage: Stage,
  chamberDetail: string | null = null,
): CardStatus {
  const mo = publishedLaw(bill.stage)?.mo;
  const withdrawn = stage.phase === 'withdrawn' ? isoDate(bill.timeline.findLast((t) => /^retras/i.test(t.action))?.date) : null;
  const detail = mo
    ? `Publicată în Monitorul Oficial nr. ${mo.number} din ${formatDateRo(mo.date)}.`
    : withdrawn
      ? `Pe ${formatDateRo(withdrawn)}.`
      : stage.current_chamber === 'senat' && stage.window.closes_on
        ? stage.window.status === 'open'
          ? `Oricine poate trimite o opinie până pe ${formatDeadline(bill.consultationDeadline)}.`
          : bill.leftListAt && bill.announcedDeadline
            ? `Consultarea publică s-a închis pe ${formatDateRo(bill.leftListAt)}, înainte de termen.`
            : `Consultarea publică s-a încheiat pe ${formatDeadline(bill.consultationDeadline)}.`
        : chamberDetail;
  const next = nextStep(stage);
  // Doar cât e la comisii: B525/2026 e în plen, cu raportul depus, dar pe fișă a rămas termenul lui, 28 decembrie.
  const report = stage.phase === 'committees' ? stage.deadlines.find((d) => d.type === 'committee_report') : null;
  return {
    title: stage.status,
    detail,
    nextLabel: next && 'Urmează',
    next,
    deadlines: report ? [{ kind: 'procedural', label: 'Termen pentru raport', date: report.date }] : [],
  };
}

/** Prima ședință care are proiectul pe ordinea de zi, afară de plenul scris deja la termene („Programat în plen”, din fișa Camerei). */
export const nextMeeting = (agenda: AgendaAppearance[], deadlines: StatusDeadline[]) =>
  agenda.find((a) => !(a.plen && deadlines.some((d) => d.kind === 'programat' && d.date === a.zi))) ?? null;
