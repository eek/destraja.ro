// Cuvintele pentru voturi, comune paginilor proiectelor și ale parlamentarilor (fără acces la fișiere).
import type { PlenaryVote, VoteChoice } from './types';
import { countWord } from './format';
import { PARTY_ORDER } from './site';

export const CHAMBER_NAME: Record<PlenaryVote['chamber'], string> = { cdep: 'Camera Deputaților', senat: 'Senatul' };
export const CHAMBER_SITE: Record<PlenaryVote['chamber'], string> = { cdep: 'cdep.ro', senat: 'senat.ro' };
export const MEMBER_WORD: Record<PlenaryVote['chamber'], [string, string]> = { cdep: ['deputat', 'deputați'], senat: ['senator', 'senatori'] };
type Body = Pick<PlenaryVote, 'chamber' | 'joint'>;
/** Cine a votat: camera sau, într-o ședință comună, Parlamentul. */
export const bodyName = (v: Body) => (v.joint ? 'Parlamentul' : CHAMBER_NAME[v.chamber]);
/** „deputat”, „deputați”; într-o ședință comună, „parlamentar”, „parlamentari”. */
export const memberWord = (v: Body): [string, string] => (v.joint ? ['parlamentar', 'parlamentari'] : MEMBER_WORD[v.chamber]);

/** Ordinea grupurilor de voturi în listă. */
export const CHOICES: VoteChoice[] = ['pentru', 'contra', 'abtinere', 'nu a votat', 'fără vot'];

/** Locul grupului în liste (PARTY_ORDER); grupurile necunoscute stau lângă neafiliați. */
export const partyRank = (p: string) => {
  const i = PARTY_ORDER.indexOf(p);
  return i < 0 ? PARTY_ORDER.length - 1 : i;
};

/** „Pentru”, „Contra respingerii”…: votul citit împreună cu întrebarea pusă la vot. */
export function voteLabel(vote: VoteChoice, question: PlenaryVote['question']) {
  if (vote === 'pentru') return question === 'respingere' ? 'Pentru respingere' : 'Pentru';
  if (vote === 'contra') return question === 'respingere' ? 'Contra respingerii' : 'Contra';
  if (vote === 'abtinere') return 'Abținere';
  if (vote === 'nu a votat') return 'Prezent, n-a votat';
  return 'Fără vot înregistrat';
}

/** Votul de după ce Președintele a cerut Parlamentului să reexamineze legea. */
export const isReexamination = (v: Pick<PlenaryVote, 'official'>) => /cererii de reexaminare/i.test(v.official);

/** „Camera Deputaților l-a respins” / „Senatul l-a adoptat, la reexaminare” / „… n-a întrunit majoritatea”. */
export function resultHeadline(v: PlenaryVote) {
  const who = bodyName(v);
  const how = isReexamination(v) ? ', la reexaminare' : v.joint ? ', în ședință comună' : '';
  if (v.result === 'adoptat') return `${who} l-a adoptat${how}`;
  if (v.result === 'respins') return `${who} l-a respins${how}`;
  if (v.result === 'fara-majoritate') return `${who}: votul n-a întrunit majoritatea cerută`;
  return `${who}: vot în plen`;
}

/** „192 de voturi pentru respingere, 69 contra și nicio abținere; 261 de deputați prezenți.” */
export function totalsSentence(v: PlenaryVote) {
  const t = v.totals;
  const [one, many] = memberWord(v);
  const parts = [
    `${countWord(t.pentru, 'vot', 'voturi')} ${v.question === 'respingere' ? 'pentru respingere' : 'pentru'}`,
    `${t.contra} contra`,
    t.abtineri ? countWord(t.abtineri, 'abținere', 'abțineri') : 'nicio abținere',
  ];
  const tail = [`${countWord(t.prezenti, `${one} prezent`, `${many} prezenți`)}`];
  if (t.nuAuVotat) tail.push(`${t.nuAuVotat} ${t.nuAuVotat === 1 ? 'n-a votat' : 'n-au votat'}`);
  return `${parts.slice(0, -1).join(', ')} și ${parts.at(-1)}; ${tail.join(', dintre care ')}.`;
}

/** Rezultatul pe scurt, cu cine l-a hotărât: „Adoptat de Senat”, „Adoptat de Cameră la reexaminare”, „Fără majoritate la Senat”. */
export function outcomeLabel(v: PlenaryVote) {
  const by = v.joint ? 'în ședință comună' : v.chamber === 'senat' ? 'de Senat' : 'de Cameră';
  const again = isReexamination(v) ? ' la reexaminare' : '';
  if (v.result === 'adoptat') return `Adoptat ${by}${again}`;
  if (v.result === 'respins') return `Respins ${by}${again}`;
  if (v.result === 'fara-majoritate') return `Fără majoritate ${by.replace(/^de /, 'la ')}`;
  return `Votat ${by}`;
}

/** Votul pe un rând: „Respins de Senat pe 7 decembrie 2026: 43 pentru, 56 contra, 9 abțineri”; la un raport de respingere, „80 pentru respingere”. */
export function voteLine(v: PlenaryVote, on: string) {
  const { pentru, contra, abtineri } = v.totals;
  const parts = [`${pentru} pentru${v.question === 'respingere' ? ' respingere' : ''}`, `${contra} contra`, ...(abtineri ? [countWord(abtineri, 'abținere', 'abțineri')] : [])];
  return `${outcomeLabel(v)} pe ${on}: ${parts.join(', ')}`;
}

/** Ce a hotărât Senatul, din fișa Camerei („respinsa de catre Senat”, „adoptat de Senat ca urmare a depasirii termenului…”); null dacă nu spune. */
export function senateOutcome(timeline: { actiune: string }[]): string | null {
  const said = timeline.map((t) => t.actiune.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
  const adopted = said.find((a) => /\badoptat[ae]? de(?: catre)? senat/.test(a));
  if (adopted) return /depasirii termenului/.test(adopted) ? 'Adoptat tacit de Senat, după expirarea termenului' : 'Adoptat de Senat';
  return said.some((a) => /\brespins[ae]? de(?: catre)? senat/.test(a)) ? 'Respins de Senat' : null;
}

const ALL_MEMBERS = { cdep: 'toți deputații (Camera are 331 de locuri)', senat: 'toți senatorii (Senatul are 134 de locuri)' };
/**
 * De ce n-a trecut un proiect cu mai multe voturi pentru decât contra: majoritatea cerută de art. 76 din Constituție.
 * Legea organică are nevoie de mai mult de jumătate dintre toți membrii camerei, restul de mai mult de jumătate dintre
 * cei prezenți, deci abținerile cântăresc ca voturile contra. Numărul exact îl scriem doar la cei prezenți: câți membri
 * avea camera în ziua votului nu știm (în februarie 2026, la Senat au ajuns 67). null când votul nu cere o explicație.
 */
export function majorityNote(v: PlenaryVote, organic: boolean | null): string | null {
  const { pentru, contra, prezenti } = v.totals;
  if (v.question !== 'adoptare' || (v.result !== 'respins' && v.result !== 'fara-majoritate') || pentru <= contra) return null;
  const [one, many] = memberWord(v);
  const got = `A primit ${countWord(pentru, 'vot', 'voturi')} pentru`;
  const abstain = 'O abținere cântărește cât un vot contra.';
  const half = Math.floor(prezenti / 2) + 1;
  if (!organic && pentru < half) return `${got}, dar avea nevoie de cel puțin ${half}: mai mult de jumătate din cei ${countWord(prezenti, `${one} prezent`, `${many} prezenți`)}. ${abstain}`;
  if (organic === false) return null;
  return `${got}, dar o lege organică are nevoie de votul a mai mult de jumătate din ${ALL_MEMBERS[v.chamber]}, nu doar din cei prezenți. ${abstain}`;
}

/** Subiectul votului, cu majusculă: „Vot final, respingere”, „Raport de respingere”. */
export function subjectLabel(v: PlenaryVote) {
  const s = v.subject.trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Vot în plen';
}
