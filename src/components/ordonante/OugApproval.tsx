import type { ReactNode } from 'react';
import Link from 'next/link';
import type { OugApproval, OugApprovalRoute, OugApprovalSenat } from '@/lib/ordonante';
import { agendaLine } from '@/lib/ordonante';

// Unde e legea de aprobare a unei ordonanțe: la Cameră (număr PL-x, ca până acum), la Senat (stadiul de pe senat.ro și
// ședințele în care e programată), pe traseu (votul primei camere, apoi stadiul de la cealaltă) sau negăsită încă.
// Același text pe rândul din listă, în rândul cu datele de pe pagina ordonanței și în „Textul și documentele”.

const linkInline = 'font-semibold text-body underline decoration-line-strong underline-offset-2 hover:text-ink';
const lcFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** „Legea de aprobare” sau „Legea de respingere”. */
export const approvalHeading = (a: OugApproval | null) => (a?.kind === 'respingere' ? 'Legea de respingere' : 'Legea de aprobare');

/** Proiectul de la o cameră: pagina de pe site, dacă e una, altfel fișa oficială, într-o filă nouă; fără adresă, doar numărul. */
function Bill({ numar, href, url, className = linkInline, children }: { numar: string; href: string | null; url: string | null; className?: string; children?: ReactNode }) {
  if (href)
    return (
      <Link href={href} className={className}>
        {children ?? numar}
      </Link>
    );
  if (!url) return <>{children ?? numar}</>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={className}>
      {children ?? numar}
      <span className="sr-only"> (fișa de pe {url.includes('senat.ro') ? 'senat.ro' : 'cdep.ro'}, se deschide într-o filă nouă)</span>
    </a>
  );
}

/** Eticheta stadiului de la Senat, cu legea în care a devenit legată la biblioteca actelor. */
function SenatLabel({ a, lower = false, lawCls = linkInline }: { a: OugApprovalSenat; lower?: boolean; lawCls?: string }) {
  if (a.law) {
    return (
      <>
        {lower ? 'a devenit ' : 'A devenit '}
        <a href={`/acte/lege-${a.law.n}-${a.law.year}`} className={lawCls}>
          Legea nr. {a.law.n}/{a.law.year}
        </a>
      </>
    );
  }
  return <>{lower ? lcFirst(a.label) : a.label}</>;
}

const chamberName = (r: OugApprovalRoute) => (r.now.camera === 'senat' ? 'Senat' : 'Cameră');

/** „adoptată de Cameră pe 23 noiembrie 2026 (PL-x 690/2026); acum la Senat (B663/2026), înregistrată, …” */
function RouteText({ r, cls = linkInline }: { r: OugApprovalRoute; cls?: string }) {
  return (
    <>
      {lcFirst(r.before.text)} (<Bill {...r.before} className={cls} />); acum la {chamberName(r)} (<Bill {...r.now} className={cls} />)
      {r.now.phrase && <>, {r.now.phrase}</>}
    </>
  );
}

/** Pe rândul din listă: „Legea de aprobare: L640/2026, la comisiile Senatului · termenul… · pe ordinea de zi…”. */
export function ApprovalInline({ a }: { a: OugApproval | null }) {
  if (!a) return <>Legea de aprobare: nu am găsit-o încă la Senat sau la Cameră</>;
  if (a.where === 'camera') {
    return (
      <>
        {approvalHeading(a)}: <Bill numar={a.numar} href={a.href} url={a.url} />, {a.stadiu}
      </>
    );
  }
  if (a.where === 'traseu') {
    return (
      <>
        {approvalHeading(a)}: <RouteText r={a} />
        {a.now.note && <> · {a.now.note}</>}
        {a.now.agenda.length > 0 && <> · pe ordinea de zi {agendaLine(a.now.agenda)}</>}
      </>
    );
  }
  return (
    <>
      {approvalHeading(a)}: <Bill numar={a.numar} href={null} url={a.url} />, <SenatLabel a={a} lower />
      {a.note && <> · {a.note}</>}
      {a.agenda.length > 0 && <> · pe ordinea de zi {agendaLine(a.agenda)}</>}
    </>
  );
}

/** Pe pagina ordonanței, în rândul cu datele: stadiul îngroșat, apoi numerele, termenul și ședințele. */
export function ApprovalBlock({ a }: { a: OugApproval | null }) {
  const lawCls = 'underline decoration-line-strong underline-offset-4 hover:text-link';
  const small = 'underline decoration-line-strong underline-offset-2 hover:text-ink';
  if (!a) return <>Nu am găsit-o încă la Senat sau la Cameră</>;
  if (a.where === 'camera') {
    return (
      <>
        <Bill numar={a.numar} href={a.href} url={a.url} className={lawCls} />
        <span className="block text-xs font-normal text-muted">{a.stadiu}</span>
      </>
    );
  }
  if (a.where === 'traseu') {
    return (
      <>
        Acum la {chamberName(a)}
        {a.now.phrase && <>, {a.now.phrase}</>}
        <span className="mt-0.5 block text-xs font-normal text-muted">
          <Bill {...a.now} className={small} />
          {a.now.camera === 'senat' ? ' pe senat.ro' : a.now.href ? '' : ' pe cdep.ro'}
          {a.now.note && <>; {a.now.note}</>}
        </span>
        <span className="mt-0.5 block text-xs font-normal text-muted">
          Înainte: {lcFirst(a.before.text)} (<Bill {...a.before} className={small} />)
        </span>
        {a.now.agenda.length > 0 && <span className="mt-1 block text-xs font-normal leading-5 text-body">Pe ordinea de zi {agendaLine(a.now.agenda)}</span>}
      </>
    );
  }
  return (
    <>
      <SenatLabel a={a} lawCls={lawCls} />
      <span className="mt-0.5 block text-xs font-normal text-muted">
        <Bill numar={a.numar} href={null} url={a.url} className={small} /> pe senat.ro
        {a.note && <>; {a.note}</>}
      </span>
      {a.agenda.length > 0 && <span className="mt-1 block text-xs font-normal leading-5 text-body">Pe ordinea de zi {agendaLine(a.agenda)}</span>}
    </>
  );
}

/** În „Textul și documentele”: o frază întreagă despre legea de aprobare. */
export function ApprovalSentence({ a }: { a: OugApproval | null }) {
  const cls = 'font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2';
  const tail = ' Parlamentul poate aproba ordonanța așa cum e, o poate modifica sau o poate respinge.';
  if (!a) return <>Legea de aprobare: nu am găsit-o încă la Senat sau la Cameră. O căutăm în fiecare zi în listele lor.</>;
  if (a.where === 'camera') {
    return (
      <>
        {approvalHeading(a)},{' '}
        <Bill numar={a.numar} href={a.href} url={a.url} className={cls}>
          {a.href ? a.numar : `${a.numar} pe cdep.ro`}
        </Bill>
        : {a.stadiu}.{tail}
      </>
    );
  }
  if (a.where === 'traseu') {
    return (
      <>
        {approvalHeading(a)}: <RouteText r={a} cls={cls} />
        {a.now.note && <>; {a.now.note}</>}.{a.now.agenda.length > 0 && <> Pe ordinea de zi {agendaLine(a.now.agenda)}.</>}
        {tail}
      </>
    );
  }
  return (
    <>
      {approvalHeading(a)},{' '}
      <Bill numar={a.numar} href={null} url={a.url} className={cls}>
        {a.numar} pe senat.ro
      </Bill>
      : <SenatLabel a={a} lower lawCls={cls} />
      {a.note && <>; {a.note}</>}.{a.agenda.length > 0 && <> Pe ordinea de zi {agendaLine(a.agenda)}.</>}
      {tail}
    </>
  );
}
