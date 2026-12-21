import type { EnrichedBill } from '@/lib/types';
import type { SenateBillStage } from '@/lib/open-data';
import { stillness, type Stillness } from '@/lib/uitate';
import { getBillAgenda } from '@/lib/agenda';
import { chamberAction } from '@/lib/camera-now';
import { getVerifiedBillNotices } from '@/lib/trimiteri';
import BillStatusCard from './BillStatusCard';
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
 * Un proiect al Senatului ajuns la Cameră, pe pagina lui de la Senat: stadiul din fișa Camerei cu termenele, consultarea
 * publică a Camerei și „Ce poți face”, aceleași ca pe paginile de la Cameră. Devenit lege, drumul de deasupra spune tot.
 */
export default async function ChamberNow({ bill, view, builtOn }: { bill: EnrichedBill; view: SenateBillStage; builtOn: string }) {
  const { stage, chamber } = view;
  if (!chamber || stage.phase === 'law') return null;
  const still = stillness(chamber.bill, builtOn, chamber.status);
  const action = await senateBillAction(bill, view, still, builtOn);
  const { consultare } = chamber.bill.fisa;
  return (
    <>
      <BillStatusCard status={chamber.status} readAt={chamber.bill.cititLa} builtOn={builtOn} still={still} slug={bill.slug} />
      {consultare && <Consultation c={consultare} builtOn={builtOn} billId={bill.id} />}
      {action && <WhatYouCanDo {...action.props} />}
    </>
  );
}
