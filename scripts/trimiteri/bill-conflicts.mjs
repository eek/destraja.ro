#!/usr/bin/env node
// Layer 2B: Detector determinist de conflicte legislative concurente între proiecte de lege active în Parlament.
// Identifică perechi/grupuri de proiecte DISTINCTE aflate simultan în procedură care:
//   1. `concurrent_insert_collision`  — inserează EXACT același ID nou (ex. art. 12^1, alin. (3^1), lit. d^1)) în aceeași lege
//   2. `concurrent_repeal_vs_modify`  — un proiect abrogă o unitate pe care alt proiect o modifică/completează
//   3. `concurrent_unit_modification` — două sau mai multe proiecte rescriu aceeași unitate precisă din aceeași lege
//
// Unește perechile Senat↔Cameră ale aceluiași proiect (câmpul `senat` din data/cdep/index.json),
// astfel încât un proiect să nu intre niciodată în conflict cu propria sa versiune din cealaltă cameră.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { register } from 'node:module';
import { openStore } from './store.mjs';
import { aknRef } from './akn.mjs';
import { buildActIndex } from './resolver.mjs';
import {
  loadBillMetadata,
  parseAmendingHeader,
  extractInsertedUnitIds,
  RENUMBER_CLAUSE_RE,
  hasForeignText,
  readBillFormText,
} from './lint-bills.mjs';

import {
  ACTE_DIR as DEFAULT_ACTE_DIR,
  DATA_DIR as DEFAULT_DATA_DIR,
  TRIMITERI_CACHE_DIR as DEFAULT_OUT_DIR,
} from './paths.mjs';

register('../lib/ts-resolve.mjs', import.meta.url);
const { findRefs, refIds } = await import('../../src/lib/citari.ts');

const BASE_URL = 'https://destraja.ro';

/**
 * Un proiect trecut de la Senat la Cameră are două numere (B552/2026 și Pl-x 809/2026), dar e același proiect, deci nu se
 * suprapune cu el însuși. Perechea o dă câmpul `senat` din data/cdep/index.json, același după care site-ul face pagina.
 */
export function buildInitiativeGroups(dataDir = DEFAULT_DATA_DIR) {
  const billMeta = loadBillMetadata(dataDir);
  const canonicalOf = (slug) => billMeta.get(slug)?.senat ?? slug;
  return { canonicalOf, sameInitiative: (a, b) => canonicalOf(a) === canonicalOf(b) };
}

/** Normalizează textul propus al unei modificări pentru a detecta texte identice vs divergente. */
export function normalizeProposalText(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/ş/g, 'ș')
    .replace(/ţ/g, 'ț')
    .replace(/[„”«»"']/g, '')
    .replace(/\b(art|alin|lit|pct)\.\s*/g, '$1. ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Clasifică un grup de operații concurente ale unor proiecte distincte pe aceeași unitate `(act, unitId)`.
 * Întoarce lista de conflicte detectate (`concurrent_insert_collision`, `concurrent_repeal_vs_modify`, `concurrent_unit_modification`).
 */
export function classifyUnitOperations(ops) {
  // Păstrăm cel mult o intrare per inițiativă canonică și tip de operație
  const byOp = { introduce: new Map(), abroga: new Map(), modifica: new Map(), completeaza: new Map() };
  for (const item of ops) {
    const bucket = byOp[item.op];
    if (!bucket) continue;
    if (!bucket.has(item.initiative)) bucket.set(item.initiative, item);
  }

  const out = [];

  // 1. `concurrent_insert_collision`: >= 2 inițiative distincte inserează EXACT același unitId
  if (byOp.introduce.size >= 2) {
    const entries = [...byOp.introduce.values()];
    const distinctBodies = new Set(entries.map((e) => normalizeProposalText(e.body).slice(0, 1500))).size;
    out.push({
      conflict_kind: 'concurrent_insert_collision',
      severity: 'error',
      divergent_texts: distinctBodies > 1,
      bills: entries,
    });
  }

  // 2. `concurrent_repeal_vs_modify`: cel puțin o inițiativă abrogă și cel puțin o altă inițiativă modifică/completează
  const repealers = [...byOp.abroga.values()];
  const modifiers = [...new Map([...byOp.modifica, ...byOp.completeaza]).values()];
  if (repealers.length >= 1 && modifiers.length >= 1) {
    const distinctInits = new Set([...repealers.map((r) => r.initiative), ...modifiers.map((m) => m.initiative)]);
    if (distinctInits.size >= 2) {
      // Combinăm unic per inițiativă (preferând `abroga` dacă același proiect apare cumva)
      const combined = new Map();
      for (const r of repealers) combined.set(r.initiative, r);
      for (const m of modifiers) if (!combined.has(m.initiative)) combined.set(m.initiative, m);
      if (combined.size >= 2) {
        out.push({
          conflict_kind: 'concurrent_repeal_vs_modify',
          severity: 'error',
          divergent_texts: true,
          bills: [...combined.values()],
        });
      }
    }
  }

  // 3. `concurrent_unit_modification`: >= 2 inițiative distincte modifică (`se modifică`) aceeași unitate precisă
  if (byOp.modifica.size >= 2) {
    const entries = [...byOp.modifica.values()];
    const distinctBodies = new Set(entries.map((e) => normalizeProposalText(e.body).slice(0, 1500))).size;
    out.push({
      conflict_kind: 'concurrent_unit_modification',
      severity: 'warning',
      divergent_texts: distinctBodies > 1,
      bills: entries,
    });
  }

  return out;
}

/** Rulează detectorul de conflicte multi-proiect pe toate proiectele active din `data/citari/`. */
export function runBillConflicts({
  acteDir = DEFAULT_ACTE_DIR,
  dataDir = DEFAULT_DATA_DIR,
  outDir = DEFAULT_OUT_DIR,
  log = console.log,
} = {}) {
  const t0 = Date.now();
  const store = openStore(acteDir);
  try {
    const metaRows = Object.fromEntries(store.meta.prepare('SELECT key, value FROM meta').all().map((r) => [r.key, r.value]));
    const actIndex = buildActIndex(store.meta);
    const billMeta = loadBillMetadata(dataDir);
    const groups = buildInitiativeGroups(dataDir);

    const citariDir = path.join(dataDir, 'citari');
    const files = fs.readdirSync(citariDir).filter((f) => f.endsWith('.json')).sort();

    // Păstrăm o singură intrare per inițiativă (preferăm forma de Cameră dacă există și la Senat și la Cameră)
    const initiativeChoice = new Map(); // canonicalKey -> { slug, bm, cit, pickedForm }
    let pendingBills = 0;
    let deduplicatedCrossChamber = 0;

    for (const fn of files) {
      const slug = fn.replace(/\.json$/, '');
      const bm = billMeta.get(slug) ?? {
        slug,
        billId: slug,
        title: slug,
        chamber: slug.startsWith('b') ? 'senat' : slug.startsWith('plx') ? 'camera' : slug.startsWith('guv') ? 'guvern' : 'other',
        stage: 'necunoscut',
        pending: true,
        url: slug.startsWith('plx') ? `${BASE_URL}/camera/${slug}` : `${BASE_URL}/legi/${slug}`,
      };
      if (!bm.pending || bm.chamber === 'guvern') continue;
      const cit = JSON.parse(fs.readFileSync(path.join(citariDir, fn), 'utf8'));
      if (cit.approval) continue;
      const own = cit.own ?? {};
      const pickedForm = ['camera', 'senat', 'initiator'].find((k) => own[k] && Object.keys(own[k]).length) ?? Object.keys(own)[0];
      if (!pickedForm || hasForeignText(bm.title, readBillFormText(slug, pickedForm, dataDir))) continue;

      pendingBills++;
      const canon = groups.canonicalOf(slug);
      const prev = initiativeChoice.get(canon);
      if (prev) {
        deduplicatedCrossChamber++;
        // Preferăm pagina de Cameră (mai avansată în traseu) în caz de pereche Senat↔Cameră
        if (bm.chamber === 'camera' && prev.bm.chamber !== 'camera') {
          initiativeChoice.set(canon, { slug, bm, cit, pickedForm });
        }
      } else {
        initiativeChoice.set(canon, { slug, bm, cit, pickedForm });
      }
    }

    // Indexăm toate operațiile per `(textAct.id, unitId)`
    const opsByTargetUnit = new Map(); // `${actId}|${unitId}` -> { act, unitId, ops: [] }
    let opsIndexed = 0;

    for (const [canon, { slug, bm, cit, pickedForm }] of initiativeChoice.entries()) {
      const resolvedActs = (cit.acts ?? []).map((a) => {
        const bySlug = a.acte ? actIndex.bySlug.get(a.acte) : null;
        if (bySlug) return bySlug;
        if (a.portalId && actIndex.getAct(a.portalId)) return actIndex.getAct(a.portalId);
        return null;
      });

      const billBlock = {
        initiative: canon,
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

      const ownForm = cit.own[pickedForm];
      for (const [ptId, ptObj] of Object.entries(ownForm)) {
        const targetAct = ptObj.act != null ? resolvedActs[ptObj.act] : null;
        if (!targetAct) continue;
        const eff = actIndex.effectiveStatusOf(targetAct);
        if (eff?.status === 'abrogat') continue;
        const textAct = actIndex.textTargetOf(targetAct) ?? targetAct;

        const rawText = String(ptObj.text ?? '');
        const { header, headerTargetText, body, op } = parseAmendingHeader(rawText);
        if (op !== 'introduce' && op !== 'abroga' && op !== 'modifica' && op !== 'completeaza') continue;

        const targetRefIds = [];
        for (const r of ptObj.refs ?? []) {
          if (r.act === ptObj.act && Array.isArray(r.ids)) targetRefIds.push(...r.ids);
        }
        const uniqueTargetIds = [...new Set(targetRefIds)];

        let unitIds = [];
        if (op === 'introduce') {
          unitIds = extractInsertedUnitIds(headerTargetText, uniqueTargetIds);
        } else {
          const isWholeAct = /\b[îi]n\s+tot\s+cuprinsul\b/iu.test(headerTargetText);
          const isAnnexScoped = /^(?:La|[ÎI]n)\s+anex[aă](?![\p{L}\p{N}])/iu.test(headerTargetText);
          const isActLevel =
            isWholeAct ||
            isAnnexScoped ||
            /^(?:Legea|Ordonan[țţ]a|Hot[ăa]r[âa]rea|Codul)\b[^:]{0,220}se\s+(?:modific|completeaz)/iu.test(headerTargetText);
          if (!isActLevel) {
            const mRenCut = RENUMBER_CLAUSE_RE.exec(headerTargetText);
            const targetClause = mRenCut ? headerTargetText.slice(0, mRenCut.index) : headerTargetText;
            unitIds = [...new Set(findRefs(targetClause).flatMap((r) => refIds(r)))].filter(
              (uid) => uid !== 'art-unic' && !/^art-[ivxl]+(?:\^\d+)?(?:\/|$)/.test(uid),
            );
          }
        }

        for (const uid of unitIds) {
          const key = `${textAct.id}|${uid}`;
          let bucket = opsByTargetUnit.get(key);
          if (!bucket) {
            bucket = { act: textAct, unitId: uid, ops: [] };
            opsByTargetUnit.set(key, bucket);
          }
          bucket.ops.push({
            ...billBlock,
            unit_id: ptId,
            unit_label: ptObj.label ?? ptId,
            op,
            quote: header.slice(0, 360),
            body: body.slice(0, 420),
          });
          opsIndexed++;
        }
      }
    }

    const conflicts = [];
    const byKind = {
      concurrent_insert_collision: 0,
      concurrent_repeal_vs_modify: 0,
      concurrent_unit_modification: 0,
    };

    const KIND_RANK = {
      concurrent_insert_collision: 0,
      concurrent_repeal_vs_modify: 1,
      concurrent_unit_modification: 2,
    };

    for (const { act, unitId, ops } of opsByTargetUnit.values()) {
      const found = classifyUnitOperations(ops);
      if (!found.length) continue;
      const adopting = actIndex.adoptingActOf(act);
      for (const c of found) {
        byKind[c.conflict_kind]++;
        conflicts.push({
          id: null,
          conflict_kind: c.conflict_kind,
          severity: c.severity,
          divergent_texts: c.divergent_texts,
          bill_count: c.bills.length,
          target: {
            act_id: act.id,
            slug: act.slug,
            url: `${BASE_URL}/acte/${act.slug}`,
            cite: adopting ? `${act.code_name ?? act.cite} (${adopting.cite})` : act.cite,
            unit_id: unitId,
            akn: aknRef(act, unitId, adopting),
          },
          bills: c.bills
            .map(({ initiative: _init, ...b }) => b)
            .sort((a, b) => a.slug.localeCompare(b.slug)),
        });
      }
    }

    conflicts.sort(
      (a, b) =>
        KIND_RANK[a.conflict_kind] - KIND_RANK[b.conflict_kind] ||
        Number(b.divergent_texts) - Number(a.divergent_texts) ||
        b.bill_count - a.bill_count ||
        a.target.slug.localeCompare(b.target.slug) ||
        a.target.unit_id.localeCompare(b.target.unit_id),
    );
    conflicts.forEach((c, i) => {
      c.id = `BC-${String(i + 1).padStart(4, '0')}`;
    });

    const distinctBillsInvolved = new Set(conflicts.flatMap((c) => c.bills.map((b) => b.slug))).size;
    const distinctTargetActs = new Set(conflicts.map((c) => c.target.slug)).size;
    const runtimeMs = Date.now() - t0;

    const summary = {
      generated_at: new Date().toISOString(),
      data_generation: metaRows.generation,
      data_date: metaRows.data_date ?? '2026-11-27',
      runtime_ms: runtimeMs,
      stats: {
        pending_non_approval_bills: pendingBills,
        distinct_initiatives: initiativeChoice.size,
        deduplicated_cross_chamber: deduplicatedCrossChamber,
        unit_operations_indexed: opsIndexed,
        conflicts_total: conflicts.length,
        conflicts_by_kind: byKind,
        distinct_bills_involved: distinctBillsInvolved,
        distinct_target_acts: distinctTargetActs,
      },
      top_conflicts: conflicts.slice(0, 20),
    };

    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, 'bill-conflicts.ndjson'),
      conflicts.map((c) => JSON.stringify(c)).join('\n') + (conflicts.length ? '\n' : ''),
      'utf8',
    );
    fs.writeFileSync(path.join(outDir, 'bill-conflicts-summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');

    log(
      `[bill-conflicts] ${initiativeChoice.size} distinct pending initiatives (${deduplicatedCrossChamber} cross-chamber pairs merged) in ${(runtimeMs / 1000).toFixed(2)}s -> ` +
        `${conflicts.length} conflicts (${byKind.concurrent_insert_collision} insert collisions, ${byKind.concurrent_repeal_vs_modify} repeal-vs-modify, ${byKind.concurrent_unit_modification} concurrent edits) across ${distinctBillsInvolved} bills & ${distinctTargetActs} laws.`,
    );
    return { summary, conflicts };
  } finally {
    store.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { summary, conflicts } = runBillConflicts();
  for (const kind of ['concurrent_insert_collision', 'concurrent_repeal_vs_modify', 'concurrent_unit_modification']) {
    const subset = conflicts.filter((c) => c.conflict_kind === kind);
    console.log(`\n=== ${kind} (${subset.length}) ===`);
    for (const c of subset.slice(0, 12)) {
      console.log(`  [${c.id}] ${c.target.cite} (${c.target.slug}) ${c.target.unit_id} [${c.bill_count} bills, divergent=${c.divergent_texts}]`);
      for (const b of c.bills) {
        console.log(`     - ${b.bill_id} (${b.slug}, ${b.stage}) [${b.op} @ ${b.unit_id}]: ${b.quote.slice(0, 150)}`);
      }
    }
  }
}
