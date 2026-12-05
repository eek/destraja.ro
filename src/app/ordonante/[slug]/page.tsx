import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ExternalLink, FileText } from 'lucide-react';
import { getOugAnalysis, getOugApprovals, getOugItems, getOugPageSlugs, getOugStates, ougLabel } from '@/lib/ordonante';
import { isStale, staleness } from '@/lib/fresh';
import { getBalance } from '@/lib/balance';
import { RISK } from '@/lib/risk';
import { formatDateRo } from '@/lib/format';
import { trackAttrs } from '@/lib/analytics';
import { Container, RiskChip, linkCls, panel } from '@/components/ui';
import RiskInfo from '@/components/bills/RiskInfo';
import ModelsVerdict from '@/components/bills/ModelsVerdict';
import ScoreTrajectory, { ScoreHistory } from '@/components/bills/ScoreTrajectory';
import StaleNote from '@/components/bills/StaleNote';
import BillBalance from '@/components/bills/BillBalance';
import { BillHeaderStatus, FreshnessStatus } from '@/components/bills/BillHeaderStatus';
import { OugStateChip, UnrelatedFlag } from '@/components/ordonante/OugList';
import UnrelatedChanges from '@/components/ordonante/UnrelatedChanges';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

// O pagină pentru fiecare ordonanță analizată; celelalte duc, din listă, la textul lor din biblioteca actelor (/acte).
export async function generateStaticParams() {
  return (await getOugPageSlugs()).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const [item, analysis] = await Promise.all([getOugItems().then((xs) => xs.find((x) => x.slug === slug)), getOugAnalysis(slug)]);
  if (!item || !analysis) return { title: 'Ordonanță negăsită' };
  const title = `${ougLabel(item)}: ${analysis.consensus.plainTitle}`;
  const description = analysis.consensus.citizenOneLiner || analysis.consensus.summaryTlDr;
  return { title, description, alternates: { canonical: `/ordonante/${slug}` }, openGraph: { title, description } };
}

export default async function OugPage({ params }: PageProps) {
  const { slug } = await params;
  const [items, analysis, states, approvals, balance] = await Promise.all([getOugItems(), getOugAnalysis(slug), getOugStates(), getOugApprovals(), getBalance(slug)]);
  const item = items.find((x) => x.slug === slug);
  if (!item || !analysis) notFound();
  const c = analysis.consensus;
  const fresh = staleness(slug);
  const state = states.items[slug] ?? null;
  const approval = approvals.get(slug) ?? null;
  const label = ougLabel(item);
  const portal = item.portalId ? `https://legislatie.just.ro/Public/DetaliiDocument/${item.portalId}` : null;
  const unrelated = c.unrelated?.items.map((u) => u.act) ?? [];

  return (
    <Container className="max-w-[920px] py-8 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link href={item.year === items[0]?.year ? '/ordonante' : `/ordonante/an/${item.year}`} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-body hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Toate ordonanțele din {item.year}
        </Link>
        {portal && (
          <a
            href={portal}
            target="_blank"
            rel="noopener noreferrer"
            {...trackAttrs('official_source_open', { bill_id: label, source: 'portal_legislativ' })}
            className="inline-flex min-h-11 w-full items-center gap-1 text-muted underline underline-offset-4 hover:text-ink sm:w-auto"
          >
            {label} pe legislatie.just.ro <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        )}
      </div>

      <article className="mt-4">
        <header className={`${panel} overflow-hidden shadow-[var(--shadow-card)]`}>
          <div className={`h-1.5 ${RISK[c.riskLevel].fill}`} aria-hidden />
          <div className="p-6 sm:p-9">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="inline-flex items-center gap-0.5">
                <RiskChip level={c.riskLevel} score={c.riskScore} size="md" />
                <RiskInfo />
              </span>
              <OugStateChip row={{ state }} />
              <span className="tabular-nums text-muted">
                {label} · din {formatDateRo(item.date)}
              </span>
            </div>
            <BillHeaderStatus>
              <FreshnessStatus
                analysis={{ ...analysis, baseline: analysis.baseline && { ...analysis.baseline, included: Boolean(analysis.baseline.articlesShown) } }}
                fresh={fresh}
                has={{ versions: false, balance: Boolean(balance) }}
                law="textul de dinainte al articolelor modificate"
              />
            </BillHeaderStatus>
            <ScoreTrajectory analysis={analysis} />
            <h1 className="font-display mt-5 text-[clamp(1.7rem,3.6vw,2.6rem)] font-normal leading-[1.15]">{c.plainTitle}</h1>
            {c.citizenOneLiner && <p className="mt-4 text-[17px] font-semibold leading-7 text-ink sm:text-lg sm:leading-8">{c.citizenOneLiner}</p>}
            <p className="mt-3 text-[16px] leading-7 text-body">{c.summaryTlDr}</p>
            {unrelated.length > 0 && (
              <a href="#fara-legatura" className="mt-4 block w-fit hover:opacity-90">
                <UnrelatedFlag acts={unrelated} />
              </a>
            )}
            <p className="mt-4 text-sm leading-6 text-muted">
              Titlul oficial: Ordonanța de urgență a Guvernului nr. {item.n}/{item.year} {item.title}
            </p>
            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-5 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-muted">Adoptată de Guvern</dt>
                <dd className="font-semibold text-ink">{formatDateRo(item.date)}</dd>
              </div>
              <div>
                <dt className="text-muted">Monitorul Oficial</dt>
                <dd className="font-semibold text-ink">{item.mo ? `nr. ${item.mo.number}${item.mo.bis ? ' bis' : ''} din ${formatDateRo(item.mo.date)}` : '–'}</dd>
              </div>
              <div>
                <dt className="text-muted">În vigoare de la</dt>
                <dd className="font-semibold text-ink">{item.inForce ? formatDateRo(item.inForce) : '–'}</dd>
              </div>
              <div>
                <dt className="text-muted">{approval?.kind === 'respingere' ? 'Legea de respingere' : 'Legea de aprobare'}</dt>
                <dd className="font-semibold text-ink">
                  {approval ? (
                    approval.href ? (
                      <Link href={approval.href} className="underline decoration-line-strong underline-offset-4 hover:text-link">
                        {approval.numar}
                      </Link>
                    ) : (
                      <a href={approval.url} target="_blank" rel="noopener noreferrer" className="underline decoration-line-strong underline-offset-4 hover:text-link">
                        {approval.numar}
                      </a>
                    )
                  ) : (
                    'Încă nu e la Cameră'
                  )}
                  {approval && <span className="block text-xs font-normal text-muted">{approval.stadiu}</span>}
                </dd>
              </div>
            </dl>
          </div>
        </header>

        <UnrelatedChanges data={c.unrelated} />

        <ModelsVerdict score={c.riskScore} level={c.riskLevel} council={analysis.council} slug={slug}>
          <ScoreHistory analysis={analysis} />
          {isStale(fresh.analysis) && <StaleNote text="Textul ordonanței sau al legilor pe care le modifică s-a schimbat de la această analiză; se actualizează." />}
        </ModelsVerdict>
        {balance && <BillBalance data={balance} level={c.riskLevel} stale={isStale(fresh.balance)} docOf="ordonanței" />}

        <section aria-labelledby="realitate" className="mt-6 grid gap-4 md:grid-cols-2">
          <h2 id="realitate" className="sr-only">
            Ce spune Guvernul și ce face ordonanța
          </h2>
          <div className="rounded-2xl bg-sunken p-6">
            <h3 className="text-sm font-semibold text-ink">Ce spune Guvernul</h3>
            <p className="mt-2 text-[15px] leading-7 text-body">{c.initiatorClaim}</p>
          </div>
          <div className={`rounded-2xl p-6 ${c.riskLevel === 'red' ? 'bg-risk-red-soft' : c.riskLevel === 'yellow' ? 'bg-risk-amber-soft' : 'bg-risk-green-soft'}`}>
            <h3 className={`text-sm font-semibold ${RISK[c.riskLevel].text}`}>Ce face ordonanța în realitate</h3>
            <p className="mt-2 text-[15px] leading-7 text-ink">{c.realityCheck}</p>
          </div>
        </section>

        <section aria-labelledby="documente" className="mt-12">
          <h2 id="documente" className="font-display text-2xl font-normal sm:text-3xl">
            Textul și documentele
          </h2>
          <ul className="mt-4 space-y-3 text-[15px] leading-7 text-body">
            <li className="flex items-start gap-2">
              <FileText className="mt-1.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
              <span>
                <a href={`/acte/${slug}`} className={linkCls}>
                  Textul ordonanței
                </a>{' '}
                în biblioteca actelor, cu forma publicată în Monitorul Oficial și legăturile spre actele pe care le modifică.
              </span>
            </li>
            {item.nf && (
              <li className="flex items-start gap-2">
                <FileText className="mt-1.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                <span>
                  <a href={item.nf} target="_blank" rel="noopener noreferrer" className={linkCls}>
                    Nota de fundamentare
                  </a>{' '}
                  pe gov.ro: de ce spune Guvernul că a fost nevoie de ordonanță și ce costă.
                </span>
              </li>
            )}
            {approval && (
              <li className="flex items-start gap-2">
                <FileText className="mt-1.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                <span>
                  {approval.kind === 'respingere' ? 'Legea de respingere' : 'Legea de aprobare'},{' '}
                  {approval.href ? (
                    <Link href={approval.href} className={linkCls}>
                      {approval.numar}
                    </Link>
                  ) : (
                    <a href={approval.url} target="_blank" rel="noopener noreferrer" className={linkCls}>
                      {approval.numar} pe cdep.ro
                    </a>
                  )}
                  : {approval.stadiu}. Parlamentul poate aproba ordonanța așa cum e, o poate modifica sau o poate respinge.
                </span>
              </li>
            )}
          </ul>
          <p className="mt-6 text-xs leading-5 text-muted">
            Analiza a citit textul publicat în Monitorul Oficial, de pe Portalul Legislativ{item.nf ? ', nota de fundamentare de pe gov.ro' : ''} și, unde s-a putut,
            articolele modificate așa cum erau înainte de ordonanță. Copie informativă; textul oficial e cel din Monitorul Oficial.
          </p>
        </section>
      </article>
    </Container>
  );
}
