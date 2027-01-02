// Ce număr poate primi o prevedere nouă când cel cerut de proiect e luat: numărul prevederii după care se introduce, cu
// următorul indice liber (art. 60 alin. (2) din Legea nr. 24/2000). Folosit de corecturi.mjs.
import { extractInsertedUnitIds } from './lint-bills.mjs';

/** „alin-2^1” → { kind: 'alin', base: '2', idx: 1 } */
export function parseSeg(seg) {
  const m = /^(art|alin|lit|pct)-(.+?)(?:\^(\d+))?$/.exec(seg ?? '');
  return m ? { kind: m[1], base: m[2], idx: Number(m[3] ?? 0) } : null;
}
export const segOf = ({ kind, base, idx }) => `${kind}-${base}${idx ? `^${idx}` : ''}`;
const valueOf = (seg) => seg.replace(/^[a-z]+-/, '');

/**
 * Primele `n` numere libere după `anchor`. `taken`: numerele luate din același loc ale legii (și cele abrogate: un număr
 * folosit o dată nu se dă din nou). Întoarce { anchor, units }: după ce se introduce acum, și numerele noi.
 */
export function freeAfter(anchor, taken, n = 1) {
  const a = parseSeg(anchor);
  const last = Math.max(0, ...[...taken].map(parseSeg).filter((t) => t && t.kind === a.kind && t.base === a.base).map((t) => t.idx));
  return { anchor: segOf({ ...a, idx: last }), units: Array.from({ length: n }, (_, i) => segOf({ ...a, idx: last + 1 + i })) };
}

/**
 * Ca freeAfter, dar textul nou se introduce după o prevedere în vigoare (`live`). Când toate cu același număr sunt abrogate
 * (pct. 22), urcă la cea dinainte (pct. 21, deci pct. 21^1). Null dacă înainte nu e nimic în vigoare.
 */
export function freeAfterLive(anchor, taken, live, n = 1) {
  const a = parseSeg(anchor);
  const family = (x) => taken.filter((t) => parseSeg(t)?.kind === x.kind && parseSeg(t).base === x.base && live(t));
  let base = a;
  let own = family(a);
  if (!own.length) {
    const before = taken.slice(0, taken.indexOf(anchor)).findLast((t) => parseSeg(t)?.kind === a.kind && live(t));
    if (!before) return null;
    base = parseSeg(before);
    own = family(base);
  }
  return { anchor: own.sort((x, y) => parseSeg(x).idx - parseSeg(y).idx).at(-1), units: freeAfter(segOf(base), taken, n).units };
}

/**
 * La sfârșitul listei, după o prevedere abrogată: când alt proiect a cerut deja numărul următor (pct. 23 după pct. 22),
 * numerotarea continuă după el (pct. 24). `law`: numerele din lege, `reserved`: cele cerute de proiectele dinainte.
 */
export function continueList(anchor, law, reserved, n = 1) {
  const a = parseSeg(anchor);
  const same = (t) => t?.kind === a.kind;
  if (law.filter((s) => same(parseSeg(s))).at(-1) !== anchor || !/^\d+$/.test(a.base)) return null;
  const last = Math.max(0, ...reserved.map(parseSeg).filter((t) => same(t) && !t.idx && /^\d+$/.test(t.base)).map((t) => Number(t.base)));
  if (last <= Number(a.base)) return null;
  const seg = (base) => segOf({ kind: a.kind, base: String(base), idx: 0 });
  return { anchor: seg(last), units: Array.from({ length: n }, (_, i) => seg(last + 1 + i)) };
}

const NUMBER = { art: String.raw`(?<![\d^(])(\d{1,4}(?:\^\d+)?)(?![\d^)])`, pct: String.raw`(?<![\d^(])(\d{1,3}(?:\^\d+)?)(?![\d^)])`, alin: String.raw`\((\d{1,3}(?:\^\d+)?)\)(?:\^(\d+))?`, lit: String.raw`(?<![\p{L}\d^])([a-zăâîșț](?:\^\d+)?)(?=\))` };
const INTRO = /(?<!\p{L})se\s+(?:introduc(?:e)?|completeaz[ăa])(?!\p{L})/iu;
const AFTER = { art: 'art(?:icol(?:ul|ului)?)?', alin: 'alin(?:eat(?:ul|ului)?)?', lit: 'lit(?:er[ae]|ere?i)?', pct: '(?:pct|punct(?:ul|ului)?)' };

/** Numerele noi dintr-un antet („alin. (4)-(7)” = patru), toate, în ordine. */
export function insertedSegs(header, target) {
  const kind = parseSeg(target.split('/').at(-1))?.kind;
  const segs = extractInsertedUnitIds(header, [target]).map((u) => u.split('/').at(-1)).filter((s) => parseSeg(s)?.kind === kind);
  if (segs.length !== 2) return segs;
  const [x, y] = segs.map(parseSeg);
  const tail = header.slice(header.search(INTRO));
  const value = (s) => valueOf(s).replace(/[\^$()]/g, '\\$&');
  const range = new RegExp(`${value(segs[0])}\\)?\\s*[-–]\\s*(?:(?:art|alin|lit|pct)\\.?\\s*)?\\(?${value(segs[1])}`, 'u').test(tail);
  if (!range) return segs;
  if (x.base === y.base) return Array.from({ length: y.idx - x.idx + 1 }, (_, i) => segOf({ ...x, idx: x.idx + i }));
  const code = kind === 'lit' ? (s) => s.charCodeAt(0) : Number;
  const back = kind === 'lit' ? (c) => String.fromCharCode(c) : String;
  return Array.from({ length: code(y.base) - code(x.base) + 1 }, (_, i) => segOf({ kind, base: back(code(x.base) + i), idx: 0 }));
}

/** Prevederea după care se introduce: cea din „după …”, altfel null. */
export function anchorSeg(header, kind) {
  const m = new RegExp(`dup[ăa]\\s+${AFTER[kind]}\\.?\\s*${NUMBER[kind]}`, 'iu').exec(header);
  return m ? `${kind}-${m[1].toLowerCase()}${m[2] ? `^${m[2]}` : ''}` : null;
}

/**
 * Antetul cu numerele noi. `map`: [[vechi, nou], …] (segmente), `anchor`: [vechi, nou]. Întoarce textul și schimbările
 * făcute, sau null când un număr nu se găsește: atunci nu propunem nimic.
 */
export function renumberHeader(header, map, anchor) {
  const kind = parseSeg(map[0][0]).kind;
  const at = header.search(INTRO);
  if (at < 0) return null;
  const swap = new Map(map.map(([a, b]) => [valueOf(a), valueOf(b)]));
  const changes = [];
  const wrap = { alin: (v) => `(${v})`, lit: (v) => `${v})`, art: (v) => v, pct: (v) => v }[kind];
  const re = () => new RegExp(NUMBER[kind], 'giu');
  const seen = new Set();
  const own = anchor ? valueOf(anchor[0]) : null;
  const both = (part, isTail) => {
    let out = '';
    let pos = 0;
    for (const m of part.matchAll(re())) {
      const v = `${m[1].toLowerCase()}${m[2] ? `^${m[2]}` : ''}`;
      const before = part.slice(0, m.index);
      const isAnchor = own === v && new RegExp(`dup[ăa]\\s+${AFTER[kind]}\\.?\\s*\\(?$`, 'iu').test(before);
      const to = isAnchor ? valueOf(anchor[1]) : isTail && swap.has(v) ? swap.get(v) : null;
      if (isTail && !isAnchor && swap.has(v)) seen.add(v);
      if (to == null || to === v) continue;
      const text = kind === 'lit' ? to : wrap(to);
      // Un număr fără paranteze („3”) se poate găsi și în altă parte a antetului: îl luăm cu tot cu cuvântul dinainte.
      const word = kind === 'art' || kind === 'pct' ? (/[^\d\s^]+\s*$/u.exec(before)?.[0] ?? '') : '';
      changes.push([word + (kind === 'lit' ? wrap(v) : m[0]), word + wrap(to)]);
      out += part.slice(pos, m.index) + text;
      pos = m.index + m[0].length;
    }
    return out + part.slice(pos);
  };
  const text = both(header.slice(0, at), false) + both(header.slice(at), true);
  // Dintr-un șir („alin. (4)-(7)”) antetul numește doar capetele.
  const named = map.length > 2 && seen.size === 2 ? [map[0], map.at(-1)] : map;
  return named.every(([a]) => seen.has(valueOf(a))) ? { text, changes } : null;
}
