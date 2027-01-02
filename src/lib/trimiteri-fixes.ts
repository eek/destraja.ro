// Textul corectat al unui caz: fraza de azi lângă cea îndreptată, cu ce s-a schimbat. Unde sunt mai multe soluții, toate, cu
// cine alege. Datele vin din data/trimiteri-corecturi.json (scripts/trimiteri/corecturi.mjs).

import { formatUnitId, shortCite, supText, type TrimiteriData } from './trimiteri-shared';
import type { CaseFix, CaseProof, FixPart } from './trimiteri-list';

export interface Correction {
  /** Cheia semnalării: dacă numărul cazului ajunge la altă greșeală, corectura nu se mai arată. */
  cheie: string;
  fel: 'corectura' | 'variante';
  deCe: string;
  cine?: string;
  atentie?: string;
  propuneri: { titlu?: string; ce?: string; texte: { unde: string; inainte: string; dupa: string; schimbari: [string, string][] }[] }[];
  surse: { lege: string; nume: string; prevedere: string | null }[];
}
export interface Corrections {
  zi: string;
  cazuri: Record<string, Correction>;
}

const LABEL = /^(?:art|alin|lit|pct|nr)\.?,?$/i;

/** Lasă evidențiate doar cuvintele schimbate: „art. 148, alin. (3)” → „art. 149, alin. (3)” înseamnă „art. 148,” → „art. 149,”. */
export function tighten(from: string, to: string): { lead: number; tail: number } {
  const a = from.split(/(?<=\s)/);
  const b = to.split(/(?<=\s)/);
  const short = Math.min(a.length, b.length);
  let i = 0;
  while (i < short && a[i] === b[i]) i++;
  let j = 0;
  while (j < short - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  // Un număr se citește cu cuvântul lui: „art. 149”, nu doar „149”.
  if (i && LABEL.test(a[i - 1].trim())) i--;
  // Când una dintre părți ar rămâne goală, păstrăm cuvântul vecin, ca schimbarea să se vadă în amândouă.
  while (i && (i + j >= a.length || i + j >= b.length)) i--;
  while (j && (i + j >= a.length || i + j >= b.length)) j--;
  const size = (words: string[]) => words.join('').length;
  // Spațiul de după ultimul cuvânt schimbat nu se evidențiază.
  const space = /\s$/.test(a[a.length - 1 - j]) && /\s$/.test(b[b.length - 1 - j]) ? 1 : 0;
  return { lead: size(a.slice(0, i)), tail: size(a.slice(a.length - j)) + space };
}

/** Cele două fraze în bucăți; cea schimbată e marcată. Aruncă dacă schimbările nu dau fraza nouă: nu arătăm altceva. */
export function fixParts(before: string, after: string, changes: [string, string][]): { before: FixPart[]; after: FixPart[] } {
  const out = { before: [] as FixPart[], after: [] as FixPart[] };
  const put = (list: FixPart[], t: string, changed = false) => {
    if (!t) return;
    const last = list.at(-1);
    if (last && Boolean(last.c) === changed) last.t += t;
    else list.push(changed ? { t, c: 1 } : { t });
  };
  let at = 0;
  for (const [from, to] of changes) {
    const i = before.indexOf(from, at);
    if (i < 0) throw new Error(`„${from}” nu e în frază`);
    const { lead, tail } = tighten(from, to);
    const same = before.slice(at, i) + from.slice(0, lead);
    put(out.before, same);
    put(out.after, same);
    put(out.before, from.slice(lead, from.length - tail), true);
    put(out.after, to.slice(lead, to.length - tail), true);
    const rest = from.slice(from.length - tail);
    put(out.before, rest);
    put(out.after, rest);
    at = i + from.length;
  }
  put(out.before, before.slice(at));
  put(out.after, before.slice(at));
  const text = (list: FixPart[]) => list.map((p) => p.t).join('');
  if (text(out.before) !== before || text(out.after) !== after) throw new Error('schimbările nu dau fraza nouă');
  return out;
}

/** „PL-x” apare pe site ca „Pl-x”, iar indicii, ridicați. */
const plain = (s: string) => supText(s.replace(/\bPL-x\b/g, 'Pl-x'));
/** „Codul fiscal (2015)” → „Codul fiscal”; la Codul silvic anul deosebește legea nouă de cea înlocuită. */
const lawShort = (name: string) => shortCite(name).replace(/^(Codul (?!silvic).+?) \(\d{4}\)$/, '$1');

const shown = (parts: FixPart[]) => parts.map((p) => ({ ...p, t: supText(p.t) }));

export function caseFix(c: Correction): CaseFix {
  const choice = c.fel === 'variante';
  return {
    options: (choice ? c.propuneri : c.propuneri.slice(0, 1)).map((p) => ({
      ...(p.titlu ? { title: p.titlu } : {}),
      ...(p.ce ? { what: plain(p.ce) } : {}),
      texts: p.texte.map((t) => {
        const parts = fixParts(t.inainte, t.dupa, t.schimbari);
        return { where: plain(shortCite(t.unde)), before: shown(parts.before), after: shown(parts.after) };
      }),
    })),
    ...(choice && c.cine ? { who: c.cine } : {}),
    // La suprapuneri, chiar fraza cazului spune de ce: proiectele cer același număr.
    ...(c.cheie.startsWith('concurrent_') ? {} : { why: plain(c.deCe) }),
    ...(c.atentie ? { also: plain(c.atentie) } : {}),
    sources: c.surse.map((s) => ({
      label: s.prevedere ? `${lawShort(s.nume)}, ${formatUnitId(s.prevedere)}` : lawShort(s.nume),
      href: `/acte/${s.lege}${s.prevedere ? `#${s.prevedere}` : ''}`,
    })),
  };
}

/** Cheia fiecărui caz publicat, cum o scrie scripts/trimiteri/corecturi.mjs (loadCases). */
export const caseKeys = ({ verified_rows: v }: Pick<TrimiteriData, 'verified_rows'>) =>
  new Map<string, string>([
    ...v.broken.map((r) => [r.id, [r.ch, r.ss, r.su, r.ts, r.tu ?? ''].join('|')] as const),
    ...v.cycles.map((r) => [r.id, ['self_reference', r.ns[0].s, r.ns[0].u].join('|')] as const),
    ...v.bills.map((r) => [r.id, [r.ch, r.bs, r.ts, r.tu ?? ''].join('|')] as const),
    ...(v.conflicts ?? []).map((r) => [r.id, [r.conflict_kind, r.target_slug, r.target_unit, r.bills.map((b) => b.slug).sort().join(',')].join('|')] as const),
  ]);

/** Textul fără tăieturile „…” de la capete și cu spațiile la fel, ca să comparăm două citate. */
const bare = (s: string) => s.replace(/\s+/g, ' ').replace(/^[…\s]+|[…\s]+$/g, '');

/** Dovada cu textul corectat. Citatul cuprins deja în „Cum scrie azi” e însemnat, ca pagina cazului să nu-l arate de două ori. */
export function withFix(proof: CaseProof, fix: CaseFix): CaseProof {
  const old = fix.options.flatMap((o) => o.texts).map((t) => bare(t.before.map((p) => p.t).join('')));
  return { ...proof, quotes: proof.quotes.map((q) => (q.mark && old.some((t) => t.includes(bare(q.text))) ? { ...q, inFix: 1 } : q)), fix };
}
