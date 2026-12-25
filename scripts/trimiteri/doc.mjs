// Reconstruirea structurii curate a unui act din blob-ul doc (faza 1: doar blocks).
//
// De ce nu ne bazăm orb pe `doc.items`:
// 1. Notele portalului („Notă ...” și „(la DD-MM-YYYY, ...)”) sunt amestecate în `blocks`; uneori reproduc
//    articole întregi din alte acte (ex.: Art. VII–VIII în preambulul Codului fiscal, Art. 20–25 în art. 106 Cod civil)
//    sau forme viitoare ale aceluiași articol (ex.: Art. 60 în Legea nr. 500/2002).
// 2. În gen-40, splitter-ul de faza 1 a băgat Art. 7 și 8 din Codul fiscal în `art-6`, Art. 1.000–2.664 din Codul civil
//    în `art-999` (separatorul de mii „1.000”), Art. 370–638 din OUG 57/2019 în `formula` (după „Contrasemnează^13):”
//    dintr-o notă), iar aproape toate anexele (`Anexa nr. 1`) stau în `formula` sau în ultimul articol. Unele texte
//    publicate (ex.: HG 1275/2000) au toate articolele în `preambul`.
// 3. Duplicatele reale de numerotare nu apar ca două `doc.items` cu același `id`: al doilea ajunge în blocurile
//    unității precedente. Reconstruind din textul curățat le vedem exact (fără note, anexe sau citate de modificare).
//
// Toate acestea sunt ale datelor de dinaintea contractului 1.14. De la el, unitățile sunt chiar articolele și anexele actului,
// iar `parseStructured` le ia așa cum sunt; calea veche rămâne neschimbată cât timp biblioteca publicată e una dintre cele vechi.

import { register } from 'node:module';

register('../lib/ts-resolve.mjs', import.meta.url);
const { supNorm, idPart } = await import('../../src/lib/citari-text.ts');
const { romanValue } = await import('../../src/lib/citari.ts');

const SUPC = String.raw`(?:\s*\^\s*\d+|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)`;
const AMEND_START = /^\(la\s+(\d{2}-\d{2}-\d{4})\s*,?/i;
const NOTA_HEAD = /^Not[ăa]\s*(?:\.\.\.|…|:)?\s*$/iu;
const COURT_DECISION_NOTE = /^(?:Decizie\s+de\s+(?:admitere|respingere)|Prin\s+DECIZIA\s+CUR[ȚŢ]II)/iu;
const FOOTNOTE_EDITORIAL =
  /^\*{1,5}\)\s*(?:Republicat|A se vedea|Dispozi[țţ]iile de punere|Modificat|Abrogat|Introdus|Textul|Not[ăa]|Legea nr\.|Ordonan[țţ]a|Hot[ăa]r[âa]rea|Conform|Potrivit)/iu;

const ENACTING_FORMULA =
  /^(?:Parlamentul\s+Rom[âa]niei\s+adopt[ăa]\s+prezenta|Guvernul\s+Rom[âa]niei\s+(?:adopt[ăa]|hot[ăa]r[ăa][șş]te))/iu;
const CLOSING_SIGNATURE =
  /^(?:Aceast[ăa]\s+lege\s+a\s+fost\s+adoptat[ăa]|PRIM-MINISTRU|PRE[ȘŞ]EDINTELE\s+(?:CAMEREI|SENATULUI|ROM[ÂA]NIEI)|Contrasemneaz[ăa]\s*:?\s*$)/iu;

// Note vechi ale portalului (fără „(la DD-MM-YYYY, ...)”): linie de separare „--------” și „... a fost modificată/introdusă/reintrodusă/eliminată de ... MONITORUL OFICIAL”
// Notă: textul legislativ scrie „Monitorul Oficial”; doar notele redacționale ale portalului scriu „MONITORUL OFICIAL” cu majuscule.
const OLD_NOTE_DASH = /^-{4,}\s*$/;
const OLD_AMEND_NOTE =
  /(?:\b(?:a|au)\s+fost\s+(?:modificat|completat|introdus|reintrodus|abrogat|înlocuit|eliminat|rectificat|suspendat|prorogat|renumerotat)[ăaei]?\s+(?:[îi]n\s+aceast[ăa]\s+form[ăa]\s+)?(?:de|prin|ca\s+urmare\s+a)\b|\ba\s+revenit\s+la\s+forma\s+ini[țţ]ial[ăa]\s+prin\b|\bdevine\s+(?:Sec[țţ]iunea|Capitolul|Titlul|Articolul|Alineatul|Punctul|Litera)\b).*MONITORUL\s+OFICIAL/u;

// Antet de articol pe un rând propriu: „Articolul 54”, „Articolul 1.270”, „Articolul 12^1”, „Articolul I”, „Articolul unic”,
// inclusiv „Art. 3. - Text...” și (în texte publicate pe un singur rând) „Articolul 3 Definiții În sensul...”.
const ART_HEAD = new RegExp(
  String.raw`^(?:Articolul|ARTICOLUL|Art\.|ART\.)\s+(?:(unic)|([IVXL]+)(${SUPC})?|(\d{1,3}(?:\.\d{3})+|\d{1,4})(${SUPC})?)(?:\.?\s*[-–—]\s*(.*)|\.)?\s*$`,
  'u',
);
const ART_INLINE_PUBLISHED = new RegExp(
  String.raw`^Articolul\s+(\d{1,3}(?:\.\d{3})+|\d{1,4})(${SUPC})?\s+([\p{Lu}(\d].+)$`,
  'u',
);
const ART_UNIC_HEAD = /^ARTICOL(?:UL)?\s+UNIC(?:\s*\.|\s*[-–—]\s*(.*))?\s*$/iu;

// Antet de anexă pe un rând propriu: „Anexa nr. 1”, „ANEXA 2”, „Anexa nr. 1^1”, „ANEXA” (simplă)
const ANEXA_HEAD = new RegExp(
  String.raw`^Anex[ăa](?:\s+nr\.?)?(?:\s+(\d{1,3}|[IVXL]+)(${SUPC})?)?(?:\s*\*{1,3}\))?\s*(?:[-–—:]\s*(.*))?$`,
  'iu',
);

// Introducere de text citat dintr-un alt act (clauză de modificare/completare într-un act în vigoare)
const AMEND_QUOTE_INTRO =
  /(?:va\s+avea\s+urm[ăa]torul\s+cuprins|vor\s+avea\s+urm[ăa]torul\s+cuprins|cu\s+urm[ăa]torul\s+cuprins|se\s+modific[ăa]\s+[șş]i\s+va\s+avea|se\s+introduc[e]?\s+.*cu\s+urm[ăa]torul\s+cuprins|se\s+modific[ăa](?:\s+[șş]i\s+se\s+completeaz[ăa])?\s+dup[ăa]\s+cum\s+urmeaz[ăa]|se\s+completeaz[ăa]\s+dup[ăa]\s+cum\s+urmeaz[ăa])\s*:\s*$/iu;

// Unitate care conține instrucțiuni de modificare a altui act (ex. „Art. I - Legea nr. X se modifică după cum urmează: 1. La articolul...”)
const AMENDING_UNIT_BODY =
  /(?:se\s+(?:modific[ăa]|completeaz[ăa])(?:\s+[șş]i\s+se\s+completeaz[ăa])?\s+(?:dup[ăa]\s+cum\s+urmeaz[ăa]|astfel)\s*:|(?:^|\n)\s*\d+(?:\^\d+)?\.\s+(?:La\s+articolul|Dup[ăa]\s+articolul|Articolul\s+\d+(?:\^\d+)?\s+.*se\s+(?:modific|abrog|complet|introduc)))/iu;

// Marcaje de sub-unități în interiorul unui articol (inclusiv diacritice românești la litere: lit. ș), lit. ț))
const ALIN_LINE = /^\(\s*(\d{1,3}(?:\^\d+)?)\s*\)(?:\s+(.*)|$)/;
const LIT_LINE = /^([a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?)\)(?:\s+(.*)|$)/u;
const PCT_LINE = /^(\d{1,3}(?:\^\d+)?)[.)]\s+(.*)$/;
const SUB_MARK = /^(?:\(\s*\d{1,3}(?:\^\d+)?\s*\)|[a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?\)|\d{1,3}(?:\^\d+)?[.)])(?:\s|$)/u;

// Text care indică faptul că unitatea (sau sub-unitatea) este abrogată — nu o propoziție care doar pomenește „abrogat”.
const ABROGAT_STUB =
  /^(?:\*{1,3}\s*)?\[?\s*(?:(?:a|au)\s+fost\s+)?(?:abrogat[ăaei]?|eliminat[ăaei]?|suprimat[ăaei]?)(?:\s+(?:prin|de|la|începând)\b[^\n]{0,260})?\s*[.;,]*\s*\]?\s*(?:\*{1,3}\)?)?\s*$/iu;

const parseSup = (s) => {
  if (!s) return 0;
  const m = /\^(\d+)/.exec(supNorm(s));
  return m ? Number(m[1]) : 0;
};

// Rangul unui marcaj în enumerarea lui: n = numărul sau litera, sup = indicele („f^8” → f, 8). ă, â, î, ș, ț stau imediat
// după litera lor de bază, ca în enumerările din legi („s), ș), t), ț), u)”).
const LETTER_BASE = { ă: ['a', 0.3], â: ['a', 0.6], î: ['i', 0.5], ș: ['s', 0.5], ț: ['t', 0.5] };
const NO_MARK = { n: 0, sup: 0 };
const markRank = (mark) => {
  if (/^\d/.test(mark)) return { n: Number(mark.split('^')[0]), sup: parseSup(mark) };
  const [base, plus] = LETTER_BASE[mark[0]] ?? [mark[0], 0];
  return { n: base.charCodeAt(0) + plus, sup: parseSup(mark) };
};
/** `m` vine după `start`: același număr cu indice mai mare („f^4)” → „f^5)”) sau unul dintre următoarele `step` numere. */
const comesAfter = (m, start, step) =>
  start.n > 0 && (m.n === start.n ? m.sup > start.sup : m.n > start.n && m.n <= start.n + step);

/** Curăță spațiile/punctele de suspensie puse de portal la începutul sau sfârșitul unui rând. */
function normalizeLine(raw) {
  return supNorm(
    String(raw ?? '')
      .trim()
      .replace(/^(?:\.{2,}|…)\s*/, '')
      .replace(/\s+([,.;:)])/g, '$1')
      .replace(/\(\s+/g, '(')
      .replace(/\s{2,}/g, ' ')
      .replace(/([;,:.])\s*(?:\.{3,}|…)$/, '$1'),
  );
}

/** Parsează o notă de modificare a portalului: „(la 03-09-2021, Articolul 28 ... a fost abrogat de ... ORDONANȚA nr. 18 din 30 august 2021 ... )”. */
export function parseAmendmentNote(text) {
  const flat = text.replace(/\s+/g, ' ').trim();
  const mDate = /^\(la\s+(\d{2})-(\d{2})-(\d{4})\s*,?\s*(.*)\)\s*$/i.exec(flat);
  if (!mDate) return null;
  const isoDate = `${mDate[3]}-${mDate[2]}-${mDate[1]}`;
  const body = mDate[4].trim();
  let op = 'other';
  if (/a\s+fost\s+abrogat|au\s+fost\s+abrogat/iu.test(body)) op = 'abroga';
  else if (/a\s+fost\s+introdus|au\s+fost\s+introdus|a\s+fost\s+completat|au\s+fost\s+completat/iu.test(body)) op = 'completeaza';
  else if (/a\s+fost\s+modificat|au\s+fost\s+modificat/iu.test(body)) op = 'modifica';
  else if (/a\s+fost\s+suspendat|a\s+fost\s+prorogat/iu.test(body)) op = 'suspenda';
  else if (/a\s+fost\s+rectificat/iu.test(body)) op = 'rectifica';

  const subject = body.split(/\b(?:a|au)\s+fost\b/i)[0] ?? '';
  let subPath = null;
  const mLit = /Liter[aă]\s+([a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?)\)/iu.exec(subject);
  const mAlin = /Alineat(?:ul)?\s+\((\d{1,3}(?:\^\d+)?)\)/iu.exec(subject);
  const mPct = /Punct(?:ul)?\s+(\d{1,3}(?:\^\d+)?)/iu.exec(subject);
  const segs = [];
  if (mAlin) segs.push(`alin-${idPart(mAlin[1])}`);
  if (mLit) segs.push(`lit-${idPart(mLit[1])}`);
  if (mPct && !/din\s+Articolul\s+[IVXL]/i.test(subject)) segs.push(`pct-${idPart(mPct[1])}`);
  if (segs.length) subPath = segs.join('/');

  return { date: isoDate, op, subPath, text: flat };
}

/** Încearcă să recunoască un antet de articol pe un rând. */
export function parseArtHeading(line, allowInlinePublished = false) {
  const s = supNorm(line.trim());
  let m = ART_UNIC_HEAD.exec(s);
  if (m) return { id: 'art-unic', num: 'unic', arabic: null, sup: 0, roman: false, inlineText: (m[1] || '').trim() };
  m = ART_HEAD.exec(s);
  if (!m && allowInlinePublished) {
    const mi = ART_INLINE_PUBLISHED.exec(s);
    if (mi && !/^(?:din|al|ale|a|se\s+(?:modific|abrog|complet|introduc)|prevede|prev[ăa]d)\b/iu.test(mi[3])) {
      const cleanNum = mi[1].replace(/\./g, '');
      const num = `${cleanNum}${mi[2] ? supNorm(mi[2]) : ''}`;
      return { id: `art-${idPart(num)}`, num, arabic: Number(cleanNum), sup: parseSup(mi[2]), roman: false, inlineText: mi[3].trim() };
    }
    return null;
  }
  if (!m) return null;
  if (m[1]) return { id: 'art-unic', num: 'unic', arabic: null, sup: 0, roman: false, inlineText: (m[6] || '').trim() };
  if (m[2]) {
    const num = `${m[2].toLowerCase()}${m[3] ? supNorm(m[3]) : ''}`;
    return { id: `art-${idPart(num)}`, num, arabic: romanValue(m[2]), sup: parseSup(m[3]), roman: true, inlineText: (m[6] || '').trim() };
  }
  if (m[4]) {
    const cleanNum = m[4].replace(/\./g, '');
    const num = `${cleanNum}${m[5] ? supNorm(m[5]) : ''}`;
    return { id: `art-${idPart(num)}`, num, arabic: Number(cleanNum), sup: parseSup(m[5]), roman: false, inlineText: (m[6] || '').trim() };
  }
  return null;
}

/** Încearcă să recunoască un antet de anexă pe un rând. */
function parseAnexaHeading(line) {
  const s = supNorm(line.trim());
  if (s.length > 140) return null;
  const m = ANEXA_HEAD.exec(s);
  if (!m) return null;
  const rest = (m[3] || '').trim();
  if (!m[1] && !rest && !/^Anex[ăa](?:\s*\*{1,3}\))?$/iu.test(s)) return null;
  if (/\b(?:se\s+(?:modific|abrog|înlocui|completeaz)|face\s+parte\s+integrant)/iu.test(s)) return null;
  if (!m[1]) return { id: 'anexa', num: null, label: s };
  const rawNum = m[1];
  const isRoman = /^[IVXL]+$/i.test(rawNum);
  const base = isRoman ? String(romanValue(rawNum.toUpperCase())) : rawNum;
  const num = `${base}${m[2] ? supNorm(m[2]) : ''}`;
  return { id: `anexa-${idPart(num)}`, num, label: s };
}

/** Verifică dacă un bloc de text (deja curățat de note) reprezintă doar un marcaj de abrogare. */
export function isRepealedText(text, hasTitleLine = false) {
  const lines = String(text ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return false;
  const stripMark = (l) =>
    l.replace(/^(?:\(\s*\d{1,3}(?:\^\d+)?\s*\)|[a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?\)|\d{1,3}(?:\^\d+)?[.)])\s*/u, '').trim();
  if (lines.length === 1) return ABROGAT_STUB.test(stripMark(lines[0]));
  if (hasTitleLine && lines.length === 2 && !SUB_MARK.test(lines[0]) && lines[0].length < 220 && !/[.;:]$/.test(lines[0])) {
    return ABROGAT_STUB.test(stripMark(lines[1]));
  }
  // Uneori splitter-ul de faza 1 lipește titlul marginal al articolului următor după „Abrogat.” (ex. Legea 500/2002 art. 47^1)
  if (lines.length === 2 && ABROGAT_STUB.test(stripMark(lines[0])) && !SUB_MARK.test(lines[1]) && lines[1].length < 220 && !/[.;:]$/.test(lines[1])) {
    return true;
  }
  const bodyLines =
    hasTitleLine && !SUB_MARK.test(lines[0]) && lines[0].length < 220 && !/[.;:]$/.test(lines[0]) ? lines.slice(1) : lines;
  return bodyLines.length > 0 && bodyLines.every((l) => SUB_MARK.test(l) && ABROGAT_STUB.test(stripMark(l)));
}

/**
 * Desface punctele/literele/alineatele comprimate pe un singur rând de portal
 * (`...: 1. foo;... 2. bar; ... 3. baz` sau `...: 1. foo; 2. bar;` sau `(1) ... (2) ...`),
 * păstrând liniaritate O(n) (fără cuantificatori imbricați).
 */
function splitInlineEnumerations(line) {
  if (line.length < 30) return [line];
  const hasEllipsisEnum = /(?:[;.:]\s*(?:\.{2,}|…)|\:\s+(?:1(?:\^\d+)?[.)]|a(?:\^\d+)?\))\s+)/.test(line);
  const hasSemiPoints = /;\s*\d{1,3}(?:\^\d+)?[.)]\s+/.test(line);
  const hasInlineAlin = /\s+\(\d{1,3}(?:\^\d+)?\)\s+[\p{Lu}]/u.test(line);
  if (!hasEllipsisEnum && !hasSemiPoints && !hasInlineAlin) return [line];
  let out = line;
  if (hasEllipsisEnum || hasSemiPoints) {
    out = out
      .replace(/(:\s*)(1(?:\^\d+)?[.)]\s+|[a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?\)\s+)/gu, '$1\n$2')
      .replace(/([;.:]\s*(?:\.{3,}|…+))\s+(?=(?:\d{1,3}(?:\^\d+)?[.)]\s+|[a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?\)\s+|\(\d{1,3}(?:\^\d+)?\)\s+))/gu, '$1\n');
  }
  if (hasSemiPoints) {
    out = out.replace(/(;\s*)(?=\d{1,3}(?:\^\d+)?[.)]\s+\S)/g, '$1\n');
  }
  if (hasInlineAlin) {
    out = out.replace(/(?<!\balin)(?<!\bpct)([.:;]\s+)(?=\(\d{1,3}(?:\^\d+)?\)\s+[\p{Lu}])/giu, '$1\n');
  }
  const parts = out
    .split('\n')
    .map((p) => p.trim().replace(/^(?:\.{2,}|…)\s*/, ''))
    .filter(Boolean);
  return parts.length > 1 ? parts : [line];
}

/**
 * Construiește arborele de sub-unități (`alin-*`, `lit-*`, `pct-*`) din liniile curate ale unui articol.
 */
export function parseArticleBody(rawLines) {
  const lines = rawLines.flatMap((l) => splitInlineEnumerations(normalizeLine(l))).filter(Boolean);
  let title = null;
  let bodyStart = 0;
  if (
    lines.length > 1 &&
    !SUB_MARK.test(lines[0]) &&
    lines[0].length < 220 &&
    !/[.;:]$/.test(lines[0]) &&
    !/^Abrogat/iu.test(lines[0])
  ) {
    title = lines[0];
    bodyStart = 1;
  }

  const root = { id: '', lines: [], children: [] };
  let alin = null;
  let lit = null;
  let pct = null;
  const subDuplicates = [];

  function pushChild(parent, node) {
    if (parent.children.some((c) => c.id === node.id)) {
      subDuplicates.push({ parent: parent.id || '(root)', id: node.id, text: node.lines[0] });
    }
    parent.children.push(node);
  }

  for (let i = bodyStart; i < lines.length; i++) {
    const l = lines[i];
    let m;
    if ((m = ALIN_LINE.exec(l))) {
      alin = { id: `alin-${idPart(m[1])}`, kind: 'alin', num: idPart(m[1]), lines: [l], children: [] };
      pushChild(root, alin);
      lit = pct = null;
    } else if ((m = LIT_LINE.exec(l))) {
      const litId = `lit-${m[1].toLowerCase()}`;
      lit = { id: litId, kind: 'lit', num: m[1].toLowerCase(), lines: [l], children: [] };
      // Dacă părintele curent are deja puncte top-level (ex. art. 7 CF sau art. 2 Legea 500/2002: `22. ... a) ... b) ...`),
      // literele stau sub punctul curent (`pct`); altfel sub `alin ?? root`.
      const litParent = pct && (alin ?? root).children.includes(pct) ? pct : (alin ?? root);
      pushChild(litParent, lit);
      if (litParent !== pct) pct = null;
    } else if ((m = PCT_LINE.exec(l))) {
      const container = alin ?? root;
      const containerHasPct = container.children.some((c) => c.kind === 'pct');
      const parentForPct = lit && !containerHasPct ? lit : container;
      pct = { id: `pct-${idPart(m[1])}`, kind: 'pct', num: idPart(m[1]), lines: [l], children: [] };
      pushChild(parentForPct, pct);
      if (parentForPct === container) lit = null;
    } else {
      (lit ?? pct ?? alin ?? root).lines.push(l);
    }
  }

  const flattenNode = (n) => [...n.lines, ...n.children.flatMap(flattenNode)];
  const bodyText = lines.slice(bodyStart).join('\n');
  const repealed = isRepealedText(lines.join('\n'), Boolean(title));
  const isAmendingUnit = AMENDING_UNIT_BODY.test(bodyText);

  // Detectăm eventualele salturi de numerotare la alineate (ex. alin. (3) -> alin. (11) fără stub-uri de abrogare),
  // util pentru diagnosticul de integritate al corpusului (corpus-health).
  const alinNums = [];
  for (const c of root.children) {
    if (c.kind === 'alin' && /^\d+$/.test(c.num)) alinNums.push(Number(c.num));
  }
  const paraGaps = [];
  if (alinNums.length >= 2) {
    const present = new Set(alinNums);
    const maxA = Math.max(...alinNums);
    if (maxA <= 120) {
      for (let k = 1; k < maxA; k++) {
        if (!present.has(k)) paraGaps.push(k);
      }
    }
  }

  return { title, text: bodyText, fullText: lines.join('\n'), root, repealed, isAmendingUnit, subDuplicates, paraGaps, flattenNode };
}

/**
 * Caută o cale de sub-unitate (ex. `['alin-3', 'lit-b']`) în arborele unui articol.
 */
export function lookupSubPath(parsedArt, path) {
  if (!path || !path.length) {
    return { status: parsedArt.repealed ? 'repealed' : 'ok', text: parsedArt.fullText };
  }
  const { root, flattenNode } = parsedArt;

  function findAll(node, seg) {
    const res = [];
    for (const c of node.children) {
      if (c.id === seg) res.push(c);
      else res.push(...findAll(c, seg));
    }
    return res;
  }

  let cur = [root];
  let idx = 0;
  const hasAnyAlin = root.children.some((c) => c.kind === 'alin');
  const hasExplicitAlin1 = root.children.some((c) => c.id === 'alin-1');
  // Articol cu prim alineat nenumerotat (ex. Legea 504/2002 art. 1: pct. 1..45 înainte de `(2)` sau fără `(1)`)
  if (path[0] === 'alin-1' && !hasExplicitAlin1) {
    if (parsedArt.repealed) return { status: 'repealed', text: parsedArt.fullText };
    const hasUnnumberedFirstPara =
      !hasAnyAlin || root.lines.length > 0 || root.children.some((c) => c.kind !== 'alin');
    if (hasUnnumberedFirstPara && parsedArt.text.trim().length > 0) idx = 1;
  } else if (/^alin-(\d+)$/.test(path[0]) && !hasAnyAlin) {
    // Legi pre-2000 cu alineate nenumerotate (ex. Legea 114/1996 art. 53: „alin. 2 lit. a)” fără `(2)` în text).
    if (parsedArt.repealed) return { status: 'repealed', text: parsedArt.fullText };
    const n = Number(path[0].slice(5));
    const paraCount = root.lines.length + (root.children.length > 0 ? 1 : 0);
    if (path.length === 1) {
      if (paraCount >= n) return { status: 'ok', text: parsedArt.fullText };
    } else {
      // Dacă există sub-unități (`lit-*` / `pct-*`) direct sub root, verificăm calea restului direct sub root!
      idx = 1;
    }
  }

  for (let i = idx; i < path.length; i++) {
    const seg = path[i];
    const direct = cur.flatMap((n) => n.children.filter((c) => c.id === seg));
    // Căutăm oriunde sub nodul curent (nu doar copii direcți) dacă un nivel intermediar lipsește (ex. `art-7/lit-a` sau `alin-1/pct-26`).
    const found = direct.length ? direct : !seg.startsWith('alin-') ? cur.flatMap((n) => findAll(n, seg)) : [];
    if (!found.length) {
      if (parsedArt.repealed) return { status: 'repealed', text: parsedArt.fullText, parentRepealed: true };
      if (i > idx && cur.every((n) => n !== root && isRepealedText(flattenNode(n).join('\n'), false))) {
        return { status: 'repealed', text: flattenNode(cur[0]).join('\n'), parentRepealed: true };
      }
      return { status: parsedArt.noteMarks?.has(seg) ? 'ambiguous' : 'missing' };
    }
    if (found.length > 1 && i === path.length - 1) {
      if (found.every((n) => isRepealedText(flattenNode(n).join('\n'), false))) {
        return { status: 'repealed', text: flattenNode(found[0]).join('\n') };
      }
      return { status: 'ambiguous' };
    }
    cur = found;
  }

  const targetText = flattenNode(cur[0]).join('\n');
  const rep = parsedArt.repealed || isRepealedText(targetText, false);
  return { status: rep ? 'repealed' : 'ok', text: targetText };
}

/**
 * Nota portalului, când vine ca bloc al ei (și tabelul din ea), nu e textul actului: articolele pe care le citează sunt ale
 * altei legi. Notele de modificare (`amend`) se citesc: ele spun cine și când a schimbat articolul.
 */
const isNote = (b) => (b.t === 'note' || Boolean(b.note)) && !b.amend;

const tidyLine = (raw) => String(raw).trim().replace(/\s+([,.;:])/g, '$1').replace(/\s{2,}/g, ' ');
const blockLines = (b) =>
  b.t === 'table' && Array.isArray(b.rows)
    ? b.rows.map((row) => row.map((c) => String(c ?? '').trim()).filter(Boolean).join(' | '))
    : String(b.text ?? '').replace(/\r/g, '').split('\n');

/**
 * `glued`: un paragraf lung la începutul căruia e lipită o notă a portalului, fără să se știe unde se termină. Nu dovedește
 * nimic: nu-l citim, iar o prevedere pe care n-o găsim într-un act cu așa ceva poate fi chiar acolo (checkUnitPath).
 */
const hasGlued = (docUnits) => docUnits.some(({ unit }) => (unit.blocks ?? []).some((b) => b.glued));

const newArticle = (ah, label, itemId, section) => ({
  id: ah.id,
  label,
  num: ah.num,
  roman: ah.roman,
  arabic: ah.arabic,
  sup: ah.sup,
  lines: ah.inlineText ? [ah.inlineText] : [],
  notes: [],
  noteMarks: new Set(),
  sourceItemId: itemId,
  section,
});

/** Un titlu care își numerotează articolele din nou, ca o singură unitate; `partea-1/pct-2` e un punct (Codul internațional 1996). */
const PART_ID = /^partea-\d+$/;

/**
 * Cititorul datelor cu contractul 1.14 sau mai nou (docs/acte/contract.md §4). Acolo `art-<n>` e mereu un articol al
 * actului, articolele citate din alte legi sunt text al articolului care le dă, notele portalului sunt blocuri separate, iar
 * articolele unei anexe sunt text al anexei. Nu mai ghicim deci unde începe un articol: ghicitul de mai jos, făcut pentru
 * datele vechi, pierdea 57 din cele 115 articole ale Legii 196/2016 și aproape toată Legea 247/2005.
 */
function parseStructured(doc, docUnits) {
  const preambleLines = [];
  const mainUnits = [];
  const annexes = [];
  // Articolele numite în interiorul altora: citate dintr-o altă lege, sau ale unui articol cu numerotarea lui (OUG 80/2010, art. II).
  const inner = new Set();
  // Numerele articolelor din titlurile care își reiau numerotarea (`partea-<n>`: Legea nr. 161/2003, Cartea II).
  const restarted = new Set();

  /** Rândurile actului dintr-o unitate, pe rând, la `onLine`; notele de modificare la `onNote`, marcajele din note la `onMark`. */
  function readBlocks(blocks, { onLine, onNote, onMark }) {
    let amend = null;
    const closeAmend = () => {
      const note = amend && parseAmendmentNote(amend.join(' '));
      if (note) onNote(note);
      amend = null;
    };
    for (const b of blocks ?? []) {
      if (b.t === 'missing' || b.glued) continue;
      const lines = blockLines(b).map(tidyLine).filter(Boolean);
      if (isNote(b)) {
        closeAmend();
        // Dacă o prevedere „lipsește” din articol, dar marcajul ei e în notă, nu putem spune că nu există (lookupSubPath).
        for (const l of lines.map(normalizeLine)) {
          const m = ALIN_LINE.exec(l) ?? LIT_LINE.exec(l) ?? PCT_LINE.exec(l);
          if (m) onMark(`${l[0] === '(' ? 'alin' : /^\d/.test(l) ? 'pct' : 'lit'}-${idPart(m[1])}`);
        }
        continue;
      }
      for (const raw of lines) {
        if (amend) {
          if (SUB_MARK.test(raw) || amend.length >= 6) closeAmend();
          else {
            amend.push(raw);
            if (/\)\.?\s*$/.test(raw)) closeAmend();
            continue;
          }
        }
        if (AMEND_START.test(raw)) {
          amend = [raw];
          if (/\)\.?\s*$/.test(raw)) closeAmend();
          continue;
        }
        if (OLD_NOTE_DASH.test(raw)) continue;
        if (OLD_AMEND_NOTE.test(raw) && !/^(?:a|au)\s+fost\s+abrogat/iu.test(raw)) {
          onNote({ date: null, op: /abrogat/iu.test(raw) ? 'abroga' : 'modifica', subPath: null, text: raw });
          continue;
        }
        const line = normalizeLine(raw);
        if (line && !FOOTNOTE_EDITORIAL.test(line)) onLine(line);
      }
    }
    closeAmend();
  }

  /**
   * Un articol, o anexă sau formula finală. Un antet de anexă pe rândul lui deschide o anexă oriunde: unele stau în mijlocul
   * actului, după ultimul articol al unui titlu (Codul fiscal, după art. 46), iar altele după semnături.
   */
  function readUnit(id, u) {
    const label = u.label || id;
    let annex = null;
    let art = null;
    const openAnnex = (axId, num, axLabel) => {
      annex = { id: axId, num, label: axLabel, lines: [], units: [], notes: [], sourceItemId: id, link: axId === id && Boolean(u.annex_links?.length) };
      annexes.push(annex);
      art = null;
    };
    // Articolele din formulă le continuă pe cele ale actului; cele dintr-o parte încep din nou de la 1.
    const last = id === 'formula' ? mainUnits.at(-1) : null;
    const loose = id === 'formula' || PART_ID.test(id);
    if (id.startsWith('art-')) {
      const digits = /^art-(\d+)/.exec(id);
      const ah = parseArtHeading(label) ?? { id, num: id.slice(4), arabic: digits ? Number(digits[1]) : null, sup: parseSup(id), roman: false };
      art = newArticle({ ...ah, inlineText: '' }, label, id, 'body');
      mainUnits.push(art);
    } else if (!loose) openAnnex(id, /^anexa-(.+)$/.exec(id)?.[1] ?? null, label);

    readBlocks(u.blocks, {
      onLine: (line) => {
        const anh = parseAnexaHeading(line);
        if (anh) {
          // Titlul repetat al anexei („Anexa nr. 2”, apoi „ANEXA 2”) nu deschide încă una.
          if (anh.id !== annex?.id || annex.lines.length || annex.units.length) openAnnex(anh.id, anh.num, anh.label);
          return;
        }
        if (annex) {
          // Textul articolului stă uneori pe rândul antetului („Articolul 3 Definiții În sensul...”): îl credem doar la rând.
          const inline = parseArtHeading(line, true);
          const ah = parseArtHeading(line) ?? (inline && inline.arabic === (annex.units.at(-1)?.arabic ?? 0) + 1 ? inline : null);
          if (ah) {
            art = { ...newArticle(ah, ah === inline ? `Articolul ${ah.num}` : line, id, 'annex'), localId: ah.id, id: `${annex.id}/${ah.id}`, annexId: annex.id };
            annex.units.push(art);
            return;
          }
        } else if (loose) {
          // „… fișa postului nu se contrasemnează.” a fost luat drept semnături (OUG 121/2023): articolele de după sunt ale actului.
          // Și ale unei părți sunt text; ale ei sunt cele la rând, iar celelalte sunt citate din legile pe care le schimbă. La cele
          // romane ajunge să crească: citatele au cifre arabe. Antetul poate avea o notă de subsol („Articolul VI*)”, Legea 363/2007).
          const ah = parseArtHeading(line.replace(/\s*\*+\)$/, ''));
          const prev = art ?? last;
          const after = (n) => ah.arabic === n + 1 || (ah.roman && id !== 'formula' && ah.arabic > n);
          const next = prev ? ah?.roman === prev.roman && (after(prev.arabic) || (ah.arabic === prev.arabic && ah.sup > prev.sup)) : id !== 'formula' && ah?.arabic === 1;
          if (next) {
            art = newArticle(ah, line, id, 'body');
            mainUnits.push(art);
            if (id !== 'formula') restarted.add(ah.id);
            return;
          }
        }
        if (!annex) {
          const ah = parseArtHeading(line);
          if (ah) inner.add(ah.id);
        }
        (art ?? annex)?.lines.push(line);
      },
      onNote: (n) => (art ?? annex)?.notes.push(n),
      onMark: (m) => art?.noteMarks.add(m),
    });
  }

  let k = 0;
  for (const it of doc.items) {
    if (it.k !== 'u') continue; // titluri de capitole și notele dintre articole
    const { unit: u } = docUnits[k++];
    if (/^(?:art-|anexa|formula$)/.test(it.id) || PART_ID.test(it.id)) readUnit(it.id, u);
    else readBlocks(u.blocks, { onLine: (l) => preambleLines.push(l), onNote: () => {}, onMark: () => {} });
  }

  const low = (roman) => mainUnits.filter((u) => u.roman === roman && u.arabic >= 1 && u.arabic <= 10).length;
  const first = mainUnits.find((u) => u.arabic === 1 || u.id === 'art-unic');
  const prefersRoman = Boolean(first?.roman) && low(true) >= 2;
  return indexDocument({ preambleLines, mainUnits, annexes, prefersRoman, prefersArabic: !prefersRoman && low(false) >= 2, completeness: doc.completeness, structured: true, inner, restarted, glued: hasGlued(docUnits) });
}

/**
 * Reconstruiește un document curat din `doc` și lista de unități (`store.units(doc)`).
 */
export function parseDocument(doc, docUnits) {
  if (docUnits.structured && doc.items.some((it) => it.k === 'u' && /^(?:art-|anexa)/.test(it.id))) return parseStructured(doc, docUnits);

  const unitByIdx = new Map();
  let uIdx = 0;
  for (const it of doc.items) {
    if (it.k === 'u') unitByIdx.set(it, docUnits[uIdx++]);
  }

  // Pas 1: liniarizăm toate elementele în evenimente: heading / unit_label / line
  const events = [];
  for (const it of doc.items) {
    if (it.k === 'h') {
      events.push({ type: 'heading', level: it.level, label: it.label || '', title: it.title || '' });
      continue;
    }
    if (it.k !== 'u') continue;
    const entry = unitByIdx.get(it);
    const u = entry.unit;
    const itemId = it.id;
    const label = u.label || '';
    const rawBlocks = u.blocks || [];

    if (itemId.startsWith('art-') || itemId.startsWith('anexa')) {
      const firstLine = (rawBlocks[0]?.text || '').split('\n')[0]?.trim() || '';
      const isSplitNota =
        itemId.startsWith('art-') &&
        (/^(?:(?:[șş]i\s+(?:\d+|[IVXL]+)|[-–]\s*(?:\d+|[IVXL]+)|,\s*(?:II|III|IV|V|VI|VII|VIII|IX|X|[0-9]+|Capitolul|Titlul|Sec[țţ]iunea)[^\n]{0,60}|(?:alin\.|lit\.|pct\.)[^\n]{0,60})\s+)?din\s+(?:LEGEA|ORDONAN[ȚŢ]A|HOT[ĂA]R[ÂA]REA|DECRETUL|ORDINUL|O\.?U\.?G\.?|O\.?G\.?|H\.?G\.?)\b/iu.test(
          firstLine,
        ) ||
          /^(?:Alin\.?|Alineatul|Lit\.?|Litera|Pct\.?|Punctul)\s+[^\n]{0,40}\bal\s+(?:art\.?|articolului)\s+[IVXL\d]+[^\n]{0,80}\bdin\s+(?:LEGEA|ORDONAN[ȚŢ]A|HOT[ĂA]R[ÂA]REA)\b[^\n]{0,160}prev(?:ede|[ăa]d)\s*:/iu.test(
            firstLine,
          ));
      if (isSplitNota) {
        events.push({ type: 'line', text: 'Notă ...', itemId, isTopItem: false });
        events.push({ type: 'line', text: `${label} ${firstLine}`, itemId, isTopItem: false });
      } else {
        const firstIsLabel = label && supNorm(firstLine).toLowerCase() === supNorm(label).toLowerCase();
        if (label && !firstIsLabel) {
          events.push({ type: 'unit_label', text: label, itemId, isTopItem: true });
        }
      }
    }

    for (const b of rawBlocks) {
      if (b.t === 'missing' || isNote(b) || b.glued) continue;
      if (b.t === 'table' && Array.isArray(b.rows)) {
        for (const row of b.rows) {
          const line = row.map((c) => String(c ?? '').trim()).filter(Boolean).join(' | ');
          if (line) events.push({ type: 'line', text: line, itemId, isTopItem: false });
        }
        continue;
      }
      const txt = String(b.text ?? '').replace(/\r/g, '');
      for (const rawLine of txt.split('\n')) {
        const trimmed = rawLine.trim().replace(/\s+([,.;:])/g, '$1').replace(/\s{2,}/g, ' ');
        if (!trimmed) continue;
        // Uneori o notă „Decizie de respingere: HP nr. 254/2025 ... 2025. 16. structurile...” are lipit un punct la final!
        if (COURT_DECISION_NOTE.test(trimmed)) {
          const mGlued = /^(Decizie\s+de\s+respingere:[^.]+\.\s+)(\d{1,3}(?:\^\d+)?\.\s+.+)$/iu.exec(trimmed);
          if (mGlued) {
            events.push({ type: 'line', text: mGlued[1].trim(), itemId, isTopItem: false });
            events.push({ type: 'line', text: mGlued[2].trim(), itemId, isTopItem: false, fromPortalEllipsis: true });
            continue;
          }
        }
        // Portalul lipește uneori următorul punct al articolului la coada unei note cu `. ... N. ` (ex. OUG 98/2006 art. 2)
        const mTailPct = /^([\s\S]+?\.\s*\.{3,})\s+(\d{1,3}(?:\^\d+)?\.\s+[\s\S]+)$/u.exec(trimmed);
        if (mTailPct && !/^\d{1,3}(?:\^\d+)?\.\s+/.test(trimmed)) {
          events.push({ type: 'line', text: mTailPct[1].trim(), itemId, isTopItem: false });
          events.push({ type: 'line', text: mTailPct[2].trim(), itemId, isTopItem: false, fromPortalEllipsis: true });
          continue;
        }
        events.push({ type: 'line', text: trimmed, itemId, isTopItem: false });
      }
    }
  }

  // Detectăm dacă tot actul e într-un singur `preambul` publicat (ex. og-2-2018, hg-1275-2000), unde articolele
  // pot avea textul pe același rând („Articolul 3 Definiții În sensul...”).
  const isSinglePreambulPublished = doc.items.filter((it) => it.k === 'u').length === 1;

  // Pas 2: detectăm numerotarea predominantă a corpului (arabic vs roman)
  // Atenție: într-o lege omnibus de modificare (Art. I, II, III...), articolele romane apar ca top-level items la început!
  let arabicSeqCount = 0;
  let romanSeqCount = 0;
  let firstArtIsRoman = false;
  let sawFirstArt = false;
  for (const ev of events) {
    if (ev.type === 'heading') continue;
    const ah = parseArtHeading(ev.text, isSinglePreambulPublished);
    if (!ah) continue;
    if (!sawFirstArt && (ah.arabic === 1 || ah.id === 'art-unic')) {
      sawFirstArt = true;
      firstArtIsRoman = ah.roman;
    }
    if (!ah.roman && ah.arabic >= 1 && ah.arabic <= 10) arabicSeqCount++;
    if (ah.roman && ah.arabic >= 1 && ah.arabic <= 10) romanSeqCount++;
  }
  const prefersRoman = firstArtIsRoman && romanSeqCount >= 2;
  const prefersArabic = !prefersRoman && arabicSeqCount >= 2;

  // Pas 3: parcurgem fluxul, eliminând notele `(la ...)` și `Notă ...`, și separând preambul / corp / anexe.
  const preambleLines = [];
  const mainUnits = [];
  const annexes = [];

  let mode = 'preamble'; // 'preamble' | 'body' | 'signature' | 'annex'
  let curUnit = null;
  let curAnnex = null;
  let lastMainArabic = 0;
  let lastMainSup = 0;
  let lastMainRoman = 0;
  let lastMainRomanSup = 0;
  let lastAlin = NO_MARK;
  let lastLit = NO_MARK;
  let lastPct = NO_MARK;
  let prevNonEmptyLine = '';

  let inAmend = false;
  let amendBuf = [];
  let inNota = false;
  let notaQuoting = false;
  let notaQuotedArt = false;
  let notaIsCourtDecision = false;
  let notaStart = { alin: NO_MARK, lit: NO_MARK, pct: NO_MARK };
  let notaLastQuotedAlin = 0;
  let notaLastQuotedLit = 0;
  let notaLastQuotedPct = 0;
  let notaQuotedBodyLines = 0;
  let notaLines = 0;
  let notaItemId = null;

  function resetNota() {
    inNota = false;
    notaQuoting = false;
    notaQuotedArt = false;
    notaIsCourtDecision = false;
    notaLastQuotedAlin = 0;
    notaLastQuotedLit = 0;
    notaLastQuotedPct = 0;
    notaQuotedBodyLines = 0;
  }

  let inQuotedAmendBlock = false;
  let quotedAmendInRoman = false; // true când suntem într-un Art. I/II/III care modifică un alt act

  const pushNote = (parsed) => {
    if (!parsed) return;
    if (curUnit) curUnit.notes.push(parsed);
    else if (curAnnex) curAnnex.notes.push(parsed);
  };

  // Marcajele sărite ca text citat într-o notă: dacă o prevedere „lipsește” din articol, dar marcajul ei e aici, nu putem
  // spune că nu există (lookupSubPath întoarce 'ambiguous').
  const noteMark = (id) => curUnit?.noteMarks.add(id);

  function flushAmend() {
    if (!amendBuf.length) return;
    const rawAmend = amendBuf.join(' ');
    pushNote(parseAmendmentNote(rawAmend));
    amendBuf = [];
    inAmend = false;
    // O notă de modificare „(la DD-MM-YYYY, ...)” închide o „Notă ...” inline (fără articol reprodus),
    // sau chiar una cu articol reprodus DACĂ nota nominalizează explicit articolul gazdă (`curUnit.num`).
    if (inNota && mode !== 'preamble') {
      const mentionsHostArt =
        curUnit?.num &&
        new RegExp(`Art(?:icolul|\\.)\\s+${String(curUnit.num).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d^])`, 'iu').test(rawAmend);
      if (!notaQuotedArt || mentionsHostArt) {
        resetNota();
      }
    }
  }

  function advanceArabic(ah) {
    if (ah.arabic == null) return;
    if (ah.arabic > lastMainArabic || (ah.arabic === lastMainArabic && ah.sup > lastMainSup)) {
      lastMainArabic = ah.arabic;
      lastMainSup = ah.sup;
    }
  }
  function advanceRoman(ah) {
    if (ah.arabic == null) return;
    if (ah.arabic > lastMainRoman || (ah.arabic === lastMainRoman && ah.sup > lastMainRomanSup)) {
      lastMainRoman = ah.arabic;
      lastMainRomanSup = ah.sup;
    }
  }
  const isStrictlyAheadArabic = (ah) =>
    !ah.roman &&
    ah.arabic != null &&
    ((ah.arabic > lastMainArabic && ah.arabic <= lastMainArabic + 5) ||
      (ah.arabic === lastMainArabic && ah.sup > lastMainSup));
  const isStrictlyAheadRoman = (ah) =>
    ah.roman &&
    ah.arabic != null &&
    ((ah.arabic > lastMainRoman && ah.arabic <= lastMainRoman + 3) ||
      (ah.arabic === lastMainRoman && ah.sup > lastMainRomanSup));

  function startMainArticle(ah, rawLabel, itemId) {
    mode = 'body';
    curAnnex = null;
    inQuotedAmendBlock = false;
    quotedAmendInRoman = false;
    if (!ah.roman) advanceArabic(ah);
    else advanceRoman(ah);
    lastAlin = lastLit = lastPct = NO_MARK;
    const u = {
      id: ah.id,
      label: rawLabel,
      num: ah.num,
      roman: ah.roman,
      arabic: ah.arabic,
      sup: ah.sup,
      lines: ah.inlineText ? [ah.inlineText] : [],
      notes: [],
      noteMarks: new Set(),
      sourceItemId: itemId,
      section: 'body',
    };
    mainUnits.push(u);
    curUnit = u;
  }

  function startAnnex(anh, itemId) {
    mode = 'annex';
    inQuotedAmendBlock = false;
    quotedAmendInRoman = false;
    const ax = {
      id: anh.id,
      num: anh.num,
      label: anh.label,
      lines: [],
      units: [],
      notes: [],
      sourceItemId: itemId,
    };
    annexes.push(ax);
    curAnnex = ax;
    curUnit = null;
    lastAlin = lastLit = lastPct = NO_MARK;
  }

  function startAnnexArticle(ah, rawLabel, itemId) {
    lastAlin = lastLit = lastPct = NO_MARK;
    const u = {
      id: `${curAnnex.id}/${ah.id}`,
      localId: ah.id,
      label: rawLabel,
      num: ah.num,
      roman: ah.roman,
      arabic: ah.arabic,
      sup: ah.sup,
      lines: ah.inlineText ? [ah.inlineText] : [],
      notes: [],
      noteMarks: new Set(),
      sourceItemId: itemId,
      section: 'annex',
      annexId: curAnnex.id,
    };
    curAnnex.units.push(u);
    curUnit = u;
  }

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];

    if (ev.type === 'heading') {
      if (inAmend) flushAmend();
      if (inNota && (!notaQuotedArt || mode === 'preamble')) {
        resetNota();
      }
      if (mode === 'annex' && /^(?:Titlul|Cartea|Partea)\b/iu.test(ev.label)) {
        mode = 'body';
        curAnnex = null;
        curUnit = null;
      }
      if (!quotedAmendInRoman) inQuotedAmendBlock = false;
      continue;
    }

    const rawLine = ev.text;
    if (rawLine === '...' || rawLine === '…' || rawLine === '... ...') continue;

    // 3a. Note de modificare ale portalului: „(la DD-MM-YYYY, ... )” + notele vechi fără paranteze
    if (inAmend) {
      // Dacă o notă „(la ...)” a rămas fără `)` (ex. Codul fiscal art. 25 blk 57), închidem imediat la următorul marcaj/articol!
      if (SUB_MARK.test(rawLine) || parseArtHeading(rawLine, isSinglePreambulPublished) || amendBuf.length >= 6) {
        flushAmend();
        // Fall through to process rawLine normally!
      } else {
        amendBuf.push(rawLine);
        if (rawLine === ')' || (/\)\.?\s*$/.test(rawLine) && !SUB_MARK.test(rawLine))) flushAmend();
        continue;
      }
    }
    if (AMEND_START.test(rawLine)) {
      amendBuf = [rawLine];
      if (/\)\.?\s*$/.test(rawLine)) flushAmend();
      else inAmend = true;
      continue;
    }
    if (OLD_NOTE_DASH.test(rawLine)) continue;
    // Nu filtrăm linii care sunt singurul text de abrogare al unui articol („a fost abrogat de pct. 10... MONITORUL OFICIAL” în Legea 35/1994 art. 5)
    if (OLD_AMEND_NOTE.test(rawLine) && !/^(?:a|au)\s+fost\s+abrogat/iu.test(rawLine)) {
      pushNote({ date: null, op: /abrogat/iu.test(rawLine) ? 'abroga' : 'modifica', subPath: null, text: rawLine });
      continue;
    }

    const line = normalizeLine(rawLine);
    if (!line) continue;

    // Un nou top-level `unit_label` dintr-un alt itemId închide o notă inline — CU EXCEPȚIA:
    //  1) articolelor din preambul reproduse înainte de art. 1;
    //  2) unui `Articolul unic` sau articol reprodus imediat după o linie terminată în `:` (ex. `Reproducem prevederile art. unic...:`)
    //     când corpul actului are deja articole numerotate (ex. Legea 153/2017 art. 38 → art-unic).
    if (ev.isTopItem && ev.itemId !== notaItemId) {
      const ahTop = parseArtHeading(line);
      if (inNota) {
        const preambleNonStart =
          mode === 'preamble' &&
          ahTop &&
          ((prefersArabic && (ahTop.roman || (ahTop.arabic != null && ahTop.arabic > 1))) ||
            (!prefersArabic && ahTop.arabic != null && ahTop.arabic > 1));
        const bodyReproducedArt =
          mode === 'body' &&
          ahTop &&
          ((ahTop.id === 'art-unic' && (lastMainArabic >= 1 || lastMainRoman >= 1)) ||
            // „Reproducem mai jos prevederile art. I-VII din OUG nr. 87/2025” (OUG nr. 95/2021 art. 7): un articol roman
            // dintr-o notă, într-un act numerotat cu cifre arabe, nu e al actului.
            (notaQuoting && prefersArabic && ahTop.roman) ||
            (notaQuoting &&
              /:\s*$/.test(prevNonEmptyLine) &&
              !(lastMainArabic > 0 && isStrictlyAheadArabic(ahTop)) &&
              !(lastMainRoman > 0 && isStrictlyAheadRoman(ahTop))));
        if (!preambleNonStart && !bodyReproducedArt) {
          resetNota();
        }
      }
      if (inQuotedAmendBlock) {
        if (!quotedAmendInRoman || ahTop?.roman) {
          inQuotedAmendBlock = false;
          quotedAmendInRoman = false;
        }
      }
    }

    // 3b. Început de „Notă ...” a portalului
    if (NOTA_HEAD.test(line)) {
      resetNota();
      inNota = true;
      notaStart = { alin: lastAlin, lit: lastLit, pct: lastPct };
      notaLines = 0;
      notaItemId = ev.itemId;
      continue;
    }

    // 3c. În interiorul unei „Notă ...”
    if (inNota) {
      notaLines++;
      if (ENACTING_FORMULA.test(line)) {
        resetNota();
        preambleLines.push(line);
        prevNonEmptyLine = line;
        continue;
      }

      const ah = parseArtHeading(line);
      if (ah) {
        const afterColon = /:\s*$/.test(prevNonEmptyLine);
        const continuesArabic =
          !ah.roman && !afterColon && ((mode === 'preamble' && ah.arabic === 1) || (lastMainArabic > 0 && isStrictlyAheadArabic(ah)));
        const continuesRoman =
          ah.roman && !prefersArabic && !afterColon && ((mode === 'preamble' && ah.arabic === 1) || (lastMainRoman > 0 && isStrictlyAheadRoman(ah)));
        const isUnicStart = mode === 'preamble' && ah.id === 'art-unic' && !notaQuoting;

        if (continuesArabic || continuesRoman || isUnicStart) {
          resetNota();
        } else {
          notaQuoting = true;
          notaQuotedArt = true;
          notaLastQuotedAlin = 0;
          notaLastQuotedLit = 0;
          notaLastQuotedPct = 0;
          notaQuotedBodyLines = 0;
          prevNonEmptyLine = line;
          continue;
        }
      } else {
        if (notaLines === 1 && COURT_DECISION_NOTE.test(line)) {
          notaIsCourtDecision = true;
        }
        if (
          notaLines <= 2 &&
          !notaIsCourtDecision &&
          /(?:Reproducem|prev[ăa]d[e]?\s*:|cuprins:|Articolele\s+\d|Articolul\s+[IVXL\d]+.*(?:prev[ăa]d|dispune)|va avea urm[ăa]torul|:\s*$|[ÎI]ncep[âa]nd cu data de|din\s+(?:LEGEA|ORDONAN[ȚŢ]A|HOT[ĂA]R[ÂA]REA|O\.?U\.?G\.?|H\.?G\.?)\s+nr\.)/iu.test(
            line,
          )
        ) {
          notaQuoting = true;
        }
        prevNonEmptyLine = line;
        if (ev.fromPortalEllipsis && mode !== 'preamble') {
          resetNota();
        } else {
          if (mode === 'preamble') continue;

          const mAl = ALIN_LINE.exec(line);
          if (notaQuotedArt) {
            // Un articol reprodus într-o „Notă ...” se termină când articolul gazdă își reia numerotarea:
            //  1) alineat superscript imediat după `notaStartAlin` (ex. `(2^1)` în Legea 18/1991 art. 92),
            //  2) `notaStartAlin + 1` revenind după ce articolul reprodus a trecut de acel număr (ex. `(6) -> (2)` în CF art. 76),
            //  3) `notaStartAlin + 1` sărind peste numerotarea articolului reprodus (ex. `(2) -> (4)` în Legea 199/2023 art. 128,
            //     `(4) -> (10)` în Legea 21/1991 art. 20),
            //  4) literă sau punct care continuă secvența articolului gazdă fără a continua enumerarea articolului reprodus
            //     (ex. `lit. b)` în OUG 57/2019 art. 468 alin. (2), `lit. n)` în OUG 120/2021 art. 2 alin. (1)).
            const mLit = !mAl ? LIT_LINE.exec(line) : null;
            const mPct = !mAl && !mLit ? PCT_LINE.exec(line) : null;
            if (mAl) {
              const al = markRank(mAl[1]);
              const host = notaStart.alin;
              const resumesSup = host.n > 0 && al.n === host.n && al.sup > host.sup;
              const isNext = host.n > 0 && al.n === host.n + 1 && al.sup === 0;
              const resumesAfterCycle = isNext && notaLastQuotedAlin >= al.n;
              const resumesAfterGap =
                isNext &&
                ((notaLastQuotedAlin > 0 && al.n > notaLastQuotedAlin + 1) ||
                  (notaLastQuotedAlin === 0 && notaQuotedBodyLines > 0 && al.n >= 2));
              if (resumesSup || resumesAfterCycle || resumesAfterGap) {
                resetNota();
              } else {
                noteMark(`alin-${idPart(mAl[1])}`);
                if (al.n > notaLastQuotedAlin) notaLastQuotedAlin = al.n;
                notaLastQuotedLit = 0;
                notaLastQuotedPct = 0;
                notaQuotedBodyLines++;
                continue;
              }
            } else if (mLit) {
              const li = markRank(mLit[1]);
              const resumesLit =
                comesAfter(li, notaStart.lit, 2) &&
                (li.n === notaStart.lit.n
                  ? notaLastQuotedLit < li.n
                  : li.sup === 0 && (notaLastQuotedLit >= li.n || li.n > notaLastQuotedLit + 1));
              if (resumesLit) {
                resetNota();
              } else {
                noteMark(`lit-${mLit[1]}`);
                if (li.n > notaLastQuotedLit) notaLastQuotedLit = li.n;
                notaQuotedBodyLines++;
                continue;
              }
            } else if (mPct) {
              const pc = markRank(mPct[1]);
              const resumesPct =
                comesAfter(pc, notaStart.pct, 2) &&
                (pc.n === notaStart.pct.n
                  ? notaLastQuotedPct < pc.n
                  : pc.sup === 0 && (notaLastQuotedPct >= pc.n || pc.n > notaLastQuotedPct + 1));
              if (resumesPct) {
                resetNota();
              } else {
                noteMark(`pct-${idPart(mPct[1])}`);
                if (pc.n > notaLastQuotedPct) notaLastQuotedPct = pc.n;
                notaQuotedBodyLines++;
                continue;
              }
            } else {
              notaQuotedBodyLines++;
              continue;
            }
          } else {
            const mLit = !mAl ? LIT_LINE.exec(line) : null;
            const mPct = !mAl && !mLit ? PCT_LINE.exec(line) : null;

            const mark = mAl ?? mLit ?? mPct;
            if (mark) {
              // Nota se termină când articolul gazdă își reia numerotarea, inclusiv cu un indice („f^4)”, Notă, „f^5)” în
              // Codul fiscal art. 153: fără indici, lit. f^5) și f^8) dispăreau din articol).
              const [host, step] = mAl ? [notaStart.alin, 2] : mLit ? [notaStart.lit, 2] : [notaStart.pct, 3];
              if (!notaQuoting || notaIsCourtDecision || comesAfter(markRank(mark[1]), host, step)) {
                inNota = false;
                notaQuoting = false;
                notaIsCourtDecision = false;
              } else {
                noteMark(`${mAl ? 'alin' : mLit ? 'lit' : 'pct'}-${mark[1]}`);
                continue;
              }
            } else {
              const anh = parseAnexaHeading(line);
              if (anh && !notaQuoting) {
                inNota = false;
                notaIsCourtDecision = false;
              } else {
                continue;
              }
            }
          }
        }
      }
    }

    // 3d. Note de subsol editoriale fără antet „Notă ...”
    if (FOOTNOTE_EDITORIAL.test(line)) {
      if (mode === 'preamble') {
        inNota = true;
        notaQuoting = false;
        notaQuotedArt = false;
        notaIsCourtDecision = false;
        notaLines = 1;
        notaItemId = ev.itemId;
      }
      prevNonEmptyLine = line;
      continue;
    }

    // 3e. Antet de anexă (`Anexa nr. 1`, `ANEXA 2`, `Anexa`)
    const anh = parseAnexaHeading(line);
    if (anh && (mode === 'body' || mode === 'signature' || mode === 'annex')) {
      startAnnex(anh, ev.itemId);
      prevNonEmptyLine = line;
      continue;
    }

    // 3f. Semnături / formulă de încheiere
    if (CLOSING_SIGNATURE.test(line) && mode === 'body') {
      mode = 'signature';
      curUnit = null;
      inQuotedAmendBlock = false;
      quotedAmendInRoman = false;
      prevNonEmptyLine = line;
      continue;
    }

    // 3g. Antet de articol (`Articolul 54`, `Articolul 1.270`, `Articolul I`, `Articolul unic`)
    const ah = parseArtHeading(line, isSinglePreambulPublished);
    if (ah) {
      if (mode === 'annex' && curAnnex) {
        const resumesMain =
          !ah.roman &&
          ah.arabic != null &&
          lastMainArabic >= 10 &&
          ah.arabic > lastMainArabic &&
          ah.arabic <= lastMainArabic + 15 &&
          (ev.isTopItem || !curAnnex.units.length || ah.arabic !== (curAnnex.units.at(-1)?.arabic ?? 0) + 1);
        if (resumesMain) startMainArticle(ah, line, ev.itemId);
        else startAnnexArticle(ah, line, ev.itemId);
        prevNonEmptyLine = line;
        continue;
      }

      if (mode === 'signature') {
        if (!ah.roman && lastMainArabic > 0 && isStrictlyAheadArabic(ah)) {
          startMainArticle(ah, line, ev.itemId);
        } else if (!ah.roman && ah.arabic === 1 && lastMainArabic >= 1) {
          startAnnex({ id: 'anexa', num: null, label: 'Anexa (implicită)' }, ev.itemId);
          startAnnexArticle(ah, line, ev.itemId);
        }
        prevNonEmptyLine = line;
        continue;
      }

      if (mode === 'preamble' && ah.roman && prefersArabic) {
        prevNonEmptyLine = line;
        continue;
      }

      // Într-un act cu numerotare romană (omnibus de modificare, ex. Legea 296/2023, Legea 158/2020),
      // un „Articolul 18^1” arab aflat în corpul unui Art. III care modifică o altă lege e text citat, nu articol al actului!
      if (mode === 'body' && quotedAmendInRoman && !ah.roman) {
        if (curUnit) curUnit.lines.push(line);
        prevNonEmptyLine = line;
        continue;
      }

      // Text citat de modificare într-un articol („va avea următorul cuprins:”)
      if (mode === 'body' && !ev.isTopItem && (inQuotedAmendBlock || AMEND_QUOTE_INTRO.test(prevNonEmptyLine))) {
        const resumesNextMain =
          !AMEND_QUOTE_INTRO.test(prevNonEmptyLine) &&
          ((!ah.roman && lastMainArabic > 0 && isStrictlyAheadArabic(ah)) ||
            (ah.roman && prefersRoman && lastMainRoman > 0 && isStrictlyAheadRoman(ah)));
        if (!resumesNextMain) {
          inQuotedAmendBlock = true;
          if (curUnit) curUnit.lines.push(line);
          prevNonEmptyLine = line;
          continue;
        }
      }

      if (
        mode === 'body' &&
        !ev.isTopItem &&
        curUnit &&
        !ah.roman &&
        ah.arabic != null &&
        ah.arabic < lastMainArabic - 2 &&
        /(?:se\s+(?:modific[ăa]|completeaz[ăa]|introduce|abrog[ăa])|urm[ăa]torul\s+cuprins)/iu.test(curUnit.lines.join(' '))
      ) {
        inQuotedAmendBlock = true;
        curUnit.lines.push(line);
        prevNonEmptyLine = line;
        continue;
      }

      startMainArticle(ah, line, ev.itemId);
      prevNonEmptyLine = line;
      continue;
    }

    // 3h. Linie obișnuită de text
    if (AMEND_QUOTE_INTRO.test(line)) {
      inQuotedAmendBlock = true;
      if (curUnit?.roman) quotedAmendInRoman = true;
    }
    if (mode === 'preamble') {
      preambleLines.push(line);
    } else if (mode === 'body' && curUnit) {
      if (!inQuotedAmendBlock) {
        const mAl = ALIN_LINE.exec(line);
        const mLit = !mAl ? LIT_LINE.exec(line) : null;
        const mPct = !mAl && !mLit ? PCT_LINE.exec(line) : null;
        const FIRST = { n: 1, sup: 0 };
        if (mAl) {
          lastAlin = markRank(mAl[1]);
          lastLit = NO_MARK;
          lastPct = /(?:^|:\s*)1(?:\^\d+)?\.\s+/.test(line) ? FIRST : NO_MARK;
        } else if (mLit) {
          lastLit = markRank(mLit[1]);
          if (/(?:^|:\s*)1(?:\^\d+)?\.\s+/.test(line)) lastPct = FIRST;
        } else if (mPct) {
          lastPct = markRank(mPct[1]);
        } else if (/:\s*1(?:\^\d+)?\.\s+/.test(line)) {
          lastPct = FIRST;
        }
      }
      curUnit.lines.push(line);
    } else if (mode === 'annex' && curAnnex) {
      if (curUnit) {
        const mAl = ALIN_LINE.exec(line);
        if (mAl) lastAlin = markRank(mAl[1]);
        curUnit.lines.push(line);
      } else {
        curAnnex.lines.push(line);
      }
    }
    prevNonEmptyLine = line;
  }

  if (inAmend) flushAmend();

  return indexDocument({ preambleLines, mainUnits, annexes, prefersRoman, prefersArabic, completeness: doc.completeness, glued: hasGlued(docUnits) });
}

// O anexă fără text: doar titlul ei sau legătura portalului („REGULAMENT 07/06/2006”), iar textul e pe altă pagină.
const EMPTY_ANNEX = 200;
/** Numerele unei enumerări sunt întregi, de la 1 la cel mai mare? */
const isWhole = (numbers) => numbers.size > 0 && Math.max(...numbers) === numbers.size;
/**
 * Avem toate anexele actului? `completeness.annexes` e „ok” și când lipsește una din mijloc, când anexa e doar un titlu și chiar
 * când actul n-are niciuna la noi: HG 1705/2006, inventarul domeniului public, e citată de peste 2.000 de ori cu anexele ei. O
 * trimitere la o anexă pe care n-o găsim e greșită doar dacă le avem pe celelalte, fără goluri.
 */
function annexesWhole(annexes) {
  const numbers = new Set(annexes.map((a) => /^\d+/.exec(a.num ?? '')?.[0]).filter(Boolean).map(Number));
  const empty = (a) => a.link || (!a.repealed && a.text.length + a.units.reduce((n, u) => n + u.parsed.fullText.length, 0) < EMPTY_ANNEX);
  return isWhole(numbers) && !annexes.some(empty);
}

/** Pas 4: parsăm corpul fiecărui articol și indexăm după id + detectăm duplicate reale. */
function indexDocument({ preambleLines, mainUnits, annexes, prefersRoman, prefersArabic, completeness, structured = false, inner = new Set(), restarted = new Set(), glued }) {
  const mainById = new Map();
  const mainAllById = new Map();
  for (const u of mainUnits) {
    u.parsed = { ...parseArticleBody(u.lines), noteMarks: u.noteMarks };
    if (!mainById.has(u.id)) mainById.set(u.id, u);
    if (!mainAllById.has(u.id)) mainAllById.set(u.id, []);
    mainAllById.get(u.id).push(u);
  }

  const annexById = new Map();
  const annexAllById = new Map();
  for (const ax of annexes) {
    ax.text = ax.lines.join('\n');
    ax.repealed = ax.units.length === 0 && isRepealedText(ax.text, true);
    ax.unitsById = new Map();
    for (const u of ax.units) {
      u.parsed = { ...parseArticleBody(u.lines), noteMarks: u.noteMarks };
      if (!ax.unitsById.has(u.localId)) ax.unitsById.set(u.localId, u);
    }
    if (!annexById.has(ax.id)) annexById.set(ax.id, ax);
    if (!annexAllById.has(ax.id)) annexAllById.set(ax.id, []);
    annexAllById.get(ax.id).push(ax);
  }

  const duplicates = [];
  for (const [id, list] of mainAllById.entries()) {
    if (list.length < 2) continue;
    duplicates.push({
      unit_id: id,
      count: list.length,
      occurrences: list.map((u) => ({
        label: u.label,
        sourceItemId: u.sourceItemId,
        snippet: u.parsed.fullText.slice(0, 240),
        repealed: u.parsed.repealed,
      })),
    });
  }

  const numbering = prefersRoman ? 'roman' : prefersArabic ? 'arabic' : mainById.has('art-unic') ? 'unic' : null;

  return {
    preamble: { lines: preambleLines, text: preambleLines.join('\n') },
    mainUnits,
    mainById,
    mainAllById,
    annexes,
    annexById,
    annexAllById,
    duplicates,
    numbering,
    completeness: completeness ?? null,
    structured,
    inner,
    restarted,
    annexesWhole: !structured || annexesWhole(annexes),
    glued,
  };
}

/**
 * Verifică existența și starea unei căi de unitate (`art-54/alin-3/lit-b`, `anexa-2`, `anexa-1/art-3`) într-un document parsat.
 */
export function checkUnitPath(parsedDoc, fullId) {
  const found = findUnitPath(parsedDoc, fullId);
  return found?.status === 'missing' && parsedDoc.glued ? { ...found, status: 'ambiguous' } : found;
}

function findUnitPath(parsedDoc, fullId) {
  const [top, ...rest] = String(fullId).split('/');

  if (top === 'anexa' || top.startsWith('anexa-')) {
    let ax = parsedDoc.annexById.get(top);
    if (!ax && top === 'anexa-1' && parsedDoc.annexes.length === 1 && parsedDoc.annexes[0].id === 'anexa') {
      ax = parsedDoc.annexes[0];
    }
    if (!ax && top === 'anexa' && parsedDoc.annexes.length === 1) {
      ax = parsedDoc.annexes[0];
    }
    if (!ax) {
      if ((parsedDoc.completeness?.annexes && parsedDoc.completeness.annexes !== 'ok') || !parsedDoc.annexesWhole) {
        return { status: 'incomplete_annexes' };
      }
      return { status: 'missing' };
    }
    if (!rest.length) {
      return { status: ax.repealed ? 'repealed' : 'ok', text: ax.text.slice(0, 400), unit: ax, notes: ax.notes };
    }
    if (rest[0].startsWith('art-')) {
      const subArt = ax.unitsById.get(rest[0]);
      if (!subArt) {
        if (ax.repealed) return { status: 'repealed' };
        if (ax.units.length === 0 && parsedDoc.completeness?.annexes && parsedDoc.completeness.annexes !== 'ok') {
          return { status: 'incomplete_annexes' };
        }
        // În datele noi articolele anexei sunt text: le credem numerotarea doar când e întreagă.
        if (parsedDoc.structured && !isWhole(new Set(ax.units.filter((u) => !u.roman && !u.sup && u.arabic).map((u) => u.arabic)))) {
          return { status: 'incomplete_annexes' };
        }
        return { status: 'missing' };
      }
      const r = lookupSubPath(subArt.parsed, rest.slice(1));
      return { ...r, unit: subArt, notes: subArt.notes };
    }
    return { status: ax.repealed ? 'repealed' : 'ok', text: ax.text.slice(0, 400), unit: ax, notes: ax.notes };
  }

  const occurrences = parsedDoc.mainAllById.get(top);
  if (!occurrences || !occurrences.length) {
    const annexMatches = parsedDoc.annexes.filter((ax) => ax.unitsById.has(top));
    if (annexMatches.length === 1 && parsedDoc.mainUnits.length <= 5) {
      const subArt = annexMatches[0].unitsById.get(top);
      const r = lookupSubPath(subArt.parsed, rest);
      return { ...r, unit: subArt, notes: subArt.notes, viaAnnex: annexMatches[0].id };
    }
    // O HG/Ordin cu doar câteva articole de aprobare a unor Norme metodologice din anexă, când anexa este trunchiată (`completeness.annexes !== 'ok'`)
    if (
      top.startsWith('art-') &&
      parsedDoc.mainUnits.length <= 6 &&
      // În datele noi anexa e separată, deci „ok”, dar textul ei tot nu se poate citi mereu pe articole (tabele, contracte lipite).
      ((parsedDoc.completeness?.annexes && parsedDoc.completeness.annexes !== 'ok') || (parsedDoc.structured && parsedDoc.annexes.length > 0))
    ) {
      return { status: 'incomplete_annexes' };
    }
    // Numărul apare în textul altui articol al actului: nu putem spune că nu există.
    if (parsedDoc.inner?.has(top)) return { status: 'ambiguous' };
    return { status: 'missing' };
  }

  let best = null;
  // „art. 5” al unui act cu două articole 5 nu spune la care trimite: le judecăm doar când răspunsul e același.
  let same = true;
  for (const occ of occurrences) {
    const r = lookupSubPath(occ.parsed, rest);
    if (best && r.status !== best.status) same = false;
    if (r.status === 'ok') return { ...r, unit: occ, notes: occ.notes };
    if (r.status === 'ambiguous') return { ...r, unit: occ, notes: occ.notes };
    if (!best || (best.status === 'missing' && r.status === 'repealed')) {
      best = { ...r, unit: occ, notes: occ.notes };
    }
  }
  if (parsedDoc.restarted?.has(top) && (!same || best.status === 'missing')) return { ...best, status: 'ambiguous' };
  return best;
}
