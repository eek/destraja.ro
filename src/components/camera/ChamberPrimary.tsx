import type { CdepBill } from '@/lib/cdep';
import type { chamberAction } from '@/lib/camera-now';
import { dayDiff } from '@/lib/cdep-text';
import { PrimaryAction } from '@/components/bills/BillActions';
import OpenUntil from './OpenUntil';

/**
 * Butonul principal din capul paginii, pentru un proiect aflat la Cameră: consultarea publică a Camerei cât e deschisă
 * (duce la banda ei), altfel scrisoarea către comisie din „Ce poți face”, cu aceeași etichetă ca butonul de acolo.
 */
export default function ChamberPrimary({ sheet, action, billId, builtOn }: { sheet: CdepBill; action: Awaited<ReturnType<typeof chamberAction>>; billId: string; builtOn: string }) {
  const letter = action && (
    <PrimaryAction href="#actiune" billId={billId} target="comisie">
      {action.label}
    </PrimaryAction>
  );
  const end = sheet.fisa.consultare?.termen;
  const days = end ? dayDiff(end, builtOn) : -1;
  if (!end || days < 0) return letter;
  return (
    <OpenUntil
      deadline={end.split('-').reverse().join('-')}
      days={days}
      open={
        <PrimaryAction href="#consultare" billId={billId} target="consultare">
          Trimite o propunere
        </PrimaryAction>
      }
      closed={letter}
    />
  );
}
