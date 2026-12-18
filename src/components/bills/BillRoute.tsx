import { ChevronDown, ExternalLink } from 'lucide-react';
import type { EnrichedBill } from '@/lib/types';
import { formatDateRo, formatDeadline } from '@/lib/format';
import { trackAttrs } from '@/lib/analytics';
import { panel } from '@/components/ui';
import type { Stillness } from '@/lib/uitate';
import { StuckBand } from '@/components/camera/StuckNote';
import Linked from '@/components/links/Linked';

type State = 'done' | 'now' | 'next';
// `short`: numele din bara de drum când cardul e îngust (pe telefon, șase pași au cam 50 px fiecare). Cratima moale
// (\u00ad) lasă cuvântul lung să se rupă pe două rânduri, cu cratimă, doar dacă nu încape.
export type RouteStep = { label: string; detail: string; short?: string };

// „07-10-2026” (istoricul Senatului) → „2026-10-07”.
const isoFromSenat = (d?: string) => (d ? d.split('-').reverse().join('-') : null);

/**
 * „Unde e acum” la un proiect de la Senat: drumul pe un rând (`RouteBar`), etapa de acum, ce urmează și, strâns sub „Tot
 * drumul proiectului” (#traseu), pașii cu detalii de la depunere la Monitorul Oficial. Toate proiectele din consultarea Senatului au Senatul ca primă cameră, deci Camera
 * Deputaților decide la final. Etapa vine din termenul consultării și din stadiul oficial al Senatului; nu inventăm date
 * viitoare. Ajuns la Cameră și fără niciun pas acolo de peste șase luni (`still`, din fișa Camerei), primește aceeași bandă
 * ca pagina proiectului de la Cameră. Stă alături de „Ce s-a mai întâmplat”, deci marginea de sus o pune pagina.
 */
export default function BillRoute({ bill, still = null, className = '' }: { bill: EnrichedBill; still?: Stillness | null; className?: string }) {
  const open = bill.daysRemaining >= 0;
  const registered = isoFromSenat(bill.timeline.find((t) => /Înregistrat la Senat/i.test(t.action))?.date);
  const senateDone = /adoptat|respins|trimis la camer/i.test(bill.stage);
  const now = open ? 1 : senateDone ? 4 : 2;
  const decisional = bill.camera?.cameraDecizionala ?? 'Camera Deputaților';
  const fromDeputies = bill.camera?.tip === 'BP';

  const consultation = open
    ? `până pe ${formatDeadline(bill.consultationDeadline)}`
    : bill.leftListAt && bill.announcedDeadline
      ? `închisă pe ${formatDateRo(bill.leftListAt)}, înainte de termen`
      : `încheiată pe ${formatDeadline(bill.consultationDeadline)}`;
  const steps: RouteStep[] = [
    {
      label: 'Depus',
      detail: fromDeputies
        ? `de deputați, la Cameră pe ${formatDateRo(bill.camera!.inregistrat)}, apoi la Senat${registered ? ` pe ${formatDateRo(registered)}` : ''}`
        : registered
          ? `la Senat, pe ${formatDateRo(registered)}`
          : 'la Senat',
    },
    { label: 'Consultare publică', short: 'Consul\u00adtare', detail: consultation },
    { label: 'Comisiile Senatului', short: 'Comisii', detail: 'avize și raport' },
    { label: 'Votul Senatului', short: 'Vot Senat', detail: 'prima cameră' },
    {
      label: decisional,
      short: /camer/i.test(decisional) ? 'Camera' : 'Senat',
      detail: bill.camera && !fromDeputies ? `${bill.camera.numar}: ${bill.camera.stadiu}` : 'decide la final',
    },
    { label: 'Promulgare', short: 'Promul\u00adgare', detail: 'și Monitorul Oficial' },
  ];
  const here =
    now === 1
      ? { title: 'În consultare publică', detail: `Oricine poate trimite o opinie ${consultation}.`, next: 'Avizele și raportul comisiilor, apoi votul Senatului.' }
      : now === 2
        ? { title: 'La comisiile Senatului', detail: `Consultarea publică s-a ${consultation.replace(/^(închisă|încheiată)/, (w) => (w === 'închisă' ? 'închis' : 'încheiat'))}.`, next: 'Raportul comisiei, apoi votul Senatului.' }
        : {
            title: `La ${decisional}`,
            detail: bill.camera && !fromDeputies ? `${bill.camera.numar}: ${bill.camera.stadiu}` : `Senatul a votat primul; ${decisional} decide la final.`,
            next: null,
          };

  return (
    <section aria-labelledby="unde-e-acum" className={`${panel} p-6 ${className}`}>
      <p id="unde-e-acum" className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
        Unde e acum
      </p>
      <RouteBar steps={steps} now={now} />
      <h2 className="mt-5 text-lg font-semibold leading-7 text-ink">{here.title}</h2>
      <p className="mt-0.5 text-sm leading-6 text-muted">
        <Linked text={here.detail} slug={bill.slug} />
      </p>
      {here.next && (
        <p className="mt-3 text-[15px] leading-6 text-body">
          <span className="font-semibold text-ink">Urmează: </span>
          {here.next}
        </p>
      )}
      {still && <StuckBand still={still} />}
      <details id="traseu" className="group mt-3 scroll-mt-20 border-t border-line pt-1">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-semibold text-link [&::-webkit-details-marker]:hidden">
          Tot drumul proiectului
          <ChevronDown className="chevron h-4 w-4 shrink-0 text-muted" aria-hidden />
        </summary>
        <RouteSteps steps={steps} now={now} slug={bill.slug} />
        <p className="mt-4 text-sm leading-6 text-body">
          Senatul votează primul, iar {decisional} decide la final.
          {fromDeputies && ' Propunerea vine de la deputați, care au depus-o la Cameră și au trimis-o întâi la Senat.'}
          {bill.camera && (
            <>
              {' '}
              <a
                href={bill.camera.url}
                target="_blank"
                rel="noopener noreferrer"
                {...trackAttrs('official_source_open', { bill_id: bill.id, source: 'cdep_sheet' })}
                className="font-semibold text-link underline underline-offset-4"
              >
                Fișa de la Camera Deputaților ({bill.camera.numar})
                {/* Inline, nu flex: pe telefon linkul se rupe pe două rânduri, iar iconița rămâne lângă ultimul cuvânt. */}
                <ExternalLink className="ml-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden />
                <span className="sr-only">(se deschide într-o filă nouă)</span>
              </a>
            </>
          )}
        </p>
      </details>
      <p className="mt-2 text-xs leading-5 text-muted">
        Stadiul oficial la Senat: <Linked text={bill.stage} slug={bill.slug} />
      </p>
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
              <span className="@md:hidden">{s.short ?? s.label}</span>
              <span className="hidden @md:inline">{s.label}</span>
              <span className="sr-only">{state(i) === 'done' ? ' (trecut)' : state(i) === 'now' ? ' (etapa de acum)' : ' (urmează)'}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
