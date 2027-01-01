'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { trackAttrs } from '@/lib/analytics';
import { copyText } from '@/lib/export';

/** „Copiază textul” corectat al unui caz; „Copiat” ia locul etichetei fără să schimbe lățimea butonului. */
export default function CopyFix({ id, text }: { id: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!(await copyText(text))) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };
  return (
    <>
      <button
        type="button"
        onClick={copy}
        {...trackAttrs('case_fix_copy', { case_id: id })}
        className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-3.5 text-sm font-semibold text-ink transition-colors ${copied ? 'border-brand bg-brand-soft' : 'border-line-strong bg-surface hover:border-muted hover:bg-sunken'}`}
      >
        {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4 text-muted" aria-hidden />}
        <span className="grid text-left">
          <span className={`col-start-1 row-start-1 ${copied ? 'invisible' : ''}`}>Copiază textul</span>
          <span className={`col-start-1 row-start-1 ${copied ? '' : 'invisible'}`} aria-hidden>
            Copiat
          </span>
        </span>
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? 'Textul corectat a fost copiat.' : ''}
      </span>
    </>
  );
}
