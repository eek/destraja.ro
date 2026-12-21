import Link from '@/components/site/Link';
import { BellRing, Bookmark } from 'lucide-react';
import { ALERTS_LIVE } from '@/lib/site';
import { trackAttrs } from '@/lib/analytics';

/**
 * Rândul de la sfârșitul analizei unui proiect. La Senat duce la abonarea de pe prima pagină (același formular, aceeași
 * confirmare prin e-mail). Alertele cuprind doar consultările de la Senat, așa că la un proiect de la Cameră arată spre
 * „Urmărește”, butonul din antet (FollowBill).
 */
export default function FollowLine({ billId, className = 'mt-10' }: { billId: string; className?: string }) {
  if (!ALERTS_LIVE) return null;
  const senate = /^B\d/.test(billId);
  const Icon = senate ? BellRing : Bookmark;
  const link = 'font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2';
  return (
    <p className={`flex items-start gap-3 border-y border-line py-4 text-[15px] leading-6 text-body ${className}`}>
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-link" aria-hidden />
      {senate ? (
        <span>
          Proiectele noi de la Senat:{' '}
          <Link href="/#abonare" {...trackAttrs('alerts_open', { from: 'bill', bill_id: billId })} className={link}>
            pe e-mail, în ziua în care apar
          </Link>
          .
        </span>
      ) : (
        <span>
          Vrei să știi ce se mai întâmplă cu proiectul? Apasă „Urmărește” sus, lângă titlu; ce s-a schimbat vezi în{' '}
          <Link href="/urmarite" className={link}>
            lista ta
          </Link>
          .
        </span>
      )}
    </p>
  );
}
