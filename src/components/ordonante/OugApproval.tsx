import type { ReactNode } from 'react';
import Link from 'next/link';
import type { OugApproval, OugApprovalSenat } from '@/lib/ordonante';
import { agendaLine } from '@/lib/ordonante';

// Unde e legea de aprobare a unei ordonanțe: la Cameră (număr PL-x, ca până acum), la Senat (stadiul de pe senat.ro și
// ședințele în care e programată) sau negăsită încă. Același text pe rândul din listă și pe pagina ordonanței.

const linkInline = 'font-semibold text-body underline decoration-line-strong underline-offset-2 hover:text-ink';
const lcFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** „Legea de aprobare” sau „Legea de respingere”. */
export const approvalHeading = (a: OugApproval | null) => (a?.kind === 'respingere' ? 'Legea de respingere' : 'Legea de aprobare');

function SenatSheet({ a, className = linkInline, children }: { a: OugApprovalSenat; className?: string; children?: ReactNode }) {
  return (
    <a href={a.url} target="_blank" rel="noopener noreferrer" className={className}>
      {children ?? a.numar}
      <span className="sr-only"> (fișa de pe senat.ro, se deschide într-o filă nouă)</span>
    </a>
  );
}

/** Eticheta stadiului, cu legea în care a devenit legată la biblioteca actelor. */
function SenatLabel({ a, lower = false, lawCls = linkInline }: { a: OugApprovalSenat; lower?: boolean; lawCls?: string }) {
  if (a.law) {
    const cite = `Legea nr. ${a.law.n}/${a.law.year}`;
    return (
      <>
        {lower ? 'a devenit ' : 'A devenit '}
        <a href={`/acte/lege-${a.law.n}-${a.law.year}`} className={lawCls}>
          {cite}
        </a>
      </>
    );
  }
  return <>{lower ? lcFirst(a.label) : a.label}</>;
}

/** Pe rândul din listă: „Legea de aprobare: L640/2026, la comisiile Senatului · termenul… · pe ordinea de zi…”. */
export function ApprovalInline({ a }: { a: OugApproval | null }) {
  if (!a) return <>Legea de aprobare: nu am găsit-o încă la Senat sau la Cameră</>;
  if (a.where === 'camera') {
    return (
      <>
        {approvalHeading(a)}:{' '}
        {a.href ? (
          <Link href={a.href} className={linkInline}>
            {a.numar}
          </Link>
        ) : (
          <a href={a.url} target="_blank" rel="noopener noreferrer" className={linkInline}>
            {a.numar}
            <span className="sr-only"> (fișa de pe cdep.ro, se deschide într-o filă nouă)</span>
          </a>
        )}
        , {a.stadiu}
      </>
    );
  }
  return (
    <>
      {approvalHeading(a)}: <SenatSheet a={a} />, <SenatLabel a={a} lower />
      {a.note && <> · {a.note}</>}
      {a.agenda.length > 0 && <> · pe ordinea de zi {agendaLine(a.agenda)}</>}
    </>
  );
}

/** Pe pagina ordonanței, în rândul cu datele: stadiul îngroșat, apoi numărul de la Senat, termenul și ședințele. */
export function ApprovalBlock({ a }: { a: OugApproval | null }) {
  const lawCls = 'underline decoration-line-strong underline-offset-4 hover:text-link';
  if (!a) return <>Nu am găsit-o încă la Senat sau la Cameră</>;
  if (a.where === 'camera') {
    return (
      <>
        {a.href ? (
          <Link href={a.href} className={lawCls}>
            {a.numar}
          </Link>
        ) : (
          <a href={a.url} target="_blank" rel="noopener noreferrer" className={lawCls}>
            {a.numar}
          </a>
        )}
        <span className="block text-xs font-normal text-muted">{a.stadiu}</span>
      </>
    );
  }
  return (
    <>
      <SenatLabel a={a} lawCls={lawCls} />
      <span className="mt-0.5 block text-xs font-normal text-muted">
        <SenatSheet a={a} className="underline decoration-line-strong underline-offset-2 hover:text-ink" /> pe senat.ro
        {a.note && <>; {a.note}</>}
      </span>
      {a.agenda.length > 0 && (
        <span className="mt-1 block text-xs font-normal leading-5 text-body">
          Pe ordinea de zi {agendaLine(a.agenda)}
        </span>
      )}
    </>
  );
}

/** În „Textul și documentele”: o frază întreagă despre legea de aprobare. */
export function ApprovalSentence({ a }: { a: OugApproval | null }) {
  const cls = 'font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2';
  if (!a) return <>Legea de aprobare: nu am găsit-o încă la Senat sau la Cameră. O căutăm în fiecare zi în listele lor.</>;
  if (a.where === 'camera') {
    return (
      <>
        {approvalHeading(a)},{' '}
        {a.href ? (
          <Link href={a.href} className={cls}>
            {a.numar}
          </Link>
        ) : (
          <a href={a.url} target="_blank" rel="noopener noreferrer" className={cls}>
            {a.numar} pe cdep.ro
          </a>
        )}
        : {a.stadiu}. Parlamentul poate aproba ordonanța așa cum e, o poate modifica sau o poate respinge.
      </>
    );
  }
  return (
    <>
      {approvalHeading(a)},{' '}
      <SenatSheet a={a} className={cls}>
        {a.numar} pe senat.ro
      </SenatSheet>
      : <SenatLabel a={a} lower lawCls={cls} />
      {a.note && <>; {a.note}</>}.{a.agenda.length > 0 && <> Pe ordinea de zi {agendaLine(a.agenda)}.</>} Parlamentul poate aproba
      ordonanța așa cum e, o poate modifica sau o poate respinge.
    </>
  );
}
