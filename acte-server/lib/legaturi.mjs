// Legăturile din textul actelor: „art. 84”, „art. 10 din Legea nr. 24/2000”, „Codul fiscal”. Trimiterile le găsește și le
// rezolvă același cod ca pentru „Trimiteri rupte” (scripts/trimiteri/resolver.mjs, src/lib/citari.ts), cu regula lui: nu
// ghicim. Aici doar îi dăm actele generației, după nevoie (indexul lui întreg cere 300 MB), și facem adresele.

import { extractReferences } from '../../scripts/trimiteri/resolver.mjs';
import { html, richText } from './html.mjs';
import { norm, numberNorm } from './norm.mjs';
import { romanToInt } from './textul.mjs';

// resolver.mjs a pornit deja citirea fișierelor .ts ale site-ului.
const { aliasPattern } = await import('../../src/lib/citari.ts');

// Codurile numite în texte doar cu numele; fiecare duce la ediția aliasului lui („codul-penal”), dacă nu e abrogată.
const CODES = [
  'Codul de procedură fiscală', 'Codul de procedură civilă', 'Codul de procedură penală', 'Codul administrativ', 'Codul fiscal', 'Codul civil', 'Codul penal',
  'Codul muncii', 'Codul silvic', 'Codul vamal', 'Codul aerian', 'Codul consumului',
];
// O unitate cu mult peste orice articol real sunt articole lipite de convertor: trimiterile ei s-ar lega greșit.
const MAX_CHARS = 200_000;

const indexes = new WeakMap();
function indexOf(g) {
  if (indexes.has(g)) return indexes.get(g);
  const found = new Map();
  const targets = new Map();
  const ix = {
    codeMatchers: CODES.map((name) => ({ name, act: g.resolve(norm(name).replace(/ /g, '-'))?.act, re: new RegExp(`(?<![\\p{L}])${aliasPattern(name)}`, 'giu') })).filter((c) => c.act && c.act.status !== 'abrogat'),
    lookupNumber(kind, raw, year) {
      const key = `${kind}:${numberNorm(raw)}:${year}`;
      if (!found.has(key)) {
        const ids = [...new Set(g.q.cite.all(kind, numberNorm(raw), Number(year), Number(year)).map((r) => r.id))];
        found.set(key, ids.length === 1 ? { status: 'resolved', act: g.byId(ids[0]) } : { status: ids.length ? 'ambiguous' : 'unresolved' });
      }
      return found.get(key);
    },
    isSameAct: (a, b) => a.id === b.id || g.family(a.id).includes(b.id),
    // Contează doar pentru clasificarea contextului (abrogare, trimitere istorică), de care legătura nu are nevoie.
    repealsAct: () => false,
    /** Actul cu textul: legea care a adoptat un cod duce la cod. */
    textOf(act) {
      if (!targets.has(act.id)) targets.set(act.id, g.codePair(act)?.code ?? act);
      return targets.get(act.id);
    },
  };
  indexes.set(g, ix);
  return ix;
}

/** Articolele scrise cu cifre romane au în pagini id-ul cu cifre arabe: art-xxi → art-21. */
const pageId = (id) => id.replace(/^art-([ivxlc]+)(?=$|[\^/])/, (_, r) => `art-${romanToInt(r)}`);

/**
 * Cel care pune legăturile în textul unui act. `here(id)`: adresa unei unități din textul arătat, sau null; `actHref(act,
 * id)`: adresa altui act; `roman`: articolele actului au cifre romane; `date`: data textului (numele unui cod duce la
 * ediția de azi doar într-un text mai nou decât ea). Întoarce, pentru blocurile unei unități, textul fiecăruia ca HTML,
 * sau null pentru cele fără legături.
 */
export function linker(g, act, { here, actHref, roman, date }) {
  const all = indexOf(g);
  const ix = { ...all, codeMatchers: all.codeMatchers.filter((c) => date && c.act.mo_date && c.act.mo_date <= date) };
  const spans = (text, note) => {
    if (text.length > MAX_CHARS) return [];
    const { refs } = extractReferences(text, ix, act, { numbering: roman ? 'roman' : 'arabic', allowBareInternal: !note });
    const out = [];
    refs.sort((a, b) => a.start - b.start || a.end - b.end);
    refs.forEach((r, i) => {
      const id = r.unitIds?.[0];
      let href;
      if (r.kind === 'internal') {
        // „art. 5” într-un act cu articole romane nu e articolul V.
        if (!id || (r.via === 'bare_internal' && roman && /^art-\d/.test(id))) return;
        href = here(pageId(id));
      } else href = actHref(ix.textOf(r.targetAct), id ? pageId(id) : null);
      if (!href) return;
      // „art. 47, 52 și 54 din Legea nr. 227/2015”: actul numit la sfârșit aparține ultimei trimiteri.
      const end = refs[i + 1]?.start < r.end ? r.start + r.refRaw.length : r.end;
      if (r.start >= (out.at(-1)?.end ?? 0) && end > r.start) out.push({ start: r.start, end, href });
    });
    return out;
  };
  const linked = (text, at, list) => {
    const parts = [];
    let pos = 0;
    for (const s of list) {
      const from = Math.max(0, s.start - at);
      const to = Math.min(text.length, s.end - at);
      if (to <= from || from < pos) continue;
      parts.push(richText(text.slice(pos, from)), html`<a href="${s.href}">${richText(text.slice(from, to))}</a>`);
      pos = to;
    }
    return parts.length ? [...parts, richText(text.slice(pos))] : null;
  };
  return (blocks) => {
    // Paragrafele se citesc împreună (o listă își ia actul din rândul de deasupra ei); fiecare notă, singură.
    const text = [];
    let at = 0;
    const starts = blocks.map((b) => {
      if (b.t && b.t !== 'p') return null;
      const s = at;
      text.push(b.text ?? '');
      at += (b.text ?? '').length + 1;
      return s;
    });
    const list = spans(text.join('\n'), false);
    return blocks.map((b, i) => {
      if (b.t === 'note') return linked(b.text ?? '', 0, spans(b.text ?? '', true));
      if (starts[i] == null) return null;
      const end = starts[i] + (b.text ?? '').length;
      const mine = list.filter((s) => s.start < end && s.end > starts[i]);
      return mine.length ? linked(b.text ?? '', starts[i], mine) : null;
    });
  };
}
