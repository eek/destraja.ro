'use client';

import { useEffect, useState } from 'react';
import { formatDateRo } from '@/lib/format';

/**
 * „Date preluate … la <data>” din subsol, citită din /stare.json după încărcare. Data nu mai e scrisă în pagină, ca o
 * pagină ale cărei date nu s-au schimbat să rămână identică de la o zi la alta (altfel publicarea urca din nou tot
 * site-ul). Fără JavaScript sau fără fișier, rândul lipsește.
 */
export default function SyncedAt() {
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch('/stare.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { syncedAt?: string | null } | null) => live && d?.syncedAt && setSyncedAt(d.syncedAt))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!syncedAt) return null;
  return <p className="mt-3 text-xs text-muted">Date preluate de pe senat.ro și cdep.ro la {formatDateRo(syncedAt)}.</p>;
}
