'use client';

// Harta proiectelor care schimbă același text (/trimiteri/suprapuneri): Proiecte ↔ Prevederi ↔ Legi, SVG desenat de mână,
// fără bibliotecă, cu fișa cazului ales alături. Pe telefon nu încape; acolo rămâne lista de sub ea.

import { useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import Link from '@/components/site/Link';
import {
  conflictLabel,
  formatUnitId,
  pdfHref,
  shortActLabel,
  spanParts,
  type ConflictKindKey,
  type VerifiedConflictRow,
} from '@/lib/trimiteri-shared';
import { linkCls, panel } from '@/components/ui';
import { RefParts } from '@/components/trimiteri/TrimRef';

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

const pillCls = (on: boolean) =>
  `inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
    on
      ? 'border-brand bg-brand-soft text-ink'
      : 'border-line bg-surface text-body hover:border-line-strong hover:text-ink'
  }`;

export default function ConflictMap({ conflicts }: { conflicts: VerifiedConflictRow[] }) {
  const [kindFilter, setKindFilter] = useState<'all' | ConflictKindKey>('all');
  const [actFilter, setActFilter] = useState<string>('all');
  const [selectedConflictId, setSelectedConflictId] = useState<string>(conflicts[0]?.id ?? '');
  const [hoveredConflictId, setHoveredConflictId] = useState<string | null>(null);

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
  // Cazul ales e subliniat; restul se estompează doar cât ții mouse-ul pe un caz, ca harta să se vadă întreagă.
  const hovering = hoveredConflictId !== null;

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
      billPos.set(b.slug, { x: 132, y });
      return { ...b, x: 4, y };
    });

    const actPos = new Map<string, { x: number; y: number }>();
    const actNodes = actList.map((a, i) => {
      const y = spreadY(actList.length, i);
      actPos.set(a.slug, { x: 540, y });
      return { ...a, x: 540, y };
    });

    const conflictNodes = visible.map((c, i) => ({
      conflict: c,
      x: 336,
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
        <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
          <div className="overflow-x-auto rounded-xl border border-line bg-sunken/35 p-2">
            <svg
              viewBox={`0 0 712 ${conflictGraph.height}`}
              role="group"
              aria-label={`Hartă cu ${conflictGraph.visibleCount} prevederi: la stânga proiectele care le schimbă, la dreapta legile din care fac parte`}
              className="block h-auto w-full min-w-[620px]"
            >
              {/* Antete coloane */}
              <text x="4" y="18" fill="var(--muted)" fontSize="11" fontWeight="600">
                Proiecte ({conflictGraph.billNodes.length})
              </text>
              <text x="336" y="18" textAnchor="middle" fill="var(--muted)" fontSize="11" fontWeight="600">
                Prevederi schimbate ({conflictGraph.visibleCount})
              </text>
              <text x="540" y="18" fill="var(--muted)" fontSize="11" fontWeight="600">
                Legi ({conflictGraph.actNodes.length})
              </text>

              {/* Muchii Bezier: Proiect -> Unitate și Unitate -> Lege */}
              {conflictGraph.conflictNodes.map(({ conflict, x, y }) => {
                const style = conflictStroke(conflict.conflict_kind);
                const isFocused = highlightConflictId === conflict.id;
                const dimmed = highlightConflictId !== null && !isFocused;
                const actPt = conflictGraph.actPos.get(conflict.target_slug);

                return (
                  <g key={`edges-${conflict.id}`} opacity={isFocused ? 1 : hovering && dimmed ? 0.16 : 0.5}>
                    {conflict.bills.map((b) => {
                      const bp = conflictGraph.billPos.get(b.slug);
                      if (!bp) return null;
                      const mx = (bp.x + (x - 92)) / 2;
                      return (
                        <path
                          key={`${conflict.id}-${b.slug}`}
                          d={`M ${bp.x} ${bp.y} C ${mx} ${bp.y}, ${mx} ${y}, ${x - 92} ${y}`}
                          fill="none"
                          stroke={style.color}
                          strokeWidth={isFocused ? 2.4 : 1.4}
                          strokeDasharray={style.dash}
                        />
                      );
                    })}
                    {actPt && (
                      <path
                        d={`M ${x + 92} ${y} C ${(x + 92 + actPt.x) / 2} ${y}, ${(x + 92 + actPt.x) / 2} ${actPt.y}, ${actPt.x} ${actPt.y}`}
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
                    className="cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    opacity={hovering && dimmed ? 0.35 : 1}
                  >
                    <rect
                      x={b.x}
                      y={b.y - 12}
                      width={128}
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
                    aria-label={`${conflictLabel(conflict)}: ${label} din ${conflict.target_cite}`}
                    onClick={() => setSelectedConflictId(conflict.id)}
                    onMouseEnter={() => setHoveredConflictId(conflict.id)}
                    onMouseLeave={() => setHoveredConflictId(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedConflictId(conflict.id);
                      }
                    }}
                    className="cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    opacity={hovering && dimmed ? 0.35 : 1}
                  >
                    <rect
                      x={x - 92}
                      y={y - 13}
                      width={184}
                      height={26}
                      rx={8}
                      fill={isSelected ? 'var(--surface)' : 'var(--paper)'}
                      stroke={style.color}
                      strokeWidth={isFocused ? 2.2 : 1.2}
                    />
                    <circle cx={x - 81} cy={y} r={4} fill={style.color} />
                    <text x={x - 71} y={y + 4} fill="var(--ink)" fontSize="11.5" fontWeight={isFocused ? '700' : '600'}>
                      {truncated}
                    </text>
                  </g>
                );
              })}

              {/* Noduri dreapta: Legi și coduri țintă */}
              {conflictGraph.actNodes.map((a) => {
                const isLinked = highlightConflictId ? a.conflictIds.includes(highlightConflictId) : false;
                const dimmed = highlightConflictId !== null && !isLinked;
                const trunc = a.label.length > 21 ? `${a.label.slice(0, 20)}…` : a.label;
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
                    className="cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    opacity={hovering && dimmed ? 0.35 : 1}
                  >
                    <rect
                      x={a.x}
                      y={a.y - 13}
                      width={168}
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
                      x={a.x + 158}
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
                        <Link href={b.bill_path} className="inline-flex min-h-6 items-center font-semibold text-link underline underline-offset-4">
                          {b.bill_id}
                        </Link>
                        <span className="rounded bg-surface px-1.5 py-0.5 text-[11px] font-medium text-muted">
                          {b.op} · {b.stage}
                        </span>
                      </div>
                      <p className="mt-1.5 leading-5 text-body">
                        <RefParts parts={spanParts(b.summary, b.sr)} note />
                      </p>
                      {b.pdf_url && (
                        <a
                          href={pdfHref(b.pdf_url, b.pdf_page) ?? b.pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex min-h-8 items-center gap-1 font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
                        >
                          Vezi în PDF{b.pdf_page ? `, pagina ${b.pdf_page}` : ''}
                          <ExternalLink aria-hidden className="h-3 w-3" />
                          <span className="sr-only"> (se deschide într-o filă nouă)</span>
                        </a>
                      )}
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
                    fără renumerotare, textul final depinde de ordinea în care sunt adoptate.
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
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
