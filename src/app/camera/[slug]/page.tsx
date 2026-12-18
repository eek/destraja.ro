import { notFound } from 'next/navigation';
import FollowLine from '@/components/alerts/FollowLine';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowLeft, ChevronDown, ExternalLink, FileText, Megaphone } from 'lucide-react';
import {
  type CdepSheet,
  cdepParty,
  getBillAmendments,
  getBillVersions,
  getCdepAnalysis,
  getCdepBill,
  getCdepSlugs,
  getCommittees,
  getVersionsStatus,
  initiatorLabel,
  registeredYear,
} from '@/lib/cdep';
import { isStale, staleness } from '@/lib/fresh';
import StaleNote from '@/components/bills/StaleNote';
import { BillHeaderStatus, FreshnessStatus } from '@/components/bills/BillHeaderStatus';
import { dayDiff, shortCommittee, shortDate } from '@/lib/cdep-text';
import { resolveStatus } from '@/lib/bill-status';
import BillStatusCard from '@/components/camera/BillStatusCard';
import { StuckLine } from '@/components/camera/StuckNote';
import { stillness } from '@/lib/uitate';
import MoPublication from '@/components/mo/MoPublication';
import { getMoLaw } from '@/lib/mo';
import { RISK } from '@/lib/risk';
import { formatDateRo, todayISO } from '@/lib/format';
import { trackAttrs } from '@/lib/analytics';
import { Container, PartyTag, RiskChip, btnPrimary, linkCls, panel } from '@/components/ui';
import OtherChamberPage from '@/components/bills/OtherChamberPage';
import { canonicalPath, nonCanonicalPair } from '@/lib/cross-chamber';
import { RouteBar, RouteSteps, type RouteStep } from '@/components/bills/BillRoute';
import WhatYouCanDo from '@/components/camera/WhatYouCanDo';
import { cameraAction } from '@/lib/camera-action';
import BillVersions from '@/components/camera/BillVersions';
import { ChangedDocs, CopyLink } from '@/components/bills/DocumentCopies';
import { getDocumentCopies } from '@/lib/documente';
import BillAmendments from '@/components/camera/BillAmendments';
import { getMpPageSlugs } from '@/lib/mp-pages';
import BillBalance from '@/components/bills/BillBalance';
import ModelsVerdict from '@/components/bills/ModelsVerdict';
import PairwiseComparison from '@/components/bills/PairwiseComparison';
import { getPairwise } from '@/lib/pairwise';
import ReportIssue from '@/components/bills/ReportIssue';
import RiskInfo from '@/components/bills/RiskInfo';
import BillAvize from '@/components/bills/BillAvize';
import LiveDeadline from '@/components/bills/LiveDeadline';
import OpenUntil from '@/components/camera/OpenUntil';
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
import BillActions, { PrimaryAction } from '@/components/bills/BillActions';
import type { ShareInput } from '@/lib/share';
import { SITE_URL } from '@/lib/site';
import { getVerifiedBillNotices, pdfHref, plainNote } from '@/lib/trimiteri';
import BillLintNotice from '@/components/trimiteri/BillLintNotice';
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
  const mpPages = amendments || votes ? await getMpPageSlugs() : new Set<string>();
  const otherChamber = await nonCanonicalPair(`/camera/${slug}`);
  // Copiile noastre ale PDF-urilor de pe cdep.ro (data/documente/manifest.jsonl, servite din R2 la /documente/…).
  const copies = await getDocumentCopies(slug);
  // „Textul depus” din capul paginii: PDF-ul inițiatorului (de pe senat.ro când Senatul a votat primul).
  const filed = await filedTextPdf(slug);
  const comparing = !versions && versionsStatus?.pending.includes(slug);
  if (!bill) notFound();

  const f = bill.fisa;
  const c = analysis?.consensus;
  // Ce e din analiza anterioară (src/lib/fresh.ts): apare cu notă; legăturile amendamentelor cu schimbările, deloc.
  const fresh = staleness(slug);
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
  const atChamber = ['comisii', 'raport', 'plen', 'altele'].includes(stage);
  // Proiectele din anii trecuți încă în dezbatere (scripts/straja-cdep-vechi.mjs): anul înregistrării se vede lângă număr.
  const year = registeredYear(bill);
  const older = year < Number(builtOn.slice(0, 4));
  // Camera decizională votează a doua: dacă decide Camera, Senatul a votat deja.
  const senateFirst = /camera/i.test(f.cameraDecizionala ?? '');
  const senateVote = f.timeline.find((t) => t.camera === 'Senat' && /adoptat|respins/i.test(t.actiune));
  const firstDate = f.timeline[0]?.data;
  const initiator = initiatorLabel(f);

  // Termenul pentru raport doar cât proiectul e la comisii; după, ar fi o dată veche.
  const committeeDetail = status.hasReport
    ? 'raport depus'
    : f.comisii?.termenRaport
      ? `raport până pe ${formatDateRo(f.comisii.termenRaport)}`
      : 'avize și raport';
  const steps: RouteStep[] = senateFirst
    ? [
        { label: 'Depus', detail: [initiator, f.numarSenat ? `la Senat, cu nr. ${f.numarSenat}` : 'la Senat'].filter(Boolean).join(', ') },
        {
          label: 'Senatul',
          short: 'Senat',
          detail: senateVote ? `prima cameră; l-a ${/respins/i.test(senateVote.actiune) ? 'respins' : 'adoptat'} pe ${formatDateRo(iso(senateVote.data))}` : 'prima cameră',
        },
        { label: 'Comisiile Camerei', short: 'Comisii', detail: committeeDetail },
        { label: 'Plenul Camerei', short: 'Plen', detail: 'decide la final' },
        { label: 'Promulgare', short: 'Promul\u00adgare', detail: 'și Monitorul Oficial' },
      ]
    : [
        { label: 'Depus', detail: [initiator, firstDate && `pe ${formatDateRo(iso(firstDate))}`].filter(Boolean).join(', ') || 'la Cameră' },
        { label: 'Comisiile Camerei', short: 'Comisii', detail: committeeDetail },
        { label: 'Plenul Camerei', short: 'Plen', detail: 'prima cameră' },
        { label: 'Senatul', short: 'Senat', detail: 'decide la final' },
        { label: 'Promulgare', short: 'Promul\u00adgare', detail: 'și Monitorul Oficial' },
      ];
  const committeesStep = senateFirst ? 2 : 1;
  const now = {
    comisii: committeesStep,
    raport: committeesStep + 1,
    plen: committeesStep + 1,
    altele: committeesStep + 1,
    senat: senateFirst ? 1 : 3,
    promulgare: 4,
    lege: 5,
    incheiat: -1,
  }[stage];

  const byParty: Record<string, number> = {};
  for (const i of f.initiatori) {
    const party = cdepParty(i.partid) || 'Neafiliați';
    byParty[party] = (byParty[party] ?? 0) + 1;
  }
  const partyEntries = Object.entries(byParty).sort((a, b) => b[1] - a[1]);

  const report = f.comisii?.raport ?? [];
  const deadline = f.comisii?.termenAmendamente ?? null;
  const daysLeft = deadline ? dayDiff(deadline, builtOn) : null;
  const form = c?.senatForm;
  // „Ce poți face” după starea proiectului (src/lib/camera-action.ts), cu greșelile verificate pe PDF în mesaj.
  const reportIdc = new Set(report.map((r) => r.idc));
  const sentForReport = f.timeline.find((t) => /^trimis pentru raport/i.test(t.actiune) && /^\d{2}\.\d{2}\.\d{4}$/.test(t.data));
  const action = cameraAction({
    numar: bill.numar,
    titlu: bill.titlu,
    stage,
    hasReport: status.hasReport,
    termenAmendamente: deadline,
    termenRaport: f.comisii?.termenRaport ?? null,
    sentForReport: sentForReport ? iso(sentForReport.data) : null,
    stillSince: still?.last.date ?? null,
    meetings: agenda
      .filter((a) => a.chamber === 'camera' && !a.plen && reportIdc.has(Number(a.comisieId)))
      .map((a) => ({ zi: a.zi, ora: a.ora, idc: Number(a.comisieId), comisie: a.comisie })),
    proposal: form?.proposalContent ? form : null,
    findings: (trimiteriNotices?.findings ?? []).map((r) => ({ note: plainNote(r.vn), pdf: pdfHref(r.pu, r.pg) })),
    conflicts: (trimiteriNotices?.conflicts ?? []).map((x) => ({
      note: plainNote(x.note),
      others: x.bills.filter((b) => b.bill_path !== `/camera/${slug}`).map((b) => b.bill_id),
    })),
    today: builtOn,
  });
  // Acțiunea principală din capul paginii: consultarea publică a Camerei cât e deschisă (butonul duce la banda ei), altfel
  // scrisoarea către comisie din „Ce poți face”, cu aceeași etichetă ca butonul de acolo.
  const consultDays = f.consultare ? dayDiff(f.consultare.termen, builtOn) : -1;
  const consultDeadline = f.consultare ? f.consultare.termen.split('-').reverse().join('-') : null;
  const plural = (action.meeting ? 1 : report.length) > 1;
  const committeeAction =
    atChamber && report.length > 0 ? (
      <PrimaryAction href="#actiune" billId={bill.numar} target="comisie">
        {action.kind === 'blocat' ? `Cere raportul ${plural ? 'comisiilor' : 'comisiei'}` : 'Scrie comisiei'}
      </PrimaryAction>
    ) : null;
  const primaryAction =
    f.consultare && consultDays >= 0 ? (
      <OpenUntil
        deadline={consultDeadline!}
        days={consultDays}
        open={
          <PrimaryAction href="#consultare" billId={bill.numar} target="consultare">
            Trimite o propunere
          </PrimaryAction>
        }
        closed={committeeAction}
      />
    ) : (
      committeeAction
    );
  // Mesajul pentru „Trimite” (src/lib/share.ts): fără analiză, titlul oficial și stadiul.
  const share: ShareInput = {
    title: c?.plainTitle ?? bill.titlu,
    number: bill.numar,
    url: `${SITE_URL}/camera/${slug}`,
    risk: c ? { level: c.riskLevel, score: c.riskScore } : null,
    stale: isStale(fresh.analysis),
    stage: status.title,
    consultationEnd: f.consultare?.termen ?? null,
    canAct: atChamber && report.length > 0,
  };

  // Pașii de la depunere la Monitorul Oficial, strânși în cardul „Unde e acum” sub „Tot drumul proiectului” (#traseu).
  const route =
    now >= 0 ? (
      <>
        <RouteSteps steps={steps} now={now} slug={slug} />
        <p className="mt-4 text-sm leading-6 text-body">
          {senateFirst ? 'Senatul a votat primul, iar Camera Deputaților decide la final.' : 'Camera Deputaților votează prima, iar Senatul decide la final.'}
          {older && ` A fost înregistrat la Cameră pe ${formatDateRo(bill.inregistrat)}${atChamber ? ' și e încă în dezbatere.' : '.'}`}
        </p>
        <p className="mt-2 text-xs leading-5 text-muted">Pe fișa Camerei: {status.sheetStage || bill.stadiu}</p>
      </>
    ) : null;

  return (
    <Container className="max-w-[920px] py-8 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link href="/camera" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-body hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Toate proiectele de la Cameră
        </Link>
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
                {f.numarSenat && ` · ${f.numarSenat} la Senat`}
                {older && ` · înregistrat în ${year}`}
              </span>
            </div>
            {/* Pe rândul lui, ca să nu se rupă în coloane înguste pe telefon. */}
            {f.consultare && consultDays >= 0 && (
              <OpenUntil
                deadline={consultDeadline!}
                days={consultDays}
                open={
                  <p className="mt-2 text-sm leading-6">
                    <span className="mr-1.5 text-muted">Consultare publică:</span>
                    <LiveDeadline deadline={consultDeadline!} days={consultDays} />
                  </p>
                }
                closed={null}
              />
            )}
            <h1 className="font-display mt-4 text-[clamp(1.7rem,3.6vw,2.6rem)] font-normal leading-[1.15]">{c?.plainTitle ?? bill.titlu}</h1>
            {c && (
              <p className="mt-4 text-[17px] leading-7 text-ink sm:text-lg sm:leading-8">
                <Cited slug={slug} text={c.summaryTlDr} />
              </p>
            )}
            <BillActions primary={primaryAction} slug={slug} billId={bill.numar} share={share} builtOn={builtOn} filed={filed} />

            {c && (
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
              {partyEntries.length > 0 && (
                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-5 text-sm">
                  <span className="text-muted">Semnat de {f.initiatori.length} parlamentari:</span>
                  {partyEntries.map(([party, n]) => (
                    <span key={party} className="inline-flex items-center gap-1">
                      <PartyTag party={party} />
                      <span className="text-xs tabular-nums text-muted">{n}</span>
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
          <BillStatusCard
            status={status}
            readAt={bill.cititLa}
            builtOn={builtOn}
            still={still}
            slug={slug}
            bar={now >= 0 ? <RouteBar steps={steps} now={now} /> : null}
            route={route}
          />
          <BillHappenings items={happenings} note={happeningsNote} builtOn={builtOn} billId={bill.numar} shown={3} />
        </div>
        {mo && <MoPublication law={mo.law} readOn={mo.readOn} />}

        {f.consultare && (
          <Consultation c={f.consultare} builtOn={builtOn} billId={bill.numar} />
        )}

        <BillSimulare slug={slug} />
        {trimiteriNotices && <BillLintNotice notices={trimiteriNotices} currentPath={`/camera/${slug}`} />}

        {c && analysis && (
          <ModelsVerdict score={c.riskScore} level={c.riskLevel} council={analysis.council} slug={slug}>
            <ScoreTrajectory analysis={analysis} versions={versions} opinions={avizeOpinions(avize?.documents ?? [])} />
            {pairwise && <PairwiseComparison view={pairwise} level={c.riskLevel} />}
            <ScoreHistory analysis={analysis} versions={versions} />
            {isStale(fresh.analysis) && <StaleNote text="Legea modificată sau textul proiectului s-a schimbat de la această analiză; se actualizează." />}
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

        {atChamber && report.length > 0 && (
          <WhatYouCanDo
            action={action}
            billId={bill.numar}
            committees={report.map((r) => ({ idc: r.idc, nume: r.nume, url: committees[r.idc]?.url, email: committees[r.idc]?.email }))}
            deadline={deadline}
            daysLeft={daysLeft}
            termenRaport={f.comisii?.termenRaport ?? null}
            hasProposal={Boolean(form?.proposalContent)}
            lint={{ findings: trimiteriNotices?.findings.length ?? 0, conflicts: trimiteriNotices?.conflicts.length ?? 0 }}
          />
        )}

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
          {!c && ' Analiza modelelor AI vine pentru proiectele noi și pentru cele programate la vot.'}
        </p>
      </article>
    </Container>
  );
}

/**
 * Consultarea publică de la Cameră: când Camera e prima sesizată, oricine poate trimite o propunere până la termen, printr-un
 * formular de pe cdep.ro. Deschisă, stă sus, cu butonul; încheiată, rămâne doar o notă cu câte propuneri s-au trimis.
 */
function Consultation({ c, builtOn, billId }: { c: NonNullable<CdepSheet['consultare']>; builtOn: string; billId: string }) {
  const days = dayDiff(c.termen, builtOn);
  const sent = c.propuneri === 0 ? 'Nu s-a trimis încă nicio propunere' : `S-au trimis până acum ${c.propuneri === 1 ? 'o propunere' : `${c.propuneri} propuneri`}`;
  const closed = (
    <p className="mt-6 flex items-start gap-2 rounded-2xl border border-line bg-surface px-5 py-4 text-[15px] leading-7 text-body">
      <Megaphone className="mt-1 h-4 w-4 shrink-0 text-muted" aria-hidden />
      Consultarea publică de la Cameră s-a încheiat pe {formatDateRo(c.termen)}, cu {c.propuneri === 1 ? 'o propunere trimisă' : `${c.propuneri} propuneri trimise`}.
    </p>
  );
  if (days < 0) return closed;
  // Deschisă la build: dacă termenul trece până la build-ul următor, browserul trece la nota de încheiere.
  const open = (
    <section id="consultare" aria-labelledby="consultare-titlu" className="mt-6 scroll-mt-20 rounded-2xl bg-band p-6 text-on-band sm:p-8">
      <p className="inline-flex items-center gap-2 text-sm font-semibold text-on-band-muted">
        <Megaphone className="h-4 w-4" aria-hidden />
        Consultare publică la Camera Deputaților
      </p>
      <h2 id="consultare-titlu" className="font-display mt-2 text-2xl font-semibold text-on-band sm:text-[1.75rem]">
        Poți trimite o propunere până pe {formatDateRo(c.termen)}
      </h2>
      <p className="mt-3 max-w-[64ch] text-[15.5px] leading-7 text-on-band-muted">
        Camera e prima care dezbate proiectul, așa că oricine poate trimite o propunere sau o sugestie la text. {sent}.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        {c.formular && (
          <a
            href={c.formular}
            target="_blank"
            rel="noopener noreferrer"
            {...trackAttrs('official_source_open', { bill_id: billId, source: 'cdep_consultation_form' })}
            className={`${btnPrimary} min-h-12 bg-on-band px-5 text-[15px] text-band hover:bg-on-band`}
          >
            Trimite o propunere pe cdep.ro
            <ExternalLink className="h-4 w-4" aria-hidden />
            <span className="sr-only">(se deschide într-o filă nouă)</span>
          </a>
        )}
        <span className="text-sm text-on-band [&_*]:text-on-band">
          <LiveDeadline deadline={c.termen.split('-').reverse().join('-')} days={days} withDate={false} />
        </span>
      </div>
      <p className="mt-4 text-xs leading-5 text-on-band-muted">Formularul e pe site-ul Camerei Deputaților; ce scrii acolo ajunge la Cameră, nu la noi.</p>
    </section>
  );
  return <OpenUntil deadline={c.termen.split('-').reverse().join('-')} days={days} open={open} closed={closed} />;
}
