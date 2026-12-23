'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import Link from '@/components/site/Link';
import { ArrowDownRight, ArrowUp, ArrowUpRight, CalendarClock, ChevronDown, Clock, Info, Landmark, Megaphone, Search, Wrench, X } from 'lucide-react';
import type { CdepListItem } from '@/lib/cdep';
import type { RiskLevel } from '@/lib/types';
import { EMPTY, FIRST, SORTS, STEP, applyFilters, canAmend, fromQuery, hasCard, inScope, isAtChamber, isConsulting, join, toQuery, type CameraFilters, type LightRow, type Sort } from '@/lib/camera-list';
import { RISK } from '@/lib/risk';
import { STAGES, dayDiff, shortDate, stageLabel, type StageKey } from '@/lib/cdep-text';
import { countWord, initialRows, todayISO } from '@/lib/format';
import { useListAddress } from '@/lib/useListAddress';
import { trackAttrs } from '@/lib/analytics';
import { Container, EmptyState, SectionHead, btnSecondary, inputCls, linkCls } from '@/components/ui';
import { CHAMBER, LEVELS, OutsideLine, RiskWaffle, SectionHeading, StagePath, byLevel, monthLabel, shareWords } from './CameraOverview';
import { Timeline } from './CameraTimeline';
import RiskFilter, { chipCls } from '@/components/bills/RiskFilter';
import { many, nr } from '@/components/uitate/parts';
import CameraCard from './CameraCard';

const LIST = 'proiecte';
// Cardurile aduse o dată rămân cât e deschis site-ul: la Înapoi de pe un proiect, lista e întreagă de la început.
let loaded: CdepListItem[] | null = null;

function Section({ id, children }: { id: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-titlu`} className="deferred scroll-mt-20 border-t border-line py-14 lg:py-[88px]">
      <Container>{children}</Container>
    </section>
  );
}

/** Lista cu filtre și cifrele de sub ea. `rows` + `cards`: ce vine în pagină (src/lib/camera-list.ts); restul, la nevoie. */
export default function CameraExplorer({
  rows,
  cards,
  builtOn,
  year,
}: {
  rows: LightRow[];
  cards: CdepListItem[];
  builtOn: string;
  /** Anul listei de pe cdep.ro; proiectele cu `an` mai mic vin din anii trecuți și sunt încă în dezbatere. */
  year: number;
}) {
  const [today, setToday] = useState(builtOn);
  useEffect(() => setToday(todayISO()), []);
  const { filters, visible, update, more } = useListAddress({ id: LIST, empty: EMPTY, from: fromQuery, to: toQuery, first: FIRST, step: STEP });
  const { scope, stage, risk, drum, month, deadline, fixable: fixOnly, consulting: consultOnly, older: oldOnly, sort, q: query } = filters;
  const day = deadline === 'deschis' ? null : deadline;

  const [full, setFull] = useState(loaded);
  const [failed, setFailed] = useState(false);
  const loading = useRef(false);
  const load = useCallback(() => {
    if (loaded || loading.current) return;
    loading.current = true;
    setFailed(false);
    fetch('/camera/proiecte.json')
      .then((r) => (r.ok ? (r.json() as Promise<CdepListItem[]>) : Promise.reject(new Error(String(r.status)))))
      .then((list) => setFull((loaded = list)))
      .catch(() => setFailed(true))
      .finally(() => (loading.current = false));
  }, []);
  const items = useMemo(() => full ?? join(rows, cards), [full, rows, cards]);

  // „Acum” = proiectele aflate la Cameră, inclusiv cele înregistrate în anii trecuți; „toate” = tot ce s-a înregistrat în
  // anul listei. Distribuția, vitrina și cronologia descriu universul ales.
  const here = useMemo(() => items.filter(isAtChamber), [items]);
  const thisYear = useMemo(() => items.filter((p) => p.an === year), [items, year]);
  const universe = scope === 'acum' ? here : thisYear;
  const olderCount = useMemo(() => universe.filter((p) => p.an < year).length, [universe, year]);
  const counts = useMemo(() => byLevel(universe), [universe]);
  const rated = LEVELS.reduce((s, l) => s + counts[l], 0);
  const fixable = useMemo(() => universe.filter((p) => p.balance?.fix).length, [universe]);
  const inConsultation = useMemo(() => items.filter((p) => isConsulting(p, today) && inScope(p, scope, { year, consulting: true })).length, [items, today, scope, year]);
  const openCount = useMemo(() => universe.filter((p) => canAmend(p, today)).length, [universe, today]);
  const drums = useMemo(() => ({ mai_riscant: universe.filter((p) => p.textChange?.direction === 'mai_riscant').length, mai_putin_riscant: universe.filter((p) => p.textChange?.direction === 'mai_putin_riscant').length }), [universe]);
  const byModels = useMemo(() => ({ three: universe.filter((p) => p.risk?.models === 3).length, one: universe.filter((p) => p.risk?.models === 1).length }), [universe]);

  const list = useMemo(() => applyFilters(items, filters, { today, year }), [items, filters, today, year]);
  const shown = initialRows(list.length, visible);
  const page = list.slice(0, shown);
  // Cardurile care nu sunt în pagină și căutarea în titluri au nevoie de fișierul întreg.
  const missing = !full && (query.trim() !== '' || !page.every(hasCard));
  useEffect(() => {
    if (missing) load();
  }, [missing, load]);

  const reset = () => update({ ...EMPTY, scope, sort });
  const pickScope = (s: CameraFilters['scope']) => update(s === 'acum' && stage && !CHAMBER.includes(stage) ? { scope: s, stage: null } : { scope: s });
  // Callback-uri stabile, ca graficele (memo) să nu se redeseneze la fiecare literă din căutare.
  const pickStage = useCallback((s: StageKey | null) => update(s && !CHAMBER.includes(s) ? { scope: 'toate', stage: s } : { stage: s }), [update]);
  const pickRisk = useCallback((l: RiskLevel | null) => update({ risk: l }), [update]);
  const pickMonth = useCallback((m: string | null) => update({ month: m }), [update]);
  const pickDay = useCallback(
    (d: string | null) => {
      update(d ? { deadline: d, sort: 'termen' } : { deadline: null });
      if (d) document.getElementById(LIST)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [update],
  );

  const where = scope === 'acum' ? 'aflate acum la Cameră' : `înregistrate la Cameră în ${year}`;
  const n = (k: number) => many(k, 'proiect', 'proiecte');

  // Filtrele active, ca etichete care se pot scoate una câte una.
  const active = [
    scope === 'toate' && { key: 'domeniu', label: `Toate din ${year}`, clear: () => pickScope('acum') },
    stage && { key: 'etapa', label: stageLabel(stage), clear: () => update({ stage: null }) },
    risk && { key: 'risc', label: RISK[risk].label, clear: () => update({ risk: null }) },
    drum && { key: 'drum', label: drum === 'mai_riscant' ? 'Mai riscante pe drum' : 'Îmblânzite pe drum', clear: () => update({ drum: null }) },
    month && { key: 'luna', label: `Înregistrate în ${monthLabel(month)}`, clear: () => update({ month: null }) },
    day && { key: 'zi', label: `Amendamente până pe ${shortDate(day)}`, clear: () => update({ deadline: null }) },
    deadline === 'deschis' && { key: 'termen', label: 'Termen de amendamente deschis', clear: () => update({ deadline: null }) },
    fixOnly && { key: 'reparabile', label: 'Se pot repara', clear: () => update({ fixable: false }) },
    consultOnly && { key: 'consultare', label: 'În consultare publică', clear: () => update({ consulting: false }) },
    oldOnly && { key: 'an', label: 'Din anii trecuți', clear: () => update({ older: false }) },
    query.trim() && { key: 'q', label: `„${query.trim()}”`, clear: () => update({ q: '' }) },
  ].filter(Boolean) as { key: string; label: string; clear: () => void }[];
  const narrowed = active.some((f) => f.key !== 'domeniu' && f.key !== 'q');

  // Bara de jos: apare când ai ales un filtru mai sus și lista nu e pe ecran.
  const listRef = useRef<HTMLElement>(null);
  const [listInView, setListInView] = useState(false);
  useEffect(() => {
    const el = listRef.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([e]) => setListInView(e.isIntersecting), { rootMargin: '0px 0px -30% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const showBar = narrowed && !listInView;

  // Deschiderea: cifrele care contează întâi, calculate în browser pentru ziua de azi.
  const hereCounts = byLevel(here);
  const hereOpen = here.filter((p) => canAmend(p, today));
  const lastDays = hereOpen.length ? Math.max(...hereOpen.map((p) => dayDiff(p.termenAmendamente!, today))) : null;
  const pct = rated ? Math.round((counts.red / rated) * 100) : 0;
  const atCommittee = here.filter((p) => p.stage === 'comisii').length;

  const scopeKey = (e: KeyboardEvent) => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const next = scope === 'acum' ? 'toate' : 'acum';
    pickScope(next);
    document.getElementById(`domeniu-${next}`)?.focus();
  };

  return (
    <>
      <Container>
        <p className="mt-5 max-w-[44ch] text-[clamp(1.15rem,2vw,1.4rem)] leading-[1.55] text-body">
          Camera are ultimul cuvânt pentru majoritatea legilor, inclusiv pentru proiectele din{' '}
          <Link href="/senat" className={linkCls}>
            consultarea Senatului
          </Link>
          . Acum sunt aici <strong className="font-semibold text-ink">{n(here.length)}</strong>:{' '}
          <strong className="font-semibold text-ink">{hereCounts.red}</strong> au risc ridicat
          {lastDays !== null && (
            <>
              , iar <strong className="font-semibold text-ink">{hereOpen.length}</strong> se mai pot amenda{' '}
              {lastDays === 0 ? 'doar azi' : lastDays === 1 ? 'până mâine' : `în următoarele ${countWord(lastDays, 'zi', 'zile')}`}
            </>
          )}
          .
        </p>
        <div className="mt-8 grid gap-2.5 md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-5">
          <div role="radiogroup" aria-label="Ce proiecte arăt" className="grid w-full max-w-[460px] grid-cols-2 gap-1 rounded-[14px] border border-line bg-sunken p-1">
            {(
              [
                ['acum', 'La Cameră acum', here.length],
                ['toate', `Toate din ${year}`, thisYear.length],
              ] as const
            ).map(([k, label, total]) => {
              const on = scope === k;
              return (
                <button
                  key={k}
                  id={`domeniu-${k}`}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  tabIndex={on ? 0 : -1}
                  onClick={() => pickScope(k)}
                  onKeyDown={scopeKey}
                  {...trackAttrs('camera_filter', { filter: 'scope', value: k })}
                  className={`flex min-h-[52px] flex-col justify-center rounded-[10px] px-3 text-left text-[15px] font-semibold leading-tight transition-colors ${
                    on ? 'bg-surface text-ink shadow-[0_1px_2px_rgb(var(--shadow-color)/0.14),0_0_0_1px_var(--line-strong)]' : 'text-muted hover:text-ink'
                  }`}
                >
                  {label}
                  <span className={`mt-0.5 text-[13px] font-semibold tabular-nums ${on ? 'text-body' : 'text-muted'}`}>{n(total)}</span>
                </button>
              );
            })}
          </div>
          <p className="max-w-[56ch] text-[14.5px] leading-relaxed text-muted">
            {scope === 'acum'
              ? 'Proiectele aflate acum la comisii, cu raport, pe ordinea de zi, la avize sau în reexaminare, inclusiv cele înregistrate în anii trecuți.'
              : `Tot ce s-a înregistrat la Cameră în ${year}, inclusiv proiectele trimise la Senat, cele la promulgare, cele devenite lege și cele încheiate.`}
          </p>
        </div>
      </Container>

      <section id={LIST} ref={listRef} aria-labelledby="proiecte-titlu" className="scroll-mt-16 pt-8 pb-14 lg:pt-12 lg:pb-[88px]">
        <Container>
          <SectionHead id="proiecte-titlu" title="Ce se schimbă pentru tine?" lead="Alege ce te privește. Citește explicația. Propune un amendament cât timp termenul e deschis." />
          <div className="mt-8 space-y-3 border-b border-line pb-5">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(220px,320px)]">
              <label className="relative block">
                <span className="sr-only">Caută după număr (PL-x, B sau L), titlu sau comisie</span>
                <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" aria-hidden />
                <input
                  type="search"
                  value={query}
                  onFocus={load}
                  onChange={(e) => update({ q: e.target.value })}
                  placeholder="Caută: Codul penal, pensii, PL-x 353…"
                  className={`${inputCls} pl-11 pr-4`}
                  autoComplete="off"
                />
              </label>
              <label className="relative block">
                <span className="sr-only">Etapa</span>
                <Landmark className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" aria-hidden />
                <select value={stage ?? ''} onChange={(e) => pickStage((e.target.value || null) as StageKey | null)} className={`${inputCls} appearance-none pl-11 pr-10`}>
                  <option value="">Unde e? Toate etapele</option>
                  {STAGES.filter((st) => scope === 'toate' || CHAMBER.includes(st.key)).map((st) => (
                    <option key={st.key} value={st.key}>
                      {st.label} ({universe.filter((p) => p.stage === st.key).length})
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
              </label>
            </div>

            <RiskFilter counts={counts} total={universe.length} value={risk} onChange={pickRisk} />

            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              {/* Pe telefon, pe un singur rând care se derulează: șase butoane unul sub altul împingeau primul proiect cu un ecran mai jos. */}
              <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 [&>button]:shrink-0 sm:mx-0 sm:flex-wrap sm:px-0">
                {inConsultation > 0 && (
                  <button
                    type="button"
                    aria-pressed={consultOnly}
                    title="Proiecte la care oricine poate trimite o propunere, până la termen: la Cameră sau, dacă ea le-a dat Senatului, la Senat"
                    onClick={() => update({ consulting: !consultOnly })}
                    {...trackAttrs('camera_filter', { filter: 'consultation', value: consultOnly ? 'off' : 'on' })}
                    className={chipCls(consultOnly)}
                  >
                    <Megaphone className="h-4 w-4" aria-hidden />
                    În consultare publică
                    <span className="font-normal tabular-nums opacity-80">{nr(inConsultation)}</span>
                  </button>
                )}
                {openCount > 0 && (
                  <button
                    type="button"
                    aria-pressed={Boolean(deadline)}
                    onClick={() => update({ deadline: deadline ? null : 'deschis' })}
                    {...trackAttrs('camera_filter', { filter: 'open_deadline', value: deadline ? 'off' : 'on' })}
                    className={chipCls(Boolean(deadline))}
                  >
                    <Clock className="h-4 w-4" aria-hidden />
                    Se pot amenda acum
                    <span className="font-normal tabular-nums opacity-80">{openCount}</span>
                  </button>
                )}
                {fixable > 0 && (
                  <button
                    type="button"
                    aria-pressed={fixOnly}
                    title="Proiecte la care o schimbare punctuală, de exemplu un amendament, ar face legea acceptabilă"
                    onClick={() => update({ fixable: !fixOnly })}
                    {...trackAttrs('camera_filter', { filter: 'fixable', value: fixOnly ? 'off' : 'on' })}
                    className={chipCls(fixOnly)}
                  >
                    <Wrench className="h-4 w-4" aria-hidden />
                    Se pot repara
                    <span className="font-normal tabular-nums opacity-80">{nr(fixable)}</span>
                  </button>
                )}
                {olderCount > 0 && (
                  <button
                    type="button"
                    aria-pressed={oldOnly}
                    title="Proiecte înregistrate la Cameră înainte de acest an și aflate încă în dezbatere"
                    onClick={() => update({ older: !oldOnly })}
                    {...trackAttrs('camera_filter', { filter: 'older_years', value: oldOnly ? 'off' : 'on' })}
                    className={chipCls(oldOnly)}
                  >
                    <CalendarClock className="h-4 w-4" aria-hidden />
                    Din anii trecuți
                    <span className="font-normal tabular-nums opacity-80">{nr(olderCount)}</span>
                  </button>
                )}
                {(
                  [
                    ['mai_riscant', 'Mai riscante pe drum', drums.mai_riscant, ArrowUpRight],
                    ['mai_putin_riscant', 'Îmblânzite pe drum', drums.mai_putin_riscant, ArrowDownRight],
                  ] as const
                ).map(
                  ([k, label, total, Icon]) =>
                    total > 0 && (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={drum === k}
                        onClick={() => update({ drum: drum === k ? null : k })}
                        {...trackAttrs('camera_filter', { filter: 'text_change', value: k })}
                        className={chipCls(drum === k)}
                      >
                        <Icon className="h-4 w-4" aria-hidden />
                        {label}
                        <span className="font-normal tabular-nums opacity-80">{nr(total)}</span>
                      </button>
                    ),
                )}
              </div>
              <label className="flex items-center gap-2 text-sm text-muted">
                Ordine:
                <span className="relative">
                  <select
                    value={sort}
                    onChange={(e) => update({ sort: e.target.value as Sort })}
                    className="h-10 appearance-none rounded-lg border border-line bg-surface pl-3 pr-9 text-sm font-semibold text-ink focus:border-brand focus:outline-none"
                  >
                    {SORTS.map((st) => (
                      <option key={st.key} value={st.key}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
                </span>
              </label>
            </div>
          </div>

          <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 py-3">
            <p role="status" aria-live="polite" className="text-sm text-muted">
              {missing ? (
                'Se încarcă lista…'
              ) : (
                <>
                  <strong className="font-semibold text-ink">{n(list.length)}</strong> {narrowed || query.trim() ? `${list.length === 1 ? 'corespunde' : 'corespund'} alegerilor tale` : where}
                </>
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {active
                .filter((f) => !['risc', 'termen', 'reparabile', 'consultare', 'an', 'drum', 'q'].includes(f.key))
                .map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={f.clear}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand-soft px-3 text-xs font-semibold text-ink"
                  >
                    {f.label}
                    <X className="h-3.5 w-3.5" aria-hidden />
                    <span className="sr-only">(scoate filtrul)</span>
                  </button>
                ))}
              {active.some((f) => f.key !== 'domeniu') && (
                <button type="button" onClick={reset} className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-link underline underline-offset-4">
                  Șterge filtrele
                </button>
              )}
            </div>
          </div>

          {missing && failed ? (
            <EmptyState
              title="Lista nu s-a putut încărca"
              text="Verifică legătura la internet și încearcă din nou."
              action={
                <button type="button" onClick={load} className={`${btnSecondary} min-h-11 px-5 text-sm`}>
                  Încearcă din nou
                </button>
              }
            />
          ) : list.length === 0 && !missing ? (
            <EmptyState
              title="Niciun proiect nu se potrivește"
              text="Încearcă un singur cuvânt din titlu, doar numărul (353) sau toate proiectele din an."
              action={
                <button type="button" onClick={reset} className={`${btnSecondary} min-h-11 px-5 text-sm`}>
                  <X className="h-4 w-4" aria-hidden />
                  Arată toate proiectele
                </button>
              }
            />
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {page.filter(hasCard).map((p) => (
                  <CameraCard key={p.slug} p={p} today={today} year={year} />
                ))}
              </div>
              <div className="mt-8 flex flex-col items-center justify-between gap-4 sm:flex-row">
                <p className="text-sm tabular-nums text-muted">
                  Afișate {nr(shown)} din {nr(list.length)}
                </p>
                {shown < list.length && (
                  <button type="button" onFocus={load} onPointerEnter={load} onClick={more} className={`${btnSecondary} min-h-12 px-5 text-sm`}>
                    Arată încă {initialRows(list.length, visible + STEP) - shown} proiecte
                    <ChevronDown className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
            </>
          )}
        </Container>
      </section>

      <Section id="risc">
        {/* Procentul e din proiectele analizate, nu din toate: titlul spune asta, iar textul dă întâi câte sunt analizate
            (pe 13 decembrie, „13 din 100” era din 978 analizate, din 2.336). */}
        <SectionHeading
          id="risc-titlu"
          title={
            rated < universe.length
              ? `${pct} din 100 de proiecte analizate ${pct === 1 ? 'are' : 'au'} risc ridicat`
              : pct === 1
                ? '1 din 100 are risc ridicat'
                : `${pct} din 100 au risc ridicat`
          }
        >
          {rated < universe.length ? (
            <>
              Am analizat <strong className="font-semibold text-ink">{nr(rated)}</strong> din cele {nr(universe.length)}
              {countWord(universe.length, 'proiect', 'proiecte').replace(/^\d+/, '')} {where} ({Math.floor((rated / universe.length) * 100)}%); încă fără analiză:{' '}
              {universe.length - rated}. Dintre cele analizate, <strong className="font-semibold text-ink">{counts.red}</strong> au scor de risc de la 6,8 în sus.{' '}
              {shareWords(counts.yellow, rated)} au risc moderat, iar restul, risc redus.
            </>
          ) : (
            <>
              Din cele <strong className="font-semibold text-ink">{nr(universe.length)}</strong>
              {countWord(universe.length, 'proiect', 'proiecte').replace(/^\d+/, '')} {where}, <strong className="font-semibold text-ink">{counts.red}</strong> au
              scor de risc de la 6,8 în sus. {shareWords(counts.yellow, rated)} au risc moderat, iar restul, risc redus.
            </>
          )}
        </SectionHeading>
        <RiskWaffle
          counts={counts}
          risk={risk}
          onRisk={pickRisk}
        />
        <p className="mt-6 flex max-w-[70ch] items-start gap-2.5 text-sm leading-relaxed text-muted">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            Fiecare pătrățel e un proiect. Scorul, de la 1 la 10, e dat de modele AI: la {n(byModels.three)} au răspuns toate trei (Gemini, Claude și
            ChatGPT)
            {byModels.one > 0 && `, la ${n(byModels.one)} doar unul, iar atunci lângă scor scrie „1 din 3 modele”`}. Nu e un verdict juridic: verde înseamnă risc
            redus, nu „lege bună”.{' '}
            <Link href="/metodologie" className={linkCls}>
              Cum dăm scorul
            </Link>
          </span>
        </p>
      </Section>

      <Section id="etape">
        <SectionHeading id="etape-titlu" title={`${shareWords(atCommittee, here.length)} stau încă la comisii`}>
          Un proiect trece întâi pe la comisii, care scriu raportul, apoi intră pe ordinea de zi, la vot. Apasă pe o etapă ca să vezi în listă doar
          proiectele ei.
        </SectionHeading>
        <StagePath list={here} stage={stage} risk={risk} onStage={pickStage} />
        <OutsideLine items={thisYear} year={year} stage={stage} onStage={pickStage} />
      </Section>

      <Section id="cronologie">
        <SectionHeading id="cronologie-titlu" title="Ce a intrat și ce urmează">
          Înapoi: lunile în care au fost înregistrate proiectele. Înainte: termenele pentru amendamente din zilele următoare.
        </SectionHeading>
        <Timeline
          list={universe}
          year={year}
          today={today}
          month={month}
          day={day}
          onMonth={pickMonth}
          onDay={pickDay}
        />
      </Section>

      <div
        aria-hidden={!showBar}
        className={`fixed inset-x-0 bottom-[var(--banda-jos,0px)] z-30 px-3 pt-2.5 pb-[calc(10px+env(safe-area-inset-bottom))] transition-transform duration-300 ${
          showBar ? '' : 'pointer-events-none translate-y-[110%] opacity-0'
        }`}
      >
        <div className="mx-auto flex max-w-[720px] items-center gap-3 rounded-[14px] bg-band py-2.5 pr-2.5 pl-4 text-on-band shadow-[0_12px_32px_-10px_rgb(0_0_0/0.45)]">
          <p className="min-w-0 flex-1 text-[14.5px] leading-snug">
            <strong className="font-bold">{n(list.length)}</strong>{' '}
            <span className="text-on-band-muted">· {active.filter((f) => f.key !== 'q').map((f) => f.label).join(' · ')}</span>
          </p>
          <a
            href="#proiecte"
            tabIndex={showBar ? 0 : -1}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[10px] bg-on-band px-3.5 text-[14.5px] font-bold text-band"
          >
            Vezi lista
            <ArrowUp className="h-4 w-4" aria-hidden />
          </a>
        </div>
      </div>
    </>
  );
}
