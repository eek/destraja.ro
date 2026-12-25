// Etichetele pentru proiectele de la Camera Deputaților, fără acces la fișiere: le folosesc și componentele din browser.

export type StageKey = 'comisii' | 'raport' | 'plen' | 'altele' | 'senat' | 'promulgare' | 'lege' | 'incheiat';

// Stadiile din lista Camerei, în ordinea drumului. Primele patru înseamnă că proiectul e acum la Cameră (aceleași ca în
// AT_CHAMBER din scripts/lib/cdep-index.mjs).
export const STAGES: { key: StageKey; label: string; match: RegExp; atChamber: boolean }[] = [
  // „retrimis” (la comisii): plenul l-a întors pentru raport suplimentar. „-”, cu o dată: înscris pe ordinea de zi a
  // plenului sub rezerva depunerii raportului, uneori de ani de zile; până la raport, proiectul e tot la comisii.
  { key: 'comisii', label: 'La comisii', match: /^(la comisii|retrimis|-$)/i, atChamber: true },
  { key: 'raport', label: 'Cu raport', match: /^raport/i, atChamber: true },
  { key: 'plen', label: 'Pe ordinea de zi', match: /^pe ordinea de zi/i, atChamber: true },
  // „aviz/ punct de vedere”: proiectul nou așteaptă avizele (CES, Consiliul Legislativ, Guvernul), adesea în consultare publică.
  { key: 'altele', label: 'Avize sau reexaminare', match: /^(în reexaminare|aviz|sesizare)/i, atChamber: true },
  { key: 'senat', label: 'La Senat', match: /^la senat/i, atChamber: false },
  { key: 'promulgare', label: 'La promulgare', match: /^la promulgare/i, atChamber: false },
  { key: 'lege', label: 'Lege', match: /^lege\s/i, atChamber: false },
  { key: 'incheiat', label: 'Încheiat', match: /./, atChamber: false },
];
export const stageOf = (stadiu: string): StageKey => STAGES.find((s) => s.match.test(stadiu))!.key;
export const stageLabel = (key: StageKey) => STAGES.find((s) => s.key === key)!.label;

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const HANDED = /desesizarea camerei deputatilor|transmitere a propunerii legislative catre senat.* a fost aprobata/;

/**
 * Ziua (AAAA-LL-ZZ) în care Camera a dat proiectul Senatului, când procedura ei s-a încheiat doar de aceea; altfel null.
 * Stadiul fișei e atunci simplu „procedura legislativa încetata”; la o respingere sau o retragere are și „prin …”. Pasul e
 * „încetarea procedurii legislative prin desesizarea Camerei Deputatilor; înaintare la Senat.” (Pl-x 721/2026) sau cererea
 * comisiei de transmitere „către Senat, în calitate de primă Cameră sesizată, a fost aprobată” (Pl-x 144/2026). Fără
 * niciunul, fișa nu spune de ce s-a încheiat, iar noi nu ghicim.
 */
export function handedToSenate(fisa: { stadiu: string | null; timeline: { data: string; actiune: string }[] }): string | null {
  if (!/^procedura legislativa incetata$/.test(plain(fisa.stadiu ?? '').trim())) return null;
  const step = fisa.timeline.findLast((t) => /^\d{2}\.\d{2}\.\d{4}$/.test(t.data) && HANDED.test(plain(t.actiune)));
  return step ? step.data.split('.').reverse().join('-') : null;
}

/**
 * Ziua în care proiectul a fost înregistrat la Cameră, din pașii fișei. Un vot „de Camera Deputatilor” dinaintea ei e al
 * Senatului: cdep.ro scrie greșit camera la 10 proiecte din 2.599 (PL-x 7/2026: „adoptat de Camera Deputatilor” pe 22
 * decembrie 2025, înregistrat la Cameră abia pe 2 februarie 2026).
 */
export function registeredAtChamber(timeline: { data: string; actiune: string }[]): string | null {
  const step = timeline.find((t) => /^\d{2}\.\d{2}\.\d{4}$/.test(t.data) && /^inregistrat la camera/.test(plain(t.actiune)));
  return step ? step.data.split('.').reverse().join('-') : null;
}

/** „Comisia pentru administrație publică…” → „Administrație publică…”, ca să încapă pe un rând. */
export const shortCommittee = (name: string) => name.replace(/^Comisia (pentru )?/, '').replace(/^./, (c) => c.toUpperCase());

/** „2026-11-03” → „3 nov.” */
export const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

/** Zile de la `today` până la `iso` (amândouă YYYY-MM-DD); negativ dacă a trecut. */
export const dayDiff = (iso: string, today: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
