#!/usr/bin/env node
// Linter determinist pentru proiectele de lege aflate în dezbatere în Parlament (`data/citari/` + `data/texts/`).
// Verifică proiectele ÎNAINTE de vot împotriva legislației consolidate la zi din `.cache/acte/gen-40/`:
//   B1. `bill_amends_repealed_act`    — proiectul modifică/abrogă un act deja abrogat (cu gardă contra abrogărilor amânate/suspecte)
//   B2. `bill_targets_repealed_unit`  — un punct de modificare/abrogare vizează o unitate deja abrogată
//       `bill_targets_missing_unit`   — un punct de modificare/abrogare vizează o unitate care nu există
//   B3. `bill_insert_collision`       — un punct „se introduce art. X^1 / alin. (N^1) / lit. y)” propune un ID deja ocupat
//   B4. `bill_introduces_broken_ref`  — textul nou propus de proiect citează un act abrogat (fără clauză de redirecționare)
//                                       sau o unitate deja abrogată dintr-un alt act
//
// Filtrează strict proiectele aflate ÎNCĂ în procedură (exclude proiectele deja promulgate ca `Lege N/YYYY`, respinse sau încetate).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { register } from 'node:module';
import { openStore } from './store.mjs';
import { parseDocument, checkUnitPath } from './doc.mjs';
import { buildActIndex, extractReferences, findActMentions, isInsideActTitle } from './resolver.mjs';
import { createRedirectFinder, createBlameTracer } from './redirect.mjs';
import {
  ACTE_DIR as DEFAULT_ACTE_DIR,
  DATA_DIR as DEFAULT_DATA_DIR,
  TRIMITERI_CACHE_DIR as DEFAULT_OUT_DIR,
} from './paths.mjs';

register('../lib/ts-resolve.mjs', import.meta.url);
const { findRefs, refIds } = await import('../../src/lib/citari.ts');
const { supNorm, idPart } = await import('../../src/lib/citari-text.ts');

const BASE_URL = 'https://destraja.ro';

const CLOSED_STAGE_RE =
  /^(?:Lege\s+\d+|respins|procedura\s+legislativ[ăa]\s+[îi]ncetat|clasat|retras|promulgat)/iu;

/** Încarcă metadatele tuturor proiectelor (Senat, Camera Deputaților, Guvern) pentru titlu, stadiu și URL destrajă.ro. */
export function loadBillMetadata(dataDir = DEFAULT_DATA_DIR) {
  const meta = new Map();

  // 1. Senat (`data/senat-bills.json`)
  const senatPath = path.join(dataDir, 'senat-bills.json');
  if (fs.existsSync(senatPath)) {
    const raw = JSON.parse(fs.readFileSync(senatPath, 'utf8'));
    const list = Array.isArray(raw) ? raw : raw.bills ?? [];
    for (const b of list) {
      const stage = String(b.stage ?? '').trim() || 'în consultare la Senat';
      const pending = !CLOSED_STAGE_RE.test(stage);
      meta.set(b.slug, {
        slug: b.slug,
        billId: b.id,
        title: b.officialTitle ?? b.title ?? b.id,
        chamber: 'senat',
        stage,
        // Prima linie din fișa Senatului: „10-12-2026 Înregistrat la Senat pentru dezbatere cu nr.b692”.
        registered: b.timeline?.[0]?.date?.replace(/^(\d{2})-(\d{2})-(\d{4})$/, '$3-$2-$1') ?? null,
        pending,
        url: `${BASE_URL}/legi/${b.slug}`,
        sourceUrl: b.sheetUrl ?? null,
      });
    }
  }

  // 2. Camera Deputaților (`data/cdep/index.json` + `data/cdep/ani/*.json`)
  const addCdep = (p) => {
    if (!p?.slug) return;
    const stage = p.stadiu ?? '';
    const pending = !CLOSED_STAGE_RE.test(stage.trim());
    meta.set(p.slug, {
      slug: p.slug,
      billId: p.numar ?? p.slug,
      title: p.titlu ?? p.numar ?? p.slug,
      chamber: 'camera',
      stage: stage || 'necunoscut',
      stageDate: p.stadiuData ?? null,
      registered: p.inregistrat ?? null,
      pending,
      senat: p.senat ?? null,
      // Un proiect venit de la Senat are o singură pagină, la Senat.
      url: p.senat ? `${BASE_URL}/legi/${p.senat}` : `${BASE_URL}/camera/${p.slug}`,
      sourceUrl: p.url ?? null,
    });
  };
  const cdepIdx = path.join(dataDir, 'cdep', 'index.json');
  if (fs.existsSync(cdepIdx)) {
    for (const p of JSON.parse(fs.readFileSync(cdepIdx, 'utf8')).proiecte ?? []) addCdep(p);
  }
  const cdepAniDir = path.join(dataDir, 'cdep', 'ani');
  if (fs.existsSync(cdepAniDir)) {
    for (const fn of fs.readdirSync(cdepAniDir).filter((x) => x.endsWith('.json')).sort()) {
      for (const p of JSON.parse(fs.readFileSync(path.join(cdepAniDir, fn), 'utf8')).proiecte ?? []) addCdep(p);
    }
  }

  // 3. Proiecte Guvern (`data/guvern/index.json`)
  const guvIdx = path.join(dataDir, 'guvern', 'index.json');
  if (fs.existsSync(guvIdx)) {
    const raw = JSON.parse(fs.readFileSync(guvIdx, 'utf8'));
    const list = Array.isArray(raw) ? raw : raw.items ?? raw.proiecte ?? [];
    for (const g of list) {
      if (!g?.slug) continue;
      meta.set(g.slug, {
        slug: g.slug,
        billId: g.slug,
        title: g.titlu ?? g.slug,
        chamber: 'guvern',
        stage: 'proiect Guvern',
        registered: g.publicat ?? null,
        // Un proiect apărut în Monitorul Oficial nu mai e proiect.
        pending: !g.publicatCa,
        url: `${BASE_URL}/guvern/${g.slug}`,
        sourceUrl: g.pagina ?? null,
      });
    }
  }

  // 4. Legături Camera pentru proiectele de Senat (`data/camera/<slug>.json`) — un proiect B poate fi deja adoptat/respins la Cameră!
  const camLinkDir = path.join(dataDir, 'camera');
  if (fs.existsSync(camLinkDir)) {
    for (const fn of fs.readdirSync(camLinkDir).filter((x) => x.endsWith('.json'))) {
      const c = JSON.parse(fs.readFileSync(path.join(camLinkDir, fn), 'utf8'));
      const existing = meta.get(c.slug);
      if (existing && c.stadiu) {
        existing.stage = `${c.numar ?? ''} · ${c.stadiu}`.trim();
        existing.pending = !CLOSED_STAGE_RE.test(c.stadiu.trim());
      }
    }
  }

  return meta;
}

/** Clasifică operația unui punct de modificare din propoziția sa introductivă (înainte de textul citat). */
export function parseAmendingHeader(unitText) {
  const flat = supNorm(String(unitText ?? '')).trim();
  // Propoziția introductivă se termină la „cuprins:”, „conținut:”, la primul „ / \n\n, sau (pentru abrogări fără text citat) e întreg textul scurt.
  const mIntroEnd = /(?:urm[ăa]torul\s+(?:cuprins|con[țţ]inut)|dup[ăa]\s+cum\s+urmeaz[ăa])\s*:/iu.exec(flat);
  let header;
  let body;
  if (mIntroEnd) {
    const cut = mIntroEnd.index + mIntroEnd[0].length;
    header = flat.slice(0, cut).replace(/\s+/g, ' ').trim();
    body = flat.slice(cut).trim();
  } else {
    const splitQuote = flat.search(/\n\s*[„"«]|\n\n/);
    if (splitQuote > 0) {
      header = flat.slice(0, splitQuote).replace(/\s+/g, ' ').trim();
      body = flat.slice(splitQuote).trim();
    } else if (flat.length <= 450) {
      header = flat.replace(/\s+/g, ' ').trim();
      body = '';
    } else {
      header = flat.slice(0, 350).replace(/\s+/g, ' ').trim();
      body = flat.slice(350).trim();
    }
  }

  // Eliminăm antetul propriu al punctului proiectului („Art. II. -”, „Art.I.-”, „Articol unic -”, „Art. I Legea...”, „10. ”) ca `findRefs(header)` să nu-l citească drept unitate-țintă!
  const headerTargetText = header
    .replace(/^(?:Art(?:icol(?:ul)?)?\.?\s*(?:unic|[IVXL]+(?:\^\d+)?|\d{1,3}(?:\^\d+)?)\s*(?:\.?\s*[-–—.:]\s*|\s+(?=(?:Legea|Ordonan|Hot[ăa]r|Codul|La\s+|Dup[ăa]\s+|Alineat|Articol))))+/iu, '')
    .replace(/^\d{1,3}(?:\^\d+)?\.+\s*/, '')
    .trim();

  // Atenție: `\b` în JS e strict ASCII, deci `abrogă\b` nu potrivește! Folosim `(?![\p{L}\p{N}_])` cu flag `u`.
  let op = 'other';
  if (/(?<![\p{L}\p{N}_])se\s+abrog[ăa](?![\p{L}\p{N}_])/iu.test(headerTargetText)) op = 'abroga';
  else if (
    /(?<![\p{L}\p{N}_])se\s+introduc(?:e)?(?![\p{L}\p{N}_])/iu.test(headerTargetText) ||
    /(?<![\p{L}\p{N}_])se\s+completeaz[ăa](?![\p{L}\p{N}_])[\s\S]{0,120}\bcu\s+(?:un\s+nou|o\s+nou[ăa]|(?:dou[ăa]|trei|patru|cinci|\d+)\s+noi)\s+(?:articol|alineat|liter|punct|capitol|sec[țţ]iun|titlu|anex)/iu.test(headerTargetText)
  ) op = 'introduce';
  else if (/(?<![\p{L}\p{N}_])se\s+modific[ăa](?![\p{L}\p{N}_])/iu.test(headerTargetText)) op = 'modifica';
  else if (/(?<![\p{L}\p{N}_])se\s+completeaz[ăa](?![\p{L}\p{N}_])/iu.test(headerTargetText)) op = 'completeaza';
  else if (/(?<![\p{L}\p{N}_])se\s+prorog[ăa](?![\p{L}\p{N}_])/iu.test(headerTargetText)) op = 'proroga';
  else if (/(?<![\p{L}\p{N}_])sintagma(?![\p{L}\p{N}_]).*(?<![\p{L}\p{N}_])se\s+[îi]nlocui/iu.test(headerTargetText)) op = 'modifica';

  return { header, headerTargetText, body, op };
}

/**
 * Extrage ID-urile exacte ale unităților NOU-INTRODUSE dintr-un antet de tip:
 *  - „După articolul 12 se introduce un nou articol, art. 12^1, cu următorul cuprins:” -> ['art-12^1']
 *  - „La articolul 10, după alineatul (3) se introduc două noi alineate, alin. (3^1) și (3^2)” -> ['art-10/alin-3^1', 'art-10/alin-3^2']
 *  - „La articolul 15 alineatul (2), după litera c) se introduce o nouă literă, lit. c^1)” -> ['art-15/alin-2/lit-c^1']
 *  - „La articolul 2, după punctul 5 se introduce un nou punct, pct. 5^1” -> ['art-2/pct-5^1']
 */
export function extractInsertedUnitIds(header, anchorIds = []) {
  const h = supNorm(header);
  const mIntro =
    /(?:(?<![\p{L}\p{N}_])se\s+introduc(?:e)?(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}_])se\s+completeaz[ăa](?![\p{L}\p{N}_])[\s\S]{0,100}?\bcu\s+(?=(?:un\s+nou|o\s+nou[ăa]|(?:dou[ăa]|trei|patru|cinci|\d+)\s+noi)\s+(?:articol|alineat|liter|punct|capitol|sec[țţ]iun)))([\s\S]+?)(?:,?\s*(?:cu\s+urm[ăa]torul\s+(?:cuprins|con[țţ]inut)|av[âa]nd\s+urm[ăa]torul\s+(?:cuprins|con[țţ]inut)|care\s+va\s+avea\s+urm[ăa]torul)\s*:?|$)/iu.exec(h);
  if (!mIntro) return [];
  // „se completează cu un nou articol, după articolul 13” (Pl-x 576/2025): 13 e vecinul, nu numărul nou.
  const clause = mIntro[1]
    .replace(/dup[ăa]\s+(?:art|alin|lit|pct|punct)[^,]*?(?=,|\s+(?:un|o|dou[ăa]|trei|patru|cinci)\s|$)/giu, '')
    .trim();
  const beforeIntro = h.slice(0, mIntro.index);

  // Prefix părinte (ex. `art-10` sau `art-15/alin-2`) din partea dinainte de „după ...”
  const anchorTop = anchorIds[0]?.split('/')[0] ?? null;
  const mArtCtx = /\b(?:La\s+)?art(?:icolul|\.)\s*(\d{1,4}(?:\^\d+)?|[IVXL]+(?:\^\d+)?)(?![\p{L}\p{N}])/iu.exec(beforeIntro);
  const ctxArt = mArtCtx ? `art-${idPart(mArtCtx[1])}` : anchorTop;
  const mAlinCtx = /\balin(?:eatul|\.)?\s*\((\d{1,3}(?:\^\d+)?)\)(\^\d+)?/iu.exec(beforeIntro.split(/dup[ăa]\s+/iu)[0] ?? '');
  const ctxAlin = mAlinCtx ? `alin-${idPart(mAlinCtx[1] + (mAlinCtx[2] ?? ''))}` : null;
  const mPctCtx = /\bp(?:unctul|ct\.?)\s*(\d{1,3}(?:\^\d+)?)(?![\p{L}\p{N}])/iu.exec(beforeIntro.split(/dup[ăa]\s+/iu)[0] ?? '');
  const ctxPct = mPctCtx ? `pct-${idPart(mPctCtx[1])}` : null;

  const out = [];

  // 1. Articole noi: „un nou articol, art. 12^1” / „articolul 3^1” / „două noi articole, art. 12^1 și 12^2” (respingem erori OCR gen `30t` fără backtracking!)
  if (/articol(?:e|ul)?(?![\p{L}\p{N}])/iu.test(clause)) {
    const mArtList = /(?<![\p{L}\p{N}])art(?:icol(?:ul|ele)?|\.)\s+((?:\d{1,4}(?:\^\d+)?(?![\p{L}\p{N}])(?:\s*(?:,|și|şi|-|–)\s*(?:art\.?\s*)?\d{1,4}(?:\^\d+)?(?![\p{L}\p{N}]))*))/iu.exec(clause);
    if (mArtList) {
      for (const m of mArtList[1].matchAll(/(?<![\p{L}\p{N}])\d{1,4}(?:\^\d+)?(?![\p{L}\p{N}])/giu)) {
        out.push(`art-${idPart(m[0])}`);
      }
      if (out.length) return [...new Set(out)];
    }
  }

  // 2. Alineate noi: „un nou alineat, alin. (3^1)” / „alin. (2)^1” / „alin. (3^1) și (3^2)”
  if (/alineat(?:e)?(?![\p{L}\p{N}])/iu.test(clause) && ctxArt) {
    const mAlList = /(?<![\p{L}\p{N}])alin\.?\s*((?:\(\d{1,3}(?:\^\d+)?\)(?:\^\d+)?(?:\s*(?:,|și|şi|-|–)\s*(?:alin\.?\s*)?\(\d{1,3}(?:\^\d+)?\)(?:\^\d+)?)*))/iu.exec(clause);
    if (mAlList) {
      for (const m of mAlList[1].matchAll(/\((\d{1,3}(?:\^\d+)?)\)(\^\d+)?/g)) {
        out.push(`${ctxArt}/alin-${idPart(m[1] + (m[2] ?? ''))}`);
      }
      if (out.length) return [...new Set(out)];
    }
  }

  // 3. Litere noi: „o nouă literă, lit. c^1)” / „lit. h) și i)”
  if (/liter[ăae](?![\p{L}\p{N}])/iu.test(clause) && ctxArt) {
    const mLitList = /(?<![\p{L}\p{N}])lit\.?\s*([a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?\)(?:\s*(?:,|și|şi|-|–)\s*(?:lit\.?\s*)?[a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?\))*)/iu.exec(clause);
    if (mLitList) {
      const parent = [ctxArt, ctxAlin, ctxPct].filter(Boolean).join('/');
      // „după litera t) se introduce o nouă literă, lit. t)” (Pl-x 324/2025, Pl-x 502/2026): în PDF scrie „lit. ț)”, dar
      // textul recunoscut automat pierde virgula. Nimeni nu adaugă o literă după ea însăși.
      const after = /dup[ăa]\s+lit(?:era|\.)?\s*([st])\)/iu.exec(beforeIntro)?.[1]?.toLowerCase();
      for (const m of mLitList[1].matchAll(/([a-z\u0103\u00e2\u00ee\u0219\u021b](?:\^\d+)?)\)/giu)) {
        const letter = m[1].toLowerCase();
        out.push(`${parent}/lit-${letter === after ? { s: 'ș', t: 'ț' }[letter] : letter}`);
      }
      if (out.length) return [...new Set(out)];
    }
  }

  // 4. Puncte noi: „un nou punct, pct. 5^1”
  if (/punct(?:e)?(?![\p{L}\p{N}])/iu.test(clause) && ctxArt) {
    const mPctList = /(?<![\p{L}\p{N}])pct\.?\s*(\d{1,3}(?:\^\d+)?(?:\s*(?:,|și|şi|-|–)\s*(?:pct\.?\s*)?\d{1,3}(?:\^\d+)?)*)/iu.exec(clause);
    if (mPctList) {
      const parent = ctxAlin ? `${ctxArt}/${ctxAlin}` : ctxArt;
      for (const m of mPctList[1].matchAll(/\d{1,3}(?:\^\d+)?/g)) {
        out.push(`${parent}/pct-${idPart(m[0])}`);
      }
      if (out.length) return [...new Set(out)];
    }
  }

  return [];
}

/**
 * Detectează trimiterile istorice / retrospective legitime din corpul unui proiect nou
 * (ex. „zonele de aplicare a Decretului-lege nr. 115/1938” sau enumerări de contracte „încheiate potrivit: a) Legea 263/2010; ... c) Legea 360/2023”).
 */
export function isHistoricalOrRetrospectiveRef(sentence, blockText = '') {
  const s = String(sentence ?? '');
  if (
    /(?:zonele|regiunile|teritoriile)\s+de\s+aplicare\s+a\s+Decretului(?:-lege)?/iu.test(s) ||
    /(?<!\p{L})(?:repartiza(?:t|ta|te|ți|tă|rea|rii)|[îi]ncadra(?:t|te|ți|tă)|titulariza(?:t|te|ți|tă)|echivala(?:t|te|tă)|dob[âa]ndit[ăe]?|reangajat\p{L}*)(?:\s+[^\s.;]+){0,6}?\s+(?:[îi]n\s+(?:baza|temeiul)|conform|potrivit)\s+(?:prevederilor\s+)?art(?!\p{L})/iu.test(s) ||
    /(?:regiunile|zonele)\s+(?:de\s+carte\s+funciar[ăa]\s+supuse|unde\s+au\s+fost\s+aplicate\s+prevederile)/iu.test(s) ||
    /(?:contracte(?:le|lor)?|drepturi(?:le|lor)?|raporturi(?:le|lor)?|pensii(?:le|lor)?|acte(?:le|lor)?|cerer(?:ile|ilor))\s+[^\n.]{0,120}\b(?:[îi]ncheiat[eă]|dob[âa]ndit[eă]|stabilit[eă]|emise|n[ăa]scut[eă]|deschis[eă]|depus[eă])\s+(?:p[âa]n[ăa]\s+la|anterior|sub\s+imperiul|[îi]n\s+perioada|[îi]ncep[âa]nd\s+cu|potrivit|[îi]n\s+baza|[îi]n\s+temeiul)/iu.test(
      s,
    )
  ) {
    return true;
  }
  const trimmed = s.trim();
  if (/^(?:[a-z]\)|\d+[.)])\s+/iu.test(trimmed) && blockText) {
    const pos = blockText.indexOf(trimmed.slice(0, Math.min(48, trimmed.length)));
    if (pos > 0) {
      const before = blockText.slice(Math.max(0, pos - 420), pos);
      const mStem = /([^\n]+:\s*)(?:[a-z]\)|[0-9]+[.)]|[\s\S])*$/iu.exec(before);
      const stem = mStem ? mStem[1] : before.slice(-240);
      if (
        /(?:contracte(?:le|lor)?|drepturi(?:le|lor)?|perioade(?:le|lor)?|stagii(?:le|lor)?|acte(?:le|lor)?|raporturi(?:le|lor)?|pensii(?:le|lor)?)\b[^\n]{0,140}(?:[îi]ncheiat[eă]|dob[âa]ndit[eă]|realizat[eă]|stabilit[eă]|emise|[îi]nregistrat[eă]|deschis[eă])\s+(?:potrivit|[îi]n\s+baza|[îi]n\s+temeiul|sub\s+imperiul|anterior|p[âa]n[ăa]\s+la|[îi]n\s+perioada)/iu.test(
          stem,
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * O listă goală de acte („Hotărârea Guvernului nr. 982/1998; Ordonanța de urgență a Guvernului nr. 1/2017; …”), ca în
 * tabelele inventarului domeniului public: arată prin ce acte a trecut un teren, nu trimite la ele.
 */
export function isActList(sentence) {
  const s = String(sentence ?? '');
  const acts = s.match(/(?:Legea|Ordonan[țţ]a(?:\s+de\s+urgen[țţ][ăa])?(?:\s+a)?(?:\s+Guvernului)?|Hot[ăa]r[âa]rea(?:\s+Guvernului)?|Decretul)\s+(?:nr\.?\s*)?[\d.]+\/\d{4}\s*(?:;|$)/giu) ?? [];
  return acts.length >= 2 && !/(?<!\p{L})(?:potrivit|conform|prev[ăa]zut\p{L}*|prevederi\p{L}*|dispozi[țţ]ii\p{L}*|temeiul|baza|aplic\p{L}*|se)(?!\p{L})/iu.test(s);
}

/** Expresie pentru identificarea clauzelor de renumerotare explicită („devine”, „se renumerotează ca/drept/în”). */
export const RENUMBER_CLAUSE_RE =
  /(?<![\p{L}\p{N}_])(?:devine|devin|se\s+renumeroteaz[ăa]\s+(?:ca|drept|[îi]n))(?![\p{L}\p{N}_])/iu;

/** Extrage perechi (actSlug -> maxRepubYear) din antetul unui proiect (ex. „Legea nr. 35/1994 ..., republicată în MO nr. 507 din 7 iulie 2008”). */
export function extractBillRepublicationYears(billText, actIndex) {
  const out = new Map();
  if (!billText) return out;
  const REPUB_TAIL_RE = /^[\s\S]{0,280}?(?<![\p{L}\p{N}_])republicat[ăa](?![\p{L}\p{N}_])[\s\S]{0,180}?\b(19\d{2}|20\d{2})\b/iu;
  for (const m of findActMentions(billText, actIndex)) {
    if (!m.act) continue;
    const textAct = actIndex.textTargetOf(m.act) ?? m.act;
    const rawTail = billText.slice(m.end, m.end + 480);
    const cut = rawTail.search(/\n\s*\n|:\s*\n/);
    const tail = cut >= 0 ? rawTail.slice(0, cut) : rawTail;
    const rm = REPUB_TAIL_RE.exec(tail);
    if (!rm) continue;
    const repubYear = Number(rm[1]);
    if (repubYear <= (textAct.year || 0) || repubYear > 2027) continue;
    const prev = out.get(textAct.slug) ?? 0;
    if (repubYear > prev) out.set(textAct.slug, repubYear);
  }
  return out;
}

/**
 * O lege sau o ordonanță „abrogată” de un ordin ori de o hotărâre a Guvernului: un act mai mic nu poate abroga unul mai mare,
 * deci nota portalului e greșită. La art. 3 alin. (1) din OG nr. 18/2009, portalul trimite la art. 34 din anexa Ordinului nr.
 * 1.066/2025, care nu abrogă nimic.
 */
export function repealedFromBelow(target, blame) {
  return /^(?:lege|oug|og|cod|decret-lege)(?:-|$)/.test(target?.kind ?? '') && /^(?:ordin|hg|hotarare)-/.test(blame?.broken_by_slug ?? '');
}

/**
 * „alin. (41)” lipsește, dar „alin. (4^1)” există: documentul și-a pierdut indicii, nu trimite la nimic greșit.
 * `has`: există unitatea în lege?
 */
export function lostSuperscript(uid, has) {
  const segs = uid.split('/');
  return segs.some((seg, i) => {
    const m = /^(art|alin|pct)-(\d{1,3})(\d)$/.exec(seg);
    return Boolean(m) && has([...segs.slice(0, i), `${m[1]}-${m[2]}^${m[3]}`, ...segs.slice(i + 1)].join('/'));
  });
}

/** Citește textul principal al unui proiect din `data/texts/<slug>/` pentru formularul preferat. */
export function readBillFormText(slug, preferredForm = null, dataDir = DEFAULT_DATA_DIR) {
  const dir = path.join(dataDir, 'texts', slug);
  if (!fs.existsSync(dir)) return '';
  const formMap = {
    camera: 'forma_camera.txt',
    senat: 'forma_senat.txt',
    initiator: 'forma_initiatorului.txt',
  };
  const order = preferredForm && formMap[preferredForm]
    ? [formMap[preferredForm], 'forma_camera.txt', 'forma_senat.txt', 'forma_initiatorului.txt']
    : ['forma_camera.txt', 'forma_senat.txt', 'forma_initiatorului.txt'];
  for (const fn of order) {
    const p = path.join(dir, fn);
    if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8');
  }
  return '';
}

/** Actele numite cu număr și an („nr.102/1992”, „nr.123 din 27 mai 2008”) → „102/1992”. */
const actNumbers = (s) =>
  new Set(
    [...String(s ?? '').matchAll(/(?<!\d)(?<!\d\.)(\d{1,3}\.\d{3}|\d{1,4})(?:\s*\/\s*|\s+din\s+(?:\d{1,2}\s+\p{L}+\s+)?)((?:19|20)\d{2})(?!\d)/gu)].map(
      (m) => `${m[1].replace('.', '')}/${m[2]}`,
    ),
  );

/**
 * Textul păstrat e al altui proiect? Titlul oficial numește legea schimbată, iar textul nu pomenește nicăieri niciuna dintre
 * legile din titlu. La 18 proiecte din 2022, PDF-urile erau ale proiectului din 2021 cu același număr de la Senat: Pl-x
 * 119/2022 (Legea nr. 102/1992, stema țării) avea textul PL-x 242/2021. Proiectul revine singur când îi vine textul.
 */
export function hasForeignText(title, formText) {
  const named = actNumbers(title);
  if (!named.size || !formText) return false;
  const inText = actNumbers(formText);
  return ![...named].some((n) => inText.has(n));
}

/**
 * Rulează linterul de proiecte de lege pe `data/citari/` și `data/texts/` împotriva arhivei actelor. `sources` înlocuiește
 * proiectele din `data/citari/`: [{ slug, meta, cit, text, day }], cu punctele în forma din citari (ministere.mjs). `day`:
 * ziua la care se citește legea, pentru un proiect devenit între timp act. `files: false` nu scrie nimic pe disc.
 */
export function runBillLint({
  acteDir = DEFAULT_ACTE_DIR,
  dataDir = DEFAULT_DATA_DIR,
  outDir = DEFAULT_OUT_DIR,
  includeClosed = false,
  includeGuvern = false,
  sources = null,
  files: writeFiles = true,
  log = console.log,
} = {}) {
  const t0 = Date.now();
  const store = openStore(acteDir);
  try {
    const metaRows = Object.fromEntries(store.meta.prepare('SELECT key, value FROM meta').all().map((r) => [r.key, r.value]));
    const dataDate = metaRows.data_date ?? '2026-11-27';
    const actIndex = buildActIndex(store.meta);
    const billMeta = loadBillMetadata(dataDir);

    const targetCache = new Map();
    // Ziua la care se citește legea pentru proiectul de acum; null = forma de azi.
    let asOf = null;
    function loadTarget(actId) {
      const act = actIndex.getAct(actId);
      const textAct = actIndex.textTargetOf(act);
      if (!textAct) return null;
      const cacheKey = `${textAct.id}@${asOf ?? ''}`;
      if (targetCache.has(cacheKey)) return targetCache.get(cacheKey);
      const latest = store.latestDoc(textAct.id, asOf);
      if (!latest) {
        targetCache.set(cacheKey, null);
        return null;
      }
      const parsed = parseDocument(latest.doc, store.units(latest.doc));
      const chMain = actIndex.confirmedChangesIn.get(textAct.id);
      const adopting = actIndex.adoptingActOf(textAct);
      const chAdopt = adopting ? actIndex.confirmedChangesIn.get(adopting.id) : null;
      const totalChanges = (chMain?.count ?? 0) + (chAdopt?.count ?? 0);
      const unconsolidatedWithAmendments = latest.source === 'published' && totalChanges > 0;
      const entry = {
        textAct,
        latest,
        parsed,
        unconsolidatedWithAmendments,
        docSource: latest.source,
        integrated: latest.version?.integrated ?? null,
        validFrom: latest.version?.valid_from ?? latest.doc.as_of ?? null,
      };
      targetCache.set(cacheKey, entry);
      return entry;
    }
    /** Actul era abrogat în ziua la care îl citim? Întoarce cine l-a abrogat, sau null. */
    function repealedBy(act) {
      if (actIndex.effectiveStatusOf(act)?.status !== 'abrogat') return null;
      const blame = blameTracer.traceActBreak(act, dataDate);
      const since = blame.broken_on ?? blame.published_on;
      return asOf && since && since > asOf ? null : blame;
    }

    // Legea republicată după ultima formă din arhivă și-a schimbat numerotarea: „art. 18 alin. (4)” din Legea nr. 16/2000 e, în
    // forma noastră din august 2020, art. 19 alin. (5); legea a fost republicată în septembrie.
    const qRepublished = store.meta.prepare("SELECT max(mo_date) d FROM publications WHERE act_id = ? AND kind = 'republicare'");
    const republishedAfter = (entry) => {
      const d = qRepublished.get(entry.textAct.id)?.d;
      return Boolean(d && entry.validFrom && d > entry.validFrom && (!asOf || d <= asOf));
    };

    const redirectFinder = createRedirectFinder(store, actIndex, (id) => loadTarget(id)?.parsed ?? null);
    const blameTracer = createBlameTracer(store, actIndex);

    const citariDir = path.join(dataDir, 'citari');
    const files = sources ?? fs.readdirSync(citariDir).filter((f) => f.endsWith('.json')).sort().map((f) => ({ slug: f.replace(/\.json$/, '') }));

    const stats = {
      total_citari_files: files.length,
      pending_bills_linted: 0,
      closed_bills_skipped: 0,
      by_chamber: { senat: 0, camera: 0, guvern: 0, other: 0 },
      points_scanned: 0,
      points_by_op: { modifica: 0, introduce: 0, abroga: 0, completeaza: 0, proroga: 0, other: 0 },
      skipped_unconsolidated_target: 0,
      skipped_stale_republication_target: 0,
      skipped_historical_ref: 0,
      skipped_suspect_abrogat: 0,
      skipped_foreign_text: [],
      findings_by_check: {},
    };

    const findings = [];
    const dedup = new Set();

    function pushFinding(key, obj) {
      if (dedup.has(key)) return;
      dedup.add(key);
      obj.id = `BL-${String(findings.length + 1).padStart(4, '0')}`;
      findings.push(obj);
      stats.findings_by_check[obj.check] = (stats.findings_by_check[obj.check] ?? 0) + 1;
    }

    // Ordonăm unitățile unui proiect în ordinea lor naturală (Art. I pct. 1, 2, ... 10) pentru overlay secvențial
    const sortUnitKey = (k) => {
      const m = /^art-([a-z0-9^]+)(?:\/pct-(\d+))?/i.exec(k);
      if (k === 'preambul') return [-1, 0, k];
      if (!m) return [9999, 9999, k];
      return [m[1] === 'unic' ? 0 : m[1].length, Number(m[2] ?? 0), k];
    };

    for (const src of files) {
      const { slug } = src;
      asOf = src.day ?? null;
      const bm = src.meta ?? billMeta.get(slug) ?? {
        slug,
        billId: slug,
        title: slug,
        chamber: slug.startsWith('b') ? 'senat' : slug.startsWith('plx') ? 'camera' : slug.startsWith('guv') ? 'guvern' : 'other',
        stage: 'necunoscut',
        pending: true,
        url: slug.startsWith('plx') ? `${BASE_URL}/camera/${slug}` : `${BASE_URL}/legi/${slug}`,
      };
      if (!src.cit && ((!bm.pending && !includeClosed) || (bm.chamber === 'guvern' && !includeGuvern))) {
        stats.closed_bills_skipped++;
        continue;
      }

      const cit = src.cit ?? JSON.parse(fs.readFileSync(path.join(citariDir, `${slug}.json`), 'utf8'));
      const own = cit.own ?? {};
      const formOrder = ['camera', 'senat', 'initiator'];
      const pickedForm = formOrder.find((k) => own[k] && Object.keys(own[k]).length) ?? Object.keys(own)[0];
      if (!pickedForm) continue;
      const billFormText = src.text ?? readBillFormText(slug, pickedForm, dataDir);
      if (!src.cit && hasForeignText(bm.title, billFormText)) {
        stats.skipped_foreign_text.push(slug);
        continue;
      }

      stats.pending_bills_linted++;
      stats.by_chamber[bm.chamber] = (stats.by_chamber[bm.chamber] ?? 0) + 1;

      // Mapăm `cit.acts[idx]` la actele din `gen-40`
      const resolvedActs = (cit.acts ?? []).map((a) => {
        const bySlug = a.acte ? actIndex.bySlug.get(a.acte) : null;
        if (bySlug) return bySlug;
        if (a.portalId && actIndex.getAct(a.portalId)) return actIndex.getAct(a.portalId);
        return null;
      });

      // Extragem anii de republicare din antetul proiectului (ex. „Legea nr. 35/1994, republicată în MO nr. 507 din 7 iulie 2008”)
      // pentru a nu emite fals pozitive când snapshot-ul gen-40 e anterior republicării.
      const billRepubYears = billFormText ? extractBillRepublicationYears(billFormText.slice(0, 8000), actIndex) : new Map();

      function isStaleRepublicationTarget(entry) {
        if (!entry) return false;
        const verYear = entry.validFrom ? Number(String(entry.validFrom).slice(0, 4)) : 0;
        const act = entry.textAct;
        const citedRepubYear = billRepubYears.get(act.slug) ?? 0;
        if (citedRepubYear && (verYear < citedRepubYear || (entry.integrated === 'absent' && verYear <= citedRepubYear))) {
          return true;
        }
        const moYear = act.mo_date ? Number(String(act.mo_date).slice(0, 4)) : 0;
        if (verYear && moYear > verYear && moYear > (act.year || 0)) {
          return true;
        }
        return false;
      }

      const billBlock = {
        slug,
        bill_id: cit.billId ?? bm.billId,
        title: bm.title,
        chamber: bm.chamber,
        stage: bm.stage,
        registered: bm.registered ?? null,
        form: pickedForm,
        url: bm.url,
        source_url: bm.sourceUrl ?? null,
      };

      // Check B1: Act țintă modificat/abrogat este deja `abrogat` (excludem legile de aprobare/respingere a OUG!)
      if (!cit.approval) {
        for (let ai = 0; ai < resolvedActs.length; ai++) {
          const tgt = resolvedActs[ai];
          if (!tgt) continue;
          const eff = actIndex.effectiveStatusOf(tgt);
          const blame = repealedBy(tgt);
          if (!blame) continue;
          if (blame.repeal_suspect) {
            stats.skipped_suspect_abrogat++;
            continue;
          }
          // Verificăm că cel puțin un punct al proiectului chiar vizează acest act (nu doar îl pomenește în expunere/context)
          const unitEntries = Object.entries(own[pickedForm]);
          const amendingPt = unitEntries.find(([, u]) => u.act === ai && /\bse\s+(?:modific|completeaz|abrog|introduc|prorog)/iu.test((u.text ?? '').split('\n')[0]));
          if (!amendingPt) continue;
          const [ptId, ptObj] = amendingPt;
          const redirect = redirectFinder.findRedirect(tgt);
          const adopting = actIndex.adoptingActOf(tgt);
          pushFinding(`B1:${slug}:${tgt.id}`, {
            check: 'bill_amends_repealed_act',
            severity: redirect ? 'warning' : 'error',
            bill: { ...billBlock, unit_id: ptId, unit_label: ptObj.label ?? ptId },
            target: {
              act_id: tgt.id,
              slug: tgt.slug,
              url: `${BASE_URL}/acte/${tgt.slug}`,
              cite: adopting ? `${tgt.code_name ?? tgt.cite} (${adopting.cite})` : tgt.cite,
              status: eff.status,
              unit_id: null,
            },
            quote: (ptObj.text ?? '').split('\n')[0].slice(0, 420),
            redirect,
            blame: { ...blame, ...(blame.broken_by_slug ? { broken_by_url: `${BASE_URL}/acte/${blame.broken_by_slug}` } : {}) },
          });
        }
      }

      // Overlay secvențial per proiect: ce unități au fost adăugate/eliminate/renumerotate de punctele aceluiași proiect
      const addedByBill = new Set(); // `${actId}:${unitId}`
      const removedByBill = new Set();
      const renumberedByBill = new Set(); // ex. „Art. 85^2 devine art. 85^3” eliberează `art-85^2` pentru inserare!

      const unitEntries = Object.entries(own[pickedForm]).sort(([a], [b]) => {
        const ka = sortUnitKey(a);
        const kb = sortUnitKey(b);
        return ka[0] - kb[0] || ka[1] - kb[1] || String(ka[2]).localeCompare(String(kb[2]));
      });

      // Pre-scanare: detectăm unitățile renumerotate („X devine Y”) și cheile părinte cu subpuncte (`art-i` când există `art-i/pct-1`)
      const hasSubPoints = new Set();
      for (const [k, u] of unitEntries) {
        if (k.includes('/')) hasSubPoints.add(k.split('/')[0]);
        const tAct = u.act != null ? resolvedActs[u.act] : null;
        const tTxt = tAct ? (loadTarget(tAct.id)?.textAct ?? tAct) : null;
        if (!tTxt) continue;
        const { headerTargetText: hTT } = parseAmendingHeader(u.text ?? '');
        const mRen = RENUMBER_CLAUSE_RE.exec(hTT);
        if (mRen) {
          for (const r of findRefs(hTT.slice(0, mRen.index))) {
            for (const uid of refIds(r)) renumberedByBill.add(`${tTxt.id}:${uid}`);
          }
        }
      }

      for (const [ptId, ptObj] of unitEntries) {
        stats.points_scanned++;
        const rawText = String(ptObj.text ?? '');
        const { header, headerTargetText, body, op } = parseAmendingHeader(rawText);
        stats.points_by_op[op] = (stats.points_by_op[op] ?? 0) + 1;

        const targetAct = ptObj.act != null ? resolvedActs[ptObj.act] : null;
        const targetEntry = targetAct ? loadTarget(targetAct.id) : null;
        const targetTextAct = targetEntry?.textAct ?? targetAct;
        const targetEff = targetAct ? actIndex.effectiveStatusOf(targetAct) : null;
        const targetDead = targetAct ? Boolean(repealedBy(targetAct)) : false;

        // Colectăm unitățile țintă menționate în antetul punctului (doar cele din `ptObj.refs` pentru `ptObj.act`)
        const targetRefIds = [];
        for (const r of ptObj.refs ?? []) {
          if (r.act === ptObj.act && Array.isArray(r.ids)) {
            targetRefIds.push(...r.ids);
          }
        }
        const uniqueTargetIds = [...new Set(targetRefIds)];

        // „La anexa nr. 6 articolul 8” (Pl-x 160/2025): articolele unei anexe nu sunt cele din corpul legii.
        const isAnnexScoped = /^(?:La|[ÎI]n)\s+anex[aă](?![\p{L}\p{N}])/iu.test(headerTargetText);

        // Check B3: Coliziune la inserare (`se introduce art. 12^1 / alin. (3^1) / lit. d^1)`)
        if (op === 'introduce' && !isAnnexScoped && targetEntry && !targetDead) {
          if (isStaleRepublicationTarget(targetEntry)) {
            stats.skipped_stale_republication_target++;
          } else {
            const insertedIds = extractInsertedUnitIds(headerTargetText, uniqueTargetIds);
            for (const insId of insertedIds) {
              const ovKey = `${targetTextAct.id}:${insId}`;
              const chk = checkUnitPath(targetEntry.parsed, insId);
              // Pentru alineate, cerem ca `alin-N` să existe EXPLICIT ca nod copil (evităm potrivirile pe alineate nenumerotate pre-2000!)
              const segs = insId.split('/');
              let explicitExists = chk.status === 'ok';
              if (explicitExists && segs.length >= 2 && segs[1].startsWith('alin-')) {
                const topU = targetEntry.parsed.mainById.get(segs[0]);
                explicitExists = Boolean(topU?.parsed?.root?.children?.some((c) => c.id === segs[1]));
              }
              if (explicitExists && !removedByBill.has(ovKey) && !renumberedByBill.has(ovKey)) {
                const adopting = actIndex.adoptingActOf(targetTextAct);
                pushFinding(`B3:${slug}:${ptId}:${targetTextAct.id}:${insId}`, {
                  check: 'bill_insert_collision',
                  severity: 'error',
                  bill: { ...billBlock, unit_id: ptId, unit_label: ptObj.label ?? ptId, op },
                  target: {
                    act_id: targetTextAct.id,
                    slug: targetTextAct.slug,
                    url: `${BASE_URL}/acte/${targetTextAct.slug}`,
                    cite: adopting ? `${targetTextAct.code_name ?? targetTextAct.cite} (${adopting.cite})` : targetTextAct.cite,
                    status: targetEff?.status ?? targetTextAct.status,
                    unit_id: insId,
                    integrated: targetEntry.integrated,
                    valid_from: targetEntry.validFrom,
                    existing_text: chk.text?.slice(0, 320) ?? null,
                    taken: blameTracer.traceUnitAdded(targetTextAct, insId),
                  },
                  quote: header.slice(0, 420),
                });
              }
              addedByBill.add(ovKey);
            }
          }
        }

        // Check B2: Punctul modifică / abrogă / completează / prorogă o unitate deja abrogată sau inexistentă
        if (
          (op === 'modifica' || op === 'abroga' || op === 'completeaza' || op === 'proroga') &&
          targetEntry &&
          !targetDead &&
          !cit.approval
        ) {
          if (isStaleRepublicationTarget(targetEntry)) {
            stats.skipped_stale_republication_target++;
            continue;
          }
          // Extragem unitățile vizate strict din `headerTargetText` (fără „Art. II -”, fără „În tot cuprinsul...”, fără anexe și fără ținta nouă de după „devine” / „se renumerotează ca”)
          const isWholeActPhraseReplace = /\b[îi]n\s+tot\s+cuprinsul\b/iu.test(headerTargetText);
          const isActLevelHeader =
            isWholeActPhraseReplace ||
            isAnnexScoped ||
            /^(?:Legea|Ordonan[țţ]a|Hot[ăa]r[âa]rea|Codul)\b[^:]{0,220}se\s+(?:modific|completeaz)/iu.test(headerTargetText);
          const mRenCut = RENUMBER_CLAUSE_RE.exec(headerTargetText);
          const targetClause = mRenCut ? headerTargetText.slice(0, mRenCut.index) : headerTargetText;
          const headerRefs = isActLevelHeader ? [] : findRefs(targetClause).flatMap((r) => (isInsideActTitle(targetClause.slice(0, r.start)) ? [] : refIds(r)));
          // Ignorăm articolele romane dacă actul țintă are numerotare arabă (ex. `art. I` din proiect)
          const idsToCheck = [...new Set(headerRefs)].filter((uid) => {
            if (uid === 'art-unic' && targetEntry.parsed.mainUnits.length > 2) return false;
            if (/^art-[ivxl]+(?:\^\d+)?(?:\/|$)/.test(uid) && targetEntry.parsed.numbering === 'arabic') return false;
            return true;
          });
          for (const uid of idsToCheck) {
            const ovKey = `${targetTextAct.id}:${uid}`;
            if (addedByBill.has(ovKey)) continue;
            const chk = checkUnitPath(targetEntry.parsed, uid);
            if (chk.status === 'ok' || chk.status === 'ambiguous' || chk.status === 'incomplete_annexes') {
              if (op === 'abroga') removedByBill.add(ovKey);
              continue;
            }
            if (chk.status === 'missing' && targetEntry.unconsolidatedWithAmendments) {
              stats.skipped_unconsolidated_target++;
              continue;
            }
            const checkName = chk.status === 'repealed' ? 'bill_targets_repealed_unit' : 'bill_targets_missing_unit';
            const blame = blameTracer.traceUnitBreak(targetTextAct, uid, chk);
            if (chk.status === 'repealed' && repealedFromBelow(targetTextAct, blame)) {
              stats.skipped_lower_rank = (stats.skipped_lower_rank ?? 0) + 1;
              continue;
            }
            const adopting = actIndex.adoptingActOf(targetTextAct);
            pushFinding(`B2:${slug}:${ptId}:${targetTextAct.id}:${uid}`, {
              check: checkName,
              severity: chk.status === 'repealed' ? 'error' : 'warning',
              bill: { ...billBlock, unit_id: ptId, unit_label: ptObj.label ?? ptId, op },
              target: {
                act_id: targetTextAct.id,
                slug: targetTextAct.slug,
                url: `${BASE_URL}/acte/${targetTextAct.slug}`,
                cite: adopting ? `${targetTextAct.code_name ?? targetTextAct.cite} (${adopting.cite})` : targetTextAct.cite,
                status: targetEff?.status ?? targetTextAct.status,
                unit_id: uid,
                doc_source: targetEntry.docSource,
                integrated: targetEntry.integrated,
                valid_from: targetEntry.validFrom,
                unit_text: chk.text?.slice(0, 320) ?? null,
              },
              quote: header.slice(0, 420),
              blame: { ...blame, ...(blame.broken_by_slug ? { broken_by_url: `${BASE_URL}/acte/${blame.broken_by_slug}` } : {}) },
            });
          }
        }

        // Check B4: Textul NOU propus de proiect (corpul citat al modificării sau corpul unui proiect autonom) citează un act/unitate moartă!
        // Sărim nodul părinte (`art-i`) dacă are subpuncte (`art-i/pct-1` etc.) ca să nu dublăm același citat.
        const newText =
          hasSubPoints.has(ptId) ? '' :
          targetAct && (op === 'modifica' || op === 'introduce' || op === 'completeaza') ? body :
          !targetAct ? rawText : '';
        if (newText.length >= 20 && !cit.approval) {
          // Curățăm ghilimelele exterioare ca `extractReferences` să nu considere corpul citat drept `isInsideAmendmentQuote`
          const cleanedNew = newText.replace(/[„”«»"]/g, ' ');
          const fakeSource = targetAct ?? { id: -1, slug, kind: 'lege' };
          const { refs } = extractReferences(cleanedNew, actIndex, fakeSource, { allowBareInternal: false });
          for (const ref of refs) {
            if (ref.kind !== 'external' || ref.context !== 'active') continue;
            if (isActList(ref.sentence)) {
              stats.skipped_act_list = (stats.skipped_act_list ?? 0) + 1;
              continue;
            }
            if (isHistoricalOrRetrospectiveRef(ref.sentence, cleanedNew)) {
              stats.skipped_historical_ref++;
              continue;
            }
            const rTgt = ref.targetAct;
            const rEff = actIndex.effectiveStatusOf(rTgt);

            const deadBy = repealedBy(rTgt);
            if (deadBy) {
              const blame = deadBy;
              if (blame.repeal_suspect) continue;
              const uid = ref.unitIds?.[0] ?? null;
              const redirect = redirectFinder.findRedirect(rTgt, uid);
              // Raportăm în B4 doar trimiterile rupte FĂRĂ redirecționare (precizie maximă pentru un linter de proiecte!)
              if (redirect) continue;
              const adopting = actIndex.adoptingActOf(rTgt);
              pushFinding(`B4_act:${slug}:${rTgt.id}:${uid ?? ''}`, {
                check: 'bill_introduces_broken_ref',
                subcheck: 'repealed_act',
                severity: 'error',
                bill: { ...billBlock, unit_id: ptId, unit_label: ptObj.label ?? ptId, op },
                target: {
                  act_id: rTgt.id,
                  slug: rTgt.slug,
                  url: `${BASE_URL}/acte/${rTgt.slug}`,
                  cite: adopting ? `${rTgt.code_name ?? rTgt.cite} (${adopting.cite})` : rTgt.cite,
                  status: rEff.status,
                  unit_id: uid,
                },
                ref_raw: ref.raw,
                quote: ref.sentence.slice(0, 480),
                blame: { ...blame, ...(blame.broken_by_slug ? { broken_by_url: `${BASE_URL}/acte/${blame.broken_by_slug}` } : {}) },
              });
              continue;
            }

            if (!ref.unitIds?.length) continue;
            const rEntry = loadTarget(rTgt.id);
            if (!rEntry) continue;
            for (const uid of ref.unitIds) {
              const rChk = checkUnitPath(rEntry.parsed, uid);
              // Prevederea citată nu există: doar la proiectele ministerelor, citite întregi, și doar când forma legii e sigură,
              // legea nu e schimbată chiar de proiect, iar trimiterea numește legea („din același act” se leagă prea ușor greșit).
              if (rChk.status === 'missing') {
                if (!src.missingRefs || ref.via !== 'explicit_tail' || rEntry.unconsolidatedWithAmendments || (rEntry.docSource === 'consolidated' && rEntry.integrated !== 'confirmed')) continue;
                if (isStaleRepublicationTarget(rEntry) || republishedAfter(rEntry) || resolvedActs.some((a) => a && actIndex.isSameAct(a, rTgt))) continue;
                if (lostSuperscript(uid, (u) => ['ok', 'repealed'].includes(checkUnitPath(rEntry.parsed, u).status))) continue;
              } else if (rChk.status !== 'repealed') continue;
              const blame = blameTracer.traceUnitBreak(rEntry.textAct, uid, rChk);
              if (repealedFromBelow(rEntry.textAct, blame)) {
                stats.skipped_lower_rank = (stats.skipped_lower_rank ?? 0) + 1;
                continue;
              }
              if (redirectFinder.findUnitRedirect(rEntry.textAct, uid, blame.broken_by_id)) continue;
              const adopting = actIndex.adoptingActOf(rEntry.textAct);
              pushFinding(`B4_unit:${slug}:${rEntry.textAct.id}:${uid}`, {
                check: 'bill_introduces_broken_ref',
                subcheck: rChk.status === 'missing' ? 'missing_unit' : 'repealed_unit',
                severity: 'error',
                bill: { ...billBlock, unit_id: ptId, unit_label: ptObj.label ?? ptId, op },
                target: {
                  act_id: rEntry.textAct.id,
                  slug: rEntry.textAct.slug,
                  url: `${BASE_URL}/acte/${rEntry.textAct.slug}`,
                  cite: adopting ? `${rEntry.textAct.code_name ?? rEntry.textAct.cite} (${adopting.cite})` : rEntry.textAct.cite,
                  status: rEff?.status ?? rEntry.textAct.status,
                  unit_id: uid,
                  unit_text: rChk.text?.slice(0, 260) ?? null,
                },
                ref_raw: ref.raw,
                quote: ref.sentence.slice(0, 480),
                blame: { ...blame, ...(blame.broken_by_slug ? { broken_by_url: `${BASE_URL}/acte/${blame.broken_by_slug}` } : {}) },
              });
            }
          }
        }
      }
    }

    if (writeFiles) {
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'bill-lint.ndjson'), findings.map((f) => JSON.stringify(f)).join('\n') + (findings.length ? '\n' : ''), 'utf8');
    }

    const distinctBillsFlagged = new Set(findings.map((f) => f.bill.slug)).size;
    const runtimeMs = Date.now() - t0;
    const summary = {
      generated_at: new Date().toISOString(),
      data_generation: metaRows.generation,
      data_date: dataDate,
      runtime_ms: runtimeMs,
      stats,
      findings_total: findings.length,
      distinct_bills_flagged: distinctBillsFlagged,
    };
    if (writeFiles) fs.writeFileSync(path.join(outDir, 'bill-lint-summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
    log(`[bill-lint] Linted ${stats.pending_bills_linted} pending bills (skipped ${stats.closed_bills_skipped} enacted/closed) in ${(runtimeMs / 1000).toFixed(2)}s -> ${findings.length} findings across ${distinctBillsFlagged} bills.`);
    return { summary, findings };
  } finally {
    store.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { summary, findings } = runBillLint();
  console.log('\n=== BILL LINT SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));
  console.log('\n=== TOP SAMPLES BY CHECK ===');
  for (const chk of Object.keys(summary.stats.findings_by_check)) {
    console.log(`\n--- ${chk} (${summary.stats.findings_by_check[chk]}) ---`);
    for (const f of findings.filter((x) => x.check === chk).slice(0, 6)) {
      console.log(`  [${f.id}] ${f.bill.bill_id} (${f.bill.slug}, ${f.bill.stage}) ${f.bill.unit_id} -> ${f.target.cite} (${f.target.slug}) ${f.target.unit_id ?? '(act)'}`);
      console.log(`     QUOTE: ${f.quote.slice(0, 220)}`);
      if (f.target.existing_text) console.log(`     EXISTING: ${f.target.existing_text.replace(/\n/g,' / ').slice(0, 160)}`);
      if (f.blame?.broken_by_cite) console.log(`     BLAME: ${f.blame.broken_by_cite} (${f.blame.broken_on})`);
    }
  }
}
