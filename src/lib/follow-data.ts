import { getBillBySlug } from './bills';
import { getCdepBill } from './cdep';
import { addDays, todayISO } from './format';
import { isoDate } from './bill-ids';
import { chamberRow, senateRow } from './istoric';
import { BUILT_AT, getBillSummaries, getLinkedChamberBill, getMovedSlugs, type BillSummary } from './open-data';
import { SITE_URL } from './site';
import { EVENTS_DAYS, EVENTS_KEPT, FOLLOW_VERSION, stepIds, type FollowDeadlineType, type FollowEntry, type FollowEvent, type FollowManifest } from './follow';

/**
 * Starea proiectelor pentru /urmarite (src/lib/follow.ts), scrisă la build ca /urmarite/stare.json: doar proiectele cu
 * pagină pe site, cu stadiul și termenele din datele deschise (src/lib/open-data.ts) și cei mai noi pași din fișele
 * oficiale. Un proiect al Senatului ajuns la Cameră are și pașii de pe fișa Camerei, fără rândurile despre Senat, pe care
 * le are deja fișa Senatului. Paginile proiectelor nu-l citesc la build (ar cere datele deschise pentru toate proiectele
 * pe fiecare pagină): butonul „Urmărește” ia instantaneul din același fișier, în browser.
 */

// Titlurile și pașii, tăiați: fișierul are ~2.700 de proiecte; pagina proiectului are textul întreg.
const TEXT_MAX = 110;
const clip = (s: string) => (s.length <= TEXT_MAX ? s : `${s.slice(0, TEXT_MAX).replace(/[\s,;:]+\S*$/, '')}…`);
// Fără analiză rămâne titlul oficial, fără începutul comun tuturor („Propunere legislativă pentru …” → „Pentru …”).
const officialTitle = (t: string) => {
  const rest = t.replace(/^(Proiect(ul)? de Lege|Propunere(a)? legislativă)\s+/i, '');
  return rest.charAt(0).toUpperCase() + rest.slice(1);
};
const TYPES: FollowDeadlineType[] = ['public_consultation', 'amendments', 'committee_report', 'plenary_scheduled'];

/** Toți pașii oficiali ai proiectului, cei mai noi întâi; în aceeași zi, cei scriși mai jos în fișă întâi. */
async function officialSteps(s: BillSummary): Promise<FollowEvent[]> {
  const out: (FollowEvent & { order: number })[] = [];
  const push = (steps: { date: string | null; action: string; text: string }[], source: 's' | 'c') => {
    const dated = steps.filter((x): x is { date: string; action: string; text: string } => Boolean(x.date));
    const ids = stepIds(dated, source);
    dated.forEach((x, i) => out.push({ id: ids[i], date: x.date, text: clip(x.text), order: out.length }));
  };
  if (s.page_chamber === 'senat') {
    const bill = await getBillBySlug(s.slug);
    if (bill) push(bill.timeline.map((t) => ({ date: isoDate(t.date), action: t.action, text: senateRow(t.action, bill.pdfs).text })), 's');
    const chamber = await getLinkedChamberBill(s.slug);
    if (chamber)
      push(
        chamber.fisa.timeline.filter((t) => !/senat/i.test(t.camera ?? '')).map((t) => ({ date: isoDate(t.data), action: t.actiune, text: chamberRow(t.actiune, chamber) })),
        'c',
      );
  } else {
    const bill = await getCdepBill(s.slug);
    if (bill) push(bill.fisa.timeline.map((t) => ({ date: isoDate(t.data), action: t.actiune, text: chamberRow(t.actiune, bill) })), 'c');
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.order - a.order).map(({ id, date, text }) => ({ id, date, text }));
}

async function entryOf(s: BillSummary, today: string): Promise<FollowEntry> {
  const steps = await officialSteps(s);
  const since = addDays(today, -EVENTS_DAYS);
  return {
    id: s.id,
    url: s.url.slice(SITE_URL.length),
    title: clip(s.plain_title ?? officialTitle(s.title)),
    risk: s.risk?.level ?? null,
    phase: s.phase,
    chamber: s.current_chamber,
    status: s.status,
    deadlines: s.deadlines.filter((d) => TYPES.includes(d.type)).map((d) => ({ type: d.type, chamber: d.chamber, date: d.date })),
    events: steps.slice(0, EVENTS_KEPT).filter((e) => e.date >= since),
    n: steps.length,
    last: steps[0]?.date ?? null,
  };
}

const withPage = (s: BillSummary) => s.url.startsWith(`${SITE_URL}/`);

let manifest: Promise<FollowManifest> | null = null;
/** O dată pe build: /urmarite/stare.json. */
export function getFollowManifest(): Promise<FollowManifest> {
  manifest ??= (async () => {
    const today = todayISO();
    const bills: FollowManifest['bills'] = {};
    for (const s of (await getBillSummaries()).filter(withPage)) bills[s.slug] = await entryOf(s, today);
    // Cine urmărea proiectul cu numărul de la Cameră îl găsește pe pagina de la Senat, unde s-a mutat.
    for (const [from, to] of await getMovedSlugs()) if (bills[to]) bills[from] = bills[to];
    return { v: FOLLOW_VERSION, built_at: BUILT_AT, bills };
  })();
  return manifest;
}
