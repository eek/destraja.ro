'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { trackAttrs } from '@/lib/analytics';

/**
 * „Copiază adresa” și „Copiază textul”, pe banda închisă: linkul de e-mail precompletat are peste 2.000 de caractere, iar
 * unele programe de e-mail îl taie sau nu-l deschid; cine folosește e-mailul în browser nu are ce deschide.
 */
export default function CopyOnBand({ text, label, billId, target }: { text: string; label: string; billId: string; target: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fără acces la clipboard, textul rămâne vizibil și se poate selecta.
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      {...trackAttrs('text_copy', { bill_id: billId, target })}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-on-band/40 px-3.5 text-sm font-semibold text-on-band transition-colors hover:bg-on-band/10"
    >
      {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
      {copied ? 'Copiat' : label}
      <span role="status" className="sr-only">
        {copied ? 'Copiat' : ''}
      </span>
    </button>
  );
}
