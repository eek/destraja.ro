#!/usr/bin/env node
// Actualizarea de dimineață: luni–vineri la 09:30 prin launchd (scripts/launchd/; între 08:10 și 09:10 Mac-ul e pe drum, fără rețea), sau manual cu
// `npm run straja:daily`.
//
// Rularea merge în linie dreaptă și publică de două ori: o dată după surse, analizele noi și listele lor, cu alertele
// cititorilor (pe la prânz), și încă o dată după întreținerea care ține ore, dacă s-a schimbat ceva. Până pe 22 decembrie 2026
// publica o singură dată, la capăt: mediana ultimelor 14 rulări era 16:06, iar cea mai târzie 23:55.
//
// Partea întâi (sources):
// 1. senat.ro → data/senat-bills.json (citit de VM-ul destraja la 07:30 și 12:30, ca proiectele noi să vină și cu Mac-ul
//    adormit; Mac-ul citește singur doar când lista VM-ului nu e de azi, lib/senat-vm.mjs), cu PDF-urile noi și textul
//    lor: scanările citite cu MinerU și verificate pagină cu pagină cu Tesseract (straja-sync, scripts/lib/pdf-text.mjs);
//    ordonanțele noi (straja-oug); apoi textul în vigoare al articolelor modificate, din biblioteca noastră de acte și de
//    la Consiliul Legislativ, pentru proiectele noi sau schimbate și pentru legile schimbate între timp (straja-baseline).
//    Pasul căzut se încearcă iar înaintea analizelor Camerei, înaintea primei publicări și după ea, iar analizele făcute
//    între timp fără lege se refac primele (lib/redo.mjs)
// 2. analiza celor trei modele pentru proiectele noi (straja-council): Senat, ordonanțe, ministere (straja-guvern), apoi
//    Camera, după listele, ordinile de zi și fișele ei (straja-camera, straja-cdep-agenda, straja-cdep-plen, straja-cdep-vechi,
//    straja-cdep) și voturile din plen (straja-votes)
// 3. rapoartele cititorilor din D1 (straja-reports); „ce e bine și ce strică” (straja-balance) și textul articolelor pomenite
//    (straja-citari) pentru proiectele în consultare și cele analizate azi; memoriile .docx care lipsesc (straja-docx)
// 4. agendele Senatului, copiile PDF-urilor (straja-documente --arhiva), exportul bibliotecii de acte (acte-links) și, din el,
//    legile proiectelor noastre și cifrele de pe /monitorul-oficial (straja-mo)
//
// Prima publicare: datele verificate, codul terminat, migrațiile D1, build, verificarea SEO, Cloudflare, serverul actelor.
// Apoi rezultatele rapoartelor și ediția de alerte (straja-digest --send), doar dacă lista Senatului a fost citită azi; o
// ediție rămasă neterminată dintr-o zi trecută pleacă întâi, iar cea de azi așteaptă până pleacă aceea toată. Cel mult o
// ediție pe zi. Alertele au pozițiile presei de ieri: cele de azi se fac după. Apoi commit cu datele, ca HEAD să fie ce e
// pe site.
//
// Partea a doua (upkeep), cu bugetele ei zilnice:
// 5. textele documentelor noi ale proiectelor ieșite din consultare (straja-sync --texte) și legea lor; prospețimea
//    (scripts/check-fresh.mjs, lib/fresh.mjs): câte rezultate derivate sunt făcute din altă analiză, alt text, altă lege în
//    vigoare sau altă versiune a instrucțiunilor. Pașii care le fac își iau coada de acolo, cele mai riscante întâi:
//    analizele învechite (--stale, 3 cu tot cu cele refăcute pentru că le lipsea legea, doar cu toate trei modelele), formele
//    și comparațiile (--versions --refresh, 3), amendamentele din rapoartele comisiilor (straja-amendments, 10), „ce e bine
//    și ce strică” (30 cu tot cu cele din partea întâi)
// 6. avizele: CES (straja-ces), instituțiile și comisiile Camerei, cu verdictul citit din PDF (straja-avize)
// 7. presa (straja-news; lunea și căutarea pe web), poziția articolelor față de proiect, cu GLiDE (local), d3-ultra (System
//    One) și GPT-6 Luna (straja-stance), pozițiile organizațiilor (straja-positions --due: proiectele cu risc ridicat sau cu
//    cel mult 3 zile până la termen zilnic, cele cu risc moderat la 3 zile, restul o dată pe săptămână; cel mult 16 pe zi),
//    ce s-a mai întâmplat (straja-istoric)
// 8. datele de contact ale parlamentarilor (straja-mps): inițiatorii noi, apoi cel mult 15 fișe de deputați mai vechi de 3
//    săptămâni, în pauza comună a cdep.ro; ordonanțele vechi (straja-council --oug --backfill)
// 9. textul articolelor pomenite pe toate paginile (straja-citari → data/citari), motorul de trimiteri și conflicte
//    (straja-trimiteri-daily → .cache/trimiteri + data/trimiteri.json), jurnalul complet, memoriile învechite
// 10. documentele verificate la sursă (straja-documente --verifica: o cincime pe zi), apoi arhiva lor, în R2 și pe NAS
//
// A doua publicare trece prin aceleași porți și se face doar dacă s-a schimbat ceva din ce intră în build. E și plasa primei:
// dacă aceea n-a mers, publică tot și trimite alertele. La sfârșit, commit cu datele zilei (doar data, public/docs și
// public/email, și doar de pe main), apoi push pe GitHub, după ce preia ce s-a aprobat între timp prin PR. Commit-urile și
// legătura cu GitHub trec prin 1Password: când e blocat apare o notificare și mai încercăm de trei ori, la zece minute. Ce
// rămâne necomis îl comite rularea următoare, înaintea datelor ei, cu ziua lui (.cache/commit-pending). Cu cheia
// ~/.ssh/destraja_github (doar a rulării, doar pentru depozitul ăsta) legătura cu GitHub nu mai trece prin 1Password
//
// Oprită și repornită de mână, rularea o ia de la capăt: pașii se reiau de unde au rămas cozile lor, prima publicare se face
// dacă s-a schimbat ceva de la ultima, iar alertele plecate deja nu mai pleacă o dată.
//
// Un pas care eșuează nu oprește restul. Nici datele stricate nu opresc publicarea (lib/publish-gate.mjs, la pornire și
// înainte de build): un fișier sau un rând care nu se poate folosi ia varianta lui publicată ultima oară, iar unul care n-a
// fost publicat niciodată lipsește azi; e-mailul spune care și de ce. Dacă build-ul cade totuși pe pagina unui proiect,
// fișierele lui se întorc la ce era publicat și build-ul se reia. Codul neterminat, în schimb, oprește publicarea: altă
// ramură decât main sau fișiere necomise.
// Un pas cu coadă care n-a făcut nimic apare cu ⚠ și la „Ce n-a mers”, nu cu ✓ (stepQueue în lib/run-facts.mjs).
// Limita de timp a unui pas îl oprește cu tot ce a pornit el (modele, MinerU, ssh), nu doar procesul lui.
// Limita se numără pe timpul treaz al Mac-ului (scripts/lib/awake-clock.mjs): cu capacul închis pasul așteaptă, nu e oprit
// la trezire. Cât rulează, caffeinate oprește somnul din inactivitate.
// La pornire așteptăm cel mult 15 minute să apară rețeaua: după drum, Mac-ul pornește uneori rularea fără ea.
// Jurnalul: ops/logs/AAAA-LL-ZZ.log. La final apare o notificare macOS cu rezumatul.
// Supravegherea: rularea anunță site-ul când pornește, la fiecare pas și când termină, cu rezumatul, cu pașii eșuați și
// cu faptele rulării (POST /api/run, worker/watch.ts; faptele: lib/run-facts.mjs). Dacă nu pornește până la 11:30, nu
// termină până la 18:00 sau termină cu pași eșuați, site-ul scrie la contact@destraja.ro un e-mail cu starea, ce e de
// făcut de mână și unde, ce n-a mers și bara zilei (email/run-report.mjs; previzualizare: scripts/straja-run-mail.mjs).
// Cu --no-deploy nu anunță nimic.
//
//   --no-deploy   rulează tot, fără build, publicare și e-mailuri
//   --test-alert  cere doar un e-mail de probă de la supraveghere și iese
//
// Pauză: cât există .cache/publish-paused, rularea adună datele, dar nu aplică migrațiile, nu publică, nu
// trimite e-mailuri și nu face commit sau push. Scoți fișierul când vrei să publici din nou.
// Ediție specială: un nume în .cache/digest-anunt (de exemplu „camera”) face din ediția zilei anunțul acela
// (straja-digest --anunt=…); fișierul se șterge după ce anunțul a plecat.
// Agendele: ordinile de zi ale Senatului le citește VM-ul destraja din 2 în 2 ore (scripts/straja-agenda.mjs); le aducem
// în data/agenda/senat înainte de build. Gazda prin care ajungem la VM („utilizator@nas”) stă în .cache/agenda-vm, care
// nu intră în git; fără fișier pasul lipsește, iar dacă VM-ul nu răspunde rămân cele de ieri. Ordinile de zi ale
// comisiilor Camerei și ale plenului ei le citește tot VM-ul, la trei ore (scripts/vm/cdep-agenda-vm.mjs): pasul
// „Camera: ordinile de zi” (straja-cdep-agenda → data/agenda/camera) aduce ce are el și cere de la cdep.ro, cu pauza
// comună, doar ce lipsește.
// Recitirea fișelor Camerei (scripts/lib/cdep-reread.mjs): cdep.ro n-are flux de noutăți, așa că fișele se recitesc în
// jurul ședințelor de comisie, după termene și, mai rar, după vârstă. Le citește VM-ul; aici doar îi dăm coada și îi
// luăm copiile, la începutul și la sfârșitul pașilor Camerei.
// Ce s-a întâmplat în ședințele Camerei, pentru calendarul agendei (scripts/straja-cdep-plen.mjs): sumarul stenogramei
// fiecărei zile de plen (după ce apare, la câteva zile), voturile electronice ale zilei până atunci și paginile de
// documente ale comisiilor cu ședințe recente; cel mult 12 cereri, de obicei 2–8.
//   --skip-news   fără căutarea în presă
//   --skip-positions  fără căutarea pozițiilor organizațiilor
//   --skip-mps    fără datele de contact ale parlamentarilor
//   --skip-pairwise  fără comparația pe perechi, chiar dacă există .cache/pairwise-on
//   --skip-oug-backfill  fără recuperarea ordonanțelor vechi (cele noi se analizează oricum)
//   --skip-trimiteri  fără motorul zilnic de trimiteri/conflicte legislative

import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { guardArgs } from './lib/args.mjs';
import { awakeClock, formatSleep, steadyClock } from './lib/awake-clock.mjs';
import { dropBrokenWebpackCache, failedPageSlug, lockHeld, repairData, restoreSlug, siteFingerprint, takeLock, unfinishedCode } from './lib/publish-gate.mjs';
import { analysesWithoutLaw, redoChanged } from './lib/redo.mjs';
import { writeFileAtomic } from './lib/atomic.mjs';
import { retryAfterSleep, runStep, signalAll, tree } from './lib/step-runner.mjs';
import { sourceLine } from './lib/senat-vm.mjs';
import { GIT_ISSUE, billLabel, gazetteBehind, handTodo, heldTodos, idleIssue, ministryTodo, missingAnalysisIssue, repairIssues, reportsTodo, runRecorder, sourceNotes, staleLine, stepBlocked, stepQueue } from './lib/run-facts.mjs';
import { portalOffRo } from './lib/legislatie.mjs';

guardArgs(import.meta.url, ['--no-deploy', '--test-alert', '--skip-news', '--skip-positions', '--skip-mps', '--skip-pairwise', '--skip-oug-backfill', '--skip-trimiteri']);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const LOG_DIR = path.join(ROOT, 'ops', 'logs');
const LOCK = path.join(ROOT, 'ops', 'daily.lock');
const PUBLISH_PAUSE = path.join(ROOT, '.cache', 'publish-paused');
const ANUNT_FILE = path.join(ROOT, '.cache', 'digest-anunt');
const AGENDA_VM = path.join(ROOT, '.cache', 'agenda-vm');
// Pornește pasul paginilor de acte (acte-server/tools/release.mjs); conține opțiunile lui, de exemplu „--reports”.
const ACTE_RELEASE = path.join(ROOT, '.cache', 'acte-release');
// Lacătul publicării, cu PID-ul cui publică: o singură publicare odată (takeBuildLock). Cât e luat, nici recuperarea
// proiectelor vechi de la Cameră (scripts/camera-backlog.sh) nu pornește loturi noi: OCR-ul ei lua din procesoare
// build-ului (11 decembrie 2026: 437 s, față de ~250 s fără ea).
const BUILD_LOCK = path.join(ROOT, 'ops', 'build.lock');
// Ultima publicare reușită a rulării: { day, at, site }, cu amprenta a ce a intrat în build (lib/publish-gate.mjs).
const LAST_PUBLISHED = path.join(ROOT, '.cache', 'ultima-publicare.json');
// Imaginile de previzualizare desenate deja (src/og/cache.ts); cele nefolosite de 30 de zile se șterg înainte de build.
const OG_CACHE = path.join(ROOT, '.cache', 'og');

function pruneOgCache() {
  let gone = 0;
  try {
    for (const f of fs.readdirSync(OG_CACHE)) {
      const p = path.join(OG_CACHE, f);
      if (Date.now() - fs.statSync(p).mtimeMs > 30 * 86_400_000) {
        fs.rmSync(p, { force: true });
        gone++;
      }
    }
  } catch {}
  if (gone) log(`Imagini de previzualizare nefolosite de 30 de zile, șterse: ${gone}`);
}
// Comparația pe perechi (scripts/straja-pairwise.mjs) rulează doar cât există .cache/pairwise-on; fără fișier pasul lipsește.
const PAIRWISE_ON = path.join(ROOT, '.cache', 'pairwise-on');
// Jobul de la 10 minute care verifică rapoartele cititorilor (scripts/straja-reports-job.mjs); așteptăm să termine.
const REPORTS_LOCK = path.join(ROOT, 'ops', 'reports.lock');
// Pus de același job când un raport e decis și încă nepublicat: rezultatul nu pleacă pe e-mail până nu e pe pagină.
const REPORTS_UNPUBLISHED = path.join(ROOT, '.cache', 'rapoarte-nepublicate');
// Ediția de e-mail oprită pe drum (straja-digest.mjs): ziua ei și ce cuprindea.
const DIGEST_PENDING = path.join(DATA, 'digests', 'pending.json');
// Ce au primit deja abonații; `day` e ziua ultimei ediții plecate întregi (sau fără nimic nou de trimis).
const DIGEST_STATE = path.join(DATA, 'digests', 'state.json');
// Ziua listei Senatului de pe acest calculator (straja-sync.mjs); o citește și straja-digest.mjs înainte să trimită.
const SENATE_DAY = path.join(ROOT, '.cache', 'senat-sync-day');
// Ce intră în commit-ul zilei, și ziua datelor rămase necomise la o rulare trecută.
// scripts/trimiteri/audits: registrele în care verificările zilnice pe PDF (verify-bill-findings.mjs și conflictele)
// scriu ce au confirmat sau infirmat; fără ele în commit, rezultatele rămâneau doar pe Mac.
const COMMIT_PATHS = ["data", "public/docs", "public/email", "scripts/trimiteri/audits"];
const COMMIT_PENDING = path.join(ROOT, '.cache', 'commit-pending');
const COMMIT_TRIES = 4;
const COMMIT_WAIT_MS = 10 * 60_000;
// Cheia de publicare a depozitului (deploy key pe GitHub, fără parolă, ca destraja_vm și destraja_archive): cu ea, pull și
// push nu mai așteaptă 1Password. Fără fișier, legătura trece prin 1Password, ca înainte.
const GITHUB_KEY = path.join(process.env.HOME ?? '', '.ssh', 'destraja_github');
// Altă comandă git ține indexul (10 decembrie 2026: datele au rămas necomise fără nicio reîncercare).
const INDEX_LOCKED = /index\.lock/;
// 1Password blocat sau fără răspuns: semnarea commit-ului și cheia pentru GitHub trec amândouă prin agentul lui.
const AUTH_FAILED = /1Password|agent refused|communication with agent|signing failed|failed to sign|Permission denied \(publickey\)|failed to write commit object/i;
const NET_DOWN = /ENOTFOUND|EAI_AGAIN|ENETUNREACH|ENETDOWN/;
const RUN_API = process.env.STRAJA_RUN_API ?? 'https://destraja.ro/api/run';
// Semnalările din proiecte lăsate omului de verificarea pe PDF (scripts/trimiteri/verify-bill-findings.mjs).
const HAND_STATE = '.cache/trimiteri/verify-bill-findings-state.json';
// Cazurile oprite de pe /trimiteri și legile fără nume (scripts/trimiteri/build-site-data.mjs).
const HELD_CASES = '.cache/trimiteri/oprite.json';
// Greșelile din proiectele ministerelor (scripts/trimiteri/verify-ministere.mjs).
const MINISTRY_CASES = '.cache/trimiteri/ministere-registru.json';
// Un salt al ceasului mai mare de atât între două bătăi de 15 secunde e somnul Mac-ului (ca în lib/awake-clock.mjs).
const SLEEP_GAP_MS = 90_000;
// După un somn, pasul următor așteaptă ca Mac-ul să stea treaz atât, fără întrerupere: trezirile de câteva secunde de sub
// capacul închis nu ajung pentru niciun pas.
const STEADY_MS = 2 * 60_000;
const steady = steadyClock({ maxGapMs: SLEEP_GAP_MS });
const args = new Set(process.argv.slice(2));
// Câte analize se refac într-o zi: întâi cele făcute fără legea în vigoare, apoi cele învechite.
const REDO_PER_DAY = 3;
// Câte liste „ce e bine și ce strică” se fac într-o zi: întâi ale proiectelor noi, înaintea primei publicări, apoi restul cozii.
const LISTS_PER_DAY = 30;
// Câte rezumate vechi se compară într-o zi cu textul, pe lângă cele noi (scripts/straja-rezumat.mjs). Fiecare e un apel lung la
// Claude, din aceeași limită săptămânală cu analizele noi: întâi vedem cât consumă.
const SUMMARIES_PER_DAY = 15;
// Din ieșirea unui pas se citesc rezumatele lui (rânduri JSON). Cu 2.000 de caractere, cel al documentelor se tăia de la vreo
// 20 de documente schimbate, iar rularea nu mai spunea nimic despre ele.
const TAIL_CHARS = 200_000;
const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });
const monday = new Date().toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Europe/Bucharest' }) === 'Mon';

fs.mkdirSync(LOG_DIR, { recursive: true });
const logFile = path.join(LOG_DIR, `${day}.log`);
const log = (line) => {
  const text = `[${new Date().toLocaleTimeString('ro-RO', { timeZone: 'Europe/Bucharest' })}] ${line}`;
  console.log(text);
  fs.appendFileSync(logFile, text + '\n');
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clock = (ms) => new Date(ms).toLocaleTimeString('ro-RO', { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit' });

// Faptele rulării pentru e-mailul de supraveghere (lib/run-facts.mjs, worker/watch.ts): pașii, somnul, ce e de făcut și
// ce n-a mers, adunate pe drum.
const rec = runRecorder();
const summary = [];
// Ce n-a mers: intră și în rezumat, și în e-mailul trimis de site la sfârșit (worker/watch.ts). `more`: { why, next }
// pentru e-mail (de ce și ce urmează) sau `issues`, când un rând din rezumat înseamnă mai multe rânduri acolo.
const problems = [];
const solvedLater = new Map(); // problema → a dispărut între timp?
const fail = (text, { issues, solved, ...more } = {}) => {
  // Aceeași problemă la amândouă publicările (de exemplu verificarea SEO) se spune o dată.
  if (problems.includes(text)) return;
  summary.push(text);
  problems.push(text);
  if (solved) solvedLater.set(text, () => solved.every((f) => f()));
  (issues ?? [{ title: text, ...more }]).forEach((issue, i) => rec.issue(issue, solved?.[i]));
};
// Un rând din rezumat; în e-mail ajunge mărunt, la „Restul” (null: doar în rezumat, e-mailul îl arată altfel).
const note = (text, minor = text) => {
  summary.push(text);
  if (minor) rec.minor(minor);
};

// Pasul în lucru, ca un semnal primit de rulare să-l oprească și pe el.
let running = null;
let locked = false;

// Scripturile care cheamă modele (scripts/lib/ai-cli.mjs) rulează fără limită de timp: un model lent se așteaptă, nu
// se taie (instrucțiunile proiectului, 11 decembrie 2026). Celelalte păstrează limita, ca un pas blocat în rețea să nu
// țină rularea pe loc.
const AI_SCRIPTS = new Set([
  'scripts/straja-amendments.mjs',
  'scripts/straja-avize.mjs',
  'scripts/straja-balance.mjs',
  'scripts/straja-ces.mjs',
  'scripts/straja-council.mjs',
  'scripts/straja-istoric.mjs',
  'scripts/straja-rezumat.mjs',
  'scripts/straja-jurnal.mjs',
  'scripts/straja-news.mjs',
  'scripts/straja-positions.mjs',
  'scripts/straja-reports.mjs',
  'scripts/straja-stance.mjs',
  'scripts/straja-tabel-semnaturi.mjs',
  'scripts/trimiteri/citire-corecturi.mjs',
  'scripts/trimiteri/verify-bill-findings.mjs',
  'scripts/trimiteri/verify-conflicts.mjs',
  'scripts/trimiteri/verify-ministere.mjs',
]);

// `waiting`: câte așteptau în coada pasului, când doar rularea știe (stepQueue). `env`: variabile în plus.
async function step(name, cmd, argv, { timeoutMs = AI_SCRIPTS.has(argv[0]) ? 0 : 3_600_000, waiting, env } = {}) {
  await announceStart();
  await steadyAwake(name);
  const record = rec.stepStart(name);
  let res = await attempt(name, cmd, argv, { timeoutMs, waiting, env });
  let slept = res.sleptSeconds;
  if (retryAfterSleep(res, cmd, argv)) {
    log(`↻ ${name}: Mac-ul a dormit în timpul pasului; îl reiau o dată, când rămâne treaz`);
    await steadyAwake(name);
    res = await attempt(name, cmd, argv, { timeoutMs, waiting, env });
    slept += res.sleptSeconds;
  }
  const { idle, queue, ...result } = res;
  rec.stepEnd(record, { ok: res.ok, slept });
  if (queue) rec.queue(name, queue);
  if (idle) fail(idleIssue(name, queue).title, idleIssue(name, { ...queue, ...stepBlocked(res.tail) }));
  return result;
}

// O pornire a comenzii, cu jurnalul ei.
async function attempt(name, cmd, argv, { timeoutMs, waiting, env }) {
  log(`▶ ${name}: ${cmd} ${argv.join(' ')}`);
  beat();
  const out = fs.createWriteStream(logFile, { flags: 'a' });
  let tail = '';
  // timeoutMs: 0 înseamnă fără limită (pasul se termină singur). Limita se numără pe
  // timpul treaz (lib/step-runner.mjs): somnul Mac-ului lungește pasul, dar nu-l mai oprește.
  const res = await runStep(cmd, argv, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    timeoutMs,
    onSpawn: (child) => (running = child),
    onOutput: (c) => {
      out.write(c);
      tail = (tail + c).slice(-TAIL_CHARS);
    },
  });
  running = null;
  if (res.error) {
    out.write(`${res.error.message}\n`);
    tail += `${res.error.message}\n`;
  }
  out.end();
  const ok = res.code === 0 && !res.timedOut;
  const why = res.timedOut ? `, oprit la limita de ${Math.round(timeoutMs / 60_000)} min de lucru` : res.error ? ', n-a pornit' : `, cod ${res.code}`;
  // Somnul se vede în jurnal: un pas lung pentru că Mac-ul a dormit nu e un pas lent.
  const slept = res.sleptSeconds >= 60 ? `; Mac-ul a dormit ${formatSleep(res.sleptSeconds * 1000)}` : '';
  const queue = stepQueue(name, tail, waiting);
  const idle = ok && queue && queue.done === 0 && queue.left > 0;
  log(`${idle ? '⚠' : ok ? '✓' : '✗'} ${name} (${res.seconds}s${idle ? `, nimic făcut, ${queue.left} în așteptare` : ok ? '' : why}${slept})`);
  return { ok, idle, queue, code: res.code, tail, timedOut: res.timedOut, seconds: res.seconds, awakeSeconds: res.awakeSeconds, sleptSeconds: res.sleptSeconds };
}

// Oprită de un semnal (kill, închiderea sesiunii), rularea ia cu ea pasul în lucru și lasă lacătul liber.
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  process.on(signal, () => {
    log(`✗ Oprit de ${signal}`);
    if (running) signalAll(tree(running.pid), 'SIGTERM');
    if (locked) fs.rmSync(LOCK, { force: true });
    process.exit(1);
  });
}

// Cât rulează, Mac-ul nu adoarme singur: pe baterie somnul vine după un minut fără activitate (pmset -b sleep 1), iar
// până acum îl ținea treaz doar aplicația Caffeine, dacă era pornită. `caffeinate -i` oprește somnul din inactivitate,
// `-s` și somnul sistemului, dar doar în priză; `-w` îl încheie odată cu rularea. Capacul închis adoarme Mac-ul oricum
// (fără monitor extern, și în priză: 26 noiembrie, 12:50); pentru el limitele pașilor se numără pe timpul treaz.
function keepAwake() {
  if (process.platform !== 'darwin') return;
  const child = spawn('caffeinate', ['-i', '-s', '-w', String(process.pid)], { stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

// Somnul Mac-ului, cu ora la care a adormit și la care s-a trezit: pe bara zilei din e-mail și în jurnal („💤”).
// Timerele nu bat în somn, deci un salt mare între două bătăi e somnul.
function watchSleep() {
  let last = Date.now();
  setInterval(() => {
    const now = Date.now();
    steady.sample();
    if (now - last > SLEEP_GAP_MS) {
      rec.sleep(last, now);
      log(`💤 Mac-ul a dormit ${clock(last)}–${clock(now)} (${formatSleep(now - last)})`);
    }
    last = now;
  }, 15_000).unref();
}

async function steadyAwake(name) {
  if (steady.sample() >= STEADY_MS) return;
  log(`💤 ${name}: aștept ca Mac-ul să rămână treaz`);
  while (steady.sample() < STEADY_MS) await sleep(5_000);
}

function notify(message) {
  const safe = message.replace(/["\\]/g, '');
  spawn('osascript', ['-e', `display notification "${safe}" with title "destrajă.ro"`], { stdio: 'ignore' });
}

// După drum, Mac-ul pornește uneori rularea înainte să aibă rețea: pe 10 noiembrie primul pas a căzut pe loc
// („getaddrinfo ENOTFOUND www.senat.ro”) și proiectele noi de la Senat au rămas neluate.
// Minutele se numără pe timpul treaz: pornită într-o trezire scurtă, cu capacul închis (24 noiembrie, 09:36), rularea ar
// fi consumat așteptarea dormind.
async function waitForNetwork(minutes = 15) {
  const awake = awakeClock({ tickMs: 15_000, maxGapMs: 45_000 });
  const began = Date.now();
  for (let tries = 0; ; tries++) {
    try {
      await dns.lookup('www.senat.ro');
      if (tries) {
        log('Rețeaua a apărut');
        rec.wait(began, Date.now());
      }
      return true;
    } catch (err) {
      if (awake.awakeMs() >= minutes * 60_000) {
        rec.wait(began, Date.now());
        return false;
      }
      if (!tries) log(`Fără rețea (${err.code ?? err.message}); aștept cel mult ${minutes} minute`);
      await sleep(15_000);
    }
  }
}

function dotEnv() {
  const env = {};
  try {
    for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch {
    // fără .env
  }
  return env;
}

/** Rezumatul JSON de pe ultimul rând „📄 {…}” al unui pas (scripts/straja-documente.mjs), sau null. */
function lastJson(tail) {
  const m = [...tail.matchAll(/📄 (\{.*\})/g)].pop();
  try {
    return m ? JSON.parse(m[1]) : null;
  } catch {
    return null;
  }
}

// Semnalele către site (worker/watch.ts). Nimic de aici nu are voie să oprească rularea: o eroare ajunge doar în jurnal.
// `quiet`: semnalul pașilor; un semnal pierdut nu se scrie în jurnal decât prima dată.
let beatLost = false;
async function tellSite(body, { quiet = false } = {}) {
  try {
    const token = process.env.DIGEST_TOKEN ?? dotEnv().DIGEST_TOKEN;
    if (!token) throw new Error('lipsește DIGEST_TOKEN din .env');
    const r = await fetch(RUN_API, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ day, ...body }),
      signal: AbortSignal.timeout(10_000),
    });
    const answer = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`HTTP ${r.status}${answer?.error ? ` (${answer.error})` : ''}`);
    return answer;
  } catch (err) {
    if (!quiet || !beatLost) log(`Semnalul „${body.phase}” n-a ajuns la site: ${err.message}${quiet ? '; nu mai scriu despre semnalele pașilor' : ''}`);
    if (quiet) beatLost = true;
    return null;
  }
}

// La fiecare pas, site-ul află unde e rularea (faptele de până acum, cu pasul în lucru): e-mailul „nu s-a terminat” spune
// atunci la ce pas a rămas. Semnalul nu se așteaptă; pleacă pe rând, iar dacă unul e încă pe drum, pleacă doar cel mai
// nou după el, ca site-ul să nu primească o stare veche după una nouă.
let beatBusy = false;
let beatNext = null;
function beat() {
  if (!beats) return;
  beatNext = { phase: 'step', step: rec.steps.at(-1)?.name ?? '', facts: rec.facts() };
  if (beatBusy) return;
  beatBusy = true;
  (async () => {
    while (beatNext) {
      const body = beatNext;
      beatNext = null;
      await tellSite(body, { quiet: true });
    }
    beatBusy = false;
  })();
}

// Semnalul de pornire: dacă n-a ajuns (rețeaua, site-ul), îl mai încearcă primii pași, ca site-ul să nu creadă că
// rularea lipsește.
const beats = !args.has('--no-deploy');
let announced = false;
let announceTries = 0;
async function announceStart() {
  if (!beats || announced || announceTries >= 5) return;
  announceTries++;
  announced = Boolean(await tellSite({ phase: 'start' }));
}

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};
const git = (...argv) => spawnSync('git', argv, { cwd: ROOT, encoding: 'utf8' }).stdout?.trim() ?? '';
const dirty = () => git('status', '--porcelain', '--', ...COMMIT_PATHS) !== '';
const rebasing = () => ['rebase-merge', 'rebase-apply'].some((dir) => fs.existsSync(path.resolve(ROOT, git('rev-parse', '--git-path', dir))));

/** Un pas git; cât altă comandă ține indexul (index.lock), mai încearcă de șase ori, la zece secunde. */
async function gitStep(name, argv, opts) {
  for (let tries = 0; ; tries++) {
    const r = await step(name, 'git', argv, opts);
    if (r.ok || tries === 6 || !INDEX_LOCKED.test(r.tail)) return r;
    await sleep(10_000);
  }
}

/**
 * Commit doar cu datele: căile se numesc și la commit, ca altceva pregătit în index să nu plece odată cu ele.
 * Întoarce 'ok' (și când nu e nimic de comis), 'auth' (semnarea prin 1Password n-a mers) sau 'failed'.
 */
async function commitData(label) {
  if (!dirty()) return 'ok';
  await gitStep('Pregătire commit', ['add', '--', ...COMMIT_PATHS]);
  // Nesemnat: semnătura cere 1Password deblocat, iar pe 1 decembrie commit-ul a stat de patru ori până la limită (datele au
  // rămas necomise). Commit-urile de date ale rulării sunt ale scriptului, nu ale cuiva; cele de cod rămân semnate.
  const commit = await gitStep('Commit', ['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', `Date: actualizarea din ${label}`, '--', ...COMMIT_PATHS], { timeoutMs: 60_000 });
  if (commit.ok || !dirty()) return 'ok';
  return commit.timedOut || AUTH_FAILED.test(commit.tail) ? 'auth' : 'failed';
}

/** Commit, apoi ce s-a aprobat între timp pe GitHub, apoi push. Cu 1Password blocat anunță și mai încearcă. */
async function commitAndPush() {
  let committed = false;
  let pushed = false;
  let conflict = false;
  const remote = { timeoutMs: 120_000, ...(fs.existsSync(GITHUB_KEY) && { env: { GIT_SSH_COMMAND: `ssh -i ${GITHUB_KEY} -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes` } }) };
  for (let attempt = 1; ; attempt++) {
    let auth = false;
    if (!committed) {
      const state = await commitData(day);
      committed = state === 'ok';
      auth = state === 'auth';
    }
    if (committed) {
      // Întâi ce s-a aprobat între timp prin PR pe GitHub, altfel push-ul e respins.
      // --rebase=merges: fără el, commit-urile de unire ale ramurilor (de exemplu „Merge branch 'voturi'”) se refac unul
      // câte unul și dau conflicte chiar când GitHub n-are nimic nou (6 noiembrie).
      const pull = await step('Sincronizare GitHub', 'git', ['pull', '--rebase=merges', '--autostash', '-q', 'origin', 'main'], remote);
      if (pull.ok) {
        const push = await step('Push GitHub', 'git', ['push', '-q', 'origin', 'main'], remote);
        pushed = push.ok;
        auth = !push.ok && (push.timedOut || AUTH_FAILED.test(push.tail));
      } else {
        if (rebasing()) await step('Anulare rebase', 'git', ['rebase', '--abort'], { timeoutMs: 60_000 });
        auth = pull.timedOut || AUTH_FAILED.test(pull.tail);
        conflict = !auth;
      }
    }
    if (pushed || !auth || attempt === COMMIT_TRIES) break;
    if (attempt === 1) notify('1Password e blocat: deblochează-l, ca datele de azi să ajungă în git. Mai încerc o jumătate de oră.');
    log(`1Password n-a răspuns; mai încerc peste ${COMMIT_WAIT_MS / 60_000} minute (${attempt} din ${COMMIT_TRIES - 1})`);
    await sleep(COMMIT_WAIT_MS);
  }
  if (committed) fs.rmSync(COMMIT_PENDING, { force: true });
  else if (!fs.existsSync(COMMIT_PENDING)) fs.writeFileSync(COMMIT_PENDING, day);
  if (!committed) fail('datele au rămas necomise', GIT_ISSUE.uncommitted);
  else if (!pushed) fail(conflict ? 'GitHub: sincronizarea a eșuat' : 'datele n-au ajuns pe GitHub', conflict ? GIT_ISSUE.conflict : GIT_ISSUE.auth);
}

const sentOf = (tail) => {
  const found = tail.match(/✅ trimise: (\{.*\})/);
  return found ? JSON.parse(found[1]) : null;
};
const NO_SENATE_LIST = 'alertele n-au plecat: lista Senatului n-a fost citită azi';
// Lista e citită și când pasul „Senat” s-a oprit la limita de timp în recitiri sau a fost terminat de mână: straja-sync.mjs
// notează ziua imediat ce a salvat-o (23 decembrie 2026: lista era citită, dar alertele n-au plecat).
const senateListRead = () => run.senateList || (fs.existsSync(SENATE_DAY) && fs.readFileSync(SENATE_DAY, 'utf8').trim() === day);
const pausedUntil = (tail) => tail.match(/⏸ Trimiterea e oprită până pe (\d{4}-\d{2}-\d{2})/)?.[1];

/**
 * Ediția de e-mail a zilei; înaintea ei, cea rămasă neterminată dintr-o zi trecută. Cel mult una pe zi: când cea de azi a
 * plecat toată (de la prima publicare sau înainte de o repornire de mână), nu mai pornește alta, iar ce apare după ea
 * intră în cea de mâine. Întoarce null, sau de ce n-a plecat.
 */
async function sendDigest() {
  const left = readJson(DIGEST_PENDING);
  if (!left && readJson(DIGEST_STATE)?.day === day) return null;
  // Fără lista Senatului de azi ediția ar pleca cu datele de ieri (10 noiembrie: rețeaua a lipsit la pornire și pasul de
  // e-mail a rulat oricum). Evidența nu se mută, deci noutățile pleacă la rularea următoare.
  if (!senateListRead()) return NO_SENATE_LIST;
  const anunt = fs.existsSync(ANUNT_FILE) ? fs.readFileSync(ANUNT_FILE, 'utf8').trim() : '';
  if (left?.day && left.day < day) {
    // Oprită pe drum de serviciul de e-mail: cei rămași o primesc acum și evidența se mută la ea. Până nu pleacă toată,
    // ediția de azi așteaptă: pornită peste ea, le-ar repeta noutățile celor care au primit-o deja.
    const again = await step(`Alerte e-mail: ediția din ${left.day}`, 'node', ['scripts/straja-digest.mjs', '--send', `--day=${left.day}`], { timeoutMs: 1_800_000 });
    const sent = sentOf(again.tail);
    const pause = pausedUntil(again.tail);
    if (pause) return note(`alerte pe pauză până pe ${pause}`), null;
    if (!again.ok || fs.existsSync(DIGEST_PENDING)) {
      return `ediția de e-mail din ${left.day} e tot neterminată${sent ? ` (${sent.sent} trimise acum, ${sent.remaining} rămase)` : ''}; cea de azi așteaptă`;
    }
    if (sent?.sent) note(`${sent.sent} e-mailuri rămase din ${left.day}`);
  }
  const digest = await step('Alerte e-mail', 'node', ['scripts/straja-digest.mjs', '--send', ...(anunt ? [`--anunt=${anunt}`] : [])], { timeoutMs: 1_800_000 });
  const sent = sentOf(digest.tail);
  // Ce n-a plecat azi se reia mâine, din ediția păstrată de site; anunțul nu se repetă.
  if (anunt && sent?.sent > 0) fs.rmSync(ANUNT_FILE, { force: true });
  const pause = pausedUntil(digest.tail);
  if (sent) rec.numbers.emails = (rec.numbers.emails ?? 0) + sent.sent;
  if (pause) note(`alerte pe pauză până pe ${pause}`);
  else if (/Lista Senatului n-a fost citită azi/.test(digest.tail)) return NO_SENATE_LIST;
  else if (/Evidența e din/.test(digest.tail)) return 'alertele n-au plecat: evidența e-mailurilor e veche și cere o alegere (--anunt=<nume>, --tot sau --de-azi; vezi jurnalul)';
  else if (!digest.ok && sent) return `alerte oprite de serviciul de e-mail (${sent.stopped}): ${sent.sent} trimise, ${sent.remaining} rămase; se reiau la rularea următoare`;
  else if (!digest.ok) return 'alertele NU au plecat';
  else if (sent) note(`${rec.numbers.emails} e-mailuri`, null);
  return null;
}

// Ce pleacă pe e-mail după o publicare: linkurile duc la pagini abia publicate, deci fără publicare nu pleacă nimic. Ce n-a
// plecat după prima se reia după a doua. `problem` rămâne null când totul a plecat.
const mail = {
  results: { problem: 'rezultatele rapoartelor n-au plecat' },
  alerts: { problem: 'alertele NU au plecat' },
};
async function sendMails() {
  if (mail.results.problem) {
    const results = await step('Rezultatele rapoartelor', 'node', ['scripts/straja-reports.mjs', '--notify']);
    if (results.ok) mail.results.problem = null;
  }
  if (mail.alerts.problem) mail.alerts.problem = await sendDigest();
}

// Coada unui pas din verificarea prospețimii (scripts/check-fresh.mjs, lib/fresh.mjs): rezultatele învechite, apoi cele
// lipsă, cele mai riscante întâi. Dacă verificarea nu merge, pasul n-are ce coadă să ia: o spunem, nu trecem drept „nimic
// de făcut”.
function freshQueue(type, max) {
  const r = spawnSync('node', ['scripts/check-fresh.mjs', `--queue=${type}`, `--max=${max}`], { cwd: ROOT, encoding: 'utf8' });
  if (r.status === 0) return r.stdout.split('\n').filter(Boolean);
  log(`Coada „${type}” n-a putut fi calculată: ${(r.stderr || r.error?.message || '').trim().slice(-300)}`);
  fail(`coada „${type}” din verificarea prospețimii n-a putut fi calculată; pasul ei n-a rulat azi`);
  return [];
}

/** Rândul „Prospețime” în jurnal: câte rezultate derivate sunt învechite, pe tipuri. */
async function freshness(name) {
  const r = await step(name, 'node', ['scripts/check-fresh.mjs'], { timeoutMs: 300_000 });
  const line = r.tail.match(/Prospețime: ([^\n]*)/)?.[1];
  if (line) log(`Prospețime: ${line}`);
  const counts = r.tail.match(/✅ prospețime: (\{.*\})/);
  if (!counts) fail(`${name.toLowerCase()}: verificarea a eșuat, nu știm ce e învechit`);
  return counts ? JSON.parse(counts[1]) : null;
}

const readBills = () => JSON.parse(fs.readFileSync(path.join(DATA, 'senat-bills.json'), 'utf8'));
const readJsonOr = (file, fallback = null) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
};
const analysisPath = (slug) => path.join(DATA, 'analyses', `${slug}.json`);

/**
 * Proiectele care intră azi pe site fără „ce e bine și ce strică” sau cu ea învechită: cele în consultare și cele analizate
 * azi (check-fresh.mjs le dă deja în ordine, cu termenul cel mai apropiat întâi). Restul cozii e întreținere.
 */
function newWithoutLists() {
  const r = spawnSync('node', ['scripts/check-fresh.mjs', '--list=balance', '--json'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) {
    fail('proiectele fără „ce e bine și ce strică” n-au putut fi căutate înaintea primei publicări');
    return [];
  }
  const today = (slug) => new Date(readJson(analysisPath(slug))?.updatedAt ?? 0).toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' }) === day;
  const [{ missing, stale }] = JSON.parse(r.stdout);
  return [...missing, ...stale].filter((x) => x.until || today(x.slug)).map((x) => x.slug);
}

/** Titlul și rezumatul comune, comparate cu textul și cu ce spun toate modelele. Un eșec lasă textul de dinainte pe pagină. */
async function checkSummaries(name, option) {
  const r = await step(name, 'node', ['scripts/straja-rezumat.mjs', option]);
  if (!r.ok) fail(r.code === 3 ? 'verificarea rezumatelor așteaptă: Claude e la limita de utilizare' : 'verificarea rezumatelor a eșuat');
}

// Memoriile .docx care lipsesc sau sunt făcute din altă analiză (lib/fresh.mjs): se fac din date, fără modele. Proiectele de
// la Cameră n-au memoriu.
async function memos() {
  const file = (slug) => path.join(ROOT, 'public', 'docs', `Punct_de_vedere_${slug.toUpperCase()}.docx`);
  const without = readBills().map((b) => b.slug).filter((slug) => fs.existsSync(analysisPath(slug)) && !fs.existsSync(file(slug)));
  const docs = [...new Set([...without, ...freshQueue('docx', 500)])];
  if (docs.length) await step('Memorii .docx', 'node', ['scripts/straja-docx.mjs', ...docs]);
}

// Actele citate pe site care au pagină în biblioteca /acte (data/acte-links.json): fără el, trimiterile rămân text.
// Nu oprește nimic: la o eroare rămâne fișierul de dinainte.
async function acteLinks() {
  const links = await step('Legăturile spre acte', 'node', ['scripts/acte-links.mjs'], { timeoutMs: 600_000 });
  if (!links.ok) log('Legăturile spre acte: pasul a eșuat; rămâne fișierul de dinainte');
  return links.ok;
}

// Arhiva documentelor (scripts/straja-documente.mjs --arhiva): manifestul, R2 (destraja.ro/documente/…, înainte de build, ca
// linkurile din pagini să meargă) și NAS-ul. Nu oprește publicarea. Întoarce de ce n-a mers, sau null.
let docsAdded = 0;
async function archiveDocuments() {
  const r = await step('Documente: arhivă', 'node', ['scripts/straja-documente.mjs', '--arhiva'], { timeoutMs: 3_600_000 });
  const archived = lastJson(r.tail);
  docsAdded += archived?.added ?? 0;
  if (r.ok) return null;
  return archived?.nasError ? 'NAS-ul nu răspunde' : archived?.r2Error ? 'R2 nu primește fișierele' : archived?.nasBad?.length ? `${archived.nasBad.length} fișiere diferite pe NAS` : 'a eșuat';
}

/** Datele stricate, puse la loc din git (lib/publish-gate.mjs), cu un rând în e-mail pentru fiecare. */
function repair(when) {
  const keptIn = `.cache/date-respinse/${day}`;
  const { checked, replaced } = repairData(ROOT, { keepIn: path.join(ROOT, keptIn) });
  log(`Datele verificate ${when}: ${checked} fișiere, ${replaced.length} puse la loc`);
  for (const r of replaced) log(`  ⚠️ data/${r.file} (${r.slug}): ${r.why}; ${r.day ? `folosim varianta din ${r.day}` : 'lipsește azi'}`);
  if (replaced.length) fail(`date stricate ${when}, înlocuite cu cele publicate ultima oară: ${replaced.map((r) => r.slug).slice(0, 5).join(', ')}${replaced.length > 5 ? '…' : ''}`, { issues: repairIssues(replaced, keptIn) });
}

// Un build poate cădea și pe o înregistrare care trece de verificare. Pagina care l-a oprit spune al cui proiect e:
// fișierele lui se întorc la ce era publicat și build-ul se reia, de cel mult două ori. `site`: amprenta a ce a intrat în el.
// Memoria webpack stricată se șterge și build-ul se reia o dată (dropBrokenWebpackCache).
async function build() {
  const keptIn = `.cache/date-respinse/${day}`;
  let cleaned = false;
  for (let tries = 0; ; tries++) {
    const site = siteFingerprint(ROOT);
    const r = await step('Build', 'npx', ['next', 'build'], { env: { SKIP_BUILD_CHECKS: '1' } });
    if (!r.ok && !cleaned && dropBrokenWebpackCache(ROOT, r.tail)) {
      cleaned = true;
      tries--;
      log('Build-ul a căzut pe memoria webpack stricată (.next/cache/webpack); am șters-o și build-ul se reia');
      continue;
    }
    const slug = r.ok ? null : failedPageSlug(r.tail);
    const files = slug && tries < 2 ? restoreSlug(ROOT, slug, { keepIn: path.join(ROOT, keptIn) }) : [];
    if (!files.length) return { ok: r.ok, site };
    log(`Build-ul a căzut pe pagina ${slug}; ${files.join(', ')} se întorc la varianta publicată și build-ul se reia`);
    fail(`${billLabel(slug)}: publicat cu datele dinainte`, { why: 'Pagina lui cu datele de azi a oprit build-ul; eroarea e în jurnal.', next: `Fișierele de azi sunt în ${keptIn}.` });
  }
}

// O singură publicare odată: jobul rapoartelor (ops/reports.lock) sau una pornită de mână (npm run deploy ia același lacăt)
// scriu în același out/. Le lăsăm să termine, cel mult 30 de minute.
async function takeBuildLock() {
  for (let i = 0; i < 60; i++) {
    if (!lockHeld(REPORTS_LOCK) && takeLock(BUILD_LOCK)) return true;
    if (!i) log('Altă publicare e în lucru; aștept să termine');
    await sleep(30_000);
  }
  return false;
}

// Ora ultimei publicări reușite de azi, și a uneia dinaintea unei reporniri de mână, dacă de atunci nu s-a schimbat nimic.
let publishedAt = null;

/**
 * O publicare, cu aceleași porți de fiecare dată: nimeni altcineva nu publică, datele se citesc, codul e terminat, apoi
 * migrațiile, build-ul, verificarea SEO și Cloudflare. Întoarce null când site-ul e publicat, sau de ce nu e.
 */
async function publish(which) {
  if (!(await takeBuildLock())) return 'Altă publicare n-a terminat în 30 de minute.';
  try {
    repair(`înaintea publicării (${which})`);
    const last = readJson(LAST_PUBLISHED);
    if (last?.day === day && last.site === siteFingerprint(ROOT)) {
      log(`Publicarea (${which}): nimic schimbat de la cea dinainte`);
      if (!publishedAt) rec.published(true, (publishedAt = Date.parse(last.at)));
      return null;
    }
    const unfinished = unfinishedCode(ROOT);
    if (unfinished) return `Site-ul nu se publică cu lucru neterminat: ${unfinished}.`;
    if (!(await step('Migrații D1', 'npx', ['wrangler', 'd1', 'migrations', 'apply', 'lastraja', '--remote'])).ok) return 'Migrațiile D1 au eșuat; detaliile sunt în jurnal.';
    pruneOgCache();
    // Tipurile se verifică la commit; rularea zilnică nu schimbă codul (SKIP_BUILD_CHECKS, next.config.mjs).
    const built = await build();
    if (!built.ok) return 'Build-ul a eșuat; detaliile sunt în jurnal.';
    // Canonical, sitemap, linkuri moarte (scripts/check-seo.mjs): doar semnalează, nu oprește publicarea.
    if (!(await step('Verificare SEO', 'node', ['scripts/check-seo.mjs'], { timeoutMs: 300_000 })).ok) fail('verificarea SEO a găsit erori (node scripts/check-seo.mjs)');
    const deploy = await step('Publicare', 'npx', ['wrangler', 'deploy']);
    if (deploy.ok) {
      rec.published(true, (publishedAt = Date.now()));
      writeFileAtomic(LAST_PUBLISHED, JSON.stringify({ day, at: new Date(publishedAt), site: built.site }) + '\n');
      fs.rmSync(REPORTS_UNPUBLISHED, { force: true });
    }
    await releaseActe();
    return deploy.ok ? null : 'Publicarea pe Cloudflare (wrangler deploy) a eșuat; detaliile sunt în jurnal.';
  } catch (err) {
    return `${err.message}.`;
  } finally {
    fs.rmSync(BUILD_LOCK, { force: true });
  }
}

// Rândul din e-mail despre prima publicare, când n-a mers; a doua îi scrie urmarea.
let firstFailed = null;
/**
 * O publicare a zilei cu ce ține de ea. După prima pleacă alertele, iar datele se comit, ca HEAD să fie ce e pe site: dacă
 * pagina unui proiect oprește a doua, fișierele lui se întorc la ele (build). A doua e și plasa primei: publică tot și
 * trimite ce n-a plecat.
 */
async function publishAndTell(which) {
  if (args.has('--no-deploy')) return;
  if (fs.existsSync(PUBLISH_PAUSE)) {
    log(`⏸ Publicarea (${which}) e oprită (${path.relative(ROOT, PUBLISH_PAUSE)}): fără migrații, build, publicare, e-mailuri, commit și push`);
    if (!summary.includes('publicare oprită')) summary.push('publicare oprită');
    rec.paused();
    return;
  }
  const why = await publish(which);
  const first = which === 'prima';
  if (!why) {
    log(`Publicarea (${which}): site-ul are datele de la ${clock(publishedAt)}`);
    if (!summary.includes('publicat')) summary.push('publicat');
    if (firstFailed) firstFailed.next = `A doua publicare a dus totul pe site, la ${clock(publishedAt)}.`;
  } else if (first) {
    firstFailed = { title: 'prima publicare n-a mers', why, next: 'A doua, după restul pașilor, publică tot și trimite alertele.' };
    fail(firstFailed.title, { issues: [firstFailed] });
    notify(`Prima publicare n-a mers: ${why}`);
  } else if (publishedAt) {
    fail('a doua publicare n-a mers', { why, next: `Site-ul are datele de la ${clock(publishedAt)}; ce s-a făcut după ele apare mâine.` });
  } else {
    if (firstFailed) firstFailed.next = 'Nici a doua n-a mers.';
    fail('NEPUBLICAT', { why, next: 'Site-ul rămâne cu datele de ieri, fără e-mailuri azi; rularea de mâine publică din nou.' });
    rec.published(false);
  }
  if (!publishedAt) return;
  await sendMails();
  if (first) return saveData({ push: false });
  for (const { problem } of Object.values(mail)) if (problem) fail(problem);
}

/** Datele zilei în git: după prima publicare doar commit, la sfârșit și push, cu amândouă. */
async function saveData({ push }) {
  if (fs.existsSync(PUBLISH_PAUSE)) return;
  // Datele zilei merg doar pe main: de pe altă ramură, pull-ul ar muta-o peste main și push-ul n-ar duce nimic.
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  if (branch === 'main' && push) return commitAndPush();
  if (branch === 'main' ? (await commitData(`${day}, prima publicare`)) === 'ok' : !dirty()) return;
  if (!fs.existsSync(COMMIT_PENDING)) fs.writeFileSync(COMMIT_PENDING, day);
  if (push) fail(`datele au rămas necomise: depozitul e pe ramura „${branch}”, nu pe main`);
}

// Paginile actelor (destraja.ro/acte, serverul de pe VM-ul NAS-ului), după fiecare build: lista contestată din rapoartele
// cititorilor și versiunea serverului din build-ul acela, doar dacă s-a schimbat ceva. Pornit de .cache/acte-release
// (opțiunile lui release.mjs, de exemplu „--reports”); fără fișier pasul lipsește. Un eșec lasă pe VM versiunea veche.
async function releaseActe() {
  if (!fs.existsSync(ACTE_RELEASE)) return;
  const contested = await step('Acte: rapoarte contestate', 'node', ['scripts/acte-contested.mjs'], { timeoutMs: 300_000 });
  if (!contested.ok) fail('acte: lista contestată n-a fost reînnoită (rămâne cea de ieri)');
  const opts = fs.readFileSync(ACTE_RELEASE, 'utf8').split(/\s+/).filter((o) => /^--[a-z-]+$/.test(o));
  const release = await step('Acte: versiunea serverului', 'node', ['acte-server/tools/release.mjs', '--publish', '--if-changed', ...opts], { timeoutMs: 1_200_000 });
  if (!release.ok) fail('acte: versiunea nouă a serverului n-a trecut (rămâne cea veche)');
}

/** Înainte de orice sursă: modelele, datele rămase necomise, codul neterminat. */
async function prepare() {
  // Modelele analizelor: o retragere anunțată sau un model dispărut ajunge în rezumat și ca notificare pe Mac
  // (scripts/check-models.mjs), ca înlocuitorul să fie re-testat înainte. Câteva secunde; nu oprește rularea.
  const models = await step('Modele', 'node', ['scripts/check-models.mjs', '--notify'], { timeoutMs: 300_000 });
  for (const m of models.tail.matchAll(/⚠️\s+(.+)/g)) {
    summary.push(`modele: ${m[1].trim()}`);
    rec.todo({ title: 'Modelele analizelor', detail: m[1].trim() });
  }

  // Datele rămase necomise la o rulare trecută (1Password blocat) se comit întâi, cu ziua lor, ca să nu se amestece
  // cu cele de azi. Dacă nici acum nu merge, intră în commit-ul de la sfârșit.
  const left = fs.existsSync(COMMIT_PENDING) ? fs.readFileSync(COMMIT_PENDING, 'utf8').trim() : '';
  if (left && !fs.existsSync(PUBLISH_PAUSE) && git('rev-parse', '--abbrev-ref', 'HEAD') === 'main') {
    if ((await commitData(/^\d{4}-\d{2}-\d{2}$/.test(left) ? left : day)) === 'ok') {
      fs.rmSync(COMMIT_PENDING, { force: true });
      note(`datele din ${left} comise`);
    }
  }

  // Codul neterminat ar opri prima publicare, peste două ore: o spunem de acum, cât mai e timp de comis.
  const unfinished = args.has('--no-deploy') ? null : unfinishedCode(ROOT);
  if (unfinished) {
    log(`Publicarea de azi va fi oprită, dacă nu se schimbă nimic: ${unfinished}`);
    notify(`Azi nu se publică: ${unfinished}`);
  }
}

// ─── Partea întâi: sursele, analizele noi și listele lor ───────────────────────────────────────────────────────────

// Ce află partea întâi și folosesc publicarea și partea a doua.
const run = {
  // Lista Senatului a fost citită azi: fără ea nu pleacă alertele.
  senateList: false,
  chamberList: false,
  lawsRead: false,
  // Numerele noi ale Monitorului Oficial au fost citite de la Consiliul Legislativ; `gazetteTries`: orele încercărilor.
  gazette: false,
  gazetteTries: [],
  // Câte analize s-au refăcut azi (REDO_PER_DAY) și câte liste s-au făcut pentru proiectele noi (LISTS_PER_DAY).
  redone: 0,
  lists: 0,
};

async function readLaws(name) {
  // Prima citire a zilei aduce întâi copia bibliotecii de acte (câteva minute, doar când s-a schimbat): altfel legea
  // publicată ieri s-ar vedea abia mâine. Celelalte au câteva cereri către Consiliu pentru textele abia citite.
  const first = !run.lawsRead;
  const baseline = await step(name, 'node', ['scripts/straja-baseline.mjs', `--acts=${first ? 60 : 20}`, '--minutes=25', ...(first ? ['--sync'] : [])], { timeoutMs: first ? 4_500_000 : 2_100_000 });
  const based = baseline.tail.match(/✅ baseline: (\{.*\})/);
  run.lawsRead ||= baseline.ok;
  if (baseline.ok && based) {
    const b = JSON.parse(based[1]);
    log(`Textul în vigoare: ${b.written} proiecte refăcute din ${b.due} de văzut; acte: ${b.acts.arhiva} din bibliotecă, ${b.acts.consiliu} de la Consiliul Legislativ (${b.councilRequests} cereri), ${b.acts.notFound} negăsite`);
  }
}

async function redoWithoutLaw() {
  for (const slug of analysesWithoutLaw(DATA).slice(0, REDO_PER_DAY - run.redone)) {
    run.redone++;
    const r = await step(`Analiză refăcută cu legea în vigoare: ${billLabel(slug)}`, 'node', ['scripts/straja-council.mjs', '--stale', slug]);
    if (r.ok) continue;
    fail(`${billLabel(slug)}: analiza n-a fost refăcută cu legea în vigoare`, { why: r.code === 3 ? 'Un model e la limita de utilizare.' : 'Pasul a eșuat; detaliile sunt în jurnal.', next: 'Se reia mâine, prima.' });
    break;
  }
}

async function readLawsAgain(when) {
  if (run.lawsRead) return;
  await readLaws(`Textul în vigoare, din nou ${when}`);
  if (run.lawsRead) await redoWithoutLaw();
}

/**
 * Ordonanțele de urgență publicate de la ultima verificare (scripts/straja-oug.mjs --detect). Serverul Consiliului Legislativ
 * cade uneori ore întregi (25 decembrie 2026: OUG nr. 60/2026 a rămas fără text), deci o citire nereușită se reia după
 * prima publicare și înaintea celei de-a doua. Întoarce rezultatul pasului.
 */
async function newOrdinances(name) {
  run.gazetteTries.push(clock(Date.now()));
  const r = await step(name, 'node', ['scripts/straja-oug.mjs', '--detect'], { timeoutMs: 900_000 });
  const found = r.tail.match(/🆕 Ordonanțe noi: ([^·]+)·/)?.[1]?.trim();
  run.gazette = Boolean(found) && !/⚠️ {2}Monitorul Oficial: /.test(r.tail);
  // Și la o citire nereușită: ordonanțele se găsesc și în știrile Guvernului.
  if (found && found !== 'niciuna') note(`ordonanțe noi: ${found}`);
  return r;
}

// Problema din e-mail, aceeași și după încă o încercare; dispare când una reușește.
let gazetteIssue = null;
const gazetteNext = () =>
  run.gazetteTries.length < 3
    ? 'Se mai caută azi, înaintea celei de-a doua publicări.'
    : `Am încercat la ${run.gazetteTries.join(' · ')}. Se caută din nou la rularea următoare, de la ultimul număr citit. Până atunci, ordonanțele noi vin doar de pe prima pagină a monitoruloficial.ro și din biblioteca noastră.`;

/** Încă o încercare, dacă dimineață n-a mers, și analiza ordonanțelor care și-au primit textul. */
async function newOrdinancesAgain(when) {
  if (run.gazette) return;
  await newOrdinances(`Ordonanțe: cele noi, din nou ${when}`);
  if (gazetteIssue) gazetteIssue.next = gazetteNext();
  if (!run.gazette) return;
  const council = await step('Ordonanțe: analize noi, după Monitorul Oficial', 'node', ['scripts/straja-council.mjs', '--oug', '--new']);
  if (!council.ok) fail('analizele ordonanțelor noi au eșuat');
}

// Proiectele cu un document schimbat la care n-am apucat să refacem ce ținea de el: { slug: [fișierele] }.
const REDO_FROM_SOURCES = path.join(ROOT, '.cache', 'documente-de-refacut.json');

/** Ce s-a făcut dintr-un document cu alt conținut la sursă se reface pe loc (lib/redo.mjs). Întoarce proiectele refăcute. */
async function redoFromSources(changed) {
  const { done, analysed, waiting } = await redoChanged({
    changed,
    waiting: readJsonOr(REDO_FROM_SOURCES, {}),
    analysedAt: (slug) => readJson(analysisPath(slug))?.updatedAt ?? null,
    run: (name, argv) => step(name, 'node', argv),
  });
  fs.writeFileSync(REDO_FROM_SOURCES, `${JSON.stringify(waiting, null, 2)}\n`);
  // Memoriile .docx se fac din analiză.
  if (analysed) await memos();
  return done;
}

async function sources() {
  // Un fișier rămas stricat de ieri (un merge, o oprire bruscă) i-ar opri pe pașii care îl citesc.
  repair('la pornire');
  const before = readBills().length;

  // MinerU citește ~7 s pe pagină: o zi cu multe proiecte noi poate trece de o oră.
  // Pasul ia întâi lista de pe VM-ul destraja (citită acolo la 07:30 și la 12:30, lib/senat-vm.mjs); doar dacă nu e de
  // azi citește Mac-ul Senatul singur. De unde au venit datele scrie în data/senat-sursa.json.
  const syncStart = new Date().toISOString();
  let sync = await step('Senat', 'node', ['scripts/straja-sync.mjs'], { timeoutMs: 3 * 3_600_000 });
  // Căzut în primele minute pentru că rețeaua a dispărut chiar atunci: încă o dată, după ce revine.
  if (!sync.ok && sync.awakeSeconds < 300 && NET_DOWN.test(sync.tail) && (await waitForNetwork(10))) {
    sync = await step('Senat', 'node', ['scripts/straja-sync.mjs'], { timeoutMs: 3 * 3_600_000 });
  }
  run.senateList = sync.ok;
  // straja-sync.mjs salvează după fiecare proiect și lista în consultare înainte de recitiri: și oprit la limită lasă
  // proiectele noi în fișier, iar analizele și publicarea de mai jos le iau (25 noiembrie 2026: B660/2026 citit
  // dimineața și pierdut, pentru că fișierul se scria doar la sfârșit).
  const added = Math.max(0, readBills().length - before);
  rec.numbers.newBills = added;
  if (sync.ok) note(`${added} proiecte noi`, null);
  else fail(`sincronizarea a eșuat${added ? ` (${added} proiecte noi salvate înainte de oprire)` : ''}`);
  const source = readJsonOr(path.join(DATA, 'senat-sursa.json'));
  if (source && source.at >= syncStart) {
    log(sourceLine(source));
    note(sourceLine(source));
    // VM-ul trebuia să aducă lista de azi și n-a adus-o: o notificare separată, ca să nu treacă neobservat.
    if (source.from === 'mac' && source.vmConfigured) notify(`Senatul de pe VM n-a venit azi (${source.why}); l-a citit Mac-ul.`);
    // Lista de azi e bună, dar rularea VM-ului s-a oprit după ea (de obicei la recitiri): ce n-a recitit vine la 12:30.
    if (source.from === 'vm' && source.vm?.ok === false) {
      log(`VM-ul s-a oprit după listă: ${source.vm.error}`);
      notify(`Senatul pe VM: lista de azi e bună, dar rularea s-a oprit (${source.vm.error}).`);
    }
  }

  // Ordonanțele de urgență publicate de la ultima verificare (scripts/straja-oug.mjs): lista portalului pe ultimele
  // zile, prima pagină a Monitorului Oficial și notele de fundamentare de pe gov.ro, cu textul fiecărei ordonanțe noi.
  // Câteva cereri; analiza lor vine după analizele Senatului, în aceeași zi.
  const ougDetect = await newOrdinances('Ordonanțe: cele noi');
  if (!run.gazette) {
    const portal = portalOffRo();
    gazetteIssue = {
      title: 'ordonanțele noi n-au fost căutate în Monitorul Oficial',
      why: `Numerele noi de la Consiliul Legislativ n-au putut fi citite${/⚠️ {2}Monitorul Oficial: (.*)/.exec(ougDetect.tail)?.[1] === 'fetch failed' ? ' (serverul nu răspunde)' : ''}, iar ${portal ?? 'Portalul Legislativ, sursa de rezervă, n-a răspuns nici el'}.`,
      next: gazetteNext(),
    };
    // Cu portalul pornit, lista lui ține loc de numerele necitite: se reîncearcă, dar nu e o problemă.
    if (!ougDetect.ok) fail(gazetteIssue.title, { issues: [gazetteIssue], solved: [() => run.gazette] });
  }
  // Legea de aprobare a fiecărei ordonanțe cât e la Senat (straja-oug --senat): căutarea Senatului după proiectele de
  // aprobare înregistrate anul acesta (două cereri) și fișele celor care s-au mișcat, cel mult 10. Înainte de build, ca
  // pagina să spună azi unde e legea; ordinile de zi le aduce VM-ul.
  const ougSenat = await step('Ordonanțe: legea de aprobare la Senat', 'node', ['scripts/straja-oug.mjs', '--senat'], { timeoutMs: 600_000 });
  if (!ougSenat.ok) fail('legea de aprobare a ordonanțelor n-a fost căutată la Senat');

  // Tabelele de semnături din expunerile noi sau recitite: pagina fiecărui tabel în PDF și rândurile scrise de mână pe
  // care textul recunoscut nu le lămurește, citite de Gemini pe imagine (un apel pe pagină, din cota comună Mac + VM;
  // cel mult 20 pe zi, restul a doua zi, ca și cele din documentele citite abia după prima publicare). Fără model sau fără
  // cotă, rândurile rămân în cursiv, ca până acum.
  const signed = await step('Tabelele de semnături', 'node', ['scripts/straja-tabel-semnaturi.mjs', '--due', '--max=20']);
  if (!signed.ok) note('tabelele de semnături: eroare');

  // Textul în vigoare al articolelor pe care le modifică proiectele (straja-baseline → data/baseline), înaintea
  // analizelor: proiectele noi de la Senat, cele de la Cameră cu textul sau forma schimbată de ieri încoace, și cele cu
  // un articol schimbat între timp de altă lege. Din copia locală a bibliotecii; Consiliul Legislativ primește cel mult 60
  // de cereri, pentru actele pe care ea nu le are la zi. După 25 de minute nu mai începe alte proiecte, iar ce rămâne vine
  // mâine. Analizele îl folosesc din 19 noiembrie 2026 (COUNCIL_BASELINE=0 le-ar opri).
  // Până pe 22 decembrie 2026 venea de pe legislatie.just.ro, care de atunci refuză programele. Un pas căzut se reia
  // înaintea analizelor Camerei, înaintea primei publicări și după ea, iar analizele făcute fără lege se refac.
  await readLaws('Textul în vigoare');

  const missing = readBills().filter((b) => !fs.existsSync(analysisPath(b.slug)));
  // Cele trei modele rulează în paralel, fiecare cu limita lui de 30 de minute (straja-council.mjs).
  const analysed = new Map();
  for (const b of missing) analysed.set(b.slug, await step(`Analiză ${b.id}`, 'node', ['scripts/straja-council.mjs', b.slug]));
  const stillMissing = readBills().filter((b) => !fs.existsSync(analysisPath(b.slug)));
  if (stillMissing.length) {
    const res = (b) => analysed.get(b.slug) && { tail: analysed.get(b.slug).tail, slept: analysed.get(b.slug).sleptSeconds };
    fail(`${stillMissing.length} fără analiză`, {
      issues: stillMissing.map((b) => missingAnalysisIssue(b.id, res(b))),
      // Pe 23 decembrie 2026 opt analize făcute la 13:53 erau încă „lipsă” în e-mailul de la 18:00.
      solved: stillMissing.map((b) => () => fs.existsSync(analysisPath(b.slug))),
    });
  }
  // Întâi analizele făcute fără legea în vigoare, doar când legea se poate citi azi. Cele învechite vin după prima publicare; cu
  // totul, cel mult REDO_PER_DAY pe zi.
  if (run.lawsRead) await redoWithoutLaw();
  // Ordonanțele publicate în ultimele două săptămâni și încă neanalizate: toate, azi, înaintea recuperării celor vechi
  // (care vine după prima publicare). Ca la Cameră, un model la limită nu oprește analiza: pleacă cu celelalte două.
  const ougCouncil = await step('Ordonanțe: analize noi', 'node', ['scripts/straja-council.mjs', '--oug', '--new']);
  if (!ougCouncil.ok) fail('analizele ordonanțelor noi au eșuat');

  // Proiectele puse în consultare de ministere (MF, MEC, MS, MMAP, MMFTSS, ME; scripts/straja-guvern.mjs → data/guvern/index.json),
  // cât încă se pot trimite propuneri: paginile de transparență, o cerere la 3 secunde pe site, documentele o singură
  // dată (.cache/guvern). Apoi analiza celor deschise și neanalizate, de la termenul cel mai apropiat, cel mult 5 pe zi.
  // Nu oprește nimic: la o eroare rămân proiectele și analizele de ieri, iar ce n-a fost analizat vine mâine.
  const guvernFile = path.join(DATA, 'guvern', 'index.json');
  const guvernSlugs = () => readJsonOr(guvernFile)?.proiecte ?? [];
  const guvernBefore = new Set(guvernSlugs().map((p) => p.slug));
  const guvernStart = new Date().toISOString();
  const guvern = await step('Ministere: proiecte în consultare', 'node', ['scripts/straja-guvern.mjs'], { timeoutMs: 1_800_000 });
  if (!guvern.ok) summary.push('proiectele de la ministere: eroare, rămân cele de ieri');
  else {
    const fresh = guvernSlugs().filter((p) => p.deschis && !guvernBefore.has(p.slug)).length;
    if (fresh) summary.push(fresh === 1 ? 'un proiect nou în consultare la ministere' : `${fresh} proiecte noi în consultare la ministere`);
    const down = Object.values(readJsonOr(guvernFile)?.surse ?? {}).filter((s) => s.stare === 'eroare' && s.verificat >= guvernStart);
    if (down.length) summary.push(`ministere necitite azi: ${down.map((s) => s.institutie.replace(/^Ministerul /, '')).join(', ')}`);
    const guvernCouncil = await step('Ministere: analize', 'node', ['scripts/straja-council.mjs', '--guvern', '--max=5']);
    if (!guvernCouncil.ok) summary.push('analizele proiectelor de la ministere: eroare, rămân pentru mâine');
  }

  // La o cerere pe minut (cdep.ro, 5 noiembrie), legătura cu Camera are nevoie de 20–40 de minute: listele și fișele
  // proiectelor de la Senat ajunse acolo. Cu 15 minute era oprită înainte să termine (5 și 6 noiembrie).
  // Întâi, fără nicio fișă cerută de aici: copiile citite de VM de ieri încoace intră în date, iar recitirile
  // scadente azi (după ordinile de zi de ieri, termene și vârstă) pleacă spre el, ca să citească în timp ce pașii de
  // mai jos lucrează. Ce aduc ordinile de zi de azi pleacă la „Camera: proiecte”.
  if (fs.existsSync(AGENDA_VM)) await step('Camera: recitiri către VM', 'node', ['scripts/straja-cdep.mjs', '--max=0'], { timeoutMs: 600_000 });
  const camera = await step('Camera Deputaților', 'node', ['scripts/straja-camera.mjs'], { timeoutMs: 3_600_000 });
  if (!camera.ok) fail('legătura cu Camera Deputaților a eșuat');
  // Ordinile de zi ale comisiilor Camerei: două pagini cu ședințele, apoi PDF-urile noi și cele ale ședințelor de azi
  // (completările de ultim moment), cel mult 25, câte unul pe minut. Înaintea fișelor, care se recitesc după ele.
  const cdepAgenda = await step('Camera: ordinile de zi', 'node', ['scripts/straja-cdep-agenda.mjs', '--max=25', '--minute=30'], { timeoutMs: 2_700_000 });
  if (!cdepAgenda.ok) fail('ordinile de zi ale Camerei au rămas de ieri');
  // Ce s-a întâmplat în ședințele de până ieri: stenograma plenului (o cerere pentru calendarul stenogramelor, cel mult
  // o dată la 20 de ore, și una pentru fiecare zi nouă din el), voturile zilelor de plen fără stenogramă (o dată pe
  // zi) și paginile de documente ale comisiilor cu proiecte încă fără aviz sau raport (cel mult 8, fiecare cel mult o
  // dată la două zile). Fără nimic nou de căutat nu cere nimic.
  const cdepPlen = await step('Camera: ce s-a întâmplat în ședințe', 'node', ['scripts/straja-cdep-plen.mjs', '--max=12', '--minute=15'], { timeoutMs: 1_200_000 });
  if (!cdepPlen.ok) fail('rezultatele ședințelor Camerei au rămas de ieri');
  // Proiectele din anii trecuți încă în dezbatere (straja-cdep-vechi): listele anilor 2020–2025 cel mult o dată pe
  // săptămână, fișele doar când lipsesc sau când rândul lor din listă s-a schimbat, cel mult 10 pe zi. În celelalte
  // zile nu cere nimic de la cdep.ro. Analizele lor vin mai jos („Camera: analize”), în aceeași ordine ca anul curent.
  const cdepOld = await step('Camera: anii trecuți', 'node', ['scripts/straja-cdep-vechi.mjs', '--max=10'], { timeoutMs: 2_400_000 });
  if (!cdepOld.ok) fail('proiectele Camerei din anii trecuți au eșuat');
  // Lista Camerei și fișele noi sau schimbate (cel mult 40, câte una pe minut), apoi analiza câtorva proiecte: întâi
  // cele pe ordinea de zi, apoi cele cu raport, apoi cele mai noi. Fișele citite se scriu pe loc, deci o rulare oprită
  // nu pierde nimic; restul vine mâine.
  const cdep = await step('Camera: proiecte', 'node', ['scripts/straja-cdep.mjs', '--max=40'], { timeoutMs: 3_000_000 });
  await readLawsAgain('înaintea analizelor Camerei');
  run.chamberList = cdep.ok;
  if (!cdep.ok) fail('lista Camerei a eșuat');
  else {
    const cdepCouncil = await step('Camera: analize', 'node', ['scripts/straja-council.mjs', '--camera', '--due', '--max=8']);
    if (!cdepCouncil.ok) fail('analizele Camerei au eșuat');
  }
  // Voturile nominale din plen (Camera și Senat) pentru fișele noi sau schimbate: cel mult 15 cereri la cdep.ro, cu
  // pauza comună, și 30 de minute de cereri; ce rămâne se cere mâine.
  const votes = await step('Voturi', 'node', ['scripts/straja-votes.mjs', '--max=15', '--minutes=30'], { timeoutMs: 2_700_000 });
  if (!votes.ok) fail('voturile din plen au eșuat');

  const reports = await step('Rapoarte', 'node', ['scripts/straja-reports.mjs', '--defer-notify']);
  const triaged = reports.tail.match(/✅ (\{.*\}) · în așteptare: (\{.*\})/);
  if (!reports.ok) fail('rapoartele au eșuat');
  else if (triaged) {
    const done = JSON.parse(triaged[1]);
    const waiting = JSON.parse(triaged[2]);
    if (done.fixed) note(`${done.fixed} analize corectate`);
    // Până la publicare, rezultatul nu pleacă pe e-mail nici de la jobul rapoartelor, dacă rularea se oprește aici.
    if (done.fixed || done.rejected) fs.writeFileSync(REPORTS_UNPUBLISHED, day);
    if (waiting.review) {
      summary.push(`${waiting.review} rapoarte de decis de tine`);
      rec.todo(reportsTodo(waiting.review));
    }
  }

  await readLawsAgain('înaintea primei publicări');

  // Listele proiectelor noi și textul articolelor pomenite în ele, după tot ce le poate schimba analiza; restul cozii vine
  // după prima publicare.
  const newLists = newWithoutLists().slice(0, LISTS_PER_DAY);
  await checkSummaries('Rezumate verificate: cele noi', '--noi');
  if (newLists.length) {
    const balance = await step('Ce e bine și ce strică: proiectele noi', 'node', ['scripts/straja-balance.mjs', '--force', `--max=${LISTS_PER_DAY}`, ...newLists]);
    if (!balance.ok) fail('„ce e bine și ce strică” a eșuat la proiectele noi');
    run.lists = newLists.length;
    const cited = await step('Textul articolelor pomenite: proiectele noi', 'node', ['scripts/straja-citari.mjs', ...newLists], { timeoutMs: 1_200_000 });
    if (!cited.ok) log('Textul articolelor pomenite: proiectele noi îl primesc la a doua publicare');
  }
  await memos();

  if (fs.existsSync(AGENDA_VM)) {
    // Dosarul se înlocuiește doar după ce arhiva a venit întreagă și s-a dezarhivat.
    const jump = fs.readFileSync(AGENDA_VM, 'utf8').trim();
    const fetchAgenda = [
      `ssh -o BatchMode=yes -o ConnectTimeout=20 -i ~/.ssh/destraja_vm -J ${jump} destraja@192.168.153.10 'tar -czf - -C agenda-data senat' > .cache/agenda.tgz`,
      'rm -rf .cache/agenda-new && mkdir .cache/agenda-new && tar -xzf .cache/agenda.tgz -C .cache/agenda-new',
      'rm -rf data/agenda/senat && mv .cache/agenda-new/senat data/agenda/senat',
    ].join(' && ');
    const agenda = await step('Agendele Senatului', 'sh', ['-c', fetchAgenda], { timeoutMs: 120_000 });
    if (!agenda.ok) fail('agendele Senatului au rămas de ieri');
  }

  // PDF-urile aduse azi, ca paginile proiectelor noi să aibă și copia noastră. Dacă nu merge, se reia înaintea celei de-a
  // doua publicări.
  await archiveDocuments();
  await acteLinks();

  // Din exportul bibliotecii, adus chiar acum de acteLinks(): publicarea legilor în care s-au transformat proiectele
  // noastre și cifrele de pe /monitorul-oficial. Codul 1 și când biblioteca are Monitorul mai vechi de 3 zile lucrătoare.
  const mo = await step('Monitorul Oficial', 'node', ['scripts/straja-mo.mjs'], { timeoutMs: 600_000 });
  if (!mo.ok) fail('cifrele din Monitorul Oficial sunt în urmă', gazetteBehind(mo.tail));

  // Tot din export, fără cereri: ce proiecte ale ministerelor au apărut în Monitor (pagina nu mai cere propuneri la ele) și
  // starea ordonanțelor (respinse, abrogate), ca pagina de azi să o spună, nu cea de mâine.
  const drafts = await step('Ministere: proiectele publicate', 'node', ['scripts/straja-guvern.mjs', '--publicate'], { timeoutMs: 600_000 });
  if (!drafts.ok) fail('proiectele ministerelor apărute în Monitor n-au fost căutate');
  const ougList = await step('Ordonanțe: lista din bibliotecă', 'node', ['scripts/straja-oug.mjs', '--catalog'], { timeoutMs: 600_000 });
  const ougState = await step('Ordonanțe: starea din bibliotecă', 'node', ['scripts/straja-oug.mjs', '--status', '--max=0'], { timeoutMs: 600_000 });
  if (!ougList.ok || !ougState.ok) fail('lista sau starea ordonanțelor a rămas de ieri');
}

// ─── Partea a doua: întreținerea, care ține ore ────────────────────────────────────────────────────────────────────

async function upkeep() {
  await newOrdinancesAgain('după prima publicare');

  // Textele documentelor noi ale proiectelor recitite, ieșite din consultare (straja-sync --texte): pasul „Senat” le aduce
  // fișele și PDF-urile, iar MinerU (~7 s pe pagină) le citește aici, cu bugetul lui: după 45 de minute de lucru nu mai
  // începe alt proiect, iar ce rămâne vine mâine, primul. Pe 9 decembrie 2026 a ținut 57 de minute. Limita pasului lasă
  // loc și pentru cel mai lung document început la sfârșit, cu MinerU repornit (55 de pagini: cel mult 64 de minute).
  // Textele proiectelor în consultare se citesc chiar în pasul „Senat”.
  const senatTexts = await step('Senat: documentele noi', 'node', ['scripts/straja-sync.mjs', '--texte', '--minute=45'], { timeoutMs: 120 * 60_000 });
  const textStats = senatTexts.tail.match(/✅ texte: (\{.*\})/);
  if (textStats) {
    const t = JSON.parse(textStats[1]);
    if (t.due) log(`Senat, documentele noi: ${t.done - t.failed} proiecte citite din ${t.due}${t.left ? `, ${t.left} rămase pentru mâine` : ''}`);
    if (t.left) note(`documentele noi de la Senat: ${t.left} proiecte rămase pentru mâine`);
  }
  if (!senatTexts.ok) note('documentele noi de la Senat: eroare, rămân pentru mâine');

  // Legea textelor abia citite și a formelor noi de la Cameră, ca analizele și listele de mai jos s-o aibă. Dacă pasul
  // a căzut dimineață, e ultima încercare de azi, cu analizele care o așteptau.
  await readLaws('Textul în vigoare: textele noi');
  if (run.lawsRead) await redoWithoutLaw();
  else fail('textul în vigoare al legilor n-a fost actualizat, după toate încercările de azi', { next: 'Se reia mâine; analizele făcute azi fără legea în vigoare se refac primele.' });

  // Ce e învechit față de textele și legile de azi, înaintea pașilor care fac rezultatele: fiecare își ia coada de aici.
  // Pe 24 noiembrie 2026 analizele au fost refăcute, iar „ce e bine și ce strică” și scorurile pe forme au rămas vechi.
  const fresh = await freshness('Prospețime');
  if (fresh) {
    const stale = Object.entries(fresh).filter(([, c]) => c.stale > 0);
    if (stale.length) note(`învechite: ${stale.map(([t, c]) => `${t} ${c.stale}`).join(', ')}`, staleLine(fresh));
    if (fresh.balance?.open) note(`${fresh.balance.open} proiecte în consultare publicate fără „ce e bine și ce strică”`);
    if (fresh.analysis?.noLaw) note(`${fresh.analysis.noLaw} analize fără legea pe care o modifică proiectul, deși titlul o numește`);
  }

  // Analizele al căror text sau text în vigoare s-a schimbat de atunci (o lege modificată între timp), cele mai riscante
  // întâi: ce a rămas din REDO_PER_DAY, publicate doar cu toate trei modelele; până atunci pagina spune că se actualizează.
  const staleAnalyses =
    run.redone < REDO_PER_DAY
      ? await step('Analize învechite', 'node', ['scripts/straja-council.mjs', '--stale', `--max=${REDO_PER_DAY - run.redone}`], { waiting: fresh?.analysis?.stale })
      : { ok: true };
  if (!staleAnalyses.ok) fail(staleAnalyses.code === 3 && !staleAnalyses.timedOut ? 'reanalizele așteaptă: un model e la limita de utilizare' : 'reanalizele analizelor învechite au eșuat');

  if (run.chamberList) {
    // O formă nouă pe fișă (de exemplu cea adoptată de Senat): analiza ei, comparația cu forma dinainte și analiza
    // principală mutată pe ea; apoi câte unul din proiectele încă necomparate.
    const forms = await step('Camera: forme noi', 'node', ['scripts/straja-council.mjs', '--versions', '--max=5']);
    // Codul 3: Claude, care face comparația, e la limita de utilizare (QUOTA_EXIT în straja-council.mjs).
    if (!forms.ok) fail(forms.code === 3 && !forms.timedOut ? 'comparațiile formelor așteaptă: Claude e la limita de utilizare' : 'comparațiile formelor au eșuat');
    // Formele și comparațiile învechite (altă analiză principală, alt text, altă lege în vigoare, altă metodă): cel mult
    // 3 proiecte pe zi, cele mai riscante întâi; o formă refăcută se publică doar cu toate trei modelele.
    if (freshQueue('versions', 1).length) {
      const refresh = await step('Camera: forme învechite', 'node', ['scripts/straja-council.mjs', '--versions', '--refresh', '--max=3']);
      if (!refresh.ok) fail(refresh.code === 3 && !refresh.timedOut ? 'formele învechite așteaptă: un model e la limita de utilizare' : 'formele învechite au eșuat');
    }
    // Amendamentele legate de schimbări care s-au refăcut între timp: întâi ele (cel mult 10), apoi coada obișnuită.
    const staleAmendments = freshQueue('amendments', 10);
    if (staleAmendments.length) await step('Camera: amendamente învechite', 'node', ['scripts/straja-amendments.mjs', ...staleAmendments]);
    // Amendamentele din rapoartele comisiilor, cu autorii lor; doar proiectele cu raport sau comparație nouă ajung la model.
    const amendments = await step('Camera: amendamente', 'node', ['scripts/straja-amendments.mjs', '--max=30']);
    if (!amendments.ok) fail('amendamentele Camerei au eșuat');
  }

  const ces = await step('Avize CES', 'node', ['scripts/straja-ces.mjs']);
  if (!ces.ok) fail('rezumatul avizelor CES a eșuat');
  // Ce spun instituțiile (Guvernul, comisia, Consiliul Legislativ, Consiliul Fiscal) la proiectele de pe ordinea de zi
  // și cu raport, și la cele urmărite la Senat (--senat: avizul Consiliului Legislativ, lipsă la aproape toate până pe 22
  // decembrie 2026): documentele deja citite stau în .cache/avize, deci la model ajung doar cele noi. Cererile la cdep.ro
  // au pauza comună. Proiectele neverificate și cele schimbate sunt luate primele; după 40 de minute nu mai începe
  // altele, iar ce rămâne e în față mâine.
  const avize = await step('Avize', 'node', ['scripts/straja-avize.mjs', '--senat', '--max=40', '--minute=40', '--yield-to=nimic']);
  if (!avize.ok) fail('avizele instituțiilor au eșuat');
  // Avizele comisiilor Camerei (rândurile „primire aviz de la:”): PDF-urile din HTML-ul fișelor citite mai sus, cel mult
  // 25 noi pe zi, în pauza comună a cdep.ro (o cerere pe minut), întâi la proiectele în dezbatere; verdictul îl citește
  // codul, fără model. Ce rămâne vine a doua zi; cele deja citite doar se rescriu, fără cereri.
  const committeeAvize = await step('Avize comisii', 'node', ['scripts/straja-avize.mjs', '--comisii', '--max=25', '--minute=30', '--yield-to=nimic']);
  if (!committeeAvize.ok) fail('avizele comisiilor au eșuat');

  // Ce e bine și ce strică, restul cozii din verificarea prospețimii, după analizele și formele refăcute mai sus: proiectele
  // fără listă, apoi listele învechite (alt text, alt scor, altă lege în vigoare, altă schemă), cele mai riscante întâi;
  // --force, ca pasul să refacă exact coada.
  const balanceQueue = freshQueue('balance', LISTS_PER_DAY - run.lists);
  if (balanceQueue.length) {
    const balance = await step('Ce e bine și ce strică', 'node', ['scripts/straja-balance.mjs', '--force', `--max=${LISTS_PER_DAY}`, ...balanceQueue], {
      waiting: fresh?.balance && fresh.balance.stale + fresh.balance.missing,
    });
    if (!balance.ok) fail('„ce e bine și ce strică” a eșuat');
  }

  if (fs.existsSync(PAIRWISE_ON) && !args.has('--skip-pairwise')) {
    // Comparația pe perechi: proiectele noi și cele reanalizate, fiecare față de cele 12 repere (24 de cereri la modelul deschis, prin
    // System One). Dacă serviciul nu răspunde, pasul iese liniștit cu pozițiile de ieri, deci nu oprește nimic. Planul gratuit
    // lasă cam 15 cereri pe minut, deci un proiect ține un minut și jumătate; pe 25 decembrie 2026, limita de 20 de minute
    // oprise pasul după 16 proiecte din 40.
    const pairwise = await step('Comparația pe perechi', 'node', ['scripts/straja-pairwise.mjs', '--max=30']);
    const placed = pairwise.tail.match(/✅ pairwise: (\{.*\})/);
    if (placed) {
      const r = JSON.parse(placed[1]);
      log(`Comparația pe perechi: ${r.placed ?? 0} plasate, ${r.left ?? 0} rămase${r.down ? `, serviciul n-a răspuns (${r.down})` : ''}`);
      if (/alt model/.test(r.down || '')) fail(`comparația pe perechi: ${r.down}`);
    } else if (!pairwise.ok) log('Comparația pe perechi: pasul n-a mers; rămân pozițiile de ieri');
  }

  if (!args.has('--skip-news')) {
    // În fiecare zi, articolele din indexul de știri (VM-ul de căutare, cele 103 feed-uri ale celor 72 de publicații,
    // la 30 de minute), citite de ChatGPT: un minut în loc de o oră și jumătate. Căutarea pe web cu cele trei modele,
    // pentru publicațiile fără feed, rulează lunea (mai jos).
    const newsIndex = await step('Presă din index', 'node', ['scripts/straja-news.mjs', '--index']);
    if (!newsIndex.ok) fail('presa din index a eșuat');
    const stuck = newsIndex.tail.match(/⚠️ indexul de știri: (.*)/);
    if (stuck) fail(`indexul de știri: ${stuck[1]}`);
  }

  // Căutarea pe web cu cele trei modele, lunea: ține cât îi trebuie (pe 9 noiembrie a trecut de 90 de minute). Fiecare
  // proiect se salvează pe loc, deci o oprire nu pierde ce s-a terminat.
  if (monday && !args.has('--skip-news')) {
    const news = await step('Presă de pe web', 'node', ['scripts/straja-news.mjs', '--max-age=20']);
    if (!news.ok) fail('presa de pe web a eșuat');
  }

  if (!args.has('--skip-news')) {
    // Poziția articolelor noi față de proiect, cu cele două modele locale; fără ele pasul doar anunță. Fără limită de timp:
    // pasul salvează fiecare răspuns pe loc. Cel mult 60 de articole pe zi (cam o oră), cele mai noi întâi: pe 14
    // decembrie 2026 un val de 636 a ținut publicarea pe loc șase ore. Restul vine a doua zi. Alertele de azi au plecat
    // deja, cu pozițiile de ieri.
    const stance = await step('Poziția presei', 'node', ['scripts/straja-stance.mjs', '--max=60']);
    if (!stance.ok) fail('clasificarea presei a eșuat');
    else {
      const left = Number(stance.tail.match(/✅ clasificare: .*"postponed":(\d+)/)?.[1] ?? 0);
      if (left) note(`${left} articole de presă de clasificat a doua zi`);
      const swapped = stance.tail.match(/răspunde alt model, [^\s,]+, în loc de [^\s)]+/);
      if (swapped) fail(`poziția presei: ${swapped[0]}`);
    }
  }

  if (!args.has('--skip-positions')) {
    // Trei modele cu căutare web pe proiect, ca la presă; --due sare peste proiectele verificate de curând.
    const positions = await step('Poziții', 'node', ['scripts/straja-positions.mjs', '--due']);
    const found = positions.tail.match(/✅ poziții: (\{.*\})/);
    if (!positions.ok) fail('pozițiile organizațiilor au eșuat');
    else if (found) {
      const { bills, added, pending } = JSON.parse(found[1]);
      if (added) note(`${added} ${added === 1 ? 'poziție nouă' : 'poziții noi'} ale organizațiilor`);
      log(`Poziții: ${bills} proiecte verificate, ${added} poziții noi, ${pending} neverificate de văzut`);
    }
  }

  if (!args.has('--skip-news')) {
    // Ce s-a mai întâmplat: inițiatorii intrați sau ieșiți (din fișele Senatului) și schimbările anunțate în articolele
    // noi, citite de GPT; cel mult 20 de apeluri pe zi, restul a doua zi.
    const istoric = await step('Ce s-a mai întâmplat', 'node', ['scripts/straja-istoric.mjs', '--max=20']);
    if (!istoric.ok && istoric.code === 3 && !istoric.timedOut) note('„ce s-a mai întâmplat” amânat pe mâine (fără rețea)');
    else if (!istoric.ok) fail('„ce s-a mai întâmplat” a eșuat');
  }

  if (!args.has('--skip-mps')) {
    // Fișele deputaților trec prin pauza de un minut a cdep.ro: în fiecare zi cei noi și cel mult 15 fișe mai vechi de
    // 3 săptămâni, nu toate lunea (991 de inițiatori nu mai încap în 30 de minute; pe 2 și 9 noiembrie, oprit la 51 și 65).
    const mps = await step('Parlamentari', 'node', ['scripts/straja-mps.mjs', '--max-age=21', '--cdep-max=15'], { timeoutMs: 1_800_000 });
    if (!mps.ok) fail('contactele parlamentarilor au eșuat');
  }

  // Ordonanțele vechi, de la cea mai nouă spre cea mai veche: întâi legile în care s-au încorporat (câte o cerere la
  // biblioteca noastră, cel mult 600), apoi textul și nota pentru următoarele BACKFILL_PER_DAY (scripts/lib/oug.mjs) și
  // analiza lor. La limita unui model recuperarea se oprește (cod 3), ca să nu consume cota celorlalte pe analize cu un
  // model lipsă; analizele noi de mâine dimineață au loc.
  if (!args.has('--skip-oug-backfill')) {
    const ougStatus = await step('Ordonanțe: legile în care s-au încorporat', 'node', ['scripts/straja-oug.mjs', '--status', '--max=600'], { timeoutMs: 1_200_000 });
    if (!ougStatus.ok) fail('starea ordonanțelor încorporate a rămas de ieri');
    const ougTexts = await step('Ordonanțe: textele de recuperat', 'node', ['scripts/straja-oug.mjs', '--texts'], { timeoutMs: 900_000 });
    if (!ougTexts.ok) fail('textele ordonanțelor de recuperat n-au venit');
    const ougBackfill = await step('Ordonanțe: recuperare', 'node', ['scripts/straja-council.mjs', '--oug', '--backfill']);
    if (!ougBackfill.ok) fail(ougBackfill.code === 3 && !ougBackfill.timedOut ? 'recuperarea ordonanțelor așteaptă: un model e la limita de utilizare' : 'recuperarea ordonanțelor a eșuat');
  }

  await checkSummaries('Rezumate verificate', `--max=${SUMMARIES_PER_DAY}`);

  // Textul articolelor pomenite pe paginile proiectelor (data/citari): după analize, avize, amendamente și „Ce e bine și
  // ce strică”, din care vin trimiterile. Răspunsurile de la destraja.ro/acte stau 7 zile în cache.
  const citari = await step('Textul articolelor pomenite', 'node', ['scripts/straja-citari.mjs', '--minute=35'], { timeoutMs: 2_700_000 });
  if (!citari.ok) fail('textul articolelor pomenite a eșuat');

  if (!args.has('--skip-trimiteri')) {
    // Verificare deterministă zilnică (0 tokene LLM): linter proiecte, conflicte concurente,
    // coadă de triaj PDF (.cache/trimiteri/trimiteri-daily-queue.md) și data/trimiteri.json.
    const trimiteri = await step('Trimiteri și conflicte legislative', 'node', ['scripts/straja-trimiteri-daily.mjs'], { timeoutMs: 2_400_000 });
    const tr = trimiteri.tail.match(/✅ trimiteri: (\{.*\})/);
    if (!trimiteri.ok) fail('verificarea trimiterilor legislative a eșuat');
    else if (/⚠️ trimiteri: (.*)/.test(trimiteri.tail)) fail(`trimiteri: ${trimiteri.tail.match(/⚠️ trimiteri: (.*)/)[1]}`);
    else if (tr) {
      const t = JSON.parse(tr[1]);
      if (t.new_conflicts) note(`${t.new_conflicts} conflicte noi de verificat pe PDF`);
      if (t.new_bills) note(`${t.new_bills} semnalări noi în proiecte`);
      log(
        `Trimiteri: ${t.bills} semnalări proiecte (${t.unverified_bills} de triat, ${t.new_bills} noi azi), ${t.conflicts} conflicte (${t.unverified_conflicts} de triat, ${t.new_conflicts} noi azi)`,
      );
    }
  }

  if (!args.has('--skip-trimiteri')) {
    // Conflictele noi dintre proiecte, verificate de Gemini pe paginile PDF-urilor oficiale (cel mult 10 pe zi, ca să nu
    // ia din cota consiliului); cele confirmate apar pe /trimiteri. Un eșec nu oprește ziua: cazurile rămân în coadă.
    const ver = await step('Conflicte noi verificate pe PDF', 'node', ['scripts/trimiteri/verify-conflicts.mjs', '--max=10']);
    const v = ver.tail.match(/✅ conflicte verificate: (\{.*\})/);
    if (v) {
      const r = JSON.parse(v[1]);
      if (r.tp) note(`${r.tp} conflicte noi confirmate pe PDF`);
      log(`Conflicte verificate pe PDF: ${r.checked} (${r.tp} confirmate, ${r.fp} infirmate, ${r.unclear} nesigure, ${r.errors} erori, ${r.left} rămase)`);
    } else if (!ver.ok) log('Conflicte verificate pe PDF: pasul a eșuat; cazurile rămân în coadă');

    // La fel, semnalările noi din proiecte (lege abrogată modificată, număr nou deja folosit, prevedere care nu există).
    const bv = await step('Semnalări noi din proiecte verificate pe PDF', 'node', ['scripts/trimiteri/verify-bill-findings.mjs', '--max=10']);
    const bm = bv.tail.match(/✅ semnalări verificate: (\{.*\})/);
    if (bm) {
      const r = JSON.parse(bm[1]);
      if (r.tp) note(`${r.tp} greșeli noi din proiecte confirmate pe PDF`);
      if (r.human) {
        summary.push(`${r.human} semnalări din proiecte de verificat de mână (în ${HAND_STATE})`);
        rec.todo(handTodo(readJsonOr(path.join(ROOT, HAND_STATE), {}), day, HAND_STATE));
      }
      log(`Semnalări din proiecte verificate pe PDF: ${r.checked} (${r.tp} confirmate, ${r.fp} infirmate, ${r.unclear} nesigure, ${r.human} de verificat de mână, ${r.errors} erori, ${r.left} rămase)`);
    } else if (!bv.ok) log('Semnalări din proiecte verificate pe PDF: pasul a eșuat; cazurile rămân în coadă');

    // Proiectele puse în consultare de ministere, cu aceleași reguli. Greșelile confirmate apar doar în raportul zilei, pe
    // nume; site-ul nu le arată, iar registrul (.cache/trimiteri/ministere-registru.json) nu ajunge pe GitHub.
    const pm = await step('Trimiterile din proiectele ministerelor', 'node', ['scripts/trimiteri/verify-ministere.mjs', '--max=10']);
    const mm = pm.tail.match(/✅ proiectele ministerelor: (\{.*\})/);
    if (mm) {
      const r = JSON.parse(mm[1]);
      const found = ministryTodo(readJsonOr(path.join(ROOT, MINISTRY_CASES), {}), day, MINISTRY_CASES);
      if (found) {
        summary.push(`${found.title[0].toLowerCase()}${found.title.slice(1)} (${found.lines.map((l) => l.label).join(', ')})`);
        rec.todo(found);
      }
      log(`Proiectele ministerelor: ${r.proiecte} citite, ${r.semnalari} semnalări (${r.noi} noi: ${r.tp} confirmate, ${r.fp} infirmate, ${r.nesigure} nesigure, ${r.erori} erori)`);
    } else if (!pm.ok) log('Trimiterile din proiectele ministerelor: pasul a eșuat; registrul rămâne cel de ieri');

    // Textul corectat pentru fiecare greșeală, citit și de un al doilea model. Paginile cazurilor arată ce a fost confirmat,
    // corecturi sigure și variante (data/trimiteri-corecturi.json). Se citesc doar corecturile noi sau schimbate, cel mult 30 pe zi.
    const kw = await step('Corecturile pentru trimiteri', 'node', ['scripts/trimiteri/corecturi.mjs', '--scrie']);
    if (kw.ok) await step('Citirea corecturilor', 'node', ['scripts/trimiteri/citire-corecturi.mjs', '--max=2']);
    else log('Corecturile pentru trimiteri: pasul a eșuat; registrul rămâne cel de ieri');

    // Pagina s-a construit ultima oară după cazurile de azi: ce n-a trecut verificările nu apare. Rezumatul zilei și
    // notificarea le numesc; e-mailul, care pleacă doar când e o problemă, le arată la „De făcut de tine”.
    const left = readJsonOr(path.join(ROOT, HELD_CASES), {});
    for (const h of left.held ?? []) log(`Oprit de pe /trimiteri: ${h.id} (${h.place}): ${h.why.join('; ')}`);
    for (const item of heldTodos(left, HELD_CASES)) {
      summary.push(`${item.title[0].toLowerCase()}${item.title.slice(1)} (${item.lines.map((l) => l.label).join(', ')})`);
      rec.todo(item);
    }
  }

  // Jurnalul complet de pe /noutati: câte un rând în română pentru fiecare schimbare nouă din cod (Gemini).
  const journal = await step('Jurnalul complet', 'node', ['scripts/straja-jurnal.mjs']);
  if (!journal.ok) fail('jurnalul complet de pe /noutati a rămas de ieri');

  await memos();

  // Fișele Camerei citite între timp de VM (scripts/vm/cdep-vm.mjs), din anul curent și din anii trecuți: HTML-ul vine
  // prin ssh și tar, ca agendele, și îl citim aici cu același parser; nicio fișă cerută de la cdep.ro. Dacă VM-ul nu
  // răspunde, vin mâine.
  if (fs.existsSync(AGENDA_VM)) {
    const vmNow = await step('Camera: fișele de pe VM, anul curent', 'node', ['scripts/straja-cdep.mjs', '--max=0'], { timeoutMs: 600_000 });
    if (!vmNow.ok) fail('fișele Camerei de pe VM au rămas acolo');
    const vmSheets = await step('Camera: fișele de pe VM, anii trecuți', 'node', ['scripts/straja-cdep-vechi.mjs', '--doar-vm'], { timeoutMs: 600_000 });
    if (!vmSheets.ok && vmNow.ok) fail('fișele Camerei de pe VM au rămas acolo');
  }

  // Copiile documentelor parlamentare (scripts/straja-documente.mjs), încă o dată, după toți pașii care descarcă PDF-uri și după cei ai
  // Camerei, ca cererile la cdep.ro să nu se calce cu ale lor. Întâi sursele: o cincime pe zi din documentele proiectelor
  // în dezbatere (fiecare o dată pe săptămână), cel mult 30 de cereri la cdep.ro; un document schimbat își păstrează
  // originalul la adresa lui, iar ce s-a făcut din conținutul vechi se reface pe loc (redoFromSources). Apoi arhiva.
  // Niciunul nu oprește publicarea.
  const docCheck = await step('Documente: surse', 'node', ['scripts/straja-documente.mjs', '--verifica', '--cdep-max=30', '--minute=40'], { timeoutMs: 50 * 60_000 });
  const checked = lastJson(docCheck.tail);
  const redone = await redoFromSources(checked?.changed ?? []);
  for (const line of sourceNotes(checked?.changed, redone)) note(line);
  if (!docCheck.ok) fail('verificarea documentelor la sursă a eșuat');
  const notArchived = await archiveDocuments();
  if (docsAdded) note(`${docsAdded} documente noi în arhivă`);
  if (notArchived) fail(`arhiva documentelor: ${notArchived}`);

  await newOrdinancesAgain('înaintea celei de-a doua publicări');

  // Ce rămâne învechit la a doua publicare: site-ul le arată cu nota „din analiza anterioară, se actualizează” (src/lib/fresh.ts).
  await freshness('Prospețime la publicare');

  await acteLinks();
}

async function main() {
  if (args.has('--test-alert')) {
    const answer = await tellSite({ phase: 'test' });
    console.log(answer?.ok ? `Mesajul de probă a plecat la ${answer.to}` : 'Mesajul de probă n-a plecat');
    process.exitCode = answer?.ok ? 0 : 1;
    return;
  }
  if (!takeLock(LOCK)) {
    log(`Altă actualizare rulează deja (pid ${fs.readFileSync(LOCK, 'utf8')}); ies.`);
    return;
  }
  locked = true;
  keepAwake();
  watchSleep();
  // Jobul rapoartelor scrie și el în data/ și poate fi la jumătatea unei publicări; îl lăsăm să termine (cel mult 30 de minute).
  for (let i = 0; i < 60 && lockHeld(REPORTS_LOCK); i++) await sleep(30_000);
  try {
    log(`=== Actualizarea din ${day} ===`);
    if (!(await waitForNetwork())) fail('rețeaua n-a răspuns la pornire');
    await announceStart();
    // O eroare neașteptată într-o parte nu le oprește pe celelalte: ce s-a strâns până la ea se publică și se comite.
    for (const part of [prepare, sources, () => publishAndTell('prima'), upkeep, () => publishAndTell('a doua'), () => saveData({ push: true })]) {
      await part().catch((err) => {
        log(`✗ Oprit: ${err.stack}`);
        fail(`oprit: ${err.message}`);
      });
    }
  } finally {
    fs.rmSync(LOCK, { force: true });
    locked = false;
    log(`=== Gata: ${summary.join(', ')} ===`);
    notify(summary.join(', ') || 'fără schimbări');
    if (beats) await tellSite({ phase: 'end', summary: summary.filter((t) => !solvedLater.get(t)?.()).join(', '), problems: problems.filter((t) => !solvedLater.get(t)?.()), facts: rec.facts({ end: Date.now() }) });
  }
}

main();
