// Ce spun voturile nominale despre grupuri: cine a votat altfel decât grupul lui și cine și-a schimbat grupul. Sunt
// afirmații despre oameni cu nume, deci doar când sunt sigure.
import type { PlenaryVote, VoteChoice, VoteMember } from './types';
import { partyRank } from './vote-text';

export interface Dissenter {
  member: VoteMember;
  majorityVote: VoteChoice;
}

/** Cât din grupul prezent trebuie să fi votat la fel, ca să spunem că grupul a avut o poziție. */
const CLEAR_MAJORITY = 0.6;

/**
 * Parlamentarii care au votat altfel decât grupul lor. `groupLater(mp)` e grupul lui de după vot (la votul următor sau, dacă
 * nu mai e niciunul, pe lista oficială): în ziua în care cineva se mută, lista nominală a Senatului are încă grupul vechi,
 * iar el a votat cu cel nou (Borțun și Petrea, trecuți la PNL pe 29 iunie 2026).
 */
export function dissenters(v: Pick<PlenaryVote, 'members'>, groupLater: (mp: string) => string | null): Dissenter[] {
  const byParty = new Map<string, VoteMember[]>();
  for (const m of v.members) {
    if (!m.party || m.party === 'Neafiliați' || m.vote === 'fără vot') continue;
    byParty.set(m.party, [...(byParty.get(m.party) ?? []), m]);
  }
  const out: Dissenter[] = [];
  for (const members of byParty.values()) {
    const counts = new Map<VoteChoice, number>();
    for (const m of members) counts.set(m.vote, (counts.get(m.vote) ?? 0) + 1);
    const [majorityVote, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (majorityVote === 'nu a votat' || n / members.length < CLEAR_MAJORITY) continue;
    for (const m of members) {
      const later = groupLater(m.mp);
      if (m.vote !== majorityVote && m.vote !== 'nu a votat' && (!later || later === m.party)) out.push({ member: m, majorityVote });
    }
  }
  return out.sort((a, b) => partyRank(a.member.party) - partyRank(b.member.party) || a.member.name.localeCompare(b.member.name, 'ro'));
}

export interface GroupAt {
  date: string;
  group: string;
}

/**
 * Grupurile în care a fost înainte, fiecare cu ziua ultimului vot din el, de la cel mai vechi: `history` e grupul la
 * fiecare vot, în ordinea datelor, `current` cel de pe lista oficială de acum.
 */
export function formerGroups(history: GroupAt[], current: string): { group: string; until: string }[] {
  const runs: { group: string; until: string }[] = [];
  for (const { date, group } of history) {
    const last = runs.at(-1);
    if (last?.group === group) last.until = date;
    else runs.push({ group, until: date });
  }
  if (runs.at(-1)?.group === current) runs.pop();
  return runs;
}
