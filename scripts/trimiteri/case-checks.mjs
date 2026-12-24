// Verificările prin care trece fiecare caz de pe /trimiteri înainte să fie publicat. Cazurile noi intră singure, zilnic,
// după verificarea pe PDF. Pe 24 decembrie 2026 au intrat 17, iar unul spunea altă zi în fișă decât în rândul lui și nu
// numea actul care abrogase textul. Un caz care nu trece rămâne în afara paginii până e corectat; build-site-data.mjs îl
// scrie în .cache/trimiteri/oprite.json, iar raportul zilei îl numește (heldTodos din scripts/lib/run-facts.mjs).
// Aceleași funcții verifică datele publicate și în scripts/lib/trimiteri-cases.test.mjs.
import { register } from 'node:module';
import { dayRo } from './text-refs.mjs';

register('../lib/ts-resolve.mjs', import.meta.url);
const { KINDS } = await import('../../src/lib/trimiteri-list.ts');
const { TOPICS } = await import('../../src/lib/trimiteri-cases.ts');

/** Peste atâtea cazuri oprite deodată, greșeala e la noi: construcția se oprește și pagina rămâne cea de ieri. */
export const MAX_HELD = 25;

const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const REPEAL_DAY = new RegExp(`(?:abrogat|nu mai este în vigoare)[^.;]*?(?:\\d+/\\d{4}[^.;]*?)?(\\d{4}-\\d{2}-\\d{2}|(\\d{1,2}) (${MONTHS.join('|')}) (\\d{4}))`, 'gu');
/** Zilele de abrogare scrise într-un text („abrogat la 3 august 2025”), ca 2025-08-03. */
export const repealDays = (text) =>
  [...String(text ?? '').matchAll(REPEAL_DAY)].map(([, iso, d, m, y]) => (d ? `${y}-${String(MONTHS.indexOf(m) + 1).padStart(2, '0')}-${d.padStart(2, '0')}` : iso));

/** Zilele și actele unui rând din legi (`broken`) sau din proiecte (`bills`), față de fișa lui și de registrul citit de om. */
function dayFaults(r, cards, dates) {
  const out = [];
  if (r.bo) {
    if (!r.bb) out.push(`știm ziua schimbării (${dayRo(r.bo)}), dar nu și actul care a făcut-o`);
    const where = [['nota', r.vn], ['fișa', cards[r.kt]?.s]];
    for (const [what, text] of where) for (const day of new Set(repealDays(text))) if (day !== r.bo) out.push(`${what} spune ${dayRo(day)}, iar datele ${dayRo(r.bo)}`);
  }
  const known = dates[r.ts];
  if (known && (r.ch === 'repealed_act' || r.ch === 'bill_amends_repealed_act') && r.bo !== known.on) out.push(`în date-legi.json abrogarea e la ${dayRo(known.on)}, iar în date ${r.bo ? `la ${dayRo(r.bo)}` : 'n-are zi'}`);
  if (r.ab && !(r.bo && r.io > r.bo)) out.push('e trecut ca scris după abrogare, dar zilele nu arată asta');
  if (r.dp && !(r.rg && r.dp > r.rg)) out.push('e trecut ca depășit, dar legea nu s-a schimbat după depunere');
  if (!r.dp && 'rg' in r && r.bo && r.rg && r.bo > r.rg) out.push('la depunere proiectul se potrivea cu legea, dar e trecut ca greșit');
  return out;
}

/** Ce ar vedea cititorul: rândul din listă și dovada (caseRows și caseProofs din src/lib/trimiteri-cases.ts). */
function shownFaults(row, proof) {
  const out = [];
  if (!row || !KINDS.includes(row.kind) || !TOPICS.includes(row.topic) || !row.name || !row.place || !row.text) return ['rândul din listă e incomplet'];
  if (/\^\d|undefined|null|\d{4}-\d{2}-\d{2}/.test(`${row.name} ${row.place} ${row.text}`)) out.push(`rândul din listă are text de lucru: „${row.text}”`);
  if (!proof?.links.length || !proof.links.every((l) => l.href)) out.push('dovada n-are legături');
  if (row.kind !== 'loc' && !proof?.quotes.some((q) => q.mark && q.text.slice(...q.mark).trim())) out.push('trimiterea nu se vede în niciun citat');
  return out;
}

/**
 * Cazurile care nu trec: id → motivele, pe înțelesul celui care le corectează. `v`: verified_rows; `cards`: fișele
 * (trimiteri-refs.json); `dates`: registrul audits/date-legi.json; `rows` și `proofs`: ce arată pagina (casesOf).
 */
export function caseFaults(v, { cards = {}, dates = {}, rows = [], proofs = {} }) {
  const out = new Map();
  const add = (id, why) => why.length && out.set(id, [...(out.get(id) ?? []), ...why]);
  for (const r of [...v.broken, ...v.bills]) add(r.id, dayFaults(r, cards, dates));
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const r of [...v.broken, ...v.cycles, ...v.bills, ...(v.conflicts ?? [])]) add(r.id, shownFaults(byId.get(r.id), proofs[r.id]));
  return out;
}
