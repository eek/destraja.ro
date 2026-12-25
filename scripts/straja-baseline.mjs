#!/usr/bin/env node
// Textul în vigoare al articolelor pe care le modifică fiecare proiect (scripts/lib/baseline.mjs): toate proiectele de la
// Senat (data/senat-bills.json, forma inițiatorului) și de la Cameră (fișele cu text, forma cea mai nouă), pe forma pe care
// o analizează straja-council. Determinist, fără modele. Sursele, în ordine (lib/lege-surse.mjs): biblioteca noastră de
// acte, din copia locală; Consiliul Legislativ; legislatie.just.ro, cât nu e oprit (data/portal-just.json). Dacă nu răspunde
// nicio sursă, proiectul rămâne cum era și se reia la rularea următoare.
//
// La sfârșit scrie data/acte-abrogate.json (lib/acte-abrogate.mjs): actele abrogate dintre cele pe care le schimbă proiectele.
//
// O rulare reface baza proiectelor noi, a celor cu textul sau forma schimbată, a celor făcute cu altă metodă, a celor cu un
// articol schimbat între timp de o lege publicată și, o dată pe săptămână, a celor cu un act negăsit. Un act fără nicio
// schimbare nouă rămâne cum a fost citit.
//
//   node scripts/straja-baseline.mjs [slug] [--force] [--dry-run] [--stats] [--sync] [--acts=60] [--minutes=30] [--senat|--camera]
//   --dry-run  doar ce s-a citit din texte, fără cereri
//   --stats    acoperirea bazelor scrise, fără cereri
//   --sync     întâi aduce copia arhivei de acte, dacă s-a schimbat (scripts/trimiteri/sync-acte.mjs)
//   --acts     cel mult atâtea cereri către Consiliul Legislativ (câte un act, la 5 secunde)
//   --minutes  după atâtea minute nu mai începe alt proiect (rularea zilnică); fără ea, până la capăt
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requestStats } from './lib/legislatie.mjs';
import { AT_CHAMBER, readCdepIndex } from './lib/cdep-index.mjs';
import { writeRepealedActs } from './lib/acte-abrogate.mjs';
import { syncActeArchive } from './trimiteri/sync-acte.mjs';
import {
  BASELINE_METHOD,
  PortalError,
  actKey,
  actStore,
  amendedArticles,
  analysedForm,
  baselineFile,
  buildBaseline,
  outdatedBy,
  textHashOf,
} from './lib/baseline.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const MAX_FAILURES = 3;
const NOT_FOUND_RETRY_DAYS = 7;

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, def) => {
  const a = args.find((x) => x.startsWith(`--${name}=`));
  return a ? Number(a.split('=')[1]) : def;
};
const force = flag('force');
const only = args.find((a) => !a.startsWith('--'))?.toLowerCase();
const maxCouncil = opt('acts', 60);
const minutes = opt('minutes', 0);
let started = Date.now();
const timeLeft = () => !minutes || Date.now() - started < minutes * 60_000;

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};
// Ce s-a citit din textul proiectului, fără ce a venit din surse: actele, care sunt abrogate întregi și numerele articolelor.
const readingOf = (acts) => JSON.stringify(acts.map((a) => [actKey(a), !!a.repealed, a.articles.map((x) => `${x.num}${x.status === 'new' ? '+' : ''}`)]));
const daysAgo = (iso) => (Date.now() - Date.parse(iso ?? 0)) / 86_400_000;

/**
 * Proiectele cu text, în ordinea în care contează: Senatul (toate sunt în consultare sau abia ieșite), apoi Camera cu
 * proiectele aflate acum acolo, apoi restul, de la cele mai noi. Fișele Camerei urmărite de la Senat (`senat`) sunt
 * deja în lista Senatului.
 */
function targets() {
  const list = [];
  if (!flag('camera')) {
    for (const b of readJson(path.join(DATA, 'senat-bills.json')) ?? []) list.push({ billId: b.id, slug: b.slug, chamber: false, active: true });
  }
  if (!flag('senat')) {
    const rows = readCdepIndex(DATA)
      .proiecte.filter((p) => !p.senat)
      .sort((a, b) => Number(AT_CHAMBER.test(b.stadiu ?? '')) - Number(AT_CHAMBER.test(a.stadiu ?? '')) || (b.inregistrat ?? '').localeCompare(a.inregistrat ?? ''));
    for (const p of rows) list.push({ billId: p.numar, slug: p.slug, chamber: true, active: AT_CHAMBER.test(p.stadiu ?? '') });
  }
  return only ? list.filter((t) => t.slug === only || t.slug.startsWith(`${only}-`) || t.billId.toLowerCase() === only) : list;
}

// ─── --stats: acoperirea, din fișierele scrise ─────────────────────────────────────────────────────────────────
function coverage(list) {
  const c = { bills: 0, withActs: 0, noAct: 0, acts: 0, actsFound: 0, actsNotFound: 0, actsRepealed: 0, articles: 0, found: 0, notFound: 0, new: 0, unresolved: 0 };
  const reasons = {};
  const why = (r) => (reasons[r] = (reasons[r] ?? 0) + 1);
  const uniqueActs = new Set();
  for (const t of list) {
    const b = readJson(baselineFile(t.slug));
    if (!b || b.method !== BASELINE_METHOD) continue;
    c.bills++;
    if (b.acts.length) c.withActs++;
    else c.noAct++;
    for (const a of b.acts) {
      c.acts++;
      uniqueActs.add(actKey(a));
      if (a.repealed) c.actsRepealed++;
      if (a.status === 'found') c.actsFound++;
      else {
        c.actsNotFound++;
        why(`act: ${a.reason}`);
      }
      for (const u of a.unresolved) {
        c.unresolved++;
        why(`instrucțiune fără articol: ${u.reason ?? '?'}`);
      }
      for (const x of a.articles) {
        c.articles++;
        if (x.status === 'found') c.found++;
        else if (x.status === 'new') c.new++;
        else {
          c.notFound++;
          why(`articol: ${x.reason ?? (a.status === 'found' ? '?' : 'actul negăsit')}`);
        }
      }
    }
  }
  return { ...c, uniqueActs: uniqueActs.size, reasons: Object.fromEntries(Object.entries(reasons).sort((a, b) => b[1] - a[1])) };
}

async function main() {
  const list = targets();
  if (flag('stats')) return console.log(JSON.stringify(coverage(list), null, 2));

  if (flag('dry-run')) {
    let noText = 0;
    for (const t of list) {
      const f = analysedForm(t.slug, { chamber: t.chamber });
      if (!f) {
        noText++;
        continue;
      }
      const acts = amendedArticles(f.text);
      console.log(`${t.billId} (${f.form}): ${acts.length ? '' : 'nu modifică un act'}`);
      for (const a of acts) {
        const ls = (s) => a.articles.filter((x) => x.status === s).map((x) => x.num).join(', ') || '-';
        console.log(`  ${a.reference} → ${a.repealed ? 'abrogat în întregime · ' : ''}modificate: ${ls('amended')} · noi: ${ls('new')}${a.unresolved.length ? ` · fără articol: ${a.unresolved.length}` : ''}`);
      }
    }
    return console.log(`Fără text: ${noText}`);
  }

  // Fără copia de azi merge și cu cea de ieri; actele schimbate între timp se văd mâine.
  if (flag('sync')) {
    syncActeArchive();
    started = Date.now();
  }
  const store = await actStore({ maxCouncil });
  const failed = [];
  let failures = 0;
  const stop = () => failures >= MAX_FAILURES || !timeLeft();

  // Proiectele cu text și baza lor de acum.
  const items = [];
  let noText = 0;
  for (const t of list) {
    const f = analysedForm(t.slug, { chamber: t.chamber });
    if (!f) {
      noText++;
      continue;
    }
    items.push({ ...t, ...f, prev: readJson(baselineFile(t.slug)) });
  }

  // Proiectele de refăcut.
  const why = (it) => {
    const p = it.prev;
    if (force || only) return 'cerut';
    if (!p) return 'nou';
    if (p.method !== BASELINE_METHOD) return 'metodă nouă';
    if (p.form !== it.form) return 'formă nouă';
    if (p.textHash !== textHashOf(it.text)) return 'text schimbat';
    // Același text, citit altfel de o versiune nouă a lib/baseline.mjs (articole dintr-o listă, un act abrogat întreg).
    if (readingOf(amendedArticles(it.text)) !== readingOf(p.acts)) return 'citire nouă';
    for (const a of p.acts) {
      // O sursă n-a răspuns data trecută, sau textul nou al unui articol schimbat nu era încă nicăieri.
      if (a.retry || a.articles.some((x) => x.changedBy)) return 'act incomplet, din nou';
      if (outdatedBy(a, store).length) return 'act schimbat';
      // Ziua căutării e cea din index: fișierul proiectului nu se rescrie când actul e tot negăsit, deci fetchedAt din el
      // rămâne cel de la prima căutare și ar cere actul în fiecare zi.
      const e = store.index[actKey(a)];
      if (a.status !== 'found' && (e?.found || daysAgo(e?.checkedAt ?? a.fetchedAt) >= NOT_FOUND_RETRY_DAYS)) return 'act negăsit, din nou';
    }
    return null;
  };
  let written = 0;
  let same = 0;
  const dueList = items.map((it) => ({ it, reason: why(it) })).filter((d) => d.reason);
  const due = dueList.length;
  for (const { it, reason } of dueList) {
    if (stop()) break;
    let res;
    try {
      res = await buildBaseline(it, store);
      failures = 0;
    } catch (err) {
      if (!(err instanceof PortalError)) throw err;
      // Erorile la rând opresc rularea: dacă nu răspunde nicio sursă, nu are rost să mai cerem.
      failures++;
      failed.push(it.billId);
      console.error(`${it.billId}: textul în vigoare nu a putut fi citit (${err.message}); rămâne pentru rularea următoare`);
      continue;
    }
    if (!res.written) {
      same++;
      continue;
    }
    written++;
    const { acts } = res.baseline;
    const arts = acts.flatMap((a) => a.articles);
    const count = (s) => arts.filter((a) => a.status === s).length;
    console.log(
      `${it.billId} (${it.form}, ${reason}): ${acts.length ? acts.map((a) => `${a.reference}${a.status === 'found' ? '' : ' (negăsit)'}`).join('; ') : 'nu modifică un act'}` +
        (arts.length ? ` · articole: ${count('found')} găsite, ${count('not-found')} negăsite, ${count('new')} noi` : ''),
    );
  }
  store.saveIndex();
  // Rândul „… a fost abrogată de la …” de pe pagina proiectului; fără el, pagina merge mai departe cu fișierul de ieri.
  let repealed = null;
  try {
    repealed = writeRepealedActs();
  } catch (err) {
    console.error(`actele abrogate n-au putut fi citite (${err.message}); data/acte-abrogate.json rămâne cum era`);
  }
  const summary = {
    bills: items.length,
    noText,
    due,
    written,
    unchanged: same,
    // De câte ori a venit un act din fiecare sursă.
    acts: store.stats,
    ...(repealed && { repealedActs: Object.keys(repealed.acts).length }),
    councilRequests: store.requests(),
    portalRequests: requestStats.count,
    errors: failed.length,
    seconds: Math.round((Date.now() - started) / 1000),
    ...(failures >= MAX_FAILURES && { stopped: 'nicio sursă nu răspunde' }),
    ...(!timeLeft() && { stopped: `limita de ${minutes} minute` }),
  };
  // Rândul pe care îl citește rularea zilnică (straja-daily.mjs).
  console.log(`✅ baseline: ${JSON.stringify(summary)}`);
  if (failures >= MAX_FAILURES) process.exitCode = 2;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
