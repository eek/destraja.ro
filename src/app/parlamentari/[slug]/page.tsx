import { notFound } from 'next/navigation';
import Link from '@/components/site/Link';
import type { Metadata } from 'next';
import { ArrowDown, ArrowLeft } from 'lucide-react';
import { getAllBillsLite } from '@/lib/bills';
import { byRiskDesc, mpKey } from '@/lib/stats';
import { getAmendmentsByMp, getCdepSigned } from '@/lib/cdep';
import { partyFullName } from '@/lib/site';
import { RISK, RISK_LEVELS, levelFromScore } from '@/lib/risk';
import { countWord, fmt, formatDateRo } from '@/lib/format';
import { Container, PartyTag, RiskDot, panel } from '@/components/ui';
import BillGrid from '@/components/bills/BillGrid';
import MpContactPanel from '@/components/mps/MpContactPanel';
import RiskInfo from '@/components/bills/RiskInfo';
import { getMpContact } from '@/lib/mp-contacts';
import MpVotes from '@/components/mps/MpVotes';
import { EFFECT, Mark } from '@/components/camera/effect';
import { getMpStats } from '@/lib/mp-pages';
import { getGroupHistory, getVotesByMp } from '@/lib/votes';
import { formerGroups } from '@/lib/votes-groups';
import type { MpAmendment } from '@/lib/cdep';
import { getSignedByMp } from '@/lib/signed';
import SignedBills from '@/components/mps/SignedBills';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

async function load(slug: string) {
  const bills = await getAllBillsLite();
  const chamber = await getCdepSigned();
  const mpStats = await getMpStats();
  const mp = mpStats.find((m) => m.slug === slug);
  return { bills, chamber, mpStats, mp };
}

export async function generateStaticParams() {
  return (await getMpStats()).map((m) => ({ slug: m.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { mp } = await load((await params).slug);
  if (!mp) return { title: 'Parlamentar negăsit' };
  const title = `${mp.name} (${mp.party})`;
  const ended = (await getMpContact(mp.name))?.endedOn;
  const role = mp.role && `, ${mp.role}${ended ? ` până pe ${formatDateRo(ended)}` : ''}`;
  const description = `${mp.name}${role}, ${mp.party}, a semnat ${countWord(mp.billsCount, 'proiect analizat', 'proiecte analizate')} de noi la Senat și la Camera Deputaților: ${mp.redCount} cu risc ridicat, ${mp.yellowCount} moderat și ${mp.greenCount} redus.`;
  return { title, description, alternates: { canonical: `/parlamentari/${mp.slug}` }, openGraph: { title: `${title} · destrajă.ro`, description } };
}

export default async function MpPage({ params }: PageProps) {
  const { bills, chamber, mpStats, mp } = await load((await params).slug);
  if (!mp) notFound();

  const ids = new Set(mp.billIds);
  const own = bills.filter((b) => ids.has(b.id)).sort(byRiskDesc);
  const ownChamber = chamber.filter((b) => ids.has(b.id)).sort(byRiskDesc);
  const contact = await getMpContact(mp.name);
  const admitted = ((await getAmendmentsByMp()).get(mp.slug) ?? []).filter((a) => a.status === 'admis');
  const votes = (await getVotesByMp()).get(mp.slug) ?? [];
  const signed = (await getSignedByMp()).byMp.get(mp.slug) ?? [];
  // Restul celor două liste lungi, încărcat la cerere (src/app/parlamentari/[slug]/liste.json/route.ts).
  const lists = `/parlamentari/${mp.slug}/liste.json`;

  const shared = new Map<string, number>();
  for (const b of [...own, ...ownChamber]) {
    for (const key of new Set(b.initiators.map((i) => mpKey(i.name)))) {
      if (key !== mp.slug) shared.set(key, (shared.get(key) ?? 0) + 1);
    }
  }
  const bySlug = new Map(mpStats.map((m) => [m.slug, m]));
  const cosigners = [...shared.entries()]
    .map(([key, n]) => ({ mp: bySlug.get(key)!, n }))
    .filter((x) => x.mp)
    .sort((a, b) => b.n - a.n || a.mp.name.localeCompare(b.mp.name, 'ro'))
    .slice(0, 10);

  const role = mp.role === 'senator' ? 'Senator' : mp.role === 'deputat' ? 'Deputat' : mp.role;
  const before = formerGroups((await getGroupHistory()).get(mp.slug) ?? [], mp.party);
  const levels = { red: mp.redCount, yellow: mp.yellowCount, green: mp.greenCount };

  return (
    <Container className="py-8 sm:py-12">
      <Link href="/parlamentari" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-body hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Toți parlamentarii
      </Link>

      <header className="mt-4 grid gap-8 border-b border-line pb-10 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <h1 className="font-display text-[clamp(2.2rem,5vw,3.8rem)] font-normal leading-[1.05]">{mp.name}</h1>
          <p className="mt-4 flex flex-wrap items-center gap-2 text-base text-body">
            <PartyTag party={mp.party} />
            {role && (contact?.endedOn ? `${role} până pe ${formatDateRo(contact.endedOn)} · ` : `${role} · `)}
            {partyFullName(mp.party)}
          </p>
          {before.length > 0 && (
            <p className="mt-2 max-w-[60ch] text-sm leading-6 text-muted">
              Înainte, după voturile din plen: {before.map((g) => `${g.group} până în ${monthYear(g.until)}`).join(', ')}.
            </p>
          )}
          {votes.length > 0 && (
            <a href="#voturi-title" className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-link underline underline-offset-4 hover:decoration-2">
              Vezi cum a votat: {countWord(votes.length, 'vot', 'voturi')} în plen
              <ArrowDown className="h-3.5 w-3.5" aria-hidden />
            </a>
          )}
        </div>
        <dl className="grid grid-cols-3 gap-x-8 gap-y-4 sm:grid-cols-5">
          <div className="flex flex-col-reverse">
            <dt className="text-sm text-muted">proiecte analizate</dt>
            <dd className="text-3xl font-semibold tabular-nums text-ink">{mp.billsCount}</dd>
          </div>
          {RISK_LEVELS.map((l) => (
            <div key={l} className="flex flex-col-reverse">
              <dt className="text-sm text-muted">{RISK[l].short}</dt>
              <dd className={`flex items-center gap-2 text-3xl font-semibold tabular-nums ${RISK[l].text}`}>
                <RiskDot level={l} className="h-2.5 w-2.5" />
                {levels[l]}
              </dd>
            </div>
          ))}
          <div className="flex flex-col-reverse">
            <dt className="flex items-center gap-0.5 text-sm text-muted">
              scor mediu
              <RiskInfo className="-my-1" />
            </dt>
            <dd className={`text-3xl font-semibold tabular-nums ${RISK[levelFromScore(mp.avgRiskScore)].text}`}>{fmt(mp.avgRiskScore)}</dd>
          </div>
        </dl>
      </header>

      <WentWell
        green={[
          ...own.filter((b) => b.analysis.consensus.riskLevel === 'green').map((b) => ({ id: b.id, href: `/legi/${b.slug}`, title: b.analysis.consensus.plainTitle })),
          ...ownChamber.filter((b) => b.analysis.consensus.riskLevel === 'green').map((b) => ({ id: b.id, href: `/camera/${b.slug}`, title: b.analysis.consensus.plainTitle })),
        ]}
        passed={ownChamber.filter((b) => b.passed).map((b) => ({ id: b.id, href: `/camera/${b.slug}`, title: b.analysis.consensus.plainTitle }))}
        improved={ownChamber
          .filter((b) => b.textChange?.direction === 'mai_putin_riscant')
          .map((b) => ({ id: b.id, href: `/camera/${b.slug}`, title: b.analysis.consensus.plainTitle }))}
      />

      <Amendments admitted={admitted} />

      <MpContactPanel mp={mp} contact={contact} topBill={own[0]} />

      <section aria-labelledby="proiecte-title" className="mt-12">
        <h2 id="proiecte-title" className="font-display text-3xl font-normal">
          Proiectele semnate
        </h2>
        <p className="mt-2 max-w-[70ch] text-sm leading-6 text-muted">
          Semnătura arată cine a inițiat proiectul, nu cum va vota.
          {own.length > 0 && ' Întâi cele din consultarea Senatului, ordonate după risc, apoi toate proiectele pe care le-a semnat, pe ani.'}
        </p>
        {own.length > 0 && (
          <>
            <h3 className="mt-6 mb-4 text-lg font-semibold text-ink">În consultare la Senat</h3>
            <BillGrid bills={own} />
          </>
        )}
        <SignedBills rows={signed} analysedCount={mp.billsCount} src={lists} />
        <p className="mt-6 max-w-[70ch] text-xs leading-5 text-muted">
          Lista cuprinde proiectele din consultarea Senatului și fișele Camerei Deputaților pe care le avem: toate proiectele
          înregistrate din 2026 încoace și, din anii dinainte (de la 2020), cele încă în dezbatere sau pe care le urmăream deja. Proiectele
          mai vechi deja votate nu sunt încă aici. O semnătură dintr-o legislatură trecută intră pe pagină doar când suntem siguri
          că e același om; cum verificăm, pe{' '}
          <Link href="/metodologie#parlamentari" className="font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2">
            pagina metodologiei
          </Link>
          .
        </p>
      </section>

      <MpVotes votes={votes} role={mp.role} src={lists} />

      {cosigners.length > 0 && (
        <section aria-labelledby="cosemnatari-title" className={`${panel} mt-12 p-5 sm:p-7`}>
          <h2 id="cosemnatari-title" className="text-lg font-semibold text-ink">
            Semnează des împreună cu
          </h2>
          <ul className="mt-4 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
            {cosigners.map(({ mp: c, n }) => (
              <li key={c.slug} className="border-b border-line last:border-0 sm:[&:nth-last-child(2)]:border-0">
                <Link href={`/parlamentari/${c.slug}`} className="group flex min-h-12 items-center justify-between gap-3 py-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-semibold text-ink group-hover:underline group-hover:underline-offset-4">{c.name}</span>
                    <PartyTag party={c.party} />
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted">{countWord(n, 'proiect comun', 'proiecte comune')}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Container>
  );
}

const monthYear = (iso: string) => new Intl.DateTimeFormat('ro-RO', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

/**
 * Amendamentele admise, fără judecată: comisia le-a acceptat, dar asta nu spune dacă textul a ieșit mai bun. La cele găsite
 * în comparația formelor arătăm amândouă numerele, și cele care l-au făcut mai bun, și cele care l-au făcut mai rău.
 */
function Amendments({ admitted }: { admitted: MpAmendment[] }) {
  if (!admitted.length) return null;
  const has = (a: MpAmendment, e: 'mai_bine' | 'mai_rau') => a.effects.includes(e);
  const known = admitted.filter((a) => a.effects.length);
  const count = (better: boolean, worse: boolean) => known.filter((a) => has(a, 'mai_bine') === better && has(a, 'mai_rau') === worse).length;
  const effects = [
    [count(true, false), 'l-a făcut mai bun', 'l-au făcut mai bun'],
    [count(false, true), 'l-a făcut mai rău', 'l-au făcut mai rău'],
    [count(true, true), 'l-a făcut și mai bun, și mai rău', 'l-au făcut și mai bun, și mai rău'],
    [count(false, false), 'l-a lăsat cam la fel', 'l-au lăsat cam la fel'],
  ] as const;
  const parts = effects.filter(([n]) => n > 0).map(([n, one, many]) => (n === 1 ? `unul ${one}` : `${n} ${many}`));
  return (
    <section aria-labelledby="amendamente-title" className="mt-10">
      <h2 id="amendamente-title" className="font-display text-3xl font-normal">
        Amendamente admise: <span className="tabular-nums">{admitted.length}</span>
      </h2>
      <p className="mt-2 max-w-[70ch] text-[15px] leading-7 text-body">
        Propuse de el sau de ea, singur ori împreună cu alții, și acceptate de comisie.
        {known.length > 0 &&
          ` La ${countWord(known.length, 'amendament', 'amendamente')} am putut vedea ce s-a schimbat în text, comparând formele proiectului: ${parts.join(', ')}.`}
      </p>
      <ul className={`${panel} mt-5 divide-y divide-line`}>
        {[...known, ...admitted.filter((a) => !a.effects.length)].slice(0, 3).map((a, i) => (
          <li key={i} className="px-4 py-3.5 sm:px-6">
            <Link href={`/camera/${a.slug}#amendamente`} className="line-clamp-2 text-[15px] font-semibold leading-6 text-ink underline-offset-4 hover:underline">
              {a.summary}
            </Link>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span className="tabular-nums">{a.billId}</span>
              {a.effects.map((e) => (
                <span key={e} className="inline-flex items-center gap-1.5">
                  <Mark effect={e} />
                  {EFFECT[e].label}
                </span>
              ))}
            </p>
          </li>
        ))}
        {admitted.length > 3 && <li className="px-4 py-3 text-xs text-muted sm:px-6">și încă {admitted.length - 3}, pe paginile proiectelor</li>}
      </ul>
    </section>
  );
}

type Pick = { id: string; href: string; title: string };

/**
 * Ce a mers bine: proiectele cu risc redus, cele devenite lege și cele care au ieșit mai bune de la Senat sau de la Cameră.
 * Pagina unui parlamentar nu trebuie să arate doar riscurile din ce a semnat.
 */
function WentWell({ green, passed, improved }: { green: Pick[]; passed: Pick[]; improved: Pick[] }) {
  // „24 de proiecte”, dar „3 proiecte”: cifra stă mare, separat, așa că „de” trece în etichetă.
  const de = (n: number) => (n % 100 >= 20 || (n >= 100 && n % 100 === 0) ? 'de ' : '');
  const tiles = [
    { n: green.length, label: `${de(green.length)}${green.length === 1 ? 'proiect' : 'proiecte'} cu risc redus`, note: 'Semnate de el sau de ea; cele trei modele le văd cu risc redus.', items: green },
    { n: passed.length, label: `${de(passed.length)}${passed.length === 1 ? 'proiect devenit' : 'proiecte devenite'} lege`, note: 'Sau ajunse la promulgare.', items: passed },
    { n: improved.length, label: `${de(improved.length)}${improved.length === 1 ? 'proiect ieșit mai bun' : 'proiecte ieșite mai bune'}`, note: 'Textul adoptat de Senat sau de Cameră e mai puțin riscant decât cel inițial.', items: improved },
  ].filter((t) => t.n > 0);
  if (!tiles.length) return null;
  return (
    <section aria-labelledby="bine-title" className="mt-10">
      <h2 id="bine-title" className="font-display text-3xl font-normal">
        Ce a mers bine
      </h2>
      <ul className="mt-5 grid gap-4 md:grid-cols-3">
        {tiles.map((t) => (
          <li key={t.label} className="rounded-2xl border border-line bg-surface p-5">
            <p className="flex items-baseline gap-2">
              <span className="font-display text-4xl font-semibold tabular-nums text-risk-green-text">{t.n}</span>
              <span className="font-semibold text-ink">{t.label}</span>
            </p>
            <p className="mt-1 text-sm text-muted">{t.note}</p>
            <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
              {t.items.slice(0, 3).map((b, i) => (
                // Cheia ajunge în datele React din HTML; „/camera/plx-122-2026-0” arăta ca o adresă și Google o încerca (404).
                <li key={i}>
                  <Link href={b.href} className="line-clamp-2 text-sm font-semibold leading-snug text-ink underline-offset-4 hover:underline">
                    {b.title}
                  </Link>
                </li>
              ))}
              {t.items.length > 3 && <li className="text-xs text-muted">și încă {t.items.length - 3}, în lista de mai jos</li>}
            </ul>
          </li>
        ))}
      </ul>
      {improved.length > 0 && (
        <p className="mt-3 max-w-[70ch] text-xs leading-5 text-muted">
          Când un proiect iese mai bun de la Senat sau de la Cameră, schimbarea o fac de obicei comisiile, prin amendamente. La proiectele de la
          Cameră, pe pagina fiecăruia vezi cine a propus fiecare amendament.
        </p>
      )}
    </section>
  );
}
