import { notFound } from 'next/navigation';
import FollowLine from '@/components/alerts/FollowLine';
import type { Metadata } from 'next';
import { ChevronDown, ExternalLink, FileText } from 'lucide-react';
import {
  getBillAmendments,
  getBillVersions,
  getCdepAnalysis,
  getCdepBill,
  getCdepSlugs,
  getCommittees,
  getVersionsStatus,
  initiatorLabel,
  senateNumber,
  registeredYear,
} from '@/lib/cdep';
import { isStale, staleness } from '@/lib/fresh';
import { outdatedWhy } from '@/lib/law-change';
import StaleNote from '@/components/bills/StaleNote';
import { BillHeaderStatus, FreshnessStatus } from '@/components/bills/BillHeaderStatus';
import { dayDiff } from '@/lib/cdep-text';
import { resolveStatus } from '@/lib/bill-status';
import BillStatusCard from '@/components/camera/BillStatusCard';
import { StuckLine } from '@/components/camera/StuckNote';
import { stillness } from '@/lib/uitate';
import MoPublication from '@/components/mo/MoPublication';
import { getMoLaw } from '@/lib/mo';
import { RISK } from '@/lib/risk';
import { addDays, formatDateRo, todayISO } from '@/lib/format';
import { trackAttrs } from '@/lib/analytics';
import { Container, RiskChip, panel } from '@/components/ui';
import OtherChamberPage from '@/components/bills/OtherChamberPage';
import { canonicalPath, nonCanonicalPair } from '@/lib/cross-chamber';
import { RouteBar, RouteSteps } from '@/components/bills/BillRoute';
import { billRoute, chamberVotes } from '@/lib/bill-route';
import { chamberStage, openSenateConsultation } from '@/lib/open-data-stage';
import { senatNumber, senatSheetUrl } from '../../../../scripts/lib/senat-votes.mjs';
import { chamberConsultation } from '@/lib/open-data';
import WhatYouCanDo from '@/components/camera/WhatYouCanDo';
import Consultation, { SenateConsultation } from '@/components/camera/Consultation';
import { chamberAction } from '@/lib/camera-now';
import { modelsAnswered, modelsNote } from '@/lib/models-answered';
import BillVersions from '@/components/camera/BillVersions';
import { ChangedDocs, CopyLink } from '@/components/bills/DocumentCopies';
import { getDocumentCopies } from '@/lib/documente';
import BillAmendments from '@/components/camera/BillAmendments';
import { getMpPageSlugs } from '@/lib/mp-pages';
import BillBalance from '@/components/bills/BillBalance';
import ModelFindings from '@/components/bills/ModelFindings';
import ModelsDisagree from '@/components/bills/ModelsDisagree';
import ModelsVerdict from '@/components/bills/ModelsVerdict';
import PairwiseComparison from '@/components/bills/PairwiseComparison';
import { getPairwise } from '@/lib/pairwise';
import ReportIssue from '@/components/bills/ReportIssue';
import RiskInfo from '@/components/bills/RiskInfo';
import BillAvize from '@/components/bills/BillAvize';
import LiveDeadline from '@/components/bills/LiveDeadline';
import OpenUntil from '@/components/camera/OpenUntil';
import Link from '@/components/site/Link';
import { getBalance } from '@/lib/balance';
import { getBillAgenda } from '@/lib/agenda';
import BillAgenda from '@/components/bills/BillAgenda';
import BillReports from '@/components/bills/BillReports';
import { getBillReports, manualCorrections } from '@/lib/reports';
import BillVotes from '@/components/bills/BillVotes';
import { getBillVotes } from '@/lib/votes';
import { getRelatedActs, relatedCount } from '@/lib/related';
import RelatedActs, { RelatedActsLink } from '@/components/bills/RelatedActs';
import BillSimulare from '@/components/bills/BillSimulare';
import BillHappenings from '@/components/bills/BillHappenings';
import OpenOnHash from '@/components/bills/OpenOnHash';
import HeaderDetails from '@/components/bills/HeaderDetails';
import { filedTextPdf } from '@/lib/bill-pdf';
import ScoreTrajectory, { ScoreHistory, avizeOpinions } from '@/components/bills/ScoreTrajectory';
import { getBillAvize, getCommitteeAvize } from '@/lib/avize';
import ProcedureTimeline from '@/components/camera/ProcedureTimeline';
import { chamberHappenings, getBillHistory } from '@/lib/istoric';
import Cited from '@/components/cite/Cited';
import Linked from '@/components/links/Linked';
import ShareBill from '@/components/bills/ShareBill';
import BackToList from '@/components/bills/BackToList';
import BillActions from '@/components/bills/BillActions';
import ChamberPrimary from '@/components/camera/ChamberPrimary';
import FormText, { latestForm } from '@/components/camera/FormText';
import Signers from '@/components/camera/Signers';
import type { ShareInput } from '@/lib/share';
import { SITE_URL } from '@/lib/site';
import { getBillCases, getVerifiedBillNotices } from '@/lib/trimiteri';
import BillLintNotice from '@/components/trimiteri/BillLintNotice';
import CaseCallout from '@/components/trimiteri/CaseCallout';
import BillNews, { PressLink } from '@/components/bills/BillNews';
import { getBillNews, pressSummary } from '@/lib/bills';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export async function generateStaticParams() {
  return (await getCdepSlugs()).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const [bill, analysis] = await Promise.all([getCdepBill(slug), getCdepAnalysis(slug)]);
  if (!bill) return { title: 'Proiect negăsit' };
  const title = `${bill.numar}: ${analysis?.consensus.plainTitle ?? bill.titlu.replace(/^(Proiect de Lege|Propunere legislativă) /i, '')}`;
  // Fișa are uneori obiectul gol („”), nu lipsă: cu ?? descrierea ieșea goală.
  const description = analysis?.consensus.summaryTlDr || bill.fisa.obiect || bill.titlu;
  return { title, description, alternates: { canonical: await canonicalPath(`/camera/${slug}`) }, openGraph: { title, description } };
}

// „26.10.2026” → „2026-10-26”.
const iso = (d: string) => d.split('.').reverse().join('-');
// Fișa Camerei scrie grupurile fără diacritice („Minoritati”, „Neafiliati”).
const LAW_TYPE: Record<string, string> = { ordinar: 'Ordinară', organic: 'Organică', constitutional: 'Constituțională' };

export default async function CameraBillPage({ params }: PageProps) {
  const { slug } = await params;
  const [bill, analysis, committees, versions, versionsStatus, balance, amendments, agenda, reports, votes, related, avize, committeeAvize, trimiteriNotices] = await Promise.all([
    getCdepBill(slug),
    getCdepAnalysis(slug),
    getCommittees(),
    getBillVersions(slug),
    getVersionsStatus(),
    getBalance(slug),
    getBillAmendments(slug),
    getBillAgenda(`/camera/${slug}`),
    getBillReports(slug),
    getBillVotes(slug),
    getRelatedActs({ camera: slug }),
    getBillAvize(slug),
    getCommitteeAvize(slug),
    getVerifiedBillNotices(`/camera/${slug}`),
  ]);
  // Presa din indexul de știri (scripts/straja-news.mjs --index), la proiectele cu analiză, ca la Senat.
  const news = analysis ? await getBillNews(slug) : null;
  const mpPages = await getMpPageSlugs();
  const otherChamber = await nonCanonicalPair(`/camera/${slug}`);
  // Copiile noastre ale PDF-urilor de pe cdep.ro (data/documente/manifest.jsonl, servite din R2 la /documente/…).
  const copies = await getDocumentCopies(slug);
  // „Textul depus” din capul paginii: PDF-ul inițiatorului (de pe senat.ro când Senatul a votat primul).
  const filed = await filedTextPdf(slug);
  const comparing = !versions && versionsStatus?.pending.includes(slug);
  if (!bill) notFound();

  const f = bill.fisa;
  const form = await latestForm(slug, f.documente);
  const c = analysis?.consensus;
  // Ce e din analiza anterioară (src/lib/fresh.ts): apare cu notă; legăturile amendamentelor cu schimbările, deloc.
  const fresh = staleness(slug);
  const changed = analysis ? outdatedWhy(analysis, fresh) : null;
  const answered = modelsAnswered(analysis?.council);
  const note = c ? modelsNote(answered) : null;
  const pairwise = c ? getPairwise(slug, c.riskLevel) : null;
  const builtOn = todayISO();
  // Ce s-a întâmplat de la analiză încoace (pașii din fișă, forma nouă comparată, anunțurile din presă); la proiectele încă
  // neanalizate, în ultimele 30 de zile.
  const analysedOn = analysis?.updatedAt?.slice(0, 10) ?? null;
  const since = analysedOn ?? new Date(Date.parse(`${builtOn}T12:00:00Z`) - 30 * 864e5).toISOString().slice(0, 10);
  const happenings = chamberHappenings(bill, await getBillHistory(slug), since, versions);
  const happeningsNote = analysedOn ? `De la analiza noastră din ${formatDateRo(analysedOn)}.` : 'În ultimele 30 de zile. Proiectul nu are încă analiza noastră.';
  // Stadiul din pașii și stadiul fișei (citită zilnic), nu din lista Camerei, care rămâne uneori în urmă.
  const resolved = resolveStatus(bill, builtOn);
  // Publicarea în Monitorul Oficial (data/mo/legi.json): când o avem, cardul nu mai spune că data publicării lipsește.
  const mo = await getMoLaw(slug);
  const status = mo && (resolved.key === 'lege' || resolved.key === 'promulgat') ? { ...resolved, nextLabel: null, next: null } : resolved;
  const stage = status.stage;
  // Fără niciun pas procedural de peste șase luni, cu aceeași socoteală ca /uitate: rândul din cap și banda din card.
  const still = stillness(bill, builtOn, resolved);
  // Unde e acum, hotărât ca în datele deschise: un proiect întors la Senat pentru reexaminare nu mai e la Cameră.
  const where = chamberStage({ status: resolved, consultation: chamberConsultation(bill) }, builtOn);
  const atChamber = where.in_debate && where.current_chamber === 'camera';
  // Proiectele din anii trecuți încă în dezbatere (scripts/straja-cdep-vechi.mjs): anul înregistrării se vede lângă număr.
  const year = registeredYear(bill);
  const older = year < Number(builtOn.slice(0, 4));
  // Camera decizională votează a doua: dacă decide Camera, Senatul a votat deja.
  const senateFirst = /camera/i.test(f.cameraDecizionala ?? '');
  const firstDate = f.timeline[0]?.data;
  const initiator = initiatorLabel(f);
  // Dat de Cameră Senatului (bill.urmare): fișa de acolo, cât de știm, și ultima zi a consultării ei, dacă e deschisă.
  const handed = resolved.key === 'predat_senat';
  const senat = bill.urmare?.senat ?? null;
  const senateUntil = openSenateConsultation(resolved, builtOn);
  const senateNr = senatNumber(f.numarSenat);
  const senateSheet = senat ? { numar: senat.id, url: senat.url } : bill.urmare && senateNr ? { numar: `${senateNr.nr}/${senateNr.an}`, url: senatSheetUrl(senateNr.nr, senateNr.an) } : null;

  const deadline = f.comisii?.termenAmendamente ?? null;
  // „Ce poți face” după starea proiectului (src/lib/camera-now.ts), cu greșelile verificate pe PDF în mesaj.
  const action = await chamberAction({ bill, status: resolved, stage: where, still, agenda, notices: trimiteriNotices, proposal: c?.senatForm, path: `/camera/${slug}`, today: builtOn });
  const consultUntil = f.consultare?.termen ?? senateUntil;
  const consultDays = consultUntil ? dayDiff(consultUntil, builtOn) : -1;
  const consultDeadline = consultUntil ? consultUntil.split('-').reverse().join('-') : null;
  // Mesajul pentru „Trimite” (src/lib/share.ts): fără analiză, titlul oficial și stadiul.
  const share: ShareInput = {
    title: c?.plainTitle ?? bill.titlu,
    number: bill.numar,
    url: `${SITE_URL}/camera/${slug}`,
    risk: c ? { level: c.riskLevel, score: c.riskScore, models: answered } : null,
    stale: isStale(fresh.analysis),
    stage: status.title,
    consultationEnd: consultUntil,
    canAct: Boolean(action) || Boolean(senateUntil),
  };

  // „Unde e acum” în ziua `day`: cât consultarea Senatului e deschisă, pagina are și cardul de după ea (ca BillRoute).
  const statusCard = (day: string) => {
    const now = day === builtOn ? status : resolveStatus(bill, day);
    const at = day === builtOn ? where : chamberStage({ status: now, consultation: chamberConsultation(bill) }, day);
    const route = billRoute({
      stage: at,
      first: senateFirst ? 'senat' : 'camera',
      // Pașii pe rând sunt ai camerei unde se lucrează acum.
      open: handed ? 'senat' : 'camera',
      filed:
        senateFirst && !handed
          ? [initiator, f.numarSenat ? `la Senat, cu nr. ${senateNumber(f.numarSenat) ?? f.numarSenat}` : 'la Senat'].filter(Boolean).join(', ')
          : [initiator, firstDate && `${handed ? 'la Cameră ' : ''}pe ${formatDateRo(iso(firstDate))}`].filter(Boolean).join(', ') || 'la Cameră',
      consultation: handed && senat?.consultationDeadline ? `${at.window.status === 'open' ? 'până' : 'încheiată'} pe ${formatDateRo(senat.consultationDeadline)}` : undefined,
      // Termenul pentru raport doar cât proiectul e la comisii; după, ar fi o dată veche.
      committees: now.hasReport ? 'raport depus' : f.comisii?.termenRaport ? `raport până pe ${formatDateRo(f.comisii.termenRaport)}` : 'avize și raport',
      votes: chamberVotes(f.timeline.map((t) => ({ date: t.data, action: t.actiune }))),
      returned: now.returned,
      law: at.phase === 'law' ? now.title : null,
    });
    return (
      <BillStatusCard
        status={now}
        readAt={bill.cititLa}
        builtOn={builtOn}
        still={still}
        slug={slug}
        agenda={agenda}
        bar={route && <RouteBar steps={route.steps} now={route.now} />}
        route={
          route && (
            <>
              <RouteSteps steps={route.steps} now={route.now} slug={slug} />
              <p className="mt-4 text-sm leading-6 text-body">
                {at.phase === 'reexamination'
                  ? 'Parlamentul votează legea din nou; o poate adopta, modifica sau respinge.'
                  : senateFirst
                    ? `Senatul ${handed ? 'votează' : 'a votat'} primul, iar Camera Deputaților decide la final.`
                    : 'Camera Deputaților votează prima, iar Senatul decide la final.'}
                {older && ` A fost înregistrat la Cameră pe ${formatDateRo(bill.inregistrat)}${atChamber ? ' și e încă în dezbatere.' : '.'}`}
              </p>
              <p className="mt-2 text-xs leading-5 text-muted">Pe fișa Camerei: {now.sheetStage || bill.stadiu}</p>
            </>
          )
        }
        source={
          senateSheet && (
            <>
              {senat && `Stadiul oficial la Senat: ${senat.stage} · `}
              <a
                href={senateSheet.url}
                target="_blank"
                rel="noopener noreferrer"
                {...trackAttrs('official_source_open', { bill_id: bill.numar, source: 'sheet' })}
                className="font-semibold text-link underline underline-offset-4"
              >
                Fișa de la Senat ({senateSheet.numar})
                <ExternalLink className="ml-1 inline h-3 w-3 align-[-1px]" aria-hidden />
                <span className="sr-only">(se deschide într-o filă nouă)</span>
              </a>
              {senat?.path && (
                <>
                  {' · '}
                  <Link href={senat.path} className="font-semibold text-link underline underline-offset-4">
                    {senat.id} pe destrajă.ro
                  </Link>
                </>
              )}
            </>
          )
        }
      />
    );
  };

  return (
    <Container className="max-w-[920px] py-8 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <BackToList path="/camera">Toate proiectele de la Cameră</BackToList>
        <a
          href={bill.url}
          target="_blank"
          rel="noopener noreferrer"
          {...trackAttrs('official_source_open', { bill_id: bill.numar, source: 'cdep_sheet' })}
          className="inline-flex min-h-11 w-full items-center gap-1 text-muted underline underline-offset-4 hover:text-ink sm:w-auto"
        >
          Fișa {bill.numar} pe cdep.ro <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      </div>

      {otherChamber && <OtherChamberPage pair={otherChamber} here="camera" />}

      <article className="mt-4">
        {/* Capul paginii, în ordinea în care decide cititorul: unde e proiectul, ce e, ce schimbă, ce pot face. Apoi, sub o
            linie, de unde știm: riscul estimat, cât de proaspătă e analiza, fișa Camerei și cine l-a semnat. */}
        <header className={`${panel} overflow-hidden shadow-[var(--shadow-card)]`}>
          {c && <div className={`h-1.5 ${RISK[c.riskLevel].fill}`} aria-hidden />}
          <div className="p-6 sm:p-9">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${stage === 'plen' ? 'bg-brand text-on-brand' : 'bg-sunken text-body'}`}>
                {status.chip}
              </span>
              <span className="tabular-nums text-muted">
                {bill.numar}
                {f.numarSenat && ` · ${senateNumber(f.numarSenat) ?? f.numarSenat} la Senat`}
                {older && ` · înregistrat în ${year}`}
              </span>
            </div>
            {/* Pe rândul lui, ca să nu se rupă în coloane înguste pe telefon. */}
            {consultDays >= 0 && (
              <OpenUntil
                deadline={consultDeadline!}
                days={consultDays}
                open={
                  <p className="mt-2 text-sm leading-6">
                    <span className="mr-1.5 text-muted">Consultare publică{senateUntil && ' la Senat'}:</span>
                    <LiveDeadline deadline={consultDeadline!} days={consultDays} />
                  </p>
                }
                closed={null}
              />
            )}
            <h1 className="font-display mt-4 text-[clamp(1.7rem,3.6vw,2.6rem)] font-normal leading-[1.15]">{c?.plainTitle ?? bill.titlu}</h1>
            <CaseCallout cases={await getBillCases(`/camera/${slug}`)} billId={bill.numar} />
            {c && (
              <p className="mt-4 text-[17px] leading-7 text-ink sm:text-lg sm:leading-8">
                <Cited slug={slug} text={c.summaryTlDr} />
              </p>
            )}
            <BillActions primary={<ChamberPrimary until={consultUntil} senate={Boolean(senateUntil)} action={action} billId={bill.numar} builtOn={builtOn} />} slug={slug} billId={bill.numar} share={share} builtOn={builtOn} filed={filed} />

            {c && (
              <div className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line pt-5 text-sm">
                <span className="text-muted">Risc estimat de AI:</span>
                <span className="inline-flex items-center gap-0.5">
                  <RiskChip level={c.riskLevel} score={c.riskScore} />
                  <RiskInfo />
                </span>
                {note && <span className="font-semibold text-body">{note}</span>}
                <a href="#modele" className="inline-flex min-h-11 items-center font-semibold text-link underline underline-offset-4 hover:decoration-2">
                  {answered === 1 ? 'Ce spune modelul care a răspuns' : note ? 'Ce spun modelele' : 'Ce spun cele trei modele'}
                </a>
              </div>
            )}
            {/* Starea proiectului: întâi „niciun pas din …” (StuckLine), apoi prospețimea analizei. */}
            {(still || analysis) && (
              <BillHeaderStatus>
                {still && <StuckLine still={still} href="#unde-e-acum" />}
                {analysis && <FreshnessStatus analysis={analysis} fresh={fresh} has={{ versions: Boolean(versions), balance: Boolean(balance) }} />}
              </BillHeaderStatus>
            )}
            {(related.length > 0 || news) && (
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                {news && <PressLink press={pressSummary(news)} builtOn={builtOn} />}
                {related.length > 0 && <RelatedActsLink count={relatedCount(related)} acts={related.length} />}
              </div>
            )}
            <HeaderDetails label={c ? 'Titlul oficial și inițiatorii' : 'Inițiatorii și fișa Camerei'}>
              {c && <p className="mt-2 text-sm leading-6 text-muted">Titlul oficial: <Linked text={bill.titlu} slug={slug} /></p>}
              {f.obiect && (
                <div className="mt-5 rounded-xl bg-sunken px-4 py-3">
                  <p className="text-xs font-semibold text-muted">Ce scrie pe fișa Camerei</p>
                  <p className="mt-1 text-[15px] leading-7 text-body"><Linked text={f.obiect} slug={slug} /></p>
                </div>
              )}
              <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-5 text-sm sm:grid-cols-4">
                <div>
                  <dt className="text-muted">Inițiator</dt>
                  <dd className="font-semibold text-ink">{initiator ?? '–'}</dd>
                </div>
                <div>
                  <dt className="text-muted">Decide la final</dt>
                  <dd className="font-semibold text-ink">{f.cameraDecizionala ?? '–'}</dd>
                </div>
                <div>
                  <dt className="text-muted">Tipul legii</dt>
                  <dd className="font-semibold text-ink">{f.caracter ? (LAW_TYPE[f.caracter] ?? f.caracter) : '–'}</dd>
                </div>
                <div>
                  <dt className="text-muted">Procedură de urgență</dt>
                  <dd className="font-semibold text-ink">{/^da/i.test(f.urgenta ?? '') ? 'Da' : 'Nu'}</dd>
                </div>
              </dl>
              <Signers signers={f.initiatori} pages={mpPages} />
            </HeaderDetails>
          </div>
        </header>

        <OpenOnHash />
        {/* După cap, în ordinea în care cititorul hotărăște: ce e bine și ce strică, unde e proiectul și ce s-a mai
            întâmplat (alături, de la lg), apoi cum s-ar schimba legea și ce alt proiect schimbă același text. Analiza
            modelelor și restul dovezilor vin după. */}
        {c && balance && <BillBalance data={balance} level={c.riskLevel} stale={isStale(fresh.balance)} />}
        {c && (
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
        )}

        <div className={`mt-6 grid gap-6 ${happenings.length > 0 ? 'lg:grid-cols-2' : ''}`}>
          {senateUntil ? <OpenUntil deadline={consultDeadline!} days={consultDays} open={statusCard(builtOn)} closed={statusCard(addDays(senateUntil, 1))} /> : statusCard(builtOn)}
          <BillHappenings items={happenings} note={happeningsNote} builtOn={builtOn} billId={bill.numar} shown={3} />
        </div>
        {mo && <MoPublication law={mo.law} readOn={mo.readOn} />}

        {f.consultare && (
          <Consultation c={f.consultare} builtOn={builtOn} billId={bill.numar} />
        )}
        {senat && senateUntil && <SenateConsultation senat={senat} until={senateUntil} builtOn={builtOn} />}

        <BillSimulare slug={slug} />
        {trimiteriNotices && <BillLintNotice notices={trimiteriNotices} currentPath={`/camera/${slug}`} />}

        {c && analysis && (
          <ModelsVerdict score={c.riskScore} level={c.riskLevel} council={analysis.council} slug={slug}>
            <ModelFindings council={analysis.council} slug={slug} />
            <ModelsDisagree check={analysis.check} slug={slug} />
            <ScoreTrajectory analysis={analysis} versions={versions} opinions={avizeOpinions(avize?.documents ?? [])} />
            {pairwise && <PairwiseComparison view={pairwise} level={c.riskLevel} />}
            <ScoreHistory analysis={analysis} versions={versions} />
            {changed && <StaleNote text={changed} />}
            <ReportIssue billId={bill.numar} target="consensus" />
          </ModelsVerdict>
        )}
        <BillReports reports={reports} manual={manualCorrections(analysis?.corrections, reports)} />
        <BillAvize slug={slug} />
        <BillAgenda items={agenda} billId={bill.numar} />
        <BillVotes data={votes} pages={mpPages} billId={bill.numar} />

        {versions && <BillVersions data={versions} amendments={isStale(fresh.amendments) ? null : amendments} pages={mpPages} />}
        {amendments && <BillAmendments data={amendments} pages={mpPages} />}
        {comparing && (
          <section aria-labelledby="versiuni" role="note" className={`${panel} mt-6 p-6 sm:p-7`}>
            <h2 id="versiuni" className="text-base font-semibold text-ink">
              Cum s-a schimbat pe drum
            </h2>
            <p className="mt-2 text-[15px] leading-7 text-body">
              Proiectul a trecut prin mai multe forme. Le comparăm acum, una câte una, ca să vezi ce s-a schimbat și dacă a devenit mai riscant; rezultatul
              apare aici în zilele următoare.
            </p>
          </section>
        )}

        {action && <WhatYouCanDo {...action.props} />}

        {c && (
          <>
            <ShareBill share={share} billId={bill.numar} builtOn={builtOn} className="mt-10" />
            <FollowLine billId={bill.numar} className="mt-6" />
          </>
        )}

        {f.comisii && (
          <section aria-labelledby="comisii" className="mt-12">
            <h2 id="comisii" className="font-display text-2xl font-normal sm:text-3xl">
              Comisiile
            </h2>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {(
                [
                  ['Fac raportul', f.comisii.raport],
                  ['Dau aviz', f.comisii.aviz],
                ] as const
              ).map(([title, list]) =>
                list.length ? (
                  <div key={title} className={`${panel} p-5`}>
                    <h3 className="text-sm font-semibold text-muted">{title}</h3>
                    <ul className="mt-2 space-y-2 text-[15px] leading-6">
                      {list.map((r) => (
                        <li key={r.idc}>
                          <a href={committees[r.idc]?.url ?? '#'} target="_blank" rel="noopener noreferrer" className="text-ink underline-offset-4 hover:underline">
                            {r.nume}
                          </a>
                          {committees[r.idc]?.email && <span className="block text-xs text-muted">{committees[r.idc].email}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null,
              )}
            </div>
            {(deadline || f.comisii.termenRaport) && (
              <p className="mt-3 text-sm text-muted">
                {deadline && `Termen pentru amendamente: ${formatDateRo(deadline)}. `}
                {f.comisii.termenRaport && `Termen pentru raport: ${formatDateRo(f.comisii.termenRaport)}.`}
              </p>
            )}
            {(f.comisii.suspecte?.length ?? 0) > 0 && (
              <p className="mt-2 text-sm leading-6 text-muted">
                Pe fișa Camerei, {f.comisii.suspecte!.map((x) => `termenul pentru ${x.label} e ${formatDateRo(x.date)}`).join(', iar ')}, înainte ca
                proiectul să ajungă la Cameră: probabil o greșeală de tipar pe cdep.ro, așa că {f.comisii.suspecte!.length > 1 ? 'nu le luăm' : 'nu-l luăm'}{' '}
                drept termen.
              </p>
            )}
          </section>
        )}

        {news && (
          <div className="mt-12">
            <BillNews billId={bill.numar} news={news} builtOn={builtOn} />
          </div>
        )}

        <RelatedActs acts={related} />

        {form && <FormText form={form} billId={bill.numar} />}

        {(f.documente?.length ?? 0) > 0 && (
          <section aria-labelledby="documente" className="mt-12">
            <h2 id="documente" className="font-display text-2xl font-normal sm:text-3xl">
              Documente oficiale
            </h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {f.documente!.map((d) => {
                const copy = copies.get(d.url);
                return (
                  <span key={d.url} className="inline-flex flex-wrap items-center gap-x-2">
                    <a
                      href={d.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      {...trackAttrs('official_source_open', { bill_id: bill.numar, source: 'cdep_pdf', doc: d.eticheta })}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-body transition-colors hover:border-line-strong hover:text-ink"
                    >
                      <FileText className="h-3.5 w-3.5 text-muted" aria-hidden />
                      {d.eticheta}
                    </a>
                    {copy && <CopyLink copy={copy} billId={bill.numar} doc={d.eticheta} />}
                  </span>
                );
              })}
            </div>
            <ChangedDocs
              items={f.documente!.flatMap((d) => (copies.has(d.url) ? [{ label: d.eticheta, copy: copies.get(d.url)! }] : []))}
              site="cdep.ro"
              analyzedAt={analysis?.updatedAt}
              billId={bill.numar}
            />
          </section>
        )}

        {f.timeline.length > 0 && (
          <ProcedureTimeline timeline={f.timeline} docs={committeeAvize} sheetUrl={bill.url} billId={bill.numar} hasReport={status.hasReport} />
        )}

        <p className="mt-10 text-xs leading-5 text-muted">
          Date preluate de pe{' '}
          <a href={bill.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
            fișa proiectului de pe cdep.ro
          </a>
          , citite pe {formatDateRo(bill.cititLa.slice(0, 10))}.
          {!c &&
            (!f.documente?.some((d) => /^Forma /i.test(d.eticheta))
              ? ' N-are analiză: textul proiectului nu e pe fișa Camerei.'
              : form
                ? ' Analiza modelelor AI apare în următoarele zile lucrătoare.'
                : ' N-are analiză: PDF-ul proiectului de pe cdep.ro nu s-a putut citi.')}
        </p>
      </article>
    </Container>
  );
}
