#!/usr/bin/env node
// Raportul de verificare pentru „Cum s-ar modifica legea” (src/lib/simulare.ts): rulează simularea pe toate trimiterile
// proiect → articol din data/baseline (forma cea mai nouă a fiecărui proiect, ca pe pagină) și scrie, în afara
// repo-ului, câte au ieșit îmbinate, doar cu propunerea sau abrogări, cu motivele și operațiile, plus un eșantion
// aleator, stratificat și reproductibil (cu sămânță) de articole îmbinate, pentru verificarea de mână: textul în vigoare,
// instrucțiunea, textul nou extras și articolul simulat, unul lângă altul.
//
// Doar citește date: nu cheamă niciun model, nu scrie nimic în data/ și nu importă alte scripturi (multe își rulează
// main() la import). Importă doar modulele din src/lib, ca testele.
//
//   node scripts/straja-simulare-raport.mjs                              # în ~/work/destraja-eval/simulare
//   node scripts/straja-simulare-raport.mjs --seed=7 --sample=60 --out=/cale/dosar
//   node scripts/straja-simulare-raport.mjs --slug=plx-530-2026           # un proiect, tot, în consolă
//   node scripts/straja-simulare-raport.mjs --tag=v2                      # REPORT-v2.md, ca să păstrezi rulările
//   node scripts/straja-simulare-raport.mjs --list=ghilimele --max=40 --passage=400   # instrucțiunile cu un motiv
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);
register('./lib/ts-resolve.mjs', import.meta.url);
const { simulateSlug } = await import('../src/lib/simulare-data.ts');
const { diffArticle } = await import('../src/lib/simulare.ts');

const arg = (name, def) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? def;
const SEED = Number(arg('seed', '20261214'));
const SAMPLE = Number(arg('sample', '60'));
const OUT = arg('out', path.join(os.homedir(), 'work', 'destraja-eval', 'simulare'));
const ONLY = arg('slug', null);
const TAG = arg('tag', '');

// Doar proiectele cu pagină: Senatul (b…) și Camera (plx…). Ordonanțele și proiectele Guvernului în consultare au alte pagini.
const BILL = /^(?:b|plx)\d*-?\d+-\d{4}$/;
const slugs = ONLY
  ? [ONLY]
  : fs
      .readdirSync(path.join(ROOT, 'data', 'baseline'))
      .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
      .map((f) => f.replace(/\.json$/, ''))
      .filter((s) => BILL.test(s))
      .sort();

const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
};

// Cum a fost citit textul formei: mineru, mineru+ocr, ocr (scanări vechi, doar Tesseract), text.
const methodOf = (slug, textFile) => readJson(path.join(ROOT, 'data', 'texts', slug, '_meta.json'))?.[textFile] ?? null;

const rows = [];
const skipped = { fara_simulare: 0, referinte: 0 };
let n = 0;
for (const slug of slugs) {
  const sim = await simulateSlug(slug);
  const b = readJson(path.join(ROOT, 'data', 'baseline', `${slug}.json`));
  if (!sim) {
    const refs = (b?.acts ?? []).reduce((k, a) => k + (a.articles?.length ?? 0), 0);
    if (refs) {
      skipped.fara_simulare++;
      skipped.referinte += refs;
    }
    continue;
  }
  const method = methodOf(slug, sim.baseline.textFile);
  for (const { act, sims } of sim.acts) {
    const a = sim.baseline.acts[act];
    for (const s of sims) {
      rows.push({
        slug,
        form: sim.baseline.form,
        method,
        act: a.reference.replace(/\s+/g, ' ').trim(),
        actKey: `${a.tipAct} ${a.numar}/${a.an}`,
        num: s.num,
        outcome: s.outcome,
        reason: s.reason,
        ops: s.ops,
        unchanged: Boolean(s.unchanged),
        inOrdinance: Boolean(s.inOrdinance),
        shown: !s.inOrdinance && s.steps.length > 0,
        sim: s,
      });
    }
  }
  if (++n % 200 === 0) process.stderr.write(`${n}/${slugs.length}\n`);
}
// Și referințele din actele negăsite pe portal (fără text în vigoare): nu se simulează deloc.

// --list=<motiv>: instrucțiunile articolelor cu acel motiv (sau „ascunse”), câte un rând, ca să vedem ce lipsește.
const LIST = arg('list', null);
if (LIST) {
  const pick = rows.filter((r) => (LIST === 'ascunse' ? !r.shown && !r.inOrdinance : r.shown && (r.reason === LIST || r.outcome === LIST)));
  const lines = pick.flatMap((r) =>
    r.sim.steps.length
      ? (r.sim.failedStep !== undefined ? [r.sim.steps[r.sim.failedStep]] : r.sim.steps).map((st) => `${r.slug} art.${r.num} ${r.reason ?? r.outcome} · ${st.where}: ${st.instruction.slice(0, 260)}${arg('passage', null) ? `\n      ${JSON.stringify(st.passage.slice(0, Number(arg('passage'))))}` : ''}`)
      : [`${r.slug} art.${r.num} ${r.reason} · (fără pas)`],
  );
  const shuffledLines = [...lines].sort(() => Math.random() - 0.5);
  console.log(`${pick.length} articole, ${lines.length} rânduri`);
  console.log(shuffledLines.slice(0, Number(arg('max', '60'))).join('\n'));
  process.exit(0);
}

if (ONLY) {
  for (const r of rows) {
    console.log(`\n══ ${r.act} · art. ${r.num} · ${r.outcome}${r.reason ? ` (${r.reason})` : ''} · ${r.ops.join(', ')}`);
    for (const st of r.sim.steps) console.log(`  ▸ ${st.where}: ${st.instruction}\n${st.text ? `    ${st.text.replace(/\n/g, '\n    ')}` : ''}`);
    if (r.sim.merged) console.log(renderDiff(r.sim.current, r.sim.merged));
  }
  process.exit(0);
}

// ─── Socotelile ─────────────────────────────────────────────────────────────────────────────────────────────────────

const count = (list, key) => {
  const m = new Map();
  for (const r of list) for (const k of [].concat(key(r))) m.set(k, (m.get(k) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};
const shown = rows.filter((r) => r.shown);
const byOutcome = count(shown, (r) => r.outcome);
const byReason = count(
  shown.filter((r) => r.outcome === 'proposal_only'),
  (r) => r.reason,
);
const byOp = count(shown, (r) => (r.ops.length ? r.ops.map((o) => `${o} → ${r.outcome}`) : [`(fără operație citită) → ${r.outcome}`]));
const hidden = count(
  rows.filter((r) => !r.shown),
  (r) => (r.inOrdinance ? 'instrucțiunile ordonanței aprobate (deja în vigoare)' : `fără instrucțiune găsită în proiect (${r.reason})`),
);
const merged = shown.filter((r) => r.outcome === 'merged');

// ─── Eșantionul ─────────────────────────────────────────────────────────────────────────────────────────────────────

// mulberry32: același eșantion pentru aceeași sămânță.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(SEED);
const shuffled = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const year = (slug) => Number(slug.slice(-4));
const STRATA = [
  ['Codul fiscal (Legea nr. 227/2015)', (r) => r.actKey === 'LEGE 227/2015', 7],
  ['articol cu ^ (76^1)', (r) => r.num.includes('^'), 5],
  ['alineat sau literă cu ^ introdusă', (r) => r.sim.steps.some((s) => /\(\d+\^\d+\)|[a-z]\^\d+\)/.test(s.instruction)), 4],
  ['text scanat vechi (ocr, mineru+ocr)', (r) => /ocr/.test(r.method ?? ''), 5],
  ['proiect din 2025 sau mai vechi', (r) => year(r.slug) <= 2025, 5],
  ['text nou fără ghilimele', (r) => r.sim.steps.some((s) => s.unquoted), 6],
  ['articol înlocuit', (r) => r.ops.includes('articol_inlocuit'), 4],
  ['alineat înlocuit', (r) => r.ops.includes('alineat_inlocuit'), 4],
  ['alineat introdus', (r) => r.ops.includes('alineat_introdus'), 5],
  ['literă înlocuită', (r) => r.ops.includes('litera_inlocuita'), 4],
  ['literă introdusă', (r) => r.ops.includes('litera_introdusa'), 4],
  ['alineat abrogat', (r) => r.ops.includes('alineat_abrogat'), 2],
  ['literă abrogată', (r) => r.ops.includes('litera_abrogata'), 2],
  ['mai multe instrucțiuni pe articol', (r) => r.sim.steps.length > 1, 3],
];
const picked = [];
const taken = new Set();
for (const [name, test, quota] of STRATA) {
  for (const r of shuffled(merged.filter(test)).filter((r) => !taken.has(r)).slice(0, quota)) {
    taken.add(r);
    picked.push({ r, stratum: name });
  }
}
for (const r of shuffled(merged.filter((r) => !taken.has(r))).slice(0, Math.max(0, SAMPLE - picked.length))) {
  taken.add(r);
  picked.push({ r, stratum: 'aleator' });
}
const sample = picked.slice(0, SAMPLE);

// ─── Scrierea ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Comparația ca text: [-scos-] și {+adăugat+}, doar rândurile schimbate și câte unul de context. */
function renderDiff(before, after) {
  const d = diffArticle(before, after);
  const keep = new Set();
  d.forEach((row, i) => {
    if (row.kind !== 'same') for (const j of [i - 1, i, i + 1]) keep.add(j);
  });
  const out = [];
  let gap = false;
  d.forEach((row, i) => {
    if (!keep.has(i)) {
      if (!gap) out.push('    […]');
      gap = true;
      return;
    }
    gap = false;
    const text = row.segs.map((s) => (s.t === 'eq' ? s.b : s.t === 'del' ? `[-${s.s}-]` : `{+${s.s}+}`)).join('');
    out.push(`  ${row.kind === 'same' ? ' ' : row.kind === 'added' ? '+' : row.kind === 'removed' ? '-' : '~'} ${text}`);
  });
  return out.join('\n');
}

const fence = (s) => `\`\`\`text\n${(s ?? '').replace(/```/g, "'''")}\n\`\`\``;
const table = (pairs, head) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...pairs.map((p) => `| ${p.join(' | ')} |`)].join('\n');
const pct = (k, total) => `${((100 * k) / Math.max(1, total)).toFixed(1)}%`;

fs.mkdirSync(OUT, { recursive: true });
const suffix = TAG ? `-${TAG}` : '';
const md = [];
md.push(`# Simularea „Cum s-ar modifica legea” — raport${TAG ? ` (${TAG})` : ''}`);
md.push('');
md.push(`Rulat ${new Date().toISOString()} pe ${slugs.length} proiecte cu bază (data/baseline, forma cea mai nouă), sămânța ${SEED}.`);
md.push('');
md.push(`Trimiteri proiect → articol simulate: ${rows.length}; arătate pe pagină: ${shown.length}. Proiecte fără simulare (lipsește textul formei sau s-a schimbat de la bază): ${skipped.fara_simulare} (${skipped.referinte} trimiteri).`);
md.push('');
md.push('## Rezultatul, pe articolele arătate');
md.push('');
md.push(table(byOutcome.map(([k, v]) => [k, v, pct(v, shown.length)]), ['rezultat', 'articole', 'din arătate']));
md.push('');
md.push(`Dintre cele îmbinate, ${merged.filter((r) => r.unchanged).length} au textul simulat identic cu cel în vigoare (modificarea e deja în forma consolidată).`);
md.push('');
md.push('## De ce n-am îmbinat (proposal_only)');
md.push('');
md.push(table(byReason.map(([k, v]) => [k, v]), ['motiv', 'articole']));
md.push('');
md.push('## Pe operații (un articol cu mai multe instrucțiuni apare la fiecare operație)');
md.push('');
md.push(table(byOp.map(([k, v]) => [k, v]), ['operație → rezultat', 'articole']));
md.push('');
md.push('## Neafișate');
md.push('');
md.push(table(hidden.map(([k, v]) => [k, v]), ['de ce', 'articole']));
md.push('');
md.push(`## Eșantionul: ${sample.length} articole îmbinate`);
md.push('');
md.push(table(count(sample, (p) => p.stratum).map(([k, v]) => [k, v]), ['strat', 'articole']));
md.push('');
md.push('<!-- VERIFICARE -->');
md.push('');
sample.forEach(({ r, stratum }, i) => {
  md.push(`### ${i + 1}. ${r.slug} · ${r.act} · art. ${r.num}`);
  md.push('');
  md.push(`Strat: ${stratum}. Forma: ${r.form}${r.method ? ` (${r.method})` : ''}. Operații: ${r.ops.join(', ')}.${r.unchanged ? ' Text identic cu cel în vigoare.' : ''}${r.sim.steps.some((s) => s.unquoted) ? ' Text nou fără ghilimele.' : ''}`);
  md.push('');
  for (const st of r.sim.steps) {
    md.push(`**${st.where}:** ${st.instruction}`);
    md.push('');
    if (st.text) md.push(fence(st.text));
    md.push('');
  }
  md.push('Comparația (− scos, + adăugat, ~ schimbat):');
  md.push('');
  md.push(fence(renderDiff(r.sim.current, r.sim.merged)));
  md.push('');
  md.push('<details><summary>Textul în vigoare și cel simulat, întregi</summary>');
  md.push('');
  md.push(fence(r.sim.current));
  md.push('');
  md.push(fence(r.sim.merged));
  md.push('');
  md.push('</details>');
  md.push('');
});
fs.writeFileSync(path.join(OUT, `REPORT${suffix}.md`), `${md.join('\n')}\n`);
fs.writeFileSync(
  path.join(OUT, `report${suffix}.json`),
  `${JSON.stringify(
    {
      ranAt: new Date().toISOString(),
      seed: SEED,
      bills: slugs.length,
      references: rows.length,
      shown: shown.length,
      skipped,
      byOutcome: Object.fromEntries(byOutcome),
      byReason: Object.fromEntries(byReason),
      byOp: Object.fromEntries(byOp),
      hidden: Object.fromEntries(hidden),
      rows: rows.map(({ sim, ...r }) => r),
      sample: sample.map(({ r, stratum }) => ({
        stratum,
        slug: r.slug,
        act: r.act,
        num: r.num,
        ops: r.ops,
        steps: r.sim.steps.map((s) => ({ where: s.where, instruction: s.instruction, text: s.text })),
        current: r.sim.current,
        merged: r.sim.merged,
      })),
    },
    null,
    1,
  )}\n`,
);
console.log(`Scris: ${path.join(OUT, `REPORT${suffix}.md`)}`);
console.log(byOutcome.map(([k, v]) => `${k}: ${v}`).join(' · '));
