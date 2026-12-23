'use client';

// Căutarea de pe /trimiteri, în toate cazurile verificate. Rezultatul duce la pagina lui, cu cazul deschis.
// Ce scrie cititorul rămâne în browser: nu ajunge în adresă și nici în statistici.

import { useMemo, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import { matchesQuery } from '@/lib/trimiteri-shared';
import { btnSecondary, inputCls } from '@/components/ui';

export interface CaseHit {
  href: string;
  chip: string;
  title: string;
  /** Ce mai intră în căutare: titlul proiectului, numele întreg al legii. */
  hay: string;
}

const SHOWN = 6;

export default function CaseSearch({ cases, examples }: { cases: CaseHit[]; examples: string[] }) {
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const q = query.trim();
  const hits = useMemo(() => (q.length < 2 ? [] : cases.filter((c) => matchesQuery(`${c.title} ${c.chip} ${c.hay}`, q))), [cases, q]);
  const pick = (v: string) => {
    setQuery(v);
    setAll(false);
  };

  return (
    <div role="search" className="tr-js">
      <label htmlFor="caz" className="block text-sm font-semibold text-ink">
        Caută o lege, un articol sau un proiect
      </label>
      <div className="relative mt-2">
        <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          id="caz"
          type="search"
          value={query}
          onChange={(e) => pick(e.target.value)}
          placeholder={`De exemplu, ${examples[0] ?? 'Codul fiscal'}`}
          autoComplete="off"
          className={`${inputCls} pl-10 pr-11 [&::-webkit-search-cancel-button]:hidden`}
        />
        {query && (
          <button
            type="button"
            aria-label="Golește căutarea"
            onClick={() => pick('')}
            className="absolute right-1 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>

      <p role="status" className="sr-only">
        {q.length >= 2 ? `${hits.length} cazuri` : ''}
      </p>
      {q.length < 2 ? (
        <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          Încearcă:
          {examples.map((e) => (
            <button key={e} type="button" onClick={() => pick(e)} className="min-h-9 font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2">
              {e}
            </button>
          ))}
        </p>
      ) : hits.length === 0 ? (
        <p className="mt-3 text-sm leading-6 text-body">
          Niciun caz verificat pentru „{q}”. Nu înseamnă că legea n-are greșeli: aici sunt doar cele verificate unul câte unul.
        </p>
      ) : (
        <>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {(all ? hits : hits.slice(0, SHOWN)).map((c) => (
              <li key={c.href}>
                <a href={c.href} className="group flex items-start gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-muted">{c.chip}</span>
                    <span className="mt-0.5 block text-[15px] leading-6 text-ink decoration-1 underline-offset-4 group-hover:underline">{c.title}</span>
                  </span>
                  <ArrowRight aria-hidden className="mt-3 h-4 w-4 shrink-0 text-muted" />
                </a>
              </li>
            ))}
          </ul>
          {!all && hits.length > SHOWN && (
            <button type="button" onClick={() => setAll(true)} className={`mt-3 min-h-11 px-4 text-sm ${btnSecondary}`}>
              Arată toate cele {hits.length}
            </button>
          )}
        </>
      )}
    </div>
  );
}
