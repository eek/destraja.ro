'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// Un fișier se cere o singură dată pe pagină, oricâte liste îl folosesc; o cerere eșuată se poate relua.
const loaded = new Map<string, Promise<unknown>>();
function load<T>(src: string): Promise<T> {
  let p = loaded.get(src) as Promise<T> | undefined;
  if (!p) {
    p = fetch(src).then((r) => {
      if (!r.ok) throw new Error(`${src}: ${r.status}`);
      return r.json() as Promise<T>;
    });
    p.catch(() => loaded.delete(src));
    loaded.set(src, p);
  }
  return p;
}

export type ListStatus = 'idle' | 'loading' | 'error' | 'ready';

/**
 * Fișierul unei liste: `load` îl cere (și îl recere după o eroare), `warm` îl cere din timp, la hover sau focus pe
 * buton, ca lista să fie de obicei gata când e deschisă.
 */
export function useLazyList<T>(src: string) {
  const [state, setState] = useState<{ status: ListStatus; data: T | null }>({ status: 'idle', data: null });
  const fetchList = useCallback(() => {
    setState((s) => (s.status === 'ready' ? s : { status: 'loading', data: null }));
    load<T>(src).then(
      (data) => setState({ status: 'ready', data }),
      () => setState({ status: 'error', data: null }),
    );
  }, [src]);
  const warm = useCallback(() => {
    load<T>(src).catch(() => {});
  }, [src]);
  return { ...state, load: fetchList, warm };
}

/**
 * „Arată toate” sub o listă cu primele rânduri în pagină: restul vine din fișier și se adaugă la capătul listei; al doilea
 * clic o scurtează la loc. După încărcare, focusul trece pe primul rând nou (rândul cu `data-first-new` din lista cu
 * id-ul `listId`), ca tastatura și cititorul de ecran să continue de unde erau; la scurtare, butonul rămâne la vedere.
 */
export function useMoreRows<F, T>(src: string, listId: string, pick: (file: F) => T[]) {
  const list = useLazyList<F>(src);
  const [want, setWant] = useState(false);
  const rest = list.data ? pick(list.data) : null;
  const expanded = want && rest !== null;
  const button = useRef<HTMLButtonElement>(null);
  const focusNew = useRef(false);
  const wasExpanded = useRef(false);

  useEffect(() => {
    if (expanded && focusNew.current) {
      focusNew.current = false;
      document.getElementById(listId)?.querySelector<HTMLElement>('[data-first-new] a')?.focus();
    }
    if (!expanded && wasExpanded.current) button.current?.scrollIntoView({ block: 'nearest' });
    wasExpanded.current = expanded;
  }, [expanded, listId]);

  const toggle = () => {
    if (expanded) {
      setWant(false);
      return;
    }
    focusNew.current = true;
    setWant(true);
    list.load();
  };
  // „Încearcă din nou” dispare odată cu eroarea: focusul trece pe butonul listei.
  const retry = () => {
    list.load();
    button.current?.focus();
  };
  return { list, rest, expanded, toggle, retry, button };
}
