#!/usr/bin/env node
// Scanner de trimiteri legislative rupte în legislația românească (destrajă.ro/acte).
// Rulează determinist peste `.cache/acte/gen-40/meta.sqlite` și shard-urile de blob-uri.
//
// Corpus lărgit în două grupuri raportate strict separat:
//   1. `confirmed_in_force`:   `status = 'in_vigoare'` (fără relație `abroga` cu `scope = 'total'`) — baza cifrelor principale;
//   2. `unknown_not_repealed`: `status = 'necunoscut'` fără relație `abroga` cu `scope = 'total'` — raportat separat.
// Ambele acoperă `kind IN ('lege','oug','og','hg','cod')`.
//
// Ieșiri:
//   - `out/findings.ndjson` (o constatare per linie, etichetată cu `corpus_group`, ID-uri interne + blame)
//   - `out/summary.json`    (statistici separate per grup + inventar `cod` + estimare `ordin` + top ținte abrogate + amenzi și pedepse cu minimul peste maxim + runtime)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { parseDocument, checkUnitPath } from './doc.mjs';
import { buildActIndex, extractReferences } from './resolver.mjs';
import { createRedirectFinder, createBlameTracer } from './redirect.mjs';
import { sanctionRanges } from './sanctiuni.mjs';
import { ACTE_DIR as DEFAULT_ACTE_DIR, TRIMITERI_CACHE_DIR as DEFAULT_OUT_DIR } from './paths.mjs';

// Fraza păstrată în semnalare: cel mult 600 de caractere, în jurul trimiterii (într-o listă lungă, trimiterea poate fi
// după primele 600). Capetele tăiate sunt marcate cu „…”.
export function sentenceAround(sentence, raw, max = 600) {
  const text = String(sentence ?? '');
  if (text.length <= max) return text;
  const at = raw ? text.indexOf(raw) : -1;
  if (at < 0) return `${text.slice(0, max)}…`;
  let start = Math.max(0, at - Math.round((max - raw.length) / 2));
  const end = Math.min(text.length, start + max);
  start = Math.max(0, end - max);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

/**
 * „în condițiile art. 7 alin. (4)-(6) și ale art. 21^2 din OUG nr. 93/2012”: actul numit la sfârșit poate ține doar de ultimul
 * articol, iar cel dinainte să fie chiar al legii care trimite (Legea nr. 236/2018, art. 28 alin. (6)).
 */
export function maybeOwnArticle(raw, uid) {
  const arts = [...String(raw ?? '').matchAll(/\bart\.?\s*(\d+(?:\^\d+)?)/gi)].map((m) => m[1]);
  return arts.length > 1 && uid.split('/')[0] !== `art-${arts.at(-1)}`;
}

const BASE_URL = 'https://destraja.ro/acte/';

/**
 * Selectează corpusul lărgit în două grupuri separate:
 * - `confirmed_in_force`:   `status = 'in_vigoare'` și fără relație `abroga` (`scope = 'total'`)
 * - `unknown_not_repealed`: `status = 'necunoscut'` și fără relație `abroga` (`scope = 'total'`)
 * Ambele pe `kind IN ('lege','oug','og','hg','cod')`, cu deduplicarea wrapper-elor parlamentare 1-unit (`lege-227-2015` → `cod-fiscal-2015`).
 */
export function selectCorpus(meta, actIndex) {
  const totalRepealedSet = new Set(
    meta
      .prepare("SELECT DISTINCT to_id FROM relations WHERE effect = 'abroga' AND scope = 'total' AND to_id IS NOT NULL")
      .all()
      .map((r) => r.to_id),
  );

  const rawRows = meta
    .prepare(
      `SELECT id, kind, status FROM acts
       WHERE kind IN ('lege','oug','og','hg','cod')
         AND status IN ('in_vigoare', 'necunoscut')
       ORDER BY CASE status WHEN 'in_vigoare' THEN 0 ELSE 1 END,
                CASE kind WHEN 'cod' THEN 0 WHEN 'lege' THEN 1 WHEN 'oug' THEN 2 WHEN 'og' THEN 3 ELSE 4 END,
                year, id`,
    )
    .all();

  const rawByGroupAndKind = {
    confirmed_in_force: {},
    unknown_not_repealed: {},
  };
  const excludedByTotalAbroga = {
    confirmed_in_force: {},
    unknown_not_repealed: {},
  };
  const wrappersMapped = {
    confirmed_in_force: 0,
    unknown_not_repealed: 0,
  };

  const seen = new Set();
  const items = []; // { act, group }

  for (const r of rawRows) {
    const act = actIndex.getAct(r.id);
    if (!act) continue;
    const group = r.status === 'in_vigoare' ? 'confirmed_in_force' : 'unknown_not_repealed';
    const target = actIndex.textTargetOf(act);
    const adopting = actIndex.adoptingActOf(target);

    // Excludem orice act care are o relație `abroga` cu `scope = 'total'` spre el (sau spre perechea wrapper/cod)
    const isTotalRepealed =
      totalRepealedSet.has(act.id) ||
      totalRepealedSet.has(target.id) ||
      (adopting && totalRepealedSet.has(adopting.id));
    if (isTotalRepealed) {
      excludedByTotalAbroga[group][r.kind] = (excludedByTotalAbroga[group][r.kind] ?? 0) + 1;
      continue;
    }

    rawByGroupAndKind[group][r.kind] = (rawByGroupAndKind[group][r.kind] ?? 0) + 1;

    if (target.id !== act.id) {
      wrappersMapped[group]++;
    }
    if (seen.has(target.id)) continue;
    seen.add(target.id);
    items.push({ act: target, group });
  }

  return { items, rawByGroupAndKind, excludedByTotalAbroga, wrappersMapped };
}

/** Inventar complet al rândurilor `kind = 'cod'` din `gen-40`. */
export function codInventory(meta) {
  const byStatus = meta
    .prepare(
      `SELECT a.status,
              count(*) total,
              sum(a.has_text) with_text,
              sum(CASE WHEN a.latest_form_id IS NOT NULL THEN 1 ELSE 0 END) consolidated,
              sum(CASE WHEN EXISTS (
                SELECT 1 FROM relations r WHERE r.to_id = a.id AND r.effect = 'abroga' AND r.scope = 'total'
              ) THEN 1 ELSE 0 END) with_total_abroga,
              sum(CASE WHEN a.issuer_key = 'parlamentul' THEN 1 ELSE 0 END) parliamentary
       FROM acts a WHERE a.kind = 'cod'
       GROUP BY a.status ORDER BY a.status`,
    )
    .all();
  const confirmedList = meta
    .prepare(
      `SELECT slug, issuer_key, year, code_name, title,
              CASE WHEN latest_form_id IS NOT NULL THEN 1 ELSE 0 END consolidated
       FROM acts WHERE kind = 'cod' AND status = 'in_vigoare'
       ORDER BY year, slug`,
    )
    .all();
  return { byStatus, confirmedList };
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
  const unknownNotRepealed = meta
    .prepare(
      `SELECT count(*) n FROM acts a
       WHERE a.kind = 'ordin' AND a.status = 'necunoscut'
         AND NOT EXISTS (SELECT 1 FROM relations r WHERE r.to_id = a.id AND r.effect = 'abroga' AND r.scope = 'total')`,
    )
    .get().n;
  return { byStatus, unknownNotRepealed, recentConsolidatedWithin3Years: recentForm, cutoffDate: cutoff };
}

function makeGroupStats() {
  return {
    totals: {
      corpus_acts: 0,
      corpus_by_kind: {},
      corpus_with_text: 0,
      corpus_no_text_count: 0,
      corpus_no_text_sample: [],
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
      skipped_maybe_own_article: 0,
      dropped_noisy_duplicate_numbering: 0,
    },
    droppedDuplicateSamples: [],
    findings_total: 0,
    by_check_and_classification: {},
    inserted_after_break: { all: 0, broken_only: 0 },
    target_lag_notes: { may_lag_findings: 0, target_integrated_not_confirmed: 0 },
    deadTargetCounts: new Map(),
  };
}

function finalizeGroupStats(g) {
  const topDeadTargets = [...g.deadTargetCounts.values()]
    .map((r) => ({ ...r, citing_acts: r.citing_acts.size }))
    .sort((a, b) => b.citing_acts - a.citing_acts || b.findings - a.findings)
    .slice(0, 30);

  return {
    totals: g.totals,
    findings_total: g.findings_total,
    by_check_and_classification: g.by_check_and_classification,
    inserted_after_break: g.inserted_after_break,
    target_lag_notes: g.target_lag_notes,
    dropped_noisy_checks: {
      duplicate_numbering: {
        candidates: g.totals.dropped_noisy_duplicate_numbering,
        reason: '0% precision on manual audit in gen-40 (portal consolidation artifacts, reproduced notes, umbrella acts)',
        examples: g.droppedDuplicateSamples,
      },
    },
    top_dead_targets: topDeadTargets,
  };
}

function recordFindingInStats(g, f) {
  g.findings_total++;
  const k = `${f.check}:${f.classification}`;
  g.by_check_and_classification[k] = (g.by_check_and_classification[k] ?? 0) + 1;
  if (f.blame?.inserted_after_break) {
    g.inserted_after_break.all++;
    if (f.classification === 'broken') g.inserted_after_break.broken_only++;
  }
  if (f.target?.may_lag) g.target_lag_notes.may_lag_findings++;
  if (f.target?.doc_source === 'consolidated' && f.target?.integrated !== 'confirmed') {
    g.target_lag_notes.target_integrated_not_confirmed++;
  }
  if (f.check === 'repealed_act' && f.target) {
    const key = f.target.slug;
    let rec = g.deadTargetCounts.get(key);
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
      g.deadTargetCounts.set(key, rec);
    }
    rec.findings++;
    rec.citing_acts.add(f.source.slug);
  }
}

export function runScan({
  acteDir = DEFAULT_ACTE_DIR,
  outDir = DEFAULT_OUT_DIR,
  includePreamble = false,
  onlyConfirmed = false,
  log = console.log,
} = {}) {
  const t0 = Date.now();
  const store = openStore(acteDir);
  let outFd = null;

  try {
    const metaRows = Object.fromEntries(store.meta.prepare('SELECT key, value FROM meta').all().map((r) => [r.key, r.value]));
    const dataDate = metaRows.data_date ?? '2026-11-27';

    log(`[scan] Building act index from ${store.genDir} (data_date=${dataDate})...`);
    const actIndex = buildActIndex(store.meta);
    log(`[scan] Indexed ${actIndex.byId.size} acts (${Date.now() - t0}ms).`);

    function buildParsedEntry(textAct) {
      const latest = store.latestDoc(textAct.id);
      if (!latest) return null;
      const parsed = parseDocument(latest.doc, store.units(latest.doc));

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

      return {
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
    }

    // Cache LRU dedicat EXCLUSIV țintelor și abrogatorilor (separat de actele sursă, ca 42k HG-uri sursă să nu evicteze Codul fiscal!)
    const targetDocCache = new Map();
    const MAX_TARGET_CACHE = 1800;

    function loadTargetParsed(actId) {
      if (targetDocCache.has(actId)) {
        const v = targetDocCache.get(actId);
        // Refresh LRU position
        targetDocCache.delete(actId);
        targetDocCache.set(actId, v);
        return v;
      }
      const act = actIndex.getAct(actId);
      const textAct = actIndex.textTargetOf(act);
      if (!textAct) {
        targetDocCache.set(actId, null);
        return null;
      }
      if (targetDocCache.has(textAct.id)) {
        const v = targetDocCache.get(textAct.id);
        targetDocCache.delete(textAct.id);
        targetDocCache.set(textAct.id, v);
        return v;
      }
      const entry = buildParsedEntry(textAct);
      if (targetDocCache.size >= MAX_TARGET_CACHE) {
        const oldestKey = targetDocCache.keys().next().value;
        targetDocCache.delete(oldestKey);
      }
      targetDocCache.set(textAct.id, entry);
      return entry;
    }

    // Pentru actul sursă curent: reutilizăm cache-ul dacă e deja acolo, altfel parsăm fără să poluăm cache-ul de ținte.
    function loadSourceParsed(srcAct) {
      if (targetDocCache.has(srcAct.id)) return targetDocCache.get(srcAct.id);
      return buildParsedEntry(srcAct);
    }

    const getParsedDoc = (actId) => loadTargetParsed(actId)?.parsed ?? null;
    const redirectFinder = createRedirectFinder(store, actIndex, getParsedDoc);
    const blameTracer = createBlameTracer(store, actIndex);

    const { items: allCorpusItems, rawByGroupAndKind, excludedByTotalAbroga, wrappersMapped } = selectCorpus(
      store.meta,
      actIndex,
    );
    const corpusItems = onlyConfirmed ? allCorpusItems.filter((x) => x.group === 'confirmed_in_force') : allCorpusItems;
    const confirmedCount = corpusItems.filter((x) => x.group === 'confirmed_in_force').length;
    const unknownCount = corpusItems.filter((x) => x.group === 'unknown_not_repealed').length;
    log(
      `[scan] Selected ${corpusItems.length} acts: ${confirmedCount} confirmed_in_force + ${unknownCount} unknown_not_repealed (wrappers mapped: ${wrappersMapped.confirmed_in_force}+${wrappersMapped.unknown_not_repealed}).`,
    );

    const groupStats = {
      confirmed_in_force: makeGroupStats(),
      unknown_not_repealed: makeGroupStats(),
    };
    const combinedStats = makeGroupStats();

    fs.mkdirSync(outDir, { recursive: true });
    const ndjsonPath = path.join(outDir, 'findings.ndjson');
    outFd = fs.openSync(ndjsonPath, 'w');
    let nextFindingSeq = 1;
    const sanctions = { ranges: 0, inverted: [] };

    function sourceBlock(srcAct, srcEntry, unitId, unitLabel) {
      const adopting = actIndex.adoptingActOf(srcAct);
      return {
        act_id: srcAct.id,
        slug: srcAct.slug,
        url: `${BASE_URL}${srcAct.slug}`,
        cite: adopting ? `${srcAct.code_name ?? srcAct.cite} (${adopting.cite})` : srcAct.cite,
        kind: srcAct.kind,
        status: srcAct.status,
        unit_id: unitId,
        unit_label: unitLabel,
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
        doc_source: targetEntry?.docSource ?? null,
        integrated: targetEntry?.integrated ?? null,
        valid_from: targetEntry?.validFrom ?? null,
        may_lag: targetEntry?.mayLag ?? false,
        lag_reasons: targetEntry?.lagReasons ?? [],
        flags: targetAct.flags ?? [],
        ...(unitText != null ? { unit_text: unitText.slice(0, 400) } : {}),
      };
    }

    function findInternalRedirect(parsedDoc, srcUnitId, targetUnitId) {
      const srcNum = srcUnitId.replace(/^art-/, '');
      const tgtNum = targetUnitId.split('/')[0].replace(/^art-/, '');
      const srcEsc = srcNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const tgtEsc = tgtNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`trimiter(?:e|ea|ile)[\\s\\S]{0,160}art\\.?\\s*${tgtEsc}[\\s\\S]{0,120}(?:se\\s+consider|se\\s+[îi]n[țţ]eleg|se\\s+[îi]nlocui)`, 'iu');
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
    for (let i = 0; i < corpusItems.length; i++) {
      const { act: srcAct, group } = corpusItems[i];
      const gs = groupStats[group];
      const gt = gs.totals;
      const ct = combinedStats.totals;

      gt.corpus_acts++;
      ct.corpus_acts++;
      gt.corpus_by_kind[srcAct.kind] = (gt.corpus_by_kind[srcAct.kind] ?? 0) + 1;
      ct.corpus_by_kind[srcAct.kind] = (ct.corpus_by_kind[srcAct.kind] ?? 0) + 1;
      if (srcAct.flags?.includes('low_quality_text')) {
        gt.corpus_flagged_low_quality++;
        ct.corpus_flagged_low_quality++;
      }

      const srcEntry = loadSourceParsed(srcAct);
      if (!srcEntry) {
        gt.corpus_no_text_count++;
        ct.corpus_no_text_count++;
        if (gt.corpus_no_text_sample.length < 20) gt.corpus_no_text_sample.push({ slug: srcAct.slug, flags: srcAct.flags });
        if (ct.corpus_no_text_sample.length < 20) ct.corpus_no_text_sample.push({ slug: srcAct.slug, flags: srcAct.flags });
        continue;
      }
      gt.corpus_with_text++;
      ct.corpus_with_text++;
      if (srcEntry.docSource === 'consolidated') {
        gt.corpus_consolidated++;
        ct.corpus_consolidated++;
        if (srcEntry.integrated === 'confirmed') {
          gt.corpus_integrated_confirmed++;
          ct.corpus_integrated_confirmed++;
        } else {
          gt.corpus_integrated_other++;
          ct.corpus_integrated_other++;
        }
      } else {
        gt.corpus_published_only++;
        ct.corpus_published_only++;
      }

      const pd = srcEntry.parsed;

      // Check 5 (noisy category dropped from findings.ndjson, tracked transparently in summary.json)
      for (const dup of pd.duplicates) {
        if (/^art-[ivxl]+/.test(dup.unit_id) && pd.numbering === 'arabic') continue;
        const nonEmpty = dup.occurrences.filter((o) => o.snippet.trim().length > 0);
        if (nonEmpty.length < 2) continue;
        gt.dropped_noisy_duplicate_numbering++;
        ct.dropped_noisy_duplicate_numbering++;
        if (gs.droppedDuplicateSamples.length < 15) {
          gs.droppedDuplicateSamples.push({
            slug: srcAct.slug,
            unit_id: dup.unit_id,
            count: dup.count,
            occurrences: dup.occurrences.map((o) => ({ sourceItemId: o.sourceItemId, snippet: o.snippet.slice(0, 120) })),
          });
        }
      }

      // Deduplicare strict per act sursă (scriem în stream la finalul fiecărui act)
      const actFindings = [];
      const actDedup = new Map();
      function addFinding(key, obj) {
        if (actDedup.has(key)) {
          actDedup.get(key).ref.occurrences++;
          return;
        }
        obj.id = `F-${String(nextFindingSeq++).padStart(6, '0')}`;
        obj.corpus_group = group;
        actDedup.set(key, obj);
        actFindings.push(obj);
      }

      const scanItems = [];
      if (pd.preamble.text.trim()) {
        scanItems.push({ id: 'preambul', label: 'Preambul', section: 'preamble', text: pd.preamble.text, notes: [], annex: null });
      }
      for (const u of pd.mainUnits) {
        if (u.parsed.repealed) continue;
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

      const isAmendingAct = /^\s*(?:pentru|privind)\s+(?:modificarea|completarea|abrogarea)\b/iu.test(srcAct.title ?? '');

      for (const item of scanItems) {
        gt.units_scanned++;
        ct.units_scanned++;
        if (group === 'confirmed_in_force') {
          const ranges = sanctionRanges(item.text);
          sanctions.ranges += ranges.length;
          for (const r of ranges) if (r.min > r.max) sanctions.inverted.push({ slug: srcAct.slug, unit_id: item.id, raw: r.raw });
        }
        const { refs, stats } = extractReferences(item.text, actIndex, srcAct, {
          numbering: pd.numbering ?? 'arabic',
          allowBareInternal: item.section !== 'preamble' && !item.isAmendingUnit && !isAmendingAct,
        });

        gt.refs_unit_total += stats.totalUnitRefs;
        gt.refs_unit_resolved += stats.resolvedUnitRefs;
        gt.refs_unit_ambiguous += stats.ambiguousUnitRefs;
        gt.refs_unit_unresolved += stats.unresolvedUnitRefs;
        gt.refs_unit_other += stats.otherUnitRefs;
        gt.mentions_act_total += stats.totalActMentions;
        gt.mentions_act_resolved += stats.resolvedActMentions;
        gt.mentions_act_ambiguous += stats.ambiguousActMentions;
        gt.mentions_act_unresolved += stats.unresolvedActMentions;

        ct.refs_unit_total += stats.totalUnitRefs;
        ct.refs_unit_resolved += stats.resolvedUnitRefs;
        ct.refs_unit_ambiguous += stats.ambiguousUnitRefs;
        ct.refs_unit_unresolved += stats.unresolvedUnitRefs;
        ct.refs_unit_other += stats.otherUnitRefs;
        ct.mentions_act_total += stats.totalActMentions;
        ct.mentions_act_resolved += stats.resolvedActMentions;
        ct.mentions_act_ambiguous += stats.ambiguousActMentions;
        ct.mentions_act_unresolved += stats.unresolvedActMentions;

        for (const ref of refs) {
          if (ref.context !== 'active') {
            gt.skipped_non_normative[ref.context] = (gt.skipped_non_normative[ref.context] ?? 0) + 1;
            ct.skipped_non_normative[ref.context] = (ct.skipped_non_normative[ref.context] ?? 0) + 1;
            continue;
          }
          if (item.section === 'preamble' && !includePreamble) {
            gt.skipped_preamble++;
            ct.skipped_preamble++;
            continue;
          }

          // ── A. Trimitere EXTERNĂ ──
          if (ref.kind === 'external') {
            const targetAct = ref.targetAct;
            const effStatus = actIndex.effectiveStatusOf(targetAct);

            // Check 1: Reference to a repealed act
            if (effStatus?.status === 'abrogat') {
              const blame = blameTracer.traceActBreak(targetAct, dataDate);
              if (blame.repeal_suspect) {
                gt.skipped_suspect_abrogat++;
                ct.skipped_suspect_abrogat++;
                gt.suspect_abrogat_targets[targetAct.slug] = {
                  cite: targetAct.cite,
                  reason: blame.repeal_suspect_reason,
                  refs: (gt.suspect_abrogat_targets[targetAct.slug]?.refs ?? 0) + 1,
                };
                ct.suspect_abrogat_targets[targetAct.slug] = {
                  cite: targetAct.cite,
                  reason: blame.repeal_suspect_reason,
                  refs: (ct.suspect_abrogat_targets[targetAct.slug]?.refs ?? 0) + 1,
                };
                continue;
              }
              if (blame.broken_by_id && actIndex.isSameAct(srcAct, actIndex.getAct(blame.broken_by_id))) {
                gt.skipped_non_normative.self_repealer++;
                ct.skipped_non_normative.self_repealer++;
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
                brokenOn: blame.broken_on,
              });
              addFinding(`rep_act:${item.id}:${targetAct.id}:${unitId ?? ''}`, {
                check: 'repealed_act',
                classification: redirect ? 'stale_redirected' : 'broken',
                section: item.section,
                source: sourceBlock(srcAct, srcEntry, item.id, item.label),
                target: targetBlock(targetAct, null, unitId, null),
                ref: {
                  via: ref.via,
                  raw: ref.raw,
                  sentence: sentenceAround(ref.sentence, ref.raw),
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

            const targetEntry = loadTargetParsed(targetAct.id);
            if (!targetEntry) {
              gt.skipped_target_no_text += ref.unitIds.length;
              ct.skipped_target_no_text += ref.unitIds.length;
              continue;
            }
            const targetTextAct = targetEntry.textAct;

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
                gt.skipped_incomplete_annexes++;
                ct.skipped_incomplete_annexes++;
                continue;
              }
              if (endpointsOk && ci > 0 && ci < checks.length - 1) {
                gt.skipped_range_interior++;
                ct.skipped_range_interior++;
                continue;
              }
              if (res.status === 'missing' && targetEntry.unconsolidatedWithAmendments) {
                gt.skipped_unconsolidated_target++;
                ct.skipped_unconsolidated_target++;
                continue;
              }
              if (res.status === 'missing' && maybeOwnArticle(ref.raw, uid) && checkUnitPath(pd, uid).status === 'ok') {
                gt.skipped_maybe_own_article++;
                ct.skipped_maybe_own_article++;
                continue;
              }

              const checkType = res.status === 'repealed' ? 'repealed_unit' : 'missing_unit';
              const blame = blameTracer.traceUnitBreak(targetTextAct, uid, res);
              if (blame.broken_by_id && actIndex.isSameAct(srcAct, actIndex.getAct(blame.broken_by_id))) {
                gt.skipped_non_normative.self_repealer++;
                ct.skipped_non_normative.self_repealer++;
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

              const redirect =
                checkType === 'repealed_unit' ? redirectFinder.findUnitRedirect(targetTextAct, uid, blame.broken_by_id) : null;

              addFinding(`${checkType}:${item.id}:${targetTextAct.id}:${uid}`, {
                check: checkType,
                classification: redirect ? 'stale_redirected' : 'broken',
                section: item.section,
                source: sourceBlock(srcAct, srcEntry, item.id, item.label),
                target: targetBlock(targetTextAct, targetEntry, uid, res.text ?? null),
                ref: {
                  via: ref.via,
                  raw: ref.raw,
                  sentence: sentenceAround(ref.sentence, ref.raw),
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
            }
            continue;
          }

          // ── B. Trimitere INTERNĂ (Check 4) ──
          if (ref.kind === 'internal' && ref.unitIds?.length) {
            const evalInternal = (uid) => {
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
                gt.skipped_incomplete_annexes++;
                ct.skipped_incomplete_annexes++;
                continue;
              }
              if (endpointsOk && ci > 0 && ci < checks.length - 1) {
                gt.skipped_range_interior++;
                ct.skipped_range_interior++;
                continue;
              }
              if (res.status === 'missing' && srcEntry.unconsolidatedWithAmendments) {
                gt.skipped_unconsolidated_target++;
                ct.skipped_unconsolidated_target++;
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

              addFinding(`${checkType}:${item.id}:${uid}`, {
                check: checkType,
                classification: intRedirect ? 'stale_redirected' : 'broken',
                section: item.section,
                source: sourceBlock(srcAct, srcEntry, item.id, item.label),
                target: targetBlock(srcAct, srcEntry, uid, res.text ?? null),
                ref: {
                  via: ref.via,
                  raw: ref.raw,
                  sentence: sentenceAround(ref.sentence, ref.raw),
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

      // Scriem în stream constatările acestui act și actualizăm agregările
      if (actFindings.length) {
        let chunk = '';
        for (const f of actFindings) {
          recordFindingInStats(gs, f);
          recordFindingInStats(combinedStats, f);
          chunk += JSON.stringify(f) + '\n';
        }
        fs.writeSync(outFd, chunk, null, 'utf8');
      }

      if ((i + 1) % 2000 === 0 || i === confirmedCount - 1 || i === corpusItems.length - 1) {
        log(
          `[scan] Progress: ${i + 1}/${corpusItems.length} acts | confirmed=${groupStats.confirmed_in_force.findings_total} unknown=${groupStats.unknown_not_repealed.findings_total} (${((Date.now() - t0) / 1000).toFixed(1)}s)`,
        );
      }
    }

    fs.closeSync(outFd);
    outFd = null;

    const runtimeMs = Date.now() - t0;
    const summary = {
      generated_at: new Date().toISOString(),
      data_generation: metaRows.generation,
      data_date: dataDate,
      runtime_ms: runtimeMs,
      corpus_selection: {
        raw_non_repealed_by_group_and_kind: rawByGroupAndKind,
        excluded_by_total_abroga: excludedByTotalAbroga,
        parliamentary_code_wrappers_mapped: wrappersMapped,
      },
      cod_inventory: codInventory(store.meta),
      ordin_corpus: ordinStats(store.meta, dataDate),
      groups: {
        confirmed_in_force: finalizeGroupStats(groupStats.confirmed_in_force),
        unknown_not_repealed: finalizeGroupStats(groupStats.unknown_not_repealed),
      },
      combined: finalizeGroupStats(combinedStats),
      sanctions,
    };

    const summaryPath = path.join(outDir, 'summary.json');
    fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
    log(
      `[scan] Done in ${(runtimeMs / 1000).toFixed(2)}s. Wrote ${combinedStats.findings_total} findings (${groupStats.confirmed_in_force.findings_total} confirmed + ${groupStats.unknown_not_repealed.findings_total} unknown_not_repealed) to ${ndjsonPath}.`,
    );
    return summary;
  } finally {
    if (outFd != null) {
      try {
        fs.closeSync(outFd);
      } catch {
        // ignore
      }
    }
    store.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const includePreamble = process.argv.includes('--include-preamble');
  const onlyConfirmed = process.argv.includes('--confirmed-only');
  const summary = runScan({ includePreamble, onlyConfirmed });
  console.log('\n=== CONFIRMED IN FORCE (HEADLINE) ===');
  console.log(JSON.stringify(summary.groups.confirmed_in_force.by_check_and_classification, null, 2));
  console.log('Inserted after break (confirmed):', summary.groups.confirmed_in_force.inserted_after_break);
  console.log('\n=== STATUS UNKNOWN, NOT KNOWN REPEALED ===');
  console.log(JSON.stringify(summary.groups.unknown_not_repealed.by_check_and_classification, null, 2));
  console.log('Inserted after break (unknown):', summary.groups.unknown_not_repealed.inserted_after_break);
}
