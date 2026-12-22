'use client';

import { useEffect } from 'react';

/**
 * Pe pagina unui proiect, o legătură spre o secțiune strânsă (#traseu, #documente, …) o deschide: la încărcare, la fiecare
 * schimbare a adresei și la un nou clic pe aceeași legătură, deschide <details>-urile care conțin ținta (și ținta, când e
 * ea însăși un <details>), apoi derulează la ea. Fără JavaScript, secțiunile rămân închise, iar legătura duce tot acolo.
 */
export default function OpenOnHash() {
  useEffect(() => {
    const go = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      const el = id ? document.getElementById(id) : null;
      if (!el) return;
      let opened = false;
      for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) {
        if (!d.open) {
          d.open = true;
          opened = true;
        }
      }
      if (!opened) return;
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      requestAnimationFrame(() => el.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' }));
    };
    const onClick = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest('a[href^="#"]') : null;
      if (a && a.getAttribute('href') === window.location.hash) go();
    };
    go();
    window.addEventListener('hashchange', go);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('hashchange', go);
      document.removeEventListener('click', onClick);
    };
  }, []);
  return null;
}
