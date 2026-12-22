import Link from '@/components/site/Link';
import { Shuffle } from 'lucide-react';
import type { OugRow } from '@/lib/ordonante';
import { ougLabel, shortCite, stateLabel } from '@/lib/ordonante';
import { RISK } from '@/lib/risk';
import { countWord, fmt, formatDateRo } from '@/lib/format';
import { trackAttrs } from '@/lib/analytics';
import { RiskChipFace, riskChipCls } from '@/components/bills/card-parts';
import RiskInfo from '@/components/bills/RiskInfo';
import { linkCls } from '@/components/ui';
import { ApprovalInline } from './OugApproval';

const TONE = {
  green: 'bg-risk-green-soft text-risk-green-text',
  red: 'bg-risk-red-soft text-risk-red-text',
  info: 'bg-sunken text-body',
  muted: 'bg-sunken text-muted',
} as const;

/** „pentru modificarea…” → „Pentru modificarea…”: titlul oficial, ca titlu de rând. */
export const titleCase = (t: string) => (t ? t[0].toLocaleUpperCase('ro-RO') + t.slice(1) : t);

const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/[\s,;:]+\S*$/, '')}…`);

/**
 * Actul modificat, scurt. „Legea nr. 141/2025 privind unele măsuri fiscal-bugetare” rămâne (tăiată dacă e lungă); un act
 * care doar modifică altul rămâne doar cu numărul: „OUG nr. 89/2025 pentru modificarea… Legii nr. 227/2015 privind Codul
 * fiscal” ar părea că atinge Codul fiscal, deși ordonanța schimbă alt articol din ea.
 */
export const actShort = (act: string) => {
  const s = shortCite(act).replace(/\s+/g, ' ').trim();
  const m = s.match(/^(.*?\bnr\. ?[\d.]+\/\d{4})[,]?\s+(.*)$/);
  if (!m) return clip(s, 64);
  return /^privind\b/.test(m[2]) ? clip(`${m[1]} ${m[2]}`, 88) : m[1];
};

/** Starea din biblioteca actelor (în vigoare, abrogată, încorporată…), ca etichetă mică. */
export function OugStateChip({ row }: { row: Pick<OugRow, 'state'> }) {
  const s = stateLabel(row.state);
  if (!s) return null;
  return <span className={`inline-flex min-h-6 items-center rounded-md px-2 text-xs font-semibold ${TONE[s.tone]}`}>{s.label}</span>;
}

/** Marcajul „schimbă și legi fără legătură cu titlul”, pe rând și pe pagină. */
export function UnrelatedFlag({ acts, className = '' }: { acts: string[]; className?: string }) {
  if (!acts.length) return null;
  return (
    <p className={`inline-flex items-start gap-1.5 rounded-md bg-risk-amber-soft px-2 py-1 text-xs font-semibold leading-5 text-risk-amber-text ${className}`}>
      <Shuffle className="mt-[3px] h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>
        Schimbă și ce nu ține de titlu: <span className="font-normal text-ink">{acts.map(actShort).join('; ')}</span>
      </span>
    </p>
  );
}

function Row({ r }: { r: OugRow }) {
  const href = r.hasPage ? `/ordonante/${r.slug}` : `/acte/${r.acte ?? r.slug}`;
  // La câteva zeci de ordonanțe vechi nici biblioteca actelor nu are titlul.
  const title = r.risk?.plainTitle ?? (titleCase(r.title) || `Ordonanța de urgență a Guvernului nr. ${r.n}/${r.year}`);
  return (
    <li className="border-t border-line py-4 first:border-t-0 sm:py-5">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted">
        <span className="font-semibold tabular-nums text-body">{ougLabel(r)}</span>
        <span aria-hidden>·</span>
        <time dateTime={r.date}>{formatDateRo(r.date)}</time>
        <OugStateChip row={r} />
        {r.risk ? (
          <span className="inline-flex items-center gap-0.5">
            <Link
              href={`/ordonante/${r.slug}#modele`}
              aria-label={`${RISK[r.risk.level].label} ${fmt(r.risk.score)} din 10. De ce acest nivel de risc?`}
              {...trackAttrs('risk_reason_open', { bill_id: ougLabel(r) })}
              className={riskChipCls(r.risk.level)}
            >
              <RiskChipFace level={r.risk.level} score={r.risk.score} />
            </Link>
            <RiskInfo />
          </span>
        ) : (
          <span className="inline-flex min-h-6 items-center rounded-full bg-sunken px-2.5 font-semibold text-muted">Neanalizată încă</span>
        )}
      </div>
      <h3 className={`mt-2 font-display text-[1.08rem] font-normal leading-snug text-ink sm:text-[1.15rem] ${r.risk ? '' : 'line-clamp-3'}`}>
        <Link href={href} {...trackAttrs('bill_open', { bill_id: ougLabel(r), source: 'ordonante_list' })} className="decoration-line-strong decoration-1 underline-offset-4 hover:underline">
          {title}
        </Link>
      </h3>
      {r.risk ? (
        <p className="mt-1 text-[14.5px] leading-6 text-body">{r.risk.oneLiner}</p>
      ) : (
        r.provisional && <p className="mt-1 text-[13px] leading-5 text-muted">Apărută în Monitorul Oficial; textul vine de pe Portalul Legislativ în câteva ore.</p>
      )}
      <UnrelatedFlag acts={r.unrelated} className="mt-2" />
      <p className="mt-1.5 text-xs leading-5 text-muted">
        {r.mo && (
          <>
            Monitorul Oficial nr. {r.mo.number}
            {r.mo.bis ? ' bis' : ''} din {formatDateRo(r.mo.date)} ·{' '}
          </>
        )}
        <ApprovalInline a={r.approval} />
      </p>
    </li>
  );
}

export default function OugList({ rows, labelledBy }: { rows: OugRow[]; labelledBy?: string }) {
  if (!rows.length) return <p className="mt-6 text-[15px] text-body">Nicio ordonanță de urgență în acest an.</p>;
  return (
    <ol aria-labelledby={labelledBy} className="mt-4">
      {rows.map((r) => (
        <Row key={r.slug} r={r} />
      ))}
    </ol>
  );
}

const RECENT_YEARS = 10;

/** Anii, ca legături: anul curent la /ordonante, ceilalți la /ordonante/an/<an>. Cei mai vechi stau strânși, ca lista să înceapă sus. */
export function YearNav({ years, current, latest }: { years: { year: number; count: number }[]; current: number; latest: number }) {
  const older = years.slice(RECENT_YEARS);
  const links = (list: typeof years) => (
    <ul className="flex flex-wrap gap-1.5">
      {list.map((y) => {
        const on = y.year === current;
        return (
          <li key={y.year}>
            <Link
              href={y.year === latest ? '/ordonante' : `/ordonante/an/${y.year}`}
              aria-current={on ? 'page' : undefined}
              title={countWord(y.count, 'ordonanță', 'ordonanțe')}
              className={`inline-flex min-h-9 items-center rounded-lg border px-2.5 text-[13px] font-semibold tabular-nums transition-colors ${
                on ? 'border-brand bg-brand text-on-brand' : 'border-line bg-surface text-body hover:border-line-strong hover:text-ink'
              }`}
            >
              {y.year}
            </Link>
          </li>
        );
      })}
    </ul>
  );
  return (
    <nav aria-label="Anul" className="mt-6">
      {links(years.slice(0, RECENT_YEARS))}
      {older.length > 0 && (
        <details open={older.some((y) => y.year === current)} className="mt-1.5">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2">
            Mai vechi: {older.at(-1)!.year}–{older[0].year}
          </summary>
          {links(older)}
        </details>
      )}
    </nav>
  );
}

/** Ce scrie sub lista unui an: câte sunt, câte am analizat și de unde vin datele. */
export function OugSources({ dataDate, className = '' }: { dataDate: string | null; className?: string }) {
  return (
    <p className={`max-w-2xl text-xs leading-5 text-muted ${className}`}>
      Lista vine de pe Portalul Legislativ al Ministerului Justiției (legislatie.just.ro), verificată zilnic, împreună cu prima pagină a Monitorului Oficial;
      nota de fundamentare, de pe gov.ro. Ordonanțele vechi și starea fiecăreia sunt din{' '}
      <a href="/acte" className={linkCls}>
        biblioteca actelor
      </a>
      {dataDate ? `, cu datele din ${formatDateRo(dataDate)}` : ''}. „Încorporată” înseamnă că modificările ei au intrat deja în textul legii pe care a schimbat-o; unde nu
      scrie nicio stare, n-am putut stabili dacă mai e în vigoare. Legea de aprobare o găsim după titlu, în listele Senatului și ale Camerei Deputaților, iar ședințele în care e programată, în ordinile de zi ale Senatului.
    </p>
  );
}
