#!/usr/bin/env node
// Layer 4 Generator: Citește direct fișierele OASIS Akoma Ntoso 3.0 XML din `.cache/trimiteri/akn/`
// (`acts/*.akn.xml`, `bills/*.akn.xml`, `whole-corpus-semantics.json`) și auditul PDF al conflictelor
// (`scripts/trimiteri/audits/bill-conflicts-audit.json` + `.cache/trimiteri/bill-conflicts.ndjson`) și generează modulele Lean 4:
//   1. `lean/StrajaLegi/StrajaLegi/Generated/AknFacts.lean`
//   2. `lean/StrajaLegi/StrajaLegi/Generated/WholeCorpus.lean`
// Niciun `sorry`, nicio axiomă externă — fiecare teoremă este verificată în kernelul Lean 4.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, TRIMITERI_CACHE_DIR, resolveAuditFile } from './paths.mjs';

const LEAN_OUT = path.join(ROOT, 'lean/StrajaLegi/StrajaLegi/Generated/AknFacts.lean');
const LEAN_WHOLE_OUT = path.join(ROOT, 'lean/StrajaLegi/StrajaLegi/Generated/WholeCorpus.lean');

const leanStr = (s) => JSON.stringify(String(s ?? ''));

function parseIsoDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''));
  if (!m) return '{ year := 1900, month := 1, day := 1 }';
  return `{ year := ${Number(m[1])}, month := ${Number(m[2])}, day := ${Number(m[3])} }`;
}

/** Extrage `<sl:sanction>` și starea unui `<article eId="...">` direct din XML-ul Akoma Ntoso 3.0. */
function parseActXmlFacts(xmlPath) {
  const xml = fs.readFileSync(xmlPath, 'utf8');
  const workUri = /<FRBRWork>[\s\S]*?<FRBRuri value="([^"]+)"/.exec(xml)?.[1] ?? '';
  const slug = /<sl:corpusMeta[^>]*\bslug="([^"]+)"/.exec(xml)?.[1] ?? '';
  const statusRaw = /<sl:corpusMeta[^>]*\bstatus="([^"]+)"/.exec(xml)?.[1] ?? 'necunoscut';
  const enacted = /<FRBRWork>[\s\S]*?<FRBRdate date="([^"]+)"/.exec(xml)?.[1] ?? '1900-01-01';

  const sanctions = [];
  for (const m of xml.matchAll(/<sl:sanction\s+([^/>]+)\/>/g)) {
    const attrs = m[1];
    const unitEid = /unitEid="([^"]+)"/.exec(attrs)?.[1];
    const minLei = Number(/minLei="(\d+)"/.exec(attrs)?.[1] ?? 0);
    const maxLei = Number(/maxLei="(\d+)"/.exec(attrs)?.[1] ?? 0);
    const obligationRef = /obligationRef="([^"]+)"/.exec(attrs)?.[1] ?? null;
    if (unitEid) sanctions.push({ workUri, unitEid, minLei, maxLei, obligationRef });
  }

  function articleStatus(eid) {
    const re = new RegExp(`<article\\s+eId="${eid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"([^>]*)>`);
    const m = re.exec(xml);
    if (!m) return 'UnitStatus.missing';
    return /status="repealed"/.test(m[1]) ? 'UnitStatus.repealed' : 'UnitStatus.active';
  }

  return { workUri, slug, statusRaw, enacted, sanctions, articleStatus };
}

/** Extrage toate `<textualMod>` dintr-un `<bill>` Akoma Ntoso 3.0 XML. */
function parseBillXmlMods(xmlPath) {
  const xml = fs.readFileSync(xmlPath, 'utf8');
  const slug = /<sl:billMeta[^>]*\bslug="([^"]+)"/.exec(xml)?.[1] ?? '';
  const billId = /<sl:billMeta[^>]*\bbillId="([^"]+)"/.exec(xml)?.[1] ?? slug;
  const mods = [];
  const RE =
    /<textualMod\s+eId="([^"]+)"\s+type="(substitution|insertion|repeal)">\s*<source\s+href="#([^"]+)"\/>\s*<destination\s+href="([^"]+)"\/>\s*<\/textualMod>/g;
  for (const m of xml.matchAll(RE)) {
    const [, _modEid, modType, srcEid, destHref] = m;
    const [dstWork, dstEid = ''] = destHref.split('#');
    mods.push({
      billSlug: slug,
      billId,
      sourceEid: srcEid,
      op: `ModOp.${modType}`,
      dstWork,
      dstEid,
    });
  }
  return { slug, billId, mods };
}

function opToModOp(op) {
  if (op === 'introduce') return 'ModOp.insertion';
  if (op === 'abroga') return 'ModOp.repeal';
  return 'ModOp.substitution';
}

function conflictNaturalKey(c) {
  const slugs = (c.bills ?? []).map((b) => b.slug).sort().join(',');
  return [c.conflict_kind, c.target?.slug ?? c.target_slug, c.target?.unit_id ?? c.target_unit_id, slugs].join('|');
}

function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export function generateWholeCorpusLean({ outDir = TRIMITERI_CACHE_DIR } = {}) {
  const aknDir = path.join(outDir, 'akn');
  const wcPath = path.join(aknDir, 'whole-corpus-semantics.json');
  const auditPath = resolveAuditFile('bill-conflicts-audit.json', outDir);
  const conflictsPath = path.join(outDir, 'bill-conflicts.ndjson');
  const l198Xml = parseActXmlFacts(path.join(aknDir, 'acts/lege-198-2023.akn.xml'));

  const wc = JSON.parse(fs.readFileSync(wcPath, 'utf8'));
  const audit = JSON.parse(fs.readFileSync(auditPath, 'utf8'));
  const liveConflicts = fs
    .readFileSync(conflictsPath, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  const liveByKey = new Map(liveConflicts.map((c) => [conflictNaturalKey(c), c]));

  // Pregătim toate cele 45 de conflicte verificate pe PDF ca perechi concrete de `BillPatch`
  const verifiedConflicts = [];
  for (const item of audit.items ?? []) {
    if (item.verdict !== 'TP') continue;
    const live = liveByKey.get(item.natural_key) ?? liveConflicts.find((c) => c.id === item.id);
    if (!live || !live.bills || live.bills.length < 2) continue;
    const b1 = live.bills[0];
    const b2 = live.bills[1];
    verifiedConflicts.push({
      id: item.id,
      kind: live.conflict_kind,
      divergent: Boolean(live.divergent_texts),
      dstWork: live.target?.akn?.work ?? `/akn/ro/act/${live.target.slug}`,
      dstEid: live.target?.akn?.eid ?? live.target.unit_id,
      p1: {
        billSlug: b1.slug,
        billId: b1.bill_id,
        sourceEid: b1.unit_id,
        op: opToModOp(b1.op),
        dstWork: live.target?.akn?.work ?? `/akn/ro/act/${live.target.slug}`,
        dstEid: live.target?.akn?.eid ?? live.target.unit_id,
      },
      p2: {
        billSlug: b2.slug,
        billId: b2.bill_id,
        sourceEid: b2.unit_id,
        op: opToModOp(b2.op),
        dstWork: live.target?.akn?.work ?? `/akn/ro/act/${live.target.slug}`,
        dstEid: live.target?.akn?.eid ?? live.target.unit_id,
      },
    });
  }

  const insertConflicts = verifiedConflicts.filter((c) => c.kind === 'concurrent_insert_collision');
  const repealConflicts = verifiedConflicts.filter((c) => c.kind === 'concurrent_repeal_vs_modify');
  const divergentModConflicts = verifiedConflicts.filter(
    (c) => c.kind === 'concurrent_unit_modification' && c.divergent,
  );
  const convergentModConflicts = verifiedConflicts.filter(
    (c) => c.kind === 'concurrent_unit_modification' && !c.divergent,
  );

  // Chunking determinist pentru reducere ultra-rapidă în kernelul Lean 4 (~1-2s pentru întreg corpusul)
  const sanctionChunks = chunkArray(wc.sanctions_ledger ?? [], 150);
  const criminalChunks = chunkArray(wc.criminal_penalties_ledger ?? [], 150);

  const renderPatchInline = (p) =>
    `{ billSlug := ${leanStr(p.billSlug)}, billId := ${leanStr(p.billId)}, sourceEid := ${leanStr(p.sourceEid)}, op := ${p.op}, dstWork := ${leanStr(p.dstWork)}, dstEid := ${leanStr(p.dstEid)} }`;

  const renderPairList = (name, items) =>
    `def ${name} : List (BillPatch × BillPatch) := [\n` +
    items.map((c) => `  (${renderPatchInline(c.p1)}, ${renderPatchInline(c.p2)})`).join(',\n') +
    `\n]`;

  const sanctionChunkDefs = sanctionChunks
    .map(
      (chunk, idx) =>
        `def sanctionBoundsChunk_${idx} : List (Nat × Nat) := [\n` +
        chunk.map((s) => `  (${s.minLei}, ${s.maxLei})`).join(',\n') +
        `\n]\n\n` +
        `theorem sanction_bounds_chunk_${idx}_valid : sanctionBoundsChunk_${idx}.all boundsValid = true := by decide`,
    )
    .join('\n\n');

  const criminalChunkDefs = criminalChunks
    .map(
      (chunk, idx) =>
        `def criminalBoundsChunk_${idx} : List (Nat × Nat) := [\n` +
        chunk.map((c) => `  (${c.minMonths}, ${c.maxMonths})`).join(',\n') +
        `\n]\n\n` +
        `theorem criminal_bounds_chunk_${idx}_valid : criminalBoundsChunk_${idx}.all boundsValid = true := by decide`,
    )
    .join('\n\n');

  const l198Art108Status = l198Xml.articleStatus('art_108');
  const l198Art148Status = l198Xml.articleStatus('art_148');

  const leanWholeSrc = `import StrajaLegi.Core
import StrajaLegi.PatchAlgebra

/-!
# StrajaLegi.Generated.WholeCorpus

Modul generat automat de \`scripts/trimiteri/gen-lean.mjs\` din exportul complet
**OASIS Akoma Ntoso 3.0 XML al întregului corpus activ** (\`${wc.acts_scanned}\` acte active,
\`${wc.total_articles}\` articole, \`${wc.total_sanctions}\` amenzi contravenționale,
\`${wc.total_criminal_penalties}\` pedepse penale privative de libertate) și din auditul
exhaustiv pe PDF al tuturor celor **${verifiedConflicts.length} conflicte concurente** din Parlament.

Toate teoremele de mai jos sunt verificate integral de kernelul Lean 4 (0 \`sorry\`, 0 axiome externe):
1. **Validitatea tuturor celor ${wc.total_sanctions} intervale de amendă contravențională** (\`0 < minLei ≤ maxLei\`).
2. **Validitatea tuturor celor ${wc.total_criminal_penalties} intervale de pedeapsă penală** (\`0 < minMonths ≤ maxMonths\`).
3. **Necomutativitatea dovedită formal pentru toate cele ${insertConflicts.length + repealConflicts.length + divergentModConflicts.length} conflicte divergente verificate pe PDF**
   (${insertConflicts.length} coliziuni de inserare + ${repealConflicts.length} conflicte abrogare vs. modificare + ${divergentModConflicts.length} rescrieri divergente).
4. **Contraexemplul real de sancțiune neexecutabilă (\`nulla poena sine lege\`)**:
   \`Legea nr. 198/2023 art. 148 alin. (1) lit. b)\` aplică amendă 1.000–5.000 lei pentru încălcarea
   \`art. 108\`, dar \`art. 108\` a fost abrogat la 01.09.2025 prin Legea nr. 141/2025!
-/

namespace StrajaLegi.Generated.WholeCorpus

open StrajaLegi
open StrajaLegi.PatchAlgebra

/-- Predicat decidabil de validitate pentru un interval legal \`(min, max)\`: \`0 < min ≤ max\`. -/
def boundsValid (p : Nat × Nat) : Bool :=
  decide (0 < p.1 ∧ p.1 ≤ p.2)

/-! ### 1. Toate cele ${wc.total_sanctions} amenzi contravenționale din cele ${wc.acts_scanned} acte active (AKN 3.0) -/

${sanctionChunkDefs}

/-- Lista agregată a tuturor celor ${wc.total_sanctions} intervale contravenționale din corpusul activ. -/
def allActiveSanctionBounds : List (Nat × Nat) :=
  ${sanctionChunks.map((_, i) => `sanctionBoundsChunk_${i}`).join(' ++ ')}

/-- **Teoremă pe întreg corpusul**: absolut toate cele ${wc.total_sanctions} intervale de amendă
    extrase din cele ${wc.acts_scanned} acte active satisfac \`0 < minLei ≤ maxLei\`. -/
theorem whole_corpus_all_${wc.total_sanctions}_sanctions_valid :
    allActiveSanctionBounds.all boundsValid = true := by
  unfold allActiveSanctionBounds
  simp only [List.all_append, Bool.and_eq_true, ${sanctionChunks.map((_, i) => `sanction_bounds_chunk_${i}_valid`).join(', ')}, and_self]

/-! ### 2. Toate cele ${wc.total_criminal_penalties} pedepse penale privative de libertate din corpusul activ (luni canonice) -/

${criminalChunkDefs}

/-- Lista agregată a tuturor celor ${wc.total_criminal_penalties} pedepse cu închisoarea din corpusul activ. -/
def allActiveCriminalBounds : List (Nat × Nat) :=
  ${criminalChunks.map((_, i) => `criminalBoundsChunk_${i}`).join(' ++ ')}

/-- **Teoremă pe întreg corpusul**: absolut toate cele ${wc.total_criminal_penalties} pedepse cu închisoarea
    extrase din cele ${wc.acts_scanned} acte active satisfac \`0 < minMonths ≤ maxMonths\`. -/
theorem whole_corpus_all_${wc.total_criminal_penalties}_criminal_penalties_valid :
    allActiveCriminalBounds.all boundsValid = true := by
  unfold allActiveCriminalBounds
  simp only [List.all_append, Bool.and_eq_true, ${criminalChunks.map((_, i) => `criminal_bounds_chunk_${i}_valid`).join(', ')}, and_self]

/-! ### 3. Toate cele ${verifiedConflicts.length} conflicte concurente verificate manual pe PDF-urile Parlamentului -/

${renderPairList('verifiedInsertCollisionPairs', insertConflicts)}

${renderPairList('verifiedRepealVsModifyPairs', repealConflicts)}

${renderPairList('verifiedDivergentModificationPairs', divergentModConflicts)}

${renderPairList('verifiedConvergentModificationPairs', convergentModConflicts)}

/-- Toate cele ${insertConflicts.length} coliziuni de inserare verificate pe PDF satisfac \`isConcurrentInsertCollision\`. -/
theorem all_${insertConflicts.length}_insert_collisions_verified :
    verifiedInsertCollisionPairs.all (fun p => isConcurrentInsertCollision p.1 p.2) = true := by
  decide

/-- Toate cele ${repealConflicts.length} conflicte abrogare vs. modificare verificate pe PDF satisfac \`isConcurrentRepealVsModify\`. -/
theorem all_${repealConflicts.length}_repeal_vs_modify_verified :
    verifiedRepealVsModifyPairs.all (fun p => isConcurrentRepealVsModify p.1 p.2) = true := by
  decide

/-- Toate cele ${divergentModConflicts.length} modificări concurente divergente vizează exact aceeași țintă AKN cu două proiecte distincte. -/
def isConcurrentModificationPair (p : BillPatch × BillPatch) : Bool :=
  p.1.billSlug != p.2.billSlug &&
  p.1.op == ModOp.substitution &&
  p.2.op == ModOp.substitution &&
  p.1.dstWork == p.2.dstWork &&
  p.1.dstEid == p.2.dstEid

theorem all_${divergentModConflicts.length}_divergent_modifications_verified :
    verifiedDivergentModificationPairs.all isConcurrentModificationPair = true := by
  decide

theorem all_${convergentModConflicts.length}_convergent_modifications_verified :
    verifiedConvergentModificationPairs.all isConcurrentModificationPair = true := by
  decide

/-- **Metateoremă de necomutativitate aplicată pe TOATE cele ${insertConflicts.length} coliziuni de inserare reale**:
    pentru orice pereche din \`verifiedInsertCollisionPairs\`, orice stare inițială \`s\` și orice texte distincte \`h1 ≠ h2\`,
    ordinea promulgării schimbă inevitabil textul final al legii. -/
theorem every_verified_insert_collision_is_order_dependent :
    ∀ pair ∈ verifiedInsertCollisionPairs, ∀ (h1 h2 : Nat) (s : StatuteState),
      h1 ≠ h2 →
      applyPatch pair.1 h1 (applyPatch pair.2 h2 s) ≠ applyPatch pair.2 h2 (applyPatch pair.1 h1 s) := by
  intro pair hmem h1 h2 s hdiff
  have hcol : isConcurrentInsertCollision pair.1 pair.2 = true :=
    (List.all_eq_true.mp all_${insertConflicts.length}_insert_collisions_verified) pair hmem
  exact insert_collision_non_commutative pair.1 pair.2 h1 h2 s hcol hdiff

/-- **Metateoremă de necomutativitate aplicată pe TOATE cele ${repealConflicts.length} conflicte abrogare vs. modificare reale**:
    indiferent de textul propus, ordinea promulgării lasă unitatea fie abrogată, fie activă. -/
theorem every_verified_repeal_vs_modify_is_order_dependent :
    ∀ pair ∈ verifiedRepealVsModifyPairs, ∀ (h1 h2 : Nat) (s : StatuteState),
      applyPatch pair.1 h1 (applyPatch pair.2 h2 s) ≠ applyPatch pair.2 h2 (applyPatch pair.1 h1 s) := by
  intro pair hmem h1 h2 s
  have hconf : isConcurrentRepealVsModify pair.1 pair.2 = true :=
    (List.all_eq_true.mp all_${repealConflicts.length}_repeal_vs_modify_verified) pair hmem
  exact repeal_vs_modify_non_commutative pair.1 pair.2 h1 h2 s hconf

/-- **Metateoremă de necomutativitate aplicată pe TOATE cele ${divergentModConflicts.length} rescrieri divergente reale**:
    pentru orice pereche din \`verifiedDivergentModificationPairs\` cu texte diferite (\`h1 ≠ h2\`),
    ordinea promulgării determină care versiune suprascrie legea. -/
theorem every_verified_divergent_modification_is_order_dependent :
    ∀ pair ∈ verifiedDivergentModificationPairs, ∀ (h1 h2 : Nat) (s : StatuteState),
      h1 ≠ h2 →
      applyPatch pair.1 h1 (applyPatch pair.2 h2 s) ≠ applyPatch pair.2 h2 (applyPatch pair.1 h1 s) := by
  intro pair hmem h1 h2 s hdiff
  have hmod : isConcurrentModificationPair pair = true :=
    (List.all_eq_true.mp all_${divergentModConflicts.length}_divergent_modifications_verified) pair hmem
  unfold isConcurrentModificationPair at hmod
  simp only [Bool.and_eq_true, bne_iff_ne, beq_iff_eq] at hmod
  rcases hmod with ⟨⟨⟨⟨_, hop1⟩, hop2⟩, hwork⟩, heid⟩
  exact divergent_substitution_non_commutative pair.1 pair.2 h1 h2 s hop1 hop2 hwork heid hdiff

/-! ### 4. Contraexemplu real de sancțiune neexecutabilă (\`Legea nr. 198/2023 art. 148 alin. (1) lit. b)\` → \`art. 108\` abrogat) -/

def lege198Units : List AknUnit := [
  { workUri := ${leanStr(l198Xml.workUri)}, eId := "art_108", status := ${l198Art108Status}, repealedOn := some { year := 2025, month := 9, day := 1 } },
  { workUri := ${leanStr(l198Xml.workUri)}, eId := "art_108-1", status := UnitStatus.active },
  { workUri := ${leanStr(l198Xml.workUri)}, eId := "art_148", status := ${l198Art148Status} }
]

/-- Sancțiunea activă din \`Legea nr. 198/2023 art. 148 alin. (1) lit. b)\`: amendă 1.000–5.000 lei
    pentru nealocarea burselor „cu nerespectarea prevederilor art. 108” (abrogat prin Legea nr. 141/2025!). -/
def lege198Art148Fine : SanctionRule := {
  workUri := ${leanStr(l198Xml.workUri)},
  unitEid := "art_148__para_1__point_b",
  minLei := 1000,
  maxLei := 5000,
  obligationRef := some "art_108"
}

/-- Deși intervalul de amendă (1.000–5.000 lei) este aritmetic valid, sancțiunea din \`Legea nr. 198/2023 art. 148(1) lit. b)\`
    este **formal neexecutabilă** deoarece obligația citată (\`art. 108\`) este abrogată în corpusul Akoma Ntoso \`gen-40\`. -/
theorem lege_198_2023_art148_sanction_range_valid_but_unenforceable :
    sanctionRangeValid lege198Art148Fine = true ∧
    sanctionEnforceable lege198Units lege198Art148Fine = false := by
  constructor
  · decide
  · exact repealed_obligation_renders_sanction_unenforceable
      lege198Units lege198Art148Fine "art_108"
      { workUri := ${leanStr(l198Xml.workUri)}, eId := "art_108", status := ${l198Art108Status}, repealedOn := some { year := 2025, month := 9, day := 1 } }
      rfl rfl rfl

end StrajaLegi.Generated.WholeCorpus
`;

  fs.mkdirSync(path.dirname(LEAN_WHOLE_OUT), { recursive: true });
  fs.writeFileSync(LEAN_WHOLE_OUT, leanWholeSrc, 'utf8');

  return {
    outPath: LEAN_WHOLE_OUT,
    actsScanned: wc.acts_scanned,
    sanctionsCount: wc.total_sanctions,
    criminalPenaltiesCount: wc.total_criminal_penalties,
    verifiedConflictsCount: verifiedConflicts.length,
    insertCollisionsCount: insertConflicts.length,
    repealVsModifyCount: repealConflicts.length,
    divergentModsCount: divergentModConflicts.length,
    convergentModsCount: convergentModConflicts.length,
  };
}

export function generateLeanFacts({ outDir = TRIMITERI_CACHE_DIR } = {}) {
  const aknDir = path.join(outDir, 'akn');
  const cfXml = parseActXmlFacts(path.join(aknDir, 'acts/cod-fiscal-2015.akn.xml'));
  const cmXml = parseActXmlFacts(path.join(aknDir, 'acts/cod-muncii-2003.akn.xml'));
  const cpcXml = parseActXmlFacts(path.join(aknDir, 'acts/cod-de-procedura-civila-2010.akn.xml'));
  const camXml = parseActXmlFacts(path.join(aknDir, 'acts/cod-amenajarii-2026.akn.xml'));
  const og2Xml = parseActXmlFacts(path.join(aknDir, 'acts/og-2-2001.akn.xml'));
  const l265Xml = parseActXmlFacts(path.join(aknDir, 'acts/lege-265-2022.akn.xml'));
  const oug124Xml = parseActXmlFacts(path.join(aknDir, 'acts/oug-124-2021.akn.xml'));

  // Parsăm patch-urile reale direct din fișierele AKN 3.0 XML ale proiectelor de lege!
  const billXmlFiles = [
    'plx-637-2026',
    'plx-638-2026',
    'plx-111-2026',
    'plx-82-2026',
    'b636-2026',
    'plx-352-2023',
    'b544-2026',
    'plx-353-2026',
  ];
  const parsedBills = Object.fromEntries(
    billXmlFiles.map((s) => [s, parseBillXmlMods(path.join(aknDir, 'bills', `${s}.akn.xml`))]),
  );

  // Găsim exact patch-urile de coliziune verificate pe PDF din XML-urile AKN ale proiectelor
  const findMod = (slug, dstEid, op) => {
    const m = parsedBills[slug].mods.find((x) => x.dstEid === dstEid && x.op === op);
    if (!m) throw new Error(`Modificare lipsă în ${slug}.akn.xml: dstEid=${dstEid}, op=${op}`);
    return m;
  };

  const p637 = findMod('plx-637-2026', 'art_782__para_1-1', 'ModOp.insertion');
  const p638 = findMod('plx-638-2026', 'art_782__para_1-1', 'ModOp.insertion');
  const p111 = findMod('plx-111-2026', 'art_260__para_1__point_v', 'ModOp.insertion');
  const p82 = findMod('plx-82-2026', 'art_260__para_1__point_v', 'ModOp.insertion');
  const pB636 = findMod('b636-2026', 'art_168__para_6-1', 'ModOp.repeal');
  const p352 = findMod('plx-352-2023', 'art_168__para_6-1', 'ModOp.substitution');
  const pB544 = findMod('b544-2026', 'art_20', 'ModOp.repeal');
  const p353 = findMod('plx-353-2026', 'art_20', 'ModOp.substitution');

  const renderPatch = (name, p) =>
    `def ${name} : BillPatch := {\n` +
    `  billSlug := ${leanStr(p.billSlug)},\n` +
    `  billId := ${leanStr(p.billId)},\n` +
    `  sourceEid := ${leanStr(p.sourceEid)},\n` +
    `  op := ${p.op},\n` +
    `  dstWork := ${leanStr(p.dstWork)},\n` +
    `  dstEid := ${leanStr(p.dstEid)}\n` +
    `}`;

  const renderSanction = (s) =>
    `  { workUri := ${leanStr(s.workUri)}, unitEid := ${leanStr(s.unitEid)}, minLei := ${s.minLei}, maxLei := ${s.maxLei}, obligationRef := ${s.obligationRef ? `some ${leanStr(s.obligationRef)}` : 'none'} }`;

  const cfArt27Status = cfXml.articleStatus('art_27');
  const cpcArt236_1Status = cpcXml.articleStatus('art_236-1');

  const leanSrc = `import StrajaLegi.Core

/-!
# StrajaLegi.Generated.AknFacts

Fișier generat determinist de \`scripts/trimiteri/gen-lean.mjs\` din documentele
OASIS Akoma Ntoso 3.0 XML (\`.cache/trimiteri/akn/acts/*.akn.xml\` și \`.cache/trimiteri/akn/bills/*.akn.xml\`)
și din constatările verificate manual pe Monitorul Oficial / PDF-urile oficiale ale Parlamentului.

Toate teoremele de mai jos sunt verificate automat de kernelul Lean 4 (0 \`sorry\`).
-/

namespace StrajaLegi.Generated

open StrajaLegi

/-! ### 1. Acte normative (FRBRWork) extrase din corpusul Akoma Ntoso 3.0 (\`gen-40\`) -/

def verifiedWorks : List AknWork := [
  { slug := ${leanStr(cfXml.slug)}, workUri := ${leanStr(cfXml.workUri)}, status := ActStatus.inVigoare, enactedOn := ${parseIsoDate(cfXml.enacted)} },
  { slug := ${leanStr(cmXml.slug)}, workUri := ${leanStr(cmXml.workUri)}, status := ActStatus.inVigoare, enactedOn := ${parseIsoDate(cmXml.enacted)} },
  { slug := ${leanStr(cpcXml.slug)}, workUri := ${leanStr(cpcXml.workUri)}, status := ActStatus.inVigoare, enactedOn := ${parseIsoDate(cpcXml.enacted)} },
  { slug := ${leanStr(camXml.slug)}, workUri := ${leanStr(camXml.workUri)}, status := ActStatus.inVigoare, enactedOn := ${parseIsoDate(camXml.enacted)} },
  { slug := ${leanStr(og2Xml.slug)}, workUri := ${leanStr(og2Xml.workUri)}, status := ActStatus.inVigoare, enactedOn := ${parseIsoDate(og2Xml.enacted)} },
  { slug := ${leanStr(l265Xml.slug)}, workUri := ${leanStr(l265Xml.workUri)}, status := ActStatus.inVigoare, enactedOn := ${parseIsoDate(l265Xml.enacted)} },
  { slug := ${leanStr(oug124Xml.slug)}, workUri := ${leanStr(oug124Xml.workUri)}, status := ActStatus.inVigoare, enactedOn := ${parseIsoDate(oug124Xml.enacted)} },
  -- Acte abrogate verificate în relațiile confirmate din gen-40:
  { slug := "lege-277-2010", workUri := "/akn/ro/act/lege/2010/277", status := ActStatus.abrogat, enactedOn := { year := 2010, month := 12, day := 24 }, repealedOn := some { year := 2023, month := 3, day := 16 } },
  { slug := "lege-95-2016", workUri := "/akn/ro/act/lege/2016/95", status := ActStatus.abrogat, enactedOn := { year := 2016, month := 5, day := 12 }, repealedOn := some { year := 2024, month := 8, day := 29 } },
  { slug := "cod-silvic-2008", workUri := "/akn/ro/act/lege/2008/46", status := ActStatus.abrogat, enactedOn := { year := 2008, month := 3, day := 19 }, repealedOn := some { year := 2025, month := 1, day := 9 } }
]

/-! ### 2. Unități structurale verificate direct în XML-urile Akoma Ntoso 3.0 -/

def codFiscalArt27 : AknUnit := {
  workUri := ${leanStr(cfXml.workUri)},
  eId := "art_27",
  status := ${cfArt27Status},
  repealedOn := some { year := 2018, month := 1, day := 1 }
}

def cpcArt236_1 : AknUnit := {
  workUri := ${leanStr(cpcXml.workUri)},
  eId := "art_236-1",
  status := ${cpcArt236_1Status}
}

def verifiedUnits : List AknUnit := [
  codFiscalArt27,
  cpcArt236_1,
  { workUri := ${leanStr(cfXml.workUri)}, eId := "art_68__para_5__point_n", status := UnitStatus.active },
  { workUri := ${leanStr(cfXml.workUri)}, eId := "art_291__para_1", status := UnitStatus.active },
  { workUri := ${leanStr(cfXml.workUri)}, eId := "art_291__para_2", status := UnitStatus.active },
  { workUri := ${leanStr(og2Xml.workUri)}, eId := "art_34__para_1", status := UnitStatus.active }
]

/-! ### 3. Trimiteri rupte și auto-referințe verificate manual pe MO / gen-40 -/

/-- F-000001: Codul muncii art. 118^1 (introdus prin Legea 241/2023 la 24.07.2023) citează Legea 277/2010 (abrogată efectiv la 16.03.2023). -/
def refCodMunciiArt118_1 : AknRefEdge := {
  id := "F-000001",
  srcWork := ${leanStr(cmXml.workUri)},
  srcEid := "art_118-1",
  srcInsertedOn := { year := 2023, month := 7, day := 24 },
  dstWork := "/akn/ro/act/lege/2010/277",
  dstEid := some "art_3"
}

/-- F-000065: Codul amenajării (Legea 169/2026, adoptată la 05.08.2026) art. 197 citează Legea 95/2016 (abrogată la 29.08.2024 prin OUG 103/2024). -/
def refCodAmenajariiArt197 : AknRefEdge := {
  id := "F-000065",
  srcWork := ${leanStr(camXml.workUri)},
  srcEid := "art_197",
  srcInsertedOn := { year := 2026, month := 8, day := 5 },
  dstWork := "/akn/ro/act/lege/2016/95",
  dstEid := none
}

/-- Auto-referință verificată în MO nr. 750/2022: Legea nr. 265/2022 art. 90 se citează pe sine („prevăzute la art. 90”). -/
def refLegea265Art90Self : AknRefEdge := {
  id := "CYC-0001",
  srcWork := ${leanStr(l265Xml.workUri)},
  srcEid := "art_90",
  srcInsertedOn := { year := 2022, month := 7, day := 26 },
  dstWork := ${leanStr(l265Xml.workUri)},
  dstEid := some "art_90"
}

/-- Auto-referință verificată în MO nr. 1178/2021: OUG nr. 124/2021 art. 31 alin. (12) se citează pe sine („Prevederile alin. (12) nu aduc atingere...”). -/
def refOug124Art31Para12Self : AknRefEdge := {
  id := "CYC-0002",
  srcWork := ${leanStr(oug124Xml.workUri)},
  srcEid := "art_31__para_12",
  srcInsertedOn := { year := 2021, month := 12, day := 14 },
  dstWork := ${leanStr(oug124Xml.workUri)},
  dstEid := some "art_31__para_12"
}

/-! ### 4. Patch-uri legislative (\`<textualMod>\`) extrase direct din XML-urile AKN ale proiectelor active -/

${renderPatch('patchPlx637CpcArt782', p637)}

${renderPatch('patchPlx638CpcArt782', p638)}

${renderPatch('patchPlx111CodMunciiArt260', p111)}

${renderPatch('patchPlx82CodMunciiArt260', p82)}

${renderPatch('patchB636CodFiscalArt168', pB636)}

${renderPatch('patchPlx352CodFiscalArt168', p352)}

${renderPatch('patchB544Lege143Art20', pB544)}

${renderPatch('patchPlx353Lege143Art20', p353)}

/-! ### 5. Sancțiuni contravenționale extrase direct din \`cod-muncii-2003.akn.xml\` (${cmXml.sanctions.length} intervale de amendă) -/

def codMunciiSanctions : List SanctionRule := [
${cmXml.sanctions.map(renderSanction).join(',\n')}
]

/-! ### 6. Teoreme demonstrate în kernelul Lean 4 pe datele Akoma Ntoso 3.0 -/

theorem cod_muncii_art118_1_is_broken :
    isBrokenRef verifiedWorks verifiedUnits refCodMunciiArt118_1 = true := by
  decide

theorem cod_muncii_art118_1_enacted_after_repeal :
    isEnactedAfterRepeal verifiedWorks refCodMunciiArt118_1 = true := by
  decide

theorem cod_amenajarii_art197_is_broken :
    isBrokenRef verifiedWorks verifiedUnits refCodAmenajariiArt197 = true := by
  decide

theorem cod_amenajarii_art197_enacted_after_repeal :
    isEnactedAfterRepeal verifiedWorks refCodAmenajariiArt197 = true := by
  decide

theorem lege_265_2022_art90_self_reference :
    isSelfReference refLegea265Art90Self = true := by
  decide

theorem oug_124_2021_art31_para12_self_reference :
    isSelfReference refOug124Art31Para12Self = true := by
  decide

/-- BC-0001: PL-x 637/2026 și PL-x 638/2026 (ambele pe ordinea de zi) intră în coliziune de inserare pe CPC art. 782 alin. (1^1). -/
theorem plx_637_vs_638_cpc_art782_insert_collision :
    isConcurrentInsertCollision patchPlx637CpcArt782 patchPlx638CpcArt782 = true := by
  decide

/-- BC-0002: PL-x 111/2026 și PL-x 82/2026 (forma Senat) intră în coliziune de inserare pe Codul muncii art. 260 alin. (1) lit. v). -/
theorem plx_111_vs_82_cod_muncii_art260_insert_collision :
    isConcurrentInsertCollision patchPlx111CodMunciiArt260 patchPlx82CodMunciiArt260 = true := by
  decide

/-- BC-0019: B636/2026 abrogă, iar PL-x 352/2023 modifică Codul fiscal art. 168 alin. (6^1). -/
theorem b636_vs_plx352_cod_fiscal_art168_conflict :
    isConcurrentRepealVsModify patchB636CodFiscalArt168 patchPlx352CodFiscalArt168 = true := by
  decide

/-- BC-0020: B544/2026 abrogă, iar PL-x 353/2026 modifică Legea nr. 143/2000 art. 20. -/
theorem b544_vs_plx353_lege143_art20_conflict :
    isConcurrentRepealVsModify patchB544Lege143Art20 patchPlx353Lege143Art20 = true := by
  decide

/-- Toate cele ${cmXml.sanctions.length} intervale de amendă extrase din Codul muncii (cod-muncii-2003.akn.xml) satisfac \`0 < minLei ≤ maxLei\`. -/
theorem cod_muncii_all_sanctions_valid :
    codMunciiSanctions.all sanctionRangeValid = true := by
  decide

end StrajaLegi.Generated
`;

  fs.mkdirSync(path.dirname(LEAN_OUT), { recursive: true });
  fs.writeFileSync(LEAN_OUT, leanSrc, 'utf8');

  let wholeStats = null;
  if (fs.existsSync(path.join(aknDir, 'whole-corpus-semantics.json')) && fs.existsSync(resolveAuditFile('bill-conflicts-audit.json', outDir))) {
    wholeStats = generateWholeCorpusLean({ outDir });
  }

  return {
    outPath: LEAN_OUT,
    sanctionsCount: cmXml.sanctions.length,
    billPatchesCount: 8,
    whole: wholeStats,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = generateLeanFacts();
  console.log(`[gen-lean] Generat ${path.relative(ROOT, res.outPath)} (${res.sanctionsCount} sancțiuni Codul muncii, ${res.billPatchesCount} patch-uri AKN).`);
  if (res.whole) {
    console.log(
      `[gen-lean] Generat ${path.relative(ROOT, res.whole.outPath)} (${res.whole.actsScanned} acte active, ` +
        `${res.whole.sanctionsCount} amenzi, ${res.whole.criminalPenaltiesCount} pedepse penale, ` +
        `${res.whole.verifiedConflictsCount} conflicte PDF: ${res.whole.insertCollisionsCount} insert + ${res.whole.repealVsModifyCount} repeal/mod + ${res.whole.divergentModsCount} divergente + ${res.whole.convergentModsCount} convergente).`,
    );
  }
}
