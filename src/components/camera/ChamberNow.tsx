import type { EnrichedBill } from '@/lib/types';
import type { SenateBillStage } from '@/lib/open-data';
import type { Stillness } from '@/lib/uitate';
import { getBillAgenda } from '@/lib/agenda';
import { chamberAction } from '@/lib/camera-now';
import { getVerifiedBillNotices } from '@/lib/trimiteri';
import Consultation from './Consultation';
import WhatYouCanDo from './WhatYouCanDo';

/** „Ce poți face” la Cameră, pentru un proiect cu pagina la Senat. */
export async function senateBillAction(bill: EnrichedBill, { stage, chamber }: SenateBillStage, still: Stillness | null, today: string) {
  if (!chamber) return null;
  const path = `/legi/${bill.slug}`;
  return chamberAction({
    bill: chamber.bill,
    status: chamber.status,
    stage,
    still,
    agenda: await getBillAgenda(path),
    notices: await getVerifiedBillNotices(path),
    proposal: bill.analysis.consensus.senatForm,
    // Propunerea modelelor e scrisă pe textul de la Senat. Când Senatul a votat între timp, textul poate fi altul; când a
    // fost doar informat, Camera lucrează chiar pe el.
    proposalForm: /camer/i.test(bill.firstChamber ?? '') ? null : 'forma inițiatorului',
    path,
    today,
  });
}

/**
 * Un proiect al Senatului ajuns la Cameră, pe pagina lui de la Senat, după „Unde e acum”: consultarea publică a Camerei și
 * „Ce poți face” (`action`, din senateBillAction), aceleași ca pe paginile de la Cameră. Devenit lege, nimic.
 */
export default function ChamberNow({ billId, view, action, builtOn }: { billId: string; view: SenateBillStage; action: Awaited<ReturnType<typeof senateBillAction>>; builtOn: string }) {
  const { stage, chamber } = view;
  if (!chamber || stage.phase === 'law') return null;
  const { consultare } = chamber.bill.fisa;
  return (
    <>
      {consultare && <Consultation c={consultare} builtOn={builtOn} billId={billId} />}
      {action && <WhatYouCanDo {...action.props} />}
    </>
  );
}
