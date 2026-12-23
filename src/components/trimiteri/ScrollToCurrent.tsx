'use client';

import { useEffect, useRef } from 'react';

/** Pe telefon rândul de pagini nu încape: îl derulează până se vede pagina deschisă, fără să miște restul ecranului. */
export default function ScrollToCurrent() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const row = ref.current?.previousElementSibling as HTMLElement | null;
    const on = row?.querySelector<HTMLElement>('[aria-current="page"]')?.parentElement;
    if (row && on) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.clientWidth) / 2;
  }, []);
  return <span ref={ref} hidden />;
}
