import Link from '@/components/site/Link';
import { actionLabel, type CameraAction } from '@/lib/camera-action';
import { shortCommittee } from '@/lib/cdep-text';
import { formatDateRo } from '@/lib/format';
import { linkCls, panel } from '@/components/ui';
import WriteCommittee from '@/components/camera/WriteCommittee';

interface Committee {
  idc: number;
  nume: string;
  url?: string | null;
  email?: string | null;
}

/**
 * „Ce poți face” pe pagina unui proiect al Camerei, după starea lui (src/lib/camera-action.ts): ceri raportul când
 * întârzie, scrii comisiei înainte de ședință, propui un amendament cât se mai poate.
 */
export default function WhatYouCanDo({
  action,
  billId,
  committees,
  deadline,
  daysLeft,
  termenRaport,
  hasProposal,
  proposalForm = null,
  lint,
}: {
  action: CameraAction;
  billId: string;
  /** Comisiile care fac raportul, cu adresa și e-mailul. */
  committees: Committee[];
  deadline: string | null;
  daysLeft: number | null;
  termenRaport: string | null;
  hasProposal: boolean;
  /** Forma pe care e scrisă propunerea, când Senatul a votat între timp („forma inițiatorului”). */
  proposalForm?: string | null;
  /** Câte greșeli și suprapuneri verificate sunt în mesaj. */
  lint: { findings: number; conflicts: number };
}) {
  const { kind, overdue, meeting } = action;
  // La ședință scrii comisiei care îl are pe ordinea de zi; altfel, tuturor celor care fac raportul.
  const shown = meeting ? committees.filter((c) => c.idc === meeting.idc) : committees;
  const to = shown.map((c) => c.email).filter((e): e is string => Boolean(e));
  const plural = shown.length > 1;
  const nLint = lint.findings + lint.conflicts;

  return (
    <section aria-labelledby="actiune" className={`${panel} mt-6 border-brand/40 p-6 sm:p-8`}>
      <h2 id="actiune" className="scroll-mt-24 text-lg font-semibold text-ink">
        Ce poți face
      </h2>
      <p className="mt-2 text-[15px] leading-7 text-body">
        {kind === 'blocat' && overdue ? (
          <>
            {/* Aceeași durată ca rândul „niciun pas din …” din capul paginii; termenul de raport, ca dată. */}
            <strong className="font-semibold text-ink">
              {overdue.stillSpan ? `Blocat la comisii de ${overdue.stillSpan}.` : `Raportul întârzie de ${overdue.deadlineSpan}.`}
            </strong>{' '}
            {overdue.deadline
              ? `${overdue.stillSpan ? 'Raportul trebuia gata' : 'Trebuia gata'} pe ${formatDateRo(overdue.deadline)} și nu a apărut nici acum, iar fără el proiectul nu poate ajunge la vot.`
              : 'Nu are raport, iar fără el proiectul nu poate ajunge la vot.'}{' '}
            Cere {plural ? 'comisiilor' : 'comisiei'} să-l pună pe ordinea de zi.
          </>
        ) : kind === 'agenda' && meeting ? (
          <>
            <strong className="font-semibold text-ink">
              {meeting.comisie} îl are pe ordinea de zi pe {formatDateRo(meeting.zi)}
              {meeting.ora && `, la ${meeting.ora}`}.
            </strong>{' '}
            Scrie-le înainte de ședință: o propunere motivată poate fi preluată de un deputat din comisie.
          </>
        ) : kind === 'amendamente' && deadline && daysLeft !== null ? (
          <>
            Proiectul e la comisii. <strong className="font-semibold text-ink">Amendamentele se depun până pe {formatDateRo(deadline)}</strong>
            {daysLeft <= 3 && ` (${daysLeft === 0 ? 'azi' : daysLeft === 1 ? 'mâine' : `peste ${daysLeft} zile`})`}, iar raportul e gata până pe{' '}
            {formatDateRo(termenRaport ?? deadline)}.
          </>
        ) : kind === 'raport' ? (
          <>
            Termenul pentru amendamente a trecut{deadline && ` pe ${formatDateRo(deadline)}`}, dar comisia lucrează încă la raport
            {termenRaport && ` (termen: ${formatDateRo(termenRaport)})`}. O propunere motivată poate fi preluată și acum.
          </>
        ) : (
          <>Comisia a terminat raportul, iar proiectul urmează la votul plenului. Poți scrie totuși comisiei și deputaților din județul tău.</>
        )}
      </p>
      <p className="mt-2 text-sm leading-6 text-muted">
        {kind === 'blocat' ? (
          <>
            Comisiile își fac singure ordinea de zi, iar un mesaj de la oamenii pe care îi privește proiectul e un motiv să-l pună pe listă. Ceri un
            raport, nu un anumit vot. Spune pe scurt de ce contează pentru tine.
          </>
        ) : (
          <>
            Amendamentele oficiale le depun deputații. Tu poți trimite comisiei care face raportul o propunere motivată, iar un deputat o poate prelua.
            {hasProposal ? ' Textul de mai jos e propunerea modelelor AI; schimbă-l cum crezi.' : ' Completează articolul, textul propus și motivarea.'}
            {hasProposal && proposalForm && ` E scris pe ${proposalForm}, dinainte de votul Senatului: verifică articolul pe textul de pe cdep.ro.`}
          </>
        )}
        {nLint > 0 && (
          <>
            {' '}
            Mesajul cuprinde și{' '}
            <a href="#verificare-trimiteri" className={linkCls}>
              {lint.findings && lint.conflicts
                ? 'greșelile și suprapunerile verificate de mai sus'
                : lint.findings
                  ? lint.findings === 1
                    ? 'greșeala de trimitere verificată mai sus'
                    : 'greșelile de trimitere verificate mai sus'
                  : lint.conflicts === 1
                    ? 'suprapunerea cu alt proiect, verificată mai sus'
                    : 'suprapunerile cu alte proiecte, verificate mai sus'}
            </a>
            {`, ca ${plural ? 'comisiile' : 'comisia'} să țină cont de ${nLint === 1 ? 'ea' : 'ele'} ${kind === 'plen' ? 'înainte de vot' : 'în raport'}.`}
          </>
        )}
      </p>
      <p className="mt-4 text-sm text-body">
        {meeting ? 'Îl are pe ordinea de zi' : plural ? 'Raportul îl fac' : 'Raportul îl face'}:{' '}
        {shown.map((c, i) => (
          <span key={c.idc}>
            {i > 0 && ', '}
            <a href={c.url ?? undefined} target="_blank" rel="noopener noreferrer" className={linkCls}>
              {shortCommittee(c.nume)}
            </a>
          </span>
        ))}
      </p>
      {to.length === 0 && (
        <p className="mt-2 text-sm leading-6 text-body">
          Pe cdep.ro, {plural ? 'comisiile acestea nu au' : 'comisia aceasta nu are'} o adresă de e-mail. Copiază textul și trimite-l unui deputat din județul tău:{' '}
          <Link href="/parlamentari" className={linkCls}>
            caută-l la Parlamentari
          </Link>
          .
        </p>
      )}
      <div className="mt-4">
        <WriteCommittee billId={billId} to={to} subject={action.subject} body={action.body} label={actionLabel(kind, to.length)} kind={kind} />
      </div>
    </section>
  );
}
