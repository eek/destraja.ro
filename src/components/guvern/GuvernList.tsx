import Link from 'next/link';
import type { GuvernRow } from '@/lib/guvern-shared';
import { roDeadline, shortInstitution, tipLabel } from '@/lib/guvern-shared';
import { RISK } from '@/lib/risk';
import { fmt, formatDateRo, todayISO } from '@/lib/format';
import { dayDiff } from '@/lib/cdep-text';
import { trackAttrs } from '@/lib/analytics';
import { RiskChipFace, riskChipCls } from '@/components/bills/card-parts';
import RiskInfo from '@/components/bills/RiskInfo';
import LiveDeadline from '@/components/bills/LiveDeadline';
import { Glyph } from '@/components/ui';

/** Un proiect deschis: ministerul, tipul, cât mai e până la termen, titlul pe înțeles și riscul (ca la proiectele de lege). */
function OpenRow({ r, builtOn }: { r: GuvernRow; builtOn: string }) {
  return (
    <li className="border-t border-line py-4 first:border-t-0 sm:py-5">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted">
        <span className="font-semibold text-body">{shortInstitution(r.institutie)}</span>
        <span aria-hidden>·</span>
        <span>{tipLabel(r.tip)}</span>
        {r.risk ? (
          <span className="inline-flex items-center gap-0.5">
            <Link
              href={`/guvern/${r.slug}#modele`}
              aria-label={`${RISK[r.risk.level].label} ${fmt(r.risk.score)} din 10. De ce acest nivel de risc?`}
              {...trackAttrs('risk_reason_open', { bill_id: r.slug })}
              className={riskChipCls(r.risk.level)}
            >
              <RiskChipFace level={r.risk.level} score={r.risk.score} />
            </Link>
            <RiskInfo />
          </span>
        ) : (
          <span className="inline-flex min-h-6 items-center rounded-full bg-sunken px-2.5 font-semibold text-muted">Neanalizat încă</span>
        )}
      </div>
      <h3 className={`mt-2 font-display text-[1.08rem] font-normal leading-snug text-ink sm:text-[1.15rem] ${r.risk ? '' : 'line-clamp-3'}`}>
        <Link href={`/guvern/${r.slug}`} {...trackAttrs('bill_open', { bill_id: r.slug, source: 'guvern_list' })} className="decoration-line-strong decoration-1 underline-offset-4 hover:underline">
          {r.risk?.plainTitle ?? r.titlu}
        </Link>
      </h3>
      <p className="mt-1.5 text-sm">
        <LiveDeadline deadline={roDeadline(r.termen)} days={dayDiff(r.termen, builtOn)} />
      </p>
    </li>
  );
}

/** Un proiect cu consultarea încheiată: un singur rând, mai mic. */
function ClosedRow({ r }: { r: GuvernRow }) {
  return (
    <li className="border-t border-line py-3 first:border-t-0">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <span>încheiată pe {formatDateRo(r.termen)}</span>
        <span aria-hidden>·</span>
        <span>{shortInstitution(r.institutie)}</span>
        <span aria-hidden>·</span>
        <span>{tipLabel(r.tip)}</span>
        {r.risk && (
          <span className={`inline-flex items-center gap-1 font-semibold ${RISK[r.risk.level].text}`}>
            <Glyph level={r.risk.level} className="h-2 w-2" />
            {RISK[r.risk.level].label} {fmt(r.risk.score)}
          </span>
        )}
      </p>
      <p className="mt-1 line-clamp-2 text-[15px] leading-6 text-body">
        <Link href={`/guvern/${r.slug}`} {...trackAttrs('bill_open', { bill_id: r.slug, source: 'guvern_list_closed' })} className="hover:text-ink hover:underline">
          {r.risk?.plainTitle ?? r.titlu}
        </Link>
      </p>
    </li>
  );
}

export function GuvernOpenList({ rows, builtOn = todayISO(), labelledBy }: { rows: GuvernRow[]; builtOn?: string; labelledBy?: string }) {
  if (!rows.length) return <p className="mt-4 text-[15px] leading-7 text-body">Niciun proiect în consultare acum la ministerele pe care le citim.</p>;
  return (
    <ol aria-labelledby={labelledBy} className="mt-2">
      {rows.map((r) => (
        <OpenRow key={r.slug} r={r} builtOn={builtOn} />
      ))}
    </ol>
  );
}

export function GuvernClosedList({ rows, labelledBy }: { rows: GuvernRow[]; labelledBy?: string }) {
  return (
    <ol aria-labelledby={labelledBy} className="mt-2">
      {rows.map((r) => (
        <ClosedRow key={r.slug} r={r} />
      ))}
    </ol>
  );
}
