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

import { register } from 'node:module';

register('../lib/ts-resolve.mjs', import.meta.url);
const { supNorm, idPart } = await import('../../src/lib/citari-text.ts');
const { romanValue } = await import('../../src/lib/citari.ts');

const SUPC = String.raw`(?:\s*\^\s*\d+|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)`;
const AMEND_START = /^\(la\s+(\d{2}-\d{2}-\d{4})\s*,?/i;
const NOTA_HEAD = /^Not[ăa]\s*(?:\.\.\.|…|:)?\s*$/iu;
const FOOTNOTE_EDITORIAL =
  /^\*{1,5}\)\s*(?:Republicat|A se vedea|Dispozi[țţ]iile de punere|Modificat|Abrogat|Introdus|Textul|Not[ăa]|Legea nr\.|Ordonan[țţ]a|Hot[ăa]r[âa]rea|Conform|Potrivit)/iu;

const ENACTING_FORMULA =
  /^(?:Parlamentul\s+Rom[âa]niei\s+adopt[ăa]\s+prezenta|Guvernul\s+Rom[âa]niei\s+(?:adopt[ăa]|hot[ăa]r[ăa][șş]te))/iu;
const CLOSING_SIGNATURE =
  /^(?:Aceast[ăa]\s+lege\s+a\s+fost\s+adoptat[ăa]|PRIM-MINISTRU|PRE[ȘŞ]EDINTELE\s+(?:CAMEREI|SENATULUI|ROM[ÂA]NIEI)|Contrasemneaz[ăa]\s*:?\s*$)/iu;

// Antet de articol pe un rând propriu: „Articolul 54”, „Articolul 1.270”, „Articolul 12^1”, „Articolul I”, „Articolul unic”.
const ART_HEAD = new RegExp(
  String.raw`^(?:Articolul|ARTICOLUL|Art\.|ART\.)\s+(?:(unic)|([IVXL]+)(${SUPC})?|(\d{1,3}(?:\.\d{3})+|\d{1,4})(${SUPC})?)(?:\s*\.|\s*[-–—]\s*(.*))?\s*$`,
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
  /(?:va\s+avea\s+urm[ăa]torul\s+cuprins|vor\s+avea\s+urm[ăa]torul\s+cuprins|cu\s+urm[ăa]torul\s+cuprins|se\s+modific[ăa]\s+[șş]i\s+va\s+avea|se\s+introduc[e]?\s+.*cu\s+urm[ăa]torul\s+cuprins|dup[ăa]\s+cum\s+urmeaz[ăa])\s*:\s*$/iu;

// Marcaje de sub-unități în interiorul unui articol
const ALIN_LINE = /^\(\s*(\d{1,3}(?:\^\d+)?)\s*\)(?:\s+(.*)|$)/;
const LIT_LINE = /^([a-z](?:\^\d+)?)\)(?:\s+(.*)|$)/;
const PCT_LINE = /^(\d{1,3}(?:\^\d+)?)[.)]\s+(.*)$/;
const SUB_MARK = /^(?:\(\s*\d{1,3}(?:\^\d+)?\s*\)|[a-z](?:\^\d+)?\)|\d{1,3}(?:\^\d+)?[.)])(?:\s|$)/;

// Text care indică faptul că unitatea (sau sub-unitatea) este abrogată — nu o propoziție care doar pomenește „abrogat”.
const ABROGAT_STUB =
  /^(?:\*{1,3}\s*)?\[?\s*(?:abrogat[ăaei]?|eliminat[ăaei]?|suprimat[ăaei]?)(?:\s+(?:prin|de|la|începând)\b[^.]{0,160})?\s*[.;,]*\s*\]?\s*(?:\*{1,3}\)?)?\s*$/iu;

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
  const mLit = /Liter[aă]\s+([a-z](?:\^\d+)?)\)/iu.exec(subject);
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
export function parseArtHeading(line) {
  const s = supNorm(line.trim());
  let m = ART_UNIC_HEAD.exec(s);
  if (m) return { id: 'art-unic', num: 'unic', arabic: null, roman: false, inlineText: (m[1] || '').trim() };
  m = ART_HEAD.exec(s);
  if (!m) return null;
  if (m[1]) return { id: 'art-unic', num: 'unic', arabic: null, roman: false, inlineText: (m[6] || '').trim() };
  if (m[2]) {
    const num = `${m[2].toLowerCase()}${m[3] ? supNorm(m[3]) : ''}`;
    return { id: `art-${idPart(num)}`, num, arabic: romanValue(m[2]), roman: true, inlineText: (m[6] || '').trim() };
  }
  if (m[4]) {
    const cleanNum = m[4].replace(/\./g, '');
    const num = `${cleanNum}${m[5] ? supNorm(m[5]) : ''}`;
    return { id: `art-${idPart(num)}`, num, arabic: Number(cleanNum), roman: false, inlineText: (m[6] || '').trim() };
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
  const stripMark = (l) => l.replace(/^(?:\(\s*\d{1,3}(?:\^\d+)?\s*\)|[a-z](?:\^\d+)?\)|\d{1,3}(?:\^\d+)?[.)])\s*/, '').trim();
  if (lines.length === 1) return ABROGAT_STUB.test(stripMark(lines[0]));
  if (hasTitleLine && lines.length === 2 && !SUB_MARK.test(lines[0]) && lines[0].length < 220 && !/[.;:]$/.test(lines[0])) {
    return ABROGAT_STUB.test(stripMark(lines[1]));
  }
  const bodyLines =
    hasTitleLine && !SUB_MARK.test(lines[0]) && lines[0].length < 220 && !/[.;:]$/.test(lines[0]) ? lines.slice(1) : lines;
  return bodyLines.length > 0 && bodyLines.every((l) => SUB_MARK.test(l) && ABROGAT_STUB.test(stripMark(l)));
}

/**
 * Desface punctele comprimate pe un singur rând de portal (`...: 1. foo;... 2. bar;...... 3. baz`),
 * păstrând intacte propozițiile normale.
 */
function splitInlineEnumerations(line) {
  // Portalul concatenează adesea puncte/litere cu `;... ` sau `...... ` sau `: 1. ` pe o singură linie lungă.
  if (line.length < 40 || !/(?:[;.:]\.{2,}\s+|\:\s+1\.\s+)/.test(line)) return [line];
  // Desfacem înainte de `N. ` (sau `N^k. `) după `: ` (pentru `1. `) sau după `;...` / `....` / `…`
  const parts = line
    .replace(/(:\s*)(1(?:\^\d+)?\.\s+)/g, '$1\n$2')
    .replace(/([;.:]\s*(?:\.{3,}|…+))\s+(?=(?:\d{1,3}(?:\^\d+)?\.\s+|[a-z](?:\^\d+)?\)\s+|\(\d{1,3}(?:\^\d+)?\)\s+))/g, '$1\n')
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 1 ? parts : [line];
}

/**
 * Construiește arborele de sub-unități (`alin-*`, `lit-*`, `pct-*`) din liniile curate ale unui articol.
 */
export function parseArticleBody(rawLines) {
  const lines = rawLines.flatMap((l) => splitInlineEnumerations(supNorm(l.trim()))).filter(Boolean);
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
      lit = { id: `lit-${idPart(m[1])}`, kind: 'lit', num: idPart(m[1]), lines: [l], children: [] };
      pushChild(alin ?? root, lit);
      pct = null;
    } else if ((m = PCT_LINE.exec(l))) {
      // Atenție: subpuncte precum „3.1.” NU intră aici (au punct după cifre urmat de cifre, nu spațiu).
      // Dacă suntem într-un articol cu puncte top-level (ex. art. 7 Codul fiscal: 1. ... 7. ... a) b) c) ... 8. ...),
      // când apare `8. ` după literele lui `7.`, punctul 8 este frate cu punctul 7 (sub `alin ?? root`), NU sub `lit-e`!
      const parentForPct =
        pct && Number(m[1].split('^')[0]) === Number(pct.num.split('^')[0]) + 1 && !alin
          ? root
          : lit && !root.children.some((c) => c.kind === 'pct')
            ? lit
            : (alin ?? root);
      pct = { id: `pct-${idPart(m[1])}`, kind: 'pct', num: idPart(m[1]), lines: [l], children: [] };
      pushChild(parentForPct, pct);
      if (parentForPct === root || parentForPct === alin) lit = null;
    } else {
      (pct ?? lit ?? alin ?? root).lines.push(l);
    }
  }

  const flattenNode = (n) => [...n.lines, ...n.children.flatMap(flattenNode)];
  const bodyText = lines.slice(bodyStart).join('\n');
  const repealed = isRepealedText(lines.join('\n'), Boolean(title));

  return { title, text: bodyText, fullText: lines.join('\n'), root, repealed, subDuplicates, flattenNode };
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
  // Articol cu un singur alineat nenumerotat citat ca „alin. (1)”: valid!
  if (path[0] === 'alin-1' && !root.children.some((c) => c.kind === 'alin')) {
    if (parsedArt.repealed) return { status: 'repealed', text: parsedArt.fullText };
    if (parsedArt.text.trim().length > 0) idx = 1;
  }

  for (let i = idx; i < path.length; i++) {
    const seg = path[i];
    const direct = cur.flatMap((n) => n.children.filter((c) => c.id === seg));
    const found = direct.length ? direct : i === idx && !seg.startsWith('alin-') ? findAll(root, seg) : [];
    if (!found.length) {
      if (parsedArt.repealed) return { status: 'repealed', text: parsedArt.fullText, parentRepealed: true };
      if (i > idx && cur.every((n) => n !== root && isRepealedText(flattenNode(n).join('\n'), false))) {
        return { status: 'repealed', text: flattenNode(cur[0]).join('\n'), parentRepealed: true };
      }
      return { status: 'missing' };
    }
    if (found.length > 1) {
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
 * Reconstruiește un document curat din `doc` și lista de unități (`store.units(doc)`).
 */
export function parseDocument(doc, docUnits) {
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
        /^(?:(?:[șş]i\s+\d+|[-–]\s*\d+|(?:alin\.|lit\.|pct\.)[^\n]{0,60})\s+)?din\s+(?:LEGEA|ORDONAN[ȚŢ]A|HOT[ĂA]R[ÂA]REA|DECRETUL|O\.?U\.?G\.?|O\.?G\.?|H\.?G\.?)\b/iu.test(
          firstLine,
        );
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
      if (b.t === 'missing') continue;
      if (b.t === 'table' && Array.isArray(b.rows)) {
        for (const row of b.rows) {
          const line = row.map((c) => String(c ?? '').trim()).filter(Boolean).join(' | ');
          if (line) events.push({ type: 'line', text: line, itemId, isTopItem: false });
        }
        continue;
      }
      const txt = String(b.text ?? '').replace(/\r/g, '');
      for (const rawLine of txt.split('\n')) {
        const line = rawLine.trim().replace(/\s+([,.;:])/g, '$1').replace(/\s{2,}/g, ' ');
        if (line) events.push({ type: 'line', text: line, itemId, isTopItem: false });
      }
    }
  }

  // Pas 2: detectăm numerotarea predominantă a corpului (arabic vs roman)
  let arabicSeqCount = 0;
  let romanSeqCount = 0;
  for (const ev of events) {
    if (ev.type === 'heading') continue;
    const ah = parseArtHeading(ev.text);
    if (!ah) continue;
    if (!ah.roman && ah.arabic >= 1 && ah.arabic <= 10) arabicSeqCount++;
    if (ah.roman && ah.arabic >= 1 && ah.arabic <= 10) romanSeqCount++;
  }
  const prefersArabic = arabicSeqCount >= 2;

  // Pas 3: parcurgem fluxul, eliminând notele `(la ...)` și `Notă ...`, și separând preambul / corp / anexe.
  const preambleLines = [];
  const mainUnits = [];
  const annexes = [];

  let mode = 'preamble'; // 'preamble' | 'body' | 'signature' | 'annex'
  let curUnit = null;
  let curAnnex = null;
  let lastMainArabic = 0;
  let lastMainRoman = 0;
  let lastAlinNum = 0;
  let prevNonEmptyLine = '';

  let inAmend = false;
  let amendBuf = [];
  let inNota = false;
  let notaQuoting = false;
  let notaQuotedArt = false;
  let notaStartAlin = 0;
  let notaLines = 0;
  let notaItemId = null;

  // Când un articol din act modifică un alt act („se modifică și va avea următorul cuprins:”),
  // antetele „Articolul X” de după „:” sunt citate din actul modificat, nu articole ale actului curent.
  let inQuotedAmendBlock = false;

  const pushNote = (parsed) => {
    if (!parsed) return;
    if (curUnit) curUnit.notes.push(parsed);
    else if (curAnnex) curAnnex.notes.push(parsed);
  };

  function flushAmend() {
    if (!amendBuf.length) return;
    pushNote(parseAmendmentNote(amendBuf.join(' ')));
    amendBuf = [];
    inAmend = false;
  }

  function startMainArticle(ah, rawLabel, itemId) {
    mode = 'body';
    curAnnex = null;
    inQuotedAmendBlock = false;
    if (!ah.roman && ah.arabic != null) lastMainArabic = Math.max(lastMainArabic, ah.arabic);
    if (ah.roman && ah.arabic != null) lastMainRoman = Math.max(lastMainRoman, ah.arabic);
    lastAlinNum = 0;
    const u = {
      id: ah.id,
      label: rawLabel,
      num: ah.num,
      roman: ah.roman,
      arabic: ah.arabic,
      lines: ah.inlineText ? [ah.inlineText] : [],
      notes: [],
      sourceItemId: itemId,
      section: 'body',
    };
    mainUnits.push(u);
    curUnit = u;
  }

  function startAnnex(anh, itemId) {
    mode = 'annex';
    inQuotedAmendBlock = false;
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
    lastAlinNum = 0;
  }

  function startAnnexArticle(ah, rawLabel, itemId) {
    lastAlinNum = 0;
    const u = {
      id: `${curAnnex.id}/${ah.id}`,
      localId: ah.id,
      label: rawLabel,
      num: ah.num,
      roman: ah.roman,
      arabic: ah.arabic,
      lines: ah.inlineText ? [ah.inlineText] : [],
      notes: [],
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
        inNota = false;
        notaQuoting = false;
        notaQuotedArt = false;
      }
      // Un titlu major (Titlul III, Cartea a II-a, Partea ...) închide o anexă de titlu (ca în Codul fiscal!)
      if (mode === 'annex' && /^(?:Titlul|Cartea|Partea)\b/iu.test(ev.label)) {
        mode = 'body';
        curAnnex = null;
        curUnit = null;
      }
      inQuotedAmendBlock = false;
      continue;
    }

    const line = ev.text;
    if (line === '...' || line === '…') continue;

    // 3a. Note de modificare ale portalului: „(la DD-MM-YYYY, ... )”
    if (inAmend) {
      amendBuf.push(line);
      if (line === ')' || (line.endsWith(')') && !SUB_MARK.test(line))) flushAmend();
      continue;
    }
    if (AMEND_START.test(line)) {
      amendBuf = [line];
      if (/\)\s*$/.test(line)) flushAmend();
      else inAmend = true;
      continue;
    }

    // Un nou top-level `unit_label` dintr-un alt itemId închide un bloc citat dintr-o notă/modificare,
    // CU EXCEPȚIA cazului în care suntem în `Notă ...` din preambul (înainte de Articolul 1) și apare un articol
    // reprodus din alt act (ex. Articolul VII, Articolul 6, Articolul 12, Articolul 16, Articolul 47).
    if (ev.isTopItem && ev.itemId !== notaItemId) {
      const ahTop = parseArtHeading(line);
      if (inNota) {
        const preambleNonStart =
          mode === 'preamble' &&
          ahTop &&
          ((prefersArabic && (ahTop.roman || (ahTop.arabic != null && ahTop.arabic > 1))) ||
            (!prefersArabic && ahTop.arabic != null && ahTop.arabic > 1));
        if (!preambleNonStart) {
          inNota = false;
          notaQuoting = false;
          notaQuotedArt = false;
        }
      }
      if (inQuotedAmendBlock) {
        inQuotedAmendBlock = false;
      }
    }

    // 3b. Început de „Notă ...” a portalului
    if (NOTA_HEAD.test(line)) {
      inNota = true;
      notaQuoting = false;
      notaQuotedArt = false;
      notaStartAlin = lastAlinNum;
      notaLines = 0;
      notaItemId = ev.itemId;
      continue;
    }

    // 3c. În interiorul unei „Notă ...”
    if (inNota) {
      notaLines++;
      if (ENACTING_FORMULA.test(line)) {
        inNota = false;
        notaQuoting = false;
        notaQuotedArt = false;
        preambleLines.push(line);
        prevNonEmptyLine = line;
        continue;
      }

      const ah = parseArtHeading(line);
      if (ah) {
        const afterColon = /:\s*$/.test(prevNonEmptyLine);
        // Ca să ieșim din notă pe un `Articolul N` aflat în același itemId, trebuie să fie STRICT > lastMainArabic
        // și să nu vină imediat după `:` (altfel e un articol citat, ca Art. 97 după „cuprins:” în Legea 196/2016
        // sau Art. 60 din nota de intrare în vigoare din 2027 a Legii 500/2002!).
        const continuesArabic =
          !ah.roman &&
          !afterColon &&
          ah.arabic != null &&
          ((mode === 'preamble' && ah.arabic === 1) ||
            (lastMainArabic > 0 && ah.arabic > lastMainArabic && ah.arabic <= lastMainArabic + 5));
        const continuesRoman =
          ah.roman &&
          !prefersArabic &&
          !afterColon &&
          ah.arabic != null &&
          ((mode === 'preamble' && ah.arabic === 1) ||
            (lastMainRoman > 0 && ah.arabic > lastMainRoman && ah.arabic <= lastMainRoman + 3));
        const isUnicStart = mode === 'preamble' && ah.id === 'art-unic' && !notaQuoting;

        if (continuesArabic || continuesRoman || isUnicStart) {
          inNota = false;
          notaQuoting = false;
          notaQuotedArt = false;
        } else {
          notaQuoting = true;
          notaQuotedArt = true;
          prevNonEmptyLine = line;
          continue;
        }
      } else {
        if (
          notaLines <= 2 &&
          /(?:Reproducem|prev[ăa]d[e]?\s*:|cuprins:|Decizie de admitere|Articolele\s+\d|Articolul\s+[IVXL\d]+.*(?:prev[ăa]d|dispune)|va avea urm[ăa]torul|:\s*$|[ÎI]ncep[âa]nd cu data de|din\s+(?:LEGEA|ORDONAN[ȚŢ]A|HOT[ĂA]R[ÂA]REA|O\.?U\.?G\.?|H\.?G\.?)\s+nr\.)/iu.test(
            line,
          )
        ) {
          notaQuoting = true;
        }
        prevNonEmptyLine = line;
        if (notaQuotedArt) continue;
        if (mode === 'preamble') continue;
        const mAl = ALIN_LINE.exec(line);
        if (mAl) {
          const alNum = Number(mAl[1].split('^')[0]);
          if (!notaQuoting || (notaStartAlin > 0 && alNum === notaStartAlin + 1)) {
            inNota = false;
            notaQuoting = false;
          } else {
            continue;
          }
        } else if (!notaQuoting && SUB_MARK.test(line)) {
          inNota = false;
        } else {
          const anh = parseAnexaHeading(line);
          if (anh && !notaQuoting) {
            inNota = false;
          } else {
            continue;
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
      prevNonEmptyLine = line;
      continue;
    }

    // 3g. Antet de articol (`Articolul 54`, `Articolul 1.270`, `Articolul I`, `Articolul unic`)
    const ah = parseArtHeading(line);
    if (ah) {
      if (mode === 'annex' && curAnnex) {
        // Dacă în interiorul unei anexe apare continuarea numerotării principale (ca în Codul fiscal după anexele
        // Titlului II, VII, VIII), închidem anexa și revenim în corpul principal!
        const resumesMain =
          !ah.roman &&
          ah.arabic != null &&
          lastMainArabic >= 10 &&
          ah.arabic > lastMainArabic &&
          ah.arabic <= lastMainArabic + 15 &&
          (ev.isTopItem || !curAnnex.units.length || ah.arabic !== (curAnnex.units.at(-1)?.arabic ?? 0) + 1);
        if (resumesMain) {
          startMainArticle(ah, line, ev.itemId);
        } else {
          startAnnexArticle(ah, line, ev.itemId);
        }
        prevNonEmptyLine = line;
        continue;
      }

      if (mode === 'signature') {
        if (!ah.roman && ah.arabic != null && lastMainArabic > 0 && ah.arabic > lastMainArabic && ah.arabic <= lastMainArabic + 5) {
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

      // Dacă linia dinainte a introdus un text citat de modificare („va avea următorul cuprins:”)
      // și acest `Articolul X` e în interiorul aceluiași item (`!ev.isTopItem`), e articolul modificat al ALTUI act!
      if (mode === 'body' && !ev.isTopItem && (inQuotedAmendBlock || AMEND_QUOTE_INTRO.test(prevNonEmptyLine))) {
        const resumesNextMain =
          !ah.roman && ah.arabic != null && lastMainArabic > 0 && ah.arabic === lastMainArabic + 1 && !AMEND_QUOTE_INTRO.test(prevNonEmptyLine);
        if (!resumesNextMain) {
          inQuotedAmendBlock = true;
          if (curUnit) curUnit.lines.push(line);
          prevNonEmptyLine = line;
          continue;
        }
      }

      // Dacă suntem într-un act arabic la art. > 10 și apare brusc un „Articolul 1” inline (nu top-item)
      // sau un articol cu număr mult mai mic (ex. art. 3 în art. 637 al OUG 57/2019 — citat de modificare),
      // verificăm dacă în articolul curent există o dispoziție de modificare („se modifică” / „se completează”).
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
    const cleanLine = line.replace(/([;,:.])\s*(?:\.\.\.|…)$/, '$1');
    if (AMEND_QUOTE_INTRO.test(cleanLine)) {
      inQuotedAmendBlock = true;
    }
    if (mode === 'preamble') {
      preambleLines.push(cleanLine);
    } else if (mode === 'body' && curUnit) {
      const mAl = ALIN_LINE.exec(cleanLine);
      if (mAl && !inQuotedAmendBlock) lastAlinNum = Number(mAl[1].split('^')[0]);
      curUnit.lines.push(cleanLine);
    } else if (mode === 'annex' && curAnnex) {
      if (curUnit) {
        const mAl = ALIN_LINE.exec(cleanLine);
        if (mAl) lastAlinNum = Number(mAl[1].split('^')[0]);
        curUnit.lines.push(cleanLine);
      } else {
        curAnnex.lines.push(cleanLine);
      }
    }
    prevNonEmptyLine = cleanLine;
  }

  if (inAmend) flushAmend();

  // Pas 4: parsăm corpul fiecărui articol și indexăm după id + detectăm duplicate reale
  const mainById = new Map();
  const mainAllById = new Map();
  for (const u of mainUnits) {
    u.parsed = parseArticleBody(u.lines);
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
      u.parsed = parseArticleBody(u.lines);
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

  const numbering = prefersArabic ? 'arabic' : romanSeqCount >= 1 ? 'roman' : mainById.has('art-unic') ? 'unic' : null;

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
    completeness: doc.completeness ?? null,
  };
}

/**
 * Verifică existența și starea unei căi de unitate (`art-54/alin-3/lit-b`, `anexa-2`, `anexa-1/art-3`) într-un document parsat.
 */
export function checkUnitPath(parsedDoc, fullId) {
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
      if (parsedDoc.completeness && parsedDoc.completeness.annexes && parsedDoc.completeness.annexes !== 'ok') {
        return { status: 'incomplete_annexes' };
      }
      return { status: 'missing' };
    }
    if (!rest.length) {
      return { status: ax.repealed ? 'repealed' : 'ok', text: ax.text.slice(0, 400), unit: ax, notes: ax.notes };
    }
    if (rest[0].startsWith('art-')) {
      const subArt = ax.unitsById.get(rest[0]);
      if (!subArt) return { status: ax.repealed ? 'repealed' : 'missing' };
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
    return { status: 'missing' };
  }

  let best = null;
  for (const occ of occurrences) {
    const r = lookupSubPath(occ.parsed, rest);
    if (r.status === 'ok') return { ...r, unit: occ, notes: occ.notes };
    if (r.status === 'ambiguous') return { ...r, unit: occ, notes: occ.notes };
    if (!best || (best.status === 'missing' && r.status === 'repealed')) {
      best = { ...r, unit: occ, notes: occ.notes };
    }
  }
  return best;
}
