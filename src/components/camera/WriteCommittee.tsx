'use client';

import { useState } from 'react';
import { Mail } from 'lucide-react';
import { trackAttrs } from '@/lib/analytics';
import { CopyButton, btnPrimary } from '@/components/ui';

/**
 * Mesajul către comisia care face raportul: îl vezi întreg, îl copiezi sau îl deschizi în programul tău de e-mail. Fără
 * adresă (comisiile speciale comune n-au una pe cdep.ro), rămâne textul de copiat.
 */
export default function WriteCommittee({
  billId,
  to,
  subject,
  body,
  label = 'Scrie comisiei',
  kind,
}: {
  billId: string;
  to: string[];
  subject: string;
  body: string;
  /** Textul butonului („Cere raportul comisiilor” când raportul întârzie). */
  label?: string;
  /** Starea din „Ce poți face” (src/lib/camera-action.ts), pentru statistici. */
  kind?: string;
}) {
  const [copied, setCopied] = useState(false);
  const mailto = `mailto:${to.join(',')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${subject}\n\n${body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fără acces la clipboard: textul rămâne vizibil și se poate selecta.
    }
  };
  return (
    <div>
      <div className="rounded-xl border border-line bg-paper p-4">
        {to.length > 0 && (
          <p className="text-xs text-muted">
            Către: <span className="font-semibold text-ink">{to.join(', ')}</span>
          </p>
        )}
        <p className="mt-1 text-xs text-muted">
          Subiect: <span className="font-semibold text-ink">{subject}</span>
        </p>
        <p className="mt-3 whitespace-pre-line border-t border-line pt-3 text-sm leading-6 text-body">{body}</p>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {to.length > 0 && (
          <a href={mailto} {...trackAttrs('committee_email', { bill_id: billId, ...(kind ? { kind } : {}) })} className={`${btnPrimary} min-h-12 px-5 text-[15px]`}>
            <Mail className="h-4 w-4" aria-hidden />
            {label}
          </a>
        )}
        <CopyButton active={copied} onClick={copy} label="Copiază textul" track={trackAttrs('committee_email_copy', { bill_id: billId, ...(kind ? { kind } : {}) })} />
      </div>
    </div>
  );
}
