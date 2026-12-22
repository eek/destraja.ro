#!/usr/bin/env node
// Rezumatul verificat: după ce au răspuns toate trei modelele, un singur apel compară titlul, rezumatul și „ce face în
// realitate” de pe pagină cu textul proiectului, cu legea în vigoare și cu cele trei răspunsuri. Corectează ce e greșit și
// spune, dacă e cazul, pe ce nu sunt de acord modelele. Regulile și verificarea citatelor: scripts/lib/rezumat.mjs.
//
//   node scripts/straja-rezumat.mjs [slug…] [--noi] [--max=N] [--iesire=DOSAR]
//
// Verifică Claude, ales pe 22 decembrie 2026 dintre Claude și ChatGPT, pe aceleași 15 proiecte citite lângă text: amândoi
// găsesc cam aceleași greșeli, dar ChatGPT rescrie și ce era bun (titluri făcute telegrame, reguli sigure trecute la
// condițional). Pe 39 de proiecte, dintre care 24 nefolosite la scrierea cererii, n-a făcut greșit nimic din ce era bun.
// Rezultatele: ~/work/destraja-review/2026-12-22/rezumat/. Când se schimbă modelul sau cererea, se încearcă întâi acolo, cu
// --iesire, pe proiectele din set15.txt, set12.txt și set12b.txt.
//
// Fără slug-uri: analizele făcute de ieri încoace, toate, apoi cel mult --max din cele vechi: în consultare, apoi cele de la
// Cameră, apoi restul, de la cele mai riscante. --noi: doar cele de ieri încoace (înaintea primei publicări a zilei).
//
// Rezultatul intră în data/analyses/<slug>.json: textele corectate în `consensus`, iar în `check` cine a verificat, textul de
// dinainte și dezacordurile. Scorurile nu se ating. Dacă apelul eșuează, analiza rămâne cum era și intră din nou în coadă.
// --iesire=DOSAR scrie rezultatele acolo, cu ce s-a aruncat și cu durata, fără să atingă datele.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { QUOTA, runModel } from './lib/ai-cli.mjs';
import { guardArgs } from './lib/args.mjs';
import { writeFileAtomic } from './lib/atomic.mjs';
import { billStages, bucharestDay } from './lib/baseline.mjs';
import { correctionFacts } from './lib/council.mjs';
import { Inputs, analysedParts, mainFormKey } from './lib/fresh.mjs';
import { applyCheck, checkLine, checkPrompt, checkQueue, needsCheck, readCheck } from './lib/rezumat.mjs';

guardArgs(import.meta.url, ['--noi', '--max=', '--iesire='], 'proiectele (b660-2026, plx-585-2026, oug-53-2026)');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const args = process.argv.slice(2);
const opt = (name, def) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? def;
const slugs = args.filter((a) => !a.startsWith('--'));
const out = opt('iesire') && path.resolve(opt('iesire'));
const MODEL = 'claude';
// Versiunea și efortul cu care a fost încercat (cele 39 de proiecte de mai sus), nu cele ale consiliului: la schimbare,
// întâi proba cu --iesire.
const MODEL_ID = 'claude-opus-5-5';
const EFFORT = 'xhigh';
const PARALLEL = 3;
// Codul de ieșire al unui pas oprit de limita de utilizare, ca la straja-council.
const QUOTA_EXIT = 3;

const inp = new Inputs(ROOT);
const stages = billStages(DATA);
const readJson = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);
const save = (file, value) => writeFileAtomic(file, JSON.stringify(value, null, 2));

const titles = new Map((inp.json('data', 'senat-bills.json') ?? []).map((b) => [b.slug, b.officialTitle]));
const titleOf = (slug, a) =>
  titles.get(slug) ?? a.oug?.title ?? inp.json('data', 'guvern', 'index.json')?.proiecte.find((p) => p.slug === slug)?.titlu ?? inp.json('data', 'cdep', 'proiecte', `${slug}.json`)?.titlu ?? a.billId;

/** Textele corectate ajung și în copia analizei din dosarul formelor și în rezumatul comparației. */
function saveForms(slug, analysis) {
  const formKey = mainFormKey(slug, analysis);
  const formFile = path.join(DATA, 'analyses', 'versions', slug, `${formKey}.json`);
  if (readJson(formFile)?.updatedAt === analysis.updatedAt) save(formFile, { ...analysis, version: formKey });
  const file = path.join(DATA, 'analyses', 'versions', `${slug}.json`);
  const sum = readJson(file);
  const row = sum?.versions.find((v) => v.key === formKey && v.riskScore === analysis.consensus.riskScore);
  if (!row) return;
  Object.assign(row, { plainTitle: analysis.consensus.plainTitle, summaryTlDr: analysis.consensus.summaryTlDr });
  save(file, sum);
}

/** Adevărat dacă proiectul a fost verificat; fals dacă n-avea ce verifica. */
async function check(slug) {
  const file = path.join(DATA, 'analyses', `${slug}.json`);
  const analysis = readJson(file);
  const parts = analysedParts(inp, slug);
  if (!needsCheck(analysis) || !parts) {
    console.log(`⏭️  ${slug}: ${parts ? 'verificat deja sau fără toate cele trei răspunsuri' : 'textul s-a schimbat de la analiză; așteaptă reanaliza'}`);
    return false;
  }
  const corrections = correctionFacts(readJson(path.join(DATA, 'reports', `${slug}.json`)), analysis.corrections);
  const prompt = checkPrompt({ analysis, title: titleOf(slug, analysis), stage: stages.get(slug), parts, corrections, today: bucharestDay() });
  const res = await runModel(MODEL, prompt, { claudeModel: `${MODEL_ID}@${EFFORT}`, label: `rezumat ${analysis.billId}` });
  if (res.status !== 'ok') throw new Error(res.error);
  if (!Array.isArray(res.data?.corrections) || !Array.isArray(res.data?.disagreements)) throw new Error('răspuns fără corecturi și dezacorduri');
  const result = readCheck(res.data, { analysis, parts });
  const checked = applyCheck(analysis, result, { model: MODEL, modelId: MODEL_ID, checkedAt: new Date().toISOString() });
  if (out) save(path.join(out, `${slug}.json`), { slug, seconds: Math.round(res.durationMs / 1000), promptChars: prompt.length, rejected: result.rejected, consensus: checked.consensus, check: checked.check, raw: res.data });
  // Reanalizată sau corectată cât a lucrat verificatorul: răspunsul e despre textul de dinainte.
  else if (readJson(file)?.updatedAt !== analysis.updatedAt) throw new Error('analiza s-a schimbat între timp');
  else {
    save(file, checked);
    saveForms(slug, checked);
  }
  console.log(`🔎 ${analysis.billId}: ${checkLine(result)} (${Math.round(res.durationMs / 1000)} s)`);
  return true;
}

const { fresh, rest } = slugs.length ? { fresh: slugs.map((slug) => ({ slug })), rest: [] } : checkQueue(inp, { stageOf: (s) => stages.get(s) });
const queue = [...fresh, ...(args.includes('--noi') ? [] : rest.slice(0, Number(opt('max', Infinity))))].map((x) => x.slug);
console.log(`🔎 Rezumate de verificat: ${queue.length} (${fresh.length} noi; ${rest.length} vechi în așteptare)`);
let done = 0;
let failed = 0;
let limited = false;
async function worker() {
  for (let slug = queue.shift(); slug && !limited; slug = queue.shift()) {
    try {
      if (await check(slug)) done++;
    } catch (err) {
      console.log(`⚠️  ${slug}: ${err.message.slice(0, 200)}; rămâne textul de acum`);
      failed++;
      limited ||= QUOTA.test(err.message);
    }
  }
}
await Promise.all(Array.from({ length: PARALLEL }, worker));
console.log(`🔎 Gata: ${done} verificate${failed ? `, ${failed} eșuate` : ''}${limited ? '; limită de utilizare, restul rămân pentru rularea următoare' : ''}`);
if (limited) process.exitCode = QUOTA_EXIT;
else if (failed && !done) process.exitCode = 1;
