// Cardurile unei constatări verificate, aceleași pe paginile din /trimiteri și pe paginile proiectelor.
// Fiecare card spune într-o propoziție ce e greșit, arată textul exact și dă dovada la un clic:
// articolul pe destraja.ro/acte sau PDF-ul oficial al Parlamentului deschis la pagina verificată. Fiecare lege sau
// articol pomenit în frază e o legătură: la hover arată ce scria și unde a fost abrogat (TrimRef).

import type { ReactNode } from 'react';
import Link from '@/components/site/Link';
import { ExternalLink } from 'lucide-react';
import {
  BILL_CHECK_LABEL,
  BROKEN_CHECK_LABEL,
  OVERTAKEN_LABEL,
  conflictLabel,
  actHref,
  billHeadlineParts,
  brokenHeadlineParts,
  conflictHeadlineParts,
  dateLong,
  formatUnitId,
  pdfHref,
  shortCite,
  spanParts,
  supText,
  unitOf,
  type VerifiedBillRow,
  type VerifiedBrokenRow,
  type VerifiedConflictRow,
  type VerifiedCycleRow,
} from '@/lib/trimiteri-shared';
import TrimRef, { RefLink, RefParts } from '@/components/trimiteri/TrimRef';

const chip = 'inline-flex items-center rounded-full bg-sunken px-2.5 py-0.5 text-xs font-semibold text-body';
const chipBrand = 'inline-flex items-center rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-ink';
const headline = 'mt-3 font-display text-[1.2rem] font-normal leading-[1.35] tracking-[-0.01em] text-ink [text-wrap:pretty]';
const evidence =
  'inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2';

/**
 * Cu chenar când cardul stă singur în pagină; fără chenar pe pagina proiectului (acolo rândurile sunt despărțite de linii);
 * `bare`, în rândurile care se deschid din listele de pe /trimiteri: eticheta și titlul sunt deja în rând.
 */
function Frame({ framed, bare, children }: { framed: boolean; bare?: boolean; children: ReactNode }) {
  if (bare) return <div className="flex min-w-0 max-w-[78ch] flex-col">{children}</div>;
  return framed ? (
    <article className="flex min-w-0 flex-col rounded-2xl border border-line bg-surface p-5 sm:p-6">{children}</article>
  ) : (
    <article className="flex min-w-0 flex-col px-4 py-5 sm:px-6">{children}</article>
  );
}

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

const upperFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function BrokenFindingCard({ r, framed = false, bare = false }: { r: VerifiedBrokenRow; framed?: boolean; bare?: boolean }) {
  const missing = r.ch === 'missing_unit';
  const targetUnit = missing && r.tu ? r.tu.split('/')[0] : r.tu;
  return (
    <Frame framed={framed} bare={bare}>
      {!bare && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className={chip}>{r.cl === 'r' ? 'Trimite la o lege înlocuită' : BROKEN_CHECK_LABEL[r.ch]}</span>
            {r.ab === 1 && <span className={chipBrand}>Scrisă după abrogare</span>}
          </div>
          <h3 className={headline}>
            <RefParts parts={brokenHeadlineParts(r)} />
          </h3>
        </>
      )}
      {r.q && <Quote caption={`Ce scrie în ${shortCite(r.sc)}`} text={r.q} mark={r.rw} />}
      {r.vn && (
        <p className="mt-3 text-[14.5px] leading-6 text-body">
          <RefParts parts={spanParts(r.vn, r.vnr)} note />
        </p>
      )}
      {r.cl === 'r' && (
        <p className="mt-2 text-sm leading-6 text-muted">
          Regula încă se aplică: {r.rd ? shortCite(r.rd) : 'legea nouă'} spune unde duc acum trimiterile la textul vechi. Doar
          textul de aici a rămas neactualizat.
        </p>
      )}
      {(r.bb || (r.ab === 1 && r.ib)) && (
        <p className="mt-2 text-xs leading-5 text-muted">
          {r.bb && <RepealedBy by={r.bb} on={r.bo} k={r.kb} />}
          {r.ab === 1 && r.ib && (
            <>
              {' '}
              Trimiterea a fost scrisă după aceea, de {shortCite(r.ib)}
              {r.io ? `, la ${dateLong(r.io)}` : ''}.
            </>
          )}
        </p>
      )}
      <Proof>
        <RefLink k={r.ks} fallback={actHref(r.ss, r.su)} className={evidence}>
          Citește {supText(formatUnitId(r.su))} din {shortCite(r.sc)}
        </RefLink>
        <RefLink k={r.kt} fallback={actHref(r.ts, targetUnit)} className={evidence}>
          {missing && targetUnit ? `Vezi ce cuprinde ${supText(formatUnitId(targetUnit))}` : `Vezi ${supText(unitOf(r.tu, r.tc))}`}
        </RefLink>
      </Proof>
    </Frame>
  );
}

const chamberName = (cm: string) => (cm === 'senat' ? 'Senat' : 'Camera Deputaților');

export function BillFindingCard({
  r,
  framed = false,
  bare = false,
  showBill = true,
}: {
  r: VerifiedBillRow;
  framed?: boolean;
  bare?: boolean;
  /** Pe pagina proiectului numele lui e deja în titlu. */
  showBill?: boolean;
}) {
  return (
    <Frame framed={framed} bare={bare}>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs">
        {!bare && <span className={chip}>{r.dp ? OVERTAKEN_LABEL : BILL_CHECK_LABEL[r.ch]}</span>}
        {showBill && (
          <span className="text-muted">
            <Link href={r.bp} className="inline-flex min-h-6 items-center font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2">
              {r.bi}
            </Link>{' '}
            · {chamberName(r.cm)} · {r.st}
          </span>
        )}
      </div>
      {!bare && (
        <h3 className={headline}>
          <RefParts parts={billHeadlineParts(r)} note />
        </h3>
      )}
      {showBill && r.bt && <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-muted">{r.bt}</p>}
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
          Proiectul a fost depus la {dateLong(r.rg)}, când se potrivea cu legea; legea s-a schimbat la {dateLong(r.dp)}. Textul
          lui trebuie doar adus la zi.
        </p>
      )}
      {r.bb && (
        <p className="mt-2 text-xs leading-5 text-muted">
          <RepealedBy by={r.bb} on={r.bo} k={r.kb} />
        </p>
      )}
      <Proof>
        <PdfLink url={r.pu} page={r.pg} label="Vezi în PDF-ul oficial" />
        {showBill && (
          <Link href={r.bp} className={evidence}>
            Pagina proiectului
          </Link>
        )}
        {!r.wl && (
          <RefLink
            k={r.ch === 'bill_targets_missing_unit' ? undefined : r.kt}
            fallback={actHref(r.ts, r.tu, r.ch === 'bill_targets_missing_unit')}
            className={evidence}
          >
            {r.tu && r.ch !== 'bill_targets_missing_unit' ? `Vezi ${supText(unitOf(r.tu, r.tc))}` : `Vezi ${shortCite(r.tc)}`}
          </RefLink>
        )}
      </Proof>
    </Frame>
  );
}

export function ConflictCard({
  c,
  framed = false,
  bare = false,
  currentPath,
}: {
  c: VerifiedConflictRow;
  framed?: boolean;
  bare?: boolean;
  /** Pe pagina unui proiect îl marcăm „acest proiect” în loc să-l legăm la el însuși. */
  currentPath?: string;
}) {
  return (
    <Frame framed={framed} bare={bare}>
      {!bare && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className={chip}>{conflictLabel(c)}</span>
          </div>
          <h3 className={headline}>
            <RefParts parts={conflictHeadlineParts(c)} />
          </h3>
        </>
      )}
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
      </Proof>
    </Frame>
  );
}

/** „Art. 90 din Legea nr. 265/2022 trimite la „art. 90”, adică la el însuși.” */
export function selfReferenceHeadline(r: VerifiedCycleRow): string {
  const n = r.ns[0];
  if (!n) return '';
  return `${upperFirst(unitOf(n.u, n.c))} trimite la „${r.es[0]?.r ?? formatUnitId(n.u)}”, adică la el însuși.`;
}

export function SelfReferenceCard({ r, framed = false, bare = false }: { r: VerifiedCycleRow; framed?: boolean; bare?: boolean }) {
  const n = r.ns[0];
  const e = r.es[0];
  if (!n) return null;
  return (
    <Frame framed={framed} bare={bare}>
      {!bare && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className={chip}>Trimite la el însuși</span>
          </div>
          <h3 className={headline}>
            {n.k ? <TrimRef k={n.k}>{supText(upperFirst(unitOf(n.u, n.c)))}</TrimRef> : supText(upperFirst(unitOf(n.u, n.c)))}{' '}
            trimite la „{supText(e?.r ?? formatUnitId(n.u))}”, adică la el însuși.
          </h3>
        </>
      )}
      {(e?.s || n.tx) && <Quote caption={`Ce scrie în ${shortCite(n.c)}`} text={e?.s || n.tx} mark={e?.r} />}
      {r.vn && (
        <p className="mt-3 text-[14.5px] leading-6 text-body">
          <RefParts parts={spanParts(r.vn, r.vnr)} note />
        </p>
      )}
      {r.mo && <p className="mt-2 text-xs leading-5 text-muted">{r.mo}</p>}
      <Proof>
        <a href={actHref(n.s, n.u)} className={evidence}>
          Citește {formatUnitId(n.u)} din {shortCite(n.c)}
        </a>
      </Proof>
    </Frame>
  );
}
