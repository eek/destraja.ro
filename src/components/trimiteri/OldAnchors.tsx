'use client';

import { useEffect } from 'react';

// Până pe 23 decembrie 2026, /trimiteri era o singură pagină lungă. Legăturile vechi spre secțiunile ei (din „Ce e nou”, din
// mesaje și din articole) duc acum la pagina potrivită. Fără JavaScript, aceleași nume sunt pe cardurile paginii.
const MOVED: Record<string, string> = {
  legi: '/trimiteri/legi',
  rupte: '/trimiteri/legi',
  autoreferinte: '/trimiteri/legi',
  proiecte: '/trimiteri/proiecte',
  conflicte: '/trimiteri/suprapuneri',
  graf: '/trimiteri/suprapuneri',
  detalii: '/trimiteri/legi-ca-date',
  formal: '/trimiteri/legi-ca-date',
  cum: '/trimiteri/metoda',
  metodologie: '/trimiteri/metoda',
};

export default function OldAnchors() {
  useEffect(() => {
    const go = () => {
      const to = MOVED[window.location.hash.slice(1)];
      if (to) window.location.replace(to);
    };
    go();
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, []);
  return null;
}
