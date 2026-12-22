'use client';

import Link from '@/components/site/Link';
import type { GuvernRow } from '@/lib/guvern-shared';
import { actName, gazette, groupRows, roDeadline, shortInstitution, tipLabel } from '@/lib/guvern-shared';
import { RISK } from '@/lib/risk';
import { countWord, fmt, formatDateRo } from '@/lib/format';
import { dayDiff } from '@/lib/cdep-text';
import { useToday } from '@/lib/useLiveBills';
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

/** Un proiect la care nu se mai pot trimite propuneri: un singur rând, mai mic, cu ce s-a întâmplat cu el. */
function DoneRow({ r }: { r: GuvernRow }) {
  return (
    <li className="border-t border-line py-3 first:border-t-0">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        {r.act ? (
          <>
            <span className="basis-full">
              <a href={`/acte/${r.act.slug}`} className="font-semibold text-body underline decoration-line-strong underline-offset-2 hover:text-ink">
                {actName(r.act)}
              </a>
              , {gazette(r.act)}
            </span>
            <span>{shortInstitution(r.institutie)}</span>
          </>
        ) : (
          <>
            <span>încheiată pe {formatDateRo(r.termen)}</span>
            <span aria-hidden>·</span>
            <span>{shortInstitution(r.institutie)}</span>
            <span aria-hidden>·</span>
            <span>{tipLabel(r.tip)}</span>
          </>
        )}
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

/**
 * Lista de la /guvern, în trei grupuri: în consultare, publicate în Monitorul Oficial, încheiate. Pagina e statică, deci
 * grupurile și numărul se refac în browser pentru ziua de azi: un termen trecut peste noapte nu mai rămâne „acum”.
 */
export default function GuvernList({ rows, builtOn }: { rows: GuvernRow[]; builtOn: string }) {
  const { open, published, closed } = groupRows(rows, useToday(builtOn));
  return (
    <>
      <h2 id="deschise" className="text-sm font-semibold text-ink">
        {countWord(open.length, 'proiect în consultare acum', 'proiecte în consultare acum')}
        <span className="font-normal text-muted"> · de la termenul cel mai apropiat</span>
      </h2>
      {open.length ? (
        <ol aria-labelledby="deschise" className="mt-2">
          {open.map((r) => (
            <OpenRow key={r.slug} r={r} builtOn={builtOn} />
          ))}
        </ol>
      ) : (
        <p className="mt-4 text-[15px] leading-7 text-body">Niciun proiect în consultare acum la ministerele pe care le citim.</p>
      )}

      {published.length > 0 && (
        <section aria-labelledby="publicate" className="mt-12">
          <h2 id="publicate" className="text-sm font-semibold text-ink">
            Publicate deja în Monitorul Oficial
            <span className="font-normal text-muted"> · nu se mai pot trimite propuneri</span>
          </h2>
          <ol aria-labelledby="publicate" className="mt-2">
            {published.map((r) => (
              <DoneRow key={r.slug} r={r} />
            ))}
          </ol>
        </section>
      )}

      {closed.length > 0 && (
        <section aria-labelledby="incheiate" className="mt-12">
          <h2 id="incheiate" className="text-sm font-semibold text-ink">
            Consultări încheiate
          </h2>
          <ol aria-labelledby="incheiate" className="mt-2">
            {closed.map((r) => (
              <DoneRow key={r.slug} r={r} />
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
