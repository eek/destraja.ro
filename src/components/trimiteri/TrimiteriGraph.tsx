'use client';

// Studio vizual interactiv pentru /trimiteri (fără dependențe grele, 100% SVG geometric + CSS vars light/dark):
//   1. Harta coliziunilor din Parlament: graf tripartit Proiecte ↔ Unități contestate ↔ Coduri/Legi + inspector Lean 4
//   2. Graful trimiterilor rupte & cronologia „după abrogare”: rețea sursă → țintă moartă + timeline abrogare → inserare
//   3. Inspector Akoma Ntoso 3.0 XML ↔ Lean 4: 5 studii de caz side-by-side din XML real și teoreme compilate

import { useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import Link from '@/components/site/Link';
import { ArrowRight, Check, Code2, Copy, GitCompareArrows, Network } from 'lucide-react';
import {
  BROKEN_CHECK_LABEL,
  CONFLICT_KIND_LABEL,
  conflictLabel,
  formatUnitId,
  shortCite,
  spanParts,
  type ConflictKindKey,
  type InspectorCase,
  type VerifiedBrokenRow,
  type VerifiedConflictRow,
} from '@/lib/trimiteri-shared';
import { linkCls, panel } from '@/components/ui';
import TrimRef, { RefParts } from '@/components/trimiteri/TrimRef';

type StudioTab = 'conflicts' | 'broken' | 'inspector';

const MONTHS_SHORT = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'];

function dateShort(iso?: string | null) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso ?? '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

function monthsBetween(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.slice(0, 10).split('-').map(Number);
  const [y2, m2, d2] = toIso.slice(0, 10).split('-').map(Number);
  return Math.max(0, Math.round((y2 - y1) * 12 + (m2 - m1) + (d2 - d1) / 30));
}

function shortActLabel(cite: string): string {
  const m = /^(Codul\s+[^(]+)\s*\(/.exec(cite);
  if (m) return m[1].trim();
  return cite
    .replace(/^Ordonanța de urgență a Guvernului nr\./i, 'OUG')
    .replace(/^Ordonanța Guvernului nr\./i, 'OG')
    .replace(/^Hotărârea Guvernului nr\./i, 'HG')
    .replace(/^Legea nr\./i, 'Legea');
}

function conflictStroke(kind: ConflictKindKey): { color: string; dash?: string; badgeCls: string; shortLabel: string } {
  if (kind === 'concurrent_repeal_vs_modify') {
    return {
      color: 'var(--risk-red)',
      badgeCls: 'bg-risk-red-soft text-risk-red-text',
      shortLabel: 'Unul abrogă, altul modifică',
    };
  }
  if (kind === 'concurrent_insert_collision') {
    return {
      color: 'var(--risk-amber)',
      dash: '6 4',
      badgeCls: 'bg-risk-amber-soft text-risk-amber-text',
      shortLabel: 'Același număr nou',
    };
  }
  return {
    color: 'var(--viz-lege)',
    dash: '2 4',
    badgeCls: 'bg-brand-soft text-ink',
    shortLabel: 'Schimbă același text',
  };
}

const tabCls =
  'relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap px-4 py-3 text-sm font-semibold text-muted transition-colors hover:text-ink aria-selected:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-transparent aria-selected:after:border-brand';

const pillCls = (on: boolean) =>
  `inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
    on
      ? 'border-brand bg-brand-soft text-ink'
      : 'border-line bg-surface text-body hover:border-line-strong hover:text-ink'
  }`;

interface Props {
  conflicts: VerifiedConflictRow[];
  brokenRows: VerifiedBrokenRow[];
  inspectorCases: InspectorCase[];
  leanTheoremsCount: number;
}

// Câte cazuri arată lista de pe telefon înainte de „Arată toate”.
const PHONE_LIST_LIMIT = 12;

export default function TrimiteriGraph({
  conflicts,
  brokenRows,
  inspectorCases,
  leanTheoremsCount,
}: Props) {
  const [activeTab, setActiveTab] = useState<StudioTab>('conflicts');
  const tabRefs = useRef<Record<StudioTab, HTMLButtonElement | null>>({
    conflicts: null,
    broken: null,
    inspector: null,
  });

  // ── State Tab 1: Harta coliziunilor din Parlament ─────────────────────────────────
  const [kindFilter, setKindFilter] = useState<'all' | ConflictKindKey>('all');
  const [actFilter, setActFilter] = useState<string>('all');
  const [selectedConflictId, setSelectedConflictId] = useState<string>(conflicts[0]?.id ?? '');
  // Pe telefon: primele cazuri, restul la cerere; după alegere, detaliile (sub listă) se aduc în ecran.
  const [phoneShowAll, setPhoneShowAll] = useState(false);
  const conflictDetailRef = useRef<HTMLElement | null>(null);
  const pickOnPhone = (id: string) => {
    setSelectedConflictId(id);
    requestAnimationFrame(() => {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      conflictDetailRef.current?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    });
  };
  const [hoveredConflictId, setHoveredConflictId] = useState<string | null>(null);

  // ── State Tab 2: Graful trimiterilor rupte + cronologia „după abrogare” ───────────
  const [brokenView, setBrokenView] = useState<'network' | 'timeline'>('network');
  const [selectedBrokenId, setSelectedBrokenId] = useState<string>(brokenRows[0]?.id ?? '');

  // ── State Tab 3: Inspector Akoma Ntoso 3.0 XML ↔ Lean 4 ───────────────────────────
  const [selectedCaseId, setSelectedCaseId] = useState<string>(inspectorCases[0]?.id ?? '');
  const [copiedPane, setCopiedPane] = useState<'xml' | 'lean' | null>(null);

  const onTabKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>, current: StudioTab) => {
    const order: StudioTab[] = ['conflicts', 'broken', 'inspector'];
    const idx = order.indexOf(current);
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % order.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + order.length) % order.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = order.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const next = order[nextIdx];
      setActiveTab(next);
      tabRefs.current[next]?.focus();
    }
  };

  // Top legi vizate de conflicte (pentru filtre rapide)
  const topConflictActs = useMemo(() => {
    const counts = new Map<string, { slug: string; label: string; count: number }>();
    for (const c of conflicts) {
      const cur = counts.get(c.target_slug) ?? {
        slug: c.target_slug,
        label: shortActLabel(c.target_cite),
        count: 0,
      };
      cur.count++;
      counts.set(c.target_slug, cur);
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ro'));
  }, [conflicts]);

  const filteredConflicts = useMemo(() => {
    return conflicts.filter((c) => {
      if (kindFilter !== 'all' && c.conflict_kind !== kindFilter) return false;
      if (actFilter !== 'all' && c.target_slug !== actFilter) return false;
      return true;
    });
  }, [conflicts, kindFilter, actFilter]);

  const activeConflict = useMemo(() => {
    return filteredConflicts.find((c) => c.id === selectedConflictId) ?? filteredConflicts[0] ?? null;
  }, [filteredConflicts, selectedConflictId]);

  const highlightConflictId = hoveredConflictId ?? activeConflict?.id ?? null;

  // Calculăm geometria deterministă a grafului tripartit (Stânga = Proiecte, Centru = Unități contestate, Dreapta = Legi)
  // Afișăm maxim 14 conflicte simultan în canvasul SVG ca să rămână lizibil (iar filtrele pe tip/lege permit focalizarea oricărui subset).
  const conflictGraph = useMemo(() => {
    const visible = filteredConflicts.slice(0, 14);
    const billsMap = new Map<string, { slug: string; label: string; chamber: 'S' | 'C'; conflictIds: string[] }>();
    const actsMap = new Map<string, { slug: string; label: string; conflictIds: string[] }>();

    for (const c of visible) {
      const actEntry = actsMap.get(c.target_slug) ?? {
        slug: c.target_slug,
        label: shortActLabel(c.target_cite),
        conflictIds: [],
      };
      actEntry.conflictIds.push(c.id);
      actsMap.set(c.target_slug, actEntry);

      for (const b of c.bills) {
        const billEntry = billsMap.get(b.slug) ?? {
          slug: b.slug,
          label: b.bill_id,
          chamber: b.slug.startsWith('b') ? 'S' : 'C',
          conflictIds: [],
        };
        billEntry.conflictIds.push(c.id);
        billsMap.set(b.slug, billEntry);
      }
    }

    const billList = [...billsMap.values()];
    const actList = [...actsMap.values()];
    const maxRows = Math.max(billList.length, visible.length, actList.length, 4);
    const rowStep = 34;
    const padY = 44;
    const height = Math.max(300, padY * 2 + (maxRows - 1) * rowStep);

    const spreadY = (count: number, idx: number) => {
      if (count <= 1) return height / 2;
      const usable = height - padY * 2;
      return padY + (usable * idx) / (count - 1);
    };

    const billPos = new Map<string, { x: number; y: number }>();
    const billNodes = billList.map((b, i) => {
      const y = spreadY(billList.length, i);
      billPos.set(b.slug, { x: 176, y });
      return { ...b, x: 14, y };
    });

    const actPos = new Map<string, { x: number; y: number }>();
    const actNodes = actList.map((a, i) => {
      const y = spreadY(actList.length, i);
      actPos.set(a.slug, { x: 716, y });
      return { ...a, x: 716, y };
    });

    const conflictNodes = visible.map((c, i) => ({
      conflict: c,
      x: 446,
      y: spreadY(visible.length, i),
    }));

    return {
      height,
      visibleCount: visible.length,
      totalFiltered: filteredConflicts.length,
      billNodes,
      conflictNodes,
      actNodes,
      billPos,
      actPos,
    };
  }, [filteredConflicts]);

  // ── Geometria Tab 2: Rețea sursă → țintă moartă + Cronologie „după abrogare” ──────
  const verifiedBrokenOnly = useMemo(() => brokenRows.filter((r) => r.cl === 'b'), [brokenRows]);
  const activeBroken = useMemo(
    () => verifiedBrokenOnly.find((r) => r.id === selectedBrokenId) ?? verifiedBrokenOnly[0] ?? null,
    [verifiedBrokenOnly, selectedBrokenId],
  );

  const brokenGraph = useMemo(() => {
    // Prioritizăm cazurile „după abrogare” + cele mai importante coduri (max 14 muchii lizibile)
    const sample = verifiedBrokenOnly.slice(0, 14);
    const srcMap = new Map<string, { slug: string; label: string; rows: VerifiedBrokenRow[] }>();
    const dstMap = new Map<string, { slug: string; label: string; rows: VerifiedBrokenRow[] }>();
    for (const r of sample) {
      const se = srcMap.get(r.ss) ?? { slug: r.ss, label: shortActLabel(r.sc), rows: [] };
      se.rows.push(r);
      srcMap.set(r.ss, se);

      const de = dstMap.get(r.ts) ?? { slug: r.ts, label: shortActLabel(r.tc), rows: [] };
      de.rows.push(r);
      dstMap.set(r.ts, de);
    }
    const srcList = [...srcMap.values()];
    const dstList = [...dstMap.values()];
    const maxRows = Math.max(srcList.length, dstList.length, 4);
    const height = Math.max(320, 76 + (maxRows - 1) * 38);
    const spreadY = (count: number, idx: number) => (count <= 1 ? height / 2 : 38 + ((height - 76) * idx) / (count - 1));

    const srcPos = new Map<string, number>();
    const srcNodes = srcList.map((s, i) => {
      const y = spreadY(srcList.length, i);
      srcPos.set(s.slug, y);
      return { ...s, y };
    });
    const dstPos = new Map<string, number>();
    const dstNodes = dstList.map((d, i) => {
      const y = spreadY(dstList.length, i);
      dstPos.set(d.slug, y);
      return { ...d, y };
    });

    return { height, edges: sample, srcNodes, dstNodes, srcPos, dstPos };
  }, [verifiedBrokenOnly]);

  const timelineRows = useMemo(() => {
    return verifiedBrokenOnly
      .filter((r) => r.ab === 1 && r.bo && r.io && /^\d{4}-\d{2}-\d{2}/.test(r.bo) && /^\d{4}-\d{2}-\d{2}/.test(r.io))
      .map((r) => ({
        row: r,
        gapMonths: monthsBetween(r.bo!, r.io!),
        repealYear: Number(r.bo!.slice(0, 4)) + (Number(r.bo!.slice(5, 7)) - 1) / 12,
        insertYear: Number(r.io!.slice(0, 4)) + (Number(r.io!.slice(5, 7)) - 1) / 12,
      }))
      .sort((a, b) => b.gapMonths - a.gapMonths);
  }, [verifiedBrokenOnly]);

  const activeInspector = useMemo(
    () => inspectorCases.find((c) => c.id === selectedCaseId) ?? inspectorCases[0] ?? null,
    [inspectorCases, selectedCaseId],
  );

  const handleCopy = async (text: string, pane: 'xml' | 'lean') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPane(pane);
      setTimeout(() => setCopiedPane((cur) => (cur === pane ? null : cur)), 1600);
    } catch {
      // ignore clipboard denial
    }
  };

  const countByKind = useMemo(() => {
    const c = { insert: 0, repeal: 0, mod: 0 };
    for (const x of conflicts) {
      if (x.conflict_kind === 'concurrent_insert_collision') c.insert++;
      else if (x.conflict_kind === 'concurrent_repeal_vs_modify') c.repeal++;
      else c.mod++;
    }
    return c;
  }, [conflicts]);

  return (
    <div className={`${panel} overflow-hidden`}>
      {/* ─── Tablist WAI-ARIA pe un singur rând (overflow orizontal pe mobil) ─── */}
      <div
        role="tablist"
        aria-label="Vizualizări interactive ale grafului legislativ"
        className="flex flex-nowrap overflow-x-auto border-b border-line bg-sunken/40 px-2"
      >
        <button
          ref={(el) => {
            tabRefs.current.conflicts = el;
          }}
          type="button"
          id="viz-tab-conflicts"
          role="tab"
          aria-selected={activeTab === 'conflicts'}
          tabIndex={activeTab === 'conflicts' ? 0 : -1}
          onClick={() => setActiveTab('conflicts')}
          onKeyDown={(e) => onTabKeyDown(e, 'conflicts')}
          className={tabCls}
        >
          <GitCompareArrows aria-hidden className="h-4 w-4 shrink-0" />
          <span>Proiecte care schimbă același text</span>
          <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] tabular-nums text-muted">
            {conflicts.length}
          </span>
        </button>

        <button
          ref={(el) => {
            tabRefs.current.broken = el;
          }}
          type="button"
          id="viz-tab-broken"
          role="tab"
          aria-selected={activeTab === 'broken'}
          tabIndex={activeTab === 'broken' ? 0 : -1}
          onClick={() => setActiveTab('broken')}
          onKeyDown={(e) => onTabKeyDown(e, 'broken')}
          className={tabCls}
        >
          <Network aria-hidden className="h-4 w-4 shrink-0" />
          <span>Trimiteri rupte în timp</span>
          <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] tabular-nums text-muted">
            {verifiedBrokenOnly.length}
          </span>
        </button>

        <button
          ref={(el) => {
            tabRefs.current.inspector = el;
          }}
          type="button"
          id="viz-tab-inspector"
          role="tab"
          aria-selected={activeTab === 'inspector'}
          tabIndex={activeTab === 'inspector' ? 0 : -1}
          onClick={() => setActiveTab('inspector')}
          onKeyDown={(e) => onTabKeyDown(e, 'inspector')}
          className={tabCls}
        >
          <Code2 aria-hidden className="h-4 w-4 shrink-0" />
          <span>Inspector Akoma Ntoso ↔ Lean 4</span>
          <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] tabular-nums text-muted">
            {leanTheoremsCount}
          </span>
        </button>
      </div>

      {/* ─── PANEL 1: Harta coliziunilor din Parlament ─── */}
      <div role="tabpanel" aria-labelledby="viz-tab-conflicts" hidden={activeTab !== 'conflicts'}>
        <div className="p-4 sm:p-6">
          {/* Filtre pe tip de conflict și lege-țintă */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrează după tipul conflictului">
              <button
                type="button"
                aria-pressed={kindFilter === 'all'}
                onClick={() => setKindFilter('all')}
                className={pillCls(kindFilter === 'all')}
              >
                Toate <span className="tabular-nums text-muted">({conflicts.length})</span>
              </button>
              <button
                type="button"
                aria-pressed={kindFilter === 'concurrent_insert_collision'}
                onClick={() => setKindFilter('concurrent_insert_collision')}
                className={pillCls(kindFilter === 'concurrent_insert_collision')}
              >
                Același număr nou <span className="tabular-nums text-muted">({countByKind.insert})</span>
              </button>
              <button
                type="button"
                aria-pressed={kindFilter === 'concurrent_repeal_vs_modify'}
                onClick={() => setKindFilter('concurrent_repeal_vs_modify')}
                className={pillCls(kindFilter === 'concurrent_repeal_vs_modify')}
              >
                Unul abrogă, altul modifică <span className="tabular-nums text-muted">({countByKind.repeal})</span>
              </button>
              <button
                type="button"
                aria-pressed={kindFilter === 'concurrent_unit_modification'}
                onClick={() => setKindFilter('concurrent_unit_modification')}
                className={pillCls(kindFilter === 'concurrent_unit_modification')}
              >
                Schimbă același text <span className="tabular-nums text-muted">({countByKind.mod})</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="conflict-act-filter" className="font-semibold text-muted">
                Legea:
              </label>
              <select
                id="conflict-act-filter"
                value={actFilter}
                onChange={(e) => setActFilter(e.target.value)}
                className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink focus-visible:outline-2 focus-visible:outline-focus"
              >
                <option value="all">Toate legile ({topConflictActs.length})</option>
                {topConflictActs.map((a) => (
                  <option key={a.slug} value={a.slug}>
                    {a.label} ({a.count})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Legendă cu linie distinctă (nu doar culoare, WCAG 1.4.1); pe telefon harta e listă, fără linii. */}
          <div className="mt-3 hidden flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted md:flex">
            <span className="inline-flex items-center gap-2">
              <svg width="26" height="8" aria-hidden="true">
                <line x1="0" y1="4" x2="26" y2="4" stroke="var(--risk-red)" strokeWidth="2.5" />
              </svg>
              Unul abrogă, altul modifică (linie continuă)
            </span>
            <span className="inline-flex items-center gap-2">
              <svg width="26" height="8" aria-hidden="true">
                <line x1="0" y1="4" x2="26" y2="4" stroke="var(--risk-amber)" strokeWidth="2.5" strokeDasharray="6 4" />
              </svg>
              Același număr nou, texte diferite (linie întreruptă)
            </span>
            <span className="inline-flex items-center gap-2">
              <svg width="26" height="8" aria-hidden="true">
                <line x1="0" y1="4" x2="26" y2="4" stroke="var(--viz-lege)" strokeWidth="2.5" strokeDasharray="2 4" />
              </svg>
              Schimbă același text (linie punctată)
            </span>
            {conflictGraph.totalFiltered > conflictGraph.visibleCount && (
              <span className="ml-auto tabular-nums text-muted">
                Afișate primele {conflictGraph.visibleCount} din {conflictGraph.totalFiltered}; alege o lege pentru restul.
              </span>
            )}
          </div>

          {/* Canvas SVG + Inspector lateral */}
          <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,0.95fr)]">
            {/* Pe telefon, harta nu încape: aceleași cazuri, ca listă; cel ales apare dedesubt. */}
            <div className="md:hidden">
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface" aria-label="Proiecte care schimbă același text">
                {(phoneShowAll ? filteredConflicts : filteredConflicts.slice(0, PHONE_LIST_LIMIT)).map((c) => {
                  const selected = activeConflict?.id === c.id;
                  return (
                    <li key={`m-${c.id}`}>
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => pickOnPhone(c.id)}
                        className={`flex min-h-11 w-full flex-col items-start gap-0.5 px-4 py-3 text-left transition-colors ${selected ? 'bg-brand-soft/60' : 'hover:bg-sunken'}`}
                      >
                        <span className="text-sm font-semibold text-ink">
                          {formatUnitId(c.target_unit)} · {shortCite(c.target_cite)}
                        </span>
                        <span className="text-xs text-muted">
                          {conflictLabel(c)} ·{' '}
                          {c.bills.map((b, i) => (
                            <span key={b.slug} className="whitespace-nowrap">
                              {b.bill_id}
                              {i < c.bills.length - 1 ? ', ' : ''}
                            </span>
                          ))}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {!phoneShowAll && filteredConflicts.length > PHONE_LIST_LIMIT ? (
                <button
                  type="button"
                  onClick={() => setPhoneShowAll(true)}
                  className="mt-2 min-h-11 w-full rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-sunken"
                >
                  Arată toate cele {filteredConflicts.length}
                </button>
              ) : null}
            </div>
            <div className="hidden overflow-x-auto rounded-xl border border-line bg-sunken/35 p-2 md:block">
              <svg
                viewBox={`0 0 920 ${conflictGraph.height}`}
                role="img"
                aria-label={`Graf tripartit cu ${conflictGraph.visibleCount} conflicte legislative concurente verificate pe PDF între proiecte, articole disputate și legi țintă`}
                className="block h-auto w-full min-w-[680px]"
              >
                {/* Antete coloane */}
                <text x="16" y="18" fill="var(--muted)" fontSize="11" fontWeight="600">
                  Proiecte ({conflictGraph.billNodes.length})
                </text>
                <text x="446" y="18" textAnchor="middle" fill="var(--muted)" fontSize="11" fontWeight="600">
                  Prevederi schimbate ({conflictGraph.visibleCount})
                </text>
                <text x="716" y="18" fill="var(--muted)" fontSize="11" fontWeight="600">
                  Legi ({conflictGraph.actNodes.length})
                </text>

                {/* Muchii Bezier: Proiect -> Unitate și Unitate -> Lege */}
                {conflictGraph.conflictNodes.map(({ conflict, x, y }) => {
                  const style = conflictStroke(conflict.conflict_kind);
                  const isFocused = highlightConflictId === conflict.id;
                  const dimmed = highlightConflictId !== null && !isFocused;
                  const actPt = conflictGraph.actPos.get(conflict.target_slug);

                  return (
                    <g key={`edges-${conflict.id}`} opacity={dimmed ? 0.16 : isFocused ? 1 : 0.55}>
                      {conflict.bills.map((b) => {
                        const bp = conflictGraph.billPos.get(b.slug);
                        if (!bp) return null;
                        const mx = (bp.x + (x - 98)) / 2;
                        return (
                          <path
                            key={`${conflict.id}-${b.slug}`}
                            d={`M ${bp.x} ${bp.y} C ${mx} ${bp.y}, ${mx} ${y}, ${x - 98} ${y}`}
                            fill="none"
                            stroke={style.color}
                            strokeWidth={isFocused ? 2.4 : 1.4}
                            strokeDasharray={style.dash}
                          />
                        );
                      })}
                      {actPt && (
                        <path
                          d={`M ${x + 98} ${y} C ${(x + 98 + actPt.x) / 2} ${y}, ${(x + 98 + actPt.x) / 2} ${actPt.y}, ${actPt.x} ${actPt.y}`}
                          fill="none"
                          stroke={style.color}
                          strokeWidth={isFocused ? 2.4 : 1.4}
                          strokeDasharray={style.dash}
                        />
                      )}
                    </g>
                  );
                })}

                {/* Noduri stânga: Proiecte */}
                {conflictGraph.billNodes.map((b) => {
                  const isLinked = highlightConflictId ? b.conflictIds.includes(highlightConflictId) : false;
                  const dimmed = highlightConflictId !== null && !isLinked;
                  return (
                    <g
                      key={`bill-${b.slug}`}
                      role="button"
                      tabIndex={0}
                      aria-label={`Selectează conflictul proiectului ${b.label}`}
                      onClick={() => setSelectedConflictId(b.conflictIds[0])}
                      onMouseEnter={() => setHoveredConflictId(b.conflictIds[0])}
                      onMouseLeave={() => setHoveredConflictId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedConflictId(b.conflictIds[0]);
                        }
                      }}
                      className="cursor-pointer outline-none"
                      opacity={dimmed ? 0.35 : 1}
                    >
                      <rect
                        x={b.x}
                        y={b.y - 12}
                        width={162}
                        height={24}
                        rx={6}
                        fill="var(--surface)"
                        stroke={isLinked ? 'var(--brand)' : 'var(--line-strong)'}
                        strokeWidth={isLinked ? 1.8 : 1}
                      />
                      <rect
                        x={b.x + 5}
                        y={b.y - 8}
                        width={18}
                        height={16}
                        rx={4}
                        fill={b.chamber === 'S' ? 'var(--brand-soft)' : 'var(--sunken)'}
                      />
                      <text
                        x={b.x + 14}
                        y={b.y + 3.5}
                        textAnchor="middle"
                        fill="var(--ink)"
                        fontSize="10"
                        fontWeight="700"
                      >
                        {b.chamber}
                      </text>
                      <text x={b.x + 29} y={b.y + 4} fill="var(--ink)" fontSize="11.5" fontWeight="600">
                        {b.label}
                      </text>
                    </g>
                  );
                })}

                {/* Noduri centru: Unități contestate */}
                {conflictGraph.conflictNodes.map(({ conflict, x, y }) => {
                  const style = conflictStroke(conflict.conflict_kind);
                  const isSelected = activeConflict?.id === conflict.id;
                  const isFocused = highlightConflictId === conflict.id;
                  const dimmed = highlightConflictId !== null && !isFocused;
                  const label = formatUnitId(conflict.target_unit);
                  const truncated = label.length > 24 ? `${label.slice(0, 23)}…` : label;

                  return (
                    <g
                      key={`node-${conflict.id}`}
                      role="button"
                      tabIndex={0}
                      aria-label={`${conflict.id}: ${conflictLabel(conflict)} pe ${conflict.target_cite} ${label}`}
                      onClick={() => setSelectedConflictId(conflict.id)}
                      onMouseEnter={() => setHoveredConflictId(conflict.id)}
                      onMouseLeave={() => setHoveredConflictId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedConflictId(conflict.id);
                        }
                      }}
                      className="cursor-pointer outline-none"
                      opacity={dimmed ? 0.35 : 1}
                    >
                      <rect
                        x={x - 98}
                        y={y - 13}
                        width={196}
                        height={26}
                        rx={8}
                        fill={isSelected ? 'var(--surface)' : 'var(--paper)'}
                        stroke={style.color}
                        strokeWidth={isFocused ? 2.2 : 1.2}
                      />
                      <circle cx={x - 86} cy={y} r={4} fill={style.color} />
                      <text x={x - 76} y={y + 4} fill="var(--ink)" fontSize="11.5" fontWeight={isFocused ? '700' : '600'}>
                        {truncated}
                      </text>
                    </g>
                  );
                })}

                {/* Noduri dreapta: Legi și coduri țintă */}
                {conflictGraph.actNodes.map((a) => {
                  const isLinked = highlightConflictId ? a.conflictIds.includes(highlightConflictId) : false;
                  const dimmed = highlightConflictId !== null && !isLinked;
                  const trunc = a.label.length > 23 ? `${a.label.slice(0, 22)}…` : a.label;
                  return (
                    <g
                      key={`act-${a.slug}`}
                      role="button"
                      tabIndex={0}
                      aria-label={`Filtrează conflictele pe ${a.label} (${a.conflictIds.length})`}
                      onClick={() => {
                        setSelectedConflictId(a.conflictIds[0]);
                      }}
                      onMouseEnter={() => setHoveredConflictId(a.conflictIds[0])}
                      onMouseLeave={() => setHoveredConflictId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedConflictId(a.conflictIds[0]);
                        }
                      }}
                      className="cursor-pointer outline-none"
                      opacity={dimmed ? 0.35 : 1}
                    >
                      <rect
                        x={a.x}
                        y={a.y - 13}
                        width={190}
                        height={26}
                        rx={6}
                        fill="var(--surface)"
                        stroke={isLinked ? 'var(--brand)' : 'var(--line-strong)'}
                        strokeWidth={isLinked ? 1.8 : 1}
                      />
                      <text x={a.x + 10} y={a.y + 4} fill="var(--ink)" fontSize="11.5" fontWeight="600">
                        {trunc}
                      </text>
                      <text
                        x={a.x + 180}
                        y={a.y + 4}
                        textAnchor="end"
                        fill="var(--muted)"
                        fontSize="11"
                        fontWeight="700"
                      >
                        {a.conflictIds.length}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Inspector lateral pentru conflictul selectat */}
            <aside
              ref={conflictDetailRef}
              aria-live="polite"
              className="flex scroll-mt-20 flex-col justify-between rounded-xl border border-line bg-surface p-4 sm:p-5"
            >
              {activeConflict ? (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-semibold ${
                        conflictStroke(activeConflict.conflict_kind).badgeCls
                      }`}
                    >
                      {conflictLabel(activeConflict)}
                    </span>
                    <span className="font-mono text-[11px] text-muted">{activeConflict.id} · PDF verificat</span>
                  </div>

                  <h3 className="mt-3 text-[15.5px] font-semibold leading-6 text-ink">
                    <a href={`/acte/${activeConflict.target_slug}`} className={linkCls}>
                      {activeConflict.target_cite}
                    </a>{' '}
                    <span className="font-normal text-muted">· {formatUnitId(activeConflict.target_unit)}</span>
                  </h3>

                  <p className="mt-1.5 text-[13.5px] leading-5 text-body">
                    <RefParts parts={spanParts(activeConflict.note, activeConflict.nr)} note />
                  </p>

                  <div className="mt-3.5 space-y-2.5">
                    {activeConflict.bills.map((b) => (
                      <div key={b.slug} className="rounded-lg border border-line bg-sunken/45 p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Link href={b.bill_path} className="font-semibold text-link underline underline-offset-4">
                            {b.bill_id}
                          </Link>
                          <span className="rounded bg-surface px-1.5 py-0.5 text-[11px] font-medium text-muted">
                            {b.op} · {b.stage}
                          </span>
                        </div>
                        <p className="mt-1.5 leading-5 text-body">
                          <RefParts parts={spanParts(b.summary, b.sr)} note />
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-muted">{b.pdf_ref}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted">Niciun conflict pentru filtrul selectat.</p>
              )}

              {activeConflict && (
                <div className="mt-4 space-y-1.5 border-t border-line pt-3 text-xs">
                  {activeConflict.conflict_kind === 'concurrent_insert_collision' ? (
                    <p className="text-body">
                      <strong className="font-semibold text-ink">Același număr nou, texte diferite: </strong>
                      proiectele nu se contrazic neapărat pe fond, dar folosesc același număr nou. Dacă trec amândouă
                      fără renumerotare, textul final depinde de ordinea în care sunt adoptate (
                      <code className="font-mono text-[11px]">PatchAlgebra.lean</code>).
                    </p>
                  ) : activeConflict.conflict_kind === 'concurrent_repeal_vs_modify' ? (
                    <p className="text-body">
                      <strong className="font-semibold text-ink">Unul abrogă, altul modifică: </strong>
                      un proiect abrogă prevederea pe care celălalt o rescrie, așa că rezultatul depinde de ordinea în
                      care sunt adoptate.
                    </p>
                  ) : activeConflict.divergent_texts ? (
                    <p className="text-body">
                      <strong className="font-semibold text-ink">Schimbă același text: </strong>
                      două variante pentru aceeași prevedere. Nu e o greșeală în sine: Parlamentul le poate discuta
                      împreună sau alege la vot.
                    </p>
                  ) : (
                    <p className="text-body">
                      <strong className="font-semibold text-ink">Aceeași schimbare: </strong>
                      proiectele propun același text pentru această prevedere.
                    </p>
                  )}
                  {activeConflict.target_akn && (
                    <p className="truncate font-mono text-[11px] text-muted">{activeConflict.target_akn}</p>
                  )}
                </div>
              )}
            </aside>
          </div>
        </div>
      </div>

      {/* ─── PANEL 2: Graful trimiterilor rupte & cronologia „după abrogare” ─── */}
      <div role="tabpanel" aria-labelledby="viz-tab-broken" hidden={activeTab !== 'broken'}>
        <div className="p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Mod de vizualizare trimiteri rupte">
              <button
                type="button"
                aria-pressed={brokenView === 'network'}
                onClick={() => setBrokenView('network')}
                className={pillCls(brokenView === 'network')}
              >
                Rețea sursă → țintă moartă
              </button>
              <button
                type="button"
                aria-pressed={brokenView === 'timeline'}
                onClick={() => setBrokenView('timeline')}
                className={pillCls(brokenView === 'timeline')}
              >
                Cronologie „după abrogare” ({timelineRows.length})
              </button>
            </div>
            <p className="text-xs text-muted">
              Exclusiv trimiteri verificate caz cu caz pe textul consolidat ({verifiedBrokenOnly.length} rupte efectiv).
            </p>
          </div>

          {brokenView === 'network' ? (
            <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.95fr)]">
              <div className="overflow-x-auto rounded-xl border border-line bg-sunken/35 p-2">
                <svg
                  viewBox={`0 0 860 ${brokenGraph.height}`}
                  role="img"
                  aria-label="Graf bipartit al trimiterilor rupte verificate caz cu caz: acte sursă active către acte sau articole abrogate ori inexistente"
                  className="block h-auto w-full min-w-[620px]"
                >
                  <text x="16" y="18" fill="var(--muted)" fontSize="11" fontWeight="600">
                    ACT SURSĂ ACTIV
                  </text>
                  <text x="580" y="18" fill="var(--muted)" fontSize="11" fontWeight="600">
                    ȚINTĂ ABROGATĂ / INEXISTENTĂ
                  </text>

                  {brokenGraph.edges.map((r) => {
                    const y1 = brokenGraph.srcPos.get(r.ss);
                    const y2 = brokenGraph.dstPos.get(r.ts);
                    if (y1 == null || y2 == null) return null;
                    const isSel = activeBroken?.id === r.id;
                    const color = r.ab === 1 ? 'var(--risk-red)' : 'var(--risk-amber)';
                    return (
                      <path
                        key={`edge-${r.id}`}
                        d={`M 276 ${y1} C 425 ${y1}, 435 ${y2}, 580 ${y2}`}
                        fill="none"
                        stroke={color}
                        strokeWidth={isSel ? 2.6 : 1.5}
                        strokeDasharray={r.ab === 1 ? undefined : '5 4'}
                        opacity={isSel ? 1 : 0.45}
                        className="cursor-pointer"
                        onClick={() => setSelectedBrokenId(r.id)}
                      />
                    );
                  })}

                  {brokenGraph.srcNodes.map((s) => {
                    const isLinked = activeBroken?.ss === s.slug;
                    const trunc = s.label.length > 31 ? `${s.label.slice(0, 30)}…` : s.label;
                    return (
                      <g
                        key={`src-${s.slug}`}
                        role="button"
                        tabIndex={0}
                        aria-label={`Inspectează trimiterea din ${s.label}`}
                        onClick={() => setSelectedBrokenId(s.rows[0].id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedBrokenId(s.rows[0].id);
                          }
                        }}
                        className="cursor-pointer outline-none"
                      >
                        <rect
                          x={14}
                          y={s.y - 13}
                          width={262}
                          height={26}
                          rx={6}
                          fill="var(--surface)"
                          stroke={isLinked ? 'var(--brand)' : 'var(--line-strong)'}
                          strokeWidth={isLinked ? 1.8 : 1}
                        />
                        <text x={24} y={s.y + 4} fill="var(--ink)" fontSize="11.5" fontWeight="600">
                          {trunc}
                        </text>
                      </g>
                    );
                  })}

                  {brokenGraph.dstNodes.map((d) => {
                    const isLinked = activeBroken?.ts === d.slug;
                    const trunc = d.label.length > 31 ? `${d.label.slice(0, 30)}…` : d.label;
                    return (
                      <g
                        key={`dst-${d.slug}`}
                        role="button"
                        tabIndex={0}
                        aria-label={`Inspectează trimiterea către ${d.label}`}
                        onClick={() => setSelectedBrokenId(d.rows[0].id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedBrokenId(d.rows[0].id);
                          }
                        }}
                        className="cursor-pointer outline-none"
                      >
                        <rect
                          x={580}
                          y={d.y - 13}
                          width={266}
                          height={26}
                          rx={6}
                          fill="var(--risk-red-soft)"
                          stroke={isLinked ? 'var(--risk-red)' : 'var(--line-strong)'}
                          strokeWidth={isLinked ? 1.8 : 1}
                        />
                        <text x={590} y={d.y + 4} fill="var(--risk-red-text)" fontSize="11.5" fontWeight="600">
                          {trunc}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <aside aria-live="polite" className="rounded-xl border border-line bg-surface p-4 sm:p-5">
                {activeBroken && (
                  <>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-full bg-risk-red-soft px-2.5 py-0.5 font-semibold text-risk-red-text">
                        {BROKEN_CHECK_LABEL[activeBroken.ch]}
                      </span>
                      {activeBroken.ab === 1 && (
                        <span className="rounded-full bg-brand-soft px-2.5 py-0.5 font-semibold text-ink">
                          Introdusă după abrogare
                        </span>
                      )}
                    </div>
                    <div className="mt-3 text-[15px] font-semibold leading-6 text-ink">
                      <a href={`/acte/${activeBroken.ss}`} className={linkCls}>
                        {activeBroken.sc}
                      </a>{' '}
                      <span className="text-xs font-normal text-muted">{formatUnitId(activeBroken.su)}</span>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[14px]">
                        <ArrowRight aria-hidden className="h-3.5 w-3.5 text-muted" />
                        <a href={`/acte/${activeBroken.ts}`} className={linkCls}>
                          {activeBroken.tc}
                        </a>
                        {activeBroken.tu && (
                          <span className="text-xs font-normal text-muted">{formatUnitId(activeBroken.tu)}</span>
                        )}
                      </div>
                    </div>
                    <p className="mt-2 text-[13.5px] leading-5 text-body">
                      <RefParts parts={spanParts(activeBroken.vn, activeBroken.vnr)} note />
                    </p>
                    <blockquote className="mt-3 rounded-lg border border-line bg-sunken/45 p-3 text-xs leading-5 text-muted">
                      „{activeBroken.q}”
                    </blockquote>
                    <div className="mt-3 space-y-1 border-t border-line pt-2.5 text-xs text-muted">
                      {activeBroken.bb && (
                        <p>
                          Abrogat de{' '}
                          <strong className="font-semibold text-body">
                            {activeBroken.kb ? <TrimRef k={activeBroken.kb}>{activeBroken.bb}</TrimRef> : activeBroken.bb}
                          </strong>
                          {activeBroken.bo ? ` (${dateShort(activeBroken.bo)})` : ''}
                        </p>
                      )}
                      {activeBroken.ib && (
                        <p>
                          Trimitere introdusă de <strong className="font-semibold text-body">{activeBroken.ib}</strong>
                          {activeBroken.io ? ` (${dateShort(activeBroken.io)})` : ''}
                        </p>
                      )}
                    </div>
                  </>
                )}
              </aside>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {timelineRows.length === 0 ? (
                <p className="text-sm text-muted">Nu există date cronologice complete în eșantionul verificat.</p>
              ) : (
                timelineRows.map(({ row, gapMonths }) => {
                  const barPct = Math.min(100, Math.max(12, Math.round((gapMonths / 60) * 100)));
                  const gapLabel =
                    gapMonths >= 12
                      ? `${Math.floor(gapMonths / 12)} ani ${gapMonths % 12 ? `${gapMonths % 12} luni` : ''}`.trim()
                      : `${gapMonths} luni`;
                  return (
                    <div key={row.id} className="rounded-xl border border-line bg-surface p-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="text-sm font-semibold text-ink">
                          <a href={`/acte/${row.ss}`} className={linkCls}>
                            {row.sc}
                          </a>{' '}
                          <span className="font-normal text-muted">({formatUnitId(row.su)})</span>
                          <span className="mx-1.5 text-muted">→</span>
                          <a href={`/acte/${row.ts}`} className={linkCls}>
                            {row.tc}
                          </a>
                        </div>
                        <span className="rounded-full bg-risk-red-soft px-2.5 py-0.5 text-xs font-semibold tabular-nums text-risk-red-text">
                          +{gapLabel} după abrogare
                        </span>
                      </div>
                      <div className="mt-2.5 flex items-center gap-3 text-xs tabular-nums">
                        <span className="shrink-0 font-semibold text-risk-red-text">Abrogat: {dateShort(row.bo)}</span>
                        <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-sunken">
                          <div
                            className="h-full rounded-full bg-risk-red"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                        <span className="shrink-0 font-semibold text-ink">Adoptat/introdus: {dateShort(row.io)}</span>
                      </div>
                      <p className="mt-2 text-xs leading-5 text-body">
                        <RefParts parts={spanParts(row.vn, row.vnr)} note />
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* ─── PANEL 3: Inspector Akoma Ntoso 3.0 XML ↔ Lean 4 ─── */}
      <div role="tabpanel" aria-labelledby="viz-tab-inspector" hidden={activeTab !== 'inspector'}>
        <div className="p-4 sm:p-6">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Selectează studiul de caz formal">
            {inspectorCases.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={activeInspector?.id === c.id}
                onClick={() => setSelectedCaseId(c.id)}
                className={pillCls(activeInspector?.id === c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>

          {activeInspector && (
            <div className="mt-4" aria-live="polite">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[14px] leading-6 text-body max-w-[75ch]">{activeInspector.summary}</p>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    activeInspector.tier === 'mechanical'
                      ? 'bg-brand-soft text-ink'
                      : 'bg-sunken text-muted'
                  }`}
                >
                  {activeInspector.tier === 'mechanical'
                    ? 'Verificare mecanică AKN'
                    : 'Model formal (pe lectura textului)'}
                </span>
              </div>
              {activeInspector.caveat && (
                <p className="mt-2.5 rounded-lg border border-line bg-sunken/45 px-3 py-2 text-xs leading-5 text-muted">
                  <strong className="font-semibold text-ink">Limita formalizării: </strong>
                  {activeInspector.caveat}
                </p>
              )}

              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                {/* Coloana stângă: Akoma Ntoso 3.0 XML */}
                <div className="flex flex-col overflow-hidden rounded-xl border border-line bg-sunken/35">
                  <div className="flex items-center justify-between gap-2 border-b border-line bg-surface px-3.5 py-2 text-xs">
                    <span className="truncate font-mono font-semibold text-ink">{activeInspector.akn_file}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(activeInspector.akn_xml_snippet, 'xml')}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line px-2 py-1 text-[11px] font-semibold text-muted hover:border-line-strong hover:text-ink"
                    >
                      {copiedPane === 'xml' ? (
                        <>
                          <Check aria-hidden className="h-3.5 w-3.5 text-risk-green-text" /> Copiat
                        </>
                      ) : (
                        <>
                          <Copy aria-hidden className="h-3.5 w-3.5" /> XML
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="max-h-[340px] overflow-auto p-3.5 font-mono text-[11.5px] leading-5 text-body">
                    <code>{activeInspector.akn_xml_snippet}</code>
                  </pre>
                </div>

                {/* Coloana dreaptă: Teoremă Lean 4 compilată */}
                <div className="flex flex-col overflow-hidden rounded-xl border border-line bg-sunken/35">
                  <div className="flex items-center justify-between gap-2 border-b border-line bg-surface px-3.5 py-2 text-xs">
                    <span className="truncate font-mono font-semibold text-ink">
                      {activeInspector.lean_module}.{activeInspector.lean_theorem}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(activeInspector.lean_code_snippet, 'lean')}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line px-2 py-1 text-[11px] font-semibold text-muted hover:border-line-strong hover:text-ink"
                    >
                      {copiedPane === 'lean' ? (
                        <>
                          <Check aria-hidden className="h-3.5 w-3.5 text-risk-green-text" /> Copiat
                        </>
                      ) : (
                        <>
                          <Copy aria-hidden className="h-3.5 w-3.5" /> Lean 4
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="max-h-[340px] overflow-auto p-3.5 font-mono text-[11.5px] leading-5 text-ink">
                    <code>{activeInspector.lean_code_snippet}</code>
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
