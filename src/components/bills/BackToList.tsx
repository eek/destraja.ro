'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from '@/components/site/Link';
import { ArrowLeft } from 'lucide-react';
import { lastFilters } from '@/lib/useListAddress';

/** Legătura dinapoi din capul paginii unui proiect: lista, cu filtrele cu care a lăsat-o cititorul în fila asta. */
export default function BackToList({ path, hash = '', children }: { path: string; hash?: string; children: ReactNode }) {
  const [query, setQuery] = useState('');
  useEffect(() => setQuery(lastFilters(path)), [path]);
  return (
    <Link href={`${path}${query && `?${query}`}${hash}`} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-body hover:text-ink">
      <ArrowLeft className="h-4 w-4" aria-hidden />
      {children}
    </Link>
  );
}
