import { getAllBills, getDataSyncedAt } from '@/lib/bills';
import { getCdepAnalysis, getCdepList } from '@/lib/cdep';
import { STAGES } from '@/lib/cdep-text';
import { PRESS_RECENT_DAYS } from '@/lib/stats';
import { addDays, todayISO } from '@/lib/format';
import { bucharestDay } from '@/lib/score-history';
import type { RiskLevel } from '@/lib/types';
import type { Metadata } from 'next';
import HomeClient from '@/components/home/HomeClient';
import type { HomeSenItem } from '@/components/home/types';
import { getTodayItems } from '@/lib/azi-data';
import { forPage, ministryItem } from '@/lib/azi';
import { getGuvernRows } from '@/lib/guvern';

// Titlul și descrierea vin din layout; adresa canonică o punem aici, nu în layout, unde ar moșteni-o toate paginile.
export const metadata: Metadata = { alternates: { canonical: '/' } };

const AT_CHAMBER = new Set(STAGES.filter((s) => s.atChamber).map((s) => s.key));

// „02-11-2026” (Senat) → „2026-11-02”.
const iso = (d: string) => d.split('-').reverse().join('-');

// Pagina principală: ce se închide curând, ce e nou și cele două camere pe scurt. Listele întregi sunt pe /termene,
// /senat și /camera, presa pe /presa.
export default async function HomePage() {
  const builtOn = todayISO();
  const [syncedAt, full, cdep, bills, ministries] = await Promise.all([getDataSyncedAt(), getAllBills(), getCdepList(), getTodayItems(builtOn), getGuvernRows(builtOn)]);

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
      press: (b.news?.articles ?? []).flatMap((a) => (a.publishedAt && a.publishedAt >= addDays(builtOn, -PRESS_RECENT_DAYS) ? [a.publishedAt] : [])),
    }));

  const atChamber = cdep.filter((p) => AT_CHAMBER.has(p.stage));
  const counts: Record<RiskLevel, number> = { red: 0, yellow: 0, green: 0 };
  for (const p of atChamber) if (p.risk) counts[p.risk.level] += 1;
  // Câte au deocamdată doar analiza ChatGPT (cele din anii trecuți, până ajung la rând la Gemini și Claude): scorul lor nu
  // e al celor trei modele, iar pagina o spune.
  const analyses = await Promise.all(atChamber.map((p) => p.risk && getCdepAnalysis(p.senat ?? p.slug)));
  const onlyChatGpt = analyses.filter((a) => {
    const ok = (['agy', 'claude', 'codex'] as const).filter((m) => a?.council[m]?.status === 'ok');
    return ok.length === 1 && ok[0] === 'codex';
  }).length;

  // Un singur rând de proiecte: de la Senat, de la Cameră, ordonanțele de urgență și cele aflate în consultare la
  // ministere; ordinea o face pagina, pentru ziua cititorului.
  const items = [...bills, ...ministries.filter((r) => r.deschis).map(ministryItem)];

  return (
    <HomeClient
      items={forPage(items, builtOn)}
      senat={senat}
      builtOn={builtOn}
      updatedOn={syncedAt ? bucharestDay(syncedAt) : builtOn}
      cam={{ total: atChamber.length, counts, onlyChatGpt }}
    />
  );
}
