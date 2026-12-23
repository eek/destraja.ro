import { ArrowRight, ExternalLink, Megaphone } from 'lucide-react';
import type { ReactNode } from 'react';
import type { CdepSheet, Handover } from '@/lib/cdep';
import { dayDiff } from '@/lib/cdep-text';
import { SENATE_PORTAL } from '@/lib/open-data-stage';
import { countWord, formatDateRo } from '@/lib/format';
import { trackAttrs } from '@/lib/analytics';
import LiveDeadline from '@/components/bills/LiveDeadline';
import Link from '@/components/site/Link';
import OpenUntil from './OpenUntil';

/**
 * Consultarea publică de la Cameră: când Camera e prima sesizată, oricine poate trimite o propunere până la termen, printr-un
 * formular de pe cdep.ro. Deschisă, stă sus, cu butonul; încheiată, rămâne doar o notă cu câte propuneri s-au trimis.
 */
export default function Consultation({ c, builtOn, billId }: { c: NonNullable<CdepSheet['consultare']>; builtOn: string; billId: string }) {
  const days = dayDiff(c.termen, builtOn);
  const sent = ['Nu s-a trimis încă nicio propunere', 'S-a trimis până acum o propunere'][c.propuneri] ?? `S-au trimis până acum ${countWord(c.propuneri, 'propunere', 'propuneri')}`;
  const closed = (
    <p className="mt-6 flex items-start gap-2 rounded-2xl border border-line bg-surface px-5 py-4 text-[15px] leading-7 text-body">
      <Megaphone className="mt-1 h-4 w-4 shrink-0 text-muted" aria-hidden />
      Consultarea publică de la Cameră s-a încheiat pe {formatDateRo(c.termen)}, {['fără nicio propunere trimisă', 'cu o propunere trimisă'][c.propuneri] ?? `cu ${countWord(c.propuneri, 'propunere trimisă', 'propuneri trimise')}`}.
    </p>
  );
  if (days < 0) return closed;
  // Deschisă la build: dacă termenul trece până la build-ul următor, browserul trece la nota de încheiere.
  const open = (
    <Band
      where="la Camera Deputaților"
      title={`Poți trimite o propunere până pe ${formatDateRo(c.termen)}`}
      until={c.termen}
      days={days}
      button={
        c.formular && (
          <a href={c.formular} target="_blank" rel="noopener noreferrer" {...trackAttrs('official_source_open', { bill_id: billId, source: 'cdep_consultation_form' })} className={bandButton}>
            Trimite o propunere pe cdep.ro
            <ExternalLink className="h-4 w-4" aria-hidden />
            <span className="sr-only">(se deschide într-o filă nouă)</span>
          </a>
        )
      }
      foot="Formularul e pe site-ul Camerei Deputaților; ce scrii acolo ajunge la Cameră, nu la noi."
    >
      Camera e prima care dezbate proiectul, așa că oricine poate trimite o propunere sau o sugestie la text. {sent}.
    </Band>
  );
  return <OpenUntil deadline={c.termen.split('-').reverse().join('-')} days={days} open={open} closed={closed} />;
}

/**
 * Consultarea de la Senat (`until`: ultima zi), pe pagina de la Cameră a unui proiect pe care Camera i l-a dat Senatului: spre
 * pagina lui de la Senat, unde opinia e gata scrisă, sau, cât n-o avem, direct spre formularul Senatului.
 */
export function SenateConsultation({ senat, until, builtOn }: { senat: NonNullable<Handover['senat']>; until: string; builtOn: string }) {
  const days = dayDiff(until, builtOn);
  const open = (
    <Band
      where="la Senat"
      title={`Poți trimite o opinie până pe ${formatDateRo(until)}`}
      until={until}
      days={days}
      button={
        senat.path ? (
          <Link href={`${senat.path}#kit-actiune`} {...trackAttrs('bill_open', { bill_id: senat.id, source: 'camera_consultare_senat' })} className={bandButton}>
            Pregătește o opinie
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        ) : (
          <a href={SENATE_PORTAL} target="_blank" rel="noopener noreferrer" {...trackAttrs('senat_portal_open', { bill_id: senat.id })} className={bandButton}>
            Trimite opinia pe online.senat.ro
            <ExternalLink className="h-4 w-4" aria-hidden />
            <span className="sr-only">(se deschide într-o filă nouă)</span>
          </a>
        )
      }
      foot="Formularul e pe site-ul Senatului și cere cont; ce scrii acolo ajunge la Senat, nu la noi."
    >
      Camera i-a dat proiectul Senatului, care îl dezbate primul, cu numărul {senat.id}. Oricine poate trimite o opinie.
    </Band>
  );
  return <OpenUntil deadline={until.split('-').reverse().join('-')} days={days} open={open} closed={null} />;
}

// Fără btnPrimary: culoarea lui de text (text-on-brand) vine în CSS după text-band și câștigă, deci textul ieșea alb pe
// fondul deschis al butonului, adică invizibil în modul luminos (până pe 18 decembrie 2026).
const bandButton = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-on-band px-5 text-[15px] font-semibold text-band transition-opacity hover:opacity-90';

function Band({ where, title, until, days, button, foot, children }: { where: string; title: string; until: string; days: number; button: ReactNode; foot: string; children: ReactNode }) {
  return (
    <section id="consultare" aria-labelledby="consultare-titlu" className="mt-6 scroll-mt-20 rounded-2xl bg-band p-6 text-on-band sm:p-8">
      <p className="inline-flex items-center gap-2 text-sm font-semibold text-on-band-muted">
        <Megaphone className="h-4 w-4" aria-hidden />
        Consultare publică {where}
      </p>
      <h2 id="consultare-titlu" className="font-display mt-2 text-2xl font-semibold text-on-band sm:text-[1.75rem]">
        {title}
      </h2>
      <p className="mt-3 max-w-[64ch] text-[15.5px] leading-7 text-on-band-muted">{children}</p>
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        {button}
        <span className="text-sm text-on-band [&_*]:text-on-band">
          <LiveDeadline deadline={until.split('-').reverse().join('-')} days={days} withDate={false} />
        </span>
      </div>
      <p className="mt-4 text-xs leading-5 text-on-band-muted">{foot}</p>
    </section>
  );
}
