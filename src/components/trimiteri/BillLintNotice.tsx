import Link from 'next/link';
import { AlertTriangle, ArrowUpRight, GitCompare } from 'lucide-react';
import {
  BILL_CHECK_LABEL,
  CONFLICT_KIND_LABEL,
  formatUnitId,
  type BillTrimiteriNotices,
} from '@/lib/trimiteri';
import { panel } from '@/components/ui';

/**
 * Afișează pe pagina unui proiect (`/camera/[slug]` sau `/legi/[slug]`) exclusiv erorile de redactare
 * și conflictele concurente VERIFICATE pe PDF-ul oficial al Parlamentului.
 */
export default function BillLintNotice({
  notices,
  currentPath,
}: {
  notices: BillTrimiteriNotices;
  currentPath: string;
}) {
  const total = notices.findings.length + notices.conflicts.length;
  if (!total) return null;
  const hasTechnicalIssue =
    notices.findings.length > 0 ||
    notices.conflicts.some(
      (c) => c.conflict_kind === 'concurrent_insert_collision' || c.conflict_kind === 'concurrent_repeal_vs_modify',
    );
  const headingText = hasTechnicalIssue
    ? total === 1
      ? 'Problemă de redactare, verificată pe PDF'
      : `${total} probleme de redactare sau proiecte concurente, verificate pe PDF`
    : total === 1
      ? 'Alt proiect schimbă același text (verificat pe PDF)'
      : `${total} proiecte care schimbă același text (verificate pe PDF)`;

  return (
    <section
      aria-labelledby="verificare-trimiteri"
      className={`${panel} mt-6 p-5 sm:p-6 ${hasTechnicalIssue ? "border-risk-amber/40 bg-risk-amber-soft/45" : ""}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {hasTechnicalIssue ? (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-risk-amber" aria-hidden />
          ) : (
            <GitCompare className="mt-0.5 h-5 w-5 shrink-0 text-muted" aria-hidden />
          )}
          <div>
            <h2 id="verificare-trimiteri" className="text-base font-semibold text-ink">
              {headingText}
            </h2>
            <p className="mt-1 text-sm leading-6 text-body">
              Verificat caz cu caz de un model AI pe PDF-ul depus la Parlament, față de forma în vigoare a legii modificate; pagina din PDF e trecută la fiecare caz.
            </p>
          </div>
        </div>
        <Link
          href="/trimiteri"
          className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-line bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-sunken"
        >
          Auditul complet al trimiterilor
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>

      {notices.findings.length > 0 && (
        <ul className="mt-4 space-y-3">
          {notices.findings.map((f) => (
            <li key={f.id} className="rounded-xl border border-line bg-surface p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md bg-risk-red-soft px-2 py-0.5 font-semibold text-risk-red">
                  {BILL_CHECK_LABEL[f.ch]}
                </span>
                <span className="font-mono text-muted">{f.id}</span>
                {f.pdf && <span className="text-muted">· {f.pdf}</span>}
              </div>
              <p className="mt-2 font-medium text-ink">
                {f.tc}
                {f.tu ? ` — ${formatUnitId(f.tu)}` : ''}
              </p>
              <p className="mt-1 leading-6 text-body">{f.vn}</p>
              {f.ts && (
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                  <Link href={`/acte/${f.ts}`} className="font-semibold text-link underline underline-offset-4">
                    Vezi {f.tc}
                  </Link>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {notices.conflicts.length > 0 && (
        <ul className="mt-4 space-y-3">
          {notices.conflicts.map((c) => {
            const peers = c.bills.filter((b) => b.bill_path !== currentPath);
            return (
              <li key={c.id} className="rounded-xl border border-line bg-surface p-4 text-sm">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold ${
                      c.conflict_kind === "concurrent_unit_modification" ? "bg-sunken text-body" : "bg-risk-amber-soft text-risk-amber"
                    }`}
                  >
                    <GitCompare className="h-3.5 w-3.5" aria-hidden />
                    {CONFLICT_KIND_LABEL[c.conflict_kind]}
                  </span>
                  <span className="font-mono text-muted">{c.id}</span>
                </div>
                <p className="mt-2 font-medium text-ink">
                  {c.target_cite} — {formatUnitId(c.target_unit)}
                </p>
                <p className="mt-1 leading-6 text-body">{c.note}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  <Link href={`/acte/${c.target_slug}`} className="font-semibold text-link underline underline-offset-4">
                    Vezi legea țintă
                  </Link>
                  {peers.map((p) => (
                    <Link key={p.slug} href={p.bill_path} className="font-semibold text-link underline underline-offset-4">
                      Proiect concurent: {p.bill_id}
                    </Link>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
