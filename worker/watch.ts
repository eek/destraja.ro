// Supravegherea actualizării zilnice. scripts/straja-daily.mjs anunță aici când pornește, la fiecare pas și când termină
// (POST /api/run, cu DIGEST_TOKEN), iar cronul de 15 minute se uită, în zilele lucrătoare, dacă rularea zilei a pornit
// și dacă a terminat. Când ceva nu e în regulă pleacă un e-mail la contact@destraja.ro, o singură dată pentru fiecare
// fel de problemă a zilei: n-a pornit, nu s-a terminat, a terminat cu pași eșuați. E-mailul îl desenează
// email/run-report.mjs, din faptele rulării (scripts/lib/run-facts.mjs) sau, fără ele, din rezumat.
//
// Corpul: { day: "AAAA-LL-ZZ", phase: "start" | "step" | "end" | "test", step?, summary?, problems?: string[], facts? }.
// „step” vine la începutul fiecărui pas, cu faptele de până atunci (pasul în lucru, bara zilei); „end” cu toate.
// „test” trimite doar un mesaj de probă și spune dacă a plecat.

import { REPLY_TO } from '../email/layout.mjs';
import { runEmail } from '../email/run-report.mjs';
import { json, logError, secretEquals } from './http';
import { MailError, sendMail } from './mail';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
// Faptele unei zile lungi (bara zilei, ce e de făcut, ce n-a mers) au câțiva KB; limita lasă loc de zece ori pe atât.
const MAX_BODY = 64_000;
const MAX_FACTS = 48_000;
// Ora României, în minute de la miezul nopții. Rularea pornește la 09:30 și ține 3–5 ore (lunea mai mult, cu presa de pe web).
const MISSING_AFTER = 11 * 60 + 30;
const UNFINISHED_AFTER = 18 * 60;
// După atâtea zile la rând fără rulare nu mai scriem: Mac-ul e oprit cu bună știință (concediu).
const MISSING_STREAK = 3;
const KEEP_DAYS = 90;

type Kind = 'missing' | 'unfinished' | 'failed';
type Run = { day: string; started_at: string | null; finished_at: string | null; summary: string | null; problems: string | null; facts: string | null; alerted: string };

/** Ziua, ziua săptămânii și minutul zilei în România. */
function bucharest(now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, weekend: parts.weekday === 'Sat' || parts.weekday === 'Sun', minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

function problemsOf(run: Run | null): string[] {
  try {
    const list = JSON.parse(run?.problems ?? '[]');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Faptele rulării, ca JSON de păstrat: doar versiunea cunoscută și doar cât încap. */
function factsJson(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object' || (raw as { v?: unknown }).v !== 1) return null;
  const text = JSON.stringify(raw);
  return text.length <= MAX_FACTS ? text : null;
}

/** Rapoartele care așteaptă decizia ta acum, cu proiectele lor: cele decise între timp nu mai apar în e-mail. */
async function reviewReports(env: Env) {
  try {
    const { results } = await env.DB.prepare("SELECT bill_id, COUNT(*) AS n FROM reports WHERE status = 'review' GROUP BY bill_id ORDER BY MIN(created_at)").all<{ bill_id: string; n: number }>();
    return { count: results.reduce((sum, r) => sum + r.n, 0), bills: results.slice(0, 6).map((r) => r.bill_id) };
  } catch (err) {
    logError('run_reports_failed', err);
    return undefined;
  }
}

async function sendAlert(env: Env, kind: Kind | 'test', day: string, run: Run | null, note = '') {
  const live = run?.facts && kind !== 'test' && kind !== 'missing' ? { reports: await reviewReports(env) } : undefined;
  const email = runEmail({ kind, day, facts: run?.facts, summary: run?.summary, problems: problemsOf(run), startedAt: run?.started_at, note, live });
  await sendMail(env, { to: REPLY_TO, ...email, headers: { 'Auto-Submitted': 'auto-generated' } });
}

/** Trimite alerta și o notează pe rândul zilei; dacă e-mailul nu pleacă, cronul încearcă din nou peste 15 minute. */
async function alertOnce(env: Env, kind: Kind, day: string, run: Run | null, note = '') {
  try {
    await sendAlert(env, kind, day, run, note);
  } catch (err) {
    logError('run_alert_failed', err);
    return false;
  }
  await env.DB.prepare("INSERT INTO runs (day, alerted) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET alerted = trim(alerted || ' ' || excluded.alerted)").bind(day, kind).run();
  console.log(JSON.stringify({ event: 'run_alert', day, kind }));
  return true;
}

const readRun = (env: Env, day: string) => env.DB.prepare('SELECT day, started_at, finished_at, summary, problems, facts, alerted FROM runs WHERE day = ?').bind(day).first<Run>();

export async function handleRun(request: Request, env: Env) {
  const auth = request.headers.get('authorization') ?? '';
  if (!env.DIGEST_TOKEN || !auth.startsWith('Bearer ') || !(await secretEquals(auth.slice(7), env.DIGEST_TOKEN))) return json({ error: 'auth' }, 401);
  const length = Number(request.headers.get('content-length'));
  if (!length || length > MAX_BODY) return json({ error: 'size' }, 413);
  let data: { day?: unknown; phase?: unknown; summary?: unknown; problems?: unknown; facts?: unknown };
  try {
    data = await request.json();
  } catch {
    return json({ error: 'json' }, 400);
  }
  const day = typeof data.day === 'string' && DAY.test(data.day) ? data.day : null;
  if (!day) return json({ error: 'day' }, 400);
  const nowIso = new Date().toISOString();

  if (data.phase === 'test') {
    try {
      await sendAlert(env, 'test', day, null);
    } catch (err) {
      logError('run_alert_failed', err);
      return json({ ok: false, error: err instanceof MailError ? err.code : 'mail' }, 502);
    }
    return json({ ok: true, to: REPLY_TO });
  }
  if (data.phase === 'start') {
    // O a doua rulare în aceeași zi o ia de la capăt: ce a anunțat prima nu mai contează.
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO runs (day, started_at) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET started_at = excluded.started_at, finished_at = NULL, summary = NULL, problems = NULL, facts = NULL, alerted = ''",
      ).bind(day, nowIso),
      env.DB.prepare('DELETE FROM runs WHERE day < ?').bind(new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10)),
    ]);
    return json({ ok: true });
  }
  if (data.phase === 'step') {
    // Doar cât rularea nu s-a terminat: un semnal întârziat nu acoperă faptele de la sfârșit. Dacă semnalul de pornire
    // s-a pierdut, primul pas ține locul lui.
    await env.DB.prepare(
      'INSERT INTO runs (day, started_at, facts) VALUES (?, ?, ?) ON CONFLICT(day) DO UPDATE SET started_at = COALESCE(runs.started_at, excluded.started_at), facts = COALESCE(excluded.facts, runs.facts) WHERE runs.finished_at IS NULL',
    )
      .bind(day, nowIso, factsJson(data.facts))
      .run();
    return json({ ok: true });
  }
  if (data.phase === 'end') {
    const summary = typeof data.summary === 'string' ? data.summary.slice(0, 2000) : '';
    const problems = Array.isArray(data.problems) ? data.problems.filter((x): x is string => typeof x === 'string').slice(0, 40).map((x) => x.slice(0, 400)) : [];
    await env.DB.prepare(
      'INSERT INTO runs (day, started_at, finished_at, summary, problems, facts) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(day) DO UPDATE SET finished_at = excluded.finished_at, summary = excluded.summary, problems = excluded.problems, facts = excluded.facts',
    )
      .bind(day, nowIso, nowIso, summary, JSON.stringify(problems), factsJson(data.facts))
      .run();
    const alerted = problems.length ? await alertOnce(env, 'failed', day, await readRun(env, day)) : false;
    return json({ ok: true, problems: problems.length, alerted });
  }
  return json({ error: 'phase' }, 400);
}

/** Cronul: rularea de azi lipsește, n-a terminat sau a terminat cu probleme despre care e-mailul n-a plecat încă. */
export async function watchRun(env: Env, now = new Date()) {
  const { day, weekend, minutes } = bucharest(now);
  if (weekend || minutes < MISSING_AFTER) return;
  const run = await readRun(env, day);
  const kind: Kind | null = !run?.started_at ? 'missing' : !run.finished_at ? (minutes >= UNFINISHED_AFTER ? 'unfinished' : null) : problemsOf(run).length ? 'failed' : null;
  if (!kind || (run?.alerted ?? '').split(' ').includes(kind)) return;
  if (kind !== 'missing') return void (await alertOnce(env, kind, day, run));

  // Câte zile la rând a lipsit rularea până azi (rândurile fără pornire de după ultima rulare pornită).
  const streak = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM runs WHERE started_at IS NULL AND day < ? AND day > COALESCE((SELECT MAX(day) FROM runs WHERE started_at IS NOT NULL), '')",
  )
    .bind(day)
    .first<{ n: number }>();
  const before = streak?.n ?? 0;
  if (before >= MISSING_STREAK) {
    await env.DB.prepare("INSERT INTO runs (day, alerted) VALUES (?, 'missing') ON CONFLICT(day) DO UPDATE SET alerted = trim(alerted || ' missing')").bind(day).run();
    return;
  }
  const note = before === MISSING_STREAK - 1 ? `E a ${MISSING_STREAK}-a zi la rând fără rulare; nu mai scriu despre asta până la următoarea rulare.` : '';
  await alertOnce(env, 'missing', day, run, note);
}
