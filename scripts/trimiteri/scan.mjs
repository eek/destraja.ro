#!/usr/bin/env node
// Scanner de trimiteri legislative rupte în legislația românească în vigoare (destrajă.ro/acte).
// Rulează determinist peste `.cache/acte/gen-40/meta.sqlite` și shard-urile de blob-uri.
//
// Ieșiri:
//   - `out/findings.ndjson` (o constatare per linie, cu identificatori interni + Akoma Ntoso + trasare blame)
//   - `out/summary.json`    (statistici de corpus, extracție, categorii, top ținte abrogate, runtime)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { aknRef } from './akn.mjs';
import { parseDocument, checkUnitPath } from './doc.mjs';
import { buildActIndex, extractReferences } from './resolver.mjs';
import { createRedirectFinder, createBlameTracer } from './redirect.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEFAULT_ACTE_DIR = path.join(ROOT, '.cache/acte');
const DEFAULT_OUT_DIR = path.join(ROOT, 'out');
const BASE_URL = 'https://destraja.ro/acte/';

/** Selectează corpusul de scanat: acte `in_vigoare` de tip lege, oug, og, hg (+ codurile statutare ale Parlamentului). */
export function selectCorpus(meta, actIndex) {
  const raw = meta
    .prepare(
      `SELECT id FROM acts
       WHERE status = 'in_vigoare'
         AND (kind IN ('lege','oug','og','hg')
              OR (kind = 'cod' AND issuer_key = 'parlamentul'))
       ORDER BY kind, year, id`,
    )
    .all();

  const seen = new Set();
  const corpus = [];
  let replacedWrappers = 0;
  for (const r of raw) {
    const act = actIndex.getAct(r.id);
    if (!act) continue;
    // Dacă e o lege-wrapper al unui cod (ex. lege-227-2015 → cod-fiscal-2015), scanăm corpul codului o singură dată.
    const target = actIndex.textTargetOf(act);
    if (target.id !== act.id) replacedWrappers++;
    if (seen.has(target.id)) continue;
    seen.add(target.id);
    corpus.push(target);
  }
  return { corpus, replacedWrappers };
}

/** Calculează statisticile corpusului de ordine ministeriale (lăsat pentru etapa următoare). */
export function ordinStats(meta, dataDate) {
  const byStatus = meta
    .prepare(
      `SELECT status, count(*) total, sum(has_text) with_text,
              sum(CASE WHEN latest_form_id IS NOT NULL THEN 1 ELSE 0 END) with_form,
              sum(CASE WHEN indexable = 1 THEN 1 ELSE 0 END) indexable
       FROM acts WHERE kind = 'ordin' GROUP BY status`,
    )
    .all();
  const cutoff = `${Number(dataDate.slice(0, 4)) - 3}${dataDate.slice(4)}`;
  const recentForm = meta
    .prepare(
      `SELECT count(DISTINCT a.id) n FROM acts a JOIN versions v ON v.act_id = a.id
       WHERE a.kind = 'ordin' AND a.status != 'abrogat' AND v.valid_from >= ?`,
    )
    .get(cutoff).n;
  return { byStatus, recentConsolidatedWithin3Years: recentForm, cutoffDate: cutoff };
}

export function runScan({ acteDir = DEFAULT_ACTE_DIR, outDir = DEFAULT_OUT_DIR, includePreamble = false, log = console.log } = {}) {
  const t0 = Date.now();
  const store = openStore(acteDir);
  try {
    const metaRows = Object.fromEntries(store.meta.prepare('SELECT key, value FROM meta').all().map((r) => [r.key, r.value]));
    const dataDate = metaRows.data_date ?? '2026-11-27';

    log(`[scan] Building act index from ${store.genDir} (data_date=${dataDate})...`);
    const actIndex = buildActIndex(store.meta);
    log(`[scan] Indexed ${actIndex.byId.size} acts (${Date.now() - t0}ms).`);

    // Cache LRU simplu pentru documentele parsate (evită re-parsarea aceluiași cod de sute de ori)
    const docMetaCache = new Map(); // actId -> { latest, parsed, lag }
    function loadParsed(actId) {
      if (docMetaCache.has(actId)) return docMetaCache.get(actId);
      const act = actIndex.getAct(actId);
      const textAct = actIndex.textTargetOf(act);
      if (!textAct) {
        docMetaCache.set(actId, null);
        return null;
      }
      if (docMetaCache.has(textAct.id)) {
        const res = docMetaCache.get(textAct.id);
        docMetaCache.set(actId, res);
        return res;
      }
      const latest = store.latestDoc(textAct.id);
      if (!latest) {
        docMetaCache.set(textAct.id, null);
        docMetaCache.set(actId, null);
        return null;
      }
      const parsed = parseDocument(latest.doc, store.units(latest.doc));

      // Evaluăm dacă forma textului țintă poate fi în urmă (`integrated !== 'confirmed'` sau neconsolidat cu modificări)
      const chMain = actIndex.confirmedChangesIn.get(textAct.id);
      const adopting = actIndex.adoptingActOf(textAct);
      const chAdopt = adopting ? actIndex.confirmedChangesIn.get(adopting.id) : null;
      const totalChanges = (chMain?.count ?? 0) + (chAdopt?.count ?? 0);
      const lastChangeOn = [chMain?.lastOn, chAdopt?.lastOn].filter(Boolean).sort().at(-1) ?? null;

      const lagReasons = [];
      let unconsolidatedWithAmendments = false;
      if (latest.source === 'published') {
        if (totalChanges > 0) {
          unconsolidatedWithAmendments = true;
          lagReasons.push(`unconsolidated_published_with_${totalChanges}_confirmed_changes`);
        }
      } else {
        if (latest.version.integrated !== 'confirmed') {
          lagReasons.push(`integrated_${latest.version.integrated}`);
        }
        if (lastChangeOn && latest.version.valid_from && lastChangeOn > latest.version.valid_from) {
          lagReasons.push(`confirmed_change_after_form_${lastChangeOn}`);
        }
      }
      if (textAct.flags?.includes('low_quality_text')) {
        lagReasons.push('low_quality_text');
      }

      const entry = {
        textAct,
        latest,
        parsed,
        unconsolidatedWithAmendments,
        mayLag: lagReasons.length > 0,
        lagReasons,
        docSource: latest.source,
        integrated: latest.version?.integrated ?? null,
        validFrom: latest.version?.valid_from ?? latest.doc.as_of ?? null,
      };
      // Păstrăm până la 1800 documente în cache (~250MB max, foarte rapid)
      if (docMetaCache.size > 1800) {
        const firstKey = docMetaCache.keys().next().value;
        docMetaCache.delete(firstKey);
      }
      docMetaCache.set(textAct.id, entry);
      if (actId !== textAct.id) docMetaCache.set(actId, entry);
      return entry;
    }

    const getParsedDoc = (actId) => loadParsed(actId)?.parsed ?? null;
    const redirectFinder = createRedirectFinder(store, actIndex, getParsedDoc);
    const blameTracer = createBlameTracer(store, actIndex);

    const { corpus, replacedWrappers } = selectCorpus(store.meta, actIndex);
    log(`[scan] Selected ${corpus.length} in-force acts to scan (${replacedWrappers} code wrappers mapped to code bodies).`);

    // Contoare globale
    const totals = {
      corpus_acts: corpus.length,
      corpus_by_kind: {},
      corpus_with_text: 0,
      corpus_no_text: [],
      corpus_consolidated: 0,
      corpus_published_only: 0,
      corpus_integrated_confirmed: 0,
      corpus_integrated_other: 0,
      corpus_flagged_low_quality: 0,
      units_scanned: 0,
      refs_unit_total: 0,
      refs_unit_resolved: 0,
      refs_unit_ambiguous: 0,
      refs_unit_unresolved: 0,
      refs_unit_other: 0,
      mentions_act_total: 0,
      mentions_act_resolved: 0,
      mentions_act_ambiguous: 0,
      mentions_act_unresolved: 0,
      skipped_non_normative: { repeal_clause: 0, redirect_clause: 0, amendment_clause: 0, historical_ack: 0, self_repealer: 0 },
      skipped_preamble: 0,
      skipped_suspect_abrogat: 0,
      suspect_abrogat_targets: {},
      skipped_unconsolidated_target: 0,
      skipped_incomplete_annexes: 0,
      skipped_target_no_text: 0,
      skipped_range_interior: 0,
      dropped_noisy_duplicate_numbering: 0,
    };
    const droppedDuplicateSamples = [];

    const findings = [];
    const dedupMap = new Map(); // key -> finding

    function addFinding(key, obj) {
      if (dedupMap.has(key)) {
        dedupMap.get(key).ref.occurrences++;
        return;
      }
      obj.id = `F-${String(findings.length + 1).padStart(5, '0')}`;
      dedupMap.set(key, obj);
      findings.push(obj);
    }

    function sourceBlock(srcAct, srcEntry, unitId, unitLabel) {
      const adopting = actIndex.adoptingActOf(srcAct);
      return {
        act_id: srcAct.id,
        slug: srcAct.slug,
        url: `${BASE_URL}${srcAct.slug}`,
        cite: adopting ? `${srcAct.code_name ?? srcAct.cite} (${adopting.cite})` : srcAct.cite,
        kind: srcAct.kind,
        unit_id: unitId,
        unit_label: unitLabel,
        akn: aknRef(srcAct, unitId, adopting),
        doc_source: srcEntry.docSource,
        integrated: srcEntry.integrated,
        valid_from: srcEntry.validFrom,
        flags: srcAct.flags ?? [],
      };
    }

    function targetBlock(targetAct, targetEntry, unitId, unitText) {
      const adopting = actIndex.adoptingActOf(targetAct);
      const eff = actIndex.effectiveStatusOf(targetAct);
      return {
        act_id: targetAct.id,
        slug: targetAct.slug,
        url: `${BASE_URL}${targetAct.slug}`,
        cite: adopting ? `${targetAct.code_name ?? targetAct.cite} (${adopting.cite})` : targetAct.cite,
        kind: targetAct.kind,
        status: eff?.status ?? targetAct.status,
        unit_id: unitId ?? null,
        akn: aknRef(targetAct, unitId, adopting),
        doc_source: targetEntry?.docSource ?? null,
        integrated: targetEntry?.integrated ?? null,
        valid_from: targetEntry?.validFrom ?? null,
        may_lag: targetEntry?.mayLag ?? false,
        lag_reasons: targetEntry?.lagReasons ?? [],
        flags: targetAct.flags ?? [],
        ...(unitText != null ? { unit_text: unitText.slice(0, 400) } : {}),
      };
    }

    // Detectează o clauză internă de redirecționare în același act (ex. Codul fiscal art. 45 alin. (23) pentru art. 18^3 în art. 40^2)
    function findInternalRedirect(parsedDoc, srcUnitId, targetUnitId) {
      const srcNum = srcUnitId.replace(/^art-/, '');
      const tgtNum = targetUnitId.split('/')[0].replace(/^art-/, '');
      const srcEsc = srcNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const tgtEsc = tgtNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`trimiter(?:ea|ile)[\\s\\S]{0,160}art\\.?\\s*${tgtEsc}[\\s\\S]{0,120}(?:se\\s+consider|se\\s+[îi]n[țţ]eleg|se\\s+[îi]nlocui)`, 'iu');
      for (const u of parsedDoc.mainUnits) {
        const txt = u.parsed.fullText;
        if (!/trimiter/iu.test(txt)) continue;
        for (const line of txt.split('\n')) {
          if (re.test(line) && new RegExp(`art\\.?\\s*${srcEsc}(?![\\d^])`, 'iu').test(line)) {
            return { found: true, kind: 'internal_explicit', unit_id: u.id, unit_label: u.label, quote: line.slice(0, 500) };
          }
        }
      }
      return null;
    }

    // ─── Scanare pe fiecare act din corpus ──────────────────────────────────────────────────────────────────────
    for (let i = 0; i < corpus.length; i++) {
      const srcAct = corpus[i];
      totals.corpus_by_kind[srcAct.kind] = (totals.corpus_by_kind[srcAct.kind] ?? 0) + 1;
      if (srcAct.flags?.includes('low_quality_text')) totals.corpus_flagged_low_quality++;

      const srcEntry = loadParsed(srcAct.id);
      if (!srcEntry) {
        totals.corpus_no_text.push({ slug: srcAct.slug, flags: srcAct.flags });
        continue;
      }
      totals.corpus_with_text++;
      if (srcEntry.docSource === 'consolidated') {
        totals.corpus_consolidated++;
        if (srcEntry.integrated === 'confirmed') totals.corpus_integrated_confirmed++;
        else totals.corpus_integrated_other++;
      } else {
        totals.corpus_published_only++;
      }

      const pd = srcEntry.parsed;

      // Check 5: Duplicate numbering în corpul principal al actului.
      // Auditul manual pe gen-40 a arătat precizie 0% (toate candidatele sunt artefacte de consolidare ale portalului,
      // note reproduse sau acte-umbrelă cu capitole independente gen OUG 119/2006). Le consemnăm transparent în
      // `summary.json`, dar le excludem din `findings.ndjson` (categorie zgomotoasă eliminată conform BRIEF.md).
      for (const dup of pd.duplicates) {
        if (/^art-[ivxl]+/.test(dup.unit_id) && pd.numbering === 'arabic') continue;
        const nonEmpty = dup.occurrences.filter((o) => o.snippet.trim().length > 0);
        if (nonEmpty.length < 2) continue;
        totals.dropped_noisy_duplicate_numbering++;
        if (droppedDuplicateSamples.length < 15) {
          droppedDuplicateSamples.push({
            slug: srcAct.slug,
            unit_id: dup.unit_id,
            count: dup.count,
            occurrences: dup.occurrences.map((o) => ({ sourceItemId: o.sourceItemId, snippet: o.snippet.slice(0, 120) })),
          });
        }
      }

      // Pregătim lista de unități de scanat (preambul opțional + corp principal + anexe)
      const scanItems = [];
      if (pd.preamble.text.trim()) {
        scanItems.push({ id: 'preambul', label: 'Preambul', section: 'preamble', text: pd.preamble.text, notes: [], annex: null });
      }
      for (const u of pd.mainUnits) {
        if (u.parsed.repealed) continue; // un articol deja abrogat nu produce trimiteri active!
        scanItems.push({
          id: u.id,
          label: u.label,
          section: 'body',
          text: u.parsed.fullText,
          notes: u.notes,
          annex: null,
          isAmendingUnit: u.parsed.isAmendingUnit,
        });
      }
      for (const ax of pd.annexes) {
        if (ax.repealed) continue;
        // Ignorăm tabelele istorice de referință din anexe (ex. Anexa nr. 8 din Legea 360/2023: „SALARIUL MINIM PE ȚARĂ | Anul | Actul normativ prin care s-a stabilit”)
        const isHistoricalLookupTable =
          /Actul\s+normativ\s+prin\s+care\s+s-a\s+stabilit|SALARIUL\s+MINIM\s+PE\s+[ȚŢ]AR[ĂA]|CÂ[ȘŞ]TIGUL\s+SALARIAL\s+MEDIU/iu.test(
            ax.text.slice(0, 400),
          );
        if (ax.text.trim() && !isHistoricalLookupTable) {
          scanItems.push({ id: ax.id, label: ax.label, section: 'annex', text: ax.text, notes: ax.notes, annex: ax, isAmendingUnit: false });
        }
        for (const u of ax.units) {
          if (u.parsed.repealed) continue;
          scanItems.push({
            id: u.id,
            label: `${ax.label} / ${u.label}`,
            section: 'annex',
            text: u.parsed.fullText,
            notes: u.notes,
            annex: ax,
            isAmendingUnit: u.parsed.isAmendingUnit,
          });
        }
      }

      // Dacă actul sursă însuși este un act pur de modificare/completare al altor acte („pentru modificarea și completarea...”),
      // textele citate ale articolelor modificate pot fi sparte în unități proprii de portal (ex. OG 6/2025, OG 13/2011),
      // astfel încât trimiterile goale `art. X` se referă adesea la actul modificat, nu la actul de modificare.
      const isAmendingAct = /^\s*(?:pentru|privind)\s+(?:modificarea|completarea|abrogarea)\b/iu.test(srcAct.title ?? '');

      for (const item of scanItems) {
        totals.units_scanned++;
        const { refs, stats } = extractReferences(item.text, actIndex, srcAct, {
          numbering: pd.numbering ?? 'arabic',
          allowBareInternal: item.section !== 'preamble' && !item.isAmendingUnit && !isAmendingAct,
        });

        totals.refs_unit_total += stats.totalUnitRefs;
        totals.refs_unit_resolved += stats.resolvedUnitRefs;
        totals.refs_unit_ambiguous += stats.ambiguousUnitRefs;
        totals.refs_unit_unresolved += stats.unresolvedUnitRefs;
        totals.refs_unit_other += stats.otherUnitRefs;
        totals.mentions_act_total += stats.totalActMentions;
        totals.mentions_act_resolved += stats.resolvedActMentions;
        totals.mentions_act_ambiguous += stats.ambiguousActMentions;
        totals.mentions_act_unresolved += stats.unresolvedActMentions;

        for (const ref of refs) {
          if (ref.context !== 'active') {
            totals.skipped_non_normative[ref.context] = (totals.skipped_non_normative[ref.context] ?? 0) + 1;
            continue;
          }
          if (item.section === 'preamble' && !includePreamble) {
            totals.skipped_preamble++;
            continue;
          }

          // ── A. Trimitere EXTERNĂ ──
          if (ref.kind === 'external') {
            const targetAct = ref.targetAct;
            const effStatus = actIndex.effectiveStatusOf(targetAct);

            // Check 1: Reference to a repealed act
            if (effStatus?.status === 'abrogat') {
              const blame = blameTracer.traceActBreak(targetAct, dataDate);
              // Excludem țintele cu status `abrogat` suspect în `meta.sqlite` (ex. Legea 2/1968, Legea 94/1992, OG 15/2002)
              if (blame.repeal_suspect) {
                totals.skipped_suspect_abrogat++;
                totals.suspect_abrogat_targets[targetAct.slug] = {
                  cite: targetAct.cite,
                  reason: blame.repeal_suspect_reason,
                  refs: (totals.suspect_abrogat_targets[targetAct.slug]?.refs ?? 0) + 1,
                };
                continue;
              }
              // Dacă actul sursă însuși este cel care a abrogat actul țintă, e clauza sa de abrogare/tranzitorie!
              if (blame.broken_by_id && actIndex.isSameAct(srcAct, actIndex.getAct(blame.broken_by_id))) {
                totals.skipped_non_normative.self_repealer++;
                continue;
              }
              const unitId = ref.unitIds?.[0] ?? null;
              const redirect = redirectFinder.findRedirect(targetAct, unitId);
              const ins = blameTracer.checkInsertedAfterBreak({
                sourceAct: srcAct,
                sourceUnitId: item.id,
                sourceUnitNotes: item.notes,
                targetAct,
                unitPath: unitId,
                brokenOn: blame.effective_broken_on ?? blame.broken_on,
              });
              addFinding(`rep_act:${srcAct.id}:${item.id}:${targetAct.id}:${unitId ?? ''}`, {
                check: 'repealed_act',
                classification: redirect ? 'stale_redirected' : 'broken',
                section: item.section,
                source: sourceBlock(srcAct, srcEntry, item.id, item.label),
                target: targetBlock(targetAct, null, unitId, null),
                ref: {
                  via: ref.via,
                  raw: ref.raw,
                  sentence: ref.sentence.slice(0, 600),
                  by_code_name: ref.byCodeName,
                  occurrences: 1,
                },
                redirect,
                blame: {
                  ...blame,
                  ...(blame.broken_by_slug ? { broken_by_url: `${BASE_URL}${blame.broken_by_slug}` } : {}),
                  ...ins,
                },
              });
              continue;
            }

            // Check 2 & 3: Target act is NOT abrogat, and ref has specific unit path(s)
            if (!ref.unitIds || !ref.unitIds.length) continue;

            const targetEntry = loadParsed(targetAct.id);
            if (!targetEntry) {
              totals.skipped_target_no_text += ref.unitIds.length;
              continue;
            }
            const targetTextAct = targetEntry.textAct;

            // Evaluăm toate unitățile din ref (pentru a detecta intervalele de tip `lit. a)-e)` cu interior lipsă)
            const checks = ref.unitIds.map((uid) => ({ uid, res: checkUnitPath(targetEntry.parsed, uid) }));
            const endpointsOk =
              ref.fromRange &&
              checks.length >= 3 &&
              checks[0].res.status === 'ok' &&
              checks[checks.length - 1].res.status === 'ok';

            for (let ci = 0; ci < checks.length; ci++) {
              const { uid, res } = checks[ci];
              if (res.status === 'ok' || res.status === 'ambiguous') continue;
              if (res.status === 'incomplete_annexes') {
                totals.skipped_incomplete_annexes++;
                continue;
              }
              if (endpointsOk && ci > 0 && ci < checks.length - 1) {
                totals.skipped_range_interior++;
                continue;
              }
              if (res.status === 'missing' && targetEntry.unconsolidatedWithAmendments) {
                totals.skipped_unconsolidated_target++;
                continue;
              }
              // Dacă trimiterea e doar prin numele generic al codului (fără nr.) și un articol lipsește din noul cod
              // (ex. trimitere veche la „art. 215 din Codul penal” scrisă înainte de 2014), verificăm oricum,
              // dar păstrăm flag-ul `by_code_name: true` pentru transparență în audit.

              const checkType = res.status === 'repealed' ? 'repealed_unit' : 'missing_unit';
              const blame = blameTracer.traceUnitBreak(targetTextAct, uid, res);
              // Dacă actul sursă însuși a abrogat/eliminat unitatea respectivă, nu e o trimitere stricată (e clauza de abrogare/tranzitorie)
              if (blame.broken_by_id && actIndex.isSameAct(srcAct, actIndex.getAct(blame.broken_by_id))) {
                totals.skipped_non_normative.self_repealer++;
                continue;
              }
              const ins = blameTracer.checkInsertedAfterBreak({
                sourceAct: srcAct,
                sourceUnitId: item.id,
                sourceUnitNotes: item.notes,
                targetAct: targetTextAct,
                unitPath: uid,
                brokenOn: blame.broken_on,
              });

              addFinding(`${checkType}:${srcAct.id}:${item.id}:${targetTextAct.id}:${uid}`, {
                check: checkType,
                classification: 'broken',
                section: item.section,
                source: sourceBlock(srcAct, srcEntry, item.id, item.label),
                target: targetBlock(targetTextAct, targetEntry, uid, res.text ?? null),
                ref: {
                  via: ref.via,
                  raw: ref.raw,
                  sentence: ref.sentence.slice(0, 600),
                  by_code_name: ref.byCodeName,
                  occurrences: 1,
                },
                redirect: null,
                blame: {
                  ...blame,
                  ...(blame.broken_by_slug ? { broken_by_url: `${BASE_URL}${blame.broken_by_slug}` } : {}),
                  ...ins,
                },
              });
            }
            continue;
          }

          // ── B. Trimitere INTERNĂ (Check 4) ──
          if (ref.kind === 'internal' && ref.unitIds?.length) {
            const evalInternal = (uid) => {
              // Dacă suntem într-o anexă cu articole proprii (regulament/norme), încercăm întâi articolul din anexă!
              if (item.annex && item.annex.units.length > 0 && uid.startsWith('art-')) {
                const axRes = checkUnitPath(pd, `${item.annex.id}/${uid}`);
                if (axRes.status === 'ok' || axRes.status === 'ambiguous') return axRes;
                const mainRes = checkUnitPath(pd, uid);
                if (mainRes.status === 'ok' || mainRes.status === 'ambiguous') return mainRes;
                return axRes.status === 'repealed' ? axRes : mainRes;
              }
              return checkUnitPath(pd, uid);
            };

            const checks = ref.unitIds.map((uid) => ({ uid, res: evalInternal(uid) }));
            const endpointsOk =
              ref.fromRange &&
              checks.length >= 3 &&
              checks[0].res.status === 'ok' &&
              checks[checks.length - 1].res.status === 'ok';

            for (let ci = 0; ci < checks.length; ci++) {
              const { uid, res } = checks[ci];
              if (res.status === 'ok' || res.status === 'ambiguous') continue;
              if (res.status === 'incomplete_annexes') {
                totals.skipped_incomplete_annexes++;
                continue;
              }
              if (endpointsOk && ci > 0 && ci < checks.length - 1) {
                totals.skipped_range_interior++;
                continue;
              }
              if (res.status === 'missing' && srcEntry.unconsolidatedWithAmendments) {
                totals.skipped_unconsolidated_target++;
                continue;
              }

              const checkType = res.status === 'repealed' ? 'internal_repealed_unit' : 'internal_missing_unit';
              const intRedirect = checkType === 'internal_repealed_unit' ? findInternalRedirect(pd, item.id, uid) : null;
              const blame = blameTracer.traceUnitBreak(srcAct, uid, res);
              const ins = blameTracer.checkInsertedAfterBreak({
                sourceAct: srcAct,
                sourceUnitId: item.id,
                sourceUnitNotes: item.notes,
                targetAct: srcAct,
                unitPath: uid,
                brokenOn: blame.broken_on,
              });

              addFinding(`${checkType}:${srcAct.id}:${item.id}:${uid}`, {
                check: checkType,
                classification: intRedirect ? 'stale_redirected' : 'broken',
                section: item.section,
                source: sourceBlock(srcAct, srcEntry, item.id, item.label),
                target: targetBlock(srcAct, srcEntry, uid, res.text ?? null),
                ref: {
                  via: ref.via,
                  raw: ref.raw,
                  sentence: ref.sentence.slice(0, 600),
                  by_code_name: false,
                  occurrences: 1,
                },
                redirect: intRedirect,
                blame: {
                  ...blame,
                  ...(blame.broken_by_slug ? { broken_by_url: `${BASE_URL}${blame.broken_by_slug}` } : {}),
                  ...ins,
                },
              });
            }
          }
        }
      }

      if ((i + 1) % 200 === 0 || i === corpus.length - 1) {
        log(`[scan] Progress: ${i + 1}/${corpus.length} acts, ${findings.length} findings so far (${Date.now() - t0}ms)`);
      }
    }

    // ─── Sumar și scriere fișiere ───────────────────────────────────────────────────────────────────────────────
    fs.mkdirSync(outDir, { recursive: true });
    const ndjsonPath = path.join(outDir, 'findings.ndjson');
    fs.writeFileSync(ndjsonPath, findings.map((f) => JSON.stringify(f)).join('\n') + (findings.length ? '\n' : ''), 'utf8');

    // Agregăm statisticile pe categorii și top dead targets
    const byCheckClass = {};
    const deadTargetCounts = new Map();
    let insertedAfterBreakBroken = 0;
    let insertedAfterBreakAll = 0;
    let targetMayLagCount = 0;
    let targetIntegratedNotConfirmed = 0;

    for (const f of findings) {
      const k = `${f.check}:${f.classification}`;
      byCheckClass[k] = (byCheckClass[k] ?? 0) + 1;
      if (f.blame?.inserted_after_break) {
        insertedAfterBreakAll++;
        if (f.classification === 'broken') insertedAfterBreakBroken++;
      }
      if (f.target?.may_lag) targetMayLagCount++;
      if (f.target?.doc_source === 'consolidated' && f.target?.integrated !== 'confirmed') {
        targetIntegratedNotConfirmed++;
      }
      if (f.check === 'repealed_act' && f.target) {
        const key = f.target.slug;
        let rec = deadTargetCounts.get(key);
        if (!rec) {
          rec = {
            slug: f.target.slug,
            cite: f.target.cite,
            url: f.target.url,
            classification: f.classification,
            redirect_act: f.redirect?.act_cite ?? null,
            redirect_unit: f.redirect?.unit_id ?? null,
            broken_by: f.blame?.broken_by_cite ?? null,
            broken_on: f.blame?.broken_on ?? null,
            findings: 0,
            citing_acts: new Set(),
          };
          deadTargetCounts.set(key, rec);
        }
        rec.findings++;
        rec.citing_acts.add(f.source.slug);
      }
    }

    const topDeadTargets = [...deadTargetCounts.values()]
      .map((r) => ({ ...r, citing_acts: r.citing_acts.size }))
      .sort((a, b) => b.citing_acts - a.citing_acts || b.findings - a.findings)
      .slice(0, 30);

    const runtimeMs = Date.now() - t0;
    const summary = {
      generated_at: new Date().toISOString(),
      data_generation: metaRows.generation,
      data_date: dataDate,
      runtime_ms: runtimeMs,
      totals,
      ordin_corpus: ordinStats(store.meta, dataDate),
      findings_total: findings.length,
      by_check_and_classification: byCheckClass,
      inserted_after_break: { all: insertedAfterBreakAll, broken_only: insertedAfterBreakBroken },
      target_lag_notes: {
        may_lag_findings: targetMayLagCount,
        target_integrated_not_confirmed: targetIntegratedNotConfirmed,
      },
      dropped_noisy_checks: {
        duplicate_numbering: {
          candidates: totals.dropped_noisy_duplicate_numbering,
          reason: '0% precision on manual audit in gen-40 (portal consolidation artifacts, reproduced notes, umbrella acts)',
          examples: droppedDuplicateSamples,
        },
      },
      top_dead_targets: topDeadTargets,
    };

    const summaryPath = path.join(outDir, 'summary.json');
    fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
    log(`[scan] Done in ${(runtimeMs / 1000).toFixed(2)}s. Wrote ${findings.length} findings to ${ndjsonPath}.`);
    return summary;
  } finally {
    store.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const includePreamble = process.argv.includes('--include-preamble');
  const summary = runScan({ includePreamble });
  console.log('\n=== SUMMARY ===');
  console.log(JSON.stringify(summary.by_check_and_classification, null, 2));
  console.log('Inserted after break:', summary.inserted_after_break);
  console.log('Target lag notes:', summary.target_lag_notes);
  console.log('Top 10 dead targets:');
  for (const t of summary.top_dead_targets.slice(0, 10)) {
    console.log(`  ${t.cite} (${t.slug}): ${t.findings} refs from ${t.citing_acts} acts [${t.classification}] broken_by=${t.broken_by} (${t.broken_on})`);
  }
}
