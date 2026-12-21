import Link from '@/components/site/Link';
import { BellRing } from 'lucide-react';
import { ALERTS_LIVE } from '@/lib/site';
import { trackAttrs } from '@/lib/analytics';

/**
 * Rândul de la sfârșitul analizei unui proiect: duce la abonarea de pe prima pagină (același formular, aceeași confirmare
 * prin e-mail). Nu trimite nimic nou: e rezumatul zilnic pe care îl primesc deja abonații. Nu-i spune „urmărește”: așa se
 * cheamă lista din browser (FollowBill), care nu trimite nimic pe e-mail.
 */
export default function FollowLine({ billId, className = 'mt-10' }: { billId: string; className?: string }) {
  if (!ALERTS_LIVE) return null;
  return (
    <p className={`flex items-start gap-3 border-y border-line py-4 text-[15px] leading-6 text-body ${className}`}>
      <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-link" aria-hidden />
      <span>
        Ce apare nou la toate proiectele de lege:{' '}
        <Link
          href="/#abonare"
          {...trackAttrs('alerts_open', { from: 'bill', bill_id: billId })}
          className="font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
        >
          rezumatul zilnic pe e-mail
        </Link>
        .
      </span>
    </p>
  );
}
