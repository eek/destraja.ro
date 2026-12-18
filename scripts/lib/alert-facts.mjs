// Ce știm despre un proiect, pentru cardul lui din ediția de alerte (scripts/straja-digest.mjs, email/alert-bill.mjs):
// scorurile celor trei modele și cât sunt de acord, „ce e bine și ce strică”, avizele negative din cronologia Senatului,
// greșelile din text confirmate pe PDF (data/trimiteri.json), drumul prin Camera Deputaților și când a mai fost proiectul
// într-o ediție. Funcțiile primesc datele deja citite; doar sentFromHistory citește istoria din git.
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
  else verdict = good.length ? 'Rea în ansamblu' : 'Rea în întregime';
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
