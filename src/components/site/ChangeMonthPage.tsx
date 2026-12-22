import Link from '@/components/site/Link';
import { ArrowRight } from 'lucide-react';
import type { Change, ChangeKind } from '@/lib/changelog';
import { changeMonths, splitLead } from '@/lib/changelog-months';
import { countWord, formatDateRo } from '@/lib/format';
import Linked from '@/components/links/Linked';
import { Container, linkCls } from '@/components/ui';
import ChangelogShot from './ChangelogShot';

// Etichete neutre: roșul, galbenul și verdele înseamnă riscul unui proiect, nu felul schimbării.
const KIND: Record<ChangeKind, { label: string; cls: string }> = {
  nou: { label: 'Nou', cls: 'bg-brand text-on-brand' },
  schimbat: { label: 'Schimbat', cls: 'bg-brand-soft text-ink' },
  corectat: { label: 'Corectat', cls: 'border border-line-strong text-body' },
};

const textCls = 'max-w-[65ch] text-[15.5px] leading-7 text-body';

function Entry({ c, date }: { c: Change; date: string }) {
  const [lead, rest] = splitLead(c.text);
  return (
    <li className={c.shot ? 'grid gap-x-8 gap-y-4 sm:grid-cols-[minmax(0,1fr)_15rem] lg:grid-cols-[minmax(0,1fr)_18rem]' : undefined}>
      <div>
        <h3 className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${KIND[c.kind].cls}`}>{KIND[c.kind].label}</span>
          <span className="font-display text-[1.3rem] leading-snug text-ink">{c.title}</span>
        </h3>
        <p className={`${textCls} mt-2`}>
          <Linked text={lead} />
        </p>
        <div className="flex flex-wrap items-start gap-x-6">
          {rest && (
            <details className="group/more open:basis-full">
              <summary className={`${linkCls} inline-flex min-h-11 cursor-pointer list-none items-center text-sm [&::-webkit-details-marker]:hidden`}>
                <span className="group-open/more:hidden">Mai mult</span>
                <span className="hidden group-open/more:inline">Mai puțin</span>
                <span className="sr-only">: {c.title}</span>
              </summary>
              <p className={`${textCls} mb-1`}>
                <Linked text={rest} />
              </p>
            </details>
          )}
          {c.link && (
            <Link href={c.link.href} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-link underline underline-offset-4 hover:decoration-2">
              {c.link.label}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          )}
        </div>
      </div>
      {c.shot && (
        <div className="max-w-sm sm:max-w-none sm:pt-1">
          <ChangelogShot shot={c.shot} title={c.title} date={date} />
        </div>
      )}
    </li>
  );
}

/** O lună din „Ce e nou”: /noutati (cea mai nouă) sau /noutati/<AAAA-LL>, cu legături spre celelalte luni și spre jurnal. */
export default function ChangeMonthPage({ month }: { month: string }) {
  const months = changeMonths();
  const current = months.find((m) => m.key === month)!;
  const latest = months[0];
  const isLatest = current === latest;
  return (
    <Container className="py-12 sm:py-16">
      <div className="max-w-3xl">
        <h1 className="font-display text-[clamp(2.4rem,5vw,4rem)] font-normal leading-[1.05]">{isLatest ? 'Ce e nou' : `Ce era nou în ${current.label}`}</h1>
        <p className="mt-5 text-lg leading-8 text-body">
          Ce am adăugat, schimbat sau corectat pe site în {current.label}, cel mai nou întâi. Capturile arată cum era site-ul în ziua respectivă; le mărești
          cu un clic. Dacă vezi ceva greșit sau vrei să urmărim și altceva, scrie-ne la{' '}
          <a href="mailto:contact@destraja.ro" className={linkCls}>
            contact@destraja.ro
          </a>
          .
        </p>
      </div>

      <ol className="mt-12 max-w-5xl">
        {current.days.map((day) => (
          <li key={day.date} className="grid gap-x-8 gap-y-3 border-t border-line py-8 md:grid-cols-[9rem_minmax(0,1fr)]">
            <h2 className="pt-0.5 text-sm font-semibold tabular-nums text-muted">
              <time dateTime={day.date}>{formatDateRo(day.date)}</time>
            </h2>
            <ul className="space-y-7">
              {day.items.map((c) => (
                <Entry key={c.title} c={c} date={day.date} />
              ))}
            </ul>
          </li>
        ))}
      </ol>

      {/* #jurnal-complet: legăturile vechi spre jurnalul care stătea aici. */}
      <nav id="jurnal-complet" aria-labelledby="alte-luni" className="mt-8 max-w-5xl scroll-mt-24 border-t border-line pt-8">
        <h2 id="alte-luni" className="font-display text-2xl font-normal">
          Celelalte luni
        </h2>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {[
            ...months.filter((m) => m !== current).map((m) => ({ href: m === latest ? '/noutati' : `/noutati/${m.key}`, label: m.label, note: countWord(m.count, 'schimbare', 'schimbări') })),
            { href: '/noutati/jurnal', label: 'Jurnalul complet', note: 'fiecare schimbare din cod, câte un rând' },
          ].map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="flex min-h-12 flex-wrap items-center justify-between gap-x-6 py-2 hover:bg-sunken">
                <span className="font-semibold text-link underline underline-offset-4 first-letter:uppercase">{l.label}</span>
                <span className="text-sm tabular-nums text-muted">{l.note}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </Container>
  );
}
