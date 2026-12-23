'use client';

// Trimiterile rupte din legile în vigoare (/trimiteri/legi), în două desene: cât a trecut de la abrogare până când a fost
// scrisă trimiterea și care lege trimite la ce lege dispărută. SVG desenat de mână, fără bibliotecă.

import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { BROKEN_CHECK_LABEL, formatUnitId, shortActLabel, spanParts, supText, type VerifiedBrokenRow } from '@/lib/trimiteri-shared';
import { btnSecondary, linkCls, panel } from '@/components/ui';
import { duration } from '@/components/uitate/parts';
import TrimRef, { RefParts } from '@/components/trimiteri/TrimRef';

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

const pillCls = (on: boolean) =>
  `inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
    on
      ? 'border-brand bg-brand-soft text-ink'
      : 'border-line bg-surface text-body hover:border-line-strong hover:text-ink'
  }`;

// Câte rânduri arată cronologia înainte de „Arată toate”.
const TIMELINE_LIMIT = 6;

export default function BrokenGraph({ brokenRows }: { brokenRows: VerifiedBrokenRow[] }) {
  // Pe telefon doar cronologia (graful are nevoie de lățime); pe ecran mare, amândouă.
  const [brokenView, setBrokenView] = useState<'network' | 'timeline'>('timeline');
  const [showAll, setShowAll] = useState(false);
  const [selectedBrokenId, setSelectedBrokenId] = useState<string>(brokenRows[0]?.id ?? '');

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
      }))
      .sort((a, b) => b.gapMonths - a.gapMonths);
  }, [verifiedBrokenOnly]);
  const longest = Math.max(1, timelineRows[0]?.gapMonths ?? 1);

  return (
    <div className={`${panel} overflow-hidden`}>
      <div className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="hidden flex-wrap items-center gap-1.5 md:flex" role="group" aria-label="Alege desenul">
            <button
              type="button"
              aria-pressed={brokenView === 'timeline'}
              onClick={() => setBrokenView('timeline')}
              className={pillCls(brokenView === 'timeline')}
            >
              Scrise după abrogare <span className="tabular-nums text-muted">({timelineRows.length})</span>
            </button>
            <button
              type="button"
              aria-pressed={brokenView === 'network'}
              onClick={() => setBrokenView('network')}
              className={pillCls(brokenView === 'network')}
            >
              Cine la cine trimite
            </button>
          </div>
          <p className="text-xs text-muted">
            {brokenView === 'network'
              ? `Primele ${brokenGraph.edges.length} din ${verifiedBrokenOnly.length}; restul sunt în lista de mai sus.`
              : 'Cât timp a trecut de la abrogare până când cineva a scris trimiterea.'}
          </p>
        </div>

        {brokenView === 'network' ? (
          <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.95fr)]">
            <div className="overflow-x-auto rounded-xl border border-line bg-sunken/35 p-2">
              <svg
                viewBox={`0 0 860 ${brokenGraph.height}`}
                role="group"
                aria-label="Legile în vigoare din stânga trimit la legile din dreapta, abrogate sau fără articolul căutat"
                className="block h-auto w-full min-w-[620px]"
              >
                <text x="16" y="18" fill="var(--muted)" fontSize="11" fontWeight="600">
                  Legea în vigoare
                </text>
                <text x="580" y="18" fill="var(--muted)" fontSize="11" fontWeight="600">
                  Unde trimite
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
                      className="cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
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
                      className="cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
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
                        Scrisă după abrogare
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
          <>
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {(showAll ? timelineRows : timelineRows.slice(0, TIMELINE_LIMIT)).map(({ row, gapMonths }) => (
                <li key={row.id} className="py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 text-sm leading-6">
                    <p className="min-w-0 text-body">
                      <a href={`#${row.id}`} className={linkCls}>
                        {supText(`${formatUnitId(row.su)} din ${shortActLabel(row.sc)}`)}
                      </a>{' '}
                      trimite la {supText([row.tu ? formatUnitId(row.tu) : '', shortActLabel(row.tc)].filter(Boolean).join(' din '))}
                    </p>
                    <p className="shrink-0 tabular-nums text-ink">
                      <strong className="font-semibold">{duration(gapMonths * 30.4375)}</strong> după abrogare
                    </p>
                  </div>
                  <div aria-hidden className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken">
                    <div className="h-full rounded-full bg-risk-red" style={{ width: `${Math.max(1, (gapMonths / longest) * 100)}%` }} />
                  </div>
                  <p className="mt-1 text-xs tabular-nums text-muted">
                    Abrogat la {dateShort(row.bo)}, scris la {dateShort(row.io)}
                  </p>
                </li>
              ))}
            </ul>
            {!showAll && timelineRows.length > TIMELINE_LIMIT && (
              <button type="button" onClick={() => setShowAll(true)} className={`tr-js mt-4 min-h-11 px-4 text-sm ${btnSecondary}`}>
                Arată toate cele {timelineRows.length}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
