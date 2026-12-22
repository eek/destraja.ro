// „Ce poți face” pe pagina unui proiect al Camerei: ce îi ceri comisiei, după starea proiectului.
//
//   agenda       comisia care face raportul îl are pe ordinea de zi în zilele următoare: scrie-i înainte de ședință;
//   blocat       raportul a întârziat cu peste o lună sau nu s-a mișcat nimic de peste șase luni: ceri raportul;
//   amendamente  termenul pentru amendamente nu a trecut: propunerea ta poate fi preluată de un deputat;
//   raport       termenul a trecut, dar comisia lucrează încă la raport;
//   plen         raportul e gata, urmează votul.
//
// Greșelile de trimitere și suprapunerile cu alte proiecte verificate pe PDF (/trimiteri) intră în mesaj în orice stare:
// sunt lucruri concrete pe care comisia le poate repara în raport.

import { dayDiff } from './cdep-text';
import { formatDateRo } from './format';
import { spanRo } from './uitate';

export type ActionKind = 'agenda' | 'blocat' | 'amendamente' | 'raport' | 'plen';

/** O ședință a unei comisii care face raportul, din ordinea de zi a Camerei. */
export interface ActionMeeting {
  zi: string;
  ora: string | null;
  idc: number;
  comisie: string;
}

export interface ActionInput {
  numar: string;
  titlu: string;
  stage: string;
  hasReport: boolean;
  termenAmendamente: string | null;
  termenRaport: string | null;
  /** Ziua în care proiectul a fost trimis comisiilor pentru raport (ISO), din fișă. */
  sentForReport: string | null;
  /** Ultimul pas procedural, când proiectul stă de peste șase luni (src/lib/uitate.ts, stillness). */
  stillSince: string | null;
  /** Ședințele viitoare ale comisiilor care fac raportul. */
  meetings: ActionMeeting[];
  /** Propunerea de amendament a modelelor AI, când există. */
  proposal: { articleRef: string; proposalContent: string; argumentation: string } | null;
  /** Greșeli de trimitere verificate pe PDF: nota (în română) și PDF-ul deschis la pagină. */
  findings: { note: string; pdf: string | null }[];
  /** Prevederi schimbate și de alte proiecte: nota și celelalte proiecte. */
  conflicts: { note: string; others: string[] }[];
  today: string;
}

export interface CameraAction {
  kind: ActionKind;
  subject: string;
  body: string;
  /**
   * La „blocat”: termenul de raport trecut și de cât timp („3 ani și 9 luni”), apoi ultimul pas din fișă și de cât timp
   * (ca rândul „niciun pas din …” din capul paginii). Oricare poate lipsi, nu amândouă.
   */
  overdue: { deadline: string | null; deadlineSpan: string | null; stillSince: string | null; stillSpan: string | null } | null;
  meeting: ActionMeeting | null;
}

// Ședințele mai îndepărtate nu schimbă încă ce ai de făcut: ordinea de zi se mai schimbă.
const MEETING_DAYS = 14;
// O lună după termenul pentru raport: întârzierile de câteva zile sunt obișnuite.
const LATE_DAYS = 30;

const SIGNATURE = 'Cu stimă,\n[Numele și prenumele]\n[Localitatea]';

/** Butonul din capul paginii și cel de sub mesaj; o comisie fără adresă de e-mail pe cdep.ro n-are cui să-i scrii. */
export const actionLabel = (kind: ActionKind, recipients: number) =>
  recipients === 0 ? 'Vezi ce poți face' : kind === 'blocat' ? `Cere raportul ${recipients > 1 ? 'comisiilor' : 'comisiei'}` : 'Scrie comisiei';

export function cameraAction(i: ActionInput): CameraAction {
  const meeting =
    i.meetings
      .filter((m) => m.zi >= i.today && dayDiff(m.zi, i.today) <= MEETING_DAYS)
      .sort((a, b) => a.zi.localeCompare(b.zi) || (a.ora ?? '').localeCompare(b.ora ?? ''))[0] ?? null;
  // La avize și în reexaminare lucrează tot comisia; doar cu raportul depus urmează plenul.
  const atCommittee = i.stage !== 'raport' && i.stage !== 'plen';
  const late = i.termenRaport !== null && dayDiff(i.termenRaport, i.today) < -LATE_DAYS;
  const kind: ActionKind =
    !atCommittee
      ? 'plen'
      : meeting
        ? 'agenda'
        : !i.hasReport && (late || i.stillSince)
          ? 'blocat'
          : i.termenAmendamente && dayDiff(i.termenAmendamente, i.today) >= 0
            ? 'amendamente'
            : 'raport';

  const overdue =
    kind !== 'blocat'
      ? null
      : {
          deadline: late ? i.termenRaport : null,
          deadlineSpan: late ? spanRo(i.termenRaport!, i.today) : null,
          stillSince: i.stillSince,
          stillSpan: i.stillSince ? spanRo(i.stillSince, i.today) : null,
        };

  const intro = `Vă scriu în legătură cu ${i.numar}, „${i.titlu}”.`;
  // Cu raportul depus, greșelile se mai pot corecta până la vot (amendamente în plen sau un raport suplimentar).
  const lint = lintParagraphs(i, kind === 'plen' ? 'înainte de vot' : 'în raport');
  let subject: string;
  let middle: string[];
  if (kind === 'blocat') {
    subject = `Raportul pentru ${i.numar}`;
    const sent = i.sentForReport ? `Proiectul v-a fost trimis pentru raport pe ${formatDateRo(i.sentForReport)}` : 'Proiectul v-a fost trimis pentru raport';
    const o = overdue!;
    const facts = o.deadline
      ? `${sent}, cu termen pe ${formatDateRo(o.deadline)}. Au trecut ${o.deadlineSpan} de la termen, iar raportul nu apare pe fișa proiectului.`
      : `${sent}. De la ${formatDateRo(o.stillSince!)}, adică de ${o.stillSpan}, pe fișa proiectului nu a mai apărut niciun pas.`;
    middle = [
      `${facts} Fără raport, proiectul nu poate ajunge la votul plenului.`,
      'Vă rog să puneți proiectul pe ordinea de zi a comisiei și să depuneți raportul, oricare ar fi propunerea dumneavoastră: adoptare, cu sau fără amendamente, ori respingere.',
      '[Pe scurt, de ce contează pentru mine.]',
      ...lint,
    ];
  } else {
    subject = kind === 'agenda' ? `${i.numar}, pe ordinea de zi din ${formatDateRo(meeting!.zi)}` : `Propunere de modificare: ${i.numar}`;
    const p = i.proposal;
    middle = [
      ...(kind === 'agenda' ? [`Proiectul este pe ordinea de zi a comisiei din ${formatDateRo(meeting!.zi)}.`] : []),
      p?.proposalContent
        ? `Vă propun următoarea modificare:\nArticolul: ${p.articleRef}\nTextul propus: ${p.proposalContent}\nMotivarea: ${p.argumentation}`
        : 'Vă propun următoarea modificare:\nArticolul: …\nTextul propus: …\nMotivarea: …',
      kind === 'agenda'
        ? 'Vă rog să o luați în considerare la ședință.'
        : kind === 'plen'
          ? 'Vă rog să o aveți în vedere până la votul din plen.'
          : 'Vă rog să o luați în considerare la întocmirea raportului.',
      ...lint,
    ];
  }
  const body = ['Stimate doamne și domni membri ai comisiei,', intro, ...middle, SIGNATURE].join('\n\n');
  return { kind, subject, body, overdue, meeting: kind === 'agenda' ? meeting : null };
}

/** Greșelile verificate, ca listă în mesaj, cu rugămintea de a le corecta (`when`: „în raport” sau „înainte de vot”). */
function lintParagraphs(i: Pick<ActionInput, 'findings' | 'conflicts'>, when: string): string[] {
  const out: string[] = [];
  const n = i.findings.length;
  if (n) {
    const lines = i.findings.map((f) => `– ${f.note}${f.pdf ? ` Pagina din PDF: ${f.pdf}` : ''}`).join('\n');
    out.push(
      `Am observat și ${n === 1 ? 'o greșeală de trimitere' : `${n} greșeli de trimitere`} în textul proiectului, ${n === 1 ? 'verificată' : 'verificate'} pe documentul oficial:\n${lines}\nVă rog să ${n === 1 ? 'o' : 'le'} corectați ${when}.`,
    );
  }
  if (i.conflicts.length) {
    const lines = i.conflicts
      .map((c) => `– ${c.note}${c.others.length ? ` ${c.others.length === 1 ? 'Celălalt proiect' : 'Celelalte proiecte'}: ${c.others.join(', ')}.` : ''}`)
      .join('\n');
    out.push(
      `${i.conflicts.length === 1 ? 'Aceeași prevedere e schimbată' : 'Aceleași prevederi sunt schimbate'} și de alte proiecte aflate în Parlament:\n${lines}\nVă rog să corelați textele ${when}.`,
    );
  }
  return out;
}
