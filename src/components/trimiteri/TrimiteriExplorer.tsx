'use client';

// Explorator interactiv pentru cele trei analize de pe /trimiteri:
//   1. Trimiteri rupte și redirecționate în legi în vigoare (`confirmed_in_force`, 1.093 + 195)
//   2. Proiecte de lege în dezbatere în Parlament cu erori de trimitere / coliziuni (70 în 50 proiecte)
//   3. Definiții și trimiteri circulare (51)
//
// Primele 15 rânduri vin randate de server (funcționează și fără JavaScript); restul se încarcă din
// `/trimiteri/date.json` la prima interacțiune (schimbare filă, filtru, căutare sau paginare).

import { useCallback, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight, ExternalLink, Search, X } from 'lucide-react';
import {
  BILL_CHECK_LABEL,
  BROKEN_CHECK_LABEL,
  CYCLE_CHECK_LABEL,
  formatUnitId,
  type BillCheckKey,
  type BrokenCheckKey,
  type CompactBillRow,
  type CompactBrokenRow,
  type CompactCycleRow,
  type CycleCheckKey,
  type TrimiteriDatePayload,
} from '@/lib/trimiteri-shared';
import { inputCls, linkCls, panel } from '@/components/ui';

type TabKey = 'broken' | 'bills' | 'cycles';

const PAGE_SIZE = 25;
const MONTHS_SHORT = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'];

function dateShort(iso?: string) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso ?? '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const nr = (n: number) => n.toLocaleString('ro-RO');

const pillCls = (on: boolean) =>
  `inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
    on
      ? 'border-brand bg-brand-soft text-ink'
      : 'border-line bg-surface text-body hover:border-line-strong hover:text-ink'
  }`;

const tabCls =
  'relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap px-4 py-3 text-sm font-semibold text-muted transition-colors hover:text-ink aria-selected:text-ink after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-transparent aria-selected:after:border-brand';

interface Props {
  initialBroken: CompactBrokenRow[];
  initialBills: CompactBillRow[];
  initialCycles: CompactCycleRow[];
  counts: {
    broken: number;
    redirected: number;
    bills: number;
    cycles: number;
  };
}

export default function TrimiteriExplorer({ initialBroken, initialBills, initialCycles, counts }: Props) {
  const [tab, setTab] = useState<TabKey>('broken');
  const [allData, setAllData] = useState<TrimiteriDatePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const fetchedRef = useRef(false);

  // Filtre per filă
  const [query, setQuery] = useState('');
  const [brokenCheck, setBrokenCheck] = useState<'all' | BrokenCheckKey>('all');
  const [brokenClass, setBrokenClass] = useState<'b' | 'r' | 'all'>('b');
  const [onlyAfterBreak, setOnlyAfterBreak] = useState(false);
  const [onlyCodes, setOnlyCodes] = useState(false);

  const [billCheck, setBillCheck] = useState<'all' | BillCheckKey>('all');
  const [billChamber, setBillChamber] = useState<'all' | 'camera' | 'senat'>('all');

  const [cycleCheck, setCycleCheck] = useState<'all' | CycleCheckKey>('all');
  const [onlyVerifiedCycles, setOnlyVerifiedCycles] = useState(false);

  const [page, setPage] = useState(1);
  const tabRefs = useRef<Record<TabKey, HTMLButtonElement | null>>({ broken: null, bills: null, cycles: null });

  const ensureLoaded = useCallback(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    setLoading(true);
    setLoadError(false);
    fetch('/trimiteri/date.json')
      .then((r) => {
        if (!r.ok) throw new Error('HTTP error');
        return r.json() as Promise<TrimiteriDatePayload>;
      })
      .then((json) => {
        setAllData(json);
        setLoading(false);
      })
      .catch(() => {
        fetchedRef.current = false;
        setLoadError(true);
        setLoading(false);
      });
  }, []);

  const switchTab = (next: TabKey) => {
    ensureLoaded();
    setTab(next);
    setPage(1);
  };

  const onTabKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>, current: TabKey) => {
    const order: TabKey[] = ['broken', 'bills', 'cycles'];
    const idx = order.indexOf(current);
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % order.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + order.length) % order.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = order.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const next = order[nextIdx];
      switchTab(next);
      tabRefs.current[next]?.focus();
    }
  };

  const brokenRows = allData?.broken ?? initialBroken;
  const billRows = allData?.bills ?? initialBills;
  const cycleRows = allData?.cycles ?? initialCycles;

  const qNorm = norm(query.trim());

  const filteredBroken = useMemo(() => {
    return brokenRows.filter((r) => {
      if (brokenClass !== 'all' && r.cl !== brokenClass) return false;
      if (brokenCheck !== 'all' && r.ch !== brokenCheck) return false;
      if (onlyAfterBreak && !r.ab) return false;
      if (onlyCodes && r.sk !== 'cod') return false;
      if (qNorm) {
        const hay = norm(`${r.sc} ${r.tc} ${r.rw} ${r.su} ${r.tu ?? ''} ${r.bb ?? ''} ${r.ib ?? ''} ${r.q}`);
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    });
  }, [brokenRows, brokenClass, brokenCheck, onlyAfterBreak, onlyCodes, qNorm]);

  const filteredBills = useMemo(() => {
    return billRows.filter((r) => {
      if (billCheck !== 'all' && r.ch !== billCheck) return false;
      if (billChamber !== 'all' && r.cm !== billChamber) return false;
      if (qNorm) {
        const hay = norm(`${r.bi} ${r.bt} ${r.tc} ${r.tu} ${r.st} ${r.bb} ${r.q}`);
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    });
  }, [billRows, billCheck, billChamber, qNorm]);

  const filteredCycles = useMemo(() => {
    return cycleRows.filter((r) => {
      if (cycleCheck !== 'all' && r.ch !== cycleCheck) return false;
      if (onlyVerifiedCycles && !r.vr) return false;
      if (qNorm) {
        const hay = norm(r.ns.map((n) => `${n.c} ${n.u} ${n.t} ${n.tx}`).join(' '));
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    });
  }, [cycleRows, cycleCheck, onlyVerifiedCycles, qNorm]);

  const activeListLen = tab === 'broken' ? filteredBroken.length : tab === 'bills' ? filteredBills.length : filteredCycles.length;
  const totalPages = Math.max(1, Math.ceil(activeListLen / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const sliceStart = (safePage - 1) * PAGE_SIZE;

  const isUsingInitialSlice = !allData && tab === 'broken' && brokenClass === 'b' && brokenCheck === 'all' && !onlyAfterBreak && !onlyCodes && !qNorm;
  const shownTotalLabel = isUsingInitialSlice ? counts.broken : activeListLen;

  const clearFilters = () => {
    setQuery('');
    setBrokenCheck('all');
    setBrokenClass('b');
    setOnlyAfterBreak(false);
    setOnlyCodes(false);
    setBillCheck('all');
    setBillChamber('all');
    setCycleCheck('all');
    setOnlyVerifiedCycles(false);
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(query.trim()) ||
    (tab === 'broken' && (brokenCheck !== 'all' || brokenClass !== 'b' || onlyAfterBreak || onlyCodes)) ||
    (tab === 'bills' && (billCheck !== 'all' || billChamber !== 'all')) ||
    (tab === 'cycles' && (cycleCheck !== 'all' || onlyVerifiedCycles));

  return (
    <div className={`${panel} overflow-hidden`}>
      {/* ─── Bară de file pe un singur rând (WCAG tablist, scrollabilă pe ecran îngust) ─── */}
      <div className="border-b border-line bg-sunken/50 px-2 sm:px-4">
        <div
          role="tablist"
          aria-label="Categorii de constatări legislative"
          className="flex overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <button
            ref={(el) => {
              tabRefs.current.broken = el;
            }}
            type="button"
            role="tab"
            id="tab-broken"
            aria-selected={tab === 'broken'}
            tabIndex={tab === 'broken' ? 0 : -1}
            onClick={() => switchTab('broken')}
            onKeyDown={(e) => onTabKeyDown(e, 'broken')}
            className={tabCls}
          >
            <span>Legi în vigoare</span>
            <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] tabular-nums text-body">
              {nr(counts.broken)}
            </span>
          </button>

          <button
            ref={(el) => {
              tabRefs.current.bills = el;
            }}
            type="button"
            role="tab"
            id="tab-bills"
            aria-selected={tab === 'bills'}
            tabIndex={tab === 'bills' ? 0 : -1}
            onClick={() => switchTab('bills')}
            onKeyDown={(e) => onTabKeyDown(e, 'bills')}
            className={tabCls}
          >
            <span>Proiecte în Parlament</span>
            <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] tabular-nums text-body">
              {nr(counts.bills)}
            </span>
          </button>

          <button
            ref={(el) => {
              tabRefs.current.cycles = el;
            }}
            type="button"
            role="tab"
            id="tab-cycles"
            aria-selected={tab === 'cycles'}
            tabIndex={tab === 'cycles' ? 0 : -1}
            onClick={() => switchTab('cycles')}
            onKeyDown={(e) => onTabKeyDown(e, 'cycles')}
            className={tabCls}
          >
            <span>Definiții și bucle</span>
            <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] tabular-nums text-body">
              {nr(counts.cycles)}
            </span>
          </button>
        </div>
      </div>

      {/* ─── Căutare + filtre contextuale ─── */}
      <div className="border-b border-line p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <label htmlFor="trimiteri-search" className="sr-only">
              Caută după lege, cod, proiect, articol sau citat
            </label>
            <input
              id="trimiteri-search"
              type="search"
              value={query}
              onFocus={ensureLoaded}
              onChange={(e) => {
                ensureLoaded();
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={
                tab === 'broken'
                  ? 'Caută după lege, cod, articol (ex. Codul fiscal, Legea nr. 277/2010, art. 68)…'
                  : tab === 'bills'
                    ? 'Caută după PL-x, B, Codul fiscal, Legea nr. 135/2020…'
                    : 'Caută după act, termen definit (ex. supraveghere vamală, art. 90)…'
              }
              className={`${inputCls} h-10 pl-10 pr-9 text-sm`}
            />
            {query && (
              <button
                type="button"
                aria-label="Golește căutarea"
                onClick={() => {
                  setQuery('');
                  setPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>
          <div className="flex items-center justify-between gap-3 text-xs text-muted sm:justify-end">
            <span className="tabular-nums">
              {loading ? 'Se încarcă toate rândurile…' : `${nr(shownTotalLabel)} rezultate`}
            </span>
            {hasActiveFilters && (
              <button type="button" onClick={clearFilters} className="font-semibold text-link hover:underline">
                Resetează filtrele
              </button>
            )}
          </div>
        </div>

        {/* Filtre specifice filei active */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {tab === 'broken' && (
            <>
              <button
                type="button"
                onClick={() => {
                  ensureLoaded();
                  setBrokenClass('b');
                  setPage(1);
                }}
                className={pillCls(brokenClass === 'b')}
              >
                Rupte ({nr(counts.broken)})
              </button>
              <button
                type="button"
                onClick={() => {
                  ensureLoaded();
                  setBrokenClass('r');
                  setPage(1);
                }}
                className={pillCls(brokenClass === 'r')}
              >
                Cu redirecționare ({nr(counts.redirected)})
              </button>
              <button
                type="button"
                onClick={() => {
                  ensureLoaded();
                  setBrokenClass('all');
                  setPage(1);
                }}
                className={pillCls(brokenClass === 'all')}
              >
                Toate ({nr(counts.broken + counts.redirected)})
              </button>
              <span aria-hidden className="mx-1 h-4 w-px bg-line" />
              {(['all', 'repealed_act', 'repealed_unit', 'internal_repealed_unit', 'missing_unit'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    ensureLoaded();
                    setBrokenCheck(k);
                    setPage(1);
                  }}
                  className={pillCls(brokenCheck === k)}
                >
                  {k === 'all' ? 'Orice tip' : BROKEN_CHECK_LABEL[k]}
                </button>
              ))}
              <span aria-hidden className="mx-1 h-4 w-px bg-line" />
              <button
                type="button"
                aria-pressed={onlyAfterBreak}
                onClick={() => {
                  ensureLoaded();
                  setOnlyAfterBreak((v) => !v);
                  setPage(1);
                }}
                className={pillCls(onlyAfterBreak)}
              >
                Introduse după rupere
              </button>
              <button
                type="button"
                aria-pressed={onlyCodes}
                onClick={() => {
                  ensureLoaded();
                  setOnlyCodes((v) => !v);
                  setPage(1);
                }}
                className={pillCls(onlyCodes)}
              >
                Doar coduri
              </button>
            </>
          )}

          {tab === 'bills' && (
            <>
              {(['all', 'bill_targets_repealed_unit', 'bill_insert_collision', 'bill_targets_missing_unit', 'bill_introduces_broken_ref', 'bill_amends_repealed_act'] as const).map(
                (k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      ensureLoaded();
                      setBillCheck(k);
                      setPage(1);
                    }}
                    className={pillCls(billCheck === k)}
                  >
                    {k === 'all' ? 'Toate erorile' : BILL_CHECK_LABEL[k]}
                  </button>
                ),
              )}
              <span aria-hidden className="mx-1 h-4 w-px bg-line" />
              {(['all', 'camera', 'senat'] as const).map((cm) => (
                <button
                  key={cm}
                  type="button"
                  onClick={() => {
                    ensureLoaded();
                    setBillChamber(cm);
                    setPage(1);
                  }}
                  className={pillCls(billChamber === cm)}
                >
                  {cm === 'all' ? 'Ambele camere' : cm === 'camera' ? 'Camera Deputaților' : 'Senat'}
                </button>
              ))}
            </>
          )}

          {tab === 'cycles' && (
            <>
              <button
                type="button"
                aria-pressed={onlyVerifiedCycles}
                onClick={() => {
                  ensureLoaded();
                  setOnlyVerifiedCycles((v) => !v);
                  setPage(1);
                }}
                className={pillCls(onlyVerifiedCycles)}
              >
                Doar cazuri verificate manual
              </button>
              <span aria-hidden className="mx-1 h-4 w-px bg-line" />
              {(['all', 'self_reference', 'lexical_definition_cycle', 'lexical_self_definition', 'definition_cycle', 'mutual_delegation_cycle'] as const).map(
                (k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      ensureLoaded();
                      setCycleCheck(k);
                      setPage(1);
                    }}
                    className={pillCls(cycleCheck === k)}
                  >
                    {k === 'all' ? 'Toate tipurile' : CYCLE_CHECK_LABEL[k]}
                  </button>
                ),
              )}
            </>
          )}
        </div>
        {loadError && (
          <p role="alert" className="mt-3 text-xs font-medium text-risk-red-text">
            Nu am putut încărca lista completă (`/trimiteri/date.json`). Încearcă din nou.
          </p>
        )}
      </div>

      {/* ─── Panou 1: Legi în vigoare ─── */}
      {tab === 'broken' && (
        <div role="tabpanel" aria-labelledby="tab-broken">
          {filteredBroken.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-muted">
              Nicio constatare nu corespunde filtrelor curente.
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {filteredBroken.slice(sliceStart, sliceStart + PAGE_SIZE).map((r) => (
                <li key={r.id} className="p-4 transition-colors hover:bg-sunken/30 sm:px-5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 font-semibold ${
                        r.cl === 'r' ? 'bg-risk-amber-soft text-risk-amber-text' : 'bg-risk-red-soft text-risk-red-text'
                      }`}
                    >
                      {r.cl === 'r' ? 'Redirecționată' : BROKEN_CHECK_LABEL[r.ch]}
                    </span>
                    {r.ab === 1 && (
                      <span className="inline-flex items-center rounded-full bg-brand-soft px-2 py-0.5 font-semibold text-ink">
                        {r.ak === 'enacted_after_break' ? 'Adoptată după rupere' : 'Modificată după rupere'}
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-muted">{r.id}</span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[14.5px] leading-6">
                    <a href={`/acte/${r.ss}`} className={linkCls}>
                      {r.sc}
                    </a>
                    <span className="text-xs font-medium text-muted">{formatUnitId(r.su)}</span>
                    <ArrowRight aria-hidden className="inline h-3.5 w-3.5 shrink-0 self-center text-muted" />
                    <a href={`/acte/${r.ts}`} className={linkCls}>
                      {r.tc}
                    </a>
                    {r.tu && <span className="text-xs font-medium text-muted">{formatUnitId(r.tu)}</span>}
                  </div>

                  <p className="mt-1.5 text-[13.5px] leading-5 text-body">„{r.q}”</p>

                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                    {r.bb && (
                      <span>
                        Ruptă de <strong className="font-semibold text-body">{r.bb}</strong>
                        {r.bo ? ` (${dateShort(r.bo)})` : ''}
                      </span>
                    )}
                    {r.ab === 1 && r.ib && (
                      <span>
                        Introdusă de <strong className="font-semibold text-body">{r.ib}</strong>
                        {r.io ? ` (${dateShort(r.io)})` : ''}
                      </span>
                    )}
                    {r.rd && (
                      <span>
                        Clauză de redirecționare: <strong className="font-semibold text-body">{r.rd}</strong>
                      </span>
                    )}
                  </div>

                  {(r.sa || r.ta) && (
                    <details className="mt-2 group">
                      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-semibold text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
                        <span aria-hidden className="inline-block transition-transform group-open:rotate-90">
                          ›
                        </span>
                        Identificatori Akoma Ntoso (AKN)
                      </summary>
                      <div className="mt-1.5 space-y-1 rounded-lg bg-sunken/70 p-2.5 font-mono text-[11.5px] text-body">
                        {r.sa && (
                          <div className="truncate">
                            <span className="text-muted">sursă: </span>
                            {r.sa}
                          </div>
                        )}
                        {r.ta && (
                          <div className="truncate">
                            <span className="text-muted">țintă: </span>
                            {r.ta}
                          </div>
                        )}
                      </div>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* ─── Panou 2: Proiecte în dezbatere în Parlament ─── */}
      {tab === 'bills' && (
        <div role="tabpanel" aria-labelledby="tab-bills">
          {filteredBills.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-muted">
              Niciun proiect nu corespunde filtrelor curente.
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {filteredBills.slice(sliceStart, sliceStart + PAGE_SIZE).map((r) => (
                <li key={r.id} className="p-4 transition-colors hover:bg-sunken/30 sm:px-5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center rounded-full bg-risk-red-soft px-2 py-0.5 font-semibold text-risk-red-text">
                      {BILL_CHECK_LABEL[r.ch]}
                    </span>
                    <span className="inline-flex items-center rounded-md border border-line px-1.5 py-0.5 font-semibold text-body">
                      {r.cm === 'senat' ? 'Senat' : 'Camera'} · {r.st}
                    </span>
                    {r.rg && <span className="tabular-nums text-muted">înreg. {dateShort(r.rg)}</span>}
                    <span className="font-mono text-[11px] text-muted">{r.id}</span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[14.5px] leading-6">
                    <Link href={r.bp} className={linkCls}>
                      {r.bi}
                    </Link>
                    <span className="text-xs font-medium text-muted">{formatUnitId(r.bu)}</span>
                    <ArrowRight aria-hidden className="inline h-3.5 w-3.5 shrink-0 self-center text-muted" />
                    <a href={`/acte/${r.ts}`} className={linkCls}>
                      {r.tc}
                    </a>
                    {r.tu && <span className="text-xs font-medium text-muted">{formatUnitId(r.tu)}</span>}
                  </div>

                  <p className="mt-1 text-xs leading-5 text-muted">{r.bt}</p>
                  <p className="mt-1.5 text-[13.5px] leading-5 text-body">„{r.q}”</p>

                  {r.ex && (
                    <p className="mt-2 rounded-lg border border-line bg-sunken/60 px-3 py-2 text-xs leading-5 text-body">
                      <strong className="font-semibold text-ink">Text existent în lege: </strong>
                      {r.ex}
                    </p>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                    {r.bb && (
                      <span>
                        Abrogat anterior prin <strong className="font-semibold text-body">{r.bb}</strong>
                        {r.bo ? ` (${dateShort(r.bo)})` : ''}
                      </span>
                    )}
                    {r.ta && <span className="font-mono text-[11px]">{r.ta}</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* ─── Panou 3: Definiții și trimiteri circulare ─── */}
      {tab === 'cycles' && (
        <div role="tabpanel" aria-labelledby="tab-cycles">
          {filteredCycles.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-muted">
              Nicio buclă nu corespunde filtrelor curente.
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {filteredCycles.slice(sliceStart, sliceStart + PAGE_SIZE).map((r) => (
                <li key={r.id} className="p-4 transition-colors hover:bg-sunken/30 sm:px-5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center rounded-full bg-risk-amber-soft px-2 py-0.5 font-semibold text-risk-amber-text">
                      {CYCLE_CHECK_LABEL[r.ch]}
                    </span>
                    <span className="inline-flex items-center rounded-md border border-line px-1.5 py-0.5 font-semibold tabular-nums text-body">
                      lungime {r.ln}
                    </span>
                    {r.vr === 1 && (
                      <span className="inline-flex items-center rounded-full bg-brand-soft px-2 py-0.5 font-semibold text-ink">
                        Verificat manual
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-muted">{r.id}</span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[14.5px] leading-6">
                    {r.ns.map((n, i) => (
                      <span key={`${n.s}-${n.u}-${i}`} className="inline-flex flex-wrap items-baseline gap-1.5">
                        {i > 0 && <span className="text-muted">↔</span>}
                        <a href={`/acte/${n.s}`} className={linkCls}>
                          {n.c}
                        </a>
                        <span className="text-xs font-medium text-muted">{formatUnitId(n.u)}</span>
                        {n.t && (
                          <span className="rounded bg-sunken px-1.5 py-0.5 text-xs font-medium text-ink">„{n.t}”</span>
                        )}
                      </span>
                    ))}
                  </div>

                  <div className="mt-2 space-y-1.5">
                    {r.es.map((e, i) => (
                      <p key={i} className="text-[13.5px] leading-5 text-body">
                        <span className="font-mono text-[11.5px] text-muted">[{e.r}]</span> {e.s}
                      </p>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* ─── Paginare / încărcare completă ─── */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-sunken/40 px-4 py-3 text-xs sm:px-5">
        {isUsingInitialSlice ? (
          <button
            type="button"
            onClick={() => {
              ensureLoaded();
            }}
            className="inline-flex items-center gap-1.5 font-semibold text-link hover:underline"
          >
            Încarcă toate cele {nr(counts.broken)} de trimiteri rupte
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </button>
        ) : (
          <span className="tabular-nums text-muted">
            Afișate {activeListLen === 0 ? 0 : sliceStart + 1}–{Math.min(sliceStart + PAGE_SIZE, activeListLen)} din{' '}
            {nr(activeListLen)}
          </span>
        )}

        {!isUsingInitialSlice && totalPages > 1 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-semibold text-ink transition-colors hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
              Înapoi
            </button>
            <span className="tabular-nums text-muted">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-semibold text-ink transition-colors hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-45"
            >
              Înainte
              <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
