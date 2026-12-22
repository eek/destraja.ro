'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

// Fila ține minte ultimele filtre ale fiecărei liste, pentru legătura „Toate proiectele” de pe pagina unui proiect
// (BackToList). Fără stocare în browser, legătura duce la lista întreagă.
const key = (path: string) => `lista:${path}`;
export function lastFilters(path: string): string {
  try {
    return sessionStorage.getItem(key(path)) ?? '';
  } catch {
    return '';
  }
}
function remember(query: string) {
  try {
    sessionStorage.setItem(key(window.location.pathname), query);
  } catch {
    // vezi mai sus
  }
}

/**
 * Locul cititorului într-o listă cu filtre (/camera, /senat): filtrele stau în adresă, ca lista să poată fi trimisă, iar
 * câte carduri sunt deschise stau în istoricul filei, ca Înapoi de pe un proiect să găsească același card pe ecran.
 * O adresă cu filtre, deschisă prima dată, duce direct la listă (`id`).
 */
export function useListAddress<F extends object>({ id, empty, from, to, first, step }: { id: string; empty: F; from: (q: URLSearchParams) => F; to: (f: F) => URLSearchParams; first: number; step: number }) {
  const [state, setState] = useState({ filters: empty, visible: first });
  const ref = useRef(state);

  // Înainte de prima desenare, ca pagina să aibă deja înălțimea la care browserul reface derularea.
  useLayoutEffect(() => {
    const visible = Math.max(first, Number(window.history.state?.arata) || 0);
    ref.current = { filters: from(new URLSearchParams(window.location.search)), visible };
    setState(ref.current);
  }, []);
  useEffect(() => {
    const { filters, visible } = ref.current;
    remember(to(filters).toString());
    if (window.history.state?.arata || !to(filters).size) return;
    window.history.replaceState({ ...window.history.state, arata: visible }, '', window.location.href);
    if (!window.location.hash) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
  }, []);

  const write = useCallback(
    (next: { filters: F; visible: number }) => {
      ref.current = next;
      setState(next);
      const q = to(next.filters).toString();
      window.history.replaceState({ arata: next.visible }, '', `${window.location.pathname}${q ? `?${q}` : ''}${window.location.hash}`);
      remember(q);
    },
    [to],
  );
  /** Schimbă câteva filtre; lista pornește iar de la primele carduri. */
  const update = useCallback((patch: Partial<F>) => write({ filters: { ...ref.current.filters, ...patch }, visible: first }), [write, first]);
  const more = useCallback(() => write({ ...ref.current, visible: ref.current.visible + step }), [write, step]);
  return { ...state, update, more };
}
