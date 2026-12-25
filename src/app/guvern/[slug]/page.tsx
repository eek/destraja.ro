import type { Metadata } from 'next';
import Link from '@/components/site/Link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ExternalLink, FileText } from 'lucide-react';
import { getGuvernAnalysis, getGuvernIndex, officialTitle, projectDescription, roDeadline, tipLabel } from '@/lib/guvern';
import { getOugAnalysis } from '@/lib/ordonante';
import { pressSummary } from '@/lib/bills';
import { getGuvernNews } from '@/lib/guvern-press';
import { getDraftRelatedActs, relatedCount } from '@/lib/related';
import { RISK } from '@/lib/risk';
import { formatDateRo, todayISO } from '@/lib/format';
import { dayDiff } from '@/lib/cdep-text';
import { trackAttrs } from '@/lib/analytics';
import { Container, RiskChip, linkCls, panel } from '@/components/ui';
import RiskInfo from '@/components/bills/RiskInfo';
import ModelsDisagree from '@/components/bills/ModelsDisagree';
import ModelsVerdict from '@/components/bills/ModelsVerdict';
import LiveDeadline from '@/components/bills/LiveDeadline';
import BillNews, { PressLink } from '@/components/bills/BillNews';
import RelatedActs, { RelatedActsLink } from '@/components/bills/RelatedActs';
import OpenUntil from '@/components/camera/OpenUntil';
import { PrimaryAction } from '@/components/bills/BillActions';
import GuvernConsultation from '@/components/guvern/GuvernConsultation';
import GuvernPublicat from '@/components/guvern/GuvernPublicat';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

// O pagină pentru fiecare proiect din index, deschis sau încheiat: după termen, pagina rămâne, cu analiza și documentele.
export async function generateStaticParams() {
  return (await getGuvernIndex()).proiecte.map((p) => ({ slug: p.slug }));
}

const host = (url: string) => new URL(url).host.replace(/^www\./, '');

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const [p, analysis] = await Promise.all([getGuvernIndex().then((x) => x.proiecte.find((y) => y.slug === slug)), getGuvernAnalysis(slug)]);
  if (!p) return { title: 'Proiect negăsit' };
  const title = analysis?.consensus.plainTitle ?? officialTitle(p.titlu);
  const description = analysis?.consensus.summaryTlDr ?? projectDescription(p, todayISO());
  return { title, description, alternates: { canonical: `/guvern/${slug}` }, openGraph: { title, description } };
}

/** Un document de pe pagina ministerului, cu formatul și ce n-am putut citi din el. */
function docNote(d: { format?: string; stare?: string; pagini?: number }) {
  const parts = [d.format?.toUpperCase(), d.pagini ? `${d.pagini} ${d.pagini === 1 ? 'pagină' : 'pagini'}` : null, d.stare === 'scanat' ? 'scanat, necitit de modele' : null];
  return parts.filter(Boolean).join(', ');
}

export default async function GuvernProjectPage({ params }: PageProps) {
  const { slug } = await params;
  const [index, analysis] = await Promise.all([getGuvernIndex(), getGuvernAnalysis(slug)]);
  const p = index.proiecte.find((x) => x.slug === slug);
  if (!p) notFound();
  const c = analysis?.consensus ?? null;
  const [news, related] = await Promise.all([getGuvernNews(slug, p.publicat), getDraftRelatedActs(slug)]);
  const builtOn = todayISO();
  const days = dayDiff(p.termen, builtOn);
  const title = officialTitle(p.titlu);
  const read = p.documente.some((d) => d.stare === 'text');
  // Ce a primit analiza, nu ce documente există acum: la unele proiecte nota n-a ajuns la modele.
  const memoRead = Boolean(analysis?.coverage?.memoChars);
  const act = p.publicatCa;
  // Doar ordonanțele analizate au pagină la /ordonante.
  const ougPage = Boolean(act && (await getOugAnalysis(act.slug)));

  return (
    <Container className="max-w-[920px] py-8 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link href="/guvern" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-body hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Toate proiectele de la ministere
        </Link>
        <a
          href={p.pagina}
          target="_blank"
          rel="noopener noreferrer"
          {...trackAttrs('official_source_open', { bill_id: slug, source: 'minister_page' })}
          className="inline-flex min-h-11 w-full items-center gap-1 text-muted underline underline-offset-4 hover:text-ink sm:w-auto"
        >
          Proiectul pe {host(p.pagina)} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      </div>

      <article className="mt-4">
        <header className={`${panel} overflow-hidden shadow-[var(--shadow-card)]`}>
          {c && <div className={`h-1.5 ${RISK[c.riskLevel].fill}`} aria-hidden />}
          <div className="p-6 sm:p-9">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              {c && (
                <span className="inline-flex items-center gap-0.5">
                  <RiskChip level={c.riskLevel} score={c.riskScore} size="md" />
                  <RiskInfo />
                </span>
              )}
              <span className="text-muted">
                {tipLabel(p.tip)} · {p.institutie}
              </span>
            </div>
            {act ? (
              <GuvernPublicat p={p} analysed={Boolean(c)} ougPage={ougPage} />
            ) : (
              <p className="mt-2 text-sm leading-6">
                <OpenUntil
                  deadline={roDeadline(p.termen)}
                  days={days}
                  open={
                    <>
                      <span className="mr-1.5 text-muted">Consultare publică:</span>
                      <LiveDeadline deadline={roDeadline(p.termen)} days={days} />
                    </>
                  }
                  closed={<span className="font-semibold text-muted">Consultarea publică s-a încheiat pe {formatDateRo(p.termen)}</span>}
                />
              </p>
            )}
            <h1 className="font-display mt-4 text-[clamp(1.7rem,3.6vw,2.6rem)] font-normal leading-[1.15]">{c?.plainTitle ?? title}</h1>
            {c && <p className="mt-4 text-[17px] leading-7 text-ink sm:text-lg sm:leading-8">{c.summaryTlDr}</p>}
            {!act && days >= 0 && (
              <OpenUntil
                deadline={roDeadline(p.termen)}
                days={days}
                open={
                  <div className="mt-6">
                    <PrimaryAction href="#consultare" billId={slug} target="consultare">
                      Trimite propuneri
                    </PrimaryAction>
                  </div>
                }
                closed={null}
              />
            )}
            {(news || related.length > 0) && (
              <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
                {news && <PressLink press={pressSummary(news)} builtOn={builtOn} />}
                <RelatedActsLink count={relatedCount(related)} acts={related.length} draft />
              </div>
            )}
            {c && <p className="mt-5 text-sm leading-6 text-muted">Titlul oficial: {title}</p>}
            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-5 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-muted">Inițiator</dt>
                <dd className="font-semibold text-ink">{p.institutie}</dd>
              </div>
              <div>
                <dt className="text-muted">Tipul actului</dt>
                <dd className="font-semibold text-ink">{tipLabel(p.tip)}</dd>
              </div>
              <div>
                <dt className="text-muted">Publicat pentru consultare</dt>
                <dd className="font-semibold text-ink">{formatDateRo(p.publicat)}</dd>
              </div>
              <div>
                <dt className="text-muted">Termen pentru propuneri</dt>
                <dd className="font-semibold text-ink">
                  {formatDateRo(p.termen)}
                  {p.termenEstimat && <span className="font-normal text-muted"> (estimat)</span>}
                </dd>
              </div>
            </dl>
          </div>
        </header>

        {!act && <GuvernConsultation p={p} proposal={c?.senatForm ?? null} builtOn={builtOn} />}

        {c && analysis ? (
          <>
            <ModelsVerdict score={c.riskScore} level={c.riskLevel} council={analysis.council}>
              <ModelsDisagree check={analysis.check} slug={slug} />
            </ModelsVerdict>

            <section aria-labelledby="realitate" className="mt-6 grid gap-4 md:grid-cols-2">
              <h2 id="realitate" className="sr-only">
                Ce spune ministerul și ce face proiectul
              </h2>
              <div className="rounded-2xl bg-sunken p-6">
                <h3 className="text-sm font-semibold text-ink">Ce spune ministerul</h3>
                <p className="mt-2 text-[15px] leading-7 text-body">{c.initiatorClaim}</p>
              </div>
              <div className={`rounded-2xl p-6 ${c.riskLevel === 'red' ? 'bg-risk-red-soft' : c.riskLevel === 'yellow' ? 'bg-risk-amber-soft' : 'bg-risk-green-soft'}`}>
                <h3 className={`text-sm font-semibold ${RISK[c.riskLevel].text}`}>Ce face proiectul în realitate</h3>
                <p className="mt-2 text-[15px] leading-7 text-ink">{c.realityCheck}</p>
              </div>
            </section>
          </>
        ) : (
          <p className="mt-6 rounded-2xl border border-dashed border-line-strong px-5 py-4 text-[15px] leading-7 text-body">
            {act
              ? 'Proiectul n-a fost analizat înainte să apară în Monitorul Oficial.'
              : read
                ? days < 0
                  ? 'Consultarea s-a încheiat înainte ca modelele să citească proiectul, așa că nu are analiză.'
                  : 'Modelele n-au citit încă proiectul; analiza apare aici în zilele următoare.'
                : 'Documentele proiectului nu au text pe care să-l poată citi modelele (sunt scanate sau tabele), așa că nu are analiză.'}
          </p>
        )}

        {news && (
          <div className="mt-12">
            <BillNews billId={slug} news={news} builtOn={builtOn} />
          </div>
        )}

        <RelatedActs acts={related} draft />

        <section aria-labelledby="documente" className="mt-12">
          <h2 id="documente" className="font-display text-2xl font-normal sm:text-3xl">
            Documentele proiectului
          </h2>
          <ul className="mt-4 space-y-3 text-[15px] leading-7 text-body">
            {p.documente.map((d) => (
              <li key={d.url} className="flex items-start gap-2">
                <FileText className="mt-1.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                <span>
                  <a href={d.url} target="_blank" rel="noopener noreferrer" {...trackAttrs('official_source_open', { bill_id: slug, source: 'minister_document' })} className={linkCls}>
                    {d.eticheta}
                  </a>
                  {docNote(d) && <span className="text-sm text-muted"> · {docNote(d)}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-xs leading-5 text-muted">
            Documentele sunt pe site-ul ministerului ({host(p.pagina)}), publicate pe {formatDateRo(p.publicat)}. {c ? `Analiza a citit textul proiectului${memoRead ? ' și nota de fundamentare' : ''}, cât au text; tabelele și paginile scanate nu. ` : ''}
            Textul oficial e cel adoptat de Guvern și publicat în Monitorul Oficial.
          </p>
        </section>
      </article>
    </Container>
  );
}
