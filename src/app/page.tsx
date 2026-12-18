import { getAllBills, getDataSyncedAt, toLite } from '@/lib/bills';
import { getCdepIndex, getCdepList, getCdepSigned, getVersionsStatus, registeredYear } from '@/lib/cdep';
import { STAGES } from '@/lib/cdep-text';
import { computeMpStats } from '@/lib/stats';
import { formatDateRo, todayISO } from '@/lib/format';
import type { RiskLevel } from '@/lib/types';
import type { Metadata } from 'next';
import HomeClient, { type HomeCamItem, type HomePress } from '@/components/home/HomeClient';
import { getTodayItems } from '@/lib/azi-data';
import { getChamberPress } from '@/lib/camera-press';
import { forPage } from '@/lib/azi';
import { openDeadlines } from '@/lib/termene';
import { getGuvernRows } from '@/lib/guvern';

// Titlul și descrierea vin din layout; adresa canonică o punem aici, nu în layout, unde ar moșteni-o toate paginile.
export const metadata: Metadata = { alternates: { canonical: '/' } };

const AT_CHAMBER = new Set(STAGES.filter((s) => s.atChamber).map((s) => s.key));

// Pagina principală adună Senatul (consultarea publică) și Camera (dezbaterea). Lista completă a Senatului e pe /senat.
export default async function HomePage() {
  const [syncedAt, full, cdep, index, versionsStatus] = await Promise.all([getDataSyncedAt(), getAllBills(), getCdepList(), getCdepIndex(), getVersionsStatus()]);
  const bills = full.map(toLite);
  const mpCount = computeMpStats([...bills, ...(await getCdepSigned())]).length;
  const builtOn = todayISO();

  const rated: HomeCamItem[] = cdep.flatMap((p) =>
    p.risk && AT_CHAMBER.has(p.stage)
      ? [
          {
            slug: p.slug,
            numar: p.numar,
            title: p.risk.plainTitle,
            level: p.risk.level,
            score: p.risk.score,
            stage: STAGES.find((s) => s.key === p.stage)!.label,
            deadline: p.termenAmendamente,
            change: p.textChange?.direction ?? null,
            after: p.textChange?.after ?? null,
            bad: p.balance?.worst ?? null,
            consult: p.consultare?.termen ?? null,
          },
        ]
      : [],
  );
  const byScore = (a: HomeCamItem, b: HomeCamItem) => b.score - a.score;
  const counts: Record<RiskLevel, number> = { red: 0, yellow: 0, green: 0 };
  for (const p of rated) counts[p.level] += 1;
  const worse = rated.filter((p) => p.change === 'mai_riscant').sort(byScore);

  // Presa de la ambele camere: la Cameră, proiectele cu analiză, inclusiv legile ieșite din ele (src/lib/camera-press.ts).
  const pressSources = [
    ...full.map((b) => ({ id: b.id, href: `/legi/${b.slug}`, plainTitle: b.analysis.consensus.plainTitle, news: b.news })),
    ...(await getChamberPress()).values(),
  ];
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
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));

  // Ce e nou azi: pașii din ultimele două săptămâni și termenele deschise, la ambele camere; ordinea o face pagina.
  const all = await getTodayItems(builtOn);
  const azi = forPage(all, builtOn);
  // Toate termenele deschise (ziua fiecăruia): pagina arată primele, cu legătura spre lista întreagă de pe /termene.
  const deadlineDates = openDeadlines(all, builtOn).map((d) => d.date);
  // Proiectele în consultare la ministere, sub termenele Parlamentului (src/components/guvern/GuvernDeadlines.tsx).
  const guvern = (await getGuvernRows(builtOn)).filter((r) => r.deschis);

  return (
    <HomeClient
      azi={azi}
      deadlineDates={deadlineDates}
      guvern={guvern}
      bills={bills}
      builtOn={builtOn}
      syncedLabel={syncedAt ? formatDateRo(syncedAt) : null}
      mpCount={mpCount}
      cam={{
        total: rated.length,
        // Înregistrate în anul curent; cele din anii trecuți încă în dezbatere intră doar în `total`, dacă au analiză.
        registered: index?.proiecte.filter((p) => registeredYear(p) === index.an).length ?? cdep.length,
        counts,
        // Termenele trecute nu mai pot reveni; restul se filtrează în browser, după ziua de azi.
        amend: rated.filter((p) => p.deadline && p.deadline >= builtOn).sort((a, b) => a.deadline!.localeCompare(b.deadline!) || byScore(a, b)),
        consult: rated.filter((p) => p.consult && p.consult >= builtOn).sort((a, b) => a.consult!.localeCompare(b.consult!) || byScore(a, b)),
        riskiest: rated.filter((p) => p.level === 'red').sort(byScore).slice(0, 6),
        worse: worse.slice(0, 4),
        worseCount: worse.length,
        compared: versionsStatus?.compared ?? 0,
      }}
      press={{ total: press.length, latest: press.slice(0, 6) }}
    />
  );
}
