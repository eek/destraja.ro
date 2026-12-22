'use client';

import { useLayoutEffect, useState } from 'react';

/**
 * Citește parametrii de după # din linkurile primite pe e-mail (#t=…) și îi scoate imediat din bara de adrese, ca tokenul
 * să nu rămână în istoric sau într-un link copiat. `null` până la prima randare în browser.
 *
 * `keep`: numele sub care îi ținem în sessionStorage, doar în fila aceasta, ca reîncărcarea paginii să nu-i piardă.
 */
export function useHashParams(keep?: string) {
  const [params, setParams] = useState<URLSearchParams | null>(null);
  useLayoutEffect(() => {
    let raw = location.hash.slice(1);
    if (raw) history.replaceState(null, '', location.pathname + location.search);
    if (keep) {
      try {
        if (raw) sessionStorage.setItem(keep, raw);
        else raw = sessionStorage.getItem(keep) ?? '';
      } catch {
        // Fără stocare, după reîncărcare e nevoie din nou de linkul din e-mail.
      }
    }
    setParams(new URLSearchParams(raw));
  }, [keep]);
  return params;
}

export function forgetHashParams(keep: string) {
  try {
    sessionStorage.removeItem(keep);
  } catch {
    // Nimic de șters dacă stocarea e blocată.
  }
}
