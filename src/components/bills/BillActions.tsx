import type { ReactNode } from 'react';
import { ArrowDown, FileText } from 'lucide-react';
import FollowBill from '@/components/bills/FollowBill';
import { ShareBillButtons } from '@/components/bills/ShareBill';
import type { ShareInput } from '@/lib/share';
import { trackAttrs } from '@/lib/analytics';
import { btnPrimary } from '@/components/ui';

/**
 * Rândul de acțiuni din capul unui proiect (/legi/[slug], /camera/[slug]), imediat sub fraza „ce schimbă”: întâi ce poți
 * face acum (dacă se mai poate face ceva), apoi „Textul depus” (PDF-ul oficial al inițiatorului, într-o filă nouă),
 * „Urmărește” și „Trimite”. Pe telefon, butonul principal are rândul lui.
 */
export default function BillActions({
  primary,
  slug,
  billId,
  share,
  builtOn,
  filed = null,
}: {
  primary?: ReactNode;
  /** PDF-ul textului depus de inițiator (src/lib/bill-pdf.ts); fără el, butonul nu apare. */
  filed?: string | null;
  slug: string;
  billId: string;
  share: ShareInput;
  builtOn: string;
}) {
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2.5">
      {primary}
      {filed && (
        <a
          href={filed}
          target="_blank"
          rel="noopener noreferrer"
          {...trackAttrs('official_source_open', { bill_id: billId, source: 'filed_text', place: 'header' })}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-semibold text-ink transition-colors hover:border-muted hover:bg-sunken"
        >
          <FileText className="h-4 w-4 text-muted" aria-hidden />
          Textul depus
          <span className="text-xs font-medium text-muted">PDF</span>
          <span className="sr-only">: textul depus de inițiator, într-o filă nouă</span>
        </a>
      )}
      <FollowBill slug={slug} billId={billId} />
      <ShareBillButtons share={share} billId={billId} builtOn={builtOn} className="flex" />
    </div>
  );
}

/**
 * Butonul principal: duce la secțiunea de pe pagină unde se face acțiunea (formularul, propunerea, scrisoarea). Pe
 * telefon ocupă tot rândul, deasupra lui „Urmărește” și „Trimite”.
 */
export function PrimaryAction({ href, billId, target, children }: { href: string; billId: string; target: string; children: ReactNode }) {
  return (
    <a href={href} {...trackAttrs('bill_action_jump', { bill_id: billId, target })} className={`${btnPrimary} min-h-12 w-full px-5 text-[15px] sm:min-h-11 sm:w-auto sm:px-4 sm:text-sm`}>
      {children}
      <ArrowDown className="h-4 w-4" aria-hidden />
    </a>
  );
}
