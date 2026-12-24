// Ce folosesc și paginile, și componentele din browser (/guvern, prima pagină, /termene): tipurile rândurilor și
// formatul titlurilor, fără citiri de pe disc (acelea stau în src/lib/guvern.ts).
import { formatDateRo } from './format';
import type { RiskLevel } from './types';

/** Actul care a ieșit din proiect și a apărut în Monitorul Oficial (scripts/lib/guvern-publicat.mjs). */
export interface PublishedAct {
  /** Pagina din biblioteca actelor: /acte/<slug>. */
  slug: string;
  /** Cum îl scrie Monitorul: „54”, „1.068”. */
  numar: string;
  an: number;
  /** Ziua adoptării sau a semnării (YYYY-MM-DD). */
  data: string;
  emitent: string;
  mo: { numar: number; bis: boolean; data: string };
}

/** Un rând din liste: proiectul, cu titlul pe înțeles și riscul, dacă are analiză. */
export interface GuvernRow {
  slug: string;
  institutie: string;
  tip: string;
  titlu: string;
  publicat: string;
  termen: string;
  deschis: boolean;
  act: PublishedAct | null;
  risk: { level: RiskLevel; score: number; plainTitle: string } | null;
}

const TIP: Record<string, string> = {
  OUG: 'Ordonanță de urgență',
  OG: 'Ordonanță',
  HG: 'Hotărâre a Guvernului',
  lege: 'Proiect de lege',
  ordin: 'Ordin de ministru',
};
/** Tipul actului, pe înțeles: „Ordonanță de urgență”, „Hotărâre a Guvernului”… */
export const tipLabel = (tip: string) => TIP[tip] ?? 'Act normativ';

/** „OUG nr. 54/2026”, „HG nr. 1.068/2026”, „Ordinul nr. 700/2026 al Ministerului Sănătății”. */
export function actName(a: PublishedAct) {
  const kind = a.slug.split('-')[0];
  const label = { oug: 'OUG', og: 'OG', hg: 'HG', lege: 'Legea' }[kind] ?? 'Ordinul';
  return `${label} nr. ${a.numar}/${a.an}${label === 'Ordinul' ? ` al ${a.emitent.replace(/^Ministerul/, 'Ministerului')}` : ''}`;
}
/** „Monitorul Oficial nr. 1030 din 16 decembrie 2026” */
export const gazette = (a: PublishedAct) => `Monitorul Oficial nr. ${a.mo.numar}${a.mo.bis ? ' bis' : ''} din ${formatDateRo(a.mo.data)}`;

/**
 * Proiectele pe grupuri, la ziua `today`: în consultare (de la termenul cel mai apropiat), publicate în Monitorul Oficial
 * (cele mai noi întâi, oricare le-ar fi fost termenul) și cu consultarea încheiată. Aceeași împărțire la build și în browser.
 */
export function groupRows(rows: GuvernRow[], today: string) {
  const waiting = rows.filter((r) => !r.act);
  return {
    open: waiting.filter((r) => r.termen >= today).sort((a, b) => a.termen.localeCompare(b.termen) || a.slug.localeCompare(b.slug)),
    published: rows.filter((r) => r.act).sort((a, b) => b.act!.mo.data.localeCompare(a.act!.mo.data) || a.slug.localeCompare(b.slug)),
    closed: waiting.filter((r) => r.termen < today).sort((a, b) => b.termen.localeCompare(a.termen) || a.slug.localeCompare(b.slug)),
  };
}

/**
 * Titlul oficial, curățat pentru afișare: fără „Proiect” în față (MF: „Proiect OUG privind…”, „Proiect Hotărâre…”; Energie:
 * „Proiectului de HOTĂRÂRE…”) și cu literele rărite lipite („O r d i n pentru…” de pe edu.ro).
 */
export function officialTitle(t: string) {
  const s = t
    .replace(/(?<!\p{L})(?:\p{L} ){2,}\p{L}(?!\p{L})/gu, (m) => m.replace(/ /g, ''))
    .replace(/^Proiect(ul|ului)?\s+(de\s+)?(?=\p{L})/iu, '')
    .replace(/^OUG\b/, 'Ordonanță de urgență')
    .trim();
  return s ? s[0].toLocaleUpperCase('ro-RO') + s.slice(1) : s;
}

/**
 * Descrierea paginii unui proiect fără analiză, pentru Google și rețele: întâi despre ce e actul, apoi unde a ajuns.
 * „Proiectul” ține acordul la orice fel de act; până pe 24 decembrie 2026 scria „Hotărâre a Guvernului pus în
 * consultare”, fără subiect, la fel pe toate paginile unui minister cu același termen.
 */
export function projectDescription(p: { titlu: string; institutie: string; publicat: string; termen: string; publicatCa?: PublishedAct | null }, today: string) {
  const subject = officialTitle(p.titlu).replace(/[\s.;,]+$/, '');
  if (p.publicatCa) return `${subject}. Proiectul pus în consultare de ${p.institutie} a apărut ca ${actName(p.publicatCa)}, în ${gazette(p.publicatCa)}.`;
  const deadline = `${p.termen < today ? 'consultarea s-a încheiat' : 'propunerile se trimit până'} pe ${formatDateRo(p.termen)}`;
  return `${subject}. Proiectul a fost pus în consultare publică de ${p.institutie} pe ${formatDateRo(p.publicat)}; ${deadline}.`;
}

/** Numele scurt al ministerului, pentru rândurile din liste: „Ministerul Mediului, Apelor și Pădurilor” → „Ministerul Mediului”. */
export const shortInstitution = (name: string) => name.replace(/^(Ministerul \p{L}+),.*$/u, '$1');

/** „YYYY-MM-DD” → „ZZ-LL-AAAA”, cum le cer daysUntil, LiveDeadline și OpenUntil. */
export const roDeadline = (iso: string) => iso.split('-').reverse().join('-');
