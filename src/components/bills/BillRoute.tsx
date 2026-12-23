import { ExternalLink } from 'lucide-react';
import type { EnrichedBill } from '@/lib/types';
import type { AgendaAppearance } from '@/lib/agenda';
import { isoDate } from '@/lib/bill-ids';
import { billRoute, chamberVotes, type RouteStep } from '@/lib/bill-route';
import { addDays, formatDateRo, formatDeadline } from '@/lib/format';
import { getSenateBillStage, type SenateBillStage } from '@/lib/open-data';
import { senateNow } from '@/lib/unde-e-acum';
import type { Stillness } from '@/lib/uitate';
import { trackAttrs } from '@/lib/analytics';
import BillStatusCard from '@/components/camera/BillStatusCard';
import OpenUntil from '@/components/camera/OpenUntil';
import Linked from '@/components/links/Linked';

type State = 'done' | 'now' | 'next';

/**
 * „Unde e acum” pe pagina de la Senat: cardul de pe paginile Camerei (BillStatusCard), cu drumul pe un rând sus și pașii cu
 * detalii sub „Tot drumul proiectului” (#traseu). Stadiul (`view`) vine de la getSenateBillStage, același ca în datele
 * deschise: din fișa Camerei când proiectul a ajuns acolo, altfel din stadiul scris de Senat; pașii, din billRoute. Pagina e
 * construită o dată pe zi: cât consultarea e deschisă, are și cardul de după termen, iar browserul îl alege pe cel de azi.
 */
export default async function BillRoute(props: { bill: EnrichedBill; view: SenateBillStage; still: Stillness | null; agenda: AgendaAppearance[]; builtOn: string }) {
  const { bill, view } = props;
  const deadline = isoDate(bill.consultationDeadline);
  if (view.stage.window.status !== 'open' || view.stage.current_chamber !== 'senat' || !deadline) return <RouteCard {...props} />;
  return (
    <OpenUntil
      deadline={bill.consultationDeadline}
      days={bill.daysRemaining}
      open={<RouteCard {...props} />}
      closed={<RouteCard {...props} view={await getSenateBillStage(bill, addDays(deadline, 1))} />}
    />
  );
}

function RouteCard({ bill, view, still, agenda, builtOn }: { bill: EnrichedBill; view: SenateBillStage; still: Stillness | null; agenda: AgendaAppearance[]; builtOn: string }) {
  const { stage, chamber } = view;
  const registered = isoDate(bill.timeline.find((t) => /Înregistrat la Senat/i.test(t.action))?.date);
  // Propunerea unui deputat trimisă întâi la Senat (BP…): fișa ei de la Cameră e de dinaintea votului Senatului.
  const bp = bill.camera?.tip === 'BP' ? bill.camera : null;
  // Camera, sesizată întâi, l-a dat înapoi Senatului (B548/2026): fișa Senatului scrie încă „prima cameră: Camera”.
  const returned = chamber?.status.key === 'predat_senat';
  const first = /camer/i.test(bill.firstChamber ?? '') && !returned ? 'camera' : 'senat';
  const report = stage.deadlines.find((d) => d.type === 'committee_report')?.date;
  const consultation =
    stage.phase === 'public_consultation'
      ? `până pe ${formatDeadline(bill.consultationDeadline)}`
      : bill.leftListAt && bill.announcedDeadline
        ? `închisă pe ${formatDateRo(bill.leftListAt)}, înainte de termen`
        : `încheiată pe ${formatDeadline(bill.consultationDeadline)}`;
  const route = billRoute({
    stage,
    first,
    // Pașii pe rând sunt ai camerei unde se lucrează: Senatul, apoi, odată ajuns acolo, Camera.
    open: (chamber && !returned) || first === 'camera' ? 'camera' : 'senat',
    filed: bp
      ? `de deputați, la Cameră pe ${formatDateRo(bp.inregistrat)}, apoi la Senat${registered ? ` pe ${formatDateRo(registered)}` : ''}`
      : `la Senat${registered ? `, pe ${formatDateRo(registered)}` : ''}`,
    consultation,
    committees: (chamber && !returned ? chamber.status.hasReport : ['report', 'plenary', 'sent_to_other_chamber'].includes(stage.phase))
      ? 'raport depus'
      : report
        ? `raport până pe ${formatDateRo(report)}`
        : 'avize și raport',
    votes: { ...chamberVotes(bill.timeline), ...(chamber && chamberVotes(chamber.bill.fisa.timeline.map((t) => ({ date: t.data, action: t.actiune })))) },
    returned: chamber?.status.returned,
    law: stage.phase === 'law' ? stage.status : null,
  });
  const sheet = chamber ? { numar: chamber.row.numar, url: chamber.row.url } : bp;
  // La Cameră, stadiul și termenele sunt cele din fișa ei. Devenit lege, spunem doar legea și Monitorul Oficial.
  const atChamber = stage.phase === 'law' || (returned && stage.stage_source === 'senat.ro') ? null : chamber;

  return (
    <BillStatusCard
      status={atChamber?.status ?? senateNow(bill, stage, chamber?.status.detail)}
      readAt={atChamber?.bill.cititLa}
      builtOn={builtOn}
      still={still}
      slug={bill.slug}
      agenda={agenda}
      bar={route && <RouteBar steps={route.steps} now={route.now} />}
      route={
        route && (
          <>
            <RouteSteps steps={route.steps} now={route.now} slug={bill.slug} />
            {(stage.in_debate || bp) && (
              <p className="mt-4 text-sm leading-6 text-body">
                {stage.in_debate &&
                  (first === 'camera'
                    ? 'Camera Deputaților votează prima, iar Senatul decide la final.'
                    : `Senatul ${stage.current_chamber === 'camera' ? 'a votat' : 'votează'} primul, iar Camera Deputaților decide la final.`)}
                {bp && ' Propunerea vine de la deputați, care au depus-o la Cameră și au trimis-o întâi la Senat.'}
              </p>
            )}
          </>
        )
      }
      source={
        <>
          Stadiul oficial la Senat: <Linked text={bill.stage} slug={bill.slug} />
          {sheet && (
            <>
              {' · '}
              <a
                href={sheet.url}
                target="_blank"
                rel="noopener noreferrer"
                {...trackAttrs('official_source_open', { bill_id: bill.id, source: 'cdep_sheet' })}
                className="font-semibold text-link underline underline-offset-4"
              >
                Fișa de la Camera Deputaților ({sheet.numar})
                {/* Inline, nu flex: pe telefon linkul se rupe pe două rânduri, iar iconița rămâne lângă ultimul cuvânt. */}
                <ExternalLink className="ml-1 inline h-3 w-3 align-[-1px]" aria-hidden />
                <span className="sr-only">(se deschide într-o filă nouă)</span>
              </a>
            </>
          )}
        </>
      }
    />
  );
}

// Numele pașilor când cardul e îngust (pe telefon, șase pași au cam 50 px fiecare). Cratima moale (\u00ad) lasă cuvântul
// lung să se rupă pe două rânduri, cu cratimă, doar dacă nu încape.
const SHORT: Record<string, string> = {
  'Consultare publică': 'Consul\u00adtare',
  'Comisiile Senatului': 'Comisii',
  'Votul Senatului': 'Vot Senat',
  'Comisiile Camerei': 'Comisii',
  'Plenul Camerei': 'Plen',
  Senatul: 'Senat',
  'Camera Deputaților': 'Camera',
  'Votat de Parlament': 'Votat',
  'Întors la Parlament': 'Întors',
  Promulgare: 'Promul\u00adgare',
};

/**
 * Pașii drumului: cei de dinainte de `now` sunt trecuți, `now` e etapa de acum, restul urmează. Numerele de proiect și
 * actele din detalii („PL-x 530/2026: Lege nr. 180/2026”) duc la pagina lor, afară de proiectul `slug`.
 */
export function RouteSteps({ steps, now, slug = null }: { steps: RouteStep[]; now: number; slug?: string | null }) {
  const state = (i: number): State => (i < now ? 'done' : i === now ? 'now' : 'next');
  return (
    // Orizontal doar când containerul are cel puțin 48rem: în cardul „Unde e acum”, pe jumătate de rând, pașii stau unul
    // sub altul, ca pe telefon.
    <div className="@container">
    <ol className={`mt-5 grid gap-0 @3xl:gap-3 ${steps.length === 5 ? '@3xl:grid-cols-5' : '@3xl:grid-cols-6'}`}>
      {steps.map((s, i) => (
        <li key={s.label} className="relative flex gap-3 pb-5 last:pb-0 @3xl:flex-col @3xl:gap-2 @3xl:pb-0">
          {/* Linia dintre pași: verticală într-un container îngust, orizontală într-unul lat. */}
          {i < steps.length - 1 && (
            <span
              aria-hidden
              className={`absolute left-[7px] top-5 h-[calc(100%-1.25rem)] w-0.5 @3xl:left-5 @3xl:top-[7px] @3xl:h-0.5 @3xl:w-[calc(100%-0.5rem)] ${
                state(i) === 'done' ? 'bg-ink' : 'bg-line'
              }`}
            />
          )}
          <span
            aria-hidden
            className={`relative z-[1] mt-0.5 h-4 w-4 shrink-0 rounded-full border-2 ${
              state(i) === 'done' ? 'border-ink bg-ink' : state(i) === 'now' ? 'border-brand bg-surface ring-4 ring-brand/20' : 'border-line-strong bg-surface'
            }`}
          />
          <div className="min-w-0">
            <p className={`text-sm font-semibold ${state(i) === 'next' ? 'text-muted' : 'text-ink'}`}>
              {s.label}
              {state(i) === 'now' && <span className="ml-2 rounded-md bg-brand px-1.5 py-0.5 text-[11px] font-semibold text-on-brand">Acum</span>}
              <span className="sr-only">{state(i) === 'done' ? ' (trecut)' : state(i) === 'now' ? ' (etapa de acum)' : ' (urmează)'}</span>
            </p>
            <p className="mt-0.5 text-[13px] leading-5 text-muted">
              <Linked text={s.detail} slug={slug} />
            </p>
          </div>
        </li>
      ))}
    </ol>
    </div>
  );
}

/**
 * Drumul pe un singur rând, mereu orizontal (și pe telefon): un punct pe etapă, cele trecute pline, cea de acum cu inel,
 * etichetele scurte sub puncte. Detaliile fiecărui pas rămân în `RouteSteps`, sub „Tot drumul proiectului”.
 */
export function RouteBar({ steps, now }: { steps: RouteStep[]; now: number }) {
  const state = (i: number): State => (i < now ? 'done' : i === now ? 'now' : 'next');
  return (
    <div className="@container">
      <ol className="mt-4 grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label="Drumul proiectului">
        {steps.map((s, i) => (
          <li key={s.label} className="relative flex flex-col items-center text-center" aria-current={state(i) === 'now' ? 'step' : undefined}>
            {i > 0 && <span aria-hidden className={`absolute right-1/2 top-[7px] h-0.5 w-full ${i <= now ? 'bg-ink' : 'bg-line'}`} />}
            <span
              aria-hidden
              className={`relative z-[1] h-4 w-4 rounded-full border-2 ${
                state(i) === 'done' ? 'border-ink bg-ink' : state(i) === 'now' ? 'border-brand bg-surface ring-4 ring-brand/20' : 'border-line-strong bg-surface'
              }`}
            />
            <span className={`mt-2 px-0.5 text-xs leading-4 ${state(i) === 'now' ? 'font-semibold text-ink' : state(i) === 'done' ? 'text-body' : 'text-muted'}`}>
              <span className="@md:hidden">{SHORT[s.label] ?? s.label}</span>
              <span className="hidden @md:inline">{s.label}</span>
              <span className="sr-only">{state(i) === 'done' ? ' (trecut)' : state(i) === 'now' ? ' (etapa de acum)' : ' (urmează)'}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
