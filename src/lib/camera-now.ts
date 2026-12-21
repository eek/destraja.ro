import type { ComponentProps } from 'react';
import type WhatYouCanDo from '@/components/camera/WhatYouCanDo';
import type { AgendaAppearance } from './agenda';
import type { BillStatus } from './bill-status';
import { actionLabel, cameraAction } from './camera-action';
import { getCommittees, type CdepBill } from './cdep';
import { dayDiff } from './cdep-text';
import type { Stage } from './open-data-stage';
import { plainNote, pdfHref, type BillTrimiteriNotices } from './trimiteri';
import type { SenatFormKit } from './types';
import type { Stillness } from './uitate';

/**
 * „Ce poți face” cât un proiect e la Cameră și are o comisie care face raportul, cu mesajul gata scris: pe pagina lui de
 * la Cameră și, pentru proiectele ajunse de la Senat, pe cea de la Senat (`path`). null când proiectul nu mai e la Cameră:
 * unul întors la Senat pentru reexaminare (PL-x 488/2026) nu se mai scrie comisiei Camerei.
 */
export async function chamberAction({
  bill,
  status,
  stage,
  still,
  agenda,
  notices,
  proposal,
  proposalForm = null,
  path,
  today,
}: {
  bill: CdepBill;
  status: BillStatus;
  stage: Stage;
  still: Stillness | null;
  agenda: AgendaAppearance[];
  notices: BillTrimiteriNotices | null;
  /** Propunerea de amendament a modelelor (consensus.senatForm). */
  proposal: SenatFormKit | null | undefined;
  proposalForm?: string | null;
  path: string;
  today: string;
}): Promise<{ label: string; props: ComponentProps<typeof WhatYouCanDo> } | null> {
  const c = bill.fisa.comisii;
  if (!stage.in_debate || stage.current_chamber !== 'camera' || !c?.raport.length) return null;
  const reportIdc = new Set(c.raport.map((r) => r.idc));
  const sent = bill.fisa.timeline.find((t) => /^trimis pentru raport/i.test(t.actiune) && /^\d{2}\.\d{2}\.\d{4}$/.test(t.data));
  const action = cameraAction({
    numar: bill.numar,
    titlu: bill.titlu,
    stage: status.stage,
    hasReport: status.hasReport,
    termenAmendamente: c.termenAmendamente,
    termenRaport: c.termenRaport,
    sentForReport: sent ? sent.data.split('.').reverse().join('-') : null,
    stillSince: still?.last.date ?? null,
    meetings: agenda
      .filter((a) => a.chamber === 'camera' && !a.plen && reportIdc.has(Number(a.comisieId)))
      .map((a) => ({ zi: a.zi, ora: a.ora, idc: Number(a.comisieId), comisie: a.comisie })),
    proposal: proposal?.proposalContent ? proposal : null,
    findings: (notices?.findings ?? []).map((r) => ({ note: plainNote(r.vn), pdf: pdfHref(r.pu, r.pg) })),
    conflicts: (notices?.conflicts ?? []).map((x) => ({
      note: plainNote(x.note),
      others: x.bills.filter((b) => b.bill_path !== path).map((b) => b.bill_id),
    })),
    today,
  });
  const known = await getCommittees();
  const committees = c.raport.map((r) => ({ idc: r.idc, nume: r.nume, url: known[r.idc]?.url, email: known[r.idc]?.email }));
  const recipients = committees.filter((x) => x.email && (!action.meeting || x.idc === action.meeting.idc)).length;
  return {
    label: actionLabel(action.kind, recipients),
    props: {
      action,
      billId: bill.numar,
      committees,
      deadline: c.termenAmendamente,
      daysLeft: c.termenAmendamente ? dayDiff(c.termenAmendamente, today) : null,
      termenRaport: c.termenRaport,
      hasProposal: Boolean(proposal?.proposalContent),
      proposalForm,
      lint: { findings: notices?.findings.length ?? 0, conflicts: notices?.conflicts.length ?? 0 },
    },
  };
}
