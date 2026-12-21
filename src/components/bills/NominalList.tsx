'use client';

import { useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ExternalLink } from 'lucide-react';
import type { PlenaryVote } from '@/lib/types';
import { CHAMBER_SITE, CHOICES, memberWord, voteLabel } from '@/lib/vote-text';
import { countWord } from '@/lib/format';
import type { NominalFile, NominalRow } from '@/lib/liste';
import { useLazyList } from '@/lib/useLazyList';
import { PartyTag } from '@/components/ui';
import ChoiceMarker from './ChoiceMarker';

const linkCls =
  'font-semibold text-link underline underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-focus';

/** Rândurile, deja ordonate în fișier, strânse pe vot și apoi pe grup. */
function group(rows: NominalRow[], parties: string[]) {
  const out: { choice: (typeof CHOICES)[number]; n: number; parties: { party: string; members: NominalRow[] }[] }[] = [];
  for (const row of rows) {
    const choice = CHOICES[row[2]];
    let g = out.at(-1);
    if (g?.choice !== choice) out.push((g = { choice, n: 0, parties: [] }));
    g.n++;
    const party = parties[row[1]];
    let p = g.parties.at(-1);
    if (p?.party !== party) g.parties.push((p = { party, members: [] }));
    p.members.push(row);
  }
  return out;
}

/**
 * „Cum a votat fiecare deputat”: lista nominală a unui vot, încărcată din /voturi/<slug>.json abia când cititorul o
 * deschide (în pagină, sute de nume la fiecare vot cântăreau cât restul paginii). Același aspect ca lista randată pe
 * server până pe 12 decembrie 2026. Fără JavaScript sau dacă fișierul nu vine, rămâne legătura spre votul oficial.
 */
export default function NominalList({
  src,
  vote,
  count,
  chamber,
  joint,
  question,
  url,
}: {
  src: string;
  /** `${camera}-${id}`, cheia votului în fișier. */
  vote: string;
  count: number;
  chamber: PlenaryVote['chamber'];
  joint?: true;
  question: PlenaryVote['question'];
  url: string;
}) {
  const [one, many] = memberWord({ chamber, joint });
  const [open, setOpen] = useState(false);
  const list = useLazyList<NominalFile>(src);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const allRows = list.data?.v[vote];
  // „Județul”: doar parlamentarii aleși acolo (după fișele oficiale, /parlamentari/judete.json, citit odată cu lista).
  // Cine nu are pagină pe site nu poate fi pus într-un județ, deci iese din lista filtrată; rezultatul votului, deasupra,
  // rămâne al întregii camere.
  const seats = useLazyList<Record<string, string>>('/parlamentari/judete.json');
  const [county, setCounty] = useState('');
  const counties = useMemo(
    () => (seats.data ? [...new Set(Object.values(seats.data))].filter((c) => c !== 'minoritati').sort((a, b) => a.localeCompare(b, 'ro')) : []),
    [seats.data],
  );
  const rows = county && allRows && seats.data ? allRows.filter((r) => r[3] && seats.data![r[3]] === county) : allRows;

  const toggle = () => {
    if (!open) {
      list.load();
      seats.load();
    }
    setOpen(!open);
  };
  const retry = () => {
    list.load();
    // Butonul „Încearcă din nou” dispare odată cu eroarea; focusul trece pe butonul listei, chiar deasupra.
    button.current?.focus();
  };
  const official = (
    <a href={url} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 ${linkCls}`}>
      lista pe {CHAMBER_SITE[chamber]}
      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="sr-only">(se deschide într-o filă nouă)</span>
    </a>
  );

  return (
    <div className="mt-4 border-t border-line pt-2">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={toggle}
        onPointerEnter={(e) => e.pointerType === 'mouse' && list.warm()}
        onFocus={list.warm}
        className="js-only inline-flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-lg py-2 text-left text-sm font-semibold text-ink hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-focus"
      >
        <span>
          Cum a votat fiecare {one} <span className="font-normal tabular-nums text-muted">({count})</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-link">
          {open ? 'Închide lista' : 'Deschide lista'}
          <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden />
        </span>
      </button>
      <noscript>
        <p className="py-2 text-sm leading-6 text-body">
          Cum a votat fiecare {one} ({count}): vezi {official}.
        </p>
      </noscript>
      <p className="sr-only" aria-live="polite">
        {open && list.status === 'loading' ? 'Se încarcă lista…' : open && list.status === 'error' ? 'Lista nu s-a încărcat.' : ''}
      </p>

      <div id={id} hidden={!open} className="mt-2 pb-2">
        {allRows && list.data && counties.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <label htmlFor={`${id}-judet`} className="font-semibold text-ink">
              Județul
            </label>
            <select
              id={`${id}-judet`}
              value={county}
              onChange={(e) => setCounty(e.target.value)}
              className="min-h-11 cursor-pointer rounded-lg border border-line-strong bg-surface px-3 text-[15px] text-ink sm:text-sm"
            >
              <option value="">Toată țara</option>
              {counties.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="minoritati">Minoritățile naționale</option>
            </select>
            {county && rows && (
              <span className="text-muted" aria-live="polite">
                {rows.length === 0
                  ? `Niciun ${one} din ${county === 'minoritati' ? 'minoritățile naționale' : county} în această listă.`
                  : `${countWord(rows.length, one, many)} din ${county === 'minoritati' ? 'minoritățile naționale' : county}, din ${count}.`}
              </span>
            )}
          </div>
        )}
        {rows && list.data ? (
          <div className="space-y-6">
            {group(rows, list.data.p).map(({ choice, n, parties }) => (
              <div key={choice} className="rounded-xl bg-sunken px-4 py-3.5">
                <h4 className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5 text-sm font-semibold text-ink">
                  <span className="inline-flex items-center gap-2">
                    <ChoiceMarker choice={choice} />
                    {voteLabel(choice, question)}
                  </span>
                  <span className="text-xs font-normal tabular-nums text-muted">{countWord(n, one, many)}</span>
                </h4>
                <div className="mt-3 divide-y divide-line">
                  {parties.map(({ party, members }) => (
                    <div key={party} className="py-3 first:pt-0 last:pb-0">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <PartyTag party={party} />
                        <span className="text-xs tabular-nums text-muted">{members.length}</span>
                      </div>
                      <ul className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                        {members.map(([name, , , mp], i) => (
                          <li key={i} className="py-0.5 text-sm leading-6 text-body">
                            {mp ? (
                              // Fără preîncărcare: deschisă, lista ar cere pe loc paginile tuturor parlamentarilor de pe ecran.
                              <Link
                                href={`/parlamentari/${mp}`}
                                prefetch={false}
                                className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-focus"
                              >
                                {name}
                              </Link>
                            ) : (
                              <span className="text-ink">{name}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : list.status === 'error' || (list.status === 'ready' && !rows) ? (
          <div className="rounded-xl bg-sunken px-4 py-3.5 text-sm leading-6 text-body">
            <p className="font-semibold text-ink">Lista nu s-a încărcat.</p>
            <p className="mt-1">
              <button type="button" onClick={retry} className={`cursor-pointer ${linkCls}`}>
                Încearcă din nou
              </button>{' '}
              sau vezi {official}.
            </p>
          </div>
        ) : (
          <p className="list-wait flex min-h-11 items-center text-sm text-muted">Se încarcă lista…</p>
        )}
      </div>
    </div>
  );
}
