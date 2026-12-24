// E-mailul despre actualizarea zilnică, pentru operator: worker/watch.ts îl trimite la contact@destraja.ro când rularea
// n-a pornit, nu s-a terminat sau a terminat cu probleme. Din faptele rulării (scripts/lib/run-facts.mjs) face o pagină
// de citit dintr-o privire: sus starea (publicat sau nu) și cifrele mari, apoi ce e de făcut de mână, fiecare cu locul
// unde se face, ce n-a mers și ce urmează, bara zilei (culoarele pașilor pe ore, somnul Mac-ului) și, mărunt, restul.
// Un rând fără fapte (Worker sau rulare de dinainte de 18 decembrie 2026) se scrie ca înainte, din rezumat.
//
// HTML de e-mail ca în email/layout.mjs: tabele și stiluri inline, fără SVG, scripturi sau imagini (în afară de sigla
// din antet). Bara zilei e un tabel cu celule late cât timpul lor; hașura somnului e un gradient, iar unde nu se vede
// (Gmail) rămâne culoarea plină de sub el. Tema întunecată, prin clasele lt-* de mai jos.

import { C, REPLY_TO, SANS, SERIF, SITE, emailLayout, esc, footerHtml } from './layout.mjs';

export const ADMIN_REPORTS = `${SITE}/admin/rapoarte?status=review`;

const TZ = 'Europe/Bucharest';
const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const MONTHS_SHORT = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'];
const WEEKDAYS = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'];

// Culorile barei zilei: lucrul în navy, ca barele neutre de pe site (roșu, galben și verde înseamnă doar risc).
const T = {
  work: C.brand,
  live: '#8b9cc4',
  track: C.sunken,
  sleep: '#d8d1c2',
  wait: '#e3e8f1',
  tick: '#c9c2b2',
};
const HATCH = 'background-image:repeating-linear-gradient(135deg,#bdb4a1 0,#bdb4a1 2px,transparent 2px,transparent 6px)';

const CSS = `
@media (prefers-color-scheme: dark) {
  .lt-w { background:#bccaee !important; }
  .lt-v { background:#5b6d96 !important; }
  .lt-z { background-color:#3b4458 !important; background-image:repeating-linear-gradient(135deg,#56617a 0,#56617a 2px,transparent 2px,transparent 6px) !important; }
  .lt-q { background:#3a4a6b !important; }
  .lt-todo { border-left-color:#bccaee !important; }
  .lt-mark { background:#eef0f5 !important; color:#1b2230 !important; }
  .lt-ok { background:#bccaee !important; }
  .lt-ok-t { color:#13203d !important; }
  .lt-tick { border-left-color:#46516a !important; }
}
@media (max-width: 620px) {
  .lt-blk { display:block !important; width:auto !important; }
  .lt-cta { padding:0 16px 16px !important; text-align:left !important; }
  .lt-tile { padding:10px 8px 9px !important; }
  .lt-tile-n { font-size:24px !important; line-height:28px !important; }
}`;

// --- timp ----------------------------------------------------------------------------------------

const clockFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** „09:42”, ora României. */
export const hhmm = (ms) => clockFmt.format(new Date(ms));

/** „1 h 25 min”, „7 min”. */
export function duration(seconds) {
  const min = Math.round(seconds / 60);
  if (min < 1) return 'sub un minut';
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
}

const dateOf = (day) => new Date(`${day}T12:00:00Z`);
/** „17 dec.” */
export const shortDay = (day) => `${dateOf(day).getUTCDate()} ${MONTHS_SHORT[dateOf(day).getUTCMonth()]}`;
/** „joi, 17 decembrie” */
export const longDay = (day) => `${WEEKDAYS[dateOf(day).getUTCDay()]}, ${dateOf(day).getUTCDate()} ${MONTHS[dateOf(day).getUTCMonth()]}`;

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const plural = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
const safeHref = (href) => (typeof href === 'string' && href.startsWith(`${SITE}/`) ? href : null);
const arr = (x) => (Array.isArray(x) ? x : []);
const str = (x) => (typeof x === 'string' ? x : '');
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

// --- ce e de făcut --------------------------------------------------------------------------------

/**
 * Rapoartele cititorilor pe care modelele nu le-au lămurit (status „review” în D1), de decis în /admin/rapoarte.
 * `bills`: proiectele lor, când le știm (Worker-ul le citește din D1 chiar înainte de trimitere).
 */
export function reportsTodo(count, bills = []) {
  if (!count) return null;
  return {
    key: 'reports',
    title: count === 1 ? 'Un raport de decis' : `${count} rapoarte de decis`,
    detail: `Greșeli semnalate de cititori, nelămurite de modele${bills.length ? `: ${bills.join(', ')}` : ''}.`,
    href: ADMIN_REPORTS,
    cta: 'Decide în panou',
  };
}

// Ordinea cardurilor: întâi ce așteaptă cititorii, la urmă ce poate aștepta.
const TODO_ORDER = { reports: 0, source: 1, hand: 3, names: 4 };

/**
 * Ce e de făcut, în ordine, cu rapoartele luate din D1 chiar acum (`live`): cele decise între timp nu mai apar, iar
 * cardul spune la ce proiecte sunt.
 */
function todoList(raw, live) {
  let todo = arr(raw).filter((t) => t?.title);
  if (live?.reports) {
    const item = reportsTodo(live.reports.count, live.reports.bills);
    todo = [...(item ? [item] : []), ...todo.filter((t) => t.key !== 'reports')];
  }
  return todo.map((t, i) => ({ t, i, o: TODO_ORDER[t.key] ?? 2 })).sort((a, b) => a.o - b.o || a.i - b.i).map((x) => x.t);
}

// --- piese HTML ----------------------------------------------------------------------------------

const table = (inner, style = '', attrs = '', width = '100%') =>
  `<table role="presentation" width="${width}" cellpadding="0" cellspacing="0" border="0"${attrs} style="${style}">${inner}</table>`;

const h1 = (text) =>
  `<h1 class="lt-ink lt-h1" style="margin:0;font-family:${SERIF};font-size:28px;font-weight:400;line-height:34px;color:${C.ink}">${esc(text)}</h1>`;

const h2 = (text) =>
  `<h2 class="lt-ink lt-line" style="margin:28px 0 14px;padding-top:22px;border-top:1px solid ${C.line};font-family:${SERIF};font-size:21px;font-weight:400;line-height:27px;color:${C.ink}">${esc(text)}</h2>`;

const small = (html, style = '') => `<p class="lt-muted" style="margin:0;font-family:${SANS};font-size:13px;line-height:20px;color:${C.muted};${style}">${html}</p>`;

const linkHtml = (href, label) => `<a href="${esc(href)}" class="lt-link" style="color:${C.link};text-decoration:underline">${esc(label)}</a>`;

/** Butonul mic al unui card; aceleași clase ca butonul mare din layout.mjs, pentru tema întunecată. */
function smallButton(href, label) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td class="lt-btn" bgcolor="${C.brand}" style="border-radius:8px;background:${C.brand}"><a href="${esc(href)}" class="lt-btn-a" style="display:inline-block;padding:10px 16px;font-family:${SANS};font-size:14px;font-weight:600;line-height:18px;color:${C.onBrand};text-decoration:none;border-radius:8px;white-space:nowrap">${esc(label)}</a></td></tr></table>`;
}

/** Cercul de lângă titlu: ✓ (navy), ✗, ! sau … (ink). */
function badge(glyph, size = 40, strong = glyph === '✓') {
  const cls = strong ? 'lt-ok lt-ok-t' : 'lt-mark';
  const bg = strong ? C.brand : C.ink;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td class="${cls}" width="${size}" height="${size}" align="center" valign="middle" bgcolor="${bg}" style="width:${size}px;height:${size}px;border-radius:${size / 2}px;background:${bg};color:#ffffff;font-family:${SANS};font-size:${Math.round(size * 0.55)}px;line-height:${size}px;font-weight:700;text-align:center">${glyph}</td></tr></table>`;
}

function head({ glyph, title, sub }) {
  return table(
    `<tr><td width="54" valign="top" style="width:54px;padding:0 14px 0 0">${badge(glyph)}</td><td valign="middle">${h1(title)}${sub ? small(esc(sub), 'margin-top:4px;font-size:14px') : ''}</td></tr>`,
    'margin:0 0 22px',
  );
}

/** Cifrele mari, pe un rând; `strong` e plin (navy), pentru ce cere ceva de la tine. */
function tiles(items) {
  const w = Math.floor(100 / items.length);
  const cells = items
    .map((t, i) => {
      const bg = t.strong ? C.brand : C.sunken;
      const n = `<p class="${t.strong ? 'lt-ok-t' : 'lt-ink'} lt-tile-n" style="margin:0;font-family:${SANS};font-size:30px;font-weight:600;line-height:34px;color:${t.strong ? '#ffffff' : C.ink};font-variant-numeric:tabular-nums">${esc(t.n)}</p>`;
      const label = `<p class="${t.strong ? 'lt-ok-t' : 'lt-muted'}" style="margin:2px 0 0;font-family:${SANS};font-size:12px;line-height:16px;color:${t.strong ? C.onBandMuted : C.muted}">${esc(t.label)}</p>`;
      return `<td width="${w}%" valign="top" style="padding:0 ${i < items.length - 1 ? 6 : 0}px 0 0">${table(`<tr><td class="${t.strong ? 'lt-ok' : 'lt-sunken'} lt-tile" bgcolor="${bg}" style="border-radius:12px;padding:12px 12px 11px;background:${bg}">${n}${label}</td></tr>`, 'border-collapse:separate')}</td>`;
    })
    .join('');
  return table(`<tr>${cells}</tr>`, 'table-layout:fixed;margin:0 0 4px');
}

function todoCard(t) {
  const href = safeHref(t.href);
  const lines = arr(t.lines)
    .map((l) => {
      const label = safeHref(l.href) ? linkHtml(l.href, str(l.label)) : esc(str(l.label));
      const note = l.note ? ` <span class="lt-muted" style="color:${C.muted}">— ${esc(str(l.note))}</span>` : '';
      return `<p class="lt-body" style="margin:8px 0 0;font-family:${SANS};font-size:14px;line-height:20px;color:${C.body}"><strong class="lt-ink" style="font-weight:600;color:${C.ink};white-space:nowrap">${label}</strong> · ${esc(str(l.text))}${note}</p>`;
    })
    .join('');
  const body = `<p class="lt-ink" style="margin:0;font-family:${SANS};font-size:16px;line-height:22px;font-weight:600;color:${C.ink}">${esc(str(t.title))}</p>${t.detail ? `<p class="lt-muted" style="margin:4px 0 0;font-family:${SANS};font-size:14px;line-height:20px;color:${C.muted}">${esc(str(t.detail))}</p>` : ''}${lines}`;
  // Pe telefon butonul trece sub text (lt-blk: celule-bloc fără lățime fixă, ca padding-ul să nu iasă din card).
  const cta = href ? `<td class="lt-blk lt-cta" align="right" valign="middle" style="padding:14px 16px 14px 0">${smallButton(href, str(t.cta) || 'Deschide')}</td>` : '';
  return table(
    `<tr><td class="lt-blk" valign="middle" style="padding:14px 16px">${body}</td>${cta}</tr>`,
    `margin:0 0 10px;border:1px solid ${C.line};border-left:4px solid ${C.brand};border-radius:10px;background:${C.surface};border-collapse:separate`,
    ` class="lt-surface lt-line lt-todo" bgcolor="${C.surface}"`,
  );
}

function issueRow(it, last) {
  const p = (cls, color, text, top) => `<p class="${cls}" style="margin:${top}px 0 0;font-family:${SANS};font-size:14px;line-height:21px;color:${color}">${text}</p>`;
  return table(
    `<tr><td width="34" valign="top" style="width:34px;padding:0">${badge('✗', 22)}</td><td valign="top">
<p class="lt-ink" style="margin:0;font-family:${SANS};font-size:16px;line-height:22px;font-weight:600;color:${C.ink}">${esc(cap(str(it.title)))}</p>${it.why ? p('lt-body', C.body, esc(str(it.why)), 3) : ''}${it.next ? p('lt-ink', C.ink, `→&nbsp;${esc(str(it.next))}`, 3) : ''}</td></tr>`,
    `margin:0 0 ${last ? 0 : 16}px`,
  );
}

// --- bara zilei ----------------------------------------------------------------------------------

const SLOT_MS = 5 * 60_000;
const HALF_HOUR = 30 * 60_000;
// Lățimea barei pe telefon (≈375 px, fără margini și coloana culoarelor), pentru etichetele orelor.
const PHONE_BAR_PX = 230;

const overlap = (spans, a, b) => spans.reduce((sum, [x, y]) => sum + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);

const CELL = {
  work: { bg: T.work, cls: 'lt-w' },
  live: { bg: T.live, cls: 'lt-v' },
  sleep: { bg: T.sleep, cls: 'lt-z', style: HATCH },
  wait: { bg: T.wait, cls: 'lt-q' },
  track: { bg: T.track, cls: 'lt-sunken' },
};

/** Celulele unui rând: stările pe felii de 5 minute, unite când se repetă; lățimile adunate fac 100%. */
function cellsOf(states, height) {
  const runs = [];
  for (const s of states) {
    const prev = runs.at(-1);
    if (prev && prev.s === s) prev.n++;
    else runs.push({ s, n: 1 });
  }
  let used = 0;
  return runs
    .map((r, i) => {
      const w = i === runs.length - 1 ? Math.max(0, 100 - used) : Math.round((r.n / states.length) * 10000) / 100;
      used += w;
      const c = CELL[r.s];
      return `<td width="${+w.toFixed(2)}%" height="${height}" bgcolor="${c.bg}" class="${c.cls}"${c.style ? ` style="${c.style}"` : ''}></td>`;
    })
    .join('');
}

/** Orele de pe axă: din 2 în 2 (din 3 în 3 la peste 16 ore), cu eticheta doar unde încape pe telefon. */
function axis(a0, a1) {
  const span = a1 - a0;
  const every = span > 16 * 3_600_000 ? 3 : span > 7 * 3_600_000 ? 2 : 1;
  const ticks = [];
  for (let t = Math.ceil(a0 / 3_600_000) * 3_600_000; t < a1; t += 3_600_000) {
    if (Number(hhmm(t).slice(0, 2)) % every === 0) ticks.push(t);
  }
  const edges = [a0, ...ticks, a1];
  let used = 0;
  const cells = edges.slice(0, -1).map((from, i) => {
    const to = edges[i + 1];
    const w = i === edges.length - 2 ? Math.max(0, 100 - used) : Math.round(((to - from) / span) * 10000) / 100;
    used += w;
    const isTick = i > 0;
    const fits = ((to - from) / span) * PHONE_BAR_PX >= 30;
    const label = isTick && fits ? hhmm(from) : '';
    return `<td width="${+w.toFixed(2)}%"${isTick ? ' class="lt-muted lt-tick"' : ''} style="${isTick ? `border-left:1px solid ${T.tick};` : ''}padding:2px 0 0 3px;font-family:${SANS};font-size:11px;line-height:14px;color:${C.muted};white-space:nowrap;overflow:hidden">${label || '&nbsp;'}</td>`;
  });
  return cells.join('');
}

const swatch = (cell) =>
  `<span class="${cell.cls}" style="display:inline-block;width:12px;height:10px;border-radius:2px;background-color:${cell.bg};${cell.style ?? ''};vertical-align:-1px"></span>`;

/**
 * Bara zilei: un rând pe culoar, cu bucățile de lucru pe ore; somnul (hașurat) și așteptarea rețelei trec peste toate
 * culoarele. `endMs`: unde se oprește axa (sfârșitul rulării sau, pentru o rulare neterminată, momentul e-mailului).
 */
export function dayChart(f, endMs) {
  const tl = f.timeline ?? {};
  const startMs = Date.parse(f.start);
  const at = (s) => startMs + s * 1000;
  const spans = (list) => arr(list).filter((x) => Array.isArray(x) && x.length >= 2).map(([a, b]) => [at(a), at(b)]);
  const a0 = Math.floor(startMs / HALF_HOUR) * HALF_HOUR;
  const a1 = Math.max(a0 + HALF_HOUR, Math.ceil(endMs / HALF_HOUR) * HALF_HOUR);
  const n = Math.max(1, Math.round((a1 - a0) / SLOT_MS));
  const sleeps = spans(tl.sleeps);
  const waits = spans(tl.waits);
  const segs = arr(tl.segs).filter((s) => Array.isArray(s) && s.length >= 3);
  const lanes = arr(tl.lanes);
  const nowLane = num(f.now?.lane);
  const live = f.now && num(f.now.at) !== null ? [[at(f.now.at), endMs]] : [];

  const rows = lanes
    .map((label, i) => {
      const work = segs.filter((s) => s[0] === i).map(([, a, b]) => [at(a), at(b)]);
      const states = Array.from({ length: n }, (_, k) => {
        const a = a0 + k * SLOT_MS;
        const b = a + SLOT_MS;
        if (overlap(sleeps, a, b) >= SLOT_MS / 2) return 'sleep';
        if (i === nowLane && overlap(live, a, b) > 0) return 'live';
        if (overlap(work, a, b) > 0) return 'work';
        if (overlap(waits, a, b) >= SLOT_MS / 2) return 'wait';
        return 'track';
      });
      return `<tr><td class="lt-muted lt-lane" width="74" valign="middle" style="width:74px;padding:0 8px 3px 0;font-family:${SANS};font-size:12px;line-height:14px;color:${C.muted};white-space:nowrap">${esc(str(label))}</td><td style="padding:0 0 3px">${table(`<tr>${cellsOf(states, 14)}</tr>`, 'table-layout:fixed;font-size:0;line-height:0')}</td></tr>`;
    })
    .join('');
  const axisRow = `<tr><td class="lt-lane" width="74" style="width:74px"></td><td>${table(`<tr>${axis(a0, a1)}</tr>`, 'table-layout:fixed')}</td></tr>`;

  const legend = [
    [CELL.work, 'lucru'],
    ...(live.length ? [[CELL.live, 'în lucru acum']] : []),
    ...(sleeps.length ? [[CELL.sleep, 'Mac-ul a dormit']] : []),
    ...(waits.length ? [[CELL.wait, 'fără rețea']] : []),
  ]
    .map(([c, label]) => `<span style="white-space:nowrap">${swatch(c)}&nbsp;${esc(label)}</span>`)
    .join(' &nbsp;&nbsp; ');
  return `${table(rows + axisRow)}${small(legend, 'margin-top:10px;font-size:12px')}`;
}

/** Rândul de deasupra barei: de la cât la cât, cât a lucrat, cât a dormit, cât a așteptat rețeaua. */
function dayLine(f, endMs, running) {
  const tl = f.timeline ?? {};
  const total = (list) => arr(list).reduce((s, x) => s + Math.max(0, (num(x?.[1]) ?? 0) - (num(x?.[0]) ?? 0)), 0);
  const startMs = Date.parse(f.start);
  const slept = total(tl.sleeps);
  const waited = total(tl.waits);
  const worked = Math.max(0, (endMs - startMs) / 1000 - slept - waited);
  const parts = [`${hhmm(startMs)} → ${running ? `acum (${hhmm(endMs)})` : hhmm(endMs)}`, `a lucrat ${duration(worked)}`];
  if (slept >= 60) parts.push(`Mac-ul a dormit ${duration(slept)}`);
  if (waited >= 60) parts.push(`fără rețea ${duration(waited)}`);
  return parts;
}

function longestSteps(list) {
  const items = arr(list).filter((s) => num(s?.s) !== null);
  if (!items.length) return '';
  const max = Math.max(...items.map((s) => s.s));
  const rows = items
    .map((s) => {
      const slept = Math.min(num(s.slept) ?? 0, s.s);
      const width = Math.max(4, Math.round((s.s / max) * 100));
      const awakePart = Math.round(((s.s - slept) / s.s) * 100);
      const bar = table(
        `<tr><td width="${awakePart}%" height="6" bgcolor="${T.work}" class="lt-w"></td>${slept ? `<td width="${100 - awakePart}%" height="6" bgcolor="${T.sleep}" class="lt-z" style="${HATCH}"></td>` : ''}</tr>`,
        'table-layout:fixed;font-size:0;line-height:0;margin:5px 0 0',
        '',
        `${width}%`,
      );
      const time = `${duration(s.s)}${slept >= 60 ? ` <span class="lt-muted" style="color:${C.muted}">· ${duration(slept)} somn</span>` : ''}`;
      return `<tr><td style="padding:0 0 10px">${table(`<tr><td class="lt-ink" style="font-family:${SANS};font-size:14px;line-height:20px;color:${C.ink}">${esc(str(s.name))}</td><td class="lt-ink" align="right" style="font-family:${SANS};font-size:14px;line-height:20px;color:${C.ink};white-space:nowrap;font-variant-numeric:tabular-nums;padding-left:10px">${time}</td></tr>`)}${bar}</td></tr>`;
    })
    .join('');
  return `<p class="lt-muted" style="margin:18px 0 8px;font-family:${SANS};font-size:12px;line-height:16px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:${C.muted}">Cei mai lungi pași</p>${table(rows)}`;
}

/** „ · publicat la 11:42 și la 15:50”, din orele celor două publicări; gol când nu s-a publicat nimic. */
function publishedText(f) {
  const hours = [f.publishedAt, f.republishedAt].filter((s) => num(s) !== null).map((s) => hhmm(Date.parse(f.start) + s * 1000));
  return hours.length ? ` · publicat la ${hours.join(' și la ')}` : '';
}

// --- e-mailurile ---------------------------------------------------------------------------------

/** Faptele unei rulări, dacă se pot citi (versiunea 1); altfel null și e-mailul se scrie din rezumat. */
export function readFacts(raw) {
  try {
    const f = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return f && f.v === 1 && !Number.isNaN(Date.parse(f.start)) ? f : null;
  } catch {
    return null;
  }
}

const FOOTER = `Mesaj trimis de site către ${REPLY_TO}, doar când actualizarea zilnică n-a pornit, nu s-a terminat sau a terminat cu probleme.`;

/**
 * @param {{ kind: 'failed' | 'unfinished' | 'missing' | 'test', day: string, facts?: unknown, summary?: string | null,
 *   problems?: string[], startedAt?: string | null, note?: string, now?: Date, live?: { reports?: { count: number, bills: string[] } } }} p
 * @returns {{ subject: string, html: string, text: string }}
 */
export function runEmail({ kind, day, facts, summary = '', problems = [], startedAt = null, note = '', now = new Date(), live }) {
  const f = readFacts(facts);
  if (kind === 'failed' && f?.end) return endEmail(day, f, problems, note, live);
  if (kind === 'unfinished' && f) return unfinishedEmail(day, f, note, now, live);
  return plainEmail(kind, day, { summary, problems, startedAt, note });
}

function page({ subject, preheader, body, day }) {
  return emailLayout({
    title: subject,
    preheader,
    eyebrow: `Actualizarea zilnică · ${esc(longDay(day))}`,
    body: body + small(`Jurnalul e pe Mac, în ops/logs/${esc(day)}.log.`, 'margin-top:24px'),
    footer: footerHtml({ reason: FOOTER }),
    css: CSS,
  });
}

/** Secțiunile comune: de făcut, ce n-a mers, ziua, restul. Întoarce { html, text }. */
function sections(f, issues, todo, endMs, running) {
  let html = '';
  const text = [];
  if (todo.length) {
    html += h2('De făcut de tine') + todo.map(todoCard).join('');
    text.push('DE FĂCUT DE TINE');
    for (const t of todo) {
      text.push(`- ${t.title}${t.detail ? `. ${t.detail}` : ''}`);
      for (const l of arr(t.lines)) text.push(`  ${l.label}: ${l.text}${l.note ? ` (${l.note})` : ''}`);
      if (safeHref(t.href)) text.push(`  ${t.cta || 'Deschide'}: ${t.href}`);
    }
  }
  if (issues.length) {
    html += h2(running ? 'Ce n-a mers până acum' : 'Ce n-a mers') + issues.map((it, i) => issueRow(it, i === issues.length - 1)).join('');
    text.push('', running ? 'CE N-A MERS PÂNĂ ACUM' : 'CE N-A MERS');
    for (const it of issues) text.push(`- ${cap(str(it.title))}.${it.why ? ` ${it.why}` : ''}${it.next ? ` → ${it.next}` : ''}`);
  }
  const line = dayLine(f, endMs, running);
  html += h2(running ? 'Ziua de până acum' : 'Ziua') + small(esc(line.join(' · ')), 'margin:0 0 14px;font-size:14px;line-height:21px') + dayChart(f, endMs) + longestSteps(f.timeline?.longest);
  text.push('', running ? 'ZIUA DE PÂNĂ ACUM' : 'ZIUA', line.join(' · '));
  const longest = arr(f.timeline?.longest);
  if (longest.length) text.push(`Cei mai lungi pași: ${longest.map((s) => `${s.name} ${duration(s.s)}${s.slept >= 60 ? ` (${duration(s.slept)} somn)` : ''}`).join(', ')}.`);
  const minor = arr(f.minor).map(str).filter(Boolean);
  if (minor.length) {
    html += `<p class="lt-muted" style="margin:26px 0 6px;font-family:${SANS};font-size:12px;line-height:16px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:${C.muted}">Restul</p>${small(minor.map(esc).join(' · '))}`;
    text.push('', `Restul: ${minor.join(' · ')}`);
  }
  return { html, text };
}

function endEmail(day, f, problems, note, live) {
  const issues = arr(f.issues).filter((x) => x?.title);
  const todo = todoList(f.todo, live);
  const endMs = Date.parse(f.end);
  const nIssues = issues.length || problems.length;
  const status = f.published === true ? 'publicat' : f.published === false ? 'NEPUBLICAT' : f.paused ? 'publicare oprită' : 'fără publicare';
  const glyph = f.published === true ? '✓' : f.published === false ? '✗' : '–';
  const title =
    f.published === false
      ? 'Nepublicat: site-ul a rămas cu datele de ieri'
      : `${cap(status)}${nIssues ? `, cu ${plural(nIssues, 'o problemă', 'probleme')}` : ''}`;
  const parts = [status, todo.length ? `${todo.length} de făcut` : '', nIssues ? plural(nIssues, 'o problemă', 'probleme') : ''].filter(Boolean);
  const subject = `${shortDay(day)}: ${parts.join(' · ')}`;
  const sub = `${hhmm(Date.parse(f.start))} → ${hhmm(endMs)}${publishedText(f)}`;

  const nums = f.numbers ?? {};
  const tileItems = [
    { n: num(nums.newBills) ?? '–', label: num(nums.newBills) === 1 ? 'proiect nou' : 'proiecte noi' },
    { n: num(nums.emails) ?? '–', label: 'e-mailuri trimise' },
    { n: todo.length, label: 'de făcut de tine', strong: todo.length > 0 },
    { n: nIssues, label: nIssues === 1 ? 'problemă' : 'probleme' },
  ];
  const { html, text } = sections(f, issues, todo, endMs, false);
  const body = head({ glyph, title, sub }) + tiles(tileItems) + (note ? small(esc(note), 'margin-top:14px') : '') + html;
  const preheader = [todo[0]?.title, issues[0] && cap(issues[0].title)].filter(Boolean).join(' · ') || title;
  const textAll = [
    `${title}. ${longDay(day)}, ${sub}.`,
    tileItems.map((t) => `${t.n} ${t.label}`).join(' · '),
    ...(note ? [note] : []),
    '',
    ...text,
    '',
    `Jurnalul e pe Mac, în ops/logs/${day}.log.`,
  ].join('\n');
  return { subject, html: page({ subject, preheader, body, day }), text: `${textAll}\n\n—\ndestrajă (destraja.ro)` };
}

function unfinishedEmail(day, f, note, now, live) {
  const issues = arr(f.issues).filter((x) => x?.title);
  const todo = todoList(f.todo, live);
  const nowMs = now.getTime();
  const step = str(f.now?.step);
  const stepAt = num(f.now?.at) !== null ? Date.parse(f.start) + f.now.at * 1000 : null;
  const subject = `${shortDay(day)}: nu s-a terminat${step ? ` · ${step}` : ''}`;
  const title = 'Nu s-a terminat până la 18:00';
  const sub = `Pornită la ${hhmm(Date.parse(f.start))}${publishedText(f) || ' · încă nepublicat azi'}`;
  const where = step
    ? `Ultimul pas început: <strong class="lt-ink" style="color:${C.ink}">${esc(step)}</strong>, la ${hhmm(stepAt)} (acum ${esc(duration((nowMs - stepAt) / 1000))}). Fie lucrează încă, fie Mac-ul doarme, fie rularea s-a oprit.`
    : 'Rularea n-a spus încă la ce pas e.';
  const box = table(
    `<tr><td class="lt-sunken" bgcolor="${C.sunken}" style="border-radius:12px;padding:14px 16px;background:${C.sunken};font-family:${SANS};font-size:15px;line-height:23px;color:${C.body}"><span class="lt-body" style="color:${C.body}">${where}</span></td></tr>`,
    'border-collapse:separate',
  );
  const { html, text } = sections(f, issues, todo, nowMs, true);
  const body = head({ glyph: '…', title, sub }) + box + (note ? small(esc(note), 'margin-top:14px') : '') + html;
  const plainWhere = step ? `Ultimul pas început: ${step}, la ${hhmm(stepAt)}. Fie lucrează încă, fie Mac-ul doarme, fie rularea s-a oprit.` : 'Rularea n-a spus încă la ce pas e.';
  const textAll = [`${title}. ${sub}.`, plainWhere, ...(note ? [note] : []), '', ...text, '', `Jurnalul e pe Mac, în ops/logs/${day}.log.`].join('\n');
  return { subject, html: page({ subject, preheader: plainWhere, body, day }), text: `${textAll}\n\n—\ndestrajă (destraja.ro)` };
}

/** Fără faptele rulării: n-a pornit, proba, sau un rând scris de o rulare de dinainte de fapte. */
function plainEmail(kind, day, { summary, problems, startedAt, note }) {
  const p = (html) => `<p class="lt-body" style="margin:0 0 16px;font-family:${SANS};font-size:16px;line-height:26px;color:${C.body}">${html}</p>`;
  const list = (items) =>
    `<ul class="lt-body" style="margin:0 0 16px;padding:0 0 0 22px;font-family:${SANS};font-size:16px;line-height:26px;color:${C.body}">${items.map((i) => `<li style="margin:0 0 6px">${esc(i)}</li>`).join('')}</ul>`;
  let subject;
  let title;
  let glyph;
  let lines;
  let items = [];
  if (kind === 'missing') {
    subject = `${shortDay(day)}: n-a pornit`;
    title = 'Actualizarea de azi n-a pornit';
    glyph = '!';
    lines = ['Până la 11:30 site-ul n-a primit niciun semn de la actualizarea zilnică, care pornește la 09:30. Mac-ul e oprit, fără rețea sau rularea s-a oprit înainte de primul pas.', 'Se pornește de mână cu: npm run straja:daily'];
  } else if (kind === 'unfinished') {
    subject = `${shortDay(day)}: nu s-a terminat`;
    title = 'Nu s-a terminat până la 18:00';
    glyph = '…';
    lines = [`A pornit la ${startedAt ? hhmm(Date.parse(startedAt)) : '?'} și până la 18:00 n-a anunțat că a terminat: s-a oprit pe drum sau încă lucrează.`];
  } else if (kind === 'failed') {
    subject = `${shortDay(day)}: ${plural(problems.length, 'o problemă', 'probleme')}`;
    title = problems.length === 1 ? 'Actualizarea de azi a terminat cu o problemă' : `Actualizarea de azi a terminat cu ${problems.length} probleme`;
    glyph = '✗';
    items = problems;
    lines = [`Rezumatul rulării: ${summary || 'fără rezumat'}.`];
  } else {
    subject = 'Probă: supravegherea actualizării zilnice';
    title = 'Mesaj de probă';
    glyph = '✓';
    lines = ['Supravegherea actualizării zilnice poate trimite e-mailuri. Vei primi un mesaj ca acesta când rularea nu pornește, nu se termină sau termină cu pași eșuați.'];
  }
  if (note) lines.push(note);
  const body = head({ glyph, title }) + (items.length ? list(items) : '') + lines.map((l) => p(esc(l))).join('');
  const html = kind === 'test'
    ? emailLayout({ title: subject, preheader: lines[0], eyebrow: 'Actualizarea zilnică', body, footer: footerHtml({ reason: FOOTER }), css: CSS })
    : page({ subject, preheader: lines[0], body, day });
  const text = [title + '.', ...items.map((i) => `- ${i}`), ...lines, kind === 'test' ? '' : `Jurnalul e pe Mac, în ops/logs/${day}.log.`].filter(Boolean).join('\n\n');
  return { subject, html, text: `${text}\n\n—\ndestrajă (destraja.ro)` };
}
