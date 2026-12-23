'use client';

// Lista cazurilor verificate de pe paginile din /trimiteri: câte un rând pentru fiecare caz, care se deschide cu textul și
// dovada. Căutarea și filtrele lucrează în browser, pe rândurile deja din pagină. În HTML-ul de la server sunt toate
// cazurile: primele întregi, restul doar cu propoziția și linkul spre dovadă, ca pagina să meargă și fără JavaScript.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import {
  BillFindingCard,
  BrokenFindingCard,
  ConflictCard,
  SelfReferenceCard,
  selfReferenceHeadline,
} from '@/components/trimiteri/FindingCards';
import {
  BILL_CHECK_LABEL,
  BROKEN_CHECK_LABEL,
  CONFLICT_KIND_LABEL,
  OVERTAKEN_LABEL,
  actHref,
  billHeadline,
  brokenHeadline,
  conflictHeadline,
  conflictLabel,
  matchesQuery,
  pdfHref,
  plainNote,
  shortCite,
  supText,
  type VerifiedBillRow,
  type VerifiedBrokenRow,
  type VerifiedConflictRow,
  type VerifiedCycleRow,
} from '@/lib/trimiteri-shared';
import { btnSecondary, inputCls, panel } from '@/components/ui';

const PAGE = 20;
const nr = (n: number) => n.toLocaleString('ro-RO');

interface Row {
  id: string;
  /** Filtrul în care intră rândul. */
  group: string;
  chip: string;
  title: string;
  meta?: string;
  /** Textul în care se caută. */
  hay: string;
  proof: { href: string; label: string };
  body: ReactNode;
  flags?: string[];
}

type Props =
  | { kind: 'legi'; broken: VerifiedBrokenRow[]; cycles: VerifiedCycleRow[] }
  | { kind: 'proiecte'; bills: VerifiedBillRow[] }
  | { kind: 'suprapuneri'; conflicts: VerifiedConflictRow[] };

function toRows(p: Props): { rows: Row[]; groups: { key: string; label: string }[]; flag?: { key: string; label: string } } {
  if (p.kind === 'legi') {
    const broken = [...p.broken].sort((a, b) => Number(a.cl === 'r') - Number(b.cl === 'r'));
    const row = (r: VerifiedBrokenRow): Row => ({
      id: r.id,
      group: r.cl === 'r' ? 'acoperite' : r.ch === 'internal_repealed_unit' ? 'repealed_unit' : r.ch,
      chip: r.cl === 'r' ? 'Trimite la o lege înlocuită' : BROKEN_CHECK_LABEL[r.ch],
      title: supText(brokenHeadline(r)),
      hay: `${r.sc} ${r.tc} ${r.rw} ${r.bb ?? ''} ${r.ib ?? ''} ${r.q} ${r.vn}`,
      proof: { href: actHref(r.ss, r.su), label: `Citește în ${shortCite(r.sc)}` },
      body: <BrokenFindingCard r={r} bare />,
      flags: r.ab === 1 ? ['dupa'] : undefined,
    });
    const cycle = (r: VerifiedCycleRow): Row => ({
      id: r.id,
      group: 'insusi',
      chip: 'Trimite la el însuși',
      title: supText(selfReferenceHeadline(r)),
      hay: `${r.mo} ${r.vn} ${r.ns.map((n) => `${n.c} ${n.tx}`).join(' ')}`,
      proof: { href: actHref(r.ns[0].s, r.ns[0].u), label: `Citește în ${shortCite(r.ns[0].c)}` },
      body: <SelfReferenceCard r={r} bare />,
    });
    return {
      rows: [...broken.filter((r) => r.cl !== 'r').map(row), ...p.cycles.filter((r) => r.ns[0]).map(cycle), ...broken.filter((r) => r.cl === 'r').map(row)],
      groups: [
        { key: 'repealed_act', label: 'La o lege abrogată' },
        { key: 'repealed_unit', label: 'La o prevedere abrogată' },
        { key: 'missing_unit', label: 'La ceva care nu există' },
        { key: 'insusi', label: 'La ele însele' },
        { key: 'acoperite', label: 'Acoperite de o lege nouă' },
      ],
      flag: { key: 'dupa', label: 'Doar cele scrise după abrogare' },
    };
  }
  if (p.kind === 'proiecte') {
    const bills = [...p.bills].sort((a, b) => Number(Boolean(a.dp)) - Number(Boolean(b.dp)));
    return {
      rows: bills.map((r) => ({
        id: r.id,
        group: r.dp ? 'depasite' : r.ch,
        chip: r.dp ? OVERTAKEN_LABEL : BILL_CHECK_LABEL[r.ch],
        title: plainNote(billHeadline(r)),
        meta: `${r.bi} · ${r.cm === 'senat' ? 'Senat' : 'Camera Deputaților'} · ${r.st}`,
        hay: `${r.bi} ${r.bt} ${r.tc} ${r.st} ${r.bb} ${r.q} ${r.vn}`,
        proof: { href: pdfHref(r.pu, r.pg) ?? r.bp, label: 'Vezi în PDF-ul oficial' },
        body: <BillFindingCard r={r} bare />,
      })),
      groups: [
        ...(Object.keys(BILL_CHECK_LABEL) as (keyof typeof BILL_CHECK_LABEL)[]).map((key) => ({ key: key as string, label: BILL_CHECK_LABEL[key] })),
        { key: 'depasite', label: OVERTAKEN_LABEL },
      ],
    };
  }
  return {
    rows: p.conflicts.map((c) => ({
      id: c.id,
      group: c.conflict_kind,
      chip: conflictLabel(c),
      title: supText(conflictHeadline(c)),
      meta: c.bills.map((b) => b.bill_id).join(', '),
      hay: `${c.target_cite} ${c.note} ${c.bills.map((b) => `${b.bill_id} ${b.stage} ${b.summary}`).join(' ')}`,
      proof: { href: actHref(c.target_slug, c.target_unit, true), label: `Vezi în ${shortCite(c.target_cite)}` },
      body: <ConflictCard c={c} bare />,
    })),
    groups: (Object.keys(CONFLICT_KIND_LABEL) as (keyof typeof CONFLICT_KIND_LABEL)[]).map((key) => ({ key: key as string, label: CONFLICT_KIND_LABEL[key] })),
  };
}

const pill = (on: boolean) =>
  `inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-semibold transition-colors ${
    on ? 'border-brand bg-brand-soft text-ink' : 'border-line bg-surface text-body hover:border-line-strong hover:text-ink'
  }`;

export default function CaseList(props: Props & { label: string; placeholder: string }) {
  const { label, placeholder } = props;
  const { rows, groups, flag } = useMemo(() => toRows(props), [props]);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('toate');
  const [flagged, setFlagged] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [ready, setReady] = useState(false);

  // O legătură spre un caz (din căutarea de pe /trimiteri sau din cronologie): rândul lui se deschide și vine în ecran.
  useEffect(() => {
    setReady(true);
    const open = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      const at = rows.findIndex((r) => r.id === id);
      if (at < 0) return;
      setQuery('');
      setGroup('toate');
      setFlagged(false);
      setLimit((n) => Math.max(n, at + 1));
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const el = document.getElementById(id);
          const box = el?.querySelector('details');
          if (box) box.open = true;
          el?.scrollIntoView({ block: 'start' });
        }),
      );
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, [rows]);

  const reset = () => setLimit(PAGE);
  const found = useMemo(
    () =>
      rows.filter(
        (r) =>
          (group === 'toate' || r.group === group) &&
          (!flagged || r.flags?.includes(flag?.key ?? '')) &&
          (!query.trim() || matchesQuery(`${r.title} ${r.meta ?? ''} ${r.chip} ${r.hay}`, query)),
      ),
    [rows, group, flagged, flag, query],
  );
  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const r of rows) c.set(r.group, (c.get(r.group) ?? 0) + 1);
    return c;
  }, [rows]);
  const shown = ready ? found.slice(0, limit) : found;

  return (
    <div className={`${panel} overflow-hidden`}>
      <div className="tr-js border-b border-line p-4 sm:p-5">
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            aria-label={label}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              reset();
            }}
            placeholder={placeholder}
            className={`${inputCls} pl-10 pr-11 [&::-webkit-search-cancel-button]:hidden`}
          />
          {query && (
            <button
              type="button"
              aria-label="Golește căutarea"
              onClick={() => {
                setQuery('');
                reset();
              }}
              className="absolute right-1 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Alege felul cazurilor">
          {[{ key: 'toate', label: 'Toate' }, ...groups.filter((g) => counts.get(g.key))].map((g) => (
            <button
              key={g.key}
              type="button"
              aria-pressed={group === g.key}
              onClick={() => {
                setGroup(g.key);
                reset();
              }}
              className={pill(group === g.key)}
            >
              {g.label}
              <span className="tabular-nums text-muted">{nr(g.key === 'toate' ? rows.length : (counts.get(g.key) ?? 0))}</span>
            </button>
          ))}
          {flag && (
            <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 px-1 text-[13px] font-semibold text-body">
              <input
                type="checkbox"
                checked={flagged}
                onChange={(e) => {
                  setFlagged(e.target.checked);
                  reset();
                }}
                className="h-4 w-4 accent-[var(--brand)]"
              />
              {flag.label}
            </label>
          )}
        </div>
      </div>

      <p role="status" className="sr-only">
        {ready ? `${nr(found.length)} cazuri` : ''}
      </p>
      {found.length === 0 ? (
        <p className="px-6 py-12 text-center text-sm text-muted">Nu am găsit niciun caz. Încearcă alt cuvânt sau alege „Toate”.</p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((r, i) =>
            i < limit ? (
              <li key={r.id} id={r.id} className="scroll-mt-20">
                <details open={r.id === rows[0].id || undefined} className="group">
                  <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-4 transition-colors hover:bg-sunken/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus sm:px-6 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-xs text-muted">
                        <span className="font-semibold text-body">{r.chip}</span>
                        {r.meta && <span>{r.meta}</span>}
                      </span>
                      <span className="mt-1 block font-display text-[1.1rem] leading-[1.4] text-ink [text-wrap:pretty]">{r.title}</span>
                    </span>
                    <ChevronDown aria-hidden className="mt-1 h-5 w-5 shrink-0 text-muted transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="px-4 pb-4 sm:px-6">{r.body}</div>
                </details>
              </li>
            ) : (
              // Ascuns cu o clasă, nu cu atributul hidden: regula lui din Tailwind n-ar mai lăsa <noscript> să arate rândul.
              <li key={r.id} id={r.id} className="tr-rest hidden px-4 py-4 sm:px-6">
                <span className="block text-xs text-muted">{[r.chip, r.meta].filter(Boolean).join(' · ')}</span>
                {r.title}{' '}
                <a href={r.proof.href} className="font-semibold text-link underline underline-offset-4">
                  {r.proof.label}
                </a>
              </li>
            ),
          )}
        </ul>
      )}

      {found.length > PAGE && (
        <div className="tr-js flex flex-wrap items-center justify-between gap-3 border-t border-line bg-sunken/40 px-4 py-3 text-sm sm:px-6">
          <span className="tabular-nums text-muted">
            {nr(Math.min(limit, found.length))} din {nr(found.length)}
          </span>
          {limit < found.length && (
            <button type="button" onClick={() => setLimit((n) => n + PAGE)} className={`min-h-11 px-4 text-sm ${btnSecondary}`}>
              Arată încă {Math.min(PAGE, found.length - limit)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
