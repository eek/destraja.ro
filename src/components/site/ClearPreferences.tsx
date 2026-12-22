'use client';

import { useState } from 'react';
import { applyThemePref } from '@/lib/theme';
import { clearConsent } from '@/lib/analytics';
import { updateList } from '@/lib/useFollowed';

/** „Cum ștergi tot” (/confidentialitate): tot ce a scris site-ul în browser, nu doar cheile știute de pagina asta. */
function clearAll() {
  // Întâi cele care schimbă ceva pe pagină (tema, statisticile, numărul din antet), prin funcțiile lor, apoi restul.
  applyThemePref('system');
  clearConsent();
  updateList(() => ({ v: 1, items: [] }));
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    // Cu stocarea blocată nu e nimic salvat.
  }
}

export default function ClearPreferences() {
  const [done, setDone] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={() => {
          clearAll();
          setDone(true);
        }}
        className="inline-flex min-h-11 items-center rounded-lg border border-line-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-sunken"
      >
        Șterge tot din browser
      </button>
      <p role="status" className="text-sm text-muted">
        {done ? 'Gata: în browserul tău nu a mai rămas nimic de la noi. Întrebarea despre statistici va reapărea.' : ''}
      </p>
    </div>
  );
}
