// Faptele rulării zilnice, pentru e-mailul de supraveghere (worker/watch.ts, desenat de email/run-report.mjs).
//
// scripts/straja-daily.mjs le adună pe drum cu runRecorder(): pașii (fiecare pe culoarul lui din bara zilei), somnul
// Mac-ului, așteptarea rețelei, ce e de făcut de mână (cu locul unde se face), ce n-a mers (cu ce urmează) și
// mărunțișurile. Le trimite site-ului la fiecare pas (phase "step", ca e-mailul „nu s-a terminat” să spună unde a rămas)
// și la sfârșit, alături de rezumatul vechi (summary, problems), pe care un Worker sau un rând vechi îl citesc ca înainte.
//
// Forma (v: 1). Timpii din `now`, `timeline` și `publishedAt` sunt secunde de la `start`.
//   { v: 1, start: ISO, end?: ISO,
//     now?: { step, lane, at },              cât rulează: pasul în lucru, culoarul lui și când a pornit
//     published?: true | false | null,       null: azi nu se publică (pauză, --no-deploy); lipsește cât rulează
//     publishedAt?, republishedAt?,          prima publicare reușită și, când sunt două, ultima
//     paused?,
//     numbers: { newBills?, emails? },
//     todo: [{ key?, title, detail?, href?, cta?, lines?: [{ label, href?, text, note? }] }],   href doar spre destraja.ro
//     issues: [{ title, why?, next? }],
//     queues?: [{ step, done, left }],       pașii cu o coadă: cât au făcut azi și cât a rămas
//     timeline: { lanes: [eticheta…], segs: [[culoar, de la, până la]…], sleeps: [[de la, până la]…],
//                 waits: [[de la, până la]…], longest: [{ name, s, slept }] },
//     minor: [text…] }
//
// parseRunLog() și factsFromLog() scot aproape aceleași fapte dintr-un jurnal ops/logs/AAAA-LL-ZZ.log, pentru
// previzualizare (scripts/straja-run-mail.mjs) și teste.

import { SITE } from '../../email/layout.mjs';
import { duration as formatDuration, reportsTodo } from '../../email/run-report.mjs';

export const FACTS_VERSION = 1;

/**
 * Culoarele barei zilei, în ordinea de pe ecran. Un pas intră pe primul culoar al cărui tipar îl prinde; un pas
 * necunoscut rămâne pe culoarul pasului dinainte (pașii noi se adaugă de obicei lângă rudele lor).
 */
export const LANES = [
  { key: 'senat', label: 'Senat', match: /^(Modele|Senat|Ordonanțe: (cele noi|legea de aprobare)|Tabelele de semnături|Textul în vigoare|Prospețime$|Agendele Senatului)/ },
  { key: 'ai', label: 'Analize', match: /^(Analiz|Ordonanțe: (analize noi|recuperare)|Camera: (analize|forme|amendamente)|Ce e bine și ce strică|Comparația pe perechi)/ },
  { key: 'camera', label: 'Camera', match: /^(Camera|Voturi|Avize|Parlamentari)/ },
  { key: 'presa', label: 'Presă', match: /^(Presă|Poziți|Ce s-a mai întâmplat)/ },
  { key: 'docs', label: 'Documente', match: /^(Textul articolelor|Trimiteri|Conflicte|Semnalări|Jurnalul|Rapoarte$|Memorii|Monitorul|Documente|Prospețime la publicare|Legăturile|Ordonanțe: )/ },
  { key: 'publish', label: 'Publicare', match: /^(Imaginile anunțului|Migrații|Build|Verificare SEO|Publicare|Acte:|Rezultatele rapoartelor|Alerte e-mail)/ },
  { key: 'git', label: 'GitHub', match: /^(Pregătire commit|Commit|Sincronizare GitHub|Push GitHub|Anulare rebase)/ },
];

/** Indicele culoarului unui pas; `prev`, culoarul pasului dinainte, pentru pașii necunoscuți. */
export function laneOf(name, prev = LANES.findIndex((l) => l.key === 'docs')) {
  const i = LANES.findIndex((l) => l.match.test(name));
  return i >= 0 ? i : prev;
}

const LONGEST = 4;
// Un pas mai scurt de atât nu e „lung”, oricât de puțini pași ar fi.
const LONG_ENOUGH_S = 300;
// Doi pași pe același culoar, cu o pauză mai mică de atât între ei, se desenează ca o singură bucată.
const JOIN_GAP_S = 90;

/**
 * Contabilitatea unei rulări. Timpii sunt în ms (Date.now()); `facts()` îi face secunde de la pornire.
 * Pașii se deschid cu stepStart(name) și se închid cu stepEnd(step, { ok, slept }), unde `slept` e în secunde.
 */
export function runRecorder({ start = Date.now() } = {}) {
  const steps = [];
  const sleeps = [];
  const waits = [];
  const todo = [];
  const issues = [];
  const minor = [];
  const queues = [];
  const numbers = {};
  const publications = [];
  const state = { failed: false, paused: false };

  const sec = (ms) => Math.max(0, Math.round((ms - start) / 1000));

  return {
    start,
    steps,
    numbers,
    stepStart(name, at = Date.now()) {
      const step = { name, lane: laneOf(name, steps.at(-1)?.lane), from: at, to: null, ok: null, slept: 0 };
      steps.push(step);
      return step;
    },
    stepEnd(step, { ok, slept = 0 }, at = Date.now()) {
      step.to = at;
      step.ok = ok;
      step.slept = slept;
    },
    sleep(from, to) {
      sleeps.push([from, to]);
    },
    wait(from, to) {
      waits.push([from, to]);
    },
    todo(item) {
      if (item) todo.push(item);
    },
    /** `solved()`: problema s-a rezolvat între timp (analiza făcută mai târziu în aceeași zi); atunci nu mai ajunge în e-mail. */
    issue(item, solved = null) {
      issues.push({ item, solved });
    },
    minor(text) {
      minor.push(text);
    },
    /** Coada unui pas, după el (stepQueue). */
    queue(step, { done, left }) {
      queues.push({ step, done, left });
    },
    /** O publicare reușită, la ora ei, sau (false) ziua rămasă nepublicată. */
    published(ok, at = Date.now()) {
      if (ok) publications.push(at);
      else state.failed = true;
    },
    paused() {
      state.paused = true;
    },
    /** Faptele de până acum; cu `end` (ms) ale rulării încheiate, fără el cu pasul în lucru. */
    facts({ end } = {}) {
      const done = steps.filter((s) => s.to !== null);
      const open = steps.find((s) => s.to === null);
      const facts = {
        v: FACTS_VERSION,
        start: new Date(start).toISOString(),
        numbers: { ...numbers },
        todo,
        issues: issues.filter((x) => !x.solved?.()).map((x) => x.item),
        timeline: timeline(done.map((s) => ({ ...s, from: sec(s.from), to: sec(s.to) })), {
          sleeps: sleeps.map(([a, b]) => [sec(a), sec(b)]),
          waits: waits.map(([a, b]) => [sec(a), sec(b)]),
        }),
        minor: end && queueLine(queues) ? [...minor, queueLine(queues)] : minor,
        ...(queues.length && { queues }),
      };
      if (end) {
        facts.end = new Date(end).toISOString();
        facts.published = publications.length ? true : state.failed ? false : null;
      } else if (open) {
        facts.now = { step: open.name, lane: open.lane, at: sec(open.from) };
      }
      // Fără sec(): după o repornire de mână, publicarea poate fi dinaintea pornirii.
      const [first, last] = [publications[0], publications.at(-1)].map((at) => Math.round((at - start) / 1000));
      if (publications.length) facts.publishedAt = first;
      if (publications.length > 1) facts.republishedAt = last;
      if (state.paused) facts.paused = true;
      return facts;
    },
  };
}

/**
 * Bara zilei din pași ({ name, lane, from, to, slept }, cu timpii în secunde): bucățile pe culoare, somnul, așteptările
 * și cei mai lungi pași după timpul treaz.
 */
export function timeline(steps, { sleeps = [], waits = [] } = {}) {
  const segs = [];
  const last = new Map();
  for (const s of [...steps].sort((a, b) => a.from - b.from)) {
    const prev = last.get(s.lane);
    if (prev && s.from - prev[2] <= JOIN_GAP_S) prev[2] = Math.max(prev[2], s.to);
    else {
      const seg = [s.lane, s.from, s.to];
      segs.push(seg);
      last.set(s.lane, seg);
    }
  }
  const longest = steps
    .map((s) => ({ name: s.name, s: s.to - s.from, slept: Math.min(s.slept ?? 0, s.to - s.from) }))
    .filter((s) => s.s - s.slept >= LONG_ENOUGH_S)
    .sort((a, b) => b.s - b.slept - (a.s - a.slept))
    .slice(0, LONGEST);
  return { lanes: LANES.map((l) => l.label), segs, sleeps: mergeSpans(sleeps), waits: mergeSpans(waits), longest };
}

/** Intervalele care se ating sau se suprapun, unite (două treziri scurte de Power Nap nu fac trei bucăți de somn). */
function mergeSpans(spans, gap = 120) {
  const out = [];
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    const prev = out.at(-1);
    if (prev && a - prev[1] <= gap) prev[1] = Math.max(prev[1], b);
    else out.push([a, b]);
  }
  return out;
}

// --- cozile pașilor -------------------------------------------------------------------------------

const lastJson = (out, mark) => {
  const line = out.split('\n').findLast((l) => l.startsWith(`${mark} {`));
  try {
    return line ? JSON.parse(line.slice(mark.length)) : null;
  } catch {
    return null;
  }
};
/** Rândul JSON al unui pas („✅ texte: {…}”), trecut prin `count`; null când lipsește. */
const fromJson = (mark, count) => (out) => {
  const q = lastJson(out, mark);
  return q && count(q);
};
/** Primul număr prins de `re`; undefined când rândul lipsește, ca pasul să rămână fără coadă, nu cu una greșită. */
const num = (out, re) => (re.test(out) ? Number(re.exec(out)[1]) : undefined);
const lines = (out, re) => out.match(re)?.length ?? 0;

// Cum spune fiecare pas cât a făcut și cât i-a rămas. Un script nou scrie „📊 coadă: {"done":N,"left":N}” și nu are nevoie
// de un rând aici. `waiting`: câte așteptau la pornire, pentru pașii a căror coadă o știe rularea (verificarea prospețimii).
const QUEUES = [
  [/^Senat: documentele noi$/, fromJson('✅ texte:', (q) => ({ done: q.done - q.failed, left: q.left + q.failed }))],
  [/^Textul în vigoare/, fromJson('✅ baseline:', (q) => ({ done: q.written + q.unchanged, left: q.due - q.written - q.unchanged }))],
  [/^Conflicte noi verificate/, fromJson('✅ conflicte verificate:', (q) => ({ done: q.checked - q.errors, left: q.left + q.errors }))],
  [/^Semnalări noi/, fromJson('✅ semnalări verificate:', (q) => ({ done: q.checked - q.errors, left: q.left + q.errors }))],
  [/^Poziția presei$/, fromJson('✅ clasificare:', (q) => ({ done: q.complete, left: q.total - q.complete + q.postponed }))],
  [/^Documente: surse$/, fromJson('📄', (q) => ({ done: q.checked - q.unknown, left: q.due - q.checked + q.unknown }))],
  [/^Avize comisii$/, (out) => { const read = num(out, /cereri: cdep\.ro (\d+)/); return { done: read, left: num(out, /PDF-uri: \d+ citite, (\d+) necitite/) - read }; }],
  [/^Parlamentari$/, (out) => ({ done: num(out, /\((\d+) fișe de pe cdep\.ro\)/), left: num(out, /(\d+) fără copie în cache rămân pe mâine/) ?? 0 })],
  [/^Ordonanțe: legea de aprobare/, (out) => ({ done: num(out, /(\d+) fișe citite/), left: num(out, /(\d+) rămase pe mâine/) })],
  [/^Ordonanțe: anii vechi$/, (out) => ({ done: lines(out, /^📚 \d{4}: /gm), left: num(out, /mai sunt (\d+) ani de citit/) ?? 0 })],
  [/^Ordonanțe: textele de recuperat$/, (out) => ({ done: lines(out, /^📄 /gm), left: lines(out, /^⚠️/gm) })],
  [/^Ordonanțe: recuperare$/, (out) => ({ done: num(out, /Ordonanțe: (\d+) analizate/), left: num(out, /(\d+) încă fără text/) ?? 0 })],
  [/^Analize învechite$/, (out, waiting) => { const done = num(out, /Gata: (\d+) reanalizate/); return { done, left: waiting - done }; }],
  [/^Ce e bine și ce strică$/, (out, waiting) => { const done = num(out, /Gata: (\d+) analizate/); return { done, left: waiting - done }; }],
];

/** Cât a făcut un pas și cât i-a rămas în coadă, din ieșirea lui: { done, left }; null când n-are coadă sau n-a spus. */
export function stepQueue(name, out, waiting) {
  const q = lastJson(out, '📊 coadă:') ?? QUEUES.find(([re]) => re.test(name))?.[1](out, waiting);
  return Number.isFinite(q?.done) && Number.isFinite(q?.left) ? { done: q.done, left: Math.max(0, q.left) } : null;
}

const thousands = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '.');

/**
 * De ce n-a făcut nimic un pas a cărui sursă e oprită, spus de pas: „🔌 fără sursă: {"why":"…","next":"…"}”, în fraze
 * întregi; null când n-a spus.
 */
export const stepBlocked = (out) => lastJson(out, '🔌 fără sursă:');

/** Un pas care avea ce face și n-a făcut nimic: nu e un pas reușit, chiar dacă a ieșit cu bine. */
export const idleIssue = (name, { left, why, next }) => ({
  title: `${name}: nimic făcut azi, ${thousands(left)} în așteptare`,
  why: why ?? 'Pasul a ieșit fără eroare, dar coada lui n-a scăzut; detaliile sunt în jurnal.',
  next: next ?? 'Se încearcă din nou la rularea următoare.',
});

/**
 * De ce sunt în urmă cifrele din Monitorul Oficial (straja-mo.mjs) și ce trebuie să se întâmple. Cât portalul refuză
 * programele (`portal`: portalOffRo()), biblioteca nu primește actele noi, deci mâine nu se schimbă nimic.
 */
export function gazetteBehind(tail) {
  const why = tail.match(/⚠️ mo: (.*)/)?.[1] ?? 'Pasul a eșuat; detaliile sunt în jurnal.';
  if (!/are Monitorul Oficial doar până pe/.test(why)) return { why, next: 'Se încearcă din nou la rularea următoare.' };
  return { why, next: 'Merg mai departe când biblioteca de acte are și numerele noi: le adună colectorul de pe NAS, de pe Portalul Legislativ.' };
}

/** Cozile care au rămas după rulare, cea mai lungă întâi: „în așteptare: Documente: surse 5.571 (468 făcute azi)”. */
export function queueLine(queues) {
  const left = queues.filter((q) => q.left > 0 && q.done > 0).sort((a, b) => b.left - a.left);
  return left.length ? `în așteptare: ${left.map((q) => `${q.step} ${thousands(q.left)} (${thousands(q.done)} azi)`).join('; ')}` : '';
}

// --- ce e de făcut și ce n-a mers -----------------------------------------------------------------

/** „B618/2026”, „PL-x 51/2026”, „OUG 3/2026” dintr-un slug. */
export function billLabel(slug) {
  let m;
  if ((m = /^b(\d+)-(\d{4})$/.exec(slug))) return `B${m[1]}/${m[2]}`;
  if ((m = /^plx-(\d+)-(\d{4})$/.exec(slug))) return `PL-x ${m[1]}/${m[2]}`;
  if ((m = /^oug-(\d+)-(\d{4})$/.exec(slug))) return `OUG ${m[1]}/${m[2]}`;
  return slug;
}

/** Pagina proiectului pe site, sau null pentru ce n-are pagină. */
export function billUrl(slug, hash = '') {
  if (/^b\d+-\d{4}$/.test(slug)) return `${SITE}/legi/${slug}${hash}`;
  if (/^plx-\d+-\d{4}$/.test(slug)) return `${SITE}/camera/${slug}${hash}`;
  if (/^oug-\d+-\d{4}$/.test(slug)) return `${SITE}/ordonante/${slug}${hash}`;
  return null;
}

const ACT_KIND = { lege: 'Legea', oug: 'OUG', og: 'OG', hg: 'HG', ordin: 'Ordinul', decret: 'Decretul' };

/** „Legea 225/2015” din „lege-225-2015”, „Ordinul 6054/2026” din „ordin-men-6054-2026”. */
export function actLabel(key) {
  const m = /^([a-z]+)(?:-[a-z]+)?-(\d+)-(\d{4})$/.exec(key ?? '');
  return m ? `${ACT_KIND[m[1]] ?? m[1].toUpperCase()} ${m[2]}/${m[3]}` : (key ?? '');
}

/** „art. 76 alin. (4^1) lit. e)” din „art-76/alin-4^1/lit-e”. */
export function unitLabel(id) {
  const part = (p) => {
    const [kind, ...rest] = p.split('-');
    const n = rest.join('-');
    if (kind === 'art') return `art. ${n}`;
    if (kind === 'alin') return `alin. (${n})`;
    if (kind === 'lit') return `lit. ${n})`;
    if (kind === 'pct') return `pct. ${n}`;
    if (kind === 'anexa') return `anexa ${n}`;
    return p;
  };
  return (id ?? '').split('/').filter(Boolean).map(part).join(' ');
}

// Ce spune semnalarea, cu prevederile ei (verificările din scripts/trimiteri; etichetele scurte sunt în
// src/lib/trimiteri-shared.ts). `units`: prevederile, deja unite („art. 76 și art. 142”), `n`: câte sunt.
const CHECK_TEXT = {
  bill_targets_missing_unit: (units, act, n) => `modifică ${units} din ${act}, ${n > 1 ? 'care lipsesc' : 'care lipsește'} din arhivă`,
  bill_insert_collision: (units, act) => `introduce ${units} în ${act}, număr deja folosit`,
  bill_targets_repealed_unit: (units, act) => `modifică ${units} din ${act}, abrogat`,
  bill_introduces_broken_ref: (units, act) => `trimite la ${units} din ${act}, abrogat`,
  bill_amends_repealed_act: (units, act) => `modifică ${act}, lege abrogată`,
};

/** Rapoartele cititorilor pe care modelele nu le-au lămurit (status „review”); se decid în /admin/rapoarte. */
export { reportsTodo };

/**
 * Documentele înlocuite la sursă (scripts/straja-documente.mjs --verifica, câmpul `changed`), câte un rând la „Restul”: nu
 * sunt treaba omului. `done`: proiectele la care s-a refăcut azi ce fusese făcut din ele; celelalte se reiau la rularea
 * următoare. Fără virgule, ca rezumatul zilei să rămână împărțit bine.
 */
export function sourceNotes(changed = [], done = new Set()) {
  const slugOf = (c) => c.path?.split('/')[0];
  const count = (n) => (n === 1 ? 'un document' : `${n} documente`);
  const names = (list) => [...new Set(list.map(slugOf).filter(Boolean).map(billLabel))].join(' · ');
  const real = changed.filter((c) => c.text === true && slugOf(c));
  const out = [...new Set(real.map(slugOf))].map((slug) => {
    const docs = real.filter((c) => slugOf(c) === slug);
    return `${billLabel(slug)}: ${count(docs.length)} cu alt conținut la sursă (${docs.map((d) => d.path.split('/').pop().replace(/^.*_/, '')).join(' · ')}); ${done.has(slug) ? 'refăcut azi ce ținea de ele' : 'ce ține de ele se reface la rularea următoare'}`;
  });
  const stamps = changed.filter((c) => c.text !== true);
  if (stamps.length) out.push(`${count(stamps.length)} puse din nou la sursă fără alt conținut (${names(stamps)})`);
  return out;
}

/**
 * Semnalările din proiecte pe care verificarea pe PDF le-a lăsat omului (.cache/trimiteri/verify-bill-findings-state.json,
 * scrise de scripts/trimiteri/verify-bill-findings.mjs). N-au pagină: fiecare apare pe un rând, cu proiectul și ce e de
 * văzut. `day`: doar cele puse azi deoparte; restul se numără.
 */
export function handTodo(state, day, file = '.cache/trimiteri/verify-bill-findings-state.json') {
  const all = Object.entries(state ?? {}).filter(([, v]) => v?.human);
  const today = all.filter(([, v]) => v.last === day);
  if (!today.length) return null;
  // Aceeași lege și același motiv la același proiect: un singur rând, cu prevederile unite.
  const groups = new Map();
  for (const [key, v] of today) {
    const [check, slug, act, unit] = key.split('|');
    const id = [check, slug, act, v.human].join('|');
    if (!groups.has(id)) groups.set(id, { check, slug, act, why: v.human, units: [] });
    if (unit) groups.get(id).units.push(unitLabel(unit));
  }
  const lines = [...groups.values()].map(({ check, slug, act, why, units }) => {
    const unitsText = units.length > 1 ? `${units.slice(0, -1).join(', ')} și ${units.at(-1)}` : (units[0] ?? '');
    const text = CHECK_TEXT[check]?.(unitsText, actLabel(act), units.length) ?? `${check}: ${actLabel(act)} ${unitsText}`.trim();
    // Motivul pentru care verificarea pe PDF n-a putut decide, fără explicația de după el.
    const note = why.replace(/, deci .*$/, '').replace(/ \([^)]*\)$/, '');
    return { label: billLabel(slug), href: billUrl(slug), text, note };
  });
  const older = all.length - today.length;
  return {
    key: 'hand',
    title: `${today.length === 1 ? 'O semnalare' : `${today.length} semnalări`} de verificat de mână`,
    detail: `Pe Mac, în ${file}${older ? `; mai așteaptă ${older} din zilele trecute` : ''}.`,
    lines,
  };
}

/**
 * Ce a lăsat de făcut construcția paginii /trimiteri (.cache/trimiteri/oprite.json, scris de
 * scripts/trimiteri/build-site-data.mjs): cazurile oprite, fiecare cu motivul, și legile care apar cu titlul oficial
 * fiindcă nu le-a scris nimeni un nume. Apar în fiecare zi, până se rezolvă.
 */
export function heldTodos({ held = [], unnamed = [] } = {}, file = '.cache/trimiteri/oprite.json') {
  const out = [];
  if (held.length) {
    out.push({
      key: 'held',
      title: `${held.length === 1 ? 'Un caz oprit' : `${held.length} cazuri oprite`} de pe /trimiteri`,
      detail: `${held.length === 1 ? 'Nu apare' : 'Nu apar'} pe pagină până se corectează. Pe Mac, în ${file}.`,
      lines: held.map((h) => ({ label: h.id, href: h.path ? `${SITE}${h.path}` : null, text: `${h.name}, ${h.place}`, note: h.why.join('; ') })),
    });
  }
  if (unnamed.length) {
    out.push({
      key: 'names',
      title: `${unnamed.length === 1 ? 'O lege' : `${unnamed.length} legi`} fără nume scris de mână pe /trimiteri`,
      detail: 'Cazurile apar, cu titlul oficial al legii. Numele se scriu în LAWS, în src/lib/trimiteri-topics.ts.',
      lines: unnamed.map((l) => ({ label: l.cite, href: `${SITE}/acte/${l.slug}`, text: `acum „${l.name}”, la „${l.topic}”` })),
    });
  }
  return out;
}

/**
 * Greșelile confirmate azi în proiectele puse în consultare de ministere (scripts/trimiteri/verify-ministere.mjs). Site-ul nu
 * le arată: raportul zilei e singurul loc unde apar, cu proiectul, locul și până când se mai poate scrie ministerului.
 */
export function ministryTodo({ cazuri = [] } = {}, day, file = '.cache/trimiteri/ministere-registru.json') {
  const today = cazuri.filter((c) => c.verificatPe === day);
  if (!today.length) return null;
  const state = ({ stare, pana, act } = {}) => (stare === 'deschisa' ? `se pot trimite observații până pe ${new Date(`${pana}T12:00:00Z`).toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}` : stare === 'publicat' ? `publicat deja ca ${actLabel(act)}` : 'consultarea s-a încheiat');
  return {
    key: 'ministere',
    title: today.length === 1 ? 'O greșeală nouă într-un proiect de la minister' : `${today.length} greșeli noi în proiectele ministerelor`,
    detail: `Nu apar pe site. Pe Mac, în ${file}.`,
    lines: today.map((c) => ({ label: c.id, href: `${SITE}/guvern/${c.proiect}`, text: `${c.titlu.length > 90 ? `${c.titlu.slice(0, c.titlu.lastIndexOf(' ', 90))}…` : c.titlu}, ${c.unde}: ${c.nota}`, note: state(c.consultare) })),
  };
}

const MODEL = { AGY: 'Gemini', Claude: 'Claude', Codex: 'ChatGPT' };
const andList = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} și ${xs.at(-1)}` : (xs[0] ?? ''));

/**
 * Un proiect rămas fără analiză, din pasul lui „Analiză …”: de ce (somnul, modelele care n-au răspuns) și ce urmează
 * (straja-council.mjs păstrează răspunsul primit și reia proiectul la rularea următoare; după HOLD_DAYS zile îl publică
 * și cu un singur model). `res`: { tail, slept } (slept în secunde), sau null dacă pasul nici n-a rulat.
 */
export function missingAnalysisIssue(id, res) {
  const tail = res?.tail ?? '';
  const why = [];
  if ((res?.slept ?? 0) >= 600) why.push(`Mac-ul a dormit în timpul ei (${formatDuration(res.slept)})`);
  const failed = [...tail.matchAll(/[├└]─ (AGY|Claude|Codex): (?!Scor)/g)].map((m) => MODEL[m[1]]);
  if (failed.length) why.push(`${andList(failed)} n-${failed.length === 1 ? 'a' : 'au'} răspuns`);
  const held = /așteaptă celelalte modele \(ziua (\d+) din (\d+)\)/.exec(tail);
  const next = held && Number(held[1]) >= Number(held[2]) ? 'Se reia mâine; dacă răspunde tot un singur model, se publică doar cu el.' : 'Se reia mâine.';
  return { title: `${id} n-are analiză`, ...(why.length ? { why: `${why.join('; ')}.` } : {}), next };
}

const STALE_LABEL = {
  analysis: 'analize',
  forms: 'scoruri pe forme',
  versions: 'comparații de forme',
  balance: 'liste „ce e bine și ce strică”',
  amendments: 'amendamente',
  docx: 'memorii .docx',
};

/** Ce n-a mers la commit și push (commitAndPush din straja-daily.mjs), cu ce urmează. */
export const GIT_ISSUE = {
  uncommitted: { why: 'Commit-ul datelor n-a mers (1Password sau git; detaliile sunt în jurnal).', next: 'Rularea de mâine le comite întâi, cu ziua lor.' },
  conflict: { why: 'Ce e pe GitHub nu se potrivește cu datele de azi: rebase-ul a dat conflict și a fost anulat.', next: 'De rezolvat de mână: git pull --rebase=merges origin main, apoi git push.' },
  auth: { why: '1Password n-a dat cheia pentru GitHub, nici după 4 încercări, la 10 minute una de alta.', next: 'Commit-ul e pe Mac și pleacă la rularea de mâine; sau acum, cu git push.' },
};

const dayText = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('ro-RO', { day: 'numeric', month: 'long' });
/**
 * Datele puse la loc (repairData din publish-gate.mjs), la pornire sau înaintea publicării: câte un rând pe proiect sau
 * fișier, cu ce variantă a rămas și de ce; peste `max`, restul se numără. `day` e null când n-a existat o variantă bună.
 */
export function repairIssues(replaced, keptIn, max = 6) {
  const name = (r) => (billLabel(r.slug) !== r.slug ? billLabel(r.slug) : r.file);
  const issues = replaced.slice(0, max).map((r) => ({
    title: r.day ? `${name(r)}: date stricate, înlocuite cu cele din ${dayText(r.day)}` : `${name(r)}: date stricate, lipsește azi de pe site`,
    why: `data/${r.file}: ${r.why}.`,
    next: `Varianta respinsă e în ${keptIn}; rularea de mâine o face din nou.`,
  }));
  if (replaced.length > max) issues.push({ title: `încă ${replaced.length - max} cu date stricate`, why: 'Lista întreagă e în jurnal.', next: `Variantele respinse sunt în ${keptIn}.` });
  return issues;
}

/** Rândul „învechite” din verificarea prospețimii ({ tip: { stale } }), pe înțeles. */
export function staleLine(counts) {
  const parts = Object.entries(counts ?? {})
    .filter(([, c]) => c?.stale > 0)
    .map(([t, c]) => `${c.stale} ${STALE_LABEL[t] ?? t}`);
  return parts.length ? `învechite: ${parts.join(', ')}` : '';
}

// --- jurnalul -------------------------------------------------------------------------------------

const STAMP = /^\[(\d{2}):(\d{2}):(\d{2})\] /;
const STEP_END = /^([✓✗⚠]) (.+) \((\d+)s(?:, [^;)]*)?(?:; Mac-ul a dormit ([^)]+))?\)$/;
const OUT_TAIL = 4000;

/**
 * Pașii, somnul și rezumatul ultimei rulări dintr-un jurnal ops/logs/AAAA-LL-ZZ.log. Orele din jurnal sunt ale României;
 * `offsetMinutes` e diferența ei față de UTC în ziua aceea (120 iarna, 180 vara). Fiecare pas vine cu sfârșitul ieșirii
 * lui (`out`). Somnul vine din rândurile „💤” (scrise de rulare din 18 decembrie 2026) sau, în jurnalele mai vechi, din
 * „Mac-ul a dormit …” de la sfârșitul unui pas, pus la începutul pasului: jurnalul nu spune când anume a dormit.
 * Rândurile cu oră care nu sunt pași stau în `notes`.
 */
export function parseRunLog(text, day, { offsetMinutes = bucharestOffset(day) } = {}) {
  const lines = text.split('\n');
  const first = lines.findLastIndex((l) => /^\[[\d:]+\] === Actualizarea din /.test(l));
  const base = Date.parse(`${day}T00:00:00Z`) - offsetMinutes * 60_000;
  let lastMs = 0;
  let dayShift = 0;
  const at = (m) => {
    let ms = base + dayShift + ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000;
    // După miezul nopții ora o ia de la 00: ziua următoare.
    if (ms < lastMs - 12 * 3_600_000) {
      dayShift += 86_400_000;
      ms += 86_400_000;
    }
    lastMs = ms;
    return ms;
  };
  const run = { start: null, end: null, steps: [], sleeps: [], waits: [], notes: [], summary: '' };
  let out = [];
  let begun = null;
  let netFrom = null;
  let explicitSleep = false;
  for (const line of lines.slice(Math.max(0, first))) {
    const stamp = STAMP.exec(line);
    if (!stamp) {
      out.push(line);
      continue;
    }
    const ms = at(stamp);
    const body = line.slice(stamp[0].length);
    if (run.start === null) run.start = ms;
    let m;
    if (body.startsWith('▶ ')) {
      out = [];
      begun = ms;
    } else if ((m = STEP_END.exec(body))) {
      const seconds = Number(m[3]);
      const slept = m[4] ? parseSleep(m[4]) : 0;
      // Ora rândului „▶”, dacă e a acestui pas; altfel cea socotită din durată.
      const from = begun !== null && Math.abs(ms - seconds * 1000 - begun) <= 2000 ? begun : ms - seconds * 1000;
      begun = null;
      run.steps.push({ name: m[2], from, to: ms, ok: m[1] !== '✗', slept, out: out.join('\n').slice(-OUT_TAIL) });
      if (slept && !explicitSleep) run.sleeps.push([from + 5000, Math.min(ms, from + 5000 + slept * 1000)]);
      out = [];
    } else if ((m = /^💤 Mac-ul a dormit (\d{2}):(\d{2})–(\d{2}):(\d{2})/.exec(body))) {
      if (!explicitSleep) run.sleeps = [];
      explicitSleep = true;
      const minutes = (Number(m[3]) * 60 + Number(m[4]) - (Number(m[1]) * 60 + Number(m[2])) + 1440) % 1440;
      run.sleeps.push([ms - minutes * 60_000, ms]);
    } else if (/^Fără rețea/.test(body)) {
      netFrom = ms;
    } else if (/^Rețeaua a apărut/.test(body) && netFrom !== null) {
      run.waits.push([netFrom, ms]);
      netFrom = null;
    } else if ((m = /^=== Gata: (.*) ===$/.exec(body))) {
      run.end = ms;
      run.summary = m[1];
    } else {
      run.notes.push({ at: ms, text: body });
    }
  }
  return run;
}

/** Câte minute e ora României înaintea UTC în ziua dată (120 iarna, 180 vara). */
export function bucharestOffset(day) {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Bucharest', timeZoneName: 'longOffset' })
    .formatToParts(new Date(`${day}T12:00:00Z`))
    .find((p) => p.type === 'timeZoneName')?.value;
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name ?? '');
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 120;
}

/** „2 h 27 min” → secunde. */
function parseSleep(text) {
  const h = /(\d+) h/.exec(text);
  const min = /(\d+) min/.exec(text);
  return ((h ? Number(h[1]) * 60 : 0) + (min ? Number(min[1]) : 0)) * 60;
}

/** Rezumatul „a, b, c” înapoi în rânduri: „învechite: analysis 500, forms 13” rămâne un rând. */
function summaryItems(summary) {
  const items = [];
  for (const part of (summary ?? '').split(', ').filter(Boolean)) {
    const glued = (/^[a-z]+ \d+$/.test(part) && /^învechite: /.test(items.at(-1) ?? '')) || (/^lista din /.test(part) && /^Senat: /.test(items.at(-1) ?? ''));
    if (glued) items[items.length - 1] += `, ${part}`;
    else items.push(part);
  }
  return items;
}

const jsonAfter = (out, re) => {
  const m = [...(out ?? '').matchAll(re)].pop();
  try {
    return m ? JSON.parse(m[1]) : null;
  } catch {
    return null;
  }
};

// Rândurile din rezumat care sunt probleme (fail în straja-daily.mjs); restul sunt mărunțișuri.
const PROBLEM = /fără analiză$|eșuat|n-au plecat|NU au plecat|n-a fost|n-au fost|au rămas|NEPUBLICAT|^oprit:|n-au ajuns|necomise|n-a răspuns|n-a venit|n-au venit|n-a trecut|așteaptă|tot neterminată|oprite de serviciul|găsit erori|^trimiteri: |^arhiva documentelor/;

/**
 * Faptele unei rulări citite din jurnal (parseRunLog), pentru previzualizarea e-mailului: aceleași piese ca la rulare,
 * scoase din rezumat și din ieșirea pașilor. E o aproximare: rulările de dinainte de fapte nu spuneau ce rând din
 * rezumat e problemă, deci se ghicește după text. `upTo` (ms): faptele de până atunci, ca pentru „nu s-a terminat”.
 * `handState`: conținutul .cache/trimiteri/verify-bill-findings-state.json, pentru semnalările de verificat de mână.
 */
export function factsFromLog(run, { day, handState = null, upTo = null } = {}) {
  const rec = runRecorder({ start: run.start });
  const until = upTo ?? Infinity;
  for (const s of run.steps) {
    if (s.from >= until) break;
    const step = rec.stepStart(s.name, s.from);
    if (s.to <= until) rec.stepEnd(step, { ok: s.ok, slept: s.slept }, s.to);
    else break;
  }
  for (const [a, b] of run.sleeps) if (a < until) rec.sleep(a, Math.min(b, until));
  for (const [a, b] of run.waits) if (a < until) rec.wait(a, Math.min(b, until));
  if (upTo) return rec.facts();

  const stepOut = (re) => run.steps.filter((s) => re.test(s.name));
  const outOf = (name) => stepOut(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)).at(-1);
  const items = summaryItems(run.summary);
  for (const item of items) {
    let m;
    if ((m = /^(\d+) proiecte noi$/.exec(item))) rec.numbers.newBills = Number(m[1]);
    else if (/^\d+ e-mailuri$/.test(item)) rec.numbers.emails = Number(item.split(' ')[0]);
    else if (item === 'publicat') stepOut(/^Publicare$/).filter((s) => s.ok).forEach((s) => rec.published(true, s.to));
    else if (item === 'publicare oprită') rec.paused();
    else if (/rapoarte de decis de tine$/.test(item)) rec.todo(reportsTodo(Number(item.split(' ')[0])));
    else if (/de verificat de mână/.test(item)) rec.todo(handTodo(handState, day));
    else if ((m = /^(\d+) fără analiză$/.exec(item))) {
      const held = stepOut(/^Analiză /).filter((s) => !s.ok || /⏳/.test(s.out));
      for (const s of held.slice(-Number(m[1]))) rec.issue(missingAnalysisIssue(s.name.replace(/^Analiză /, ''), { tail: s.out, slept: s.slept }));
    } else if (item === 'datele n-au ajuns pe GitHub') rec.issue({ title: item, ...GIT_ISSUE.auth });
    else if (item === 'GitHub: sincronizarea a eșuat') rec.issue({ title: item, ...GIT_ISSUE.conflict });
    else if (item === 'datele au rămas necomise') rec.issue({ title: item, ...GIT_ISSUE.uncommitted });
    else if (item === 'NEPUBLICAT') {
      rec.published(false);
      rec.issue({ title: item });
    } else if (PROBLEM.test(item)) rec.issue({ title: item });
    else if (/^învechite: /.test(item)) rec.minor(staleLine(jsonAfter(outOf('Prospețime')?.out, /✅ prospețime: (\{.*\})/g)) || item);
    else rec.minor(item);
  }
  return rec.facts({ end: run.end ?? run.steps.at(-1)?.to ?? run.start });
}
