import { existsSync } from 'node:fs';
import path from 'node:path';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowLeft, ChevronDown, ExternalLink, FileDown, FileText } from 'lucide-react';
import { getAllBills, getBillBySlug, getBillExtractedTexts, toLite } from '@/lib/bills';
import { mpSlugs, oneLiner } from '@/lib/stats';
import { RISK } from '@/lib/risk';
import { formatDateRo, formatDeadline, todayISO } from '@/lib/format';
import { trackAttrs } from '@/lib/analytics';
import ActionKitClient from '@/components/ActionKitClient';
import BillBalance from '@/components/bills/BillBalance';
import ModelsVerdict from '@/components/bills/ModelsVerdict';
import PairwiseComparison from '@/components/bills/PairwiseComparison';
import { getPairwise } from '@/lib/pairwise';
import { getBalance } from '@/lib/balance';
import LiveDeadline from '@/components/bills/LiveDeadline';
import BillRoute from '@/components/bills/BillRoute';
import { StuckLine } from '@/components/camera/StuckNote';
import { stillnessOfNumber } from '@/lib/uitate';
import MoPublication from '@/components/mo/MoPublication';
import { getMoLaw } from '@/lib/mo';
import BillAgenda from '@/components/bills/BillAgenda';
import { getBillAgenda } from '@/lib/agenda';
import BillReports from '@/components/bills/BillReports';
import { getBillReports, manualCorrections } from '@/lib/reports';
import BillVotes from '@/components/bills/BillVotes';
import { getBillVotes } from '@/lib/votes';
import { getMpPageSlugs } from '@/lib/mp-pages';
import BillNews, { PressLink } from '@/components/bills/BillNews';
import BillPositions, { PositionsLink } from '@/components/bills/BillPositions';
import { Container, PartyTag, RiskChip, panel } from '@/components/ui';
import OtherChamberPage from '@/components/bills/OtherChamberPage';
import { canonicalPath, nonCanonicalPair } from '@/lib/cross-chamber';
import RiskInfo from '@/components/bills/RiskInfo';
import { Flags } from '@/components/bills/Flags';
import CiteBill from '@/components/bills/CiteBill';
import FollowLine from '@/components/alerts/FollowLine';
import DocumentText from '@/components/bills/DocumentText';
import { citation } from '@/lib/export';
import BillAvize from '@/components/bills/BillAvize';
import { getRelatedActs, relatedCount } from '@/lib/related';
import RelatedActs, { RelatedActsLink } from '@/components/bills/RelatedActs';
import BillSimulare from '@/components/bills/BillSimulare';
import BillHappenings from '@/components/bills/BillHappenings';
import OpenOnHash from '@/components/bills/OpenOnHash';
import HeaderDetails from '@/components/bills/HeaderDetails';
import ScoreTrajectory, { ScoreHistory, senateOpinions } from '@/components/bills/ScoreTrajectory';
import BillVersions from '@/components/camera/BillVersions';
import { ChangedDocs, CopyLink } from '@/components/bills/DocumentCopies';
import { getDocumentCopies } from '@/lib/documente';
import { getBillVersions } from '@/lib/cdep';
import { isStale, staleness } from '@/lib/fresh';
import StaleNote from '@/components/bills/StaleNote';
import { BillHeaderStatus, FreshnessStatus } from '@/components/bills/BillHeaderStatus';
import { getBillHistory, senateHappenings, withdrawn } from '@/lib/istoric';
import Cited from '@/components/cite/Cited';
import Linked from '@/components/links/Linked';
import ShareBill from '@/components/bills/ShareBill';
import BillActions, { PrimaryAction } from '@/components/bills/BillActions';
import OpenUntil from '@/components/camera/OpenUntil';
import type { ShareInput } from '@/lib/share';
import { SITE_URL } from '@/lib/site';
import { getVerifiedBillNotices } from '@/lib/trimiteri';
import BillLintNotice from '@/components/trimiteri/BillLintNotice';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export async function generateStaticParams() {
  const bills = await getAllBills();
  return bills.map((b) => ({ slug: b.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const bill = await getBillBySlug(slug);
  if (!bill) return { title: 'Proiect negăsit' };
  const description = oneLiner(toLite(bill));
  return {
    title: `${bill.id}: ${bill.analysis.consensus.plainTitle}`,
    description,
    alternates: { canonical: await canonicalPath(`/legi/${slug}`) },
    openGraph: { title: `${bill.id}: ${bill.analysis.consensus.plainTitle}`, description },
  };
}

const summaryCls = 'flex min-h-14 cursor-pointer items-center justify-between gap-4 px-5 py-4 text-base font-semibold text-ink transition-colors hover:bg-sunken/60';

export default async function BillDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const bill = await getBillBySlug(slug);
  if (!bill) notFound();

  const all = await getAllBills();
  const slugs = mpSlugs(all.map(toLite));
  const extractedTexts = await getBillExtractedTexts(bill);
  const balance = await getBalance(slug);
  const agenda = await getBillAgenda(`/legi/${slug}`);
  const reports = await getBillReports(slug);
  const votes = await getBillVotes(slug);
  const mpPages = votes ? await getMpPageSlugs() : new Set<string>();
  const related = await getRelatedActs({ senat: slug });
  const trimiteriNotices = await getVerifiedBillNotices(`/legi/${slug}`);
  const otherChamber = await nonCanonicalPair(`/legi/${slug}`);
  // Copiile noastre ale PDF-urilor de pe senat.ro (data/documente/manifest.jsonl, servite din R2 la /documente/…).
  const copies = await getDocumentCopies(slug);
  // Forma inițială și cea actualizată a inițiatorului, citite la fel și comparate (straja-council.mjs --versions --senat).
  const versions = await getBillVersions(slug);
  const manual = manualCorrections(bill.analysis.corrections, reports);
  const corrected = manual.length > 0 || reports.some((r) => r.status === 'fixed');
  const news = bill.news;
  const builtOn = todayISO();
  // Legea publicată, prin fișa de la Cameră a proiectului (data/mo/legi.json).
  const mo = await getMoLaw(slug);
  // Ajuns la Cameră și fără niciun pas acolo de peste șase luni (aceeași socoteală ca /uitate).
  const still = await stillnessOfNumber(bill.camera?.numar, builtOn);
  const lite = toLite(bill);
  const c = bill.analysis.consensus;
  // Ce e din analiza anterioară (src/lib/fresh.ts): apare cu notă sau, memoriul static, deloc până se reface.
  const fresh = staleness(slug);
  // Memoriile din public/docs se scriu separat (straja-docx.mjs): un proiect nou poate să nu-l aibă încă, iar unul învechit
  // nu se arată până se reface. Fără el, butonul din kit face memoriul în browser.
  const memoFile = `Punct_de_vedere_${slug.toUpperCase()}.docx`;
  const memoHref = !isStale(fresh.docx) && existsSync(path.join(process.cwd(), 'public', 'docs', memoFile)) ? `/docs/${memoFile}` : null;
  const pairwise = getPairwise(slug, c.riskLevel);
  const history = await getBillHistory(slug);
  // Ce s-a întâmplat de la analiză încoace; analiza e pe forma inițiatorului.
  const analysedOn = bill.analysis.updatedAt?.slice(0, 10) ?? builtOn;
  const happenings = senateHappenings(bill, history, analysedOn, (name) => {
    const s = slugs.get(name.trim());
    return s ? `/parlamentari/${s}` : null;
  });
  const textMoved = bill.timeline.some((t) => t.date.split('-').reverse().join('-') >= analysedOn && /raport|adoptat|respins|forma/i.test(t.action));
  const happeningsNote = `De la analiza noastră din ${formatDateRo(analysedOn)}, făcută pe forma inițiatorului. ${
    textMoved ? 'Între timp au apărut documente oficiale despre text, mai jos.' : 'Textul oficial nu s-a schimbat de atunci.'
  }`;
  const gone = withdrawn(bill, history);
  // Mesajul pentru „Trimite” (src/lib/share.ts); consultarea scoasă înainte de termen nu mai e deschisă.
  const share: ShareInput = {
    title: c.plainTitle,
    number: bill.id,
    url: `${SITE_URL}/legi/${slug}`,
    risk: { level: c.riskLevel, score: c.riskScore },
    stale: isStale(fresh.analysis),
    consultationEnd: bill.leftListAt ? null : bill.consultationDeadline.split('-').reverse().join('-'),
    canAct: true,
  };

  const byParty: Record<string, typeof bill.initiators> = {};
  for (const init of bill.initiators) {
    const p = init.party || 'Neafiliați';
    (byParty[p] ??= []).push(init);
  }
  const partyEntries = Object.entries(byParty).sort((a, b) => b[1].length - a[1].length);

  return (
    <Container className="max-w-[920px] py-8 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link href="/senat#legi" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-body hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Toate proiectele
        </Link>
        <div className="flex w-full flex-wrap items-center gap-x-4 text-muted sm:w-auto">
          <a
            href={bill.sheetUrl}
            target="_blank"
            rel="noopener noreferrer"
            {...trackAttrs('official_source_open', { bill_id: bill.id, source: 'sheet' })}
            className="inline-flex min-h-11 items-center gap-1 underline underline-offset-4 hover:text-ink">
            Fișa {bill.id} pe senat.ro <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
          <a
            href={bill.opinionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            {...trackAttrs('official_source_open', { bill_id: bill.id, source: 'opinions' })}
            className="inline-flex min-h-11 items-center gap-1 tabular-nums underline underline-offset-4 hover:text-ink">
            Opinii depuse ({bill.opinionsCount}) <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        </div>
      </div>

      {otherChamber && <OtherChamberPage pair={otherChamber} here="senat" />}

      <article className="mt-4">
        {/* Capul paginii, în ordinea în care decide cititorul: mai e timp?, ce e, ce schimbă, ce pot face. Apoi, sub o linie,
            de unde știm: riscul estimat, cât de proaspătă e analiza, semnalele, titlul oficial și cine l-a semnat. */}
        <header className={`${panel} overflow-hidden shadow-[var(--shadow-card)]`}>
          <div className={`h-1.5 ${RISK[c.riskLevel].fill}`} aria-hidden />
          <div className="p-6 sm:p-9">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <LiveDeadline deadline={bill.consultationDeadline} days={bill.daysRemaining} />
              <span className="tabular-nums text-muted">
                {bill.id} · cod Senat {bill.cod}
              </span>
            </div>
            <h1 className="font-display mt-4 text-[clamp(1.9rem,4.2vw,3rem)] font-normal leading-[1.1]">{c.plainTitle}</h1>
            <p className="mt-4 text-[17px] leading-7 text-ink sm:text-xl sm:leading-9">
              <Linked text={oneLiner(lite)} slug={slug} />
            </p>
            {bill.announcedDeadline && bill.leftListAt && (
              <p className="mt-3 text-sm leading-6 text-body">
                Senatul a scos proiectul din consultarea publică pe {formatDateRo(bill.leftListAt)}, înainte de termenul anunțat (
                {formatDeadline(bill.announcedDeadline)}). De obicei asta înseamnă că proiectul a primit număr de lege și a trecut la
                comisii.
              </p>
            )}
            <BillActions
              primary={
                <OpenUntil
                  deadline={bill.consultationDeadline}
                  days={bill.daysRemaining}
                  open={
                    <PrimaryAction href="#kit-actiune" billId={bill.id} target="kit">
                      Pregătește o opinie
                    </PrimaryAction>
                  }
                  closed={null}
                />
              }
              slug={slug}
              billId={bill.id}
              share={share}
              builtOn={builtOn}
              filed={bill.pdfs.find((p) => p.type === 'forma_initiatorului')?.url ?? null}
            />

            <div className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line pt-5 text-sm">
              <span className="text-muted">Risc estimat de AI:</span>
              <span className="inline-flex items-center gap-0.5">
                <RiskChip level={c.riskLevel} score={c.riskScore} />
                <RiskInfo />
              </span>
              <a href="#modele" className="inline-flex min-h-11 items-center font-semibold text-link underline underline-offset-4 hover:decoration-2">
                Ce spun cele trei modele
              </a>
            </div>
            {/* Starea proiectului: întâi „niciun pas din …” (StuckLine), apoi prospețimea analizei. */}
            <BillHeaderStatus>
              {still && <StuckLine still={still} href="#traseu" />}
              <FreshnessStatus analysis={bill.analysis} fresh={fresh} has={{ versions: Boolean(versions), balance: Boolean(balance) }} />
            </BillHeaderStatus>

            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 text-sm empty:hidden">
              <Flags bill={lite} />
              {news && <PressLink press={lite.press} builtOn={builtOn} />}
              <PositionsLink summary={lite.positions} />
              <RelatedActsLink count={relatedCount(related)} acts={related.length} />
            </div>
            <HeaderDetails label="Titlul oficial și inițiatorii">
              <p className="mt-2 text-sm leading-6 text-muted">
                Titlul oficial: <Linked text={bill.officialTitle} slug={slug} />
              </p>

              {partyEntries.length > 0 && (
                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-5 text-sm">
                  <span className="text-muted">Semnat de {bill.initiators.length} parlamentari:</span>
                  {partyEntries.map(([party, members]) => (
                    <span key={party} className="inline-flex items-center gap-1">
                      <PartyTag party={party} />
                      <span className="text-xs tabular-nums text-muted">{members.length}</span>
                    </span>
                  ))}
                </div>
              )}
            </HeaderDetails>
          </div>
        </header>

        <OpenOnHash />
        {/* După cap, în ordinea în care cititorul hotărăște: ce e bine și ce strică, unde e proiectul și ce s-a mai
            întâmplat (alături, de la lg), apoi cum s-ar schimba legea și ce alt proiect schimbă același text. Analiza
            modelelor și restul dovezilor vin după. */}
        {balance && <BillBalance data={balance} level={c.riskLevel} stale={isStale(fresh.balance)} />}
        <details id="realitate" className={`${panel} group mt-4 scroll-mt-20 overflow-hidden`}>
          <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-6 py-3.5 text-base font-semibold text-ink transition-colors hover:bg-sunken/60 [&::-webkit-details-marker]:hidden">
            Ce promit inițiatorii și ce face legea în realitate
            <ChevronDown className="chevron h-5 w-5 shrink-0 text-muted" aria-hidden />
          </summary>
          <div className="grid gap-4 border-t border-line p-4 sm:p-6 md:grid-cols-2">
            <div className="rounded-2xl bg-sunken p-6">
              <h3 className="text-sm font-semibold text-ink">Ce promit inițiatorii</h3>
              <p className="mt-2 text-[15px] leading-7 text-body">
                <Cited slug={slug} text={c.initiatorClaim} />
              </p>
            </div>
            <div className={`rounded-2xl p-6 ${c.riskLevel === 'red' ? 'bg-risk-red-soft' : c.riskLevel === 'yellow' ? 'bg-risk-amber-soft' : 'bg-risk-green-soft'}`}>
              <h3 className={`text-sm font-semibold ${RISK[c.riskLevel].text}`}>Ce face legea în realitate</h3>
              <p className="mt-2 text-[15px] leading-7 text-ink">
                <Cited slug={slug} text={c.realityCheck} />
              </p>
            </div>
          </div>
        </details>

        <div className={`mt-6 grid gap-6 ${happenings.length > 0 ? 'lg:grid-cols-2' : ''}`}>
          <BillRoute bill={bill} still={still} />
          <BillHappenings items={happenings} note={happeningsNote} builtOn={builtOn} billId={bill.id} shown={3} />
        </div>
        {mo && <MoPublication law={mo.law} readOn={mo.readOn} />}

        <BillSimulare slug={slug} />
        {trimiteriNotices && <BillLintNotice notices={trimiteriNotices} currentPath={`/legi/${slug}`} />}

        <ModelsVerdict score={c.riskScore} level={c.riskLevel} summary={c.summaryTlDr} council={bill.analysis.council} slug={slug}>
          <ScoreTrajectory analysis={bill.analysis} versions={versions} opinions={senateOpinions(bill.timeline)} />
          {pairwise && <PairwiseComparison view={pairwise} level={c.riskLevel} />}
          {corrected && (
            <a href="#greseli" className="mt-4 block rounded-lg bg-brand-soft px-3 py-2 text-sm leading-6 text-ink">
              <strong className="font-semibold">Corectat după raportul unui cititor,</strong> confirmat în textul oficial.{' '}
              <span className="font-semibold text-link underline underline-offset-4">Vezi ce s-a schimbat</span>
            </a>
          )}
          <a href="#audit-ai" className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-link underline underline-offset-4">
            Ce a găsit fiecare model în text
            <ChevronDown className="h-4 w-4" aria-hidden />
          </a>
          <ScoreHistory analysis={bill.analysis} versions={versions} />
          {isStale(fresh.analysis) && <StaleNote text="Legea modificată sau textul proiectului s-a schimbat de la această analiză; se actualizează." />}
        </ModelsVerdict>
        <BillReports reports={reports} manual={manual} />
        {versions && <BillVersions data={versions} />}
        <BillAvize slug={slug} />
        <BillAgenda items={agenda} billId={bill.id} />
        <BillVotes data={votes} pages={mpPages} billId={bill.id} />




        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted">Documente oficiale:</span>
            {bill.pdfs.map((pdf) => {
              const copy = copies.get(pdf.url);
              return (
                <span key={pdf.url} className="inline-flex flex-wrap items-center gap-x-2">
                  <a
                    href={pdf.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    {...trackAttrs('official_source_open', { bill_id: bill.id, source: 'pdf', doc: pdf.label })}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-body transition-colors hover:border-line-strong hover:text-ink"
                  >
                    <FileText className="h-3.5 w-3.5 text-muted" aria-hidden />
                    {pdf.label}
                  </a>
                  {copy && <CopyLink copy={copy} billId={bill.id} doc={pdf.label} />}
                </span>
              );
            })}
            <ChangedDocs
              items={bill.pdfs.flatMap((pdf) => (copies.has(pdf.url) ? [{ label: pdf.label, copy: copies.get(pdf.url)! }] : []))}
              site="senat.ro"
              analyzedAt={bill.analysis.updatedAt}
              billId={bill.id}
            />
          </div>
          {memoHref && (
            <a
              href={memoHref}
              download
              {...trackAttrs('docx_download', { bill_id: bill.id, personalized: 'no', source: 'header' })}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-sunken"
            >
              <FileDown className="h-3.5 w-3.5" aria-hidden />
              Memoriu complet (.docx)
            </a>
          )}
        </div>

        <div className="mt-12">
          <ActionKitClient
            bill={bill}
            memoHref={memoHref}
            press={
              <>
                {bill.positions && <BillPositions billId={bill.id} data={bill.positions} summary={lite.positions} />}
                {news && <BillNews billId={bill.id} news={news} builtOn={builtOn} />}
              </>
            }
          />
        </div>

        {c.articlesBreakdown && c.articlesBreakdown.length > 0 && (
          <section aria-labelledby="articole" className="mt-14">
            <h2 id="articole" className="font-display text-3xl font-normal">
              Articol cu articol: ce modifică
            </h2>
            <div className={`${panel} mt-5 divide-y divide-line`}>
              {c.articlesBreakdown.map((item, idx) => (
                <div key={idx} className="p-5 sm:p-6">
                  {/* Întâi ce schimbă, pe înțeles; referința juridică dedesubt (o sugestie a unui cititor). */}
                  <h3 className="text-base font-semibold text-ink sm:text-lg">{item.title}</h3>
                  <p className={`mt-1 text-sm tabular-nums ${RISK[item.severity]?.text ?? 'text-muted'}`}>
                    <Cited slug={slug} text={item.article} />
                  </p>
                  <div className="mt-3 grid gap-4 text-[15px] leading-7 md:grid-cols-2">
                    <div>
                      <p className="mb-1 text-xs font-semibold text-muted">Ce scrie în lege</p>
                      <p className="text-body">
                        <Cited slug={slug} text={item.whatChanges} />
                      </p>
                    </div>
                    <div>
                      <p className={`mb-1 text-xs font-semibold ${RISK[item.severity]?.text ?? 'text-muted'}`}>Ce înseamnă în viața reală</p>
                      <p className="text-ink">
                        <Cited slug={slug} text={item.realWorldImpact} />
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {c.mythsAndFacts && c.mythsAndFacts.length > 0 && (
          <section aria-labelledby="fapte" className="mt-14">
            <h2 id="fapte" className="font-display text-3xl font-normal">
              Ce spun inițiatorii, verificat
            </h2>
            <div className={`${panel} mt-5 divide-y divide-line`}>
              {c.mythsAndFacts.map((mf, i) => {
                const tone =
                  mf.verdict === 'confirmat'
                    ? 'bg-risk-red-soft text-risk-red-text'
                    : mf.verdict === 'nuantat'
                      ? 'bg-risk-amber-soft text-risk-amber-text'
                      : 'bg-sunken text-body';
                const label = mf.verdict === 'confirmat' ? 'Riscul se confirmă' : mf.verdict === 'nuantat' ? 'Nuanțat' : 'Nu se confirmă';
                return (
                  <div key={i} className="p-5 sm:p-6">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>
                      <h3 className="text-base font-semibold text-ink">{mf.claim}</h3>
                    </div>
                    <p className="mt-2 text-[15px] leading-7 text-body prose-measure">
                      <Cited slug={slug} text={mf.explanation} />
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        )}


        <ShareBill share={share} billId={bill.id} builtOn={builtOn} />
        <FollowLine billId={bill.id} className="mt-6" />

        <RelatedActs acts={related} className="mt-14" />

        <div className="mt-14 space-y-3">
          {/* Închisă implicit: la proiectele discutate sunt sute de opinii, unele de pagini întregi. */}
          <details className={`${panel} overflow-hidden`}>
            <summary className={summaryCls}>
              Opiniile depuse pe senat.ro ({bill.publicOpinions.length})
              <ChevronDown className="chevron h-5 w-5 shrink-0 text-muted" aria-hidden />
            </summary>
            <div className="border-t border-line px-5 pb-5 pt-3">
              {bill.publicOpinions.length === 0 ? (
                <p className="text-sm text-body">Nicio opinie publicată încă pe pagina Senatului pentru {bill.id}.</p>
              ) : (
                <div className="divide-y divide-line">
                  {bill.publicOpinions.map((op) => (
                    <div key={op.regNo} className="space-y-1 py-3 text-sm first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums text-muted">
                        <span className="font-semibold text-ink">
                          {op.author} · nr. {op.regNo}
                        </span>
                        <span>{op.date}</span>
                      </div>
                      <p className="leading-relaxed text-body prose-measure">{op.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </details>

          <details className={`${panel} overflow-hidden`}>
            <summary className={summaryCls}>
              Inițiatorii ({bill.initiators.length})
              <ChevronDown className="chevron h-5 w-5 shrink-0 text-muted" aria-hidden />
            </summary>
            <div className="space-y-4 border-t border-line px-5 pb-5 pt-4">
              {partyEntries.map(([party, members]) => (
                <div key={party}>
                  <h3 className="text-xs font-semibold text-muted">
                    {party} ({members.length})
                  </h3>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {members.map((m) => {
                      const s = slugs.get(m.name.trim());
                      return (
                        <li key={`${m.name}-${m.role}`}>
                          <Link
                            href={s ? `/parlamentari/${s}` : '/parlamentari'}
                            className="inline-flex rounded-md bg-sunken px-2.5 py-1 text-xs text-body transition-colors hover:bg-line hover:text-ink"
                          >
                            <strong className="font-semibold text-ink">{m.name}</strong>&nbsp;· {m.role}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              {gone.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-muted">Și-au retras semnătura ({gone.length})</h3>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {gone.map((g) => (
                      <li key={g.nume} className="inline-flex rounded-md border border-line px-2.5 py-1 text-xs text-muted">
                        <strong className="font-semibold text-body">{g.nume}</strong>&nbsp;· {[g.partid, `pe ${formatDateRo(g.data)}`].filter(Boolean).join(' · ')}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </details>

          <details className={`${panel} overflow-hidden`}>
            <summary className={summaryCls}>
              Parcursul legislativ și avizele ({bill.timeline.length})
              <ChevronDown className="chevron h-5 w-5 shrink-0 text-muted" aria-hidden />
            </summary>
            <ol className="divide-y divide-line border-t border-line px-5 pb-5 pt-3 text-sm">
              {bill.timeline.map((t, i) => (
                <li key={i} className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:gap-4">
                  <span className="shrink-0 text-xs tabular-nums text-muted">{t.date}</span>
                  <span className="text-body">
                    <Linked text={t.action} slug={slug} />
                  </span>
                </li>
              ))}
            </ol>
          </details>

          {extractedTexts.length > 0 && (
            <details className={`${panel} overflow-hidden`}>
              <summary className={summaryCls}>
                Textul integral din PDF-urile oficiale ({extractedTexts.length})
                <ChevronDown className="chevron h-5 w-5 shrink-0 text-muted" aria-hidden />
              </summary>
              <div className="space-y-4 border-t border-line px-5 pb-5 pt-3">
                {extractedTexts.map((doc) => (
                  <div key={doc.url}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <h3 className="text-sm font-semibold text-ink first-letter:uppercase">{doc.label}</h3>
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        {...trackAttrs('official_source_open', { bill_id: bill.id, source: 'pdf_text', doc: doc.label })}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-link underline-offset-4 hover:underline"
                      >
                        PDF oficial
                        <ExternalLink className="h-3 w-3" aria-hidden />
                      </a>
                    </div>
                    {doc.ocr && <p className="mt-1 text-xs text-muted">Text recunoscut automat din documentul scanat; pot exista mici greșeli. Sursa e PDF-ul oficial.</p>}
                    {doc.markdown ? (
                      <div className="mt-2 max-h-96 overflow-y-auto break-words rounded-xl bg-sunken p-4 text-[13px] leading-relaxed text-body">
                        <DocumentText markdown={doc.markdown} names={bill.initiators} signatures={doc.signatures} />
                      </div>
                    ) : (
                      <div className="mt-2 max-h-96 overflow-y-auto whitespace-pre-line break-words rounded-xl bg-sunken p-4 text-[13px] leading-relaxed text-body">
                        {doc.content}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      </article>

      <CiteBill billId={bill.id} text={citation(toLite(bill))} />
    </Container>
  );
}
