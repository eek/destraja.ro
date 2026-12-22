// Cum s-a votat: voturile nominale din plen ale proiectelor urmărite (data/votes, scris de scripts/straja-votes.mjs) și,
// pentru paginile parlamentarilor, votul fiecăruia.
import fs from 'node:fs/promises';
import path from 'node:path';
import type { BillVotes, PlenaryVote, RiskLevel, VoteChoice } from './types';
import { getCdepAnalysis, getCdepBill, getCdepIndex, getCdepSlugs, type CdepRow } from './cdep';
import { getAllBillsLite, getBillBySlug } from './bills';
import { getOfficialGroups } from './mp-contacts';
import { outcomeLabel } from './vote-text';
import { dissenters, type Dissenter, type GroupAt } from './votes-groups';

const DIR = path.join(process.cwd(), 'data', 'votes');

/** Fișierul unui proiect, cum l-a scris scripts/straja-votes.mjs. */
export async function readVotes(slug: string): Promise<BillVotes | null> {
  try {
    const data = JSON.parse(await fs.readFile(path.join(DIR, `${slug}.json`), 'utf8')) as BillVotes;
    return data.votes.length || data.committee.length ? data : null;
  } catch {
    return null;
  }
}

/** Voturile unui proiect, cu ce mai trebuie paginii lui. */
export interface BillVotesPage extends BillVotes {
  /** Legea e organică (cere majoritatea tuturor membrilor camerei); null când fișele nu spun. */
  organic: boolean | null;
  /** Cine a votat altfel decât grupul, pe id-ul votului. */
  dissenters: Record<string, Dissenter[]>;
}

let chamberRows: Promise<CdepRow[]> | null = null;
const organicOf = (raw: string | null | undefined) => (/^organic/i.test(raw ?? '') ? true : /^ordinar/i.test(raw ?? '') ? false : null);

export async function getBillVotes(slug: string): Promise<BillVotesPage | null> {
  const data = await readVotes(slug);
  if (!data) return null;
  const groups = await getGroupHistory();
  const official = await getOfficialGroups();
  const later = (date: string) => (mp: string) => groups.get(mp)?.find((g) => g.date > date)?.group ?? official.get(mp) ?? null;
  // Un proiect al Senatului ajuns la Cameră are felul legii pe amândouă fișele; cea a Senatului îl lasă uneori gol („-”).
  chamberRows ??= getCdepIndex().then((index) => index?.proiecte ?? []);
  const linked = (await chamberRows).find((r) => r.slug === slug || r.senat === slug);
  return {
    ...data,
    organic: organicOf((await getBillBySlug(slug))?.lawType) ?? organicOf(linked && (await getCdepBill(linked.slug))?.fisa.caracter),
    dissenters: Object.fromEntries(data.votes.map((v) => [v.id, dissenters(v, later(v.date))])),
  };
}

let allVotes: Promise<BillVotes[]> | null = null;
/** Toate fișierele din data/votes, citite o singură dată pe build. */
function getAllVotes() {
  allVotes ??= fs
    .readdir(DIR)
    .catch(() => [] as string[])
    .then((files) => Promise.all(files.filter((f) => f.endsWith('.json')).map((f) => readVotes(f.slice(0, -5)))))
    .then((list) => list.filter((d) => d !== null));
  return allVotes;
}

let groupHistory: Promise<Map<string, GroupAt[]>> | null = null;
/**
 * Grupul fiecărui parlamentar la fiecare vot din plen, de la cel mai vechi, după slug-ul paginii lui. Fără ședințele
 * comune: acolo cdep.ro scrie grupurile senatorilor altfel decât Senatul (Dunca Marius, neafiliat, apare la PSD).
 */
export function getGroupHistory() {
  groupHistory ??= (async () => {
    const out = new Map<string, GroupAt[]>();
    for (const data of await getAllVotes())
      for (const v of data.votes.filter((v) => !v.joint))
        for (const m of v.members) {
          const list = out.get(m.mp) ?? [];
          list.push({ date: v.date, group: m.party });
          out.set(m.mp, list);
        }
    for (const list of out.values()) list.sort((a, b) => a.date.localeCompare(b.date));
    return out;
  })();
  return groupHistory;
}

export interface MpVote {
  slug: string;
  href: string;
  billNumber: string;
  title: string;
  risk: { level: RiskLevel; score: number } | null;
  chamber: PlenaryVote['chamber'];
  date: string;
  subject: string;
  question: PlenaryVote['question'];
  /** „Adoptat de Senat”: ce a ieșit la vot, lângă cum a votat el. */
  outcome: string;
  vote: VoteChoice;
}

let byMp: Promise<Map<string, MpVote[]>> | null = null;
/** Voturile fiecărui parlamentar, după slug-ul paginii lui, cele mai noi întâi. Citite o singură dată pe build. */
export function getVotesByMp() {
  byMp ??= (async () => {
    const [index, bills, chamberPages, files] = await Promise.all([getCdepIndex(), getAllBillsLite(), getCdepSlugs(), getAllVotes()]);
    // Fără pagină pe site (un proiect legat între timp de cel de la Senat), linkul duce la fișa de pe cdep.ro, nu la un 404.
    const pages = new Set([...bills.map((b) => `/legi/${b.slug}`), ...chamberPages.map((s) => `/camera/${s}`)]);
    const rows = new Map((index?.proiecte ?? []).map((r) => [r.slug, r]));
    const senat = new Map(bills.map((b) => [b.slug, b]));
    const out = new Map<string, MpVote[]>();
    for (const data of files) {
      const lite = senat.get(data.slug);
      const row = rows.get(data.slug);
      const c = lite ? lite.analysis.consensus : (await getCdepAnalysis(data.slug))?.consensus;
      const title = c?.plainTitle ?? row?.titlu ?? lite?.officialTitle ?? data.slug;
      const billNumber = lite?.id ?? row?.numar ?? data.slug;
      for (const v of data.votes) {
        const outcome = outcomeLabel(v);
        for (const m of v.members) {
          const list = out.get(m.mp) ?? [];
          list.push({
            slug: data.slug,
            href: pages.has(data.page) ? `${data.page}#voturi` : (row?.url ?? '/camera'),
            billNumber,
            title,
            risk: c ? { level: c.riskLevel, score: c.riskScore } : null,
            chamber: v.chamber,
            date: v.date,
            subject: v.subject,
            question: v.question,
            outcome,
            vote: m.vote,
          });
          out.set(m.mp, list);
        }
      }
    }
    for (const list of out.values()) list.sort((a, b) => b.date.localeCompare(a.date) || a.billNumber.localeCompare(b.billNumber, 'ro', { numeric: true }));
    return out;
  })();
  return byMp;
}
