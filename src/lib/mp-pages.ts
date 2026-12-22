import { getAllBillsLite } from './bills';
import { getCdepSigned } from './cdep';
import { getOfficialGroups } from './mp-contacts';
import { computeMpStats, type MpStat } from './stats';

let stats: Promise<MpStat[]> | null = null;

/**
 * Parlamentarii cu pagină pe site (cei care au semnat cel puțin un proiect analizat), cu proiectele de la Senat și de la
 * Cameră. Grupul e cel de pe lista oficială de acum, nu cel din ziua în care au semnat (computeMpStats).
 */
export function getMpStats() {
  stats ??= Promise.all([getAllBillsLite(), getCdepSigned(), getOfficialGroups()]).then(([bills, chamber, groups]) =>
    computeMpStats([...bills, ...chamber]).map((m) => ({ ...m, party: groups.get(m.slug) ?? m.party })),
  );
  return stats;
}

/** Slug-urile parlamentarilor cu pagină pe site. */
export async function getMpPageSlugs() {
  return new Set((await getMpStats()).map((m) => m.slug));
}
