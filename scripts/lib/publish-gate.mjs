// Porțile dinaintea publicării, pentru rularea zilnică și pentru jobul rapoartelor: ce cod se publică (unfinishedCode), cu
// ce date (repairData), dacă e ceva nou de publicat (siteFingerprint) și cine publică acum (takeLock).
//
// Datele: fiecare fișier citit de site e verificat, iar unul stricat e înlocuit pentru rularea asta cu ultima variantă bună
// din git (de obicei HEAD: datele publicate ieri). O înregistrare stricată costă o pagină cu datele de ieri, nu tot site-ul.
//
// De ce: pe 1 decembrie 2026 un singur proiect de la Cameră (Pl-x 585/2026, analiza unui model fără nivelul de risc) a oprit
// build-ul, deci publicarea și e-mailurile zilei; pe 2 decembrie trei fișiere amestecate de un merge au oprit alertele.
// Verificarea de dinainte citea doar analizele Senatului și se oprea la prima greșeală.
//
// Ce verifică:
// - orice .json și .jsonl din data/ se citește întreg;
// - fișierele cu o formă cunoscută (RULES) au câmpurile pe care paginile le citesc fără să se uite dacă există;
// - listele (senat-bills.json, indexul Camerei, al ordonanțelor, al ministerelor) se repară rând cu rând: rândul stricat
//   ia varianta lui de ieri, restul zilei rămâne.
// Ce n-a existat niciodată în git într-o variantă bună lipsește azi de pe site; rularea următoare îl face din nou.
// Varianta respinsă se păstrează în .cache/date-respinse/<zi>/, ca să se vadă ce era în ea.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { writeFileAtomic } from './atomic.mjs';

const at = (v, dotted) => dotted.split('.').reduce((o, k) => o?.[k], v);
const KIND = {
  text: (v) => typeof v === 'string' && v.trim() !== '',
  number: (v) => typeof v === 'number' && Number.isFinite(v),
  list: (v) => Array.isArray(v),
  rows: (v) => Array.isArray(v) && v.length > 0,
  object: (v) => v !== null && typeof v === 'object' && !Array.isArray(v),
};
/** Primul câmp care lipsește sau are alt fel de valoare, ca text, sau null. `fields`: { 'consensus.riskScore': 'number' }. */
const missing = (value, fields) => {
  const bad = Object.keys(fields).find((f) => !KIND[fields[f]](at(value, f)));
  return bad ? `lipsește sau e greșit câmpul ${bad}` : null;
};
const fields = (spec) => (value) => missing(value, spec);

function analysis(a) {
  const model = Object.entries(a?.council ?? {}).find(([, r]) => r?.status === 'ok' && !KIND.number(r.riskScore));
  return (
    missing(a, { 'consensus.riskScore': 'number', 'consensus.riskLevel': 'text', 'consensus.plainTitle': 'text', 'consensus.summaryTlDr': 'text', 'consensus.affectedGroups': 'list', council: 'object' }) ??
    (model ? `răspunsul lui ${model[0]} n-are scor` : null)
  );
}

const CHAMBER_ROW = { slug: 'text', numar: 'text', titlu: 'text', stadiu: 'text', inregistrat: 'text' };
// Forma fișierelor citite de pagini, după calea din data/. `rows`: unde stă lista (null: chiar fișierul), cheia unui rând și
// câmpurile lui; `check`: fișierul întreg. Listele Camerei pot fi goale (anul nou începe fără proiecte, iar straja-cdep.mjs
// refuză singur o listă scurtată), celelalte nu. Restul fișierelor trebuie doar să se citească.
const RULES = [
  [/^senat-bills\.json$/, { rows: null, key: 'id', check: fields({ id: 'text', slug: 'text', officialTitle: 'text', consultationDeadline: 'text', initiators: 'list', timeline: 'list', pdfs: 'list' }) }],
  [/^cdep\/index\.json$/, { rows: 'proiecte', key: 'slug', canBeEmpty: true, check: fields(CHAMBER_ROW) }],
  [/^cdep\/ani\/\d{4}\.json$/, { rows: 'proiecte', key: 'slug', canBeEmpty: true, check: fields(CHAMBER_ROW) }],
  [/^guvern\/index\.json$/, { rows: 'proiecte', key: 'slug', check: fields({ slug: 'text', titlu: 'text', termen: 'text', institutie: 'text', documente: 'list' }) }],
  [/^ordonante\/index\.json$/, { rows: 'items', key: 'slug', check: fields({ slug: 'text', date: 'text', n: 'number', year: 'number' }) }],
  [/^analyses\/[^/]+\.json$/, { check: analysis }],
  [/^analyses\/versions\/[^/]+\/[^/]+\.json$/, { check: analysis }],
  [/^analyses\/versions\/[^/]+\.json$/, { check: fields({ plan: 'list', versions: 'list', changes: 'list' }) }],
  [/^analyses\/balance\/[^/]+\.json$/, { check: fields({ good: 'list', bad: 'list', quotes: 'object' }) }],
  [/^cdep\/proiecte\/[^/]+\.json$/, { check: fields({ slug: 'text', numar: 'text', titlu: 'text', stadiu: 'text', 'fisa.timeline': 'rows', 'fisa.initiatori': 'list', 'fisa.documente': 'list' }) }],
  [/^camera\/[^/]+\.json$/, { check: fields({ slug: 'text', numar: 'text', legatura: 'object', 'fisa.timeline': 'rows', 'fisa.initiatori': 'list' }) }],
  [/^votes\/[^/]+\.json$/, { check: fields({ votes: 'list', committee: 'list' }) }],
  [/^avize\/(comisii\/)?[^/]+\.json$/, { check: fields({ documents: 'list' }) }],
  [/^news\/[^/]+\.json$/, { check: fields({ articles: 'list' }) }],
  [/^positions\/[^/]+\.json$/, { check: fields({ positions: 'list' }) }],
  [/^ces\/[^/]+\.json$/, { check: fields({ reasons: 'list' }) }],
  [/^reports\/[^/]+\.json$/, { check: fields({ items: 'list' }) }],
  [/^citari\/[^/]+\.json$/, { check: fields({ acts: 'list', forms: 'object' }) }],
];
const ruleOf = (rel) => RULES.find(([re]) => re.test(rel))?.[1] ?? null;
// PDF-urile n-au date de citit, iar dosarele lor sunt mari.
const SKIP = new Set(['pdfs', 'pdf-versions']);

function* dataFiles(dir, prefix = '') {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (prefix || !SKIP.has(e.name)) yield* dataFiles(path.join(dir, e.name), `${prefix}${e.name}/`);
    } else if (/\.jsonl?$/.test(e.name)) yield `${prefix}${e.name}`;
  }
}

/** { value } sau { why }: conținutul unui fișier, citit și verificat ca întreg (rândurile unei liste, separat). */
function parse(rel, text) {
  let value;
  try {
    value = rel.endsWith('.jsonl') ? text.split('\n').filter(Boolean).map((l) => JSON.parse(l)) : JSON.parse(text);
  } catch {
    return { why: 'fișierul nu se citește (JSON întrerupt sau amestecat)' };
  }
  const rule = ruleOf(rel);
  if (!rule) return { value };
  if ('rows' in rule) {
    const rows = rowsOf(rule, value);
    return KIND.list(rows) && (rows.length || rule.canBeEmpty) ? { value } : { why: 'lista lipsește sau e goală' };
  }
  const why = rule.check(value);
  return why ? { why } : { value };
}
const rowsOf = (rule, value) => (rule.rows ? value?.[rule.rows] : value);

const git = (root, ...argv) => gitWith(process.env, root, ...argv);
const gitWith = (env, root, ...argv) => {
  const r = spawnSync('git', ['-C', root, ...argv], { env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
};

// Ce ajunge pe site sau îl construiește. Registrele din scripts/trimiteri/audits, memoriile .docx și imaginile anunțurilor
// le scrie chiar rularea (COMMIT_PATHS în straja-daily.mjs), deci nu sunt cod.
const CODE = ['src', 'worker', 'email', 'migrations', 'public', 'scripts', 'next.config.mjs', 'package.json', 'package-lock.json', 'wrangler.jsonc', ':!public/docs', ':!public/email', ':!scripts/trimiteri/audits'];

/**
 * De ce nu se poate publica din depozitul acesta, sau null: altă ramură decât main sau cod necomis, care ar ajunge pe site
 * pe jumătate gata. Un fișier nou, neurmărit de git, contează doar acolo unde build-ul îl ia (src, worker, email, public).
 */
export function unfinishedCode(root) {
  const branch = git(root, 'rev-parse', '--abbrev-ref', 'HEAD')?.trim();
  if (branch !== 'main') return `depozitul e pe ramura „${branch}”, nu pe main`;
  const files = (git(root, 'status', '--porcelain', '-z', '--no-renames', '--untracked-files=all', '--', ...CODE) ?? '')
    .split('\0')
    .filter((l) => l && !/^\?\? (scripts|migrations)\//.test(l))
    .map((l) => l.slice(3));
  return files.length ? `cod necomis: ${files.slice(0, 5).join(', ')}${files.length > 5 ? ` și încă ${files.length - 5}` : ''}` : null;
}

/**
 * Amprenta a ceea ce intră în build: codul și datele de pe disc, comise sau nu. Două publicări cu aceeași amprentă ar da
 * același site. Se face pe o copie a indexului git, ca amprentele fișierelor neatinse să nu se recalculeze și ca indexul
 * adevărat, pe care îl poate ține altă comandă, să rămână cum e. Aruncă dacă git nu răspunde.
 */
export function siteFingerprint(root) {
  const index = path.join(root, '.cache', 'index-publicare');
  fs.mkdirSync(path.dirname(index), { recursive: true });
  // Rămas de la o oprire bruscă, lacătul copiei ar opri toate publicările de după ea.
  fs.rmSync(`${index}.lock`, { force: true });
  fs.copyFileSync(path.resolve(root, git(root, 'rev-parse', '--git-path', 'index').trim()), index);
  const env = { ...process.env, GIT_INDEX_FILE: index };
  // data/digests e evidența alertelor: se scrie după prima publicare și nu ajunge pe site.
  const paths = [...CODE.filter((p) => !p.startsWith(':!public')), 'data', ':!data/digests'].filter((p) => p.startsWith(':') || fs.existsSync(path.join(root, p)));
  if (gitWith(env, root, 'add', '-A', '--', ...paths) === null) throw new Error('git n-a putut citi ce e de publicat');
  const files = gitWith(env, root, 'ls-files', '-s', '--', ...paths);
  fs.rmSync(index, { force: true });
  return createHash('sha256').update(files).digest('hex');
}

/** Mai trăiește procesul al cărui PID e scris în `file`? Un lacăt rămas după o oprire bruscă nu mai ține pe nimeni. */
export function lockHeld(file) {
  try {
    const pid = Number(fs.readFileSync(file, 'utf8'));
    return pid > 0 && process.kill(pid, 0);
  } catch {
    return false;
  }
}

/**
 * Rulează acum actualizarea zilnică? După lacătul ei, din copia principală chiar când întrebăm dintr-un worktree. Nu după
 * numele din lista de procese: `pgrep -f scripts/straja-daily.mjs` se potrivea și cu orice terminal sau editor care avea
 * numele acela în linia lui de comandă.
 */
export function dailyRunning(root) {
  const git = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' });
  const main = git.status === 0 ? path.dirname(git.stdout.trim()) : root;
  return lockHeld(path.join(main, 'ops', 'daily.lock'));
}

/** Ia lacătul `file` pentru procesul acesta; false cât îl ține alt proces viu. Doi care îl cer deodată nu-l iau amândoi. */
export function takeLock(file) {
  if (lockHeld(file)) return false;
  fs.rmSync(file, { force: true });
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, String(process.pid), { flag: 'wx' });
    return true;
  } catch (err) {
    if (err.code === 'EEXIST') return false;
    throw err;
  }
}

/** Variantele din git ale unui fișier din data/, de la cea mai nouă: { value, text, day }. Doar cele care trec verificarea. */
function* goodVersions(root, rel) {
  const log = git(root, 'log', '-n', '30', '--format=%H %cs', '--', `data/${rel}`) ?? '';
  for (const [sha, day] of log.split('\n').filter(Boolean).map((l) => l.split(' '))) {
    const text = git(root, 'show', `${sha}:data/${rel}`);
    const parsed = text === null ? {} : parse(rel, text);
    if (parsed.value !== undefined) yield { ...parsed, text, day };
  }
}

/**
 * Verifică data/ din `root` și pune la loc ce e stricat. `keepIn`: dosarul în care se păstrează variantele respinse.
 * Întoarce { checked, replaced: [{ file, slug, why, day }] }; `day` e ziua variantei folosite, null când nu există una bună
 * și fișierul (sau rândul) lipsește azi. Aruncă doar când lista proiectelor de la Senat nu se poate citi din nicio sursă.
 */
export function repairData(root, { keepIn }) {
  const data = path.join(root, 'data');
  const replaced = [];
  let checked = 0;
  const reject = (rel, text) => writeFileAtomic(path.join(keepIn, rel), text);

  for (const rel of dataFiles(data)) {
    checked++;
    const file = path.join(data, rel);
    const text = fs.readFileSync(file, 'utf8');
    const slug = path.basename(rel).replace(/\.jsonl?$/, '');
    let { value, why } = parse(rel, text);
    if (why) {
      const good = goodVersions(root, rel).next().value;
      if (!good && rel === 'senat-bills.json') throw new Error(`data/senat-bills.json: ${why} și git n-are o variantă bună`);
      reject(rel, text);
      if (good) writeFileAtomic(file, good.text);
      else fs.rmSync(file);
      replaced.push({ file: rel, slug, why, day: good?.day ?? null });
      value = good?.value;
    }
    const rule = ruleOf(rel);
    if (value === undefined || !rule || !('rows' in rule)) continue;
    const rows = rowsOf(rule, value);
    const kept = [];
    for (const row of rows) {
      const bad = rule.check(row);
      if (!bad) {
        kept.push(row);
        continue;
      }
      let old = null;
      for (const v of row?.[rule.key] ? goodVersions(root, rel) : []) {
        const was = rowsOf(rule, v.value).find((r) => r?.[rule.key] === row[rule.key]);
        if (was && !rule.check(was)) {
          old = { row: was, day: v.day };
          break;
        }
      }
      if (old) kept.push(old.row);
      replaced.push({ file: rel, slug: row?.slug || row?.[rule.key] || '?', why: bad, day: old?.day ?? null });
    }
    if (rows.some((r, i) => r !== kept[i])) {
      reject(rel, text);
      const indent = /^[[{]\n( +)/.exec(text)?.[1].length ?? 0;
      writeFileAtomic(file, JSON.stringify(rule.rows ? { ...value, [rule.rows]: kept } : kept, null, indent) + '\n');
    }
  }
  return { checked, replaced };
}

/** Slug-ul paginii pe care a căzut `next build` („Error occurred prerendering page "/camera/plx-585-2026"”), sau null. */
export const failedPageSlug = (output) => /Error occurred prerendering page "\/[a-z]+\/([a-z0-9-]+)/.exec(output)?.[1] ?? null;

/**
 * Build căzut din cauza memoriei webpack stricate (.next/cache/webpack), nu a codului sau a datelor: „Cannot read
 * properties of undefined (reading 'length')” în WasmHash. O șterge și întoarce true: același build, reluat, trece.
 * Pe 22 decembrie 2026 a lăsat ziua nepublicată; se mai întâmplase în decembrie, reparat de mână de fiecare dată.
 */
export function dropBrokenWebpackCache(root, output) {
  const cache = path.join(root, '.next', 'cache', 'webpack');
  if (!/WasmHash\._updateWithBuffer/.test(output) || !fs.existsSync(cache)) return false;
  fs.rmSync(cache, { recursive: true, force: true });
  return true;
}

/**
 * Fișierele unui proiect schimbate față de HEAD, puse la loc cum au fost publicate; cele noi lipsesc azi. Pentru o
 * înregistrare care trece de repairData(), dar pe care o pagină tot nu o poate desena. Întoarce fișierele puse la loc.
 */
export function restoreSlug(root, slug, { keepIn }) {
  const changed = (git(root, 'status', '--porcelain', '-z', '--no-renames', '--untracked-files=all', '--', 'data') ?? '')
    .split('\0')
    .filter(Boolean)
    .map((l) => ({ isNew: l.startsWith('??'), rel: l.slice(3).replace(/^data\//, '') }))
    .filter(({ rel }) => rel.split('/').some((part) => part === slug || part === `${slug}.json`));
  for (const { rel, isNew } of changed) {
    const file = path.join(root, 'data', rel);
    if (fs.existsSync(file)) writeFileAtomic(path.join(keepIn, rel), fs.readFileSync(file));
    if (isNew) fs.rmSync(file, { force: true });
    else git(root, 'restore', '--source=HEAD', '--staged', '--worktree', '--', `data/${rel}`);
  }
  return changed.map((c) => c.rel);
}
