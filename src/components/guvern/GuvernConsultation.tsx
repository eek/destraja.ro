import { ExternalLink, Mail, Megaphone } from 'lucide-react';
import type { GuvernProject } from '@/lib/guvern';
import type { SenatFormKit } from '@/lib/types';
import { officialTitle, roDeadline } from '@/lib/guvern-shared';
import { formatDateRo } from '@/lib/format';
import { dayDiff } from '@/lib/cdep-text';
import { trackAttrs } from '@/lib/analytics';
import OpenUntil from '@/components/camera/OpenUntil';
import LiveDeadline from '@/components/bills/LiveDeadline';
import CopyOnBand from './CopyOnBand';
import { workdayAfter } from '../../../scripts/lib/guvern-termen.mjs';

const mailto = (to: string, subject: string, body: string) => `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
const weekday = (iso: string) => new Intl.DateTimeFormat('ro-RO', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
const host = (url: string) => new URL(url).host.replace(/^www\./, '');
// Butonul deschis pe banda închisă. Nu pornim de la btnPrimary: culoarea textului lui (text-on-brand) vine în CSS după
// text-band și ar câștiga, deci textul ar ieși deschis pe fond deschis.
const bandBtn =
  'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-on-band px-5 text-[15px] font-semibold text-band transition-opacity hover:opacity-90 sm:w-auto';

/**
 * Consultarea publică de la minister: până când și unde trimiți propuneri (e-mailul ministerului, cu titlul proiectului
 * ca subiect), pagina proiectului și, dacă există analiza, o propunere a modelelor de la care poți porni. După termen,
 * o notă scurtă; între build-uri, browserul trece singur la ea (OpenUntil). Un proiect publicat nu ajunge aici (GuvernPublicat).
 */
export default function GuvernConsultation({ p, proposal, builtOn }: { p: GuvernProject; proposal: SenatFormKit | null; builtOn: string }) {
  const days = dayDiff(p.termen, builtOn);
  const subject = `Propuneri: ${p.titlu}`;
  const intro = `Bună ziua,\n\nVă transmit următoarele propuneri privind proiectul „${officialTitle(p.titlu)}”, publicat pe site-ul ministerului pe ${formatDateRo(p.publicat)}:\n\n`;
  const outro = '\n\nCu stimă,\n';
  const draft =
    proposal?.proposalContent &&
    [
      proposal.articleRef && `Articolul vizat: ${proposal.articleRef}`,
      `Propunerea: ${proposal.proposalContent}`,
      proposal.argumentation && `Argumentarea: ${proposal.argumentation}`,
      proposal.otherComments && `Alte observații: ${proposal.otherComments}`,
    ]
      .filter(Boolean)
      .join('\n\n');

  // Termenul căzut într-o zi liberă: regula din Codul civil, fără să promitem că ministerul o aplică.
  const next = workdayAfter(p.termen);
  const until = next && `${weekday(next)}, ${formatDateRo(next)}`;

  const closed = (
    <p className="mt-6 flex items-start gap-2 rounded-2xl border border-line bg-surface px-5 py-4 text-[15px] leading-7 text-body">
      <Megaphone className="mt-1 h-4 w-4 shrink-0 text-muted" aria-hidden />
      Consultarea publică de la {p.institutie} s-a încheiat pe {formatDateRo(p.termen)}.
      {next && builtOn <= next && ` A fost o zi nelucrătoare, iar după Codul civil (art. 2.554) termenul ar trebui să țină până la sfârșitul zilei de ${until}. Dacă trimiți acum, amintește de articol.`}
    </p>
  );
  if (days < 0) return closed;

  const open = (
    <section id="consultare" aria-labelledby="consultare-titlu" className="mt-6 scroll-mt-20 rounded-2xl bg-band p-6 text-on-band sm:p-8">
      <p className="inline-flex items-center gap-2 text-sm font-semibold text-on-band-muted">
        <Megaphone className="h-4 w-4" aria-hidden />
        Consultare publică la {p.institutie}
      </p>
      <h2 id="consultare-titlu" className="font-display mt-2 text-2xl font-semibold text-on-band sm:text-[1.75rem]">
        Trimite propuneri până pe {formatDateRo(p.termen)}
      </h2>
      <p className="mt-3 max-w-[64ch] text-[15.5px] leading-7 text-on-band-muted">
        Oricine poate trimite propuneri sau observații la text{p.email ? ', pe e-mail' : '. Pagina proiectului nu dă o adresă pentru ele; întreabă la minister unde le trimiți'}.
      </p>
      {next && (
        <p className="mt-3 max-w-[64ch] text-[15.5px] leading-7 text-on-band-muted">
          Termenul cade într-o zi nelucrătoare. După{' '}
          <a href="/acte/cod-civil-2009/text?pagina=6#art-2554" className="font-semibold text-on-band underline underline-offset-4 hover:decoration-2">
            Codul civil
          </a>
          , art. 2.554, ar trebui să țină până la sfârșitul zilei de {until}. Nu știm dacă ministerul aplică regula, așa că cel mai sigur e să trimiți până pe{' '}
          {formatDateRo(p.termen)}.
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        {p.email ? (
          <a
            href={mailto(p.email, subject, `${intro}1. ${outro}`)}
            {...trackAttrs('bill_action_email', { bill_id: p.slug, target: 'minister' })}
            className={bandBtn}
          >
            <Mail className="h-4 w-4" aria-hidden />
            Scrie ministerului
          </a>
        ) : (
          <a
            href={p.pagina}
            target="_blank"
            rel="noopener noreferrer"
            {...trackAttrs('official_source_open', { bill_id: p.slug, source: 'minister_page' })}
            className={bandBtn}
          >
            Pagina proiectului pe {host(p.pagina)}
            <ExternalLink className="h-4 w-4" aria-hidden />
            <span className="sr-only">(se deschide într-o filă nouă)</span>
          </a>
        )}
        {p.email && <CopyOnBand text={p.email} label="Copiază adresa" billId={p.slug} target="minister" />}
        <span className="text-sm text-on-band [&_*]:text-on-band">
          <LiveDeadline deadline={roDeadline(p.termen)} days={days} withDate={false} />
        </span>
      </div>
      {p.email && (
        <p className="mt-4 text-sm leading-6 text-on-band-muted">
          Adresa: <span className="select-all font-semibold break-all text-on-band">{p.email}</span>. Proiectul și documentele, pe{' '}
          <a
            href={p.pagina}
            target="_blank"
            rel="noopener noreferrer"
            {...trackAttrs('official_source_open', { bill_id: p.slug, source: 'minister_page' })}
            className="font-semibold text-on-band underline underline-offset-4 hover:decoration-2"
          >
            pagina ministerului
            <span className="sr-only"> (se deschide într-o filă nouă)</span>
          </a>
          .
        </p>
      )}
      {draft && p.email && (
        <details className="group mt-5 rounded-xl bg-on-band/10 px-4 py-3">
          <summary className="cursor-pointer text-[15px] font-semibold text-on-band">O propunere de la care poți porni</summary>
          <p className="mt-2 text-sm leading-6 text-on-band-muted">Scrisă de modelele care au citit proiectul. Citește-o și schimb-o cum crezi: pleacă în numele tău.</p>
          <p className="mt-3 max-w-[78ch] whitespace-pre-line text-[14.5px] leading-6 text-on-band">{draft}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
            <a
              href={mailto(p.email, subject, `${intro}${draft}${outro}`)}
              {...trackAttrs('bill_action_email', { bill_id: p.slug, target: 'minister_draft' })}
              className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-on-band underline underline-offset-4 hover:decoration-2"
            >
              <Mail className="h-4 w-4" aria-hidden />
              Scrie e-mailul pornind de la ea
            </a>
            <CopyOnBand text={`${subject}\n\n${intro}${draft}${outro}`} label="Copiază textul" billId={p.slug} target="minister_draft" />
          </div>
        </details>
      )}
      <p className="mt-4 text-xs leading-5 text-on-band-muted">
        {p.termenEstimat ? 'Pagina ministerului nu spune termenul; am socotit minimul legal de 10 zile de la publicare.' : `Termenul, de pe pagina ministerului: „${p.termenRegula}”`}
        {p.termenPrudent && ' Nu spune dacă numără și ziua publicării, așa că am luat ziua mai apropiată, ca propunerea ta să nu ajungă prea târziu.'} Ce trimiți ajunge la
        minister, nu la noi.
      </p>
    </section>
  );
  return <OpenUntil deadline={roDeadline(p.termen)} days={days} open={open} closed={closed} />;
}
