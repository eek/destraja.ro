// Detectarea clauzelor de redirecționare („trimiterile la Legea X se consideră a fi făcute la ...”),
// identificarea actului și datei care au produs ruptura (blame tracing), și detectarea trimiterilor
// introduse DUPĂ ruptură (inserted-after-break).

import { register } from 'node:module';
import { parseDocument, checkUnitPath } from './doc.mjs';
import { REDIRECT_EFFECT, findActMentions, sentenceBounds } from './resolver.mjs';
import { createDates } from './vigoare.mjs';

register('../lib/ts-resolve.mjs', import.meta.url);
const { findRefs, refIds } = await import('../../src/lib/citari.ts');

// Verbe și formule românești folosite în clauzele de redirecționare legislativă.
const REDIRECT_TRIGGER_RE = /(?:trimiter(?:e|i|ile|ea|ilor)|referir(?:e|i|ile|ea|ilor)|ori\s+de\s+c[âa]te\s+ori)/iu;
const REDIRECT_EFFECT_RE = new RegExp(REDIRECT_EFFECT, 'iu');
// Clauza generală pentru actele abrogate de același act („ordonanțele Guvernului abrogate prin alin. (1)”)…
const BLANKET_ACTS_RE =
  /(?:actel(?:e|or)\s+normative\s+abrogate|actul(?:ui)?\s+normativ\s+abrogat|legil(?:e|or)\s+abrogate|ordonan[țţ]el(?:e|or)(?:\s+Guvernului)?\s+abrogate|prevederil(?:e|or)\s+abrogate|dispozi[țţ]ii(?:le|lor)?\s+abrogate|actel(?:e|or)\s+normative\s+prev[ăa]zute\s+la\s+art)/iu;
// … și cea pentru prevederi („fac trimitere la dispoziții abrogate sau modificate prin prezentul cod”).
const BLANKET_UNITS_RE = /(?:prevederi(?:le|lor)?|dispozi[țţ]ii(?:le|lor)?)\s+abrogate/iu;

/**
 * Caută clauze de redirecționare în actul care a abrogat ținta: `findRedirect(act, unitate?)` pentru un act abrogat în
 * întregime, `findUnitRedirect(act, unitate, idAbrogator)` pentru o prevedere abrogată dintr-un act în vigoare.
 */
export function createRedirectFinder(store, actIndex, getParsedDoc) {
  const cache = new Map();
  const scanCache = new Map();
  const qTotalRepealers = store.meta.prepare(
    `SELECT DISTINCT from_id FROM relations
     WHERE to_id = ? AND effect = 'abroga' AND scope = 'total'`,
  );

  function candidateRepealers(targetAct) {
    const ids = new Set();
    const eff = actIndex.effectiveStatusOf(targetAct);
    if (eff?.by) ids.add(eff.by);
    if (targetAct.status_by) ids.add(targetAct.status_by);

    const peer = actIndex.codeBodyByWrapper.get(targetAct.id) ?? actIndex.wrapperByCodeBody.get(targetAct.id);
    for (const tid of [targetAct.id, peer?.id].filter(Boolean)) {
      for (const r of qTotalRepealers.all(tid)) ids.add(r.from_id);
    }

    const acts = [];
    const seen = new Set();
    for (const id of ids) {
      const a = actIndex.getAct(id);
      if (!a) continue;
      // Verificăm atât actul în sine cât și corpul codului (dacă abrogatorul e wrapper, ex. lege-227-2015 → cod-fiscal-2015)
      for (const cand of [actIndex.textTargetOf(a), a]) {
        if (cand && !seen.has(cand.id)) {
          seen.add(cand.id);
          acts.push(cand);
        }
      }
    }
    return acts;
  }

  function scanRepealerForTarget(repealerAct, targetAct) {
    const key = `${repealerAct.id}|${targetAct.id}`;
    if (!scanCache.has(key)) scanCache.set(key, scanUncached(repealerAct, targetAct));
    return scanCache.get(key);
  }

  function scanUncached(repealerAct, targetAct) {
    const parsed = getParsedDoc(repealerAct.id);
    if (!parsed) return { explicit: null, blanketActs: null, blanketUnits: null, scoped: [] };

    let wholeExplicit = null;
    let blanketActs = null;
    let blanketUnits = null;
    const scoped = [];
    const unitsToScan = [...parsed.mainUnits, ...parsed.annexes.flatMap((ax) => ax.units)];

    for (const u of unitsToScan) {
      const full = u.parsed.fullText;
      if (!REDIRECT_TRIGGER_RE.test(full) || !REDIRECT_EFFECT_RE.test(full)) continue;

      for (const line of full.split('\n')) {
        if (!REDIRECT_TRIGGER_RE.test(line) || !REDIRECT_EFFECT_RE.test(line)) continue;
        const mEff = REDIRECT_EFFECT_RE.exec(line);
        const sent = mEff ? sentenceBounds(line, mEff.index, mEff.index + mEff[0].length).text : line.trim();
        const mSentEff = REDIRECT_EFFECT_RE.exec(sent);
        if (!REDIRECT_TRIGGER_RE.test(sent) || !mSentEff) continue;

        const beforeEff = sent.slice(0, mSentEff.index);
        const mentionsBefore = findActMentions(beforeEff, actIndex);
        const targetMention = mentionsBefore.find((m) => m.status === 'resolved' && actIndex.isSameAct(m.act, targetAct));

        // „Trimiterile la Legea nr. 31/1990 privind societățile comerciale … se consideră făcute la Legea societăților nr.
        // 31/1990” schimbă doar numele: nu spune nimic despre prevederile ei abrogate.
        const renamesTarget =
          targetMention &&
          findActMentions(sent.slice(mSentEff.index), actIndex).some((m) => m.status === 'resolved' && actIndex.isSameAct(m.act, targetAct));

        // Pattern A: propoziția numește explicit actul abrogat ÎNAINTE de verbul de redirecționare
        if (targetMention && !renamesTarget) {
          // Verificăm dacă redirecționarea e limitată doar la anumite articole („Orice trimitere la art. 36-42 din Legea nr. 46/2008...”)
          const preTarget = beforeEff.slice(0, targetMention.start);
          const preRefs = findRefs(preTarget);
          const attachedUnitIds = [];
          for (const rr of preRefs) {
            const between = preTarget.slice(rr.end);
            if (/^\s*(?:din|al|ale)\s+$/iu.test(between) || preTarget.length - rr.end < 40) {
              const ids = refIds(rr);
              attachedUnitIds.push(...ids);
              // Expandăm și intervale numerice de articole („art. 36-42”) pe care `citari.ts` nu le expandează
              const mStart = ids.length ? /^art-(\d+)$/.exec(ids[0]) : null;
              const mRange = /^\s*[-–]\s*(\d{1,4})\b/.exec(between);
              if (mStart && mRange) {
                const a = Number(mStart[1]);
                const b = Number(mRange[1]);
                if (b > a && b - a <= 50) {
                  for (let k = a; k <= b; k++) attachedUnitIds.push(`art-${k}`);
                }
              }
            }
          }
          const isUnitScoped =
            attachedUnitIds.length > 0 && /(?:trimiter|referir)\p{L}*(?:\s+\p{L}+){0,6}?\s+la\s+(?:prevederile\s+|dispozi[țţ]iile\s+)?art\./iu.test(preTarget);
          const hitObj = {
            found: true,
            kind: isUnitScoped ? 'unit_scoped' : 'explicit',
            act_id: repealerAct.id,
            act_slug: repealerAct.slug,
            act_cite: actIndex.adoptingActOf(repealerAct)?.cite ?? repealerAct.cite,
            unit_id: u.id,
            unit_label: u.label,
            quote: sent.slice(0, 600),
            ...(isUnitScoped ? { scoped_units: [...new Set(attachedUnitIds)] } : {}),
          };
          if (isUnitScoped) {
            scoped.push(hitObj);
          } else if (!wholeExplicit) {
            wholeExplicit = hitObj;
          }
          continue;
        }

        // Pattern B: clauză generală pentru ce a abrogat același act
        if (targetMention || /se\s+face\s+la\s+art\./iu.test(mSentEff[0])) continue;
        const blanket = {
          found: true,
          kind: 'blanket',
          act_id: repealerAct.id,
          act_slug: repealerAct.slug,
          act_cite: actIndex.adoptingActOf(repealerAct)?.cite ?? repealerAct.cite,
          unit_id: u.id,
          unit_label: u.label,
          quote: sent.slice(0, 600),
        };
        if (!blanketActs && BLANKET_ACTS_RE.test(beforeEff)) blanketActs = blanket;
        if (!blanketUnits && BLANKET_UNITS_RE.test(beforeEff)) blanketUnits = blanket;
      }
    }
    return { explicit: wholeExplicit, blanketActs, blanketUnits, scoped };
  }

  const scopedTo = (scoped, unitId) =>
    unitId ? (scoped.find((s) => s.scoped_units.includes(unitId) || s.scoped_units.includes(unitId.split('/')[0])) ?? null) : null;

  function findRedirect(targetAct, unitId = null) {
    if (!targetAct) return null;
    let rec = cache.get(targetAct.id);
    if (rec === undefined) {
      const found = candidateRepealers(targetAct).map((rep) => scanRepealerForTarget(rep, targetAct));
      rec = {
        whole: found.find((r) => r.explicit)?.explicit ?? found.find((r) => r.blanketActs)?.blanketActs ?? null,
        scoped: found.flatMap((r) => r.scoped),
      };
      cache.set(targetAct.id, rec);
    }
    return rec.whole ?? scopedTo(rec.scoped, unitId);
  }

  /** Clauza care acoperă o prevedere abrogată dintr-un act rămas în vigoare: doar în actul care a abrogat-o. */
  function findUnitRedirect(targetAct, unitId, repealerId) {
    const repealer = actIndex.getAct(repealerId);
    if (!targetAct || !repealer) return null;
    for (const act of new Set([actIndex.textTargetOf(repealer), repealer])) {
      const r = scanRepealerForTarget(act, targetAct);
      const hit = r.explicit ?? r.blanketUnits ?? scopedTo(r.scoped, unitId);
      if (hit) return hit;
    }
    return null;
  }

  return { findRedirect, findUnitRedirect };
}

// ─── Blame tracing & Inserted-after-break ────────────────────────────────────────────────────────────────────────

export function createBlameTracer(store, actIndex, { dates = createDates(store, actIndex) } = {}) {
  const qActRepealRel = store.meta.prepare(
    `SELECT from_id, published_on, effective_on, confidence
     FROM relations
     WHERE to_id = ? AND effect = 'abroga' AND scope = 'total'
     ORDER BY CASE confidence WHEN 'confirmed' THEN 0 WHEN 'single' THEN 1 ELSE 2 END,
              coalesce(effective_on, published_on) ASC
     LIMIT 1`,
  );
  const qVersionsAsc = store.meta.prepare(
    `SELECT form_id, seq, valid_from, integrated, doc
     FROM versions
     WHERE act_id = ? AND doc IS NOT NULL
     ORDER BY seq ASC`,
  );
  const qPublishedTexts = store.meta.prepare(
    `SELECT id, era, doc FROM texts WHERE act_id = ? ORDER BY era ASC, id ASC`,
  );
  const qVersionIncludes = store.meta.prepare(
    `SELECT ord, amending_id, amending_cite, state, operations, effective
     FROM version_includes
     WHERE form_id = ?
     ORDER BY ord ASC`,
  );
  const qRepublications = store.meta.prepare(
    `SELECT era, mo_date FROM publications WHERE act_id = ? AND kind = 'republicare' ORDER BY era ASC`,
  );

  // Cache pe (actId, form_id) -> parsedDoc, mărginit pentru memorie, plus cache pe blame per țintă
  const verDocCache = new Map();
  const actBreakCache = new Map();
  const unitBreakCache = new Map();
  function parseBlobCached(docHash) {
    if (verDocCache.has(docHash)) return verDocCache.get(docHash);
    if (verDocCache.size > 200) verDocCache.clear();
    const d = store.blob(docHash);
    const pd = parseDocument(d, store.units(d));
    verDocCache.set(docHash, pd);
    return pd;
  }

  function actInfo(act) {
    if (!act) return { broken_by_id: null, broken_by_slug: null, broken_by_cite: null };
    const adopting = actIndex.adoptingActOf(act);
    return {
      broken_by_id: act.id,
      broken_by_slug: act.slug,
      broken_by_cite: adopting?.cite ?? act.cite,
    };
  }

  const qTargetActivityAfter = store.meta.prepare(
    `SELECT
       (SELECT max(coalesce(r.effective_on, r.published_on)) FROM relations r
        WHERE r.to_id = ? AND r.confidence = 'confirmed' AND r.effect IN ('modifica','completeaza','republica')) last_mod,
       (SELECT max(v.valid_from) FROM versions v WHERE v.act_id = ?) last_ver`,
  );
  const qRepealerStruckDown = store.meta.prepare(
    `SELECT from_id, effect, published_on FROM relations
     WHERE to_id = ? AND effect IN ('ccr_admite','respinge') AND confidence = 'confirmed' LIMIT 1`,
  );

  /**
   * Verifică dacă un act marcat `status = 'abrogat'` în `meta.sqlite` pare în realitate încă în vigoare
   * (de ex. abrogare amânată ca OG 15/2002, OUG declarată neconstituțională ca OUG 43/2006 / Legea 94/1992,
   * sau abrogare din 1989 anulată în 1990 ca Legea 2/1968).
   */
  function assessRepealValidity(targetAct, dataDate = '2026-11-27') {
    const eff = actIndex.effectiveStatusOf(targetAct);
    const statusFrom = eff?.from ?? targetAct.status_from;
    const peer = actIndex.codeBodyByWrapper.get(targetAct.id) ?? actIndex.wrapperByCodeBody.get(targetAct.id);
    const a1 = qTargetActivityAfter.get(targetAct.id, targetAct.id);
    const a2 = peer ? qTargetActivityAfter.get(peer.id, peer.id) : null;
    const lastMod = [a1?.last_mod, a2?.last_mod].filter(Boolean).sort().at(-1) ?? null;
    const lastVer = [a1?.last_ver, a2?.last_ver].filter(Boolean).sort().at(-1) ?? null;
    const lastActivity = [lastMod, lastVer].filter(Boolean).sort().at(-1) ?? null;

    // 0. Legea care abrogă a apărut, dar abrogarea se aplică abia de acum înainte: actul e încă în vigoare.
    const repeal = dates.repealOf(targetAct);
    if (repeal.on && repeal.on > dataDate) return { suspect: true, reason: `repealed_only_from_${repeal.on}`, lastMod, lastVer };

    const cutoff3y = `${Number(dataDate.slice(0, 4)) - 3}${dataDate.slice(4)}`;
    const oneYearAfter = statusFrom ? `${Number(statusFrom.slice(0, 4)) + 1}${statusFrom.slice(4)}` : null;

    // 1. Actul abrogator a fost declarat neconstituțional (ccr_admite) sau respins de Parlament,
    //    iar actul-țintă a continuat să fie modificat DUPĂ decizia CCR / respingere (nu e doar un cod cu o decizie CCR parțială ulterioară!).
    const repealerId = eff?.by ?? targetAct.status_by;
    const repealerAct = repealerId ? actIndex.getAct(repealerId) : null;
    const struck = repealerId ? qRepealerStruckDown.get(repealerId) : null;
    if (
      struck &&
      lastActivity &&
      statusFrom &&
      lastActivity > oneYearAfter &&
      (struck.effect === 'respinge' ||
        (repealerAct?.kind !== 'cod' && (!struck.published_on || lastActivity > struck.published_on)))
    ) {
      return {
        suspect: true,
        reason: `repealer_struck_down_${struck.effect}_and_amended_until_${lastActivity}`,
        lastMod,
        lastVer,
      };
    }

    // 2. Actul are modificări confirmate sau forme consolidate recente (în ultimii 3 ani) LA PESTE 1 AN după status_from!
    if (statusFrom && lastActivity && lastActivity > oneYearAfter && lastActivity >= cutoff3y) {
      return {
        suspect: true,
        reason: `active_after_status_from_${statusFrom}_until_${lastActivity}`,
        lastMod,
        lastVer,
      };
    }

    return { suspect: false, reason: null, lastMod, lastVer };
  }

  /**
   * Actul care a abrogat un act întreg și ziua din care se aplică abrogarea (cu cache pe targetAct.id). `broken_on` e null
   * când ziua nu e sigură; `published_on`, ziua în care a apărut actul care abrogă, spune doar că mai devreme nu putea fi.
   */
  function traceActBreak(targetAct, dataDate = '2026-11-27') {
    const cacheKey = `${targetAct.id}:${dataDate}`;
    if (actBreakCache.has(cacheKey)) return actBreakCache.get(cacheKey);
    const eff = actIndex.effectiveStatusOf(targetAct);
    const peer = actIndex.codeBodyByWrapper.get(targetAct.id) ?? actIndex.wrapperByCodeBody.get(targetAct.id);
    const rel = qActRepealRel.get(targetAct.id) ?? (peer ? qActRepealRel.get(peer.id) : null);

    const repeal = dates.repealOf(targetAct);
    const byId = eff?.by ?? rel?.from_id ?? null;
    const byAct = repeal.by ?? (byId ? actIndex.getAct(byId) : null);
    const validity = assessRepealValidity(targetAct, dataDate);

    const result = {
      ...actInfo(byAct),
      broken_on: repeal.on,
      published_on: repeal.from,
      date_source: repeal.source,
      repeal_suspect: validity.suspect,
      repeal_suspect_reason: validity.reason,
      blame_source: rel ? `relations:${rel.confidence ?? 'unknown'}` : 'acts.status_by',
    };
    actBreakCache.set(cacheKey, result);
    return result;
  }

  /**
   * De când e ocupat un număr: { on, published_on, by_slug }. `on` e ziua din care se aplică textul de azi, adică începutul
   * ultimei perioade fără întrerupere în care unitatea există (lit. k) de la art. 56 din Codul muncii a lipsit între 2012
   * și 2026); null dacă nu știm ziua. `published_on`: ziua legii noi. `in_form`: forma în care apare întâi; `always`: e în toate.
   */
  function traceUnitAdded(targetAct, unitPath) {
    const none = { on: null, published_on: null, by_slug: null, in_form: null, always: false };
    const reg = dates.registered(targetAct, unitPath, 'numar');
    if (reg) return { ...none, on: reg.on, published_on: reg.published ?? null, by_slug: reg.by };
    const versions = qVersionsAsc.all(actIndex.textTargetOf(targetAct).id);
    // Întâi doar articolul (repede), apoi tot documentul: portalul ține uneori articolele la grămadă într-o singură bucată.
    const top = unitPath.split('/')[0];
    const has = (v) => {
      const doc = store.blob(v.doc);
      const own = { ...doc, items: (doc.items ?? []).filter((it) => it.id === top) };
      if (own.items.length && checkUnitPath(parseDocument(own, store.units(own)), unitPath)?.status === 'ok') return true;
      return checkUnitPath(parseBlobCached(v.doc), unitPath).status === 'ok';
    };
    if (!versions.length || !has(versions.at(-1))) return none;
    let i = versions.length - 1;
    while (i > 0 && has(versions[i - 1])) i--;
    if (i === 0) return { ...none, always: true };
    const { on, by } = changeAt(versions, i, unitPath);
    return { ...none, on, published_on: baseOf(by)?.mo_date ?? null, by_slug: by?.slug ?? null, in_form: versions[i].valid_from };
  }

  const baseOf = (act) => (act ? (actIndex.adoptingActOf(act) ?? act) : null);

  /**
   * Ce act a schimbat unitatea în forma `versions[i]` și din ce zi se aplică: { by, on }. Le știm doar dacă le spune și
   * nota portalului de sub articol, sau dacă forma are un singur act nou, care se aplică întreg de atunci. Portalul trece
   * în text și prevederi care se aplică abia de la anul („Începând cu data de 1 ianuarie 2027 …”).
   */
  function changeAt(versions, i, unitPath) {
    const day = versions[i].valid_from;
    const notes = checkUnitPath(parseBlobCached(versions[i].doc), unitPath)?.notes ?? [];
    const note = notes.find((n) => n.date === day && n.op !== 'other');
    const noted = note ? (findActMentions(note.text, actIndex).filter((m) => m.status === 'resolved').at(-1)?.act ?? null) : null;
    if (noted) return { by: noted, on: day };
    const before = new Set((i > 0 ? qVersionIncludes.all(versions[i - 1].form_id) : []).map((x) => x.amending_cite));
    const added = qVersionIncludes.all(versions[i].form_id).filter((x) => !before.has(x.amending_cite));
    const by = added.length === 1 && added[0].amending_id ? actIndex.getAct(added[0].amending_id) : null;
    return by && dates.entryOf(by) === day ? { by, on: day } : { by: null, on: null };
  }

  /** Urmărește actul și data care au abrogat sau șters o unitate din `targetAct` (cu cache pe textAct.id + unitPath). */
  function traceUnitBreak(targetAct, unitPath, checkResult) {
    const textAct = actIndex.textTargetOf(targetAct);
    const cacheKey = `${textAct.id}:${unitPath}`;
    if (unitBreakCache.has(cacheKey)) return unitBreakCache.get(cacheKey);
    if (unitBreakCache.size > 10000) unitBreakCache.clear();
    const res = traceUnitBreakUncached(targetAct, textAct, unitPath, checkResult);
    unitBreakCache.set(cacheKey, res);
    return res;
  }

  function traceUnitBreakUncached(targetAct, textAct, unitPath, checkResult) {
    const subPath = unitPath.split('/').slice(1).join('/') || null;

    // 1. Registrul citit de om (audits/date-legi.json)
    const reg = dates.registered(targetAct, unitPath);
    if (reg) {
      const r = dates.fromRegister(reg);
      return { ...actInfo(r.by), broken_on: r.on, published_on: r.from, date_source: r.source, blame_source: 'registru' };
    }

    // 2. Notele portalului atașate direct unității („(la DD-MM-YYYY, ... a fost abrogat de ... LEGEA nr. X)”)
    const notes = checkResult?.notes ?? [];
    if (notes.length) {
      const abrogaNotes = notes.filter((n) => n.op === 'abroga');
      // Potrivire exactă pe subPath, apoi pe prefix al lui subPath (părinte abrogat), apoi pe tot articolul (subPath == null)
      const matched =
        (subPath && abrogaNotes.find((n) => n.subPath === subPath)) ??
        (subPath && abrogaNotes.find((n) => n.subPath && subPath.startsWith(`${n.subPath}/`))) ??
        abrogaNotes.find((n) => !n.subPath) ??
        null;
      if (matched) {
        const mentions = findActMentions(matched.text, actIndex).filter((m) => m.status === 'resolved');
        // Ultima mențiune rezolvată dintr-o notă „a fost abrogat de ... din <ACT>” e actul abrogator
        const byAct = mentions.at(-1)?.act ?? null;
        const holds = matched.date && dates.noteHolds(byAct, targetAct, matched.date);
        return {
          ...actInfo(byAct),
          broken_on: holds ? matched.date : null,
          published_on: baseOf(byAct)?.mo_date ?? null,
          date_source: holds ? 'nota' : null,
          blame_source: 'portal_unit_note',
          blame_note: matched.text.slice(0, 320),
        };
      }
    }

    // Tabelul `relations` nu ajută aici: spune doar articolul („ART. 6”) și când e abrogat un singur alineat din el. OUG
    // nr. 138/2022 a abrogat art. 6 alin. (8) din OUG nr. 60/2022, iar noi spuneam că a scos și alin. (6) lit. a).

    // 3. Căutare în istoricul versiunilor consolidate (`versions` + `version_includes`)
    const versions = qVersionsAsc.all(textAct.id);
    const repubs = qRepublications.all(textAct.id);
    if (versions.length >= 2) {
      // Căutare binară / scanare inversă: verificăm întâi cea mai veche versiune (sau textul publicat)
      // ca să vedem dacă unitatea a existat vreodată.
      const pubTexts = qPublishedTexts.all(textAct.id);
      const firstDocHash = pubTexts[0]?.doc ?? versions[0].doc;
      const firstStatus = checkUnitPath(parseBlobCached(firstDocHash), unitPath).status;

      // Dacă a existat activă la început (sau într-o versiune intermediară), găsim prima versiune unde a dispărut/fost abrogată.
      let breakVerIdx = -1;
      if (firstStatus === 'ok') {
        let lo = 0;
        let hi = versions.length - 1;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const st = checkUnitPath(parseBlobCached(versions[mid].doc), unitPath).status;
          if (st === 'ok') {
            lo = mid + 1;
          } else {
            breakVerIdx = mid;
            hi = mid - 1;
          }
        }
      } else {
        // Poate a fost introdusă mai târziu și apoi abrogată! Verificăm câteva puncte intermediare (până la 8).
        const step = Math.max(1, Math.floor(versions.length / 8));
        let okIdx = -1;
        for (let i = versions.length - 2; i >= 0; i -= step) {
          if (checkUnitPath(parseBlobCached(versions[i].doc), unitPath).status === 'ok') {
            okIdx = i;
            break;
          }
        }
        if (okIdx >= 0) {
          let lo = okIdx + 1;
          let hi = versions.length - 1;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const st = checkUnitPath(parseBlobCached(versions[mid].doc), unitPath).status;
            if (st === 'ok') lo = mid + 1;
            else {
              breakVerIdx = mid;
              hi = mid - 1;
            }
          }
        }
      }

      if (breakVerIdx >= 0) {
        const bv = versions[breakVerIdx];
        const change = changeAt(versions, breakVerIdx, unitPath);
        return {
          ...actInfo(change.by),
          broken_on: change.on,
          published_on: baseOf(change.by)?.mo_date ?? null,
          date_source: change.on ? 'forme' : null,
          vanished_in_form: bv.valid_from,
          blame_source: 'version_diff',
          ...(repubs.length ? { target_republished_on: repubs.at(-1).mo_date } : {}),
        };
      }

      return {
        broken_by_id: null,
        broken_by_slug: null,
        broken_by_cite: null,
        broken_on: null,
        blame_source: 'never_present_in_versions',
        ...(repubs.length ? { target_republished_on: repubs.at(-1).mo_date } : {}),
      };
    }

    return {
      broken_by_id: null,
      broken_by_slug: null,
      broken_by_cite: null,
      broken_on: null,
      blame_source: 'untraced',
      ...(repubs.length ? { target_republished_on: repubs.at(-1).mo_date } : {}),
    };
  }

  /**
   * Detectează dacă trimiterea stricată a fost introdusă DUPĂ ce ținta era deja moartă (`inserted_after_break`).
   * Cazurile cele mai grave:
   *  - `enacted_after_break`: actul sursă a fost adoptat/publicat după `brokenOn`;
   *  - `amended_after_break`: actul sursă exista înainte de `brokenOn`, dar trimiterea nu era prezentă în
   *    versiunea de dinainte de `brokenOn` și a fost inserată printr-o modificare ulterioară!
   */
  function checkInsertedAfterBreak({ sourceAct, sourceUnitId, sourceUnitNotes, targetAct, unitPath, brokenOn }) {
    if (!brokenOn || !/^\d{4}-\d{2}-\d{2}$/.test(brokenOn)) {
      return { inserted_after_break: false };
    }

    const srcBase = actIndex.adoptingActOf(sourceAct) ?? sourceAct;
    const writtenOn = (...acts) =>
      acts.flatMap((a) => [a?.act_date, a?.mo_date]).filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()[0] ?? null;
    const earliestEnacted = writtenOn(srcBase, sourceAct);

    // 1. Actul sursă însuși a fost adoptat și publicat DUPĂ data rupturii!
    if (earliestEnacted && earliestEnacted > brokenOn) {
      return {
        inserted_after_break: true,
        inserted_after_break_kind: 'enacted_after_break',
        inserted_on: earliestEnacted,
        inserted_by_id: sourceAct.id,
        inserted_by_slug: sourceAct.slug,
        inserted_by_cite: srcBase.cite,
      };
    }

    // 2. Actul sursă a fost adoptat înainte de `brokenOn`: verificăm dacă trimiterea a apărut într-o versiune
    // consolidată ulterioară lui `brokenOn`, absentă în ultima versiune de dinainte de `brokenOn`.
    const textSrc = actIndex.textTargetOf(sourceAct);
    const versions = qVersionsAsc.all(textSrc.id);
    if (!versions.length) return { inserted_after_break: false };

    // Găsim ultima versiune cu `valid_from <= brokenOn` (sau textul publicat dacă `earliestEnacted <= brokenOn`)
    let preIdx = -1;
    for (let i = 0; i < versions.length; i++) {
      if (versions[i].valid_from && versions[i].valid_from <= brokenOn) preIdx = i;
    }
    const pubTexts = qPublishedTexts.all(textSrc.id);
    const preDocHash =
      preIdx >= 0 ? versions[preIdx].doc : earliestEnacted && earliestEnacted <= brokenOn ? pubTexts[0]?.doc : null;
    if (!preDocHash) return { inserted_after_break: false };

    // Construim un predicate conservator pentru prezența trimiterii în unitatea sursă
    const isInternal = actIndex.isSameAct(sourceAct, targetAct);
    const targetAdopting = actIndex.adoptingActOf(targetAct) ?? targetAct;
    const refPresentInUnit = (parsedDoc) => {
      const check = checkUnitPath(parsedDoc, sourceUnitId);
      if (check.status === 'missing' || !check.text) return false;
      const txt = check.text;
      if (isInternal) {
        const topNum = unitPath.split('/')[0].replace(/^(?:art|anexa)-/, '');
        const esc = topNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?:art\\.?|articolul|anexa)\\s*(?:nr\\.?\\s*)?${esc}(?![\\d^])`, 'iu').test(txt);
      }
      // Extern: verificăm mențiunea actului țintă (număr/an sau nume de cod)
      const mentions = findActMentions(txt, actIndex);
      if (!mentions.some((m) => m.status === 'resolved' && actIndex.isSameAct(m.act, targetAdopting))) return false;
      if (!unitPath) return true;
      const topNum = unitPath.split('/')[0].replace(/^(?:art|anexa)-/, '');
      const esc = topNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?:art\\.?|articolul|anexa)\\s*(?:nr\\.?\\s*)?${esc}(?![\\d^])`, 'iu').test(txt);
    };

    // Dacă trimiterea era deja prezentă înainte de `brokenOn`, NU a fost introdusă după ruptură.
    if (refPresentInUnit(parseBlobCached(preDocHash))) {
      return { inserted_after_break: false };
    }

    // Căutăm prima versiune de după `brokenOn` în care apare trimiterea!
    const startIdx = preIdx + 1;
    let firstAppearIdx = -1;
    let lo = startIdx;
    let hi = versions.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (refPresentInUnit(parseBlobCached(versions[mid].doc))) {
        firstAppearIdx = mid;
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }
    if (firstAppearIdx < 0) return { inserted_after_break: false };

    const appearVer = versions[firstAppearIdx];
    if (!appearVer.valid_from || appearVer.valid_from <= brokenOn) {
      return { inserted_after_break: false };
    }

    // Actul care a adus trimiterea trebuie să fi fost scris după abrogare, nu doar să se aplice după ea.
    const noteHit = (sourceUnitNotes ?? []).find(
      (n) => (n.op === 'modifica' || n.op === 'completeaza') && n.date === appearVer.valid_from,
    );
    const insertedBy =
      (noteHit && findActMentions(noteHit.text, actIndex).filter((m) => m.status === 'resolved').at(-1)?.act) ??
      changeAt(versions, firstAppearIdx, sourceUnitId).by;
    const written = writtenOn(baseOf(insertedBy), insertedBy);
    if (!written || written <= brokenOn) return { inserted_after_break: false };

    return {
      inserted_after_break: true,
      inserted_after_break_kind: 'amended_after_break',
      inserted_on: appearVer.valid_from,
      inserted_by_id: insertedBy.id,
      inserted_by_slug: insertedBy.slug,
      inserted_by_cite: baseOf(insertedBy).cite,
    };
  }

  return { traceActBreak, traceUnitBreak, traceUnitAdded, checkInsertedAfterBreak };
}
