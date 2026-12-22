import { getBillSummaries } from '@/lib/open-data';
import { getOugRows, ougLabel, stateLabel } from '@/lib/ordonante';
import type { SiteIndex } from '@/lib/search';

// Ce știe site-ul despre fiecare rezultat de pe /cauta, la build: stadiul de acum al proiectelor (același ca în datele
// deschise și în MCP, din fișa oficială) și ordonanțele de urgență analizate, pe care serverul de căutare nu le are.
export const dynamic = 'force-static';

export async function GET() {
  const statuses: string[] = [];
  const bills: SiteIndex['bills'] = {};
  for (const b of await getBillSummaries()) {
    let at = statuses.indexOf(b.status);
    if (at < 0) at = statuses.push(b.status) - 1;
    const open = b.submission_window.status === 'open' ? b.submission_window.closes_on : null;
    bills[b.slug] = open ? [at, b.in_debate ? 1 : 0, open] : [at, b.in_debate ? 1 : 0];
  }
  const ordinances = (await getOugRows()).flatMap((x) =>
    x.hasPage && x.risk
      ? [{ n: x.n, year: x.year, id: ougLabel(x), url: `/ordonante/${x.slug}`, title: x.risk.plainTitle, official: x.title, risk: x.risk.level, score: x.risk.score, stage: stateLabel(x.state)?.label ?? null }]
      : [],
  );
  return Response.json({ statuses, bills, ordinances } satisfies SiteIndex);
}
