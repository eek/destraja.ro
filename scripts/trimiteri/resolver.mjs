// Extragerea și rezolvarea trimiterilor legislative din textul curățat al actelor normative.
//
// Reutilizează parserul testat `src/lib/citari.ts` (`findRefs`, `refIds`, `topId`, `aliasPattern`) și
// `src/lib/citari-text.ts` (`supNorm`, `idPart`), respectând regula strictă „nu ghicim”:
// - o trimitere care se potrivește mai multor acte e marcată `ambiguous` și ignorată la verificări;
// - o trimitere urmată de un act extern (UE, Constituție, Ordin, Regulament etc.) nu se leagă de alt act;
// - „din prezenta lege/ordonanță/hotărâre/cod” → trimitere internă (`self`);
// - „din același act normativ / aceeași lege” → se leagă de ultimul act numit în aceeași propoziție (dacă e neambiguu);
// - trimiterile goale („art. 12”) devin interne doar când în aceeași propoziție nu a fost numit alt act și nu stau
//   într-un citat de modificare.

import { register } from 'node:module';
import { numberNorm } from '../../acte-server/lib/norm.mjs';

register('../lib/ts-resolve.mjs', import.meta.url);
const { findRefs, refIds, topId, aliasPattern } = await import('../../src/lib/citari.ts');
const { supNorm } = await import('../../src/lib/citari-text.ts');

const NATIONAL_ACT_KINDS = ['lege', 'oug', 'og', 'hg', 'decret-lege', 'decret', 'cod'];

/** Construiește indexul în memorie al actelor, numerelor, aliasurilor și perechilor lege↔cod. */
export function buildActIndex(meta) {
  const byId = new Map();
  const bySlug = new Map();
  const byNum = new Map(); // `${kind}:${number_norm}:${year}` -> Act[]

  const addNum = (kind, numNorm, year, act) => {
    if (!kind || !numNorm || !year) return;
    const key = `${kind}:${numNorm}:${year}`;
    let arr = byNum.get(key);
    if (!arr) {
      arr = [];
      byNum.set(key, arr);
    }
    if (!arr.some((a) => a.id === act.id)) arr.push(act);
  };

  const rows = meta
    .prepare(
      `SELECT id, slug, kind, issuer_key, number_norm, year, act_date, mo_date, in_force_from,
              cite, title, status, status_by, status_from, has_text, is_code, code_of, code_name,
              latest_form_id, latest_form_from, flags
       FROM acts
       WHERE kind IN ('lege','oug','og','hg','decret-lege','decret','cod')`,
    )
    .all();

  for (const r of rows) {
    const act = {
      id: r.id,
      slug: r.slug,
      kind: r.kind,
      issuer_key: r.issuer_key,
      number_norm: r.number_norm,
      year: r.year,
      act_date: r.act_date,
      mo_date: r.mo_date,
      in_force_from: r.in_force_from,
      cite: r.cite,
      title: r.title,
      status: r.status,
      status_by: r.status_by,
      status_from: r.status_from,
      has_text: r.has_text,
      is_code: r.is_code,
      code_of: r.code_of,
      code_name: r.code_name,
      latest_form_id: r.latest_form_id,
      latest_form_from: r.latest_form_from,
      flags: r.flags ? JSON.parse(r.flags) : [],
    };
    byId.set(act.id, act);
    bySlug.set(act.slug, act);
    addNum(act.kind, act.number_norm, act.year, act);
  }

  // Completăm din `act_numbers` (pentru numere suplimentare / variante)
  const numRows = meta
    .prepare(
      `SELECT act_id, kind, number_norm, year FROM act_numbers
       WHERE kind IN ('lege','oug','og','hg','decret-lege','decret') AND year IS NOT NULL`,
    )
    .all();
  for (const nr of numRows) {
    const act = byId.get(nr.act_id);
    if (act) addNum(nr.kind, nr.number_norm, nr.year, act);
  }

  // Mapare bidirecțională între legea adoptatoare (wrapper) și corpul codului (`kind = 'cod'`).
  const codeBodyByWrapper = new Map();
  const wrapperByCodeBody = new Map();
  for (const act of byId.values()) {
    if (act.kind !== 'cod') continue;
    let wrapper = act.code_of ? byId.get(act.code_of) : null;
    // Caz special (ex. cod-de-procedura-civila-2010): `code_of` e NULL, dar `title` este „Legea nr. 134/2010”.
    if (!wrapper && act.title) {
      const m = /^Legea\s+nr\.\s*(\d+(?:\.\d{3})*)\/(\d{4})$/i.exec(act.title.trim());
      if (m) {
        const list = byNum.get(`lege:${m[1].replace(/\./g, '')}:${m[2]}`);
        if (list?.length === 1) wrapper = list[0];
      }
    }
    if (wrapper) {
      wrapperByCodeBody.set(act.id, wrapper);
      // Preferăm codul `in_vigoare` dacă o lege ar avea mai multe rânduri `cod`
      const prev = codeBodyByWrapper.get(wrapper.id);
      if (!prev || (act.status === 'in_vigoare' && prev.status !== 'in_vigoare')) {
        codeBodyByWrapper.set(wrapper.id, act);
      }
    }
  }

  // Lookup leneș pentru acte din afara celor 7 tipuri (ex. `ordin`, `decizie-ccr` pentru blame tracing)
  const qActById = meta.prepare(
    `SELECT id, slug, kind, issuer_key, number_norm, year, act_date, mo_date, in_force_from,
            cite, title, status, status_by, status_from, has_text, is_code, code_of, code_name,
            latest_form_id, latest_form_from, flags
     FROM acts WHERE id = ?`,
  );
  function getAct(id) {
    if (id == null) return null;
    if (byId.has(id)) return byId.get(id);
    const r = qActById.get(id);
    if (!r) return null;
    const act = { ...r, flags: r.flags ? JSON.parse(r.flags) : [] };
    byId.set(act.id, act);
    bySlug.set(act.slug, act);
    return act;
  }

  // Aliasuri canonice pentru codurile naționale (ordonate de la cel mai lung la cel mai scurt, ca „Codul de procedură
  // fiscală” să fie testat înainte de „Codul fiscal” sau „Codul de procedură”).
  const CANONICAL_CODES = [
    { name: 'Codul amenajării teritoriului, urbanismului și construcțiilor', slug: 'cod-amenajarii-2026' },
    { name: 'Codul de procedură fiscală', slug: 'cod-de-procedura-fiscala-2015' },
    { name: 'Codul de procedură civilă', slug: 'cod-de-procedura-civila-2010' },
    { name: 'Codul de procedură penală', slug: 'cod-de-procedura-penala-2010' },
    { name: 'Codul administrativ', slug: 'oug-57-2019' },
    { name: 'Codul fiscal', slug: 'cod-fiscal-2015' },
    { name: 'Codul civil', slug: 'cod-civil-2009' },
    { name: 'Codul penal', slug: 'cod-penal-2009' },
    { name: 'Codul muncii', slug: 'cod-muncii-2003' },
    { name: 'Codul silvic', slug: 'cod-silvic-2024' },
    { name: 'Codul vamal', slug: 'cod-vamal-2006' },
    { name: 'Codul aerian', slug: 'cod-aerian-2020' },
    { name: 'Codul consumului', slug: 'cod-consumului-2004' },
  ];

  const codeMatchers = CANONICAL_CODES.map((c) => ({
    name: c.name,
    act: bySlug.get(c.slug) ?? null,
    re: new RegExp(String.raw`(?<![\p{L}])` + aliasPattern(c.name), 'giu'),
  })).filter((c) => c.act);

  // Construim un set rapid de perechi (from_id, to_id) pentru relații de abrogare, ca să nu marcăm clauza de abrogare
  // drept „trimitere stricată” la actul pe care tocmai îl abrogă.
  const repealPairs = new Set();
  const relRows = meta.prepare("SELECT from_id, to_id FROM relations WHERE effect = 'abroga' AND to_id IS NOT NULL").all();
  for (const r of relRows) repealPairs.add(`${r.from_id}:${r.to_id}`);

  // Numărul de relații confirmate primite de fiecare act (pentru a detecta acte neconsolidate cu modificări ulterioare).
  const confirmedChangesIn = new Map();
  const chRows = meta
    .prepare(
      `SELECT to_id, count(*) n, max(coalesce(effective_on, published_on)) last_on
       FROM relations
       WHERE to_id IS NOT NULL AND confidence = 'confirmed'
         AND effect IN ('modifica','completeaza','abroga','republica')
       GROUP BY to_id`,
    )
    .all();
  for (const r of chRows) confirmedChangesIn.set(r.to_id, { count: r.n, lastOn: r.last_on });

  function textTargetOf(act) {
    if (!act) return null;
    return codeBodyByWrapper.get(act.id) ?? act;
  }

  function adoptingActOf(act) {
    if (!act) return null;
    return wrapperByCodeBody.get(act.id) ?? null;
  }

  function effectiveStatusOf(act) {
    if (!act) return null;
    const peer = codeBodyByWrapper.get(act.id) ?? wrapperByCodeBody.get(act.id);
    if (act.status === 'abrogat') return { status: 'abrogat', by: act.status_by, from: act.status_from, act };
    if (peer?.status === 'abrogat') return { status: 'abrogat', by: peer.status_by, from: peer.status_from, act: peer };
    if (act.status === 'in_vigoare' || peer?.status === 'in_vigoare') {
      return { status: 'in_vigoare', by: act.status_by ?? peer?.status_by, from: act.status_from ?? peer?.status_from, act };
    }
    return { status: act.status, by: act.status_by, from: act.status_from, act };
  }

  function isSameAct(a, b) {
    if (!a || !b) return false;
    if (a.id === b.id) return true;
    if (codeBodyByWrapper.get(a.id)?.id === b.id) return true;
    if (wrapperByCodeBody.get(a.id)?.id === b.id) return true;
    return false;
  }

  function repealsAct(fromAct, toAct) {
    if (!fromAct || !toAct) return false;
    const fromIds = [fromAct.id, codeBodyByWrapper.get(fromAct.id)?.id, wrapperByCodeBody.get(fromAct.id)?.id].filter(Boolean);
    const toIds = [toAct.id, codeBodyByWrapper.get(toAct.id)?.id, wrapperByCodeBody.get(toAct.id)?.id].filter(Boolean);
    for (const f of fromIds) for (const t of toIds) if (repealPairs.has(`${f}:${t}`)) return true;
    return false;
  }

  function lookupNumber(kind, rawNum, rawYear) {
    const numNorm = numberNorm(rawNum);
    const year = Number(rawYear);
    if (!numNorm || !year) return { status: 'unresolved', acts: [] };
    const list = byNum.get(`${kind}:${numNorm}:${year}`) ?? [];
    if (list.length === 1) return { status: 'resolved', act: list[0], acts: list };
    if (list.length > 1) return { status: 'ambiguous', acts: list };
    return { status: 'unresolved', acts: [] };
  }

  return {
    byId,
    bySlug,
    byNum,
    codeBodyByWrapper,
    wrapperByCodeBody,
    codeMatchers,
    confirmedChangesIn,
    getAct,
    textTargetOf,
    adoptingActOf,
    effectiveStatusOf,
    isSameAct,
    repealsAct,
    lookupNumber,
  };
}

// ─── Extragerea mențiunilor de acte ──────────────────────────────────────────────────────────────────────────────

const ORD = String.raw`Ordonan[țţ](?:a|ei|[ăa])`;
const HOT = String.raw`Hot[ăa]r[âa]r(?:ea|ii)`;
const DEC = String.raw`Decret(?:ul|ului)`;
const NUM = String.raw`(?:\d{1,3}(?:\.\d{3})+|\d{1,5})`;
const YEAR = String.raw`(?:18|19|20)\d{2}`;
const DATE_TAIL = String.raw`(?:\s*\/\s*(?<an>${YEAR})|\s+din\s+(?:data\s+de\s+)?(?:\d{1,2}\s+[\p{L}]+\s+)?(?<an2>${YEAR}))`;

// Cuvinte intermediare permise între „Legea” și „nr. N/AAAA” (ex. „Legea educației naționale nr. 1/2011”,
// „Legea privind sistemul unitar de pensii publice nr. 263/2010”), fără a traversa punctuație, cifre sau alt act.
const MID_WORD = String.raw`(?!\b(?:Leg(?:ea|ii)|Ordonan[țţ]|Hot[ăa]r[âa]r|Decret|Ordin(?:ul|ului)|Regulament|Directiv|O\.?U\.?G|O\.?G|H\.?G)\b)[^\s,;.():„“"«»\d]+`;

const ACT_RE = new RegExp(
  String.raw`(?<![\p{L}])(?<kind>` +
    String.raw`Leg(?:ea|ii)(?:-cadru)?` +
    String.raw`|${ORD}\s+de\s+urgen[țţ][ăa](?:\s+a\s+Guv[\p{L}]+)?` +
    String.raw`|${ORD}\s+(?:a\s+)?Guv[\p{L}]+` +
    String.raw`|${ORD}(?=\s+(?:nr\.?|\d))` +
    String.raw`|${HOT}\s+(?:a\s+)?Guv[\p{L}]+` +
    String.raw`|${DEC}-lege` +
    String.raw`|${DEC}(?:\s+Consiliului\s+de\s+Stat)?(?=\s+nr\.?)` +
    String.raw`|O\.?U\.?G\.?` +
    String.raw`|O\.?G\.?` +
    String.raw`|H\.?G\.?` +
    String.raw`)(?:\s+${MID_WORD}){0,9}?\s+(?:(?:nr\.?\s*){1,2}(?<numar>${NUM})${DATE_TAIL}|(?<numar2>${NUM})\s*\/\s*(?<an3>${YEAR}))(?![\d/])`,
  'giu',
);

// Alte acte normative / ne-țintă (UE, Constituție, ordine, regulamente, hotărâri ne-guvernamentale, decizii, coduri UE)
const OTHER_ACT_RE =
  /(?<![\p{L}])(?:Constitu[țţ]i(?:e|a|ei)(?![\p{L}])|CCR(?![\p{L}])|Cur[țţ]i[il]?\s+Constitu|Curtea\s+Constitu|Directiv(?:elor|ele|ei|a)\s+(?:\(UE\)|\(CE\)|\(CEE\)|UE|CE|CEE|nr\.|\d)|Regulament(?:ul|ului)\s+(?:\(UE\)|\(CE\)|\(CEE\)|\(Euratom\)|UE|CE|delegat|de\s+punere|nr\.\s*\d)|Decizi(?:a|ei)\s+(?:\(UE\)|\(CE\)|UE|CE|CCR|ÎCCJ|nr\.\s*\d|Comisiei|Consiliului|Parlamentului)|TFUE(?![\p{L}])|Tratat(?:ul|ului)|Conven[țţ]i(?:a|ei)\s+(?:european|pentru|privind|ONU|de\s+la)|Cart(?:a|ei)\s+(?:drepturilor|european|social)|Ordin(?:ul|ului)\s+(?:ministr|comun|pre[șş]edintelui|guvernatorului|A\.?N\.?A\.?F|B\.?N\.?R|nr\.)|Hot[ăa]r[âa]r(?:ea|ii)\s+(?:Parlamentului|Senatului|Camerei|Consiliului|C\.?S\.?M|nr\.)|Cod(?:ul|ului)\s+vamal\s+(?:al\s+Uniunii|comunitar|european)|Cod(?:ul|ului)\s+(?:de\s+etic[ăa]|deontologic|de\s+conduit[ăa]|de\s+bun[ăa]|tehnic|re[țţ]elei|CAEN|COR|CPV|NC|numeric|rutier))/giu;

// Referire la același act („din prezenta lege”, „al prezentului cod”)
const SELF_TAIL_RE =
  /(?:prezent(?:a|ei)\s+(?:leg[ei]|ordonan[țţ][eă](?:\s+de\s+urgen[țţ][ăa])?|hot[ăa]r[âa]r[ei]|sec[țţ]iun[ei]|norm[eă]|anex[eă])|prezentul(?:ui)?\s+(?:cod|act\s+normativ|titlu|capitol|regulament|statut)|aceast[ăa]\s+(?:lege|ordonan[țţ][ăa]|hot[ăa]r[âa]re)|acestei\s+(?:legi|ordonan[țţ]e|hot[ăa]r[âa]ri)|acest(?:ui)?\s+cod)(?![\p{L}])/iuy;

// Referire anaforică la actul precedent din aceeași propoziție („din același act normativ”, „din aceeași lege”)
const SAME_ACT_TAIL_RE =
  /(?:acel(?:a[șş]i|uia[șş]i)\s+(?:act\s+normativ|cod)|acee?a[șş]i\s+(?:lege|ordonan[țţ][ăa](?:\s+de\s+urgen[țţ][ăa])?|hot[ăa]r[âa]re)|aceleia[șş]i\s+(?:legi|ordonan[țţ]e(?:\s+de\s+urgen[țţ][ăa])?|hot[ăa]r[âa]ri)|actul(?:ui)?\s+normativ\s+(?:men[țţ]ionat|sus-men[țţ]ionat|prev[ăa]zut))(?![\p{L}])/iuy;

// Act generic numit după trimitere („din legea specială”, „din regulament”, „din ordinul”, „din normele”)
const GENERIC_TAIL_RE =
  /(?:Leg(?:ea|ii|e)(?![\p{L}])|Cod(?:ul|ului)(?![\p{L}])|Constitu[țţ]i|Cart(?:a|ei)(?![\p{L}])|Conven[țţ]i|Tratat|Directiv|Decizi|Pact(?:ul|ului)(?![\p{L}])|Ordonan[țţ]|Hot[ăa]r[âa]r|Ordin(?:ul|ului)(?![\p{L}])|Norm(?:ele|elor|a|ei)(?![\p{L}])|Regulament|Statut(?:ul|ului)(?![\p{L}])|Contract(?:ul|ului)(?![\p{L}])|Protocol(?:ul|ului)(?![\p{L}])|Acord(?:ul|ului)(?![\p{L}])|Metodologi|Procedur|O\.?U\.?G(?![\p{L}])|H\.?G(?![\p{L}])|O\.?G(?![\p{L}])|Decret|actul(?:ui)?\s+normativ)/iuy;

const TAIL_GAP = /\s*,?\s*(?:(?:din|al|ale|a|la|de\s+la|prev[ăa]zut(?:[ăa]|e|ele|ul)?\s+(?:de|în|la)|ale\s+prevederilor|ai)\s+)?/iuy;
const LSEP = String.raw`\s*(?:,|și|şi|sau|ori|respectiv)\s*`;
const LIST_GAP = new RegExp(String.raw`^${LSEP}(?:(?:ale?|la|și\s+ale?|de\s+la)\s+)?$`, 'iu');

// Prefix imediat înaintea unei mențiuni care arată că actul e doar citat ca act de aprobare/modificare al altui act:
// „OUG nr. 34/2006, aprobată cu modificări și completări prin Legea nr. 337/2006” → Legea 337/2006 e `history_tail`.
const HISTORY_TAIL_PRE =
  /(?:aprobat[ăaei]?(?:\s+cu\s+modific[ăa]ri(?:\s+[șş]i\s+complet[ăa]ri)?)?|modificat[ăaei]?(?:\s+[șş]i\s+completat[ăaei]?)?|completat[ăaei]?|republicat[ăaei]?(?:\s+[îi]n\s+temeiul(?:\s+art\.?\s*\S+\s+din)?)?|rectificat[ăaei]?|prorogat[ăaei]?|suspendat[ăaei]?|respins[ăaei]?|abrogat[ăaei]?)\s+(?:prin|de|potrivit)\s+(?:art\.?\s*[\w^]+\s+(?:alin\.?\s*\(\d+\)\s+)?din\s+)?$/iu;

// Prefix/sufix de cod istoric explicit („vechiul Cod civil”, „Codul civil din 1864”, „Codul penal anterior”)
const HISTORICAL_CODE_PRE = /(?:vechiul(?:ui)?|fostul(?:ui)?|anteriorul(?:ui)?)\s+$/iu;
const HISTORICAL_CODE_POST = /^\s*(?:din\s+(?:18\d{2}|19\d{2}|200[0-8])|anterior|vechi)/iu;

const sticky = (re, s, at) => {
  re.lastIndex = at;
  return re.exec(s);
};

function mapKind(rawKind) {
  const k = rawKind.toLowerCase();
  if (/urgen|^o\.?u/.test(k)) return 'oug';
  if (/^ordonan|^o\.?g/.test(k)) return 'og';
  if (/^hot|^h\.?g/.test(k)) return 'hg';
  if (/^decret.*-lege/.test(k)) return 'decret-lege';
  if (/^decret/.test(k)) return 'decret';
  return 'lege';
}

/** Găsește toate mențiunile de acte din text, fără suprapuneri, marcând `resolved`, `ambiguous`, `unresolved`, `other`. */
export function findActMentions(text, actIndex) {
  const raw = [];

  // 1. Acte românești cu număr și an
  ACT_RE.lastIndex = 0;
  for (const m of text.matchAll(ACT_RE)) {
    const g = m.groups;
    const kind = mapKind(g.kind);
    const num = g.numar ?? g.numar2;
    const year = g.an ?? g.an2 ?? g.an3;
    const res = actIndex.lookupNumber(kind, num, year);
    const before = text.slice(Math.max(0, m.index - 110), m.index);
    const isHistoryTail = HISTORY_TAIL_PRE.test(before);
    raw.push({
      start: m.index,
      end: m.index + m[0].length,
      raw: m[0],
      kind,
      num,
      year: Number(year),
      status: res.status, // 'resolved' | 'ambiguous' | 'unresolved'
      act: res.act ?? null,
      byCodeName: false,
      isHistoryTail,
      priority: 3,
    });
  }

  // 2. Alte acte ne-țintă (Constituție, UE, Ordine, Decizii, Coduri generice)
  OTHER_ACT_RE.lastIndex = 0;
  for (const m of text.matchAll(OTHER_ACT_RE)) {
    raw.push({
      start: m.index,
      end: m.index + m[0].length,
      raw: m[0],
      status: 'other',
      act: null,
      byCodeName: false,
      isHistoryTail: false,
      priority: 2,
    });
  }

  // 3. Coduri naționale după nume („Codul fiscal”, „Codul civil”, „Codul administrativ”...)
  for (const cm of actIndex.codeMatchers) {
    cm.re.lastIndex = 0;
    for (const m of text.matchAll(cm.re)) {
      const start = m.index;
      const end = m.index + m[0].length;
      const pre = text.slice(Math.max(0, start - 30), start);
      const post = text.slice(end, Math.min(text.length, end + 30));
      const isHistCode = HISTORICAL_CODE_PRE.test(pre) || HISTORICAL_CODE_POST.test(post);
      raw.push({
        start,
        end,
        raw: m[0],
        kind: cm.act.kind,
        status: isHistCode ? 'other' : 'resolved',
        act: isHistCode ? null : cm.act,
        byCodeName: true,
        isHistoryTail: false,
        priority: 1,
      });
    }
  }

  // Sortăm: poziție de început crescător, lungime descrescător, prioritate descrescător
  raw.sort((a, b) => a.start - b.start || b.end - a.end || b.priority - a.priority);
  const kept = [];
  for (const m of raw) {
    if (kept.some((k) => m.start < k.end && m.end > k.start)) continue;
    kept.push(m);
  }

  // Absorbim numele codului imediat după un act explicit („Legea nr. 571/2003 privind Codul fiscal” -> o singură mențiune!)
  const merged = [];
  for (let i = 0; i < kept.length; i++) {
    const cur = kept[i];
    if (cur.byCodeName && merged.length) {
      const prev = merged[merged.length - 1];
      if (!prev.byCodeName && prev.status !== 'other') {
        const between = text.slice(prev.end, cur.start);
        if (/^\s*(?:,?\s*(?:privind|pentru\s+aprobarea|de\s+aprobare\s+a)?\s*(?:noul\s+)?|[-–]\s*)$/iu.test(between)) {
          prev.end = cur.end;
          prev.raw = text.slice(prev.start, prev.end);
          continue;
        }
      }
    }
    merged.push(cur);
  }
  return merged;
}

// ─── Limitele propoziției și clasificarea contextului juridic ────────────────────────────────────────────────────

const SENT_SPLIT_RE =
  /(?<!(?:^|[^\p{L}])(?:art|alin|lit|pct|nr|cap|sec[țţ]|ș\.a|etc|resp|cf|al|urm|obs|ex|dr|ing|prof|m\.of|o\.u\.g|h\.g|o\.g|s\.r\.l|s\.a))(?<!\d)[.!?]["”»)]?(?:\s+|$)/giu;

/** Extrage propoziția care conține `[start, end]`, plus limitele ei `[sentStart, sentEnd]`. */
export function sentenceBounds(text, start, end) {
  // Căutăm limite de propoziție (și `\n` ca limită naturală între alineate/litere)
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  let lineEnd = text.indexOf('\n', end);
  if (lineEnd < 0) lineEnd = text.length;

  let sStart = lineStart;
  let sEnd = lineEnd;
  SENT_SPLIT_RE.lastIndex = lineStart;
  for (let m = SENT_SPLIT_RE.exec(text); m && m.index < lineEnd; m = SENT_SPLIT_RE.exec(text)) {
    const boundary = m.index + m[0].length;
    if (boundary <= start) {
      const nextCh = text[boundary];
      if (!nextCh || /[\p{Lu}„"«(]/u.test(nextCh)) sStart = boundary;
    } else if (m.index >= end) {
      const nextCh = text[boundary];
      if (!nextCh || boundary >= lineEnd || /[\p{Lu}„"«(]/u.test(nextCh)) {
        sEnd = m.index + 1;
        break;
      }
    }
  }
  return { start: sStart, end: sEnd, text: text.slice(sStart, sEnd).trim() };
}

/** Verifică dacă poziția `pos` se află în interiorul unui text citat între ghilimele (`„...”`, `«...»`, `"..."`) dintr-o clauză de modificare. */
function isInsideAmendmentQuote(text, pos) {
  // Numărăm ghilimelele de deschidere „ / « înainte de `pos` în același articol
  let depth = 0;
  for (let i = 0; i < pos; i++) {
    const c = text[i];
    if (c === '„' || c === '«') depth++;
    else if ((c === '”' || c === '“' || c === '»') && depth > 0) depth--;
  }
  if (depth > 0) return true;
  // Verificăm și dacă anterior în text există „se modifică și va avea următorul cuprins:” / „se introduce ... cu următorul cuprins:”
  // fără ghilimele explicite (portalul uneori scoate ghilimelele la citate de modificare!).
  const before = text.slice(Math.max(0, pos - 1200), pos);
  if (/(?:va\s+avea\s+urm[ăa]torul\s+cuprins|vor\s+avea\s+urm[ăa]torul\s+cuprins|cu\s+urm[ăa]torul\s+cuprins)\s*:/iu.test(before)) {
    return true;
  }
  return false;
}

// Clauze în care menționarea unui act/unități abrogate NU este o eroare (ci abrogarea însăși, o clauză de modificare
// istorică deja executată, o clauză de redirecționare, sau recunoașterea explicită a abrogării / drepturi tranzitorii).
const REPEAL_CLAUSE_RE =
  /(?:se\s+abrog[ăa]|sunt\s+abrogat[e]?|este\s+abrogat[ăa]?|[îi][șş]i\s+[îi]nceteaz[ăa]\s+aplicabilitatea|[îi]nceteaz[ăa]\s+de\s+drept)/iu;
const REDIRECT_CLAUSE_RE =
  /(?:trimiteril(?:e|or)|referiril(?:e|or)|se\s+face\s+trimitere|orice\s+(?:referire|trimitere))[\s\S]{0,450}(?:se\s+(?:vor\s+)?consider[ăa]\s+(?:a\s+fi\s+)?f[ăa]cut[ăe]|se\s+(?:vor\s+)?[îi]n[țţ]eleg(?:e)?\s+ca\s+fiind\s+f[ăa]cut[ăe]|se\s+(?:vor\s+)?[îi]nlocui(?:esc|e[șş]te)?\s+cu|se\s+(?:vor\s+)?substitui(?:e)?\s+cu|se\s+consider[ăa]\s+(?:f[ăa]cut[ăe]|referiri|trimiteri)\s+la)/iu;
const AMEND_CLAUSE_RE =
  /(?:se\s+modific[ăa](?:\s+[șş]i\s+se\s+completeaz[ăa])?\s+(?:dup[ăa]\s+cum\s+urmeaz[ăa]|[șş]i\s+va\s+avea|astfel)|se\s+completeaz[ăa]\s+(?:dup[ăa]\s+cum\s+urmeaz[ăa]|astfel)|se\s+introduc(?:e)?\s+(?:un\s+nou|o\s+nou[ăa]|dup[ăa])|se\s+renumeroteaz[ăa]|va\s+avea\s+urm[ăa]torul\s+cuprins|vor\s+avea\s+urm[ăa]torul\s+cuprins)/iu;
const HISTORICAL_ACK_RE =
  /(?:abrogat[ăaei]?\s+prin|a\s+fost\s+abrogat|au\s+fost\s+abrogat|anterior\s+abrog[ăa]rii|p[âa]n[ăa]\s+la\s+data\s+abrog[ăa]rii|de\s+la\s+data\s+abrog[ăa]rii|fost(?:ul|a|ei|ului)\s+(?:Lege|Cod|Ordonan|Hot)|sub\s+imperiul|anterior\s+intr[ăa]rii\s+[îi]n\s+vigoare|[îi]nainte\s+de\s+intrarea\s+[îi]n\s+vigoare|p[âa]n[ăa]\s+la\s+intrarea\s+[îi]n\s+vigoare|a\s+fost\s+[îi]nfiin[țţ]at[ăa]?\s+(?:prin|[îi]n\s+baza)|[îi]nfiin[țţ]at[ăae]?\s+prin|constituit[ăae]?\s+(?:prin|[îi]n\s+baza)|drepturile\s+(?:stabilite|dob[âa]ndite|acordate|restante|c[âa][șş]tigate)\s+(?:[îi]n\s+(?:baza|temeiul)|potrivit|conform)|pensiile\s+(?:stabilite|acordate|calculate|recalculate)\s+(?:[îi]n\s+(?:baza|temeiul)|potrivit|conform)|contractele\s+[îi]ncheiate\s+(?:[îi]n\s+(?:baza|temeiul)|sub\s+imperiul|anterior)|procedurile\s+(?:[îi]ncepute|aflate\s+[îi]n\s+curs|de\s+atribuire\s+ini[țţ]iate)\s+(?:[îi]n\s+(?:baza|temeiul)|potrivit|sub\s+imperiul)|cererile\s+(?:depuse|formulate)\s+(?:[îi]n\s+(?:baza|temeiul)|anterior)|actele\s+(?:emise|adoptate|întocmite)\s+(?:[îi]n\s+(?:baza|temeiul)|anterior)|autoriza[țţ]iile\s+(?:emise|eliberate)\s+(?:[îi]n\s+(?:baza|temeiul)|anterior)|diplomele\s+(?:emise|eliberate|ob[țţ]inute)\s+(?:[îi]n\s+(?:baza|temeiul)|anterior))/iu;

/**
 * Clasifică contextul juridic al unei trimiteri. Întoarce `'active'` sau motivul excluderii non-normative:
 * `'repeal_clause' | 'redirect_clause' | 'amendment_clause' | 'historical_ack'`.
 */
export function classifyContext(sentenceText, unitText, sourceAct, targetAct, actIndex) {
  if (REDIRECT_CLAUSE_RE.test(sentenceText)) return 'redirect_clause';
  if (REPEAL_CLAUSE_RE.test(sentenceText)) {
    // Dacă propoziția zice „se abrogă ...” (sau articolul începe cu „La data intrării în vigoare se abrogă:”)
    return 'repeal_clause';
  }
  // Uneori clauza de abrogare e o enumerare pe mai multe rânduri: „La data intrării în vigoare se abrogă:\na) Legea nr. 416/2001;”
  if (unitText && /^(?:La\s+data\s+intr[ăa]rii\s+[îi]n\s+vigoare[^:\n]{0,120})?se\s+abrog[ăa]\s*:/imu.test(unitText.slice(0, 350))) {
    if (actIndex.repealsAct(sourceAct, targetAct) || /^\s*[a-z](?:\^\d+)?\)\s+(?:Legea|Ordonan|Hot[ăa]r|Decret|art\.)/iu.test(sentenceText)) {
      return 'repeal_clause';
    }
  }
  if (AMEND_CLAUSE_RE.test(sentenceText)) return 'amendment_clause';
  if (HISTORICAL_ACK_RE.test(sentenceText)) return 'historical_ack';
  return 'active';
}

/**
 * Extrage toate trimiterile (la nivel de unitate și la nivel de act) din textul curat al unei unități.
 *
 * Întoarce:
 * - `refs`: array de trimiteri rezolvate:
 *     `{ kind: 'external' | 'internal', via: string, targetAct, unitIds: string[] | null, fromRange?: boolean,
 *        raw, start, end, sentence, context }`
 * - `stats`: `{ totalUnitRefs, resolvedUnitRefs, ambiguousUnitRefs, unresolvedUnitRefs, otherUnitRefs,
 *               totalActMentions, resolvedActMentions, ambiguousActMentions, unresolvedActMentions }`
 */
export function extractReferences(text, actIndex, sourceAct, { numbering = 'arabic', allowBareInternal = true } = {}) {
  const stats = {
    totalUnitRefs: 0,
    resolvedUnitRefs: 0,
    ambiguousUnitRefs: 0,
    unresolvedUnitRefs: 0,
    otherUnitRefs: 0,
    totalActMentions: 0,
    resolvedActMentions: 0,
    ambiguousActMentions: 0,
    unresolvedActMentions: 0,
  };
  if (!text || text.length < 4) return { refs: [], stats };

  const rawRefs = findRefs(text);
  const mentions = findActMentions(text, actIndex);
  const usedMentionIdx = new Set();
  const out = [];

  // 1. Grupăm trimiterile la articole/anexe unite prin liste („art. 47, 52 și 54 din Legea nr. 227/2015”)
  const tails = new Array(rawRefs.length).fill(null);
  let groupStart = 0;
  for (let i = 0; i < rawRefs.length; i++) {
    const last = i === rawRefs.length - 1 || !LIST_GAP.test(text.slice(rawRefs[i].end, rawRefs[i + 1].start));
    if (!last) continue;
    const gap = sticky(TAIL_GAP, text, rawRefs[i].end);
    const at = gap.index + gap[0].length;
    const hasGapText = gap[0].trim().length > 0;

    let tail = null;
    const mIdx = mentions.findIndex((x) => x.start === at);
    if (mIdx >= 0) {
      tail = { type: 'mention', idx: mIdx, mention: mentions[mIdx] };
    } else if (hasGapText && sticky(SELF_TAIL_RE, text, at)) {
      tail = { type: 'self' };
    } else if (hasGapText && sticky(SAME_ACT_TAIL_RE, text, at)) {
      tail = { type: 'same_act' };
    } else if (hasGapText && sticky(GENERIC_TAIL_RE, text, at)) {
      tail = { type: 'generic' };
    }
    for (let j = groupStart; j <= i; j++) tails[j] = tail;
    groupStart = i + 1;
  }

  // 2. Procesăm fiecare RawRef (trimitere cu cale de unitate)
  for (let i = 0; i < rawRefs.length; i++) {
    const r = rawRefs[i];
    const tail = tails[i];
    const ids = refIds(r);
    const rawSpan = text.slice(r.start, r.end);
    const hasRange = /[-–]/.test(rawSpan) && ids.length > 2;
    const sent = sentenceBounds(text, r.start, r.end);

    stats.totalUnitRefs += ids.length;

    if (tail?.type === 'mention') {
      const m = tail.mention;
      usedMentionIdx.add(tail.idx);
      if (m.status === 'other') {
        stats.otherUnitRefs += ids.length;
        continue;
      }
      if (m.status === 'ambiguous') {
        stats.ambiguousUnitRefs += ids.length;
        continue;
      }
      if (m.status === 'unresolved') {
        stats.unresolvedUnitRefs += ids.length;
        continue;
      }
      if (m.isHistoryTail) {
        stats.otherUnitRefs += ids.length;
        continue;
      }
      const isSelf = actIndex.isSameAct(sourceAct, m.act);
      stats.resolvedUnitRefs += ids.length;
      const ctx = isSelf ? 'active' : classifyContext(sent.text, text, sourceAct, m.act, actIndex);
      out.push({
        kind: isSelf ? 'internal' : 'external',
        via: isSelf ? 'self_named' : 'explicit_tail',
        targetAct: isSelf ? sourceAct : m.act,
        unitIds: ids,
        fromRange: hasRange,
        raw: text.slice(r.start, m.end),
        refRaw: rawSpan,
        start: r.start,
        end: m.end,
        sentence: sent.text,
        context: ctx,
        byCodeName: m.byCodeName,
      });
      continue;
    }

    if (tail?.type === 'self') {
      if (isInsideAmendmentQuote(text, r.start)) {
        stats.otherUnitRefs += ids.length;
        continue;
      }
      stats.resolvedUnitRefs += ids.length;
      out.push({
        kind: 'internal',
        via: 'explicit_self',
        targetAct: sourceAct,
        unitIds: ids,
        fromRange: hasRange,
        raw: rawSpan,
        refRaw: rawSpan,
        start: r.start,
        end: r.end,
        sentence: sent.text,
        context: 'active',
        byCodeName: false,
      });
      continue;
    }

    if (tail?.type === 'same_act') {
      // Căutăm ultimul act non-history_tail menționat înainte în aceeași propoziție
      const prevMentions = mentions.filter((m) => m.end <= r.start && m.start >= sent.start && !m.isHistoryTail);
      const prev = prevMentions.at(-1);
      if (!prev || prev.status === 'ambiguous' || prev.status === 'unresolved') {
        stats.ambiguousUnitRefs += ids.length;
        continue;
      }
      if (prev.status === 'other') {
        stats.otherUnitRefs += ids.length;
        continue;
      }
      const isSelf = actIndex.isSameAct(sourceAct, prev.act);
      stats.resolvedUnitRefs += ids.length;
      const ctx = isSelf ? 'active' : classifyContext(sent.text, text, sourceAct, prev.act, actIndex);
      out.push({
        kind: isSelf ? 'internal' : 'external',
        via: 'same_act_backref',
        targetAct: isSelf ? sourceAct : prev.act,
        unitIds: ids,
        fromRange: hasRange,
        raw: rawSpan,
        refRaw: rawSpan,
        start: r.start,
        end: r.end,
        sentence: sent.text,
        context: ctx,
        byCodeName: prev.byCodeName,
      });
      continue;
    }

    if (tail?.type === 'generic') {
      stats.otherUnitRefs += ids.length;
      continue;
    }

    // Fără tail explicit: posibilă trimitere internă („potrivit art. 12 alin. (3)”)
    if (!allowBareInternal) {
      stats.ambiguousUnitRefs += ids.length;
      continue;
    }
    if (isInsideAmendmentQuote(text, r.start)) {
      stats.otherUnitRefs += ids.length;
      continue;
    }
    // Într-un act cu numerotare arabă, „art. I / II / III” fără act sunt articole din legi de modificare.
    if (r.roman && numbering === 'arabic') {
      stats.otherUnitRefs += ids.length;
      continue;
    }
    // Dacă propoziția în care stă referința are orice mențiune de act extern înaintea ei (sau e clauză de modificare a altui act),
    // nu ghicim dacă „art. X” e intern sau al actului extern!
    const externalInSentBefore = mentions.some(
      (m) => m.start >= sent.start && m.end <= r.start && !m.isHistoryTail && (!m.act || !actIndex.isSameAct(sourceAct, m.act)),
    );
    if (externalInSentBefore || AMEND_CLAUSE_RE.test(sent.text)) {
      stats.ambiguousUnitRefs += ids.length;
      continue;
    }
    // Dacă după `anexa nr. N` vine „la ordinul / regulamentul / contractul / metodologie”
    if (r.kind === 'anexa' && /^\s+la\s+(?:ordin|regulament|contract|norm|metodologi|hot[ăa]r|decret|conven|acord|protocol)/iu.test(text.slice(r.end, r.end + 40))) {
      stats.otherUnitRefs += ids.length;
      continue;
    }

    stats.resolvedUnitRefs += ids.length;
    out.push({
      kind: 'internal',
      via: 'bare_internal',
      targetAct: sourceAct,
      unitIds: ids,
      fromRange: hasRange,
      raw: rawSpan,
      refRaw: rawSpan,
      start: r.start,
      end: r.end,
      sentence: sent.text,
      context: REPEAL_CLAUSE_RE.test(sent.text) ? 'repeal_clause' : 'active',
      byCodeName: false,
    });
  }

  // 3. Mențiuni la nivel de act (nefolosite deja ca tail al unui articol)
  for (let i = 0; i < mentions.length; i++) {
    const m = mentions[i];
    if (m.status === 'other' || m.isHistoryTail) continue;
    stats.totalActMentions++;
    if (m.status === 'ambiguous') {
      stats.ambiguousActMentions++;
      continue;
    }
    if (m.status === 'unresolved') {
      stats.unresolvedActMentions++;
      continue;
    }
    stats.resolvedActMentions++;
    if (usedMentionIdx.has(i)) continue;
    if (actIndex.isSameAct(sourceAct, m.act)) continue;
    if (isInsideAmendmentQuote(text, m.start)) continue;

    const sent = sentenceBounds(text, m.start, m.end);
    const ctx = classifyContext(sent.text, text, sourceAct, m.act, actIndex);
    out.push({
      kind: 'external',
      via: 'act_mention',
      targetAct: m.act,
      unitIds: null,
      fromRange: false,
      raw: m.raw,
      refRaw: m.raw,
      start: m.start,
      end: m.end,
      sentence: sent.text,
      context: ctx,
      byCodeName: m.byCodeName,
    });
  }

  return { refs: out, stats };
}
