'use client';

// Explorator interactiv pentru constatările VERIFICATE CAZ CU CAZ publicate pe /trimiteri:
//   1. Legislație consolidată: strict TP-urile verificate pe textul actelor (audit stratificat + vitrină)
//   2. Proiecte în Parlament: strict TP-urile verificate vizual pe PDF-urile oficiale
//   3. Auto-referințe: strict cele 2 articole confirmate pe textele originale din Monitorul Oficial
//
// Toate rândurile sunt pre-randate de server (0 cereri suplimentare la client; funcționează și fără JS).
// Constatările neverificate din scanarea brută rămân interne până la verificarea individuală.

import { useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { BillFindingCard, BrokenFindingCard, ConflictCard, SelfReferenceCard } from '@/components/trimiteri/FindingCards';
import {
  BILL_CHECK_LABEL,
  BROKEN_CHECK_LABEL,
  OVERTAKEN_LABEL,
  type BillCheckKey,
  type BrokenCheckKey,
  type VerifiedBillRow,
  type VerifiedBrokenRow,
  type VerifiedConflictRow,
  type VerifiedCycleRow,
} from '@/lib/trimiteri-shared';
import { inputCls, panel } from '@/components/ui';

type TabKey = 'broken' | 'bills' | 'conflicts' | 'cycles';

const PAGE_SIZE = 20;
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

function Empty() {
  return (
    <div className="px-6 py-12 text-center text-sm text-muted">
      Niciun caz nu se potrivește cu ce ai căutat. Încearcă alt cuvânt sau resetează filtrele.
    </div>
  );
}

interface Props {
  verifiedBroken: VerifiedBrokenRow[];
  verifiedBills: VerifiedBillRow[];
  verifiedConflicts?: VerifiedConflictRow[];
  verifiedCycles: VerifiedCycleRow[];
}

export default function TrimiteriExplorer({
  verifiedBroken,
  verifiedBills,
  verifiedConflicts = [],
  verifiedCycles,
}: Props) {
  const [tab, setTab] = useState<TabKey>('broken');

  // Filtre per filă
  const [query, setQuery] = useState('');
  const [brokenCheck, setBrokenCheck] = useState<'all' | BrokenCheckKey>('all');
  const [brokenClass, setBrokenClass] = useState<'b' | 'r' | 'all'>('b');
  const [onlyAfterBreak, setOnlyAfterBreak] = useState(false);

  const [billCheck, setBillCheck] = useState<'all' | 'overtaken' | BillCheckKey>('all');
  const [billChamber, setBillChamber] = useState<'all' | 'camera' | 'senat'>('all');

  const [page, setPage] = useState(1);
  const tabRefs = useRef<Record<TabKey, HTMLButtonElement | null>>({
    broken: null,
    bills: null,
    conflicts: null,
    cycles: null,
  });

  const brokenOnlyCount = useMemo(() => verifiedBroken.filter((r) => r.cl === 'b').length, [verifiedBroken]);
  const redirectedOnlyCount = useMemo(() => verifiedBroken.filter((r) => r.cl === 'r').length, [verifiedBroken]);

  const switchTab = (next: TabKey) => {
    setTab(next);
    setPage(1);
  };

  const onTabKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>, current: TabKey) => {
    const order: TabKey[] = ['broken', 'bills', 'conflicts', 'cycles'];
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

  const qNorm = norm(query.trim());

  const filteredBroken = useMemo(() => {
    return verifiedBroken.filter((r) => {
      if (brokenClass !== 'all' && r.cl !== brokenClass) return false;
      if (brokenCheck !== 'all' && r.ch !== brokenCheck) return false;
      if (onlyAfterBreak && !r.ab) return false;
      if (qNorm) {
        const hay = norm(`${r.sc} ${r.tc} ${r.rw} ${r.su} ${r.tu ?? ''} ${r.bb ?? ''} ${r.ib ?? ''} ${r.q} ${r.vn}`);
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    });
  }, [verifiedBroken, brokenClass, brokenCheck, onlyAfterBreak, qNorm]);

  const filteredBills = useMemo(() => {
    return verifiedBills.filter((r) => {
      // Un proiect depășit de o lege nouă nu e o greșeală de tipul lui: are filtrul lui.
      if (billCheck !== 'all' && (r.dp ? 'overtaken' : r.ch) !== billCheck) return false;
      if (billChamber !== 'all' && r.cm !== billChamber) return false;
      if (qNorm) {
        const hay = norm(`${r.bi} ${r.bt} ${r.tc} ${r.tu} ${r.st} ${r.bb} ${r.q} ${r.vn} ${r.pdf}`);
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    });
  }, [verifiedBills, billCheck, billChamber, qNorm]);

  const filteredConflicts = useMemo(() => {
    return verifiedConflicts.filter((c) => {
      if (!qNorm) return true;
      const hay = norm(
        `${c.id} ${c.target_cite} ${c.target_unit} ${c.note} ` +
          c.bills.map((b) => `${b.bill_id} ${b.stage} ${b.summary} ${b.pdf_ref}`).join(' '),
      );
      return hay.includes(qNorm);
    });
  }, [verifiedConflicts, qNorm]);

  const filteredCycles = useMemo(() => {
    return verifiedCycles.filter((r) => {
      if (qNorm) {
        const hay = norm(`${r.mo} ${r.vn} ` + r.ns.map((n) => `${n.c} ${n.u} ${n.tx}`).join(' '));
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    });
  }, [verifiedCycles, qNorm]);

  const activeListLen =
    tab === 'broken'
      ? filteredBroken.length
      : tab === 'bills'
        ? filteredBills.length
        : tab === 'conflicts'
          ? filteredConflicts.length
          : filteredCycles.length;
  const totalPages = Math.max(1, Math.ceil(activeListLen / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const sliceStart = (safePage - 1) * PAGE_SIZE;

  const clearFilters = () => {
    setQuery('');
    setBrokenCheck('all');
    setBrokenClass('b');
    setOnlyAfterBreak(false);
    setBillCheck('all');
    setBillChamber('all');
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(query.trim()) ||
    (tab === 'broken' && (brokenCheck !== 'all' || brokenClass !== 'b' || onlyAfterBreak)) ||
    (tab === 'bills' && (billCheck !== 'all' || billChamber !== 'all'));

  return (
    <div className={`${panel} overflow-hidden`}>
      {/* ─── Bară de file pe un singur rând (WCAG tablist) ─── */}
      <div className="border-b border-line bg-sunken/50 px-2 sm:px-4">
        <div
          role="tablist"
          aria-label="Tipuri de cazuri verificate"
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
              {nr(verifiedBroken.length)}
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
            <span>Proiecte din Parlament</span>
            <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] tabular-nums text-body">
              {nr(verifiedBills.length)}
            </span>
          </button>

          <button
            ref={(el) => {
              tabRefs.current.conflicts = el;
            }}
            type="button"
            role="tab"
            id="tab-conflicts"
            aria-selected={tab === 'conflicts'}
            tabIndex={tab === 'conflicts' ? 0 : -1}
            onClick={() => switchTab('conflicts')}
            onKeyDown={(e) => onTabKeyDown(e, 'conflicts')}
            className={tabCls}
          >
            <span>Proiecte care schimbă același text</span>
            <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] tabular-nums text-body">
              {nr(verifiedConflicts.length)}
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
            <span>Trimit la ele însele</span>
            <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] tabular-nums text-body">
              {nr(verifiedCycles.length)}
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
              Caută printre cazurile verificate
            </label>
            <input
              id="trimiteri-search"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={
                tab === 'broken'
                  ? 'Caută după lege, cod, articol (ex. Codul fiscal, Legea nr. 277/2010, art. 79)…'
                  : tab === 'bills'
                    ? 'Caută după numărul proiectului (Pl-x 138/2026, B606) sau lege…'
                    : 'Caută după Legea nr. 265/2022, OUG nr. 124/2021, art. 90…'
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
            <span className="tabular-nums">{nr(activeListLen)} {activeListLen === 1 ? 'caz' : 'cazuri'}</span>
            {hasActiveFilters && (
              <button type="button" onClick={clearFilters} className="font-semibold text-link hover:underline">
                Resetează filtrele
              </button>
            )}
          </div>
        </div>

        {/* Filtre specifice filei active */}
        {tab !== 'cycles' && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {tab === 'broken' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setBrokenClass('b');
                    setPage(1);
                  }}
                  className={pillCls(brokenClass === 'b')}
                >
                  Rupte ({nr(brokenOnlyCount)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBrokenClass('r');
                    setPage(1);
                  }}
                  className={pillCls(brokenClass === 'r')}
                >
                  Acoperite de o lege nouă ({nr(redirectedOnlyCount)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBrokenClass('all');
                    setPage(1);
                  }}
                  className={pillCls(brokenClass === 'all')}
                >
                  Toate ({nr(verifiedBroken.length)})
                </button>
                <span aria-hidden className="mx-1 h-4 w-px bg-line" />
                {(['all', 'repealed_act', 'repealed_unit', 'internal_repealed_unit', 'missing_unit'] as const).map(
                  (k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        setBrokenCheck(k);
                        setPage(1);
                      }}
                      className={pillCls(brokenCheck === k)}
                    >
                      {k === 'all' ? 'Orice tip' : BROKEN_CHECK_LABEL[k].replace(/^Trimite la /, '')}
                    </button>
                  ),
                )}
                <span aria-hidden className="mx-1 h-4 w-px bg-line" />
                <button
                  type="button"
                  aria-pressed={onlyAfterBreak}
                  onClick={() => {
                    setOnlyAfterBreak((v) => !v);
                    setPage(1);
                  }}
                  className={pillCls(onlyAfterBreak)}
                >
                  Scrise după abrogare
                </button>
              </>
            )}

            {tab === 'bills' && (
              <>
                {(
                  [
                    'all',
                    'bill_targets_repealed_unit',
                    'bill_insert_collision',
                    'bill_targets_missing_unit',
                    'bill_introduces_broken_ref',
                    'bill_amends_repealed_act',
                    'overtaken',
                  ] as const
                ).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setBillCheck(k);
                      setPage(1);
                    }}
                    className={pillCls(billCheck === k)}
                  >
                    {k === 'all' ? 'Toate cazurile' : k === 'overtaken' ? OVERTAKEN_LABEL : BILL_CHECK_LABEL[k]}
                  </button>
                ))}
                <span aria-hidden className="mx-1 h-4 w-px bg-line" />
                {(['all', 'camera', 'senat'] as const).map((cm) => (
                  <button
                    key={cm}
                    type="button"
                    onClick={() => {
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
          </div>
        )}
      </div>

      {/* ─── Panou 1: legile în vigoare ─── */}
      {tab === 'broken' && (
        <div role="tabpanel" aria-labelledby="tab-broken">
          {filteredBroken.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-line">
              {filteredBroken.slice(sliceStart, sliceStart + PAGE_SIZE).map((r) => (
                <li key={r.id}>
                  <BrokenFindingCard r={r} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* ─── Panou 2: proiectele din Parlament ─── */}
      {tab === 'bills' && (
        <div role="tabpanel" aria-labelledby="tab-bills">
          {filteredBills.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-line">
              {filteredBills.slice(sliceStart, sliceStart + PAGE_SIZE).map((r) => (
                <li key={r.id}>
                  <BillFindingCard r={r} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* ─── Panou 3: proiecte care schimbă același text ─── */}
      {tab === 'conflicts' && (
        <div role="tabpanel" aria-labelledby="tab-conflicts">
          {filteredConflicts.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-line">
              {filteredConflicts.slice(sliceStart, sliceStart + PAGE_SIZE).map((c) => (
                <li key={c.id}>
                  <ConflictCard c={c} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* ─── Panou 4: articole care trimit la ele însele ─── */}
      {tab === 'cycles' && (
        <div role="tabpanel" aria-labelledby="tab-cycles">
          {filteredCycles.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-line">
              {filteredCycles.map((r) => (
                <li key={r.id}>
                  <SelfReferenceCard r={r} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* ─── Paginare ─── */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-sunken/40 px-4 py-3 text-xs sm:px-5">
        <span className="tabular-nums text-muted">
          Afișate {activeListLen === 0 ? 0 : sliceStart + 1}–{Math.min(sliceStart + PAGE_SIZE, activeListLen)} din{' '}
          {nr(activeListLen)} cazuri verificate
        </span>

        {totalPages > 1 && (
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
