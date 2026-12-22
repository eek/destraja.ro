// Un proiect în ediția de alerte (scripts/straja-digest.mjs): cardul întreg pentru cele care contează cel mai mult azi
// (termenele care se închid, riscul cel mai mare) și rândul scurt pentru celelalte, în HTML și în text simplu.
//
// Cardul răspunde, în ordinea în care se uită cititorul: ce e și cât de riscant (scorul, bara cu cele trei modele), pe
// cine atinge, ce strică (balanța), semnalele care schimbă decizia (aviz negativ, greșeală confirmată în text, urgență),
// cât timp mai e și ce poți face. Roșu, galben și verde înseamnă doar risc (și, în balanță, bine / rău, ca pe site).
//
// HTML de e-mail ca în email/layout.mjs: tabele, stiluri inline, fără imagini; tema întunecată prin clasele lt-*.
import { C, RISK, SANS, SERIF, esc } from './layout.mjs';

/** Reguli în plus față de email/layout.mjs, pentru emailLayout({ css }). */
export const ALERT_CSS = `
@media (prefers-color-scheme: dark) {
  .lt-btn2 { border-color:#bccaee !important; }
  .lt-btn2-a { color:#bccaee !important; }
  .lt-top-red { border-top-color:${RISK.red.fill} !important; }
  .lt-top-yellow { border-top-color:${RISK.yellow.fill} !important; }
  .lt-top-green { border-top-color:${RISK.green.fill} !important; }
}
@media (max-width: 620px) {
  .lt-blk { display:block !important; width:auto !important; }
  .lt-gap { padding:0 0 10px !important; }
  .lt-wide { width:100% !important; }
  .lt-wide-a { display:block !important; text-align:center !important; }
}`;

// --- cuvinte și numere (aceleași reguli ca src/lib/format.ts) ----------------------------------------

export function countWord(n, one, many) {
  if (n === 1) return `1 ${one}`;
  const rest = Math.abs(n) % 100;
  return `${n}${(rest === 0 && n !== 0) || rest >= 20 ? ' de' : ''} ${many}`;
}
/** „6,7”, „8,0”: cu o zecimală, ca pe site. */
export const fmtScore = (n) => n.toFixed(1).replace('.', ',');
// Aceleași forme ca pe site, ca riscul să se citească și fără culori.
export const GLYPH = { red: '▲', yellow: '◆', green: '●' };
const SHORT = { red: 'ridicat', yellow: 'moderat', green: 'redus' };

/** Tăiat la un cuvânt, cu „…”, ca o frază lungă să nu umple cardul. */
export function clip(text, max) {
  if (!text || text.length <= max) return text;
  const cut = text.slice(0, max + 1).replace(/\s+\S*$/, '').replace(/[\s,;:–-]+$/, '');
  return `${cut}…`;
}

// Fontul și culoarea textului se pun o dată, pe celula cardului sau a rândului, și se moștenesc: fiecare stil repetat
// lungește ediția, iar Gmail taie mesajele de peste ~102 KB.
const base = (size, line) => `font-family:${SANS};font-size:${size}px;line-height:${line}px;color:${C.body}`;
const fs = (size, line, extra = '') => `font-size:${size}px;line-height:${line}px;${extra}`;
const muted = (inner, extra = '') => `<span class="lt-muted" style="color:${C.muted}${extra}">${inner}</span>`;
const strong = (inner, cls = 'lt-ink', color = C.ink) => `<strong class="${cls}" style="color:${color};font-weight:600">${inner}</strong>`;
const linkStyle = `color:${C.link};text-decoration:underline`;
const a = (href, label) => `<a href="${esc(href)}" class="lt-link" style="${linkStyle}">${label}</a>`;
const table = (inner, style = '', attrs = '') =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${attrs}${style ? ` style="${style}"` : ''}>${inner}</table>`;
const nbsp = (s) => s.replace(/(\d) /g, '$1&nbsp;');
/** Celulă colorată pentru bare: culoarea în bgcolor (o înțeleg toți clienții, iar tema întunecată o poate înlocui). */
const cell = (width, color, cls = '', h = 10) => `<td width="${width}%" height="${h}" bgcolor="${color}"${cls ? ` class="${cls}"` : ''}>&nbsp;</td>`;
/** Tabelul unei bare: fără text, deci rândul are exact înălțimea celulelor. */
const barTable = (cells, style = '') => table(`<tr>${cells}</tr>`, `font-size:0;line-height:0;${style}`);

/** Ca riskChip din email/layout.mjs, fără font: îl ia de la card. */
const chip = (level, score) =>
  `<span class="lt-chip-${level}" style="display:inline-block;padding:3px 10px;border-radius:999px;background:${RISK[level].soft};color:${RISK[level].text};${fs(12, 18, 'font-weight:600;white-space:nowrap')}">${RISK[level].label} · ${fmtScore(score)}</span>`;

// --- bucățile cardului -------------------------------------------------------------------------------

/**
 * Scala 0–10 cu zonele de risc (pragurile 3,8 și 6,8, ca pe site) și, plină, porțiunea dintre cel mai mic și cel mai mare
 * scor al modelelor: îngustă când modelele sunt de acord, lată când nu.
 */
export function gauge(models, score) {
  const scores = models.length ? models.map((m) => m.score) : [score];
  let lo = Math.min(...scores);
  let hi = Math.max(...scores);
  // Scoruri egale: o bandă îngustă în jurul lor, ca să se vadă.
  if (hi - lo < 0.4) {
    lo = Math.max(0, Math.min((lo + hi) / 2 - 0.2, 9.6));
    hi = lo + 0.4;
  }
  const cuts = [...new Set([0, 3.8, 6.8, 10, lo, hi].map((x) => Math.round(x * 10) / 10))].sort((x, y) => x - y);
  let cells = '';
  for (let i = 0; i < cuts.length - 1; i++) {
    const [from, to] = [cuts[i], cuts[i + 1]];
    const zone = from >= 6.8 ? 'red' : from >= 3.8 ? 'yellow' : 'green';
    const solid = from >= lo - 1e-9 && to <= hi + 1e-9;
    cells += cell(Math.round((to - from) * 100) / 10, solid ? RISK[zone].fill : RISK[zone].soft, solid ? '' : `lt-chip-${zone}`);
  }
  const end = (n, pad) => `<td width="14" class="lt-muted" style="${fs(11, 12, `color:${C.muted};${pad}`)}">${n}</td>`;
  return table(`<tr>${end(0, 'padding-right:6px')}<td>${barTable(cells, 'border-radius:5px;overflow:hidden')}</td>${end(10, 'padding-left:6px;text-align:right')}</tr>`, 'margin:16px 0 5px');
}

/** „Gemini 8,0 · Claude 5,0 · ChatGPT 7,0 · acord parțial”, cu fiecare scor în culoarea nivelului lui. */
function modelsLine(models, agreement) {
  if (!models.length) return '';
  const items = models.map((m) => `${m.name}&nbsp;${strong(fmtScore(m.score), `lt-text-${m.level}`, RISK[m.level].text)}`);
  const tail = agreement?.label && agreement.tone !== 'single' ? ` · ${esc(agreement.label)}` : '';
  return `<p class="lt-muted" style="margin:0;${fs(13, 19, `color:${C.muted}`)}">${items.join(' · ')}${tail}</p>`;
}

const tag = (label) =>
  `<span class="lt-sunken" style="display:inline-block;padding:1px 9px;border-radius:999px;background:${C.sunken};${fs(12, 20, 'white-space:nowrap')}">${esc(label)}</span>`;

function groupsLine(groups) {
  if (!groups?.length) return '';
  return `<p style="margin:12px 0 0;${fs(13, 26)}">${muted('Îi privește pe:')} ${groups.slice(0, 3).map(tag).join(' ')}</p>`;
}

/**
 * Balanța: cât cântăresc, după importanță, prevederile bune (stânga, verde) și problemele (dreapta, roșu), ca pe cardurile
 * site-ului; acolo fiecare prevedere e o bucată, aici sunt două bucăți, ca e-mailul să rămână scurt.
 */
export function balanceBlock(b, href) {
  if (!b) return '';
  const good = b.good.reduce((x, y) => x + y, 0);
  const bad = b.bad.reduce((x, y) => x + y, 0);
  const total = good + bad || 1;
  const pct = (w) => Math.max(3, Math.round((w / total) * 1000) / 10);
  const bar = barTable(`${good ? cell(pct(good), RISK.green.fill, '', 8) : ''}${good && bad ? '<td width="4">&nbsp;</td>' : ''}${bad ? cell(pct(bad), RISK.red.fill, '', 8) : ''}`, 'margin:6px 0 0');
  const n = (k, one, many, lvl) => `<span class="lt-text-${lvl}" style="color:${RISK[lvl].text}">${k === 1 ? one : `${k} ${many}`}</span>`;
  const counts = `<a href="${esc(href)}" class="lt-link" style="${linkStyle}">${n(b.good.length, '1 bună', 'bune', 'green')} · ${n(b.bad.length, '1 rea', 'rele', 'red')}</a>`;
  return `<p style="margin:16px 0 0;${fs(14, 20)}">${strong(esc(b.verdict))} ${muted('·')} ${counts}</p>${bar}${
    b.worst ? `<p style="margin:8px 0 0;${fs(14, 21)}">${strong('Cel mai grav:', 'lt-text-red', RISK.red.text)} ${esc(clip(b.worst, 190))}</p>` : ''
  }`;
}

/** Semnalele care schimbă ce faci cu proiectul; fiecare apare doar dacă există. */
function signals(v) {
  const out = [];
  if (v.opinions?.length) out.push(['Aviz negativ', esc(v.opinions.map((o) => o.short).join(', '))]);
  if (v.errors?.length) out.push([v.errors.length === 1 ? 'Greșeală în text, confirmată' : 'Greșeli în text, confirmate', esc(clip(v.errors[0], 160)) + (v.errors.length > 1 ? ` (și încă ${v.errors.length - 1})` : '')]);
  if (v.urgency) out.push([v.urgency === 'approved' ? 'Urgență aprobată' : 'Urgență cerută', 'Senatul poate închide consultarea mai devreme.']);
  if (v.overlaps?.length) out.push(['Aceeași prevedere o schimbă și', v.overlaps.map((o) => a(o.url, esc(o.label))).join(', ')]);
  return out.map(([lead, html]) => `<p style="margin:8px 0 0;${fs(14, 21)}">${strong(`${lead}:`)} ${html}</p>`).join('');
}

function pressRows(v) {
  if (!v.press?.length) return '';
  const rows = v.press
    .map(
      (p) => `<tr><td class="lt-line" style="padding:8px 0;border-top:1px solid ${C.line}"><a href="${esc(p.url)}" class="lt-ink" style="font-family:${SERIF};${fs(15, 21, `color:${C.ink};text-decoration:none`)}">${esc(p.title)}</a><br>${muted(
        `${esc(p.outlet)}${p.date ? ` · ${esc(p.date)}` : ''}${p.stance ? ` · ${strong(esc(p.stance))}` : ''}`,
        ';font-size:12px;line-height:18px',
      )}</td></tr>`,
    )
    .join('');
  const more = v.pressCount > v.press.length ? `<p class="lt-muted" style="margin:4px 0 0;${fs(12, 18, `color:${C.muted}`)}">Încă ${countWord(v.pressCount - v.press.length, 'articol', 'articole')} pe ${a(v.urls.press, 'pagina proiectului')}.</p>` : '';
  return `<p class="lt-muted" style="margin:16px 0 2px;${fs(12, 18, `color:${C.muted};font-weight:600;letter-spacing:.04em;text-transform:uppercase`)}">Nou în presă</p>${table(rows)}${more}`;
}

/** Ce mai e pe pagina proiectului, într-un rând: cum s-ar modifica legea și presa (dacă nu e deja listată mai sus). */
function moreLine(v) {
  const items = [];
  // Titlul secțiunii de pe pagină, fără numărul articolelor de lege: lângă „N articole în presă” s-ar citi ca tot presă.
  if (v.simulare) items.push(a(v.urls.sim, 'cum s-ar modifica legea'));
  if (v.pressCount && !v.press?.length) items.push(a(v.urls.press, countWord(v.pressCount, 'articol în presă', 'articole în presă')));
  if (!items.length) return '';
  return `<p class="lt-muted" style="margin:12px 0 0;${fs(13, 20, `color:${C.muted}`)}">Pe pagina lui: ${items.join(' · ')}</p>`;
}

/** Câte zile mai sunt, în celula-plăcuță din rândul acțiunilor: „29 / de zile rămase”, „Mâine / ultima zi”, „Azi / ultima zi”. */
export function countdown(days) {
  const [big, small] = days === 0 ? ['Azi', 'ultima zi'] : days === 1 ? ['Mâine', 'ultima zi'] : [String(days), countWord(days, 'zi rămasă', 'zile rămase').replace(/^\d+ /, '')];
  return `<td class="lt-blk lt-sunken" width="1%" bgcolor="${C.sunken}" style="padding:6px 14px 7px;border-radius:10px;text-align:center;white-space:nowrap"><span class="lt-ink" style="font-family:${SERIF};${fs(24, 28, `font-weight:600;color:${C.ink}`)}">${big}</span><br>${muted(small, ';font-size:12px;line-height:16px')}</td>`;
}

// Pe telefon, butoanele țin toată lățimea cardului (lt-wide), ca să le nimerești ușor cu degetul.
const btnLink = `display:inline-block;font-weight:600;text-decoration:none;border-radius:8px;white-space:nowrap;${fs(15, 20)}`;
const btnTable = (td) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="lt-wide"><tr>${td}</tr></table>`;

/** Buton cu contur, pentru a doua acțiune. */
export function outlineButton(href, label) {
  return btnTable(`<td class="lt-btn2" style="border:1px solid ${C.brand};border-radius:8px"><a href="${esc(href)}" class="lt-btn2-a lt-wide-a" style="${btnLink};padding:13px 18px;color:${C.brand}">${esc(label)}</a></td>`);
}

/** Buton plin, ca button() din email/layout.mjs, fără font: îl ia de la card. */
function fullButton(href, label) {
  return btnTable(`<td class="lt-btn" bgcolor="${C.brand}" style="border-radius:8px"><a href="${esc(href)}" class="lt-btn-a lt-wide-a" style="${btnLink};padding:14px 20px;color:${C.onBrand}">${esc(label)}</a></td>`);
}

/** Acțiunile: la riscul moderat și ridicat, obiecția întâi; la riscul redus, proiectul întâi. */
export function actions(v) {
  return v.level === 'green'
    ? [
        ['Vezi proiectul', v.urls.bill],
        ['Spune-ți părerea', v.urls.kit],
      ]
    : [
        ['Trimite o obiecție', v.urls.kit],
        ['Vezi proiectul', v.urls.bill],
      ];
}

function ctaRow(v) {
  const [[l1, h1], [l2, h2]] = actions(v);
  // Pe telefon, plăcuța și butoanele stau una sub alta (lt-blk), cu spațiul dat de lt-gap.
  return table(
    `<tr>${countdown(v.days)}<td class="lt-blk lt-gap" width="14" style="font-size:0;line-height:0">&nbsp;</td><td class="lt-blk lt-gap" width="1%" style="padding:0 10px 0 0">${fullButton(h1, l1)}</td><td class="lt-blk">${outlineButton(h2, l2)}</td></tr>`,
    'margin:18px 0 0',
  );
}

// --- cardul și rândul --------------------------------------------------------------------------------

/**
 * Cardul întreg. `v`: { id, title, oneLiner, level, score, days, until, urls: { bill, kit, sim, press, balance }, models,
 * agreement, groups, balance, opinions, errors, overlaps, urgency, press, pressCount, simulare, note }. `note` e fraza de
 * deasupra titlului: de când știi de proiect sau pe unde a trecut.
 */
export function alertCard(v) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="lt-surface lt-top-${v.level}" style="margin:0 0 16px;border:1px solid ${C.line};border-top:4px solid ${RISK[v.level].fill};border-radius:12px;background:${C.surface}">
<tr><td class="lt-card lt-body" style="padding:16px 20px 20px;${base(15, 23)}">
<p style="margin:0 0 10px;${fs(13, 20)}">${chip(v.level, v.score)} ${muted(`&nbsp;<span style="white-space:nowrap">${esc(v.id)}</span> · ${nbsp(esc(v.until))}`)}</p>
${v.note ? `<p class="lt-ink" style="margin:0 0 8px;${fs(13, 19, `color:${C.ink};font-weight:600`)}">${esc(v.note)}</p>` : ''}
<a href="${esc(v.urls.bill)}" class="lt-ink" style="font-family:${SERIF};${fs(20, 26, `color:${C.ink};text-decoration:none`)}">${esc(v.title)}</a>
${v.oneLiner ? `<p style="margin:8px 0 0">${esc(v.oneLiner)}</p>` : ''}
${gauge(v.models, v.score)}${modelsLine(v.models, v.agreement)}${groupsLine(v.groups)}${balanceBlock(v.balance, v.urls.balance)}${signals(v)}${pressRows(v)}${moreLine(v)}
${ctaRow(v)}
</td></tr></table>`;
}

/** Semnalele pe scurt, pentru rândul unui proiect și pentru textul simplu. */
function shortSignals(v) {
  const out = [];
  if (v.opinions?.length) out.push(`aviz negativ: ${v.opinions.map((o) => o.short).join(', ')}`);
  if (v.errors?.length) out.push(v.errors.length === 1 ? 'greșeală confirmată în text' : `${v.errors.length} greșeli confirmate în text`);
  if (v.urgency) out.push(v.urgency === 'approved' ? 'urgență aprobată' : 'urgență cerută');
  if (v.overlaps?.length) out.push(`aceeași prevedere ca ${v.overlaps.map((o) => o.label).join(', ')}`);
  return out;
}

/** Un proiect pe un rând: scorul, titlul și, dedesubt, numărul, termenul și semnalele. */
export function alertRow(v) {
  const r = RISK[v.level];
  const meta = [`<span style="white-space:nowrap">${esc(v.id)}</span>`, nbsp(esc(v.daysShort)), ...shortSignals(v).map(esc)];
  if (v.pressCount) meta.push(`${countWord(v.pressCount, 'articol', 'articole')} în presă`);
  if (v.noteShort) meta.push(esc(v.noteShort));
  return `<tr><td width="64" valign="top" class="lt-line" style="padding:13px 12px 12px 0;border-top:1px solid ${C.line}"><span class="lt-chip-${v.level}" style="display:block;padding:2px 0;border-radius:6px;background:${r.soft};color:${r.text};${fs(13, 18, 'font-weight:600;text-align:center;white-space:nowrap')}">${GLYPH[v.level]}&nbsp;${fmtScore(v.score)}</span></td><td valign="top" class="lt-line" style="padding:12px 0;border-top:1px solid ${C.line}"><a href="${esc(v.urls.bill)}" class="lt-ink" style="font-family:${SERIF};${fs(16, 22, `color:${C.ink};text-decoration:none`)}">${esc(v.title)}</a><br><span class="lt-muted" style="${fs(13, 19, `color:${C.muted}`)}">${meta.join(' · ')}</span></td></tr>`;
}

/** Rândurile, într-un tabel care le dă fontul o singură dată. */
export const rowsTable = (rows) => table(rows.join(''), `font-family:${SANS}`);

/**
 * Bara proiectelor noi după risc, cu legenda: cât din ediție e ridicat, moderat, redus. `counts`: { red, yellow, green }.
 * Doar când sunt cel puțin două niveluri.
 */
export function riskStrip(counts, label) {
  const levels = ['red', 'yellow', 'green'].filter((l) => counts[l]);
  // Un singur nivel: bara ar fi dintr-o bucată, iar cardurile spun deja riscul.
  if (levels.length < 2) return '';
  const total = levels.reduce((n, l) => n + counts[l], 0);
  const cells = levels.map((l) => cell(Math.max(3, Math.round((counts[l] / total) * 1000) / 10), RISK[l].fill)).join('');
  const legend = levels
    .map((l) => `<span style="white-space:nowrap"><span class="lt-text-${l}" style="color:${RISK[l].fill}">${GLYPH[l]}</span>&nbsp;${strong(String(counts[l]))}&nbsp;${SHORT[l]}</span>`)
    .join(' &nbsp;&nbsp; ');
  return `<p class="lt-muted" style="margin:6px 0 8px;font-family:${SANS};${fs(12, 18, `color:${C.muted};font-weight:600;letter-spacing:.04em;text-transform:uppercase`)}">${esc(label)}</p>
${barTable(cells, 'border-radius:5px;overflow:hidden')}
<p class="lt-body" style="margin:8px 0 4px;font-family:${SANS};${fs(14, 22, `color:${C.body}`)}">${legend}</p>`;
}

// --- text simplu ---------------------------------------------------------------------------------

/** Cardul în text simplu: aceleași rânduri, fără grafică. */
export function alertCardText(v) {
  const lines = [`- ${v.title}`, `  ${RISK[v.level].label} ${fmtScore(v.score)} · ${v.id} · ${v.deadline}`];
  if (v.note) lines.push(`  ${v.note}`);
  if (v.oneLiner) lines.push(`  ${v.oneLiner}`);
  if (v.models.length > 1) lines.push(`  Modelele: ${v.models.map((m) => `${m.name} ${fmtScore(m.score)}`).join(' · ')}${v.agreement?.label ? ` (${v.agreement.label})` : ''}`);
  if (v.groups?.length) lines.push(`  Îi privește pe: ${v.groups.slice(0, 3).join(', ')}`);
  if (v.balance)
    lines.push(
      `  Ce e bine și ce strică: ${v.balance.verdict} (${v.balance.good.length} bune, ${v.balance.bad.length} rele).${v.balance.worst ? ` Cel mai grav: ${clip(v.balance.worst, 190)}` : ''}`,
    );
  if (v.opinions?.length) lines.push(`  Aviz negativ: ${v.opinions.map((o) => o.name).join(', ')}`);
  for (const e of v.errors ?? []) lines.push(`  Greșeală în text, confirmată: ${e}`);
  if (v.urgency) lines.push(`  ${v.urgency === 'approved' ? 'Urgență aprobată' : 'Urgență cerută'}: Senatul poate închide consultarea mai devreme.`);
  if (v.overlaps?.length) lines.push(`  Aceeași prevedere o schimbă și: ${v.overlaps.map((o) => `${o.label} (${o.url})`).join(', ')}`);
  for (const p of v.press ?? []) lines.push(`  În presă: ${p.title} (${p.outlet}${p.stance ? `, ${p.stance.toLowerCase()}` : ''}) ${p.url}`);
  if (v.simulare) lines.push(`  Cum s-ar modifica legea: ${v.urls.sim}`);
  for (const [label, href] of actions(v)) lines.push(`  ${label}: ${href}`);
  return lines.join('\n');
}

/** Rândul scurt în text simplu. */
export function alertRowText(v) {
  const extra = [...shortSignals(v), ...(v.pressCount ? [countWord(v.pressCount, 'articol', 'articole') + ' în presă'] : []), ...(v.noteShort ? [v.noteShort] : [])];
  return `- ${v.title}\n  ${RISK[v.level].label} ${fmtScore(v.score)} · ${v.id} · ${v.deadline}${extra.length ? ` · ${extra.join(' · ')}` : ''}\n  ${v.urls.bill}`;
}
