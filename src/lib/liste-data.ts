// Fișierele listelor încărcate la cerere (src/lib/liste.ts), scrise la build: /voturi/<slug>.json, lista nominală a
// voturilor unui proiect (src/app/voturi/[file]/route.ts), și /parlamentari/<slug>/liste.json, restul proiectelor semnate
// și al voturilor unui parlamentar (src/app/parlamentari/[slug]/liste.json/route.ts). Un fișier al unei rute se scrie o
// singură dată, nu de trei ori ca o pagină.
import fs from 'node:fs/promises';
import path from 'node:path';
import type { VoteMember } from './types';
import { CHOICES, partyRank } from './vote-text';
import { getBillVotes, getVotesByMp } from './votes';
import { getMpPageSlugs } from './mp-pages';
import { getSignedByMp } from './signed';
import { type MpListsFile, type NominalFile, type NominalRow, splitFirst, toMpVoteItem, toSignedItem } from './liste';

const VOTES = path.join(process.cwd(), 'data', 'votes');

/** Proiectele care au cel puțin un vot cu listă nominală (data/votes/<slug>.json). */
export async function getNominalSlugs() {
  const files = (await fs.readdir(VOTES).catch(() => [])).filter((f) => f.endsWith('.json'));
  const out: string[] = [];
  for (const f of files) {
    const slug = f.slice(0, -'.json'.length);
    if ((await getBillVotes(slug))?.votes.some((v) => v.members.length)) out.push(slug);
  }
  return out;
}

/** Lista nominală a fiecărui vot, în ordinea în care o arăta pagina: pe vot, pe grup (PARTY_ORDER), după nume. */
export async function getNominalFile(slug: string): Promise<NominalFile | null> {
  const data = await getBillVotes(slug);
  if (!data?.votes.some((v) => v.members.length)) return null;
  const pages = await getMpPageSlugs();
  const parties: string[] = [];
  const partyAt = (party: string) => {
    const i = parties.indexOf(party);
    return i < 0 ? parties.push(party) - 1 : i;
  };
  const v: NominalFile['v'] = {};
  for (const vote of data.votes) {
    if (!vote.members.length) continue;
    const rows: NominalRow[] = [];
    CHOICES.forEach((choice, c) => {
      const byParty = new Map<string, VoteMember[]>();
      for (const m of vote.members) if (m.vote === choice) byParty.set(m.party, [...(byParty.get(m.party) ?? []), m]);
      for (const [party, members] of [...byParty].sort((a, b) => partyRank(a[0]) - partyRank(b[0]))) {
        const p = partyAt(party);
        for (const m of [...members].sort((a, b) => a.name.localeCompare(b.name, 'ro'))) {
          // Pagina doar la cei care o au pe site; ceilalți rămân text, ca până acum.
          rows.push(pages.has(m.mp) ? [m.name, p, c, m.mp] : [m.name, p, c]);
        }
      }
    });
    v[`${vote.chamber}-${vote.id}`] = rows;
  }
  return { p: parties, v };
}

/** Parlamentarii cu rânduri de încărcat la cerere în cel puțin una dintre liste. */
export async function getMpListSlugs() {
  const [mps, signed, votes] = await Promise.all([getMpPageSlugs(), getSignedByMp(), getVotesByMp()]);
  return [...mps].filter((s) => splitFirst(signed.byMp.get(s) ?? [])[1].length > 0 || splitFirst(votes.get(s) ?? [])[1].length > 0);
}

/** Rândurile de după primele, din „Toate proiectele semnate” și din „Cum a votat”. */
export async function getMpListsFile(slug: string): Promise<MpListsFile | null> {
  const [signed, votes] = await Promise.all([getSignedByMp(), getVotesByMp()]);
  const semnate = splitFirst(signed.byMp.get(slug) ?? [])[1].map(toSignedItem);
  const voturi = splitFirst(votes.get(slug) ?? [])[1].map(toMpVoteItem);
  return semnate.length || voturi.length ? { semnate, voturi } : null;
}
