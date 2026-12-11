'use client';

import { type RefObject, useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ListStatus } from '@/lib/useLazyList';

/**
 * Butonul de sub listele parlamentarului („Arată toate cele 530 de voturi”, apoi „Arată mai puține”), cu starea
 * încărcării alături: „Se încarcă…” doar dacă întârzie, iar la eroare, „Încearcă din nou”.
 */
export default function MoreButton({
  controls,
  label,
  expanded,
  status,
  hideButton = false,
  button,
  onToggle,
  onRetry,
  onWarm,
}: {
  controls: string;
  label: string;
  expanded: boolean;
  status: ListStatus;
  /** Cu un filtru, lista arată deja toate potrivirile: rămâne doar starea încărcării. */
  hideButton?: boolean;
  button: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
  onRetry: () => void;
  onWarm: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const retry = () => {
    onRetry();
    // Fără butonul listei (cu filtru), focusul rămâne aici, nu se pierde odată cu „Încearcă din nou”.
    if (hideButton) box.current?.focus();
  };
  return (
    <div ref={box} tabIndex={-1} className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 outline-none">
      {!hideButton && (
        <button
          ref={button}
          type="button"
          aria-expanded={expanded}
          aria-controls={controls}
          onClick={onToggle}
          onPointerEnter={(e) => e.pointerType === 'mouse' && onWarm()}
          onFocus={onWarm}
          className="js-only inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg text-sm font-semibold text-ink hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-focus"
        >
          {expanded ? 'Arată mai puține' : label}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      )}
      <noscript>
        <p className="text-sm text-muted">Restul listei se încarcă doar cu JavaScript.</p>
      </noscript>
      <p aria-live="polite" className="text-sm text-muted">
        {status === 'loading' && <span className="list-wait inline-block">Se încarcă…</span>}
        {status === 'error' && (
          <>
            Lista nu s-a încărcat.{' '}
            <button
              type="button"
              onClick={retry}
              className="cursor-pointer font-semibold text-link underline underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-focus"
            >
              Încearcă din nou
            </button>
          </>
        )}
      </p>
    </div>
  );
}
