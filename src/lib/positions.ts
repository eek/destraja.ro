import type { CivicPosition, PositionsSummary } from './types';
import { countWord } from './format';
import { hasUnnamed, issuerNames, orgKey } from './issuers';

/** Eticheta poziției, ca substantiv: se potrivește și unei organizații, și unei coaliții. */
export function stanceLabel(p: Pick<CivicPosition, 'stance' | 'removesProvisions'>) {
  if (p.stance === 'retragere') return 'Retragerea proiectului';
  if (p.stance === 'respingere') return 'Respingerea proiectului';
  if (p.stance === 'modificare') return p.removesProvisions ? 'Eliminarea unor prevederi' : 'Modificarea proiectului';
  return 'Susținerea proiectului';
}

/** Organizațiile unei poziții, fără dubluri: semnatarii din listă și emitenții. */
const orgsOf = (p: CivicPosition) => [...(p.signatories?.names ?? []).map(orgKey), ...issuerNames(p.issuer)];

/** Câte organizații distincte, cu nume, au emis sau semnat aceste poziții, fiecare numărată o singură dată. */
export const countOrganisations = (list: CivicPosition[]) => new Set(list.flatMap(orgsOf)).size;

const RELATION = { peste: 'peste ', 'cel-putin': 'cel puțin ', aproape: 'aproape ', circa: 'circa ', exact: '' } as const;

/** „peste 1.100”, cât scrie în document. */
export const claimedLabel = (c: NonNullable<CivicPosition['claimed']>) => `${RELATION[c.relation]}${c.organizations.toLocaleString('ro-RO')}`;

/**
 * Câte organizații sunt de aceeași parte. Un document care spune că l-au semnat „peste 1.100 de organizații”, fără o listă
 * pe care s-o numărăm, dă numărul lui (B616/2026 apărea cu 5 organizații împotrivă și 6 pentru, deasupra acestei
 * scrisori). Dacă au semnat și organizații despre care nu știm câte sunt (`label` null), nu dăm niciun număr.
 */
function side(list: CivicPosition[]) {
  const named = countOrganisations(list);
  const claim = list.flatMap((p) => p.claimed ?? []).sort((a, b) => b.organizations - a.organizations)[0];
  if (claim && claim.organizations >= named) return { n: claim.organizations, label: claimedLabel(claim), claimed: true };
  const unknown = list.some((p) => !p.claimed && !p.signatories && hasUnnamed(p.issuer));
  return { n: named, label: unknown ? null : String(named), claimed: false };
}

/** Ce cer, la acuzativ: „retragerea proiectului”, „eliminarea unor prevederi”, „retragerea, respingerea sau modificarea proiectului”. */
function ask(list: CivicPosition[]) {
  const amend = list.filter((p) => p.stance === 'modificare');
  if (amend.length === list.length) return amend.every((p) => p.removesProvisions) ? 'eliminarea unor prevederi' : 'modificarea proiectului';
  const nouns = [
    list.some((p) => p.stance === 'retragere') && 'retragerea',
    list.some((p) => p.stance === 'respingere') && 'respingerea',
    amend.length > 0 && 'modificarea',
  ].filter((n): n is string => !!n);
  const last = nouns.pop();
  return `${nouns.length ? `${nouns.join(', ')} sau ${last}` : last} proiectului`;
}

/** „6 organizații”, „peste 1.100 de organizații (după document)”. */
const organisations = (s: ReturnType<typeof side>) =>
  `${s.label}${countWord(s.n, 'organizație', 'organizații').slice(String(s.n).length)}${s.claimed ? ' (după document)' : ''}`;

/**
 * „376 de organizații cer eliminarea unor prevederi”, „Peste 1.100 de organizații (după document) cer retragerea
 * proiectului”, „Confederația X cere retragerea proiectului”. Organizațiile se numără o singură dată, chiar dacă au semnat
 * mai multe documente; când nu știm câte sunt de o parte, nu comparăm numere.
 */
export function positionsSummary(positions: CivicPosition[]): PositionsSummary {
  const against = positions.filter((p) => p.stance !== 'sustinere');
  const pro = positions.filter((p) => p.stance === 'sustinere');
  const [no, yes] = [side(against), side(pro)];
  const parts: string[] = [];
  if (no.label === null || yes.label === null) {
    if (against.length) parts.push(`Mai multe organizații cer ${ask(against)}`);
    if (pro.length) parts.push(against.length ? 'altele îl susțin' : 'Mai multe organizații susțin proiectul');
  } else {
    if (against.length) parts.push(no.n === 1 ? `${against[0].issuer} cere ${ask(against)}` : `${organisations(no)} cer ${ask(against)}`);
    if (pro.length && against.length) parts.push(`${organisations(yes)} îl ${yes.n === 1 ? 'susține' : 'susțin'}`);
    else if (pro.length) parts.push(yes.n === 1 ? `${pro[0].issuer} susține proiectul` : `${organisations(yes)} susțin proiectul`);
  }
  const line = parts.join('; ');
  return { count: positions.length, against: no.n, againstLabel: no.label, claimed: no.claimed, line: line ? line[0].toUpperCase() + line.slice(1) : null };
}
