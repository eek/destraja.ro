#!/usr/bin/env node
// Detector determinist de referințe circulare și definiții circulare în legislația românească (`confirmed_in_force`).
// Inspirată de analiza Lexifina pe legislația federală SUA („Loan Period 3”), fără LLM (0 tokene):
//   C1. `self_reference`          — o unitate (art., alin., pct. sau lit.) se citează EXPLICIT după propriul
//                                   număr/literă (ex. Legea nr. 265/2022 art. 90 -> „prevăzute la art. 90”;
//                                   OUG nr. 124/2021 art. 31 alin. (12) -> „Prevederile alin. (12)”).
//   C2. `lexical_definition_cycle` / `lexical_self_definition` / `definition_cycle`
//                                 — definiții circulare lexicale (Termen A definit prin Termen A, ex. Codul vamal
//                                   „supraveghere vamală”, sau A <-> B, ex. Legea nr. 161/2003 „sistem informatic”
//                                   <-> „program informatic”) și cicluri structurale în graful definițiilor.
//   C3. `mutual_delegation_cycle` — ciclu scurt (lungime 2–3) între articole/acte distincte în care fiecare
//                                   normă deleagă expres la cealaltă.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { register } from 'node:module';
import { openStore } from './store.mjs';
import { aknRef } from './akn.mjs';
import { parseDocument, isRepealedText } from './doc.mjs';
import { buildActIndex, extractReferences } from './resolver.mjs';

register('../lib/ts-resolve.mjs', import.meta.url);
const { supNorm, idPart } = await import('../../src/lib/citari-text.ts');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEFAULT_ACTE_DIR = path.join(ROOT, '.cache/acte');
const DEFAULT_OUT_DIR = path.join(ROOT, 'out');
const BASE_URL = 'https://destraja.ro';

// ─── 1. Detectarea articolelor și unităților de definiții ────────────────────────────────────────────────────────

const DEF_ARTICLE_TITLE_RE = /\b(?:defini[țţ]ii|termeni\s+[șş]i\s+expresii|semnifica[țţ]ia\s+unor\s+termeni|glosar)\b/iu;
const DEF_ARTICLE_INTRO_RE =
  /\b(?:[îi]n\s+(?:sensul|[îi]n[țţ]elesul)\s+(?:prezentei|prezentului|acestei|acestui)|termenii\s+[șş]i\s+expresiile\s+(?:de\s+mai\s+jos|utiliza[țţ]i|folosi[țţ]i)|au\s+urm[ăa]toarele\s+(?:semnifica[țţ]ii|[îi]n[țţ]elesuri)|se\s+definesc\s+(?:astfel|dup[ăa]\s+cum\s+urmeaz[ăa]))/iu;
const DEF_UNIT_INLINE_RE =
  /(?:\bse\s+[îi]n[țţ]elege\b|\b[îi]nseamn[ăa]\b|\beste\s+definit[ăae]?\b|\bsunt\s+definit[ei]\b|\breprezint[ăa]\b|^\s*[^–—:\n]{3,85}\s+[–—-]\s+[\p{Ll}\p{Lu}])/iu;

// Formule de delegare/dependență reală pentru C3 (excludem excepții, derogări, sancțiuni, căi de atac)
const DELEGATION_POS_RE =
  /\b(?:[îi]n\s+sensul|astfel\s+cum\s+(?:este|sunt)\s+definit|potrivit\s+prevederilor|conform\s+prevederilor|[îi]n\s+condi[țţ]iile\s+(?:prev[ăa]zute\s+la|stabilite\s+(?:la|prin))|se\s+aplic[ăa]\s+[îi]n\s+mod\s+corespunz[ăa]tor|se\s+stabile[șş]te\s+potrivit|prev[ăa]zut[ăaei]?\s+la)\b/iu;
const DELEGATION_NEG_RE =
  /\b(?:cu\s+excep[țţ]ia|prin\s+excep[țţ]ie|prin\s+derogare|f[ăa]r[ăa]\s+a\s+aduce\s+atingere|constituie\s+(?:contraven[țţ]ie|infrac[țţ]iune)|se\s+sanc[țţ]ioneaz[ăa]|nerespectarea|[îi]nc[ăa]lcarea|[îi]mpotriva\s+.*prev[ăa]zut|contesta[țţ]ie|pl[âa]ngere|recurs|apel|nu\s+se\s+aplic[ăa]|nu\s+intr[ăa]\s+sub\s+inciden[țţ]a|se\s+abrog[ăa]|se\s+modific[ăa]|se\s+completeaz[ăa])\b/iu;

const LEAD_MARKER_RE =
  /^(?:\(\s*\d{1,3}(?:\^\d+)?\s*\)|[a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?\)|\d{1,3}(?:\^\d+)?[.)])\s*/u;

// Dispoziții de modificare ale altui act + note redacționale/CCR/subsol rămase în textul consolidat
const AMENDING_CLAUSE_RE =
  /\bse\s+(?:modific[ăa]|completeaz[ăa]|abrog[ăa]|introduc(?:e)?)(?![\p{L}\p{N}_])[\s\S]{0,120}(?:dup[ăa]\s+cum\s+urmeaz[ăa]|urm[ăa]torul\s+(?:cuprins|con[țţ]inut))\s*:/iu;
const EDITORIAL_LINE_RE =
  /(?:^\*{1,5}\)?\s*(?:Prezenta\s+lege\s+transpune|Art\.|Republicat|A\s+se\s+vedea)|\b(?:[îi]ncetat\s+efectele\s+juridice|a\s+revenit\s+la\s+forma|a\s+fost\s+(?:modificat|abrogat|introdus|eliminat)[ăaei]?\s+(?:de|prin)\b|DECIZIA\s+CUR[ȚŢ]II\s+CONSTITU[ȚŢ]IONALE|MONITORUL\s+OFICIAL)|^\s*Lit(?:er[aă]|\.)\s+[a-z]\)\s+(?:a|din)\s+alin)/iu;
const UNPARSED_ART_SUFFIX_RE = /^Articolul\s+\d+(?:\^\d+)?[a-z]\b/iu;

// Excluderi pentru definițiile lexicale auto-referențiale (delegări externe, formule matematice, titluri UE)
const LEX_EXTERNAL_DEF_RE =
  /\b(?:astfel\s+cum\s+(?:este|sunt)\s+definit|definit[ăaei]?\s+(?:conform|potrivit|la|în)|[îi]n\s+sensul\s+defini[țţ]iei\s+prev[ăa]zute|conform\s+formulei\s*:|denumit[ăae]?\s+[îi]n\s+continuare|se\s+consider[ăa]\s+c[ăa]\s+exist[ăa]|Comunicarea\s+Comisiei|Regulament(?:ul|ului)\s*\(|Directiv[aei]\s+\d)/iu;

/** Extrage termenul definit dintr-o unitate de definiție („12. domiciliu fiscal - locul...” -> „domiciliu fiscal”). */
export function extractDefinedTerm(cleanText) {
  const s = supNorm(cleanText).replace(/\s+/g, ' ').trim();
  const mDash = /^([^–—:;.,()]{3,80}?)\s+(?:[–—]|-)\s+(.+)$/u.exec(s);
  if (mDash) {
    const term = mDash[1].trim().replace(/^["„«']+|["”»']+$/g, '');
    if (term.length >= 3 && term.split(/\s+/).length <= 10 && !/^(?:prin|în|la|cu|de|pentru|dacă|când|atunci)\b/iu.test(term)) {
      return { term, definiens: mDash[2].trim() };
    }
  }
  const mSeInt = /\bprin\s+["„«']?([^–—:;.,()]{3,80}?)["”»']?\s+se\s+[îi]n[țţ]elege\s+(.+)$/iu.exec(s);
  if (mSeInt) {
    return { term: mSeInt[1].trim(), definiens: mSeInt[2].trim() };
  }
  return null;
}

/**
 * Aplatizează arborele `u.parsed.root` al unui articol în noduri adresabile cu propriul lor text,
 * filtrând liniile redacționale/CCR/subsol și oprindu-se înaintea unui `Articolul X^Ya` neseparat.
 */
export function flattenArticleNodes(mainUnit) {
  const out = [];
  const root = mainUnit.parsed?.root;
  if (!root) return out;

  const fullArtText = mainUnit.lines.join('\n');
  if (AMENDING_CLAUSE_RE.test(fullArtText)) return out;
  // Dacă articolul conține un sub-articol cu sufix literă neparsat (`Articolul 21^2a`), nu îl amestecăm în `art-21^2`
  if (mainUnit.lines.some((l) => UNPARSED_ART_SUFFIX_RE.test(l.trim()))) return out;

  const isDefArt =
    DEF_ARTICLE_TITLE_RE.test(mainUnit.parsed?.title ?? '') ||
    DEF_ARTICLE_INTRO_RE.test(root.lines.join(' '));

  const walk = (node, prefix, depth) => {
    const cleanLines = node.lines.filter((l) => !EDITORIAL_LINE_RE.test(l.trim()));
    // Pentru `lit-*`, dacă există linii ulterioare care încep un paragraf nou post-enumerare (fără marcaj de literă),
    // păstrăm doar prima linie proprie a literei pentru auto-referințe (evităm paragrafele-concluzie atașate ultimei litere).
    const effectiveLines =
      node.id?.startsWith('lit-') && cleanLines.length > 1 ? [cleanLines[0]] : cleanLines;
    const ownText = effectiveLines.join('\n').trim();
    const hasChildren = (node.children?.length ?? 0) > 0;

    if (ownText && !isRepealedText(ownText, depth === 0)) {
      const textNoMark = depth > 0 ? ownText.replace(LEAD_MARKER_RE, '').trim() : ownText;
      const defInfo = (isDefArt && depth > 0) || DEF_UNIT_INLINE_RE.test(textNoMark) ? extractDefinedTerm(textNoMark) : null;
      const isDef = Boolean(
        (isDefArt && depth > 0) ||
          (defInfo && /\bse\s+[îi]n[țţ]elege\b|\b[îi]nseamn[ăa]\b|\beste\s+definit|\breprezint[ăa]\b/iu.test(textNoMark)),
      );
      out.push({
        unitPath: prefix,
        artId: mainUnit.id,
        artTitle: mainUnit.parsed?.title ?? null,
        depth,
        hasChildren,
        isDefArt,
        isDef,
        definedTerm: defInfo?.term ?? null,
        definiens: defInfo?.definiens ?? null,
        rawText: ownText,
        textNoMark,
      });
    }
    for (const child of node.children ?? []) {
      walk(child, `${prefix}/${child.id}`, depth + 1);
    }
  };

  walk(root, mainUnit.id, 0);
  return out;
}

// ─── 2. Extragerea trimiterilor intra-articol bare (`alin. (3)`, `pct. 12`, `lit. b)`) ────────────────────────────

const BARE_ALIN_RE =
  /(?<![\p{L}\p{N}])alin(?:eat(?:ul|ele|ului|elor)?)?\.?\s*\((\d{1,3}(?:\^\d+)?)\)(?:\s*(?:,?\s*)?(?:lit(?:er[aăei]|erei|\.)?\s*([a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?)\)|p(?:unct(?:ul|ului)?|ct\.?)\s*(\d{1,3}(?:\^\d+)?)))?/giu;
const BARE_PCT_RE =
  /(?<![\p{L}\p{N}])p(?:unct(?:ul|ului)?|ct\.?)\s*(\d{1,3}(?:\^\d+)?)(?![\p{L}\p{N}])(?:\s*,?\s*lit(?:er[aăei]|erei|\.)?\s*([a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?)\))?/giu;
const BARE_LIT_RE =
  /(?<![\p{L}\p{N}])lit(?:er[aăei]|erei|\.)?\s*([a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?)\)/giu;

const FOLLOWED_BY_OTHER_SCOPE_RE =
  /^\s*(?:din|al|ale|a|ai|la)\s+(?:art|cap|sec[țţ]|titl|anex|leg|ordon|hot|cod|decret|regulament|directiv|constit|ordin|decizi|norm|standard|tabel|plan)/iu;
const PRECEDED_BY_OTHER_UNIT_RE =
  /(?:art(?:icol(?:ul|ului)?)?\.?\s*(?:[A-Z]?\d{1,3}(?:\.\d{3})*(?:\^\d+)?|[IVXL]+(?:\^\d+)?)\.?|anex[aăei]\s*(?:nr\.?\s*)?\d+|cap(?:itolul|\.)?\s*[IVXL\d]+|al\s+prezentului\s+articol)\s*,?\s*$/iu;
const SANCTION_LIST_SENT_RE =
  /(?<![\p{L}\p{N}_])(?:cu\s+amend[ăa]|cu\s+[îi]nchisoare|contraven[țţ]i[ei]|sanc[țţ]iun(?:ea|ile)|nerespectarea\s+prevederilor\s+lit|fapt[ae]\s+prev[ăa]zut[ăae]\s+la\s+lit|cele\s+prev[ăa]zute\s+la\s+lit)(?![\p{L}\p{N}_])/iu;

function maskSpans(text, spans) {
  if (!spans.length) return text;
  const arr = [...text];
  for (const [s, e] of spans) {
    for (let i = Math.max(0, s); i < Math.min(arr.length, e); i++) {
      if (arr[i] !== '\n') arr[i] = ' ';
    }
  }
  return arr.join('');
}

export function extractNodeEdges(node, act, actIndex) {
  const text = supNorm(node.textNoMark);
  if (text.length < 8) return [];
  if (AMENDING_CLAUSE_RE.test(text)) return [];

  const edges = [];
  const maskedSpans = [];
  const otherArtRefEnds = []; // capetele referințelor la ALTE articole (`art. 93 alin. (2) ...`), ca `, precum și alin. (3)` să nu sară pe articolul curent

  // Mascăm titlurile oficiale de liste/formulare în ghilimele («Lista ... prevăzute la art. 331 ...»)
  for (const mQ of text.matchAll(/[„«][^”»]{8,}[”»]/g)) {
    maskedSpans.push([mQ.index, mQ.index + mQ[0].length]);
  }
  const textNoQuotes = maskSpans(text, maskedSpans);

  // 1. Trimiteri complete prin `resolver.mjs` (externe + interne cu `art.`)
  const { refs } = extractReferences(textNoQuotes, actIndex, act, { allowBareInternal: true });
  for (const ref of refs) {
    maskedSpans.push([ref.start, ref.end]);
    if (ref.context !== 'active') continue;
    if (!ref.unitIds?.length) continue;
    const isSameAct = ref.kind === 'internal';
    const tgtAct = isSameAct ? act : ref.targetAct;
    if (!tgtAct) continue;
    for (const uid of ref.unitIds) {
      if (!isSameAct || uid.split('/')[0] !== node.artId) {
        otherArtRefEnds.push(ref.end);
      }
      edges.push({
        targetActId: tgtAct.id,
        targetUnitId: uid,
        sameAct: isSameAct,
        via: ref.via,
        fromRange: Boolean(ref.fromRange),
        raw: ref.raw,
        sentence: ref.sentence,
      });
    }
  }

  // 2. Trimiteri bare intra-articol (`alin. (3)`, `pct. 12`, `lit. b)`) pe textul RĂMAS nemascat
  const masked = maskSpans(text, maskedSpans);

  const segs = node.unitPath.split('/');
  const curArt = segs[0];
  const curAlin = segs.find((s) => s.startsWith('alin-')) ?? null;
  const curPct = segs.find((s) => s.startsWith('pct-')) ?? null;

  const isCoordinatedAfterOtherArt = (start) =>
    otherArtRefEnds.some((end) => {
      if (end > start || start - end > 45) return false;
      const between = text.slice(end, start);
      return /^[\s,.)]*(?:(?:lit\.?\s*[a-z]\)\s*,?\s*)?(?:precum\s+[șş]i|[șş]i|sau|ori))\s*$/iu.test(between);
    });

  const subSpans = [];
  const pushBare = (start, end, targetUnitId, raw, kind) => {
    const after = text.slice(end, Math.min(text.length, end + 50));
    const before = text.slice(Math.max(0, start - 55), start);
    if (FOLLOWED_BY_OTHER_SCOPE_RE.test(after)) return;
    if (PRECEDED_BY_OTHER_UNIT_RE.test(before)) return;
    if (isCoordinatedAfterOtherArt(start)) return;
    // Sărim trimiterile care vin din nota de transpunere UE („* Prezenta lege transpune art. ...”)
    if (text.slice(0, start).includes('transpune')) return;
    const isRange = /^\s*[-–—]\s*(?:\(?\d|[a-z]\))/iu.test(after) || /[-–—]\s*$/u.test(before);
    const prevDot = text.lastIndexOf('. ', start - 1);
    const sStart = prevDot < 0 ? 0 : prevDot + 2;
    let sEnd = text.indexOf('. ', end);
    if (sEnd < 0 || sEnd - start > 300) sEnd = Math.min(text.length, end + 180);
    const sent = text.slice(sStart, sEnd + 1).trim();
    // Pentru `lit. x)` sau `pct. N` în liste de contravenții/sancțiuni, verificăm pe întreg textul nodului (nu doar `sent`, ca să nu taie la `5.000 lei`)
    if ((kind === 'lit' || kind === 'pct') && targetUnitId === node.unitPath && SANCTION_LIST_SENT_RE.test(text)) return;
    if (kind === 'lit' && /^\s*(?:subpct|pct)/iu.test(after)) return;
    // Ignorăm note/tabele din anexe lipite la articol (`Salariile de bază prevăzute în prezenta anexă la pct. 1`)
    if (kind === 'pct' && /\bprezenta\s+anex[ăa]\b/iu.test(text)) return;
    edges.push({
      targetActId: act.id,
      targetUnitId,
      sameAct: true,
      via: 'bare_intra_article',
      fromRange: isRange,
      raw,
      sentence: sent,
    });
    subSpans.push([start, end]);
  };

  // 2a. `alin. (N)` (+ eventual `lit. x)` / `pct. M`)
  BARE_ALIN_RE.lastIndex = 0;
  for (const m of masked.matchAll(BARE_ALIN_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    const alinSeg = `alin-${idPart(m[1])}`;
    let uid = `${curArt}/${alinSeg}`;
    if (m[2]) uid += `/lit-${idPart(m[2])}`;
    else if (m[3]) uid += `/pct-${idPart(m[3])}`;
    pushBare(start, end, uid, text.slice(start, end), 'alin');
  }

  // 2b. `pct. M` (+ eventual `lit. x)`) pe textul nemascat de `alin.`
  const masked2 = maskSpans(masked, subSpans);
  BARE_PCT_RE.lastIndex = 0;
  for (const m of masked2.matchAll(BARE_PCT_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    const before = masked2.slice(Math.max(0, start - 35), start);
    if (/\balin(?:eat|\.)?/iu.test(before)) continue;
    const pctSeg = `pct-${idPart(m[1])}`;
    let uid = curAlin ? `${curArt}/${curAlin}/${pctSeg}` : `${curArt}/${pctSeg}`;
    if (m[2]) uid += `/lit-${idPart(m[2])}`;
    pushBare(start, end, uid, text.slice(start, end), 'pct');
  }

  // 2c. `lit. x)` pe textul nemascat de `alin.` și `pct.`
  const masked3 = maskSpans(masked, subSpans);
  BARE_LIT_RE.lastIndex = 0;
  for (const m of masked3.matchAll(BARE_LIT_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    const before = masked3.slice(Math.max(0, start - 40), start);
    if (/\b(?:alin(?:eat|\.)?|pct\.?|punct)/iu.test(before)) continue;
    const litSeg = `lit-${idPart(m[1])}`;
    const parent = [curArt, curAlin, curPct].filter(Boolean).join('/');
    pushBare(start, end, `${parent}/${litSeg}`, text.slice(start, end), 'lit');
  }

  return edges;
}

// ─── 3. Detector lexical de definiții circulare (stil „Loan Period 3”) ───────────────────────────────────────────

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Caută definiții circulare lexicale în interiorul unui articol de definiții:
 *  - Auto-definiții: termenul multi-cuvânt `T` apare verbatim în prima clauză a propriului său `definiens`
 *    (ex. Codul vamal: `supraveghere vamală` -> „mărfurilor aflate sub supraveghere vamală”),
 *    excluzând definițiile de delegare către alt act/regulament UE, titlurile („privind <T>”) și formulele.
 *  - Definiții mutuale (2-cicluri): `T1` folosește verbatim `T2` și `T2` folosește verbatim `T1`
 *    (ex. Legea nr. 161/2003: `sistem informatic` <-> `program informatic`).
 */
export function findLexicalDefinitionCycles(defNodes) {
  const defs = defNodes
    .filter((n) => n.isDef && n.definedTerm && n.definiens)
    .map((n) => ({
      node: n,
      termRaw: n.definedTerm,
      term: n.definedTerm.toLowerCase().trim(),
      definiens: n.definiens.trim(),
      firstClause: n.definiens.split(/[.;]\s+/)[0].toLowerCase().trim(),
    }))
    .filter((d) => d.term.length >= 10 && d.term.split(/\s+/).length >= 2);

  const selfHits = [];
  const pairHits = [];

  for (const d of defs) {
    if (LEX_EXTERNAL_DEF_RE.test(d.definiens)) continue;
    if (d.firstClause.startsWith(d.term)) continue;
    if (/privind\s+/.test(d.firstClause) && d.firstClause.indexOf(d.term) > d.firstClause.indexOf('privind ')) continue;
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(d.term)}(?![\\p{L}\\p{N}])`, 'iu');
    if (re.test(d.firstClause)) {
      // Excludem reluările redundante de tip „contract bilateral - oricare contract bilateral privind...” la începutul frazei (primele 18 caractere)
      const m = re.exec(d.firstClause);
      if (m && m.index < 18 && /^(?:orice|oricare|un|o|acea|acel|toate|ansamblul|fie)\s+/iu.test(d.firstClause)) continue;
      selfHits.push(d);
    }
  }

  for (let i = 0; i < defs.length; i++) {
    for (let j = i + 1; j < defs.length; j++) {
      const a = defs[i];
      const b = defs[j];
      if (a.term.includes(b.term) || b.term.includes(a.term)) continue;
      const reB = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(b.term)}(?![\\p{L}\\p{N}])`, 'iu');
      const reA = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(a.term)}(?![\\p{L}\\p{N}])`, 'iu');
      if (reB.test(a.firstClause) && reA.test(b.firstClause)) {
        pairHits.push([a, b]);
      }
    }
  }

  return { selfHits, pairHits };
}

// ─── 4. Tarjan SCC + extragere cicluri elementare scurte (lungime 2..maxLen) ─────────────────────────────────────

export function tarjanSCC(adj) {
  let index = 0;
  const indices = new Map();
  const lowlink = new Map();
  const stack = [];
  const onStack = new Set();
  const sccs = [];

  for (const startNode of adj.keys()) {
    if (indices.has(startNode)) continue;
    const callStack = [{ v: startNode, neighbors: adj.get(startNode) ?? [], i: 0 }];
    indices.set(startNode, index);
    lowlink.set(startNode, index);
    index++;
    stack.push(startNode);
    onStack.add(startNode);

    while (callStack.length) {
      const frame = callStack[callStack.length - 1];
      const { v, neighbors } = frame;
      if (frame.i < neighbors.length) {
        const w = neighbors[frame.i++].to;
        if (!adj.has(w)) continue;
        if (!indices.has(w)) {
          indices.set(w, index);
          lowlink.set(w, index);
          index++;
          stack.push(w);
          onStack.add(w);
          callStack.push({ v: w, neighbors: adj.get(w) ?? [], i: 0 });
        } else if (onStack.has(w)) {
          lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
        }
      } else {
        callStack.pop();
        if (callStack.length) {
          const parent = callStack[callStack.length - 1].v;
          lowlink.set(parent, Math.min(lowlink.get(parent), lowlink.get(v)));
        }
        if (lowlink.get(v) === indices.get(v)) {
          const comp = [];
          while (true) {
            const w = stack.pop();
            onStack.delete(w);
            comp.push(w);
            if (w === v) break;
          }
          sccs.push(comp);
        }
      }
    }
  }
  return sccs;
}

export function findShortCycles(adj, maxLen = 3, maxPerScc = 50) {
  const sccs = tarjanSCC(adj).filter((c) => c.length >= 2);
  const cycles = [];
  const seenSig = new Set();

  for (const comp of sccs) {
    const compSet = new Set(comp);
    const sorted = [...comp].sort();
    let foundInScc = 0;

    for (const start of sorted) {
      if (foundInScc >= maxPerScc) break;
      const pathNodes = [start];
      const pathEdges = [];
      const visited = new Set([start]);

      const dfs = (u) => {
        if (foundInScc >= maxPerScc) return;
        const outs = adj.get(u) ?? [];
        for (const e of outs) {
          if (!compSet.has(e.to)) continue;
          if (e.to === start && pathNodes.length >= 2) {
            const sig = pathNodes.join('->');
            if (!seenSig.has(sig)) {
              seenSig.add(sig);
              cycles.push({ nodes: [...pathNodes], edges: [...pathEdges, e] });
              foundInScc++;
            }
            continue;
          }
          if (pathNodes.length >= maxLen) continue;
          if (e.to < start) continue;
          if (visited.has(e.to)) continue;
          visited.add(e.to);
          pathNodes.push(e.to);
          pathEdges.push(e);
          dfs(e.to);
          pathEdges.pop();
          pathNodes.pop();
          visited.delete(e.to);
        }
      };
      dfs(start);
    }
  }
  return cycles;
}

// ─── 5. Scanarea principală pe `confirmed_in_force` ──────────────────────────────────────────────────────────────

export function runCycleScan({
  acteDir = DEFAULT_ACTE_DIR,
  outDir = DEFAULT_OUT_DIR,
  log = console.log,
} = {}) {
  const t0 = Date.now();
  const store = openStore(acteDir);
  try {
    const metaRows = Object.fromEntries(store.meta.prepare('SELECT key, value FROM meta').all().map((r) => [r.key, r.value]));
    const actIndex = buildActIndex(store.meta);

    const allActs = store.meta.prepare('SELECT * FROM acts ORDER BY id').all();
    const targetActs = [];
    const seenCanonical = new Set();
    for (const row of allActs) {
      const act = actIndex.getAct(row.id);
      if (!act) continue;
      if (act.status !== 'in_vigoare') continue;
      const textAct = actIndex.textTargetOf(act);
      if (!textAct || seenCanonical.has(textAct.id)) continue;
      const eff = actIndex.effectiveStatusOf(act);
      if (eff?.status === 'abrogat') continue;
      seenCanonical.add(textAct.id);
      targetActs.push(textAct);
    }

    const nodeMeta = new Map();
    const keyCounts = new Map();
    const allEdges = [];
    const actLookup = new Map();
    const lexSelfCandidates = [];
    const lexPairCandidates = [];

    let actsWithText = 0;
    let totalNodes = 0;
    let defNodesCount = 0;

    for (const act of targetActs) {
      actLookup.set(act.id, act);
      const latest = store.latestDoc(act.id);
      if (!latest) continue;
      actsWithText++;
      const parsed = parseDocument(latest.doc, store.units(latest.doc));

      for (const mu of parsed.mainUnits) {
        const nodes = flattenArticleNodes(mu);
        const defNodesInArt = [];
        for (const n of nodes) {
          const key = `${act.id}:${n.unitPath}`;
          keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
          const metaObj = {
            key,
            actId: act.id,
            unitPath: n.unitPath,
            artId: n.artId,
            artTitle: n.artTitle,
            depth: n.depth,
            hasChildren: n.hasChildren,
            isDefArt: n.isDefArt,
            isDef: n.isDef,
            definedTerm: n.definedTerm,
            text: n.rawText,
          };
          if (!nodeMeta.has(key)) nodeMeta.set(key, metaObj);
          totalNodes++;
          if (n.isDef) {
            defNodesCount++;
            defNodesInArt.push({ ...n, key, metaObj });
          }

          const edges = extractNodeEdges(n, act, actIndex);
          for (const e of edges) {
            const toKey = `${e.targetActId}:${e.targetUnitId}`;
            const isDelegation = DELEGATION_POS_RE.test(e.sentence) && !DELEGATION_NEG_RE.test(e.sentence);
            allEdges.push({
              from: key,
              to: toKey,
              sameAct: e.sameAct,
              fromRange: e.fromRange,
              via: e.via,
              raw: e.raw,
              sentence: e.sentence,
              isDelegation,
            });
          }
        }
        if (defNodesInArt.length >= 2) {
          const { selfHits, pairHits } = findLexicalDefinitionCycles(defNodesInArt);
          for (const h of selfHits) lexSelfCandidates.push(h);
          for (const pair of pairHits) lexPairCandidates.push(pair);
        }
      }
    }

    const fmtNode = (key, overrideMeta = null) => {
      const nm = overrideMeta ?? nodeMeta.get(key);
      const act = actLookup.get(nm.actId);
      const adopting = actIndex.adoptingActOf(act);
      return {
        act_id: act.id,
        slug: act.slug,
        url: `${BASE_URL}/acte/${act.slug}`,
        cite: adopting ? `${act.code_name ?? act.cite} (${adopting.cite})` : act.cite,
        unit_id: nm.unitPath,
        akn: aknRef(act, nm.unitPath, adopting),
        is_definition: nm.isDef,
        defined_term: nm.definedTerm,
        article_title: nm.artTitle,
        text: nm.text.slice(0, 420),
      };
    };

    const findings = [];
    const seenIds = new Set();
    const pushFinding = (dedupKey, obj) => {
      if (seenIds.has(dedupKey)) return;
      seenIds.add(dedupKey);
      obj.id = `CY-${String(findings.length + 1).padStart(4, '0')}`;
      findings.push(obj);
    };

    // ─── C1: Auto-referințe structurale explicite (`art. 90 -> art. 90`, `alin. (12) -> alin. (12)`) ───
    for (const e of allEdges) {
      if (e.from !== e.to || e.fromRange) continue;
      // Dacă aceeași cheie (`art-16/alin-5^1/lit-a`) apare de două ori în articol (două liste paralele a), b)),
      // trimiterea din lista 2 la lista 1 NU este auto-referință!
      if ((keyCounts.get(e.from) ?? 0) > 1) continue;
      if (e.via === 'self_named') continue;
      const nm = nodeMeta.get(e.from);
      if (!nm) continue;
      if (nm.depth === 0 && nm.hasChildren) continue;
      if (/^(?:abrogat|modificat|introdus|completat|[îi]ncetat)/iu.test(nm.text.replace(LEAD_MARKER_RE, ''))) continue;

      pushFinding(`C1:${e.from}`, {
        check: 'self_reference',
        cycle_length: 1,
        cross_act: false,
        is_definition: nm.isDef,
        nodes: [fmtNode(e.from)],
        edges: [
          {
            from_unit: nm.unitPath,
            to_unit: nm.unitPath,
            via: e.via,
            raw: e.raw,
            sentence: e.sentence.slice(0, 460),
          },
        ],
      });
    }

    // ─── C2a: Definiții circulare lexicale (mutual A <-> B și auto-definiții A -> A) ───
    for (const [a, b] of lexPairCandidates) {
      pushFinding(`C2L_pair:${a.node.key}:${a.term}|${b.node.key}:${b.term}`, {
        check: 'lexical_definition_cycle',
        cycle_length: 2,
        cross_act: false,
        is_definition: true,
        nodes: [fmtNode(a.node.key, a.node.metaObj), fmtNode(b.node.key, b.node.metaObj)],
        edges: [
          {
            from_unit: a.node.unitPath,
            to_unit: b.node.unitPath,
            via: 'defined_term',
            raw: b.termRaw,
            sentence: a.node.rawText.slice(0, 460),
          },
          {
            from_unit: b.node.unitPath,
            to_unit: a.node.unitPath,
            via: 'defined_term',
            raw: a.termRaw,
            sentence: b.node.rawText.slice(0, 460),
          },
        ],
      });
    }

    for (const h of lexSelfCandidates) {
      pushFinding(`C2L_self:${h.node.key}:${h.term}`, {
        check: 'lexical_self_definition',
        cycle_length: 1,
        cross_act: false,
        is_definition: true,
        nodes: [fmtNode(h.node.key, h.node.metaObj)],
        edges: [
          {
            from_unit: h.node.unitPath,
            to_unit: h.node.unitPath,
            via: 'defined_term',
            raw: h.termRaw,
            sentence: h.node.rawText.slice(0, 460),
          },
        ],
      });
    }

    // ─── C2b: Cicluri structurale în graful definițiilor (lungime 2–4) ───
    const defAdj = new Map();
    for (const [k, nm] of nodeMeta) {
      if (nm.isDef) defAdj.set(k, []);
    }
    for (const e of allEdges) {
      if (e.from === e.to || e.fromRange) continue;
      if (!defAdj.has(e.from) || !defAdj.has(e.to)) continue;
      const list = defAdj.get(e.from);
      if (!list.some((x) => x.to === e.to)) list.push(e);
    }
    for (const cyc of findShortCycles(defAdj, 4, 50)) {
      const actIds = new Set(cyc.nodes.map((k) => nodeMeta.get(k).actId));
      pushFinding(`C2S:${cyc.nodes.join('|')}`, {
        check: 'definition_cycle',
        cycle_length: cyc.nodes.length,
        cross_act: actIds.size > 1,
        is_definition: true,
        nodes: cyc.nodes.map((k) => fmtNode(k)),
        edges: cyc.edges.map((e) => ({
          from_unit: nodeMeta.get(e.from).unitPath,
          to_unit: nodeMeta.get(e.to).unitPath,
          via: e.via,
          raw: e.raw,
          sentence: e.sentence.slice(0, 460),
        })),
      });
    }

    // ─── C3: Cicluri scurte de delegare mutuală (lungime 2–3, între articole/acte distincte) ───
    const delAdj = new Map();
    for (const e of allEdges) {
      if (e.from === e.to || e.fromRange || !e.isDelegation) continue;
      if (!nodeMeta.has(e.from) || !nodeMeta.has(e.to)) continue;
      const fromNm = nodeMeta.get(e.from);
      const toNm = nodeMeta.get(e.to);
      if (fromNm.actId === toNm.actId && fromNm.artId === toNm.artId) continue;
      if (!delAdj.has(e.from)) delAdj.set(e.from, []);
      if (!delAdj.has(e.to)) delAdj.set(e.to, []);
      const list = delAdj.get(e.from);
      if (!list.some((x) => x.to === e.to)) list.push(e);
    }
    for (const cyc of findShortCycles(delAdj, 3, 40)) {
      const actIds = new Set(cyc.nodes.map((k) => nodeMeta.get(k).actId));
      const defCount = cyc.nodes.filter((k) => nodeMeta.get(k).isDef).length;
      pushFinding(`C3:${cyc.nodes.join('|')}`, {
        check: actIds.size > 1 ? 'cross_act_delegation_cycle' : 'mutual_delegation_cycle',
        cycle_length: cyc.nodes.length,
        cross_act: actIds.size > 1,
        is_definition: defCount === cyc.nodes.length,
        nodes: cyc.nodes.map((k) => fmtNode(k)),
        edges: cyc.edges.map((e) => ({
          from_unit: nodeMeta.get(e.from).unitPath,
          to_unit: nodeMeta.get(e.to).unitPath,
          via: e.via,
          raw: e.raw,
          sentence: e.sentence.slice(0, 460),
        })),
      });
    }

    const prio = {
      self_reference: 1,
      lexical_definition_cycle: 2,
      lexical_self_definition: 3,
      definition_cycle: 4,
      cross_act_delegation_cycle: 5,
      mutual_delegation_cycle: 6,
    };
    findings.sort((a, b) => (prio[a.check] ?? 9) - (prio[b.check] ?? 9) || a.cycle_length - b.cycle_length);
    findings.forEach((f, idx) => {
      f.id = `CY-${String(idx + 1).padStart(4, '0')}`;
    });

    const byCheck = {};
    for (const f of findings) byCheck[f.check] = (byCheck[f.check] ?? 0) + 1;

    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, 'cycles.ndjson'),
      findings.map((f) => JSON.stringify(f)).join('\n') + (findings.length ? '\n' : ''),
      'utf8',
    );

    const runtimeMs = Date.now() - t0;
    const summary = {
      generated_at: new Date().toISOString(),
      data_generation: metaRows.generation,
      data_date: metaRows.data_date ?? '2026-11-27',
      runtime_ms: runtimeMs,
      corpus: {
        acts_scanned: targetActs.length,
        acts_with_text: actsWithText,
        sub_unit_nodes: totalNodes,
        definition_nodes: defNodesCount,
        total_unit_edges: allEdges.length,
        delegation_edges: [...delAdj.values()].reduce((s, l) => s + l.length, 0),
      },
      findings_total: findings.length,
      findings_by_check: byCheck,
    };
    fs.writeFileSync(path.join(outDir, 'cycles-summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
    log(`[cycles] Scanned ${actsWithText} confirmed_in_force acts (${totalNodes} sub-unit nodes, ${allEdges.length} edges) in ${(runtimeMs / 1000).toFixed(2)}s -> ${findings.length} cycle findings.`);
    return { summary, findings };
  } finally {
    store.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { summary, findings } = runCycleScan();
  console.log('\n=== CYCLES SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));
  for (const chk of Object.keys(summary.findings_by_check)) {
    console.log(`\n--- ${chk} (${summary.findings_by_check[chk]}) ---`);
    for (const f of findings.filter((x) => x.check === chk)) {
      const chain = f.nodes.map((n) => `${n.cite} ${n.unit_id}${n.defined_term ? ` [${n.defined_term}]` : ''}`).join(' <-> ');
      console.log(`  [${f.id}] (len=${f.cycle_length}) ${chain}`);
      for (const e of f.edges) {
        console.log(`     EDGE (${e.via}): "${e.raw}" | ${e.sentence.replace(/\s+/g, ' ').slice(0, 210)}`);
      }
    }
  }
}
