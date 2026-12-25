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

  // Mapare bidirecțională între legea adoptatoare (wrapper 1-unit) și corpul codului statutar (`kind = 'cod'`, `issuer_key = 'parlamentul'`).
  // Nu mapăm legile de ratificare ale codurilor maritime OMI/internaționale (care au articole proprii de ratificare).
  const codeBodyByWrapper = new Map();
  const wrapperByCodeBody = new Map();
  for (const act of byId.values()) {
    if (act.kind !== 'cod' || act.issuer_key !== 'parlamentul') continue;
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

  // Un număr de ordin se repetă la fiecare minister, dar numai unul a apărut în Monitorul Oficial în ziua aceea.
  const qPublished = meta.prepare(
    `SELECT DISTINCT a.id FROM act_numbers n JOIN acts a ON a.id = n.act_id
     WHERE n.kind = ? AND n.number_norm = ? AND n.year = ? AND a.mo_date = ? AND a.annex_of IS NULL`,
  );
  /** Actul cu numărul și anul date, apărut în Monitorul Oficial în ziua `moDate`; null dacă nu e exact unul. */
  function publishedAct(kinds, rawNum, year, moDate) {
    const ids = new Set(kinds.flatMap((k) => qPublished.all(k, numberNorm(rawNum), year, moDate).map((r) => r.id)));
    return ids.size === 1 ? getAct([...ids][0]) : null;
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
    publishedAct,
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
  /(?<![\p{L}])(?:Constitu[țţ]i(?:e|a|ei)(?![\p{L}])|CCR(?![\p{L}])|Cur[țţ]i[il]?\s+Constitu|Curtea\s+Constitu|Directiv(?:elor|ele|ei|a)\s+(?:\(UE\)|\(CE\)|\(CEE\)|UE|CE|CEE|nr\.|\d)|Regulament(?:ul|ului)\s+(?:\(UE\)|\(CE\)|\(CEE\)|\(Euratom\)|UE|CE|delegat|de\s+punere|nr\.\s*\d)|Reglement[ăa]ril(?:e|or)\s+contabile|Decizi(?:a|ei)\s+(?:\(UE\)|\(CE\)|UE|CE|CCR|ÎCCJ|nr\.\s*\d|Comisiei|Consiliului|Parlamentului)|TFUE(?![\p{L}])|TUE(?![\p{L}])|CEDO(?![\p{L}])|Tratat(?:ul|ului)|Conven[țţ]i(?:a|ei)\s+(?:european|pentru|privind|ONU|de\s+la)|Cart(?:a|ei)\s+(?:drepturilor|european|social)|Ordin(?:ul|ului)\s+(?:ministr|comun|pre[șş]edintelui|guvernatorului|A\.?N\.?A\.?F|B\.?N\.?R|nr\.)|Hot[ăa]r[âa]r(?:ea|ii)\s+(?:Parlamentului|Senatului|Camerei|Consiliului|C\.?S\.?M|nr\.)|Cod(?:ul|ului)\s+vamal\s+(?:al\s+Uniunii|comunitar|european)|Cod(?:ul|ului)\s+(?:de\s+etic[ăa]|deontologic|de\s+conduit[ăa]|de\s+bun[ăa]|tehnic|re[țţ]elei|CAEN|COR|CPV|NC|numeric|rutier))/giu;

// Referire la o anexă proprie („art. 37 alin. (8) din anexa nr. 10”, „art. 2 alin. (3) din anexă”)
const ANNEX_TAIL_RE = /anex(?:a|[ăa]|ei|ele|elor)(?:\s+(?:nr\.?\s*)?(\d{1,3}(?:\^\d+)?|[IVXL]+))?(?![\p{L}\d])/iuy;

// Referire la același act („din prezenta lege”, „al prezentului cod”)
const SELF_TAIL_RE =
  /(?:prezent(?:a|ei)\s+(?:leg[ei]|ordonan[țţ][eă](?:\s+de\s+urgen[țţ][ăa])?|hot[ăa]r[âa]r[ei]|sec[țţ]iun[ei]|norm[eă]|anex[eă])|prezentul(?:ui)?\s+(?:cod|act\s+normativ|titlu|capitol|regulament|statut)|aceast[ăa]\s+(?:lege|ordonan[țţ][ăa]|hot[ăa]r[âa]re)|acestei\s+(?:legi|ordonan[țţ]e|hot[ăa]r[âa]ri)|acest(?:ui)?\s+cod)(?![\p{L}])/iuy;

// Referire anaforică la actul precedent din aceeași propoziție („din același act normativ”, „din aceeași lege”)
const SAME_ACT_TAIL_RE =
  /(?:acel(?:a[șş]i|uia[șş]i)\s+(?:act\s+normativ|cod)|acee?a[șş]i\s+(?:lege|ordonan[țţ][ăa](?:\s+de\s+urgen[țţ][ăa])?|hot[ăa]r[âa]re)|aceleia[șş]i\s+(?:legi|ordonan[țţ]e(?:\s+de\s+urgen[țţ][ăa])?|hot[ăa]r[âa]ri)|actul(?:ui)?\s+normativ\s+(?:men[țţ]ionat|sus-men[țţ]ionat|prev[ăa]zut))(?![\p{L}])/iuy;

// Act generic numit după trimitere („din legea specială”, „din regulament”, „din ordinul”, „din normele”, „din același
// regulament”: cel numit înainte, pe care nu-l avem)
const GENERIC_TAIL_RE =
  /(?:(?:acel(?:a|uia)|acee?a|aceleia)[șş]i\s+(?:regulament|statut|ordin|directiv|decizi|conven[țţ]i|acord|tratat|protocol|contract|norm|metodologi|document|anex)|Leg(?:ea|ii|e)(?![\p{L}])|Cod(?:ul|ului)(?![\p{L}])|Constitu[țţ]i|Cart(?:a|ei)(?![\p{L}])|Conven[țţ]i|Tratat|Directiv|Decizi|Pact(?:ul|ului)(?![\p{L}])|Ordonan[țţ]|Hot[ăa]r[âa]r|Ordin(?:ul|ului)(?![\p{L}])|Norm(?:ele|elor|a|ei)(?![\p{L}])|Regulament|Reglement[ăa]r|Statut(?:ul|ului)(?![\p{L}])|Contract(?:ul|ului)(?![\p{L}])|Protocol(?:ul|ului)(?![\p{L}])|Acord(?:ul|ului)(?![\p{L}])|Metodologi|Procedur|O\.?U\.?G(?![\p{L}])|H\.?G(?![\p{L}])|O\.?G(?![\p{L}])|Decret|actul(?:ui)?\s+normativ)/iuy;

// Sufixe opționale de sub-unitate pe care `citari.ts` nu le consumă (`^b`, `-14`, `lit. a)` / `lit. kk)` după `pct. 77`, `prima teză`, `teza a II-a`, `subpct. 1`, `ale art. II`).
const LIT_TOK = String.raw`[a-z\u0103\u00e2\u00ee\u0219\u021b]{1,2}(?:\^\d+)?\)`;
const SUB_SKIP = String.raw`(?:\^[a-z0-9]+|\s*[-–]\s*(?:\d{1,4}(?:\^\d+)?|\(\d{1,3}(?:\^\d+)?\)|${LIT_TOK})|\s*,?\s*(?:lit\.?\s*)?${LIT_TOK}(?:\s*(?:[-–,]|[șş]i|sau)\s*${LIT_TOK})*|\s*(?:,|[-–]|[șş]i|sau)\s*${LIT_TOK}|\s*,?\s*(?:subpct\.?|pct\.?)\s*\(?[a-z0-9ivx^]+\)?|\s*,?\s*(?:(?:prima|a\s+doua|a\s+treia|ultima)\s+tez[ăa]|tez[aă]\s+(?:I|II|III|a\s+II-a|a\s+III-a|întâi|a\s+doua|final[ăa]))|\s*,?\s*partea\s+introductiv[ăa]|\s*,?\s*(?:al|ale|a)\s+art\.?\s*(?:[IVXL]+|\d{1,4})(?:\^\d+)?){0,4}`;
const TAIL_GAP = new RegExp(
  String.raw`${SUB_SKIP}\s*,?\s*(?:(?:din|al|ale|a|la|de\s+la|prev[ăa]zut(?:[ăa]|e|ele|ul)?\s+(?:de|în|la)|ale\s+prevederilor|ai)\s+)?`,
  'iuy',
);
const LSEP = String.raw`\s*(?:,\s*precum\s+[șş]i|,\s*respectiv|precum\s+[șş]i|,|[șş]i|sau|ori|respectiv)\s*`;
const LIST_GAP = new RegExp(String.raw`^${SUB_SKIP}${LSEP}(?:(?:ale?|la|[șş]i\s+ale?|[șş]i\s+la|de\s+la)\s+)?$`, 'iu');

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

const RO_MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const NOTE_ACT_RE = new RegExp(
  String.raw`(?<![\p{L}])(?<fel>LEG(?:EA|E)|ORDONAN[ȚŢT][AĂ](?:\s+DE\s+URGEN[ȚŢT][AĂ])?|HOT[ĂA]R[ÂAÎ]RE[AĂ]?|ORDIN(?:UL)?)\s+nr\.\s*(?<numar>${NUM})\s+din\s+\d{1,2}\s+\p{L}+\s+(?<an>${YEAR})` +
    String.raw`,?\s+publicat[ăe]?\s+[îi]n\s+MONITORUL\s+OFICIAL\s+nr\.\s*[\d.]+(?:\s+bis)?\s+din\s+(?<zi>\d{1,2})\s+(?<luna>${RO_MONTHS.join('|')})\s+(?<anmo>${YEAR})`,
  'giu',
);
const NOTE_KINDS = [
  [/^leg/i, ['lege']],
  [/^ordonan\S+\s+de/i, ['oug']],
  [/^ordonan/i, ['og']],
  [/^hot/i, ['hg', 'hotarare']],
  [/^ordin/i, ['ordin']],
];

/**
 * Actul numit la sfârșitul unei note de pe portal („… a fost abrogat de Alineatul (1), Articolul 34 … din ORDINUL nr.
 * 1.066 din 3 aprilie 2025, publicat în MONITORUL OFICIAL nr. 396 din 5 mai 2025”). findActMentions știe doar actele spre
 * care verificăm trimiteri (legi, ordonanțe, hotărâri ale Guvernului scrise întregi); nota poate numi și un ordin, „LEGE
 * nr.” sau „HOTĂRÂREA nr.” fără „Guvernului”. Pe acelea le găsim după număr, an și ziua Monitorului Oficial.
 */
export function noteActOf(text, actIndex) {
  const known = findActMentions(text, actIndex).filter((m) => m.status === 'resolved').at(-1)?.act;
  if (known) return known;
  const g = [...String(text ?? '').matchAll(NOTE_ACT_RE)].at(-1)?.groups;
  if (!g) return null;
  const kinds = NOTE_KINDS.find(([re]) => re.test(g.fel))[1];
  const month = RO_MONTHS.indexOf(g.luna.toLowerCase()) + 1;
  return actIndex.publishedAct(kinds, g.numar, Number(g.an), `${g.anmo}-${String(month).padStart(2, '0')}-${g.zi.padStart(2, '0')}`);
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
// Cum spune o lege nouă unde se citesc trimiterile la legea veche: „se consideră a fi făcute la”, „sunt interpretate ca
// făcând trimitere la” (Legea nr. 214/2024), „se înlocuiește cu trimiterea la” (HG nr. 907/2025), „se înțeleg ca trimiteri
// la” (OUG nr. 34/2014), „se vor considera ca referire/trimitere la” (Legea nr. 85/2006). Folosit și de redirect.mjs.
const REDIRECT_AS = String.raw`(?:f[ăa]cut[ăe]|efectuat[ăe]|f[ăa]c[âa]nd(?:u-se)?\s+(?:trimitere|referire)|trimiter(?:e|i)|referir(?:e|i)|o\s+(?:trimitere|referire))(?!\p{L})`;
export const REDIRECT_EFFECT = String.raw`(?:se\s+(?:v(?:a|or)\s+)?(?:consider[aă]|socot(?:i|esc|e[șş]te))\s+(?:a\s+fi\s+|ca\s+(?:fiind\s+)?)?${REDIRECT_AS}|se\s+(?:v(?:a|or)\s+)?(?:[îi]n[țţ]eleg(?:e)?|interpret(?:a|eaz[ăa])|citi|cite[șş]te|citesc)\s+(?:ca|drept)\s+(?:fiind\s+)?${REDIRECT_AS}|(?:este|sunt|v(?:a|or)\s+fi)\s+(?:considerat|interpretat|[îi]n[țţ]eleas|[îi]n[țţ]eles)[ăe]?\s+(?:(?:ca|drept)\s+)?(?:fiind\s+)?${REDIRECT_AS}|se\s+(?:v(?:a|or)\s+)?[îi]nlocui(?:esc|e[șş]te)?\s+cu\s+(?:trimiter|referir|prevederi|dispozi)|se\s+(?:v(?:a|or)\s+)?substitui(?:e)?\s+cu|se\s+face\s+la\s+art\.)`;
const REDIRECT_CLAUSE_RE = new RegExp(
  String.raw`(?:trimiter(?:i|ile|ea|ilor)|referir(?:i|ile|ea|ilor)|se\s+face\s+trimitere|orice\s+(?:trimitere|referire))[\s\S]{0,450}(?:${REDIRECT_EFFECT}|se\s+(?:v(?:a|or)\s+)?[îi]nlocui(?:esc|e[șş]te)?\s+cu)`,
  'iu',
);
const AMEND_CLAUSE_RE =
  /(?:se\s+modific[ăa](?:\s+[șş]i\s+se\s+completeaz[ăa])?\s+(?:dup[ăa]\s+cum\s+urmeaz[ăa]|[șş]i\s+va\s+avea|astfel)|se\s+completeaz[ăa]\s+(?:dup[ăa]\s+cum\s+urmeaz[ăa]|astfel)|se\s+introduc(?:e)?\s+(?:un\s+nou|o\s+nou[ăa]|dup[ăa])|se\s+renumeroteaz[ăa]|va\s+avea\s+urm[ăa]torul\s+cuprins|vor\s+avea\s+urm[ăa]torul\s+cuprins)/iu;
const HISTORICAL_ACK_RE =
  /(?:abrogat[ăaei]?\s+prin|a\s+fost\s+abrogat|au\s+fost\s+abrogat|referitoare\s+la\s+abrogarea|anterior\s+abrog[ăa]rii|p[âa]n[ăa]\s+la\s+data\s+abrog[ăa]rii|de\s+la\s+data\s+abrog[ăa]rii|[îi]n\s+vigoare\s+(?:p[âa]n[ăa]\s+)?la\s+data\s+de\s+\d{1,2}\s+[\p{L}]+\s+\d{4}|[îi]n\s+vigoare\s+p[âa]n[ăa]\s+la\s+data|Codul\s+(?:penal|civil)\s+din\s+(?:18\d{2}|19\d{2})|va\s+modifica\s+sau\s+va\s+propune\s+modificarea|cum\s+(?:a|au)\s+fost\s+modificat[ăe]?(?:\s+[șş]i\s+complet\p{L}+)?\s+prin\s+prezent|fost(?:ul|a|ei|ului)\s+(?:Lege|Cod|Ordonan|Hot)|sub\s+imperiul|p[âa]n[ăa]\s+la\s+(?:data\s+)?intr[ăa]r(?:ii|ea)\s+[îi]n\s+vigoare\s+a\s+(?:Leg|Ordonan|Hot[ăa]r|Cod|Decret)|^\s*(?:\(\d+(?:\^\d+)?\)\s*)?(?:Dispozi[țţ]iile|Prevederile)\s[^;]*\sintr[ăa]\s+[îi]n\s+vigoare\s+(?:la|[îi]ncep[âa]nd|dup[ăa])|anterior\s+intr[ăa]rii\s+[îi]n\s+vigoare|[îi]nainte\s+de\s+intrarea\s+[îi]n\s+vigoare|p[âa]n[ăa]\s+la\s+intrarea\s+[îi]n\s+vigoare|a\s+fost\s+[îi]nfiin[țţ]at[ăa]?\s+(?:prin|[îi]n\s+baza)|[îi]nfiin[țţ]at[ăae]?\s+prin|constituit[ăae]?\s+(?:prin|[îi]n\s+baza)|dispuse\s+[îi]n\s+baza\s+prevederilor\s+din|drepturile\s+(?:stabilite|dob[âa]ndite|acordate|restante|c[âa][șş]tigate)\s+(?:[îi]n\s+(?:baza|temeiul)|potrivit|conform)|pensiile\s+(?:stabilite|acordate|calculate|recalculate)\s+(?:[îi]n\s+(?:baza|temeiul)|potrivit|conform)|contractele\s+[îi]ncheiate\s+(?:[îi]n\s+(?:baza|temeiul)|sub\s+imperiul|anterior)|procedurile\s+(?:[îi]ncepute|aflate\s+[îi]n\s+curs|de\s+atribuire\s+ini[țţ]iate)\s+(?:[îi]n\s+(?:baza|temeiul)|potrivit|sub\s+imperiul)|cererile\s+(?:depuse|formulate)\s+(?:[îi]n\s+(?:baza|temeiul)|anterior)|actele\s+(?:emise|adoptate|întocmite)\s+(?:[îi]n\s+(?:baza|temeiul)|anterior)|autoriza[țţ]iile\s+(?:emise|eliberate)\s+(?:[îi]n\s+(?:baza|temeiul)|anterior)|diplomele\s+(?:emise|eliberate|ob[țţ]inute)\s+(?:[îi]n\s+(?:baza|temeiul)|anterior))/iu;

// Notele portalului scriu actul cu majuscule și cu data întreagă („a fost radiată de pct. 5 al art. I din LEGEA nr. 51 din
// 17 aprilie 2014, publicată în MONITORUL OFICIAL”); textul unei legi scrie „Legea nr. 51/2014”.
const PORTAL_NOTE_RE =
  /(?:LEG(?:EA|II)|ORDONAN[ȚŢ](?:A|EI)(?:\s+DE\s+URGEN[ȚŢ][ĂA])?|HOT[ĂA]R[ÂA]R(?:EA|II)|DECRET(?:UL|ULUI)(?:-LEGE)?|ORDIN(?:UL|ULUI)|DECIZI(?:A|EI))\s+nr\.\s*[\d.]+\s+din\s+\d{1,2}\s+\p{Ll}+\s+\d{4}/u;

// Trimiterea din titlul altui act nu e o trimitere a textului: „OUG nr. 41/2022 pentru instituirea … și de abrogare a
// art. XXVIII din OUG nr. 130/2021” citează OUG nr. 41/2022, nu art. XXVIII. Titlul se termină la „, cu modificările …”,
// „, aprobată …”, la un alt cuvânt de legătură („potrivit”, „prevăzut”) sau după un act urmat de virgulă.
const TITLE_END = String.raw`(?:potrivit|conform|prev[ăa]zut|\sprin\s|coroborat|precum\s+[șş]i\s+(?:al?|ale|la)\s|[îi]n\s+(?:condi|temei|baza|sensul)|se\s|sunt\s|este\s|care\s|iar\s|[;:]|\/(?:19|20)\d{2}(?:\/\p{L}+)?\s*,|,\s*(?:cu\s+(?:modific|complet)|aprobat|republicat|publicat|respins|rectificat|abrogat))`;
const TITLE_CHANGES_RE = new RegExp(
  String.raw`(?<!\p{L})(?:modificarea|completarea|abrogarea|respingerea|(?:modificare|completare|abrogare)\s+a|prorogarea\s+(?:unor\s+)?termen\p{L}*(?:\s+prev[ăa]zut\p{L}*)?)(?!\p{L})(?:(?!${TITLE_END})[^;:]){0,400}$`,
  'iu',
);
const TITLE_APPLIES_RE = new RegExp(
  String.raw`\d\/(?:\p{L}+\/)?(?:19|20)\d{2}\s*,?\s+(?:pentru|privind|referitoare\s+la)\s(?:(?!${TITLE_END})[^;:]){0,400}?(?:aplicare(?:a)?|aprobarea)\s+(?:a\s+)?(?:(?:unor\s+)?(?:prevederi(?:lor)?|dispozi[țţ]ii(?:lor)?)\s+(?:ale\s+)?)?$`,
  'iu',
);

/** Textul dinaintea trimiterii, din aceeași propoziție, arată că ea stă în titlul altui act? */
export function isInsideActTitle(before) {
  return TITLE_CHANGES_RE.test(before) || TITLE_APPLIES_RE.test(before);
}

/**
 * Clasifică contextul juridic al unei trimiteri. Întoarce `'active'` sau motivul excluderii non-normative:
 * `'portal_note' | 'repeal_clause' | 'redirect_clause' | 'amendment_clause' | 'historical_ack'`.
 */
export function classifyContext(sentenceText, unitText, sourceAct, targetAct, actIndex) {
  if (PORTAL_NOTE_RE.test(sentenceText)) return 'portal_note';
  if (REDIRECT_CLAUSE_RE.test(sentenceText)) return 'redirect_clause';
  if (REPEAL_CLAUSE_RE.test(sentenceText)) {
    // Dacă propoziția zice „se abrogă ...” (sau articolul începe cu „La data intrării în vigoare se abrogă:”)
    return 'repeal_clause';
  }
  // Uneori clauza de abrogare e o enumerare pe mai multe rânduri: „La data intrării în vigoare se abrogă:\na) Legea nr. 416/2001;” sau „8. art. 16...”
  if (unitText && /(?:La\s+data\s+intr[ăa]rii\s+[îi]n\s+vigoare[^:\n]{0,160})?se\s+abrog[ăa]\s*:/imu.test(unitText.slice(0, 900))) {
    if (
      actIndex.repealsAct(sourceAct, targetAct) ||
      /^\s*(?:[a-z](?:\^\d+)?\)|\d{1,3}(?:\^\d+)?[.)])\s+(?:Legea|Ordonan|Hot[ăa]r|Decret|art\.|articolul|alin\.|lit\.)/iu.test(sentenceText)
    ) {
      return 'repeal_clause';
    }
  }
  // Mandat legislativ unic de armonizare multi-linie („Guvernul va modifica sau va propune modificarea următoarelor acte:\n l) HG 210/1997”)
  if (unitText && /(?:va\s+modifica\s+sau\s+va\s+propune\s+modificarea|se\s+vor\s+modifica\s+[îi]n\s+termen\s+de)[^:\n]{0,120}:/iu.test(unitText.slice(0, 600))) {
    return 'historical_ack';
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

  const contextOf = (sent, at, targetAct) => {
    const ctx = classifyContext(sent.text, text, sourceAct, targetAct, actIndex);
    return ctx === 'active' && isInsideActTitle(text.slice(sent.start, at)) ? 'title_mention' : ctx;
  };

  const rawRefs = findRefs(text);
  const mentions = findActMentions(text, actIndex);
  const usedMentionIdx = new Set();
  const out = [];

  // 1. Grupăm trimiterile la articole/anexe unite prin liste („art. 47, 52 și 54 din Legea nr. 227/2015”)
  const tails = new Array(rawRefs.length).fill(null);
  const consumedAsAnnexTail = new Set();
  let groupStart = 0;
  for (let i = 0; i < rawRefs.length; i++) {
    const last = i === rawRefs.length - 1 || !LIST_GAP.test(text.slice(rawRefs[i].end, rawRefs[i + 1].start));
    if (!last) continue;
    const gap = sticky(TAIL_GAP, text, rawRefs[i].end);
    const at = gap.index + gap[0].length;
    const hasLinkWord = /(?:din|al|ale|a|la|de\s+la|prev[ăa]zut(?:[ăa]|e|ele|ul)?\s+(?:de|în|la)|ale\s+prevederilor|ai)\s+$/iu.test(gap[0]);
    const hasStrictAnnexLink = /(?:^|\s)(?:din|al|ale|a|de\s+la)\s+$/iu.test(gap[0]) && !/prev[ăa]zut/iu.test(gap[0]);

    let tail = null;
    const mIdx = mentions.findIndex((x) => x.start === at);
    let mAx;
    if (mIdx >= 0) {
      tail = { type: 'mention', idx: mIdx, mention: mentions[mIdx] };
    } else if (hasStrictAnnexLink && (mAx = sticky(ANNEX_TAIL_RE, text, at))) {
      const axNum = mAx[1] ? mAx[1].toLowerCase() : null;
      const axEnd = mAx.index + mAx[0].length;
      tail = { type: 'self_annex', annexId: axNum ? `anexa-${axNum}` : 'anexa', end: axEnd };
      for (let k = i + 1; k < rawRefs.length; k++) {
        if (rawRefs[k].kind === 'anexa' && rawRefs[k].start >= at && rawRefs[k].end <= axEnd) {
          consumedAsAnnexTail.add(k);
        }
      }
    } else if (hasLinkWord && sticky(SELF_TAIL_RE, text, at)) {
      tail = { type: 'self' };
    } else if (hasLinkWord && sticky(SAME_ACT_TAIL_RE, text, at)) {
      tail = { type: 'same_act' };
    } else if (hasLinkWord && sticky(GENERIC_TAIL_RE, text, at)) {
      tail = { type: 'generic' };
    }
    for (let j = groupStart; j <= i; j++) tails[j] = tail;
    groupStart = i + 1;
  }

  // Detectăm cazurile de tip „art. 25 alin. (1) și (3) lit. l)” unde `citari.ts` face produs cartezian
  // între lista de alineate și litera atașată doar ultimului alineat.
  const expandIdsForRef = (r, rawSpan) => {
    const ids = refIds(r);
    const hasMultiAlinAndSub =
      r.paths.length >= 2 &&
      /alin(?:eat(?:ul|ele|ului|elor)?)?\.?\s*\(\d+(?:\^\d+)?\)\s*(?:,|și|şi|sau)\s*\(\d+(?:\^\d+)?\)[^a-z]*lit/iu.test(rawSpan);
    if (!hasMultiAlinAndSub) return ids;
    // Păstrăm neschimbat ultimul alineat cu litera lui; pentru alineatele anterioare păstrăm doar alineatul
    const alins = [...new Set(r.paths.map((p) => p[0]).filter((x) => x?.startsWith('alin-')))];
    if (alins.length < 2) return ids;
    const lastAlin = alins[alins.length - 1];
    const top = topId(r);
    const outIds = [];
    for (const a of alins.slice(0, -1)) outIds.push(`${top}/${a}`);
    for (const p of r.paths) if (p[0] === lastAlin) outIds.push([top, ...p].join('/'));
    return [...new Set(outIds)];
  };

  // 2. Procesăm fiecare RawRef (trimitere cu cale de unitate)
  for (let i = 0; i < rawRefs.length; i++) {
    if (consumedAsAnnexTail.has(i)) continue;
    const r = rawRefs[i];
    const tail = tails[i];
    const rawSpan = text.slice(r.start, r.end);
    const ids = expandIdsForRef(r, rawSpan);
    const hasRange = /[-–]/.test(rawSpan) && ids.length > 2;
    const sent = sentenceBounds(text, r.start, r.end);

    // Ignorăm liniile care sunt pur și simplu un antet de articol („Articolul 14^20”)
    if (/^(?:Articolul|ARTICOLUL|Art\.|ART\.)\s+(?:\d{1,4}(?:\^\d+[a-z]?)?|[IVXL]+(?:\^\d+)?|unic)\.?\s*$/u.test(sent.text)) {
      continue;
    }

    stats.totalUnitRefs += ids.length;

    if (tail?.type === 'self_annex') {
      if (isInsideAmendmentQuote(text, r.start)) {
        stats.otherUnitRefs += ids.length;
        continue;
      }
      stats.resolvedUnitRefs += ids.length;
      const prefixedIds = ids.map((id) => (id.startsWith('art-') ? `${tail.annexId}/${id}` : id));
      out.push({
        kind: 'internal',
        via: 'explicit_self_annex',
        targetAct: sourceAct,
        unitIds: prefixedIds,
        fromRange: hasRange,
        raw: text.slice(r.start, tail.end),
        refRaw: rawSpan,
        start: r.start,
        end: tail.end,
        sentence: sent.text,
        context: 'active',
        byCodeName: false,
      });
      continue;
    }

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
      const ctx = isSelf ? 'active' : contextOf(sent, r.start, m.act);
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
      const ctx = isSelf ? 'active' : contextOf(sent, r.start, prev.act);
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
    // Dacă propoziția în care stă referința are ORICE mențiune de act extern (înainte SAU după referință) sau e clauză
    // de modificare/abrogare a altui act, nu ghicim că „art. X” e intern! (Prevenim atașarea greșită la actul curent când
    // o paranteză sau enumerare lungă separă `art. X` de `din <Act extern>` la finalul propoziției.)
    const externalInSent = mentions.some(
      (m) => m.start >= sent.start && m.end <= sent.end && !m.isHistoryTail && (!m.act || !actIndex.isSameAct(sourceAct, m.act)),
    );
    if (externalInSent || AMEND_CLAUSE_RE.test(sent.text)) {
      stats.ambiguousUnitRefs += ids.length;
      continue;
    }
    // Dacă trimiterea goală stă într-un element de enumerare (`a)... o) infracțiunea prevăzută la art. 374;`,
    // `h) art. 77 alin. (4) se prorogă...`), verificăm și linia introductivă de deasupra (care se termină în `:`):
    // dacă acea linie numește un act extern (ex. Codul penal, Legea nr. 198/2023), NU ghicim că `art. X` e intern!
    if (/^(?:[a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?\)|\d{1,3}(?:\^\d+)?[.)])\s+/u.test(sent.text)) {
      const beforeText = text.slice(0, sent.start);
      const colonIdx = beforeText.lastIndexOf(':\n');
      if (colonIdx >= 0) {
        const introStart = beforeText.lastIndexOf('\n', colonIdx - 1) + 1;
        const externalInIntro = mentions.some(
          (m) => m.start >= introStart && m.end <= colonIdx + 1 && !m.isHistoryTail && (!m.act || !actIndex.isSameAct(sourceAct, m.act)),
        );
        if (externalInIntro) {
          stats.ambiguousUnitRefs += ids.length;
          continue;
        }
      }
    }
    // Dacă după `anexa nr. N` vine „la ordinul / regulamentul / contractul / metodologie”
    if (r.kind === 'anexa' && /^\s+la\s+(?:ordin|regulament|contract|norm|metodologi|hot[ăa]r|decret|conven|acord|protocol)/iu.test(text.slice(r.end, r.end + 40))) {
      stats.otherUnitRefs += ids.length;
      continue;
    }
    // Dacă linia face parte dintr-o listă de abrogare multi-linie („La data intrării în vigoare se abrogă:\n e) art. 152^1...”)
    const bareCtx = contextOf(sent, r.start, null);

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
      context: bareCtx,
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
    const ctx = contextOf(sent, m.start, m.act);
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
