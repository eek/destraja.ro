import type { chamberAction } from '@/lib/camera-now';
import { dayDiff } from '@/lib/cdep-text';
import { PrimaryAction } from '@/components/bills/BillActions';
import OpenUntil from './OpenUntil';

/**
 * Butonul principal din capul paginii, pentru un proiect aflat la Cameră: consultarea publică (`until`: ultima zi) cât e
 * deschisă, a Camerei sau (`senate`) a Senatului, când Camera i-a dat lui proiectul (duce la banda ei); altfel scrisoarea
 * către comisie din „Ce poți face”, cu aceeași etichetă ca butonul de acolo.
 */
export default function ChamberPrimary({ until, senate = false, action, billId, builtOn }: { until: string | null; senate?: boolean; action: Awaited<ReturnType<typeof chamberAction>>; billId: string; builtOn: string }) {
  const letter = action && (
    <PrimaryAction href="#actiune" billId={billId} target="comisie">
      {action.label}
    </PrimaryAction>
  );
  const days = until ? dayDiff(until, builtOn) : -1;
  if (!until || days < 0) return letter;
  return (
    <OpenUntil
      deadline={until.split('-').reverse().join('-')}
      days={days}
      open={
        <PrimaryAction href="#consultare" billId={billId} target="consultare">
          {senate ? 'Trimite o opinie' : 'Trimite o propunere'}
        </PrimaryAction>
      }
      closed={letter}
    />
  );
}
