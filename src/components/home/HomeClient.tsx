'use client';

import { Fragment, useEffect, useMemo, type ReactNode } from 'react';
import Link from '@/components/site/Link';
import { ArrowRight } from 'lucide-react';
import type { RiskLevel } from '@/lib/types';
import { RISK, RISK_LEVELS } from '@/lib/risk';
import { countWord } from '@/lib/format';
import { dayDiff } from '@/lib/cdep-text';
import { CLOSING_DAYS, newsOrder, rankToday, type AziDeadline, type AziItem } from '@/lib/azi';
import { closingSoon, openDeadlines } from '@/lib/termene';
import { useToday } from '@/lib/useLiveBills';
import { trackAttrs } from '@/lib/analytics';
import { ALERTS_LIVE } from '@/lib/site';
import { searchHref } from '@/lib/search';
import { Container, Glyph, linkCls } from '@/components/ui';
import VillageHero from './sat/VillageHero';
import SearchBox from '@/components/search/SearchBox';
import SubscribeForm from '@/components/alerts/SubscribeForm';
import { DeadlineRow, NewsList } from './Azi';
import type { HomeSenItem } from './types';

// Exemplele de sub căutare: un subiect, un număr de proiect, o lege.
const EXAMPLES = ['chirii pentru tineri', 'B598/2026', 'Codul fiscal'];
/** Câte termene arată „Se închide curând”. */
const CLOSING_ROWS = 4;

// Ancorele fostei pagini principale (linkuri din e-mailuri și de pe Facebook) duc acum pe /senat.
const OLD_ANCHORS = ['#legi', '#cine-propune', '#aviz-ces'];

const h2Cls = 'font-display text-[clamp(1.75rem,3.6vw,2.6rem)] font-medium leading-[1.08] tracking-[-0.022em] text-ink';

const longDate = (iso: string) => new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
const weekday = (iso: string) => new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
const nr = (n: number) => n.toLocaleString('ro-RO');
/** „proiecte”, „de proiecte” sau „proiect”, fără număr: numărul stă mare, separat. */
const unit = (n: number) => countWord(n, 'proiect', 'proiecte').replace(/^\d+ /, '');

/** „se închide azi, 22 decembrie” / „pe 24 decembrie”: ziua unui termen, cu „azi” și „mâine”. */
const onDay = (iso: string, today: string) => `${dayDiff(iso, today) === 0 ? 'azi,' : dayDiff(iso, today) === 1 ? 'mâine,' : 'pe'} ${longDate(iso)}`;

/** „16 proiecte se mai pot amenda: primul termen e mâine, 23 decembrie.” */
const untilLine = (dates: string[], one: string, many: string, today: string) =>
  `${countWord(dates.length, one, many)}${dates.length === 1 ? ', până' : ': primul termen e'} ${onDay(dates[0], today)}.`;

/** Linia roșu/galben/verde, cu numerele ei: lungimile urmează numărul de proiecte, iar un singur proiect tot se vede. */
function RiskMix({ counts }: { counts: Record<RiskLevel, number> }) {
  return (
    <>
      <span aria-hidden className="flex h-2.5 gap-[3px] overflow-hidden rounded-full">
        {RISK_LEVELS.filter((l) => counts[l] > 0).map((l) => (
          <span key={l} className={`${RISK[l].fill} min-w-2 first:rounded-l-full last:rounded-r-full`} style={{ flexGrow: counts[l] }} />
        ))}
      </span>
      <span className="flex flex-wrap gap-x-4 gap-y-1 text-[14.5px] tabular-nums text-body">
        {RISK_LEVELS.map((l) => (
          <span key={l} className="inline-flex items-center gap-1.5">
            <Glyph level={l} />
            <b className="font-semibold text-ink">{nr(counts[l])}</b> {RISK[l].short}
          </span>
        ))}
      </span>
    </>
  );
}

function Door({ href, title, state, n, what, counts, note, next, cta, track }: { href: string; title: string; state: string; n: number; what: string; counts: Record<RiskLevel, number>; note?: string; next: string[]; cta: string; track: string }) {
  return (
    <Link
      href={href}
      {...trackAttrs('home_door', { to: track })}
      className="group grid content-start gap-3 rounded-2xl border border-line-strong bg-surface p-5 shadow-card transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-muted hover:shadow-lift sm:p-6"
    >
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h3 className="font-display text-[1.5rem] font-semibold leading-tight text-ink">{title}</h3>
        <span className="text-sm font-semibold text-muted">{state}</span>
      </span>
      <p className="text-[16px] leading-snug text-body">
        <b className="mr-0.5 align-[-2px] font-display text-[2.2rem] font-semibold leading-none tracking-[-0.02em] text-ink tabular-nums">{nr(n)}</b>{' '}
        {what}
      </p>
      <RiskMix counts={counts} />
      {note && <p className="text-sm leading-relaxed text-muted">{note}</p>}
      {next.map((line) => (
        <p key={line} className="text-[15px] leading-snug font-semibold text-ink">
          {line}
        </p>
      ))}
      <span className="mt-1 inline-flex items-center gap-1.5 text-[15px] font-semibold text-link underline decoration-1 underline-offset-4 group-hover:decoration-2">
        {cta}
        <ArrowRight className="h-4 w-4" aria-hidden />
      </span>
    </Link>
  );
}

const STEPS: { title: string; text: string; legend?: boolean }[] = [
  {
    title: 'Pornim de la documentele oficiale.',
    text: 'Citim fișele și textele publicate de Senat, de Cameră, de Guvern și de ministere. Fiecare analiză duce la sursă, ca să poți verifica.',
  },
  {
    title: 'Modelele AI le citesc.',
    text: 'Primești o propoziție pe înțeles și o notă de risc de la 0 la 10. Pe pagina proiectului vezi nota fiecărui model care l-a citit (Gemini, Claude, ChatGPT) și unde nu sunt de acord.',
    legend: true,
  },
  {
    title: 'Tu decizi și îți spui părerea.',
    text: 'Cât ține consultarea publică, trimiți o opinie la Senat, la Cameră sau la minister. După aceea le poți scrie deputaților din comisie.',
  },
];

// Blocurile care stăteau întregi pe prima pagină și au paginile lor. /acte e servit de serverul actelor, nu de Next.
const MORE = [
  { href: '/camera?risc=ridicat', title: 'Cele mai riscante proiecte de la Cameră', text: 'Cele cu risc ridicat, aflate în dezbatere' },
  { href: '/camera?drum=mai-riscant', title: 'S-au înrăutățit pe drum', text: 'Forma nouă e mai riscantă decât cea veche' },
  { href: '/presa', title: 'Ce scrie presa', text: 'Articole, partide și date de descărcat' },
  { href: '/acte', title: 'Caută o lege', text: 'Textul și modificările, din Monitorul Oficial' },
  { href: '/parlamentari', title: 'Cine te reprezintă', text: 'Alege județul și vezi ce au propus aleșii tăi' },
  { href: '/mcp', title: 'Conectează-ți asistentul AI', text: 'Întreabă Claude sau ChatGPT despre legi', track: trackAttrs('mcp_open', { from: 'home' }) },
];

function Section({ id, title, aside, className = '', children }: { id: string; title: string; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={`scroll-mt-20 border-t border-line py-10 lg:py-16 ${className}`}>
      <Container>
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 lg:mb-8">
          <h2 id={`${id}-title`} className={h2Cls}>
            {title}
          </h2>
          {aside && <p className="text-sm text-muted">{aside}</p>}
        </div>
        {children}
      </Container>
    </section>
  );
}

export default function HomeClient({
  items,
  senat,
  builtOn,
  updatedOn,
  cam,
}: {
  /** Proiectele cu un termen deschis sau cu o noutate din ultima săptămână (src/lib/azi-data.ts, forPage). */
  items: AziItem[];
  /** Consultările deschise la Senat la build. */
  senat: HomeSenItem[];
  builtOn: string;
  /** Ziua în care am preluat datele de pe senat.ro și cdep.ro. */
  updatedOn: string;
  /** `total`: toate proiectele aflate acum la Cameră, și cele fără analiză; `onlyChatGpt`: câte au doar analiza ChatGPT. */
  cam: { total: number; counts: Record<RiskLevel, number>; onlyChatGpt: number };
}) {
  const today = useToday(builtOn);

  useEffect(() => {
    if (OLD_ANCHORS.includes(location.hash)) location.replace(`/senat${location.hash}`);
  }, []);

  // Listele, refăcute pentru ziua de azi; un proiect care se închide curând nu mai apare și la noutăți.
  const open = useMemo(() => openDeadlines(items, today), [items, today]);
  const closing = useMemo(() => closingSoon(open, CLOSING_DAYS).slice(0, CLOSING_ROWS), [open]);
  const news = useMemo(() => {
    const above = new Set(closing.map((d) => d.item.key));
    return newsOrder(rankToday(items, today, updatedOn)).filter((p) => !above.has(p.key));
  }, [items, today, updatedOn, closing]);
  const datesOf = (kind: AziDeadline['kind']) => open.filter((d) => d.kind === kind).map((d) => d.date);
  const amend = datesOf('amendamente');
  const consult = datesOf('consultare-camera');

  // Senatul: consultările încă deschise azi, de la cea care se închide prima.
  const senOpen = useMemo(() => senat.filter((b) => b.deadline >= today).sort((a, b) => a.deadline.localeCompare(b.deadline) || b.score - a.score), [senat, today]);
  const senCounts: Record<RiskLevel, number> = { red: 0, yellow: 0, green: 0 };
  for (const b of senOpen) senCounts[b.level] += 1;
  const unread = cam.total - cam.counts.red - cam.counts.yellow - cam.counts.green;

  return (
    <>
      <Container className="pt-6 pb-10 sm:pt-10 lg:pt-14 lg:pb-16">
        <section aria-labelledby="hero-title" className="lg:grid lg:grid-cols-2 lg:items-end lg:gap-14">
          <div>
            <h1 id="hero-title" className="font-display text-[clamp(1.85rem,5.4vw,3.5rem)] font-normal leading-[1.04] tracking-[-0.025em] lg:text-[clamp(2.4rem,4vw,3.5rem)]">
              <span className="block text-muted">Stăm de strajă.</span>
              <span className="block font-medium text-ink">Să știi ce se pregătește.</span>
            </h1>
            <p className="mt-3 max-w-[50ch] text-base text-body sm:mt-5 sm:text-lg sm:leading-8">
              Modelele AI citesc proiectele de lege, spun pe înțeles ce schimbă și dau o notă de risc de la 0&nbsp;la&nbsp;10. Tu îți spui părerea la timp.
            </p>
          </div>
          <div className="mt-5 max-w-[40rem] sm:mt-7 lg:mt-0">
            <SearchBox variant="hero" />
            <p className="mt-2.5 hidden text-sm leading-6 text-muted sm:block">
              Încearcă{' '}
              {EXAMPLES.map((e, i) => (
                <Fragment key={e}>
                  <Link href={searchHref(e)} className="font-medium text-link underline decoration-1 underline-offset-4 hover:decoration-2">
                    {e}
                  </Link>
                  {i < EXAMPLES.length - 1 ? ', ' : ' '}
                </Fragment>
              ))}
              sau numele unui parlamentar.
            </p>
          </div>
        </section>

        <section id="interveni" aria-labelledby="interveni-title" className="mt-9 scroll-mt-20 lg:mt-12 lg:rounded-2xl lg:border lg:border-line lg:bg-surface lg:px-6 lg:pt-5 lg:pb-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 id="interveni-title" className="font-display text-[1.6rem] font-medium leading-tight tracking-[-0.015em] text-ink">
              Se închide curând
            </h2>
            {/* Când puține se închid în zilele astea, lista continuă după zi (closingSoon). */}
            {closing.length > 0 && closing.every((d) => d.days <= CLOSING_DAYS) && <p className="text-sm text-muted">riscul mai mare întâi</p>}
          </div>
          {closing.length ? (
            <ol className="mt-2 border-b border-line lg:grid lg:grid-cols-2 lg:gap-x-14">
              {closing.map((d) => (
                <DeadlineRow key={d.key} d={d} from="termene" action />
              ))}
            </ol>
          ) : (
            <p className="mt-2 border-y border-line py-5 text-[15px] text-body">Niciun termen deschis acum. Lista se reface în fiecare zi lucrătoare.</p>
          )}
          <Link href="/termene" className={`${linkCls} inline-flex min-h-12 items-center gap-1.5 text-[15px]`}>
            {open.length > closing.length ? `Toate cele ${countWord(open.length, 'termen deschis', 'termene deschise')}` : 'Unde poți interveni'}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </section>
      </Container>

      <Section id="noutati" title="Ce e nou" aside={`Actualizat ${weekday(updatedOn)}`}>
        <NewsList news={news} today={today} />
      </Section>

      {ALERTS_LIVE && (
        <section id="abonare" aria-labelledby="abonare-title" className="scroll-mt-20 border-t border-line bg-surface py-9 lg:py-14">
          <Container className="grid gap-4 lg:grid-cols-2 lg:items-center lg:gap-14">
            <div>
              <h2 id="abonare-title" className={h2Cls}>
                Proiectele noi, pe e-mail
              </h2>
              <p className="mt-2 max-w-[52ch] text-[15px] leading-relaxed text-body">
                Cel mult un e-mail pe zi lucrătoare, doar când apare ceva nou la Senat. Te dezabonezi dintr-un click.
              </p>
            </div>
            <SubscribeForm variant="compact" initialLevel="all" from="acasa" />
          </Container>
        </section>
      )}

      <Section id="cum" title="Cum funcționează">
        <ol className="grid border-t border-line-strong lg:grid-cols-3 lg:gap-x-12">
          {STEPS.map((s, i) => (
            <li key={s.title} className="grid grid-cols-[32px_minmax(0,1fr)] gap-x-3 border-b border-line py-4 lg:border-b-0 lg:py-6">
              <span aria-hidden className="font-display text-[1.6rem] leading-none font-semibold text-muted">
                {i + 1}
              </span>
              <div>
                <h3 className="text-[17px] leading-snug font-semibold text-ink">{s.title}</h3>
                <p className="mt-1 text-[15px] leading-relaxed text-body">{s.text}</p>
                {s.legend && (
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-body">
                    <span className="inline-flex items-center gap-1.5">
                      <Glyph level="red" /> ridicat: de la 6,8
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Glyph level="yellow" /> moderat: de la 3,8
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Glyph level="green" /> redus: sub 3,8
                    </span>
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-4 max-w-[68ch] text-[15px] leading-relaxed text-body">
          Nota e o evaluare AI, nu un verdict juridic: verde nu înseamnă „lege bună”.{' '}
          <Link href="/metodologie" className={linkCls}>
            Metodologia și întrebări frecvente
          </Link>
        </p>
      </Section>

      <Section id="camere" title="Senatul și Camera, pe scurt">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-10">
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
                cam.onlyChatGpt > 0 && `${countWord(cam.onlyChatGpt, 'proiect are', 'proiecte au').replace(/^\d+/, nr(cam.onlyChatGpt))} deocamdată doar analiza ChatGPT.`,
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
      </Section>

      {/* Subsolul are deja un spațiu mare deasupra. */}
      <Section id="mai-departe" title="Mai departe" className="pb-0 lg:pb-0">
        <ul className="grid border-t border-line-strong sm:grid-cols-2 sm:gap-x-10 lg:grid-cols-3 lg:gap-x-12">
          {MORE.map(({ href, title, text, track }) => {
            const A = href === '/acte' ? 'a' : Link;
            return (
              <li key={href} className="border-b border-line">
                <A href={href} {...track} className="group flex h-full items-center justify-between gap-4 py-3">
                  <span>
                    <span className="block text-[16px] leading-snug font-semibold text-ink underline-offset-4 group-hover:underline">{title}</span>
                    <span className="mt-0.5 block text-sm leading-snug text-muted">{text}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted transition-colors group-hover:text-ink" aria-hidden />
                </A>
              </li>
            );
          })}
        </ul>
      </Section>
    </>
  );
}
