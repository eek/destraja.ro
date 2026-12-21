import { getAllBills, getDataSyncedAt } from '@/lib/bills';
import { getCdepAnalysis, getCdepBill, getCdepList, getCdepSigned, getVersionsStatus } from '@/lib/cdep';
import { STAGES } from '@/lib/cdep-text';
import { PRESS_RECENT_DAYS, computeMpStats } from '@/lib/stats';
import { addDays, todayISO } from '@/lib/format';
import { bucharestDay } from '@/lib/score-history';
import type { RiskLevel } from '@/lib/types';
import type { Metadata } from 'next';
import HomeClient, { type HomePress } from '@/components/home/HomeClient';
import { byRiskThenLast, type HomeCamItem, type HomeSenItem } from '@/components/home/types';
import { getTodayItems } from '@/lib/azi-data';
import { getChamberPress } from '@/lib/camera-press';
import { forPage } from '@/lib/azi';
import { openDeadlines } from '@/lib/termene';
import { getGuvernRows } from '@/lib/guvern';

// Titlul și descrierea vin din layout; adresa canonică o punem aici, nu în layout, unde ar moșteni-o toate paginile.
export const metadata: Metadata = { alternates: { canonical: '/' } };

const AT_CHAMBER = new Set(STAGES.filter((s) => s.atChamber).map((s) => s.key));

// „02-11-2026” (Senat) sau „02.11.2026” (Camera) → „2026-11-02”.
const iso = (d: string) => d.split(/[-.]/).reverse().join('-');
/** Ziua ultimului pas oficial din fișă. */
const lastStep = (dates: string[], today: string) => dates.map(iso).filter((d) => d <= today).sort().at(-1) ?? null;

// Pagina principală adună Senatul (consultarea publică) și Camera (dezbaterea). Lista completă a Senatului e pe /senat.
export default async function HomePage() {
  const [syncedAt, full, cdep, versionsStatus] = await Promise.all([getDataSyncedAt(), getAllBills(), getCdepList(), getVersionsStatus()]);
  const mpCount = computeMpStats([...full, ...(await getCdepSigned())]).length;
  const builtOn = todayISO();

  // Doar consultările încă deschise și doar câmpurile desenate: toate proiectele Senatului, întregi, făceau 812 din cei
  // 968 kB ai paginii.
  const senat: HomeSenItem[] = full
    .filter((b) => iso(b.consultationDeadline) >= builtOn)
    .map((b) => ({
      slug: b.slug,
      numar: b.id,
      title: b.analysis.consensus.plainTitle,
      level: b.analysis.consensus.riskLevel,
      score: b.analysis.consensus.riskScore,
      deadline: iso(b.consultationDeadline),
      last: lastStep(b.timeline.map((t) => t.date), builtOn),
      bad: b.balance?.worst ?? null,
      press: (b.news?.articles ?? []).flatMap((a) => (a.publishedAt && a.publishedAt >= addDays(builtOn, -PRESS_RECENT_DAYS) ? [a.publishedAt] : [])),
    }));

  const atChamber = cdep.filter((p) => AT_CHAMBER.has(p.stage));
  const read = await Promise.all(atChamber.map(async (p) => ({ p, sheet: await getCdepBill(p.slug), analysis: await getCdepAnalysis(p.senat ?? p.slug) })));
  const rated: HomeCamItem[] = read
    .flatMap(({ p, sheet }) =>
      p.risk
        ? [
            {
              href: p.senat ? `/legi/${p.senat}` : `/camera/${p.slug}`,
              numar: p.numar,
              title: p.risk.plainTitle,
              level: p.risk.level,
              score: p.risk.score,
              stage: STAGES.find((s) => s.key === p.stage)!.label,
              last: lastStep(sheet?.fisa.timeline.map((t) => t.data) ?? [], builtOn),
              change: p.textChange?.direction ?? null,
              after: p.textChange?.after ?? null,
              bad: p.balance?.worst ?? null,
            },
          ]
        : [],
    )
    .sort(byRiskThenLast);
  // Câte au deocamdată doar analiza ChatGPT (cele din anii trecuți, până ajung la rând la Gemini și Claude): scorul lor nu
  // e al celor trei modele, iar pagina o spune.
  const onlyChatGpt = read.filter(({ p, analysis }) => {
    const ok = (['agy', 'claude', 'codex'] as const).filter((m) => analysis?.council[m]?.status === 'ok');
    return p.risk && ok.length === 1 && ok[0] === 'codex';
  }).length;
  const counts: Record<RiskLevel, number> = { red: 0, yellow: 0, green: 0 };
  for (const p of rated) counts[p.level] += 1;
  const worse = rated.filter((p) => p.change === 'mai_riscant');

  // Presa de la ambele camere: la Cameră, proiectele cu analiză, inclusiv legile ieșite din ele (src/lib/camera-press.ts).
  const pressSources = [
    ...full.map((b) => ({ id: b.id, href: `/legi/${b.slug}`, plainTitle: b.analysis.consensus.plainTitle, news: b.news })),
    ...(await getChamberPress()).values(),
  ];
  // Un articol despre două proiecte e tot un articol: 2.344 de perechi erau 2.149 de articole (22 decembrie 2026).
  const seen = new Set<string>();
  const press: HomePress[] = pressSources
    .flatMap((b) =>
      (b.news?.articles ?? []).map((a) => ({
        url: a.url,
        title: a.title,
        outlet: a.outlet,
        date: a.publishedAt,
        billId: b.id,
        href: b.href,
        plainTitle: b.plainTitle,
      })),
    )
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
    .filter((a) => !seen.has(a.url) && seen.add(a.url));

  // Ce e nou și termenele deschise, la ambele camere; ordinea o face pagina.
  const all = await getTodayItems(builtOn);
  const azi = forPage(all, builtOn);
  // Toate termenele deschise, doar felul și ziua: pagina arată primele și numără restul, cu legătura spre /termene.
  const deadlineDates = openDeadlines(all, builtOn).map(({ kind, date }) => ({ kind, date }));
  // Proiectele în consultare la ministere, sub termenele Parlamentului (src/components/guvern/GuvernDeadlines.tsx).
  const guvern = (await getGuvernRows(builtOn)).filter((r) => r.deschis);

  return (
    <HomeClient
      azi={azi}
      deadlineDates={deadlineDates}
      guvern={guvern}
      senat={senat}
      builtOn={builtOn}
      updatedOn={syncedAt ? bucharestDay(syncedAt) : builtOn}
      mpCount={mpCount}
      cam={{
        total: atChamber.length,
        counts,
        onlyChatGpt,
        riskiest: rated.slice(0, 5),
        worse: worse.slice(0, 4),
        worseCount: worse.length,
        compared: versionsStatus?.compared ?? 0,
      }}
      press={{ total: press.length, latest: press.slice(0, 6) }}
    />
  );
}
