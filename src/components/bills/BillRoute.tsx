import { ExternalLink } from 'lucide-react';
import type { EnrichedBill } from '@/lib/types';
import { isoDate } from '@/lib/bill-ids';
import { billRoute, chamberVotes, type RouteStep } from '@/lib/bill-route';
import { addDays, formatDateRo, formatDeadline, todayISO } from '@/lib/format';
import { getSenateBillStage, type SenateBillStage } from '@/lib/open-data';
import { publishedLaw } from '@/lib/open-data-stage';
import { trackAttrs } from '@/lib/analytics';
import { panel } from '@/components/ui';
import ChamberNow from '@/components/camera/ChamberNow';
import OpenUntil from '@/components/camera/OpenUntil';
import Linked from '@/components/links/Linked';

type State = 'done' | 'now' | 'next';

/**
 * Unde e proiectul pe drumul lui prin Parlament, pe pagina de la Senat. Stadiul vine de la getSenateBillStage (același ca în
 * datele deschise): din fișa Camerei când proiectul a ajuns acolo, altfel din stadiul scris de Senat; pașii, din billRoute.
 * Nu inventăm date viitoare. Pagina e construită o dată pe zi: cât consultarea e deschisă, HTML-ul are și drumul de după
 * termen, iar browserul îl alege pe cel de azi. Ajuns la Cameră, proiectul are aici și ce se întâmplă acolo (ChamberNow).
 */
export default async function BillRoute({ bill }: { bill: EnrichedBill }) {
  const today = todayISO();
  const now = await getSenateBillStage(bill, today);
  const deadline = isoDate(bill.consultationDeadline);
  if (now.stage.window.status === 'open' && now.stage.current_chamber === 'senat' && deadline) {
    const after = await getSenateBillStage(bill, addDays(deadline, 1));
    return (
      <OpenUntil
        deadline={bill.consultationDeadline}
        days={bill.daysRemaining}
        open={<RouteCard bill={bill} view={now} />}
        closed={<RouteCard bill={bill} view={after} />}
      />
    );
  }
  return (
    <>
      <RouteCard bill={bill} view={now} />
      <ChamberNow bill={bill} view={now} builtOn={today} />
    </>
  );
}

function RouteCard({ bill, view }: { bill: EnrichedBill; view: SenateBillStage }) {
  const { stage, chamber } = view;
  const registered = isoDate(bill.timeline.find((t) => /Înregistrat la Senat/i.test(t.action))?.date);
  // Propunerea unui deputat trimisă întâi la Senat (BP…): fișa ei de la Cameră e de dinaintea votului Senatului.
  const bp = bill.camera?.tip === 'BP' ? bill.camera : null;
  const first = /camer/i.test(bill.firstChamber ?? '') ? 'camera' : 'senat';
  const law = publishedLaw(bill.stage);
  const report = stage.deadlines.find((d) => d.type === 'committee_report')?.date;
  const route = billRoute({
    stage,
    first,
    // Pașii pe rând sunt ai camerei unde se lucrează: Senatul, apoi, odată ajuns acolo, Camera.
    open: chamber || first === 'camera' ? 'camera' : 'senat',
    filed: bp
      ? `de deputați, la Cameră pe ${formatDateRo(bp.inregistrat)}, apoi la Senat${registered ? ` pe ${formatDateRo(registered)}` : ''}`
      : `la Senat${registered ? `, pe ${formatDateRo(registered)}` : ''}`,
    consultation:
      stage.phase === 'public_consultation'
        ? `până pe ${formatDeadline(bill.consultationDeadline)}`
        : bill.leftListAt && bill.announcedDeadline
          ? `închisă pe ${formatDateRo(bill.leftListAt)}, înainte de termen`
          : `încheiată pe ${formatDeadline(bill.consultationDeadline)}`,
    committees: (chamber ? chamber.status.hasReport : ['report', 'plenary', 'sent_to_other_chamber'].includes(stage.phase))
      ? 'raport depus'
      : report
        ? `raport până pe ${formatDateRo(report)}`
        : 'avize și raport',
    votes: { ...chamberVotes(bill.timeline), ...(chamber && chamberVotes(chamber.bill.fisa.timeline.map((t) => ({ date: t.data, action: t.actiune })))) },
    returned: chamber?.status.returned,
    law: stage.phase === 'law' ? stage.status : null,
  });
  // Ce nu încape în pași: Monitorul Oficial al legii, ziua retragerii, ultimul pas de la Cameră.
  const withdrawn = stage.phase === 'withdrawn' ? isoDate(bill.timeline.findLast((t) => /^retras/i.test(t.action))?.date) : null;
  const detail = law?.mo
    ? `Publicată în Monitorul Oficial nr. ${law.mo.number} din ${formatDateRo(law.mo.date)}.`
    : withdrawn
      ? `Pe ${formatDateRo(withdrawn)}.`
      : (chamber?.status.detail ?? null);
  const sheet = chamber ? { numar: chamber.row.numar, url: chamber.row.url } : bp;

  return (
    <section aria-labelledby="traseu" className={`${panel} mt-6 p-6 sm:p-8`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="traseu" className="text-lg font-semibold text-ink">
          Unde este proiectul
        </h2>
        <p className="text-sm text-muted">
          Stadiul oficial la Senat: <Linked text={bill.stage} slug={bill.slug} />
        </p>
      </div>
      <p className="mt-3 text-[17px] font-semibold leading-7 text-ink">
        <Linked text={stage.status} slug={bill.slug} />
      </p>
      {detail && (
        <p className="mt-0.5 text-[15px] leading-7 text-body">
          <Linked text={detail} slug={bill.slug} />
        </p>
      )}
      {route && <RouteSteps steps={route.steps} now={route.now} slug={bill.slug} />}
      {(stage.in_debate || sheet) && (
        <p className="mt-6 border-t border-line pt-4 text-sm leading-6 text-body">
          {stage.in_debate &&
            (first === 'camera'
              ? 'Camera Deputaților votează prima, iar Senatul decide la final.'
              : `Senatul ${stage.current_chamber === 'camera' ? 'a votat' : 'votează'} primul, iar Camera Deputaților decide la final.`)}
          {bp && ' Propunerea vine de la deputați, care au depus-o la Cameră și au trimis-o întâi la Senat.'}
          {sheet && (
            <>
              {' '}
              <a
                href={sheet.url}
                target="_blank"
                rel="noopener noreferrer"
                {...trackAttrs('official_source_open', { bill_id: bill.id, source: 'cdep_sheet' })}
                className="font-semibold text-link underline underline-offset-4"
              >
                Fișa de la Camera Deputaților ({sheet.numar})
                {/* Inline, nu flex: pe telefon linkul se rupe pe două rânduri, iar iconița rămâne lângă ultimul cuvânt. */}
                <ExternalLink className="ml-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden />
                <span className="sr-only">(se deschide într-o filă nouă)</span>
              </a>
            </>
          )}
        </p>
      )}
    </section>
  );
}

/**
 * Pașii drumului: cei de dinainte de `now` sunt trecuți, `now` e etapa de acum, restul urmează. Numerele de proiect și
 * actele din detalii („PL-x 530/2026: Lege nr. 180/2026”) duc la pagina lor, afară de proiectul `slug`.
 */
export function RouteSteps({ steps, now, slug = null }: { steps: RouteStep[]; now: number; slug?: string | null }) {
  const state = (i: number): State => (i < now ? 'done' : i === now ? 'now' : 'next');
  return (
    <ol className={`mt-5 grid gap-0 md:gap-3 ${steps.length === 5 ? 'md:grid-cols-5' : 'md:grid-cols-6'}`}>
      {steps.map((s, i) => (
        <li key={s.label} className="relative flex gap-3 pb-5 last:pb-0 md:flex-col md:gap-2 md:pb-0">
          {/* Linia dintre pași: verticală pe telefon, orizontală pe ecran lat. */}
          {i < steps.length - 1 && (
            <span
              aria-hidden
              className={`absolute left-[7px] top-5 h-[calc(100%-1.25rem)] w-0.5 md:left-5 md:top-[7px] md:h-0.5 md:w-[calc(100%-0.5rem)] ${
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
  );
}
