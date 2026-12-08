#!/usr/bin/env node
// Layer 1: Diagnostic determinist de integritate al corpusului gen-40 (.cache/acte).
// Clasifică cele ~47.486 de acte cu status `necunoscut` (fără abrogare totală cunoscută),
// detectează lacune de consolidare (anexe parțiale, salturi de alineate, duplicate, modificări neintegrate,
// republicări învechite citate de proiecte active) și scrie `out/corpus-health.json`.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { parseDocument } from './doc.mjs';
import { buildActIndex, findActMentions } from './resolver.mjs';
import { loadBillMetadata } from './lint-bills.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ACTE_DIR = path.join(ROOT, '.cache/acte');
const DATA_DIR = path.join(ROOT, 'data');
const OUT_DIR = path.join(ROOT, 'out');

/** Extrage perechi (actSlug -> maxRepubYear) din antetul unui proiect (ex. „Legea nr. 35/1994 ..., republicată în MO nr. 507 din 7 iulie 2008”). */
export function extractBillRepublicationYears(billText, actIndex) {
  const out = new Map();
  if (!billText) return out;
  // Permite puncte în abrevieri precum `nr.` și `MO nr. 507`, oprindu-se doar la sfârșit de paragraf sau punct urmat de literă mare/newline.
  const REPUB_TAIL_RE = /^[\s\S]{0,280}?(?<![\p{L}\p{N}_])republicat[ăa](?![\p{L}\p{N}_])[\s\S]{0,180}?\b(19\d{2}|20\d{2})\b/iu;
  for (const m of findActMentions(billText, actIndex)) {
    if (!m.act) continue;
    const textAct = actIndex.textTargetOf(m.act) ?? m.act;
    const rawTail = billText.slice(m.end, m.end + 480);
    // Oprim la primul sfârșit de linie dublă sau nou punct/articol de lege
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

/** Citește textul principal al unui proiect din `data/texts/<slug>/` pentru formularul preferat. */
export function readBillFormText(slug, preferredForm = null, dataDir = DATA_DIR) {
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

/** Extrage anii de republicare menționați în antetele proiectelor active (`data/texts/` + `data/citari/`) pentru fiecare act țintă. */
export function collectBillRepublicationHints(actIndex, dataDir = DATA_DIR) {
  const hints = new Map(); // slug -> { maxRepubYear, bills: Set<string> }
  const citariDir = path.join(dataDir, 'citari');
  if (!fs.existsSync(citariDir)) return hints;
  const billMeta = loadBillMetadata(dataDir);

  for (const fn of fs.readdirSync(citariDir).filter((f) => f.endsWith('.json')).sort()) {
    const slug = fn.replace(/\.json$/, '');
    const bm = billMeta.get(slug);
    if (bm && (!bm.pending || bm.chamber === 'guvern')) continue;
    const formText = readBillFormText(slug, null, dataDir);
    if (!formText) continue;
    // Analizăm doar primii 8.000 de caractere (Art. I / II / III antete de modificare)
    for (const [actSlug, repubYear] of extractBillRepublicationYears(formText.slice(0, 8000), actIndex)) {
      const cur = hints.get(actSlug) || { maxRepubYear: 0, bills: new Set() };
      if (repubYear > cur.maxRepubYear) cur.maxRepubYear = repubYear;
      cur.bills.add(slug);
      hints.set(actSlug, cur);
    }
  }
  return hints;
}

export function runCorpusHealth({ auditStructural = true } = {}) {
  const store = openStore(ACTE_DIR);
  try {
    const actIndex = buildActIndex(store.meta);
    const repubHints = collectBillRepublicationHints(actIndex);

    // 1. Inventar global pe status, status_source, kind și abrogări totale cunoscute
    const repealedTotalIds = new Set(
      store.meta
        .prepare("SELECT DISTINCT to_id FROM relations WHERE effect = 'abroga' AND scope = 'total' AND to_id IS NOT NULL")
        .all()
        .map((r) => r.to_id),
    );

    // Relații de modificare/completare primite (cel mai recent act modificator per țintă)
    const latestAmendByTarget = new Map();
    const amendCountByTarget = new Map();
    for (const row of store.meta
      .prepare(
        `SELECT r.to_id, COUNT(*) AS cnt, MAX(COALESCE(r.effective_on, r.published_on, s.mo_date, s.act_date)) AS latest_date
         FROM relations r
         LEFT JOIN acts s ON s.id = r.from_id
         WHERE r.effect IN ('modifica', 'completeaza') AND r.to_id IS NOT NULL
         GROUP BY r.to_id`,
      )
      .all()) {
      amendCountByTarget.set(row.to_id, row.cnt);
      if (row.latest_date) latestAmendByTarget.set(row.to_id, row.latest_date);
    }

    // Ultima republicare înregistrată în `publications` per act
    const latestRepubByAct = new Map();
    for (const row of store.meta
      .prepare(
        `SELECT act_id, MAX(era) AS max_era, MAX(mo_date) AS max_mo_date
         FROM publications
         WHERE kind = 'republicare'
         GROUP BY act_id`,
      )
      .all()) {
      latestRepubByAct.set(row.act_id, row);
    }

    // Ultima versiune consolidată per act (o singură interogare)
    const latestVersionByAct = new Map();
    for (const row of store.meta
      .prepare(
        `SELECT v.act_id, v.era, v.valid_from, v.integrated, v.quality, v.chars
         FROM versions v
         INNER JOIN (SELECT act_id, MAX(seq) AS max_seq FROM versions WHERE doc IS NOT NULL GROUP BY act_id) m
           ON m.act_id = v.act_id AND m.max_seq = v.seq`,
      )
      .all()) {
      latestVersionByAct.set(row.act_id, row);
    }

    const hasPublishedByAct = new Set(
      store.meta.prepare('SELECT DISTINCT act_id FROM texts WHERE doc IS NOT NULL').all().map((r) => r.act_id),
    );

    const allActs = store.meta
      .prepare('SELECT id, slug, kind, number_norm, year, cite, title, status, status_source, act_date, mo_date, is_code, flags FROM acts')
      .all();

    const byStatus = {};
    const byStatusSource = {};
    const necunoscutBuckets = {
      cod_necunoscut: { count: 0, examples: [] },
      active_primary_recent_or_amended: { count: 0, examples: [] },
      stale_republication_cited_by_bills: { count: 0, examples: [] },
      unconsolidated_with_amendments: { count: 0, examples: [] },
      likely_one_off_hg_or_decizie: { count: 0, examples: [] },
      other_necunoscut_not_repealed: { count: 0, examples: [] },
    };

    const coreKinds = new Set(['cod', 'lege', 'oug', 'og', 'hg']);
    const coreNecunoscutBuckets = {
      cod_necunoscut: { count: 0, examples: [] },
      stale_republication_cited_by_bills: { count: 0, examples: [] },
      unconsolidated_with_amendments: { count: 0, examples: [] },
      active_primary_recent_or_amended: { count: 0, examples: [] },
      likely_one_off_hg: { count: 0, examples: [] },
      other_core_necunoscut: { count: 0, examples: [] },
    };
    const primaryKinds = new Set(['cod', 'lege', 'oug', 'og', 'decret_lege', 'decret']);
    const structuralCandidates = [];
    const staleRepublications = [];
    const unincorporatedAmendments = [];

    for (const a of allActs) {
      byStatus[a.status || 'null'] = (byStatus[a.status || 'null'] || 0) + 1;
      const ssKey = `${a.status || 'null'}:${a.status_source || 'none'}`;
      byStatusSource[ssKey] = (byStatusSource[ssKey] || 0) + 1;

      const knownRepealed = a.status === 'abrogat' || repealedTotalIds.has(a.id);
      const ver = latestVersionByAct.get(a.id) || null;
      const hasPub = hasPublishedByAct.has(a.id);
      const amendCnt = amendCountByTarget.get(a.id) || 0;
      const latestAmendDate = latestAmendByTarget.get(a.id) || null;
      const hint = repubHints.get(a.slug) || null;
      const pubRepub = latestRepubByAct.get(a.id) || null;

      // Verificăm republicări învechite: (a) citate de proiecte active cu an mai nou, (b) era din `publications` mai nouă,
      // sau (c) `acts.mo_date` mai nouă cu > 1 an decât `versions.valid_from` (ex. Legea 35/1994: mo_date=2008-07-07 vs valid_from=2002-03-25).
      const moYear = a.mo_date ? Number(String(a.mo_date).slice(0, 4)) : 0;
      const verYear = ver?.valid_from ? Number(String(ver.valid_from).slice(0, 4)) : (a.year || 0);
      const moNewerThanVer = Boolean(ver?.valid_from && a.mo_date && moYear > verYear && moYear > (a.year || 0));
      if (!knownRepealed && (hint || moNewerThanVer || (pubRepub && ver && pubRepub.max_era > ver.era))) {
        const pubRepubYear = pubRepub?.max_mo_date ? Number(String(pubRepub.max_mo_date).slice(0, 4)) : 0;
        const targetRepubYear = Math.max(hint?.maxRepubYear || 0, pubRepubYear, moNewerThanVer ? moYear : 0);
        if (verYear < targetRepubYear || (hint && ver?.integrated === 'absent') || (pubRepub && ver && pubRepub.max_era > ver.era)) {
          staleRepublications.push({
            slug: a.slug,
            kind: a.kind,
            status: a.status,
            mo_date: a.mo_date || null,
            valid_from: ver?.valid_from || null,
            version_era: ver?.era ?? null,
            publications_max_era: pubRepub?.max_era ?? null,
            integrated: ver?.integrated || null,
            bill_cited_repub_year: hint?.maxRepubYear || null,
            citing_bills: hint ? [...hint.bills].sort() : [],
          });
        }
      }

      // Verificăm modificări mai noi decât ultima versiune consolidată (lag > 180 zile)
      if (!knownRepealed && ver?.valid_from && latestAmendDate && latestAmendDate > ver.valid_from) {
        const dVer = Date.parse(ver.valid_from);
        const dAm = Date.parse(latestAmendDate);
        const lagDays = Number.isFinite(dVer) && Number.isFinite(dAm) ? Math.round((dAm - dVer) / 86400000) : 0;
        if (lagDays >= 180 && (a.status === 'in_vigoare' || a.kind === 'cod' || hint)) {
          unincorporatedAmendments.push({
            slug: a.slug,
            kind: a.kind,
            status: a.status,
            valid_from: ver.valid_from,
            latest_amendment_date: latestAmendDate,
            lag_days: lagDays,
            amendment_count: amendCnt,
            integrated: ver.integrated,
          });
        }
      }

      if (a.status === 'in_vigoare' || (a.kind === 'cod' && !knownRepealed) || hint) {
        if (ver || hasPub) structuralCandidates.push({ act: a, ver });
      }

      // Clasificarea celor `necunoscut` fără abrogare totală
      if (a.status === 'necunoscut' && !knownRepealed) {
        const pushEx = (bucket, cap = 12) => {
          bucket.count++;
          if (bucket.examples.length < cap) {
            bucket.examples.push({
              slug: a.slug,
              kind: a.kind,
              year: a.year,
              title: (a.title || '').slice(0, 120),
              valid_from: ver?.valid_from || null,
              integrated: ver?.integrated || null,
              amendments: amendCnt,
            });
          }
        };

        const verYear = ver?.valid_from ? Number(String(ver.valid_from).slice(0, 4)) : 0;
        if (a.kind === 'cod') {
          pushEx(necunoscutBuckets.cod_necunoscut, 40);
        } else if (hint && (verYear < hint.maxRepubYear || ver?.integrated === 'absent')) {
          pushEx(necunoscutBuckets.stale_republication_cited_by_bills, 25);
        } else if (amendCnt > 0 && (!ver || ver.integrated === 'absent')) {
          pushEx(necunoscutBuckets.unconsolidated_with_amendments, 20);
        } else if (primaryKinds.has(a.kind) && ((a.year || 0) >= 2015 || amendCnt >= 2 || hint)) {
          pushEx(necunoscutBuckets.active_primary_recent_or_amended, 20);
        } else if ((a.kind === 'hg' || a.kind === 'decizie' || a.kind === 'hotarare') && amendCnt === 0 && !hint) {
          pushEx(necunoscutBuckets.likely_one_off_hg_or_decizie, 10);
        } else {
          pushEx(necunoscutBuckets.other_necunoscut_not_repealed, 10);
        }

        if (coreKinds.has(a.kind) && (ver || hasPub)) {
          const pushCore = (bucket, cap = 15) => {
            bucket.count++;
            if (bucket.examples.length < cap) {
              bucket.examples.push({
                slug: a.slug,
                kind: a.kind,
                year: a.year,
                title: (a.title || '').slice(0, 120),
                valid_from: ver?.valid_from || null,
                integrated: ver?.integrated || null,
                amendments: amendCnt,
              });
            }
          };
          if (a.kind === 'cod') pushCore(coreNecunoscutBuckets.cod_necunoscut, 40);
          else if (hint && (verYear < hint.maxRepubYear || ver?.integrated === 'absent')) pushCore(coreNecunoscutBuckets.stale_republication_cited_by_bills, 25);
          else if (amendCnt > 0 && (!ver || ver.integrated === 'absent')) pushCore(coreNecunoscutBuckets.unconsolidated_with_amendments, 20);
          else if (primaryKinds.has(a.kind) && ((a.year || 0) >= 2015 || amendCnt >= 2 || hint)) pushCore(coreNecunoscutBuckets.active_primary_recent_or_amended, 20);
          else if (a.kind === 'hg' && amendCnt === 0 && !hint) pushCore(coreNecunoscutBuckets.likely_one_off_hg, 10);
          else pushCore(coreNecunoscutBuckets.other_core_necunoscut, 10);
        }
      }
    }

    // 2. Audit structural pe toate actele active (status=in_vigoare + coduri + ținte cu republicări)
    const structural = {
      audited_acts: 0,
      total_main_units: 0,
      incomplete_annexes_acts: 0,
      acts_with_duplicate_art_ids: 0,
      articles_with_multi_para_gaps: 0,
      sample_multi_para_gaps: [],
      sample_duplicate_art_ids: [],
    };

    if (auditStructural) {
      for (const { act } of structuralCandidates) {
        const ld = store.latestDoc(act.id);
        if (!ld) continue;
        structural.audited_acts++;
        if (ld.doc?.completeness?.annexes && ld.doc.completeness.annexes !== 'ok') {
          structural.incomplete_annexes_acts++;
        }
        const parsed = parseDocument(ld.doc, store.units(ld.doc));
        structural.total_main_units += parsed.mainUnits.length;
        if (parsed.duplicates.length > 0) {
          structural.acts_with_duplicate_art_ids++;
          if (structural.sample_duplicate_art_ids.length < 20) {
            structural.sample_duplicate_art_ids.push({
              slug: act.slug,
              duplicates: parsed.duplicates.map((d) => ({ unit_id: d.unit_id, count: d.count })).slice(0, 5),
            });
          }
        }
        for (const u of parsed.mainUnits) {
          const gaps = u.parsed.paraGaps || [];
          // Semnalăm doar salturi de >= 2 alineate lipsă care nu sunt explicate de note de abrogare
          if (gaps.length >= 2) {
            const repealNoteAlins = new Set(
              (u.notes || [])
                .filter((n) => n.op === 'abroga' && n.subPath?.startsWith('alin-'))
                .map((n) => Number(n.subPath.slice(5).split('^')[0])),
            );
            const unexplained = gaps.filter((g) => !repealNoteAlins.has(g));
            if (unexplained.length >= 2) {
              structural.articles_with_multi_para_gaps++;
              if (structural.sample_multi_para_gaps.length < 25) {
                structural.sample_multi_para_gaps.push({
                  slug: act.slug,
                  unit_id: u.id,
                  missing_alins: unexplained.slice(0, 12),
                });
              }
            }
          }
        }
      }
    }

    staleRepublications.sort((a, b) => b.citing_bills.length - a.citing_bills.length || a.slug.localeCompare(b.slug));
    unincorporatedAmendments.sort((a, b) => b.lag_days - a.lag_days);

    const totalNecunoscutNotRepealed = Object.values(necunoscutBuckets).reduce((s, b) => s + b.count, 0);
    const totalCoreNecunoscut = Object.values(coreNecunoscutBuckets).reduce((s, b) => s + b.count, 0);

    const report = {
      generated_at: new Date().toISOString(),
      gen_dir: path.basename(store.genDir),
      totals: {
        all_acts: allActs.length,
        by_status: byStatus,
        by_status_source: byStatusSource,
        necunoscut_not_known_repealed_all_kinds: totalNecunoscutNotRepealed,
        necunoscut_not_known_repealed_core_with_text: totalCoreNecunoscut,
      },
      core_necunoscut_diagnosis: coreNecunoscutBuckets,
      all_kinds_necunoscut_diagnosis: necunoscutBuckets,
      stale_republications: {
        count: staleRepublications.length,
        items: staleRepublications.slice(0, 50),
      },
      unincorporated_amendments: {
        count: unincorporatedAmendments.length,
        items: unincorporatedAmendments.slice(0, 50),
      },
      structural_health: structural,
    };

    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(path.join(OUT_DIR, 'corpus-health.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    return report;
  } finally {
    store.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = runCorpusHealth();
  console.log(`Diagnostic corpus (${report.gen_dir}) salvat în out/corpus-health.json:`);
  console.log(`  Total acte în gen-40: ${report.totals.all_acts}`);
  console.log(`  Nucleu (cod/lege/oug/og/hg cu text, necunoscut fără abrogare totală): ${report.totals.necunoscut_not_known_repealed_core_with_text}`);
  for (const [k, v] of Object.entries(report.core_necunoscut_diagnosis)) {
    console.log(`    - ${k}: ${v.count}`);
  }
  console.log(`  Republicări învechite citate de proiecte active: ${report.stale_republications.count}`);
  for (const s of report.stale_republications.items.slice(0, 8)) {
    console.log(`    * ${s.slug} (valid_from=${s.valid_from}, integrated=${s.integrated}, bill_repub=${s.bill_cited_repub_year}, bills=${s.citing_bills.join(',')})`);
  }
  console.log(`  Acte cu lag de consolidare >= 180 zile: ${report.unincorporated_amendments.count}`);
  console.log(
    `  Audit structural (${report.structural_health.audited_acts} acte, ${report.structural_health.total_main_units} articole): ` +
      `${report.structural_health.incomplete_annexes_acts} anexe parțiale, ` +
      `${report.structural_health.acts_with_duplicate_art_ids} acte cu ID-uri duplicate, ` +
      `${report.structural_health.articles_with_multi_para_gaps} articole cu >=2 alineate lipsă neexplicate.`,
  );
}
