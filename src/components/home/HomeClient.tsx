'use client';

import { Fragment, useEffect, useMemo } from 'react';
import Link from '@/components/site/Link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import type { RiskLevel } from '@/lib/types';
import { RISK, RISK_LEVELS } from '@/lib/risk';
import { countWord, fmt, formatDateRo, formatDeadline } from '@/lib/format';
import { dayDiff, shortDate } from '@/lib/cdep-text';
import { CLOSING_DAYS, ministryItem, rankToday, type AziDeadline, type AziItem } from '@/lib/azi';
import { closingSoon, openDeadlines } from '@/lib/termene';
import { useToday } from '@/lib/useLiveBills';
import { trackAttrs } from '@/lib/analytics';
import { ALERTS_LIVE } from '@/lib/site';
import { actSearchHref, searchHref } from '@/lib/search';
import { TowerIcon } from '@/components/Logo';
import { Container, btnSecondary, linkCls } from '@/components/ui';
import { WorstLine } from '@/components/bills/BalanceBlock';
import VillageHero from './sat/VillageHero';
import SearchBox from '@/components/search/SearchBox';
import ActSearch from '@/components/acte/ActSearch';
import SubscribeForm from '@/components/alerts/SubscribeForm';
import { DeadlineList, NewsList, TodayStrip } from './Azi';
import HowToAct from './HowToAct';
import GuvernDeadlines from '@/components/guvern/GuvernDeadlines';
import type { GuvernRow } from '@/lib/guvern-shared';
import { byRiskThenLast, type HomeCamItem, type HomeSenItem } from './types';

// Exemplele de sub căutarea din prima pagină: un subiect, un număr de proiect, o lege.
const HERO_EXAMPLES = ['chirii pentru tineri', 'B598/2026', 'Codul fiscal'];
const LAW_EXAMPLES = ['Codul muncii', 'Legea 101/2006', 'OUG 57/2019'];

/** `href`: pagina proiectului, la Senat (/legi) sau la Cameră (/camera). */
export type HomePress = { url: string; title: string; outlet: string; date: string | null; billId: string; href: string; plainTitle: string };

type Cam = {
  /** Toate proiectele aflate acum la Cameră, și cele fără analiză. */
  total: number;
  counts: Record<RiskLevel, number>;
  /** Câte au doar analiza ChatGPT. */
  onlyChatGpt: number;
  riskiest: HomeCamItem[];
  worse: HomeCamItem[];
  worseCount: number;
  compared: number;
};

/** Un rând din listele paginii: un proiect de la Senat sau de la Cameră. */
type Item = Pick<HomeCamItem, 'href' | 'numar' | 'title' | 'level' | 'score' | 'last' | 'bad'> & { ch: 'sen' | 'cam'; note: string; cam?: HomeCamItem };

// Ancorele fostei pagini principale (linkuri din e-mailuri și de pe Facebook) duc acum pe /senat.
const OLD_ANCHORS = ['#legi', '#cine-propune', '#aviz-ces'];

const longDate = (iso: string) => new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
/** „proiecte”, „de proiecte” sau „proiect”, fără număr: numărul stă mare, separat. */
const unit = (n: number) => countWord(n, 'proiect', 'proiecte').replace(/^\d+ /, '');

function RiskGlyph({ level, className = 'h-3 w-3' }: { level: RiskLevel; className?: string }) {
  const shape = level === 'red' ? '[clip-path:polygon(50%_2%,100%_96%,0_96%)]' : level === 'yellow' ? '[clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]' : 'scale-[.86] rounded-full';
  return <span aria-hidden className={`inline-block shrink-0 ${RISK[level].fill} ${shape} ${className}`} />;
}

function RiskMix({ counts }: { counts: Record<RiskLevel, number> }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-[14.5px] tabular-nums text-body">
      {RISK_LEVELS.map((l) => (
        <span key={l} className="inline-flex items-center gap-1.5">
          <RiskGlyph level={l} />
          <b className="font-semibold text-ink">{counts[l]}</b> {RISK[l].short}
        </span>
      ))}
    </p>
  );
}

/** Linia roșu/galben/verde: lungimile urmează numărul de proiecte, iar un singur proiect tot se vede. */
function RiskLine({ counts }: { counts: Record<RiskLevel, number> }) {
  return (
    <div aria-hidden className="flex h-2.5 gap-[3px] overflow-hidden rounded-full">
      {RISK_LEVELS.filter((l) => counts[l] > 0).map((l) => (
        <span key={l} className={`${RISK[l].fill} min-w-2 first:rounded-l-full last:rounded-r-full`} style={{ flexGrow: counts[l] }} />
      ))}
    </div>
  );
}

/** „se închide azi, 22 decembrie” / „pe 24 decembrie”: ziua unui termen, cu „azi” și „mâine”. */
const onDay = (iso: string, today: string) => `${dayDiff(iso, today) === 0 ? 'azi,' : dayDiff(iso, today) === 1 ? 'mâine,' : 'pe'} ${longDate(iso)}`;

/** „16 proiecte se mai pot amenda: primul termen e pe 24 decembrie, ultimul, pe 28 decembrie.” */
function untilLine(dates: string[], one: string, many: string, today: string) {
  const [first, last] = [dates[0], dates.at(-1)!];
  return `${countWord(dates.length, one, many)}${first === last ? `, până ${onDay(first, today)}` : `: primul termen e ${onDay(first, today)}; ultimul, pe ${longDate(last)}`}.`;
}

function Door({ href, title, state, n, what, counts, note, next, cta, track }: { href: string; title: string; state: string; n: number; what: string; counts: Record<RiskLevel, number>; note?: string; next: string[]; cta: string; track: string }) {
  return (
    <Link
      href={href}
      {...trackAttrs('home_door', { to: track })}
      className="group grid content-start gap-3.5 rounded-[18px] border border-line-strong bg-surface p-5 shadow-card transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-muted hover:shadow-lift sm:p-6"
    >
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h2 className="font-display text-[1.65rem] font-semibold leading-tight text-ink">{title}</h2>
        <span className="text-sm font-semibold text-muted">{state}</span>
      </span>
      <p className="text-[16.5px] leading-snug text-body">
        <b className="mr-1.5 align-[-3px] font-display text-[2.6rem] font-semibold leading-none tracking-[-0.02em] text-ink tabular-nums">{n}</b>
        {what}
      </p>
      <RiskLine counts={counts} />
      <RiskMix counts={counts} />
      {note && <p className="-mt-1.5 text-sm leading-relaxed text-muted">{note}</p>}
      {next.map((line) => (
        <p key={line} className="text-[15px] font-semibold text-ink">
          {line}
        </p>
      ))}
      <span className="mt-1 inline-flex min-h-11 items-center gap-2 justify-self-start rounded-[10px] bg-brand px-4 text-[15px] font-semibold text-on-brand transition-colors group-hover:bg-brand-hover">
        {cta}
        <ArrowRight className="h-4 w-4" aria-hidden />
      </span>
    </Link>
  );
}

function SectionHead({ id, title, children }: { id: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-8 grid gap-3 lg:mb-11 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-end lg:gap-14">
      <h2 id={id} className="font-display text-[clamp(1.95rem,4.2vw,3rem)] font-medium leading-[1.06] tracking-[-0.022em] text-ink">
        {title}
      </h2>
      {children && <p className="max-w-[58ch] text-[17px] leading-relaxed text-body">{children}</p>}
    </div>
  );
}

function Meter({ p }: { p: Item }) {
  const x = Math.max(0, Math.min(10, p.score)) * 10;
  return (
    <div role="img" aria-label={`Scor ${fmt(p.score)} din 10, ${RISK[p.level].label.toLowerCase()}`} className="mt-4 max-w-[420px]">
      <div className="relative h-2.5 rounded-full bg-[linear-gradient(90deg,var(--color-risk-green-soft)_0_38%,var(--color-risk-amber-soft)_38%_68%,var(--color-risk-red-soft)_68%_100%)] shadow-[inset_0_0_0_1px_var(--color-line)]">
        <i className="absolute -top-[3px] -bottom-[3px] left-[38%] w-px bg-line-strong" />
        <i className="absolute -top-[3px] -bottom-[3px] left-[68%] w-px bg-line-strong" />
        <span className={`absolute top-1/2 -mt-[9px] -ml-[9px] h-[18px] w-[18px] rounded-full border-[3px] border-surface shadow-[0_0_0_1.5px_var(--color-ink)] ${RISK[p.level].fill}`} style={{ left: `${x}%` }} />
      </div>
      <div aria-hidden className="relative mt-1.5 h-[18px] text-xs tabular-nums text-muted">
        <span className="absolute left-0">0</span>
        <span className="absolute left-[38%] -translate-x-1/2">3,8</span>
        <span className="absolute left-[68%] -translate-x-1/2">6,8</span>
        <span className="absolute right-0">10</span>
      </div>
    </div>
  );
}

function Where({ p, today }: { p: Item; today: string }) {
  const c = p.cam;
  return (
    <p className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-sm text-muted">
      {c?.change && (
        <span className={`inline-flex items-center gap-1 font-semibold ${c.change === 'mai_riscant' ? 'text-risk-red-text' : 'text-risk-green-text'}`}>
          {c.change === 'mai_riscant' && <ArrowUpRight className="h-4 w-4" aria-hidden />}
          {c.change === 'mai_riscant' ? 'Mai riscant' : 'Mai puțin riscant'} după {c.after === 'senat' ? 'Senat' : 'Cameră'}
        </span>
      )}
      <span className="font-semibold text-ink">{p.ch === 'sen' ? 'Senat' : 'Cameră'}</span>
      <span className="tabular-nums">{p.numar}</span>
      <span>{p.note}</span>
      {p.last && <span>ultimul pas: {p.last.slice(0, 4) === today.slice(0, 4) ? shortDate(p.last) : formatDeadline(p.last, 'short')}</span>}
    </p>
  );
}

function WatchItem({ p, today }: { p: Item; today: string }) {
  return (
    <li className="grid grid-cols-[74px_minmax(0,1fr)] gap-3.5 border-b border-line py-4">
      <div>
        <div className="font-display text-[1.6rem] font-semibold leading-none tabular-nums text-ink">{fmt(p.score)}</div>
        <div className={`mt-2 flex items-center gap-1.5 text-[13px] font-semibold ${RISK[p.level].text}`}>
          <RiskGlyph level={p.level} />
          {RISK[p.level].short}
        </div>
      </div>
      <div>
        <h4 className="font-display text-[1.15rem] font-semibold leading-snug text-ink">
          <Link href={p.href} className="hover:underline hover:decoration-2">
            {p.title}
          </Link>
        </h4>
        <Where p={p} today={today} />
        <WorstLine text={p.bad} className="mt-2" />
      </div>
    </li>
  );
}

const camItem = (c: HomeCamItem): Item => ({ ...c, ch: 'cam', note: c.stage, cam: c });
const senItem = (b: HomeSenItem): Item => ({ ...b, ch: 'sen', href: `/legi/${b.slug}`, note: `consultare deschisă până pe ${longDate(b.deadline)}` });

export default function HomeClient({
  senat,
  builtOn,
  updatedOn,
  mpCount,
  cam,
  press,
  azi,
  deadlineDates,
  guvern,
}: {
  /** Consultările deschise la Senat la build. */
  senat: HomeSenItem[];
  builtOn: string;
  /** Ziua în care am preluat datele de pe senat.ro și cdep.ro. */
  updatedOn: string;
  mpCount: number;
  cam: Cam;
  press: { total: number; latest: HomePress[] };
  /** Proiectele pentru „Ce e nou” și pentru termene (src/lib/azi-data.ts, tăiate cu forPage). */
  azi: AziItem[];
  /** Toate termenele deschise la build, la ambele camere, după zi: câte mai sunt azi, din fiecare fel. */
  deadlineDates: Pick<AziDeadline, 'kind' | 'date'>[];
  /** Proiectele în consultare la ministere la build; cele trecute de termen ies în browser. */
  guvern: GuvernRow[];
}) {
  const today = useToday(builtOn);

  useEffect(() => {
    if (OLD_ANCHORS.includes(location.hash)) location.replace(`/senat${location.hash}`);
  }, []);

  // Senatul: consultările încă deschise azi, de la cea care se închide prima.
  const senOpen = useMemo(() => senat.filter((b) => b.deadline >= today).sort((a, b) => a.deadline.localeCompare(b.deadline) || b.score - a.score), [senat, today]);
  const senCounts: Record<RiskLevel, number> = { red: 0, yellow: 0, green: 0 };
  for (const b of senOpen) senCounts[b.level] += 1;

  // Termenele și noutățile, refăcute pentru ziua de azi (src/lib/termene.ts, src/lib/azi.ts).
  const openDates = deadlineDates.filter((d) => d.date >= today);
  const datesOf = (kind: AziDeadline['kind']) => openDates.filter((d) => d.kind === kind).map((d) => d.date);
  const amend = datesOf('amendamente');
  const consult = datesOf('consultare-camera');
  const deadlines = useMemo(() => openDeadlines(azi, today), [azi, today]);
  const closing = useMemo(() => closingSoon([...deadlines, ...openDeadlines(guvern.map(ministryItem), today)], CLOSING_DAYS), [deadlines, guvern, today]);
  const ranked = useMemo(() => rankToday(azi, today, updatedOn), [azi, today, updatedOn]);

  // Ce merită urmărit: cele mai mari scoruri din ambele camere.
  const both = [...cam.riskiest.map(camItem), ...senOpen.map(senItem)].sort(byRiskThenLast).filter((p, i, all) => all.findIndex((x) => x.href === p.href) === i);
  const lead = both[0];
  const worse = cam.worse.map(camItem);
  const unread = cam.total - cam.counts.red - cam.counts.yellow - cam.counts.green;

  return (
    <>
      <section aria-labelledby="hero-title">
        {/* Pe telefon: căutarea, caseta cu termene și noutăți, abonarea. De la 1024px: căutarea și abonarea în stânga, caseta în dreapta. */}
        <Container className="grid gap-4 pt-5 pb-10 sm:gap-6 sm:pt-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-14 lg:gap-y-8 lg:pt-14 lg:pb-16">
          <div className="lg:col-start-1 lg:row-start-1">
            <h1 id="hero-title" className="font-display text-[clamp(1.85rem,5.4vw,3.5rem)] lg:text-[clamp(2.4rem,3.6vw,3.3rem)] font-normal leading-[1.04] tracking-[-0.025em]">
              <span className="block text-muted">Stăm de strajă.</span>
              <span className="block font-medium text-ink">Să știi ce se pregătește.</span>
            </h1>
            <div className="mt-4 max-w-[40rem] sm:mt-6">
              <SearchBox variant="hero" />
              <p className="mt-2.5 hidden text-sm leading-6 text-muted sm:block">
                Încearcă{' '}
                {HERO_EXAMPLES.map((e, i) => (
                  <Fragment key={e}>
                    <Link href={searchHref(e)} className="font-medium text-link underline decoration-1 underline-offset-4 hover:decoration-2">
                      {e}
                    </Link>
                    {i < HERO_EXAMPLES.length - 1 ? ', ' : ' '}
                  </Fragment>
                ))}
                sau numele unui senator ori deputat.
              </p>
            </div>
          </div>
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <TodayStrip closing={closing} ranked={ranked} today={today} updatedOn={updatedOn} />
          </div>
          {ALERTS_LIVE && (
            <section id="abonare" aria-labelledby="abonare-title" className="scroll-mt-24 rounded-2xl border border-line bg-surface p-3.5 sm:p-5 lg:col-start-1 lg:row-start-2 lg:p-6">
              <h2 id="abonare-title" className="font-display text-[1.15rem] leading-snug text-ink sm:text-[1.3rem]">
                <span className="sm:hidden">Primește noutățile pe e-mail</span>
                <span className="hidden sm:inline">Primește pe e-mail ce apare nou la proiectele de lege</span>
              </h2>
              <p className="mt-1 hidden text-[14px] leading-6 text-muted sm:block">
                Dimineața, doar în zilele lucrătoare cu ceva nou pe nivelul ales. Confirmi adresa dintr-un link; te dezabonezi dintr-un click.
              </p>
              <div className="mt-2.5 sm:mt-4">
                <SubscribeForm variant="compact" initialLevel="all" from="acasa" />
              </div>
            </section>
          )}
        </Container>
      </section>

      <section id="interveni" aria-labelledby="interveni-title" className="scroll-mt-20 border-t border-line py-14 lg:py-20">
        <Container>
          <SectionHead id="interveni-title" title="Unde poți interveni acum">
            Termenele încă deschise la Senat și la Cameră, de la cel care se închide primul, apoi proiectele în consultare la ministere. Pe pagina proiectului găsești ce poți trimite și unde.
          </SectionHead>
          <div className="grid gap-10 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] lg:items-start lg:gap-14">
            <div className="min-w-0">
              <DeadlineList deadlines={deadlines} total={openDates.length} />
              <GuvernDeadlines rows={guvern} builtOn={builtOn} />
            </div>
            <HowToAct className="lg:sticky lg:top-24" level={3} />
          </div>
        </Container>
      </section>

      <section id="noutati" aria-labelledby="noutati-title" className="scroll-mt-20 border-t border-line py-14 lg:py-20">
        <Container>
          <SectionHead id="noutati-title" title="Ce s-a schimbat în ultima săptămână">
            La Senat, la Cameră și la Guvern (ordonanțele de urgență), câte un rând pe proiect. Întâi proiectele cu risc ridicat noi la ultima actualizare și cele
            cu risc ridicat sau moderat al căror termen se închide în cel mult 3 zile; apoi proiectele despre care se scrie și se vorbește (presă, organizații,
            opinii depuse), apoi restul.
          </SectionHead>
          <NewsList ranked={ranked} today={today} />
        </Container>
      </section>

      <section aria-labelledby="camere-title" className="border-t border-line py-14 lg:py-20">
        <Container>
          <SectionHead id="camere-title" title="Senatul și Camera, pe scurt">
            Câte proiecte sunt în lucru în fiecare cameră și cât de riscante sunt. Avizierul satului arată consultările deschise la Senat, singurele la care
            oricine poate trimite o opinie direct din formularul Senatului.
          </SectionHead>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
            <div className="grid gap-4 lg:gap-6">
              <Door
                href="/senat"
                track="senat"
                title="Senatul"
                state="consultare publică"
                n={senOpen.length}
                what={`${unit(senOpen.length)} în consultare, unde oricine poate trimite o opinie.`}
                counts={senCounts}
                next={[senOpen[0] ? `Prima consultare se închide ${onDay(senOpen[0].deadline, today)}.` : 'Nicio consultare deschisă acum.']}
                cta="Vezi consultările"
              />
              <Door
                href="/camera"
                track="camera"
                title="Camera Deputaților"
                state="în dezbatere"
                n={cam.total}
                what={`${unit(cam.total)} în dezbatere. Camera are ultimul cuvânt pentru majoritatea legilor.`}
                counts={cam.counts}
                note={[
                  cam.onlyChatGpt > 0 && `${countWord(cam.onlyChatGpt, 'proiect are', 'proiecte au')} deocamdată doar analiza ChatGPT.`,
                  unread > 0 && `Fără analiză încă: ${unread}.`,
                ]
                  .filter(Boolean)
                  .join(' ')}
                next={[
                  amend.length ? untilLine(amend, 'proiect se mai poate amenda', 'proiecte se mai pot amenda', today) : 'Niciun termen de amendamente deschis acum.',
                  ...(consult.length ? [untilLine(consult, 'proiect e în consultare publică', 'proiecte sunt în consultare publică', today)] : []),
                ]}
                cta="Vezi ce se dezbate"
              />
            </div>
            <VillageHero bills={senOpen} today={today} />
          </div>
        </Container>
      </section>

      {lead && (
        <section aria-labelledby="urmarit-title" className="border-t border-line py-14 lg:py-22">
          <Container>
            <SectionHead id="urmarit-title" title="Ce merită urmărit">
              Cele mai mari scoruri de risc din Parlament și proiectele al căror text s-a înrăutățit de la o formă la alta. Scorul nu e un verdict juridic: arată unde merită
              să citești cu atenție.
            </SectionHead>
            <div className="grid gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
              <div>
                <h3 className="mb-5 border-b-2 border-ink pb-3.5 font-display text-2xl font-semibold text-ink">Cele mai riscante, în ambele camere</h3>
                <article>
                  <div className="flex items-baseline gap-3">
                    <span className="font-display text-[clamp(3.4rem,8vw,4.6rem)] leading-[.9] font-semibold tracking-[-0.03em] text-ink tabular-nums">{fmt(lead.score)}</span>
                    <span className="text-[15px] text-muted">
                      din 10 ·{' '}
                      <span className={`inline-flex items-center gap-1 font-semibold ${RISK[lead.level].text}`}>
                        <RiskGlyph level={lead.level} /> {RISK[lead.level].label.toLowerCase()}
                      </span>
                    </span>
                  </div>
                  <Meter p={lead} />
                  <h4 className="mt-4 font-display text-[clamp(1.55rem,2.8vw,2.05rem)] leading-[1.16] font-semibold tracking-[-0.015em] text-ink">
                    <Link href={lead.href} className="hover:underline hover:decoration-2">
                      {lead.title}
                    </Link>
                  </h4>
                  <Where p={lead} today={today} />
                  <WorstLine text={lead.bad} className="mt-3 max-w-[60ch] text-[15px]" />
                </article>
                <ol className="mt-6 border-t border-line">
                  {both.slice(1, 5).map((p) => (
                    <WatchItem key={p.href} p={p} today={today} />
                  ))}
                </ol>
                <p className="mt-4 grid justify-items-start">
                  {senCounts.red > 0 && (
                    <Link href="/senat#legi" className={`${linkCls} inline-flex min-h-11 items-center gap-1.5`}>
                      {senCounts.red === 1 ? 'Cel cu risc ridicat la Senat' : `Cele ${senCounts.red} cu risc ridicat la Senat`}
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </Link>
                  )}
                  <Link href="/camera?risc=ridicat" className={`${linkCls} inline-flex min-h-11 items-center gap-1.5`}>
                    Cele {cam.counts.red} cu risc ridicat la Cameră
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                </p>
              </div>
              {worse.length > 0 && (
                <div>
                  <h3 className="mb-5 border-b-2 border-ink pb-3.5 font-display text-2xl font-semibold text-ink">S-au înrăutățit pe drum</h3>
                  <p className="-mt-2 mb-4 text-sm leading-relaxed text-muted">
                    La {countWord(cam.worseCount, 'proiect aflat', 'proiecte aflate')} acum la Cameră, forma nouă a textului e mai riscantă decât cea dinainte. Am comparat până acum{' '}
                    {countWord(cam.compared, 'proiect', 'proiecte')}, inclusiv dintre cele plecate de la Cameră.
                  </p>
                  <ol className="border-t border-line">
                    {worse.map((p) => (
                      <WatchItem key={p.href} p={p} today={today} />
                    ))}
                  </ol>
                  <p className="mt-4">
                    <Link href="/camera?drum=mai-riscant" className={`${linkCls} inline-flex min-h-11 items-center gap-1.5`}>
                      Toate cele {cam.worseCount}
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </Link>
                  </p>
                </div>
              )}
            </div>
          </Container>
        </section>
      )}

      {press.latest.length > 0 && (
        <section aria-labelledby="presa-title" className="border-t border-line py-14 lg:py-22">
          <Container>
            <SectionHead id="presa-title" title="Ce scrie presa">
              {countWord(press.total, 'articol', 'articole')} despre proiectele pe care le urmărim. Cele mai noi:
            </SectionHead>
            <ul className="grid border-t border-line-strong md:grid-cols-2 md:gap-x-12">
              {press.latest.map((a) => (
                <li key={a.url} className="border-b border-line py-5">
                  <h3 className="font-display text-[1.2rem] leading-snug font-semibold text-ink">
                    <a href={a.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                      {a.title}
                    </a>
                  </h3>
                  <p className="mt-2 text-sm text-muted">
                    <b className="font-semibold text-ink">{a.outlet}</b>
                    {a.date && ` · ${longDate(a.date.slice(0, 10))}`}
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    Despre{' '}
                    <Link href={a.href} className={linkCls}>
                      {a.billId}
                    </Link>
                    : {a.plainTitle}
                  </p>
                </li>
              ))}
            </ul>
            <Link href="/presa" className={`${btnSecondary} mt-6 min-h-11 px-4 text-[15px]`}>
              Toată presa și datele
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </Container>
        </section>
      )}

      {/* Legile: arhiva actelor (destrajă.ro/acte), chiar lângă asistentul AI, care le citește din aceeași arhivă. */}
      <section aria-labelledby="legi-title" className="border-t border-line py-14 lg:py-18">
        <Container className="grid gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:items-center lg:gap-18">
          <div>
            <h2 id="legi-title" className="font-display text-[clamp(1.95rem,4.2vw,3rem)] leading-[1.06] font-medium tracking-[-0.022em] text-ink">
              <span className="block font-normal text-muted">Orice lege din Monitorul Oficial,</span>
              cu textul și cine a modificat-o.
            </h2>
            <p className="mt-4 max-w-[52ch] text-[17px] leading-relaxed text-body">
              Cauți după număr sau titlu: textul publicat, modificările de atunci și proiectele din Parlament care vor <span className="whitespace-nowrap">s-o schimbe</span>.
            </p>
          </div>
          <div>
            <ActSearch from="acasa" />
            <p className="mt-3 text-sm leading-6 text-muted">
              Încearcă{' '}
              {LAW_EXAMPLES.map((e, i) => (
                <Fragment key={e}>
                  <a href={actSearchHref(e)} className="font-medium text-link underline decoration-1 underline-offset-4 hover:decoration-2">
                    {e}
                  </a>
                  {i < LAW_EXAMPLES.length - 2 ? ', ' : i === LAW_EXAMPLES.length - 2 ? ' sau ' : '.'}
                </Fragment>
              ))}
            </p>
          </div>
        </Container>
      </section>

      <section aria-labelledby="ai-title" className="border-t border-line bg-sunken/60 py-14 lg:py-18">
        <Container className="grid gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:items-center lg:gap-18">
          <div>
            <h2 id="ai-title" className="font-display text-[clamp(1.95rem,4.2vw,3rem)] leading-[1.06] font-medium tracking-[-0.022em] text-ink">
              <span className="block font-normal text-muted">Conectează-ți asistentul AI</span>
              la legislația României.
            </h2>
            <p className="mt-4 max-w-[52ch] text-[17px] leading-relaxed text-body">
              Claude, ChatGPT sau alt asistent pe care îl folosești poate căuta direct în legile în vigoare și în proiectele din Parlament, cu
              articolul citat și legătura la sursă. Gratuit, fără cont.
            </p>
          </div>
          <div className="grid gap-4 lg:border-l lg:border-line-strong lg:pl-10">
            <p className="font-display text-[1.2rem] leading-snug text-ink">„Ce proiecte din Parlament schimbă Codul muncii și cât de riscante sunt?”</p>
            <p className="text-[15px] leading-relaxed text-muted">Adaugi o singură adresă în asistent, iar el caută legea, citește articolul și găsește proiectele care o schimbă.</p>
            <Link href="/mcp" {...trackAttrs('mcp_open', { from: 'home' })} className={`${btnSecondary} min-h-12 justify-self-start px-5 text-[15px]`}>
              Conectează-ți AI-ul
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </Container>
      </section>

      <section aria-labelledby="cum-title" className="border-t border-line py-14 lg:py-22">
        <Container className="grid gap-12 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:items-start lg:gap-18">
          <div>
            <h2 id="cum-title" className="mb-7 font-display text-[clamp(1.95rem,4.2vw,3rem)] leading-[1.06] font-medium tracking-[-0.022em] text-ink">
              Cum funcționează
            </h2>
            <ol className="border-t border-line-strong">
              {[
                {
                  title: 'Pornim de la documentele oficiale.',
                  text: 'Citim fișele de pe senat.ro și cdep.ro: proiectele aflate în consultare la Senat și pe cele aflate în dezbatere la Cameră. Fiecare analiză duce la sursa oficială, ca să poți verifica.',
                },
                {
                  title: 'Modelele AI citesc proiectele.',
                  text: `Primești o propoziție pe înțeles și un scor de risc de la 0 la 10. Pe pagina proiectului vezi nota fiecărui model care l-a citit (Gemini, Claude, ChatGPT) și unde nu sunt de acord.${
                    cam.onlyChatGpt > 0 ? ` La ${countWord(cam.onlyChatGpt, 'proiect', 'proiecte')} de la Cameră avem deocamdată doar analiza ChatGPT.` : ''
                  }`,
                  legend: true,
                },
                {
                  title: 'Tu decizi și îți spui părerea.',
                  text: 'La Senat trimiți o opinie în consultarea publică. La Cameră le scrii deputaților din comisie cât timp se pot depune amendamente.',
                },
              ].map((s, i) => (
                <li key={s.title} className="grid grid-cols-[44px_minmax(0,1fr)] gap-3.5 border-b border-line py-5">
                  <span aria-hidden className="font-display text-[1.9rem] leading-none font-semibold text-muted">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="text-[17px] leading-snug font-bold text-ink">{s.title}</h3>
                    <p className="mt-1.5 text-[15.5px] leading-relaxed text-body">{s.text}</p>
                    {s.legend && (
                      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[14.5px] text-body">
                        <span className="inline-flex items-center gap-1.5">
                          <RiskGlyph level="red" /> ridicat: de la 6,8
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <RiskGlyph level="yellow" /> moderat: de la 3,8
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <RiskGlyph level="green" /> redus: sub 3,8
                        </span>
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-5 text-[15px] leading-relaxed text-body">
              Scorurile sunt evaluări AI, nu verdicte juridice. Verde nu înseamnă „lege bună”, ci risc redus după criteriile noastre.{' '}
              <Link href="/metodologie" className={linkCls}>
                Metodologia și întrebări frecvente
              </Link>
            </p>
            <p className="mt-3 text-[15px] leading-relaxed text-body">
              Cauți un senator sau un deputat?{' '}
              <Link href="/parlamentari" className={linkCls}>
                Caută printre cei {countWord(mpCount, 'inițiator', 'inițiatori')}
              </Link>
            </p>
          </div>
          <div className="grid content-start gap-5 rounded-[18px] bg-sunken p-6 sm:p-8">
            <p className="font-display text-[clamp(1.35rem,2.4vw,1.7rem)] leading-[1.25] text-ink">
              Urmărim proiectele de lege din Senat și din Camera Deputaților și le explicăm pe înțelesul tuturor.
            </p>
            <p className="text-[15.5px] leading-relaxed text-body">
              Scorul de risc arată repede ce merită atenția ta, iar termenele, unde mai poți interveni.
            </p>
            <div className="flex items-start gap-3 border-t border-line-strong pt-4">
              <TowerIcon className="mt-0.5 h-7 w-auto shrink-0 text-ink" />
              <p className="text-sm leading-6 text-muted">
                Modelele sunt <strong className="font-semibold text-ink">Gemini, Claude și ChatGPT</strong>: pe pagina fiecărui proiect vezi care l-au citit și ce scor a dat
                fiecare. Date de pe senat.ro și cdep.ro, preluate la {formatDateRo(updatedOn)}.
              </p>
            </div>
            {ALERTS_LIVE && (
              <a href="#abonare" {...trackAttrs('alerts_open', { from: 'home_cum' })} className={`${linkCls} inline-flex min-h-11 items-center gap-1.5 justify-self-start`}>
                Primește noutățile pe e-mail
                <ArrowRight className="h-4 w-4" aria-hidden />
              </a>
            )}
          </div>
        </Container>
      </section>
    </>
  );
}
