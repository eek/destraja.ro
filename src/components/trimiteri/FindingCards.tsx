// Cardurile unei constatări verificate, pe pagina unui proiect. Pe /trimiteri, aceleași cazuri se deschid în CasePanel.
// Fiecare card spune într-o propoziție ce e greșit, arată textul exact și dă dovada la un clic:
// articolul pe destraja.ro/acte sau PDF-ul oficial al Parlamentului deschis la pagina verificată. Fiecare lege sau
// articol pomenit în frază e o legătură: la hover arată ce scria și unde a fost abrogat (TrimRef).

import type { ReactNode } from 'react';
import Link from '@/components/site/Link';
import { ExternalLink } from 'lucide-react';
import {
  BILL_CHECK_LABEL,
  OVERTAKEN_LABEL,
  conflictLabel,
  actHref,
  billHeadlineParts,
  conflictHeadlineParts,
  dateLong,
  formatUnitId,
  overtakenText,
  pdfHref,
  shortCite,
  spanParts,
  supText,
  unitOf,
  type VerifiedBillRow,
  type VerifiedConflictRow,
} from '@/lib/trimiteri-shared';
import { casePath } from '@/lib/trimiteri-list';
import TrimRef, { RefLink, RefParts } from '@/components/trimiteri/TrimRef';

const card = 'flex min-w-0 flex-col px-4 py-5 sm:px-6';
const chip = 'inline-flex items-center self-start rounded-full bg-sunken px-2.5 py-0.5 text-xs font-semibold text-body';
const headline = 'mt-3 font-display text-[1.2rem] font-normal leading-[1.35] tracking-[-0.01em] text-ink [text-wrap:pretty]';
const evidence =
  'inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2';

/** Textul citat, cu trimiterea evidențiată. */
function Quote({ caption, text: rawText, mark: rawMark }: { caption: string; text: string; mark?: string }) {
  const text = supText(rawText);
  const mark = rawMark ? supText(rawMark) : undefined;
  let body: ReactNode = text;
  const at = mark ? text.indexOf(mark) : -1;
  if (mark && at >= 0) {
    body = (
      <>
        {text.slice(0, at)}
        <mark className="rounded-sm bg-brand-soft px-0.5 font-semibold text-ink">{mark}</mark>
        {text.slice(at + mark.length)}
      </>
    );
  }
  return (
    <figure className="mt-3 rounded-xl bg-sunken/70 px-4 py-3">
      <figcaption className="text-xs font-semibold text-muted">{caption}</figcaption>
      <blockquote className="mt-1 text-[14.5px] leading-6 text-body [overflow-wrap:anywhere]">„{body}”</blockquote>
    </figure>
  );
}

/** „Scos din vigoare de Legea nr. 331/2024, la 9 ianuarie 2025.”, cu legea care a abrogat legată la prevederea ei. */
function RepealedBy({ by, on, k }: { by: string; on?: string; k?: string }) {
  const name = shortCite(by);
  return (
    <>
      Scos din vigoare de {k ? <TrimRef k={k}>{supText(name)}</TrimRef> : name}
      {on ? `, la ${dateLong(on)}` : ''}.
    </>
  );
}

function Proof({ children }: { children: ReactNode }) {
  return <div className="mt-auto pt-3"><div className="flex flex-wrap items-center gap-x-5 border-t border-line pt-1">{children}</div></div>;
}

function PdfLink({ url, page, label = 'PDF-ul oficial' }: { url?: string; page?: number | null; label?: string }) {
  const href = pdfHref(url, page);
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={evidence}>
      {label}
      {page ? `, pagina ${page}` : ''}
      <ExternalLink aria-hidden className="h-3.5 w-3.5" />
      <span className="sr-only"> (se deschide într-o filă nouă)</span>
    </a>
  );
}

export function BillFindingCard({ r }: { r: VerifiedBillRow }) {
  return (
    <article className={card}>
      <span className={chip}>{r.dp ? OVERTAKEN_LABEL : BILL_CHECK_LABEL[r.ch]}</span>
      <h3 className={headline}>
        <RefParts parts={billHeadlineParts(r)} note />
      </h3>
      {r.aq && <Quote caption="Ce scrie în proiect, la art. I" text={r.aq} mark={r.mk} />}
      {r.q && (
        <Quote caption={`Ce scrie în proiect${r.bu ? `, la ${formatUnitId(r.bu)}` : ''}`} text={r.q} mark={r.aq ? undefined : r.mk} />
      )}
      {r.ex && (
        <Quote
          caption={`Ce scrie deja în ${shortCite(r.tc)}${r.tu ? `, la ${formatUnitId(r.tu)}` : ''}`}
          text={r.ex}
        />
      )}
      {r.vn && (
        <p className="mt-3 text-[14.5px] leading-6 text-body">
          <RefParts parts={spanParts(r.vn, r.vnr)} note />
        </p>
      )}
      {r.dp && (
        <p className="mt-2 text-sm leading-6 text-muted">
          {overtakenText(r)}
        </p>
      )}
      {r.bb && (
        <p className="mt-2 text-xs leading-5 text-muted">
          <RepealedBy by={r.bb} on={r.bo} k={r.kb} />
        </p>
      )}
      <Proof>
        <PdfLink url={r.pu} page={r.pg} label="Vezi în PDF-ul oficial" />
        {!r.wl && (
          <RefLink
            k={r.ch === 'bill_targets_missing_unit' ? undefined : r.kt}
            fallback={actHref(r.ts, r.tu, r.ch === 'bill_targets_missing_unit')}
            className={evidence}
          >
            {r.tu && r.ch !== 'bill_targets_missing_unit' ? `Vezi ${supText(unitOf(r.tu, r.tc))}` : `Vezi ${shortCite(r.tc)}`}
          </RefLink>
        )}
        <CaseLink id={r.id} />
      </Proof>
    </article>
  );
}

/** Pagina cazului, de trimis cuiva. */
function CaseLink({ id }: { id: string }) {
  return (
    <Link href={casePath(id)} className={evidence}>
      Pagina cazului
    </Link>
  );
}

/** `currentPath`: pagina proiectului, unde el e marcat „acest proiect” în loc să fie legat la el însuși. */
export function ConflictCard({ c, currentPath }: { c: VerifiedConflictRow; currentPath: string }) {
  return (
    <article className={card}>
      <span className={chip}>{conflictLabel(c)}</span>
      <h3 className={headline}>
        <RefParts parts={conflictHeadlineParts(c)} />
      </h3>
      {c.note && (
        <p className="mt-2 text-[14.5px] leading-6 text-body">
          <RefParts parts={spanParts(c.note, c.nr)} note />
        </p>
      )}
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {c.bills.map((b) => (
          <li key={b.slug} className="py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
              {b.bill_path === currentPath ? (
                <span className="font-semibold text-ink">{b.bill_id} (acest proiect)</span>
              ) : (
                <Link href={b.bill_path} className="inline-flex min-h-6 items-center font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2">
                  {b.bill_id}
                </Link>
              )}
              <span className="text-xs text-muted">{b.stage}</span>
            </div>
            <p className="mt-1 text-sm leading-6 text-body">
              <RefParts parts={spanParts(b.summary, b.sr)} note />
            </p>
            <PdfLink url={b.pdf_url} page={b.pdf_page} label="Vezi în PDF" />
          </li>
        ))}
      </ul>
      <Proof>
        <a href={actHref(c.target_slug, c.target_unit, true)} className={evidence}>
          Vezi {unitOf(c.target_unit?.split('/')[0], c.target_cite)} în forma de azi
        </a>
        <CaseLink id={c.id} />
      </Proof>
    </article>
  );
}
