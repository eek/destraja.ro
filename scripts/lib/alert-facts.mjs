// Ce știm despre un proiect, pentru cardul lui din ediția de alerte (scripts/straja-digest.mjs, email/alert-bill.mjs):
// scorurile celor trei modele și cât sunt de acord, „ce e bine și ce strică”, avizele negative din cronologia Senatului,
// greșelile din text confirmate pe PDF (data/trimiteri.json), drumul prin Camera Deputaților și când a mai fost proiectul
// într-o ediție; apoi ce alege ediția din ele: ordinea, cardurile, termenele amintite pe fiecare nivel, corecturile.
// Funcțiile primesc datele deja citite; doar sentFromHistory citește istoria din git.
//
// Regulile sunt cele de pe site, ca e-mailul să spună același lucru ca pagina proiectului: pragurile de risc din
// src/lib/risk.ts, acordul modelelor din src/lib/stats.ts, verdictul balanței din src/components/bills/BalanceBlock.tsx.
import { spawnSync } from 'node:child_process';

export const MODEL_NAMES = { agy: 'Gemini', claude: 'Claude', codex: 'ChatGPT' };

/** Ca levelFromScore din src/lib/risk.ts. */
export const levelFromScore = (s) => (s >= 6.8 ? 'red' : s >= 3.8 ? 'yellow' : 'green');

/** Scorurile modelelor care au răspuns, în ordinea de pe site. */
export function modelsOf(council = {}) {
  return Object.entries(MODEL_NAMES).flatMap(([key, name]) => {
    const v = council[key];
    if (v?.status !== 'ok' || typeof v.riskScore !== 'number') return [];
    return [{ key, name, score: v.riskScore, level: v.riskLevel ?? levelFromScore(v.riskScore) }];
  });
}

/** Cât de aproape sunt scorurile: aceleași praguri ca agreement() din src/lib/stats.ts. */
export function agreementOf(models) {
  if (models.length < 2) return { spread: 0, tone: 'single', label: models.length ? 'un singur model' : null };
  const scores = models.map((m) => m.score);
  const spread = Math.max(...scores) - Math.min(...scores);
  if (spread <= 1.5) return { spread, tone: 'strong', label: 'modelele sunt de acord' };
  if (spread <= 3) return { spread, tone: 'partial', label: 'acord parțial' };
  return { spread, tone: 'split', label: 'modelele nu sunt de acord' };
}

const sum = (w) => w.reduce((a, b) => a + b, 0);

/**
 * „Ce e bine și ce strică”, cât încape pe card: greutățile punctelor, verdictul, problema cea mai gravă și ce ar scoate
 * reparația. O listă învechită (`stale`) nu apare deloc: pe card n-are loc nota „din analiza anterioară”.
 */
export function balanceOf(balance, level, stale = false) {
  if (!balance || stale) return null;
  const good = balance.good.map((x) => x.weight);
  const bad = balance.bad.map((x) => x.weight);
  const fix = balance.fix ?? null;
  let verdict;
  if (!bad.length) verdict = 'N-am găsit probleme';
  else if (fix) verdict = good.length && fix.removes.length <= 2 ? 'Bună, stricată de o parte' : 'Reparabilă';
  else if (level !== 'red') verdict = sum(good) >= sum(bad) ? 'Mai mult bună' : 'Cu probleme';
  else verdict = good.length ? 'Probleme serioase, dar și părți bune' : 'Doar probleme găsite';
  return { good, bad, removes: fix?.removes ?? [], verdict, worst: balance.bad[0]?.text ?? null };
}

const DIACRITICS = { ş: 'ș', Ş: 'Ș', ţ: 'ț', Ţ: 'Ț' };
const fixDiacritics = (s) => s.replace(/[şŞţŢ]/g, (c) => DIACRITICS[c]);
// Instituțiile cu nume lung, pe scurt; celelalte rămân cum le scrie Senatul.
const SHORT_NAMES = { 'Consiliul Economic și Social': 'CES' };

/** „15-12-2026” → „2026-12-15”. */
export const isoFromRo = (d) => {
  const m = /^(\d{2})[-.](\d{2})[-.](\d{4})/.exec(d ?? '');
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

/**
 * Avizele negative din cronologia Senatului („primire aviz de la Consiliul Legislativ - cu nr. 993/03.12.2026 (negativ)”).
 * Cele favorabile nu apar pe card: nu schimbă ce faci cu proiectul.
 */
export function negativeOpinions(timeline = []) {
  const out = [];
  for (const t of timeline) {
    const m = /primire (?:aviz|punct de vedere|opinie)\S* de la (.+?) - cu nr\.[^()]*\(negativ\)/i.exec(t.action);
    if (!m) continue;
    const name = fixDiacritics(m[1].trim());
    if (out.some((o) => o.name === name)) continue;
    out.push({ name, short: SHORT_NAMES[name] ?? name, date: isoFromRo(t.date) });
  }
  return out;
}

/** „cdep/plx-715-2026” sau „/legi/b673-2026” → „PL-x 715/2026”, „B673/2026”. */
export function pathLabel(p) {
  const senat = /^\/legi\/b(\d+)-(\d{4})$/.exec(p);
  if (senat) return `B${senat[1]}/${senat[2]}`;
  const camera = /^\/camera\/([a-z]+)-(\d+)-(\d{4})$/.exec(p);
  if (camera) return `${{ plx: 'PL-x', pl: 'PL', bp: 'BP', pla: 'PLA' }[camera[1]] ?? camera[1].toUpperCase()} ${camera[2]}/${camera[3]}`;
  return p;
}

/**
 * Greșelile confirmate pe PDF în textul proiectului (data/trimiteri.json, verified_rows): fraza de pe site
 * (billHeadline din src/lib/trimiteri-shared.ts) și proiectele care schimbă aceeași prevedere.
 */
export function trimiteriOf(data, pagePath, headline) {
  const rows = data?.verified_rows ?? {};
  const errors = (rows.bills ?? []).filter((r) => r.bp === pagePath).map((r) => headline(r));
  const overlaps = [];
  for (const c of rows.conflicts ?? []) {
    if (!c.bills.some((b) => b.bill_path === pagePath)) continue;
    for (const b of c.bills) if (b.bill_path !== pagePath && !overlaps.includes(b.bill_path)) overlaps.push(b.bill_path);
  }
  return { errors: [...new Set(errors)], overlaps: overlaps.map((p) => ({ path: p, label: pathLabel(p) })) };
}

/**
 * Proiectul a trecut întâi prin Camera Deputaților: votul Camerei, înainte de înregistrarea la Senat, din fișa Camerei
 * (data/camera/<slug>.json, straja-camera.mjs). Ca chamberFirst din src/lib/cross-chamber.ts.
 */
export function routeOf(camera, senateOn) {
  if (!camera?.fisa?.timeline || !senateOn) return null;
  const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  for (const t of camera.fisa.timeline) {
    if (/senat/i.test(t.camera ?? '')) continue;
    const vote = /\b(adoptat|respins)/.exec(fold(t.actiune))?.[1];
    const on = isoFromRo(t.data);
    if (vote && on && on <= senateOn) return { vote, date: on, decides: /senat/i.test(camera.cameraDecizionala ?? '') ? 'senat' : 'camera' };
  }
  return null;
}

/** Ziua înregistrării la Senat, din cronologie (AAAA-LL-ZZ). */
export const senateRegistered = (timeline = []) => isoFromRo((timeline.find((t) => /înregistrat la senat/i.test(t.action)) ?? timeline[0])?.date);

// --- fraza de sub titlu ----------------------------------------------------------------------------

/** Cât de lungă e fraza de sub titlul cardului: un rând și ceva pe desktop, trei-patru pe telefon. */
export const SUMMARY_MAX = 180;

const stems = (s) =>
  new Set(
    (s ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .match(/[a-z0-9]+/g)
      ?.filter((w) => w.length >= 4)
      .map((w) => w.slice(0, 5)) ?? [],
  );

/** Fraza spune aproape doar ce spune titlul: cel puțin 70% din cuvintele ei (rădăcinile) sunt și în titlu. */
export function rewordsTitle(text, title) {
  const words = [...stems(text)];
  const inTitle = stems(title);
  return words.length > 0 && words.filter((w) => inTitle.has(w)).length / words.length >= 0.7;
}

// Abrevieri după care punctul nu încheie fraza („art. 5”, „lit. A”, „H.G. Nr.”).
const ABBREV = /(?:(?:^|[\s(])(?:art|alin|lit|pct|nr|ex|etc|cca|aprox|mil|mld|dl|dna|prof|ord|cf|vs)|(?:^|[\s(.])[A-ZĂÂÎȘȚ])$/i;

/** Frazele unui text: se încheie la punct, semn de întrebare sau exclamare urmat de o frază nouă. */
export function sentences(text) {
  const s = (text ?? '').trim();
  const out = [];
  let start = 0;
  const re = /[.!?]["”»)]*(?=\s+["„«(]?[A-ZĂÂÎȘȚŞŢ0-9])/g;
  for (let m; (m = re.exec(s)); ) {
    if (s[m.index] === '.' && ABBREV.test(s.slice(0, m.index))) continue;
    out.push(s.slice(start, m.index + m[0].length).trim());
    start = m.index + m[0].length;
  }
  if (s.slice(start).trim()) out.push(s.slice(start).trim());
  return out;
}

// O primă frază mai scurtă de atât e de obicei doar verdictul („Este o lege utilă.”, „Propunerea întărește protecția
// locuinței.”), iar ce e de reproșat vine în a doua („Totuși, …”): o luăm și pe ea, tăiată la nevoie.
const VERDICT_ONLY = 80;

/** Începutul unui text: prima frază, plus următoarea când prima e doar un verdict scurt. */
export function lead(text) {
  const [first = '', second] = sentences(text);
  return first.length < VERDICT_ONLY && second ? `${first} ${second}` : first;
}

// Cuvinte cu care o frază tăiată n-ar trebui să se termine: „…și…”, „…de…”.
const DANGLING = /\s+(?:și|sau|iar|dar|însă|ci|de|la|în|pe|cu|din|prin|pentru|fără|spre|după|până|despre|către|a|al|ale|ai|o|un|una|unei|unui|că|ca|care|ce|cel|cea|nu|mai|să|se|își|le|li|lui|plus|(?:art|alin|lit|pct|nr)\.?|\d+)$/i;
// Unde se poate tăia o frază fără să rupi o idee: la „;”, „:”, o liniuță sau o virgulă urmată de o propoziție nouă
// („, iar …”, „, dar …”). Nu la orice virgulă: „cere ca, în locuințe, …” s-ar rupe la mijloc.
const CLAUSE = /[;:]\s|\s[–-]\s|,\s(?=(?:iar|dar|însă|ci|deși|fiindcă|deoarece|pentru că|ceea ce|astfel|inclusiv|fără|nu|ori|sau)\s)/g;

/**
 * Taie un text la `max` caractere, cu „…”: la sfârșitul unei propoziții dacă rămâne cel puțin 60% din el, altfel la un
 * cuvânt, fără să lase la coadă „și”, „de” sau un număr.
 */
export function shorten(text, max = SUMMARY_MAX) {
  if (!text || text.length <= max) return text;
  const head = text.slice(0, max);
  let clause = -1;
  for (const m of head.matchAll(CLAUSE)) if (m.index >= max * 0.6) clause = m.index;
  let cut = clause > 0 ? head.slice(0, clause) : head.replace(/\s+\S*$/, '');
  for (let prev; prev !== cut; ) {
    prev = cut;
    cut = cut.replace(/[\s,;:–-]+$/, '').replace(DANGLING, '');
  }
  return `${cut}…`;
}

/**
 * O frază scurtă sub titlul cardului: rezumatul pe înțeles al consensului (citizenOneLiner) dacă există și spune mai mult
 * decât titlul, altfel prima frază din summaryTlDr (cu următoarea, dacă prima e doar un verdict scurt); cel mult
 * SUMMARY_MAX caractere. Restul e pe pagina proiectului.
 * @param {{ plainTitle?: string, citizenOneLiner?: string | null, summaryTlDr?: string }} c
 */
export function summaryLine(c) {
  const own = c.citizenOneLiner?.trim();
  const text = own && !rewordsTitle(own, c.plainTitle) ? own : lead(c.summaryTlDr);
  return shorten(text) || null;
}

// --- ce intră în ediție și în ce ordine --------------------------------------------------------------

const RISK_RANK = { red: 0, yellow: 1, green: 2 };

/** Riscul cel mai mare întâi, apoi termenul cel mai apropiat, apoi scorul. */
export const byRiskThenDays = (a, b) => RISK_RANK[a.level] - RISK_RANK[b.level] || a.days - b.days || b.score - a.score;
/** Proiectele noi: riscul cel mai mare întâi, apoi scorul. */
export const byRiskThenScore = (a, b) => RISK_RANK[a.level] - RISK_RANK[b.level] || b.score - a.score;

// Câte carduri întregi, pe lângă cele cu risc ridicat; o ediție cu cel mult SMALL_EDITION proiecte le are pe toate întregi.
const CLOSING_CARDS = 3;
const NEW_CARDS = 5;
const SMALL_EDITION = 4;

/**
 * Proiectele care stau pe un rând, nu pe card: riscul redus și, de la al patrulea termen sau al șaselea proiect nou,
 * riscul moderat. Riscul ridicat are mereu card. Listele vin ordonate (byRiskThenDays, byRiskThenScore).
 */
export function rowsFor(closing, newBills) {
  if (closing.length + newBills.length <= SMALL_EDITION) return new Set();
  const rows = (list, cards) => list.filter((b, i) => b.level === 'green' || (b.level === 'yellow' && i >= cards));
  return new Set([...rows(closing, CLOSING_CARDS), ...rows(newBills, NEW_CARDS)].map((b) => b.id));
}

/**
 * Proiectele al căror termen a fost amintit deja pe un nivel. `reminded` e lista nivelului „tot”, care cuprinde orice
 * ediție; celelalte două o au pe a lor, ca un proiect arătat doar în ediția „tot” să poată însoți mai târziu una de la ele
 * (21 decembrie 2026: B654 și B660, risc ridicat, erau notate ca amintite tuturor, dar plecase doar ediția „tot”).
 */
export const remindedOn = (state, level) => (level === 'all' ? state.reminded : state.remindedLevels?.[level]) ?? [];

/** Listele de mai sus după o ediție: `shown` spune ce termene a arătat fiecare nivel. Rămân doar proiectele deschise. */
export function remindedAfter(state, shown, isOpen) {
  const on = (level) => [...new Set([...remindedOn(state, level), ...(shown[level] ?? [])])].filter(isOpen);
  return { reminded: on('all'), remindedLevels: { yellow: on('yellow'), red: on('red') } };
}

/** Ziua articolului: cea citită de pe pagină sau, dacă lipsește, cea din adresă (agerpres.ro/comunicate/2026/11/27/…). */
export const articleDay = (a) => a.publishedAt ?? /\/(20\d\d)\/(\d\d)\/(\d\d)\//.exec(a.url)?.slice(1).join('-') ?? null;

/** Corecturile noi ale unui proiect, într-o singură notă. */
export function correctionOf(bill, corrections) {
  return {
    bill,
    ids: corrections.map((c) => c.reportId),
    // Notele scrise de mână spun singure ce s-a schimbat. Fără notă, corectura vine din straja-reports.mjs, care o scrie
    // doar când toate cele trei modele au confirmat greșeala cu citate găsite în textul oficial.
    notes: corrections.filter((c) => c.note).map((c) => c.note),
    confirmed: [...new Set(corrections.filter((c) => !c.note).map((c) => c.target))],
    // Pornește singură o ediție doar dacă s-a corectat concluzia comună și încă se poate trimite o opinie.
    news: bill.days >= 0 && corrections.some((c) => c.target === 'consensus'),
  };
}

const SECTIONS = { consensus: 'concluzia comună', agy: 'analiza Gemini', claude: 'analiza Claude', codex: 'analiza ChatGPT' };

/** Frazele despre o corectură, după numărul proiectului. */
export function correctionLines({ notes, confirmed }) {
  const sections = confirmed.map((t) => SECTIONS[t]).join(', ').replace(/, ([^,]*)$/, ' și $1');
  return [
    ...notes,
    ...(sections ? [`Am corectat ${sections}, după o semnalare confirmată de toate cele trei modele cu citate din textul oficial.`] : []),
  ].map((t) => t.charAt(0).toUpperCase() + t.slice(1));
}

// --- edițiile de până acum ----------------------------------------------------------------------

const STATE_PATH = 'data/digests/state.json';
const gitRun = (root, args) => {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
};

/**
 * Când a intrat fiecare proiect într-o ediție, din stările de dinainte de `day` (cea mai veche prima): un proiect apare în
 * `bills` din ziua în care a plecat ca proiect nou, cu nivelul de risc de atunci. Prima stare e doar punctul de plecare:
 * ce era deja în ea nu are o zi cunoscută.
 * @param {{ day: string, bills: Record<string, string> }[]} states
 * @returns {Record<string, { day: string, level: string }>}
 */
export function sentFromStates(states, day) {
  const sent = {};
  let known = null;
  for (const s of states) {
    if (!s?.day || s.day >= day || !s.bills) continue;
    if (known) for (const [id, level] of Object.entries(s.bills)) if (!known.has(id) && !sent[id]) sent[id] = { day: s.day, level };
    known = new Set([...(known ?? []), ...Object.keys(s.bills)]);
  }
  return sent;
}

/**
 * Pentru evidențele de dinainte de câmpul `sent` (18 decembrie 2026): stările din git ale data/digests/state.json (actualizarea
 * zilnică le salvează în fiecare zi), plus `current`, starea citită acum. Fără git, nimic: cardul nu spune atunci când a
 * mai fost proiectul în alerte.
 */
export function sentFromHistory(root, day, current = null, { max = 60, run = gitRun } = {}) {
  const log = run(root, ['log', `-n${max}`, '--format=%H', '--', STATE_PATH]);
  const states = [];
  for (const hash of (log ?? '').split('\n').filter(Boolean).reverse()) {
    const raw = run(root, ['show', `${hash}:${STATE_PATH}`]);
    try {
      if (raw) states.push(JSON.parse(raw));
    } catch {
      // O stare stricată într-un commit vechi nu oprește ediția.
    }
  }
  if (current) states.push(current);
  return sentFromStates(states, day);
}
