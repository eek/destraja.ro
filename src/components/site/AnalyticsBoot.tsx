'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { paramsFromDataset, readConsent, startAnalytics, track, trackPage } from '@/lib/analytics';

/** Pornește statisticile dacă vizitatorul le-a acceptat deja; trimite paginile deschise și clicurile marcate cu trackAttrs(). */
export default function AnalyticsBoot() {
  const pathname = usePathname();
  useEffect(() => {
    if (readConsent() === 'granted') startAnalytics();

    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest<HTMLElement | SVGElement>('[data-track]');
      if (!el?.dataset.track) return;
      // La <summary> numărăm doar deschiderea, nu și închiderea.
      if (el.tagName === 'SUMMARY' && (el.parentElement as HTMLDetailsElement | null)?.open) return;
      track(el.dataset.track, paramsFromDataset(el));
    };
    document.addEventListener('click', onClick, { capture: true });
    return () => document.removeEventListener('click', onClick, { capture: true });
  }, []);

  // Titlul paginii noi se schimbă puțin după adresă; fără pauză, unele pagini plecau fără titlu. Prima pagină o numără
  // startAnalytics.
  useEffect(() => {
    const t = setTimeout(trackPage, 300);
    return () => clearTimeout(t);
  }, [pathname]);

  return null;
}
