export const SITE_URL = 'https://destraja.ro';
export const SENAT_URL = 'https://www.senat.ro/LegiProiect.aspx';

// Analizele și datele se pot prelua cu sursa (CC BY 4.0); /presa#citare explică cum ne citezi.
export const CONTENT_LICENSE = { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/deed.ro' } as const;
export const ATTRIBUTION = `Sursa: destrajă.ro, ${CONTENT_LICENSE.name}`;
// Repo-ul cu codul (AGPL-3.0). Rămâne null cât timp repo-ul e privat, ca linkul „Cod sursă” să nu ducă la 404.
export const SOURCE_URL: string | null = 'https://github.com/eek/destraja.ro';

// Proiectul dat ca exemplu pe /metodologie (src/lib/tech.ts).
export const FEATURED_ID = 'B563/2026';

// Modelele cu care rulează analizele acum (scripts/lib/ai-cli.mjs); scripts/lib/site.test.mjs verifică să fie aceleași.
// Toate primesc aceeași cerere: niciunul nu are o specialitate.
export const MODELS = [
  { key: 'agy', name: 'Gemini', fullName: 'Gemini 4 Neon', vendor: 'Google DeepMind' },
  { key: 'claude', name: 'Claude', fullName: 'Claude Opus 5.6', vendor: 'Anthropic' },
  { key: 'codex', name: 'ChatGPT', fullName: 'ChatGPT (GPT-6.1 Sol)', vendor: 'OpenAI' },
] as const;

export type ModelKey = (typeof MODELS)[number]['key'];

/**
 * Numele modelului care a făcut o analiză. Gemini a fost Argon până pe 13 noiembrie 2026 (analizele de atunci nu au
 * modelId), apoi Hydrogen, iar din 19 noiembrie e Neon. Claude fără modelId e Opus 5.5.
 */
export function modelFullName(key: ModelKey | string, modelId?: string): string {
  if (key === 'claude') {
    const [, line, major, minor] = (modelId ?? 'claude-opus-5-5').match(/^claude-([a-z]+)-(\d+)-(\d+)$/) ?? [];
    return line ? `Claude ${line.charAt(0).toUpperCase()}${line.slice(1)} ${major}.${minor}` : 'Claude';
  }
  if (key !== 'agy') return MODELS.find((m) => m.key === key)?.fullName ?? key;
  const version = (modelId ?? 'gemini-4-argon').replace(/^gemini-4-|-(low|medium|high|xhigh)$/g, '');
  return `Gemini 4 ${version.charAt(0).toUpperCase()}${version.slice(1)}`;
}

export const PARTY_NAMES: Record<string, string> = {
  PSD: 'Partidul Social Democrat',
  PNL: 'Partidul Național Liberal',
  USR: 'Uniunea Salvați România',
  AUR: 'Alianța pentru Unirea Românilor',
  SOS: 'Partidul S.O.S. România',
  UDMR: 'Uniunea Democrată Maghiară din România',
  POT: 'Partidul Oamenilor Tineri',
  UPR: 'Grupul Parlamentar Uniți pentru România',
  PACE: 'Grupul Parlamentar PACE — Întâi România',
  Minorități: 'Grupul Parlamentar al Minorităților Naționale',
  Neafiliați: 'Parlamentari neafiliați',
};

export const PARTY_ORDER = ['PSD', 'PNL', 'USR', 'UDMR', 'Minorități', 'AUR', 'SOS', 'POT', 'PACE', 'UPR', 'Neafiliați'];

// Cine e la guvernare de la învestirea guvernului Niculescu (20 octombrie 2026): doar PSD are miniștri, alături de
// independenți. PNL a anunțat că va „activa în opoziție”, USR refuzase un guvern cu PSD, AUR a cerut alegeri anticipate.
// UDMR a votat guvernul fără să intre în el, iar PACE și UPR apar printre susținătorii de la învestire; pe acestea le
// arătăm separat, fără tabără. Până la 20 octombrie a guvernat coaliția Bolojan (PSD, PNL, USR, UDMR, minoritățile;
// PSD a ieșit în aprilie 2026). Se folosește ca să marcăm proiectele semnate împreună de putere și opoziție; de
// revizuit când se schimbă guvernul.
export const ARC_DATE = '20 octombrie 2026';
export const PUTERE = new Set(['PSD']);
export const OPOZITIE = new Set(['PNL', 'USR', 'AUR', 'SOS', 'POT']);
export const SPRIJIN = new Set(['UDMR', 'PACE', 'UPR']);

export function partyFullName(party: string) {
  return PARTY_NAMES[party] ?? party;
}

// Cine administrează site-ul și unde pot scrie vizitatorii despre datele lor (politica de cookies).
// Necompletate până le confirmă operatorul; pagina afișează vizibil „de completat”.
export const OPERATOR_NAME: string | null = 'Radu-Sebastian Amarie (persoană fizică)';
export const CONTACT_EMAIL: string | null = 'contact@destraja.ro';
export const POLICY_UPDATED = '22 decembrie 2026';
// Cât păstrează Google Analytics datele la nivel de vizitator. Trebuie să fie la fel ca în
// Google Analytics > Admin > Data retention (implicit 2 luni); rapoartele agregate rămân.
export const ANALYTICS_RETENTION = '2 luni';

// Alertele pe e-mail apar în meniu, pe prima pagină și pe /abonare doar după ce domeniul trimite e-mailuri
// (prin Resend, worker/mail.ts). Până atunci /abonare spune că pornesc în curând.
export const ALERTS_LIVE = true;

// Cheia publică a widgetului Turnstile din formularul de raportare a greșelilor (destraja.ro, lastraja.ro și localhost).
// Pentru teste se poate pune cheia Cloudflare care trece mereu, 1x00000000000000000000AA.
export const TURNSTILE_SITEKEY = '0x4AAAAAAFlkKaAg2YuWRuK_';
