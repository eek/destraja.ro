#!/usr/bin/env node
// Ediția zilnică a alertelor pe e-mail, după actualizarea de dimineață (straja-daily).
//
// Compară datele de azi cu data/digests/state.json (ce au primit deja abonații) și scrie câte o ediție
// pentru fiecare nivel: all (tot, cu rezumat), yellow (risc moderat și ridicat), red (doar risc ridicat).
// Un nivel primește e-mail doar dacă are ceva nou: un proiect intrat în consultare sau concluzia corectată a unui proiect
// încă deschis. Consultările care se închid în cel mult 3 zile însoțesc o ediție, dar nu pornesc una; ce a fost amintit se
// ține pe fiecare nivel (alert-facts.mjs, remindedOn). Niciodată tot ce e deschis: fără state.json (prima rulare, evidență
// pierdută) doar notează ce există acum și nu trimite nimic.
//
// Presa nu trimite e-mailuri: articolele apar doar lângă proiectul despre care scriu, în cardul unui proiect nou
// sau al unuia cu termenul aproape. Un articol despre alt proiect rămâne pe pagina proiectului.
//
// Trimiterea o face Worker-ul (POST /api/digest, cu DIGEST_TOKEN din .env); adresele abonaților nu
// ajung pe acest calculator. Previzualizările rămân în ops/digest/ (ignorat de git).
//
//   node scripts/straja-digest.mjs           doar previzualizare, nu schimbă nimic
//   node scripts/straja-digest.mjs --send    trimite și actualizează state.json
//   --local                                  trimite prin wrangler dev (http://127.0.0.1:8787), cu evidența în .cache/
//   --day=AAAA-LL-ZZ                         altă zi decât azi (pentru teste)
//   --anunt=<nume>                           un anunț scris de mână, din email/anunturi/<nume>.md: îl primesc toate
//                                            nivelurile, înaintea noutăților zilei (dacă sunt)
//   --tot                                    trimite ediția și când evidența e veche (vezi mai jos)
//   --de-azi                                 fără e-mail: notează ce există acum, ca următoarea ediție să cuprindă doar
//                                            ce apare de aici înainte (termenele care se închid se anunță în continuare)
//   --stare=<fișier>                         previzualizare față de altă evidență decât data/digests/state.json (de exemplu
//                                            git show <commit>:data/digests/state.json), ca să refaci o ediție trecută
//
// Pauză: o dată AAAA-LL-ZZ în .cache/email-paused-until oprește trimiterea până în ziua aceea inclusiv. Evidența nu se
// mută, așa că prima ediție de după pauză cuprinde și noutățile din zilele oprite.
//
// Date de ieri: --send trimite doar dacă lista Senatului a fost citită azi (straja-sync.mjs notează ziua în
// .cache/senat-sync-day). Altfel se oprește cu eroare, fără să mute evidența, iar noutățile pleacă la ediția următoare.
//
// Evidență veche: după mai mult de 7 zile fără nicio ediție (o pauză, o oprire rămasă nerezolvată), --send nu mai trimite
// de la sine tot ce s-a strâns, la toată lista. Se oprește cu eroare și cere o alegere: --anunt=<nume> (un anunț care
// explică, apoi noutățile), --tot (ediția strânsă, așa cum e) sau --de-azi (nimic, și o luăm de la zi).
//
// O ediție oprită pe drum (serviciul de e-mail, rețeaua) se reia cu aceeași comandă în aceeași zi, sau mai târziu cu
// --send --day=<ziua ei>: Worker-ul ține minte ediția și cine a primit-o, iar data/digests/pending.json ține minte ce
// cuprindea (și anunțul ei, dacă a avut unul), ca evidența să se mute exact la ea. Actualizarea zilnică o reia singură, cu
// ziua ei, înaintea ediției de azi, care așteaptă până pleacă cea veche. Pauza de mai sus se uită la ziua în care
// trimitem, nu la ziua ediției, deci o ediție veche poate pleca după ce pauza s-a terminat.
//
// Cardurile (email/alert-bill.mjs): întregi pentru orice proiect cu risc ridicat și pentru cele moderate care contează cel
// mai mult azi, adică termenele care se închid și primele proiecte noi (alert-facts.mjs, rowsFor); restul apar pe câte un
// rând. Gmail taie mesajele de peste ~102 KB: o ediție care ar trece de HTML_BUDGET mai trece carduri pe rânduri, începând
// cu riscul cel mai mic.
//
// Un proiect care revine (termenul se închide) spune când a fost în alerte prima dată, din câmpul `sent` al evidenței
// (pentru proiectele de dinainte de el, din stările salvate în git); unul care a trecut întâi prin Camera Deputaților o spune.

import fs from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { C, LEVELS, RISK, SANS, SERIF, SITE, button, emailLayout, esc, footerHtml } from '../email/layout.mjs';
import { ALERT_CSS, alertCard, alertCardText, alertRow, alertRowText, countWord, riskStrip, rowsTable } from '../email/alert-bill.mjs';
// Aceeași regulă ca pe site pentru poziția unui articol (Node rulează TypeScript-ul fără compilare: press.ts importă doar tipuri).
import { pressArticle, STANCE } from '../src/lib/press.ts';
// Fraza de pe site pentru o greșeală confirmată în text (fișierul nu importă nimic).
import { billHeadline } from '../src/lib/trimiteri-shared.ts';
import {
  agreementOf,
  articleDay,
  balanceOf,
  byRiskThenDays,
  byRiskThenScore,
  correctionLines,
  correctionOf,
  modelsOf,
  negativeOpinions,
  remindedAfter,
  remindedOn,
  routeOf,
  rowsFor,
  senateRegistered,
  sentFromHistory,
  shorten,
  summaryLine,
  trimiteriOf,
} from './lib/alert-facts.mjs';
import { Inputs, checkBalance } from './lib/fresh.mjs';
import { cameraStats } from './lib/camera-stats.mjs';
import { writeFileAtomic } from './lib/atomic.mjs';
import { guardArgs } from './lib/args.mjs';

guardArgs(import.meta.url, ['--send', '--local', '--images', '--tot', '--de-azi', '--day=', '--stare=', '--anunt=']);

// „Cum s-ar modifica legea” vine din același cod ca pe pagina proiectului (src/lib/simulare-data.ts), care citește datele
// din directorul curent și importă fără extensii: ts-resolve le găsește.
register('./lib/ts-resolve.mjs', import.meta.url);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const STATE_FILE = path.join(DATA, 'digests', 'state.json');
// Testele locale țin evidența separat, ca să nu marcheze ca trimisă ediția reală a zilei.
const LOCAL_STATE_FILE = path.join(ROOT, '.cache', 'digest-state-local.json');
const OUT_DIR = path.join(ROOT, 'ops', 'digest');
const argv = process.argv.slice(2);
const args = new Set(argv);
const SEND = args.has('--send');
const LOCAL = args.has('--local');
const API = LOCAL ? 'http://127.0.0.1:8787' : SITE;
// Previzualizare din altă evidență (de exemplu cea din git, de dinaintea unei ediții trecute); niciodată la trimitere.
const STATE_OVERRIDE = argv.find((a) => a.startsWith('--stare='))?.slice(8) ?? null;
if (STATE_OVERRIDE && SEND) throw new Error('--stare= e doar pentru previzualizare, fără --send');
const stateFile = STATE_OVERRIDE ? path.resolve(STATE_OVERRIDE) : LOCAL ? LOCAL_STATE_FILE : STATE_FILE;
// Ediția începută și neterminată: { day, state, levels }.
const pendingFile = LOCAL ? path.join(ROOT, '.cache', 'digest-pending-local.json') : path.join(DATA, 'digests', 'pending.json');
const DAY = argv.find((a) => a.startsWith('--day='))?.slice(6) ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());

const PAUSE_FILE = path.join(ROOT, '.cache', 'email-paused-until');
// Ziua ultimei sincronizări reușite a listei Senatului (scripts/straja-sync.mjs).
const SYNC_DAY_FILE = path.join(ROOT, '.cache', 'senat-sync-day');
const ANUNT = argv.find((a) => a.startsWith('--anunt='))?.slice(8) ?? null;
const ANUNT_DIR = path.join(ROOT, 'email', 'anunturi');
// De la câte zile fără ediție nu mai trimitem de la sine ce s-a strâns: un weekend lung încape, o pauză nu.
const MAX_GAP_DAYS = 7;
// Gmail taie HTML-ul de peste ~102 KB, cu tot cu linkurile de dezabonare din subsol; linkurile personale îl mai lungesc puțin.
const HTML_BUDGET = 80_000;
const CLOSING_DAYS = 3;
// Lângă un proiect apar doar articolele din ultimele zile.
const PRESS_MAX_AGE_DAYS = 7;
// Sub cardul unui proiect scos în față, doar primele articole despre el; restul sunt pe pagina lui.
const OWN_PRESS_SHOWN = 3;
const LEVEL_KEYS = ['all', 'yellow', 'red'];
const MATCHES = { all: () => true, yellow: (r) => r === 'red' || r === 'yellow', red: (r) => r === 'red' };

// --- utilitare (aceleași reguli ca src/lib/format.ts) --------------------------------------------

function loadDotEnv() {
  const file = path.join(ROOT, '.env');
  const env = {};
  if (!fs.existsSync(file)) return env;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return env;
}

const parseDeadline = (s) => {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
  return m ? Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : NaN;
};
const dayUtc = (iso) => Date.UTC(...iso.split('-').map((n, i) => Number(n) - (i === 1 ? 1 : 0)));
const daysTo = (t) => Math.round((t - dayUtc(DAY)) / 86_400_000);
const formatDay = (t, opts) => new Intl.DateTimeFormat('ro-RO', { timeZone: 'UTC', ...opts }).format(t);
/** „ultima zi: azi, 21 decembrie”, „mai ai 5 zile, până pe 26 decembrie”. */
const untilText = (t) => {
  const when = formatDay(t, { day: 'numeric', month: 'long' });
  const days = daysTo(t);
  if (days === 0) return `ultima zi: azi, ${when}`;
  if (days === 1) return `ultima zi: mâine, ${when}`;
  return `mai ai ${countWord(days, 'zi', 'zile')}, până pe ${when}`;
};
const deadlineText = (b) => untilText(parseDeadline(b.consultationDeadline));
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function cleanTitle(title, outlet, domain) {
  const site = domain.replace(/^www\./, '').split('.')[0].toLowerCase();
  const tail = title.match(/\s+[-–|·]\s*([^-–|·]+)$/);
  if (tail && (tail[1].toLowerCase().includes(site) || tail[1].trim().toLowerCase() === outlet.toLowerCase())) return title.slice(0, tail.index).trim();
  return title.trim();
}

const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback);
// Eticheta merge înainte de #, altfel browserul o tratează ca parte din ancoră.
const track = (url) => {
  const [base, hash] = url.split('#');
  return `${base}${base.includes('?') ? '&' : '?'}utm_source=alerte&utm_medium=email&utm_campaign=${DAY}${hash ? `#${hash}` : ''}`;
};
const billUrl = (b, hash = '') => track(`${SITE}/legi/${b.slug}${hash ? `#${hash}` : ''}`);

// --- datele ----------------------------------------------------------------------------------------

/** Câte articole are proiectul pe pagina lui: aceleași reguli ca getBillNews din src/lib/bills.ts. */
function pressCount(news) {
  const seen = new Set();
  const items = [...(news.articles ?? []).map((it) => [it, true]), ...(news.pending ?? []).map((it) => [it, false])];
  for (const [item, listed] of items) {
    const title = cleanTitle(item.title, item.outlet, item.domain);
    const key = `${item.domain.replace(/^(www|m|amp)\./, '')}|${title.toLowerCase()}`;
    if (!seen.has(key) && pressArticle(item, listed, title)) seen.add(key);
  }
  return seen.size;
}

async function loadBills() {
  const oneLiners = readJson(path.join(DATA, 'citizen-one-liners.json'), {});
  const trimiteri = readJson(path.join(DATA, 'trimiteri.json'), null);
  const inputs = new Inputs(ROOT);
  // Codul paginii citește datele din directorul curent (process.cwd()).
  process.chdir(ROOT);
  const { getSimulare } = await import('../src/lib/simulare-data.ts');
  const bills = [];
  for (const raw of readJson(path.join(DATA, 'senat-bills.json'), [])) {
    const analysis = readJson(path.join(DATA, 'analyses', `${raw.slug}.json`), null);
    if (!analysis) continue; // pe site apare abia după analiză; la fel și în e-mail
    const c = analysis.consensus;
    const news = readJson(path.join(DATA, 'news', `${raw.slug}.json`), { articles: [] });
    const days = daysTo(parseDeadline(raw.consultationDeadline));
    const models = modelsOf(analysis.council);
    const bill = {
      id: raw.id,
      slug: raw.slug,
      consultationDeadline: raw.consultationDeadline,
      days,
      level: c.riskLevel,
      score: c.riskScore,
      title: c.plainTitle,
      // O frază scurtă sub titlu (summaryLine); explicația întreagă e pe pagina proiectului. Frazele scrise de mână la
      // lansare sunt ale analizelor de atunci: ca pe site (src/lib/bills.ts), nu le punem lângă o analiză refăcută cu tot
      // textul (are coverage).
      oneLiner: summaryLine({ ...c, citizenOneLiner: c.citizenOneLiner ?? (analysis.coverage ? null : oneLiners[raw.slug]) }),
      corrections: analysis.corrections ?? [],
      articles: news.articles ?? [],
    };
    // Restul îl arată doar cardurile proiectelor încă deschise.
    if (days >= 0) {
      const balance = readJson(path.join(DATA, 'analyses', 'balance', `${raw.slug}.json`), null);
      const stale = checkBalance(inputs, raw.slug);
      const simulare = await getSimulare(raw.slug).catch(() => null);
      Object.assign(bill, {
        models,
        agreement: agreementOf(models),
        groups: c.affectedGroups ?? [],
        balance: balanceOf(balance, c.riskLevel, Array.isArray(stale) && stale.length > 0),
        opinions: negativeOpinions(raw.timeline),
        ...trimiteriOf(trimiteri, `/legi/${raw.slug}`, billHeadline),
        urgency: raw.emergencyApproved ? 'approved' : raw.emergencyRequested ? 'requested' : null,
        route: routeOf(readJson(path.join(DATA, 'camera', `${raw.slug}.json`), null), senateRegistered(raw.timeline)),
        pressCount: pressCount(news),
        simulare: simulare ? simulare.acts.reduce((n, a) => n + a.articles.length, 0) : 0,
      });
    }
    bills.push(bill);
  }
  return bills;
}

/**
 * Ce știu abonații după ediția de azi; la prima rulare, tot ce există deja. `featured` sunt proiectele scoase în față
 * azi: doar articolele lor se notează ca arătate, ca presa despre celelalte să poată apărea când le vine termenul.
 * `closing`: termenele arătate, pe niveluri. `corrections`: corecturile arătate; una care n-a încăput în nicio ediție
 * (proiect închis, nimic altceva nou) o însoțește pe următoarea.
 * `sent`: ziua și nivelul de risc cu care a plecat fiecare proiect deschis prima dată, ca proiect nou (`sentNow` sunt cele
 * de azi); ediția în care revine (termenul se închide) spune de când știi de el.
 */
function snapshot(bills, state, { closing = {}, featured = bills, corrections = bills.flatMap((b) => b.corrections.map((c) => c.reportId)), sentBefore = state.sent ?? {}, sentNow = [] } = {}) {
  const open = bills.filter((b) => b.days >= 0);
  const isOpen = (id) => open.some((b) => b.id === id);
  const sent = { ...sentBefore };
  for (const b of sentNow) sent[b.id] ??= { day: DAY, level: b.level };
  return {
    day: DAY,
    bills: Object.fromEntries(bills.map((b) => [b.id, b.level])),
    articles: [...new Set([...state.articles, ...featured.flatMap((b) => b.articles.map((a) => a.url))])],
    corrections: [...new Set([...state.corrections, ...corrections])],
    // Ținem minte doar proiectele încă deschise, ca fișierul să nu crească la nesfârșit.
    ...remindedAfter(state, closing, isOpen),
    sent: Object.fromEntries(Object.entries(sent).filter(([id]) => isOpen(id))),
  };
}

function collect(bills, state) {
  const open = bills.filter((b) => b.days >= 0);
  const pressSince = new Date(dayUtc(DAY) - PRESS_MAX_AGE_DAYS * 86_400_000).toISOString().slice(0, 10);

  const newBills = open.filter((b) => !(b.id in state.bills));
  // Termenele care se închid, câtă vreme mai e un nivel care nu le-a primit.
  const closing = open.filter((b) => b.days <= CLOSING_DAYS && !newBills.includes(b) && LEVEL_KEYS.some((l) => MATCHES[l](b.level) && !remindedOn(state, l).includes(b.id)));
  const featured = [...newBills, ...closing];
  const seenArticles = new Set(state.articles);
  const press = [];
  const seenKeys = new Set();
  for (const b of featured) {
    for (const a of b.articles) {
      // Fără dată nu știm că e nou, deci nu intră la „Nou în presă”; pe pagina proiectului rămâne.
      const day = articleDay(a);
      if (seenArticles.has(a.url) || !day || day < pressSince) continue;
      const title = cleanTitle(a.title, a.outlet, a.domain);
      const key = `${a.domain.replace(/^(www|m|amp)\./, '')}|${title.toLowerCase()}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      const shown = pressArticle(a, true, title);
      press.push({ ...a, publishedAt: day, title, bill: b, stance: shown?.stance ?? null, release: shown?.release ?? false });
    }
  }
  press.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.bill.score - a.bill.score);
  const seenCorrections = new Set(state.corrections);
  // O singură notă pe proiect, cu toate secțiunile corectate.
  const corrections = bills
    .map((b) => correctionOf(b, b.corrections.filter((c) => !seenCorrections.has(c.reportId))))
    .filter((c) => c.ids.length);
  // Evidențele de dinainte de câmpul `sent` îl capătă din stările salvate în git.
  const sent = state.sent ?? sentFromHistory(ROOT, DAY, state);

  return { open, newBills, closing, press, corrections, sent, state };
}

// --- HTML ----------------------------------------------------------------------------------------

const P = (html, extra = '') => `<p class="lt-body" style="margin:0 0 14px;font-family:${SANS};font-size:16px;line-height:26px;color:${C.body};${extra}">${html}</p>`;
const H2 = (text) =>
  `<h2 class="lt-ink lt-line" style="margin:30px 0 14px;padding-top:26px;border-top:1px solid ${C.line};font-family:${SERIF};font-size:22px;font-weight:400;line-height:28px;color:${C.ink}">${esc(text)}</h2>`;
const linkStyle = `color:${C.link};text-decoration:underline`;
// Poziția față de proiect, unde cititorii presei sunt de acord; neutrele nu le marcăm, ca pe cardul de pe site.
// Un comunicat preluat ca știre e „Doar comunicat”, ca pe site (src/lib/press.ts), nu o poziție.
const stanceLabel = (a) => (a.release ? 'Doar comunicat' : a.stance && a.stance !== 'neutral' ? STANCE[a.stance].label : null);

const SHORT_LEVEL = { red: 'ridicat', yellow: 'moderat', green: 'redus' };
const dayLong = (iso) => formatDay(dayUtc(iso), { day: 'numeric', month: 'long' });

/**
 * Fraza de deasupra titlului, pentru un proiect care nu e chiar nou pentru cititor: termenul i se închide și a mai fost în
 * alerte (din ce zi), sau a crescut riscul de atunci și abia acum intră pe nivelul lui; ori a trecut deja prin Camera
 * Deputaților. `short` e varianta pentru rândul scurt.
 */
function noteOf(b, level, sent) {
  const first = sent[b.id];
  if (b.days <= CLOSING_DAYS && first && first.day < DAY) {
    if (MATCHES[level](first.level)) return { note: `A fost în alerta din ${dayLong(first.day)}; acum se închide consultarea.`, short: `în alerta din ${dayLong(first.day)}` };
    return { note: `Nou pe nivelul tău: riscul a crescut de la ${SHORT_LEVEL[first.level]} la ${SHORT_LEVEL[b.level]}.`, short: `riscul a crescut de la ${SHORT_LEVEL[first.level]}` };
  }
  if (b.route) {
    const how = b.route.vote === 'adoptat' ? `A trecut de Camera Deputaților pe ${dayLong(b.route.date)}` : `Camera Deputaților l-a respins pe ${dayLong(b.route.date)}`;
    return { note: `${how}; ${b.route.decides === 'senat' ? 'acum decide Senatul' : 'acum e la Senat'}.`, short: b.route.vote === 'adoptat' ? 'trecut de Cameră' : 'respins de Cameră' };
  }
  return { note: null, short: null };
}

/** Tot ce arată cardul sau rândul unui proiect (email/alert-bill.mjs), cu linkurile etichetate pentru ediția de azi. */
function billView(b, level, { press = [], sent = {} } = {}) {
  const when = formatDay(parseDeadline(b.consultationDeadline), { day: 'numeric', month: 'long' });
  const { note, short } = noteOf(b, level, sent);
  const shown = press.slice(0, OWN_PRESS_SHOWN);
  return {
    id: b.id,
    title: b.title,
    oneLiner: b.oneLiner,
    level: b.level,
    score: b.score,
    days: b.days,
    until: `consultare până pe ${when}`,
    deadline: deadlineText(b),
    daysShort: b.days === 0 ? 'ultima zi: azi' : b.days === 1 ? 'ultima zi: mâine' : `mai ai ${countWord(b.days, 'zi', 'zile')}`,
    urls: { bill: billUrl(b), kit: billUrl(b, 'kit-actiune'), sim: billUrl(b, 'simulare'), press: billUrl(b, 'presa'), balance: billUrl(b, 'bine-rau') },
    models: b.models ?? [],
    agreement: b.agreement ?? null,
    groups: b.groups ?? [],
    balance: b.balance ?? null,
    opinions: b.opinions ?? [],
    errors: b.errors ?? [],
    overlaps: (b.overlaps ?? []).map((o) => ({ label: o.label, url: track(`${SITE}${o.path}`) })),
    urgency: b.urgency ?? null,
    press: shown.map((a) => ({
      title: a.title,
      url: a.url,
      outlet: a.outlet,
      date: formatDay(dayUtc(a.publishedAt), { day: 'numeric', month: 'long' }),
      stance: stanceLabel(a),
    })),
    pressCount: Math.max(b.pressCount ?? 0, press.length),
    simulare: b.simulare ?? 0,
    note,
    noteShort: short,
  };
}

const table = (rows) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>`;

/** Numerele pe niveluri de risc și bara lor, la fel pentru Senat și pentru Cameră. */
function riskFigures(counts) {
  const total = counts.red + counts.yellow + counts.green || 1;
  const cell = (lvl) =>
    `<td class="lt-stack" width="33%" valign="top" style="padding:0 8px 0 0"><p class="lt-text-${lvl}" style="margin:0;font-family:${SANS};font-size:28px;font-weight:600;line-height:34px;color:${RISK[lvl].text}">${counts[lvl]}</p><p class="lt-muted" style="margin:2px 0 12px;font-family:${SANS};font-size:13px;line-height:18px;color:${C.muted}">${RISK[lvl].label.toLowerCase()}</p></td>`;
  const bar = ['red', 'yellow', 'green']
    .filter((l) => counts[l])
    .map((l) => `<td width="${Math.max(2, Math.round((counts[l] / total) * 100))}%" bgcolor="${RISK[l].fill}" style="background:${RISK[l].fill};height:8px;font-size:0;line-height:0">&nbsp;</td>`)
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${cell('red')}${cell('yellow')}${cell('green')}</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-radius:4px;overflow:hidden"><tr>${bar}</tr></table>`;
}

const senateCounts = (open) => {
  const counts = { red: 0, yellow: 0, green: 0 };
  for (const b of open) counts[b.level]++;
  return counts;
};
const amendDeadline = (camera) => untilText(dayUtc(camera.nextAmend.termen));

/** Cele două camere: câte proiecte sunt acum la fiecare, pe niveluri de risc, și următorul termen. */
function summaryBlock(open, camera) {
  const next = [...open].sort((a, b) => a.days - b.days)[0];
  const small = 'margin:14px 0 0;font-size:14px;line-height:22px';
  return `${H2('Pe scurt')}
${P(`În consultare publică la Senat sunt acum <strong>${countWord(open.length, 'proiect', 'proiecte')}</strong>.`, 'margin-bottom:12px')}
${riskFigures(senateCounts(open))}
${next ? P(`Următorul termen: <a href="${esc(billUrl(next))}" class="lt-link" style="${linkStyle}">${esc(next.id)}</a>, ${esc(deadlineText(next))}.`, small) : ''}
${P(`În dezbatere la Camera Deputaților sunt acum <strong>${countWord(camera.here, 'proiect', 'proiecte')}</strong>.`, 'margin:28px 0 12px')}
${riskFigures(camera.hereLevels)}
${P(camera.nextAmend ? `Următorul termen pentru amendamente: ${link(cameraUrl(camera.nextAmend.slug), camera.nextAmend.numar)}, ${esc(amendDeadline(camera))}.` : 'Niciun termen pentru amendamente deschis acum.', small)}`;
}

const cameraUrl = (slug) => track(`${SITE}/camera/${slug}`);
const link = (href, label) => `<a href="${esc(href)}" class="lt-link" style="${linkStyle}">${esc(label)}</a>`;

// --- anunțuri scrise de mână: email/anunturi/<nume>.md -------------------------------------------

/** Un rând din anunț: **aldin** și [legături](https://…); legăturile spre site primesc eticheta ediției. */
function inline(md) {
  let html = '';
  let text = '';
  let last = 0;
  for (const m of md.matchAll(/\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g)) {
    html += esc(md.slice(last, m.index));
    text += md.slice(last, m.index);
    if (m[1]) {
      html += `<strong class="lt-ink" style="color:${C.ink};font-weight:600">${esc(m[1])}</strong>`;
      text += m[1];
    } else {
      const href = m[3] === SITE || m[3].startsWith(`${SITE}/`) ? track(m[3]) : m[3];
      html += link(href, m[2]);
      text += `${m[2]} (${href})`;
    }
    last = m.index + m[0].length;
  }
  return { html: html + esc(md.slice(last)), text: text + md.slice(last) };
}

/**
 * Un anunț scris de mână, pus înaintea noutăților de la Senat, la toate nivelurile. Antetul fișierului (între două linii
 * „---”) dă `subject`, `lead` (titlul din e-mail), `intro` (primul paragraf, care e și previzualizarea din inbox) și,
 * opțional, `news` (titlul de deasupra noutăților). Corpul: paragrafe despărțite de un rând gol, „## Titlu”, liste cu
 * „- ”, **aldin** și [legături](https://…).
 */
function writtenAnnouncement(name) {
  const file = path.join(ANUNT_DIR, `${name}.md`);
  const where = path.relative(ROOT, file);
  if (!/^[a-z0-9-]+$/.test(name) || !fs.existsSync(file)) throw new Error(`--anunt=${name}: nu există ${where}`);
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'));
  if (!m) throw new Error(`${where}: lipsește antetul dintre liniile „---”`);
  const head = {};
  for (const line of m[1].split('\n')) {
    const kv = /^([a-z]+):\s*(.+)$/.exec(line);
    if (kv) head[kv[1]] = kv[2].trim();
  }
  for (const k of ['subject', 'lead', 'intro']) if (!head[k]) throw new Error(`${where}: lipsește „${k}:” din antet`);
  let html = '';
  let text = '';
  for (const block of m[2].split(/\n{2,}/).map((b) => b.trim()).filter(Boolean)) {
    if (block.startsWith('## ')) {
      const title = block.slice(3).trim();
      html += `<p class="lt-ink" style="margin:24px 0 6px;font-family:${SERIF};font-size:19px;line-height:25px;color:${C.ink}">${esc(title)}</p>`;
      text += `\n${title.toUpperCase()}\n`;
    } else if (block.startsWith('- ')) {
      const items = block.split(/\n(?=- )/).map((i) => inline(i.slice(2).replace(/\s*\n\s*/g, ' ')));
      html += `<ul style="margin:0 0 14px;padding:0 0 0 20px">${items.map((i) => `<li class="lt-body" style="margin:0 0 6px;font-family:${SANS};font-size:16px;line-height:26px;color:${C.body}">${i.html}</li>`).join('')}</ul>`;
      text += `${items.map((i) => `- ${i.text}`).join('\n')}\n`;
    } else {
      const p = inline(block.replace(/\s*\n\s*/g, ' '));
      html += P(p.html);
      text += `\n${p.text}\n`;
    }
  }
  return { subject: head.subject, lead: head.lead, intro: head.intro, news: head.news, html, text };
}

// --- o ediție pentru un nivel --------------------------------------------------------------------

/**
 * `short`: proiectele care apar pe un rând în loc de card. Prima dată le alege rowsFor; peste HTML_BUDGET, ediția se reface
 * singură cu mai multe rânduri.
 */
function edition(level, data, anunt = null, short = null) {
  const match = (b) => MATCHES[level](b.level);
  const newBills = data.newBills.filter(match).sort(byRiskThenScore);
  const closing = data.closing.filter((b) => match(b) && !remindedOn(data.state, level).includes(b.id)).sort(byRiskThenDays);
  const press = data.press.filter((a) => match(a.bill));
  const corrections = data.corrections.filter((c) => match(c.bill));
  // Presa singură nu face o ediție; articolele stau în cardul proiectului despre care scriu. Nici termenele care se
  // închid (16 noiembrie 2026, ca abonații să primească puține e-mailuri) și nici o corectură la un proiect închis sau doar
  // la analiza unui model: merg doar împreună cu ceva nou.
  if (!anunt && !newBills.length && !corrections.some((c) => c.news)) return null;
  const featured = [...newBills, ...closing];
  short ??= rowsFor(closing, newBills);
  const pressOf = (b) => press.filter((a) => a.bill.id === b.id);
  const view = (b) => billView(b, level, { press: pressOf(b), sent: data.sent });
  const cards = (bills) => {
    const full = bills.filter((b) => !short.has(b.id));
    const rows = bills.filter((b) => short.has(b.id));
    const more = full.length && rows.length ? P(`Și încă ${countWord(rows.length, 'proiect', 'proiecte')}, pe scurt:`, 'margin:22px 0 4px;font-size:14px;line-height:22px') : '';
    return full.map((b) => alertCard(view(b))).join('') + more + (rows.length ? rowsTable(rows.map((b) => alertRow(view(b)))) : '');
  };
  // Textul simplu nu are limită de lungime: rândurile lui sunt cele alese de rowsFor, nu cele scurtate pentru HTML_BUDGET.
  const textRows = rowsFor(closing, newBills);
  const cardsText = (bills) => bills.map((b) => `\n${textRows.has(b.id) ? alertRowText(view(b)) : alertCardText(view(b))}`).join('\n');

  const levelName = LEVELS[level].label;
  const dateLong = capitalize(formatDay(dayUtc(DAY), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));

  // Subiectul, previzualizarea și deschiderea spun întâi ce e mai important: cu cel mult două proiecte, subiectul e titlul
  // celui mai riscant; altfel numerele, întâi partea cu mai multe proiecte cu risc ridicat, iar titlul lui e previzualizarea.
  const reds = (list) => list.filter((b) => b.level === 'red').length;
  const redNote = (list) => (reds(list) && level !== 'red' ? `, ${list.length > 1 ? `${reds(list)} ` : ''}cu risc ridicat` : '');
  const parts = [];
  if (newBills.length) parts.push(`${countWord(newBills.length, 'proiect nou', 'proiecte noi')} în consultare${redNote(newBills)}`);
  if (closing.length)
    parts.push(closing.length === 1 ? `ultimele zile pentru ${closing[0].id}` : `${countWord(closing.length, 'consultare se închide', 'consultări se închid')} curând${redNote(closing)}`);
  if (parts.length === 2 && reds(closing) > reds(newBills)) parts.reverse();
  if (press.length) parts.push(`${countWord(press.length, 'articol', 'articole')} în presă despre ${featured.length === 1 ? 'el' : 'ele'}`);
  if (corrections.length) parts.push(corrections.length === 1 ? `analiza ${corrections[0].bill.id} corectată` : `${corrections.length} analize corectate`);

  const [top] = [...featured].sort(byRiskThenDays);
  const closes = top && closing.includes(top) ? `${capitalize(deadlineText(top))}. ` : '';
  const few = featured.length <= 2;
  const lead = anunt ? anunt.lead : `${capitalize(parts.join(', ').replace(/, ([^,]*)$/, ' și $1'))}.`;
  const subject = anunt ? anunt.subject : top && few ? `${shorten(top.title, 110)}${featured.length === 2 ? ' · și încă un proiect' : ''}` : capitalize(parts.slice(0, 2).join(' · '));
  const preheader = anunt ? anunt.intro : top ? closes + ((few && top.oneLiner) || top.title) : lead;

  let body = `<h1 class="lt-ink lt-h1" style="margin:0 0 14px;font-family:${SERIF};font-size:28px;font-weight:400;line-height:35px;color:${C.ink}">${esc(lead)}</h1>`;
  let text = `${lead}\n`;
  if (anunt) {
    body += P(esc(anunt.intro)) + anunt.html;
    text += `\n${anunt.intro}\n${anunt.text}`;
    // Noutățile zilei de la Senat vin după, cu titlul lor; dacă nu sunt, ediția e doar anunțul.
    if (parts.length) {
      const today = `${capitalize(parts.join(', ').replace(/, ([^,]*)$/, ' și $1'))}.`;
      const heading = anunt.news ?? 'Și azi, la Senat';
      body += H2(heading) + P(esc(today));
      text += `\n${heading.toUpperCase()}\n${today}\n`;
    }
  }
  // Cât din ce e nou azi e riscant, dintr-o privire.
  const strip = anunt ? '' : riskStrip(senateCounts(newBills), `Cele ${countWord(newBills.length, 'proiect nou', 'proiecte noi')}, după risc`);
  if (strip) {
    const counts = senateCounts(newBills);
    body += strip;
    text += `\nDupă risc: ${['red', 'yellow', 'green'].filter((l) => counts[l]).map((l) => `${counts[l]} ${SHORT_LEVEL[l]}`).join(', ')}.\n`;
  }

  // Întâi termenele: sunt puține și nu așteaptă, iar proiectele noi pot fi multe după o pauză.
  if (closing.length) {
    body += H2('Ultimele zile pentru obiecții') + cards(closing);
    text += `\nULTIMELE ZILE PENTRU OBIECȚII\n${cardsText(closing)}\n`;
  }
  if (newBills.length) {
    // Când ediția are doar proiecte noi, titlul ei spune deja asta.
    body += (closing.length || anunt ? H2(newBills.length === 1 ? 'Proiect nou în consultare' : 'Proiecte noi în consultare') : '') + cards(newBills);
    text += `\nPROIECTE NOI ÎN CONSULTARE\n${cardsText(newBills)}\n`;
  }
  if (corrections.length) {
    body +=
      H2('Analize corectate') +
      corrections
        .map((c) => P(`${link(billUrl(c.bill), c.bill.id)}: ${esc(correctionLines(c).join(' '))} Corectura e pe pagina proiectului.`, 'font-size:15px;line-height:24px'))
        .join('');
    text += `\nANALIZE CORECTATE\n${corrections.map((c) => `\n- ${c.bill.id}: ${correctionLines(c).join(' ')}\n  ${billUrl(c.bill)}`).join('\n')}\n`;
  }
  if (level === 'all') {
    body += summaryBlock(data.open, data.camera);
    const counts = (c) => ['red', 'yellow', 'green'].map((l) => `${c[l]} ${RISK[l].label.toLowerCase()}`).join(', ');
    const amend = data.camera.nextAmend;
    text +=
      `\nPE SCURT\nÎn consultare publică la Senat: ${countWord(data.open.length, 'proiect', 'proiecte')} (${counts(senateCounts(data.open))}).\n` +
      `În dezbatere la Camera Deputaților: ${countWord(data.camera.here, 'proiect', 'proiecte')} (${counts(data.camera.hereLevels)}).\n` +
      (amend ? `Următorul termen pentru amendamente: ${amend.numar}, ${amendDeadline(data.camera)}. ${cameraUrl(amend.slug)}\n` : '');
  }
  body += `<div style="margin-top:30px">${button(track(`${SITE}/senat#legi`), 'Toate proiectele în consultare')}</div>`;
  body += `<div style="margin-top:10px">${button(track(`${SITE}/camera`), 'Ce se dezbate la Cameră')}</div>`;
  text += `\nToate proiectele în consultare: ${track(`${SITE}/senat#legi`)}\nCe se dezbate la Cameră: ${track(`${SITE}/camera`)}\n`;

  const footer = footerHtml({
    reason: `Primești acest e-mail pentru că te-ai abonat la alertele destrajă, nivelul „${esc(levelName)}”. Îți scriem doar în zilele lucrătoare în care apare ceva nou pe nivelul tău.`,
    links: [
      ['{{prefs_url}}', 'Schimbă nivelul'],
      ['{{unsubscribe_url}}', 'Dezabonează-te'],
    ],
  });
  text += `\n—\nPrimești acest e-mail pentru că te-ai abonat la alertele destrajă, nivelul „${levelName}”.\nSchimbă nivelul: {{prefs_url}}\nDezabonează-te: {{unsubscribe_url}}\n\nAnalizele sunt făcute cu AI și pot conține erori; verifică textul oficial pe senat.ro.\n`;

  const html = emailLayout({ title: subject, preheader, eyebrow: `${esc(dateLong)} · Alerte: ${esc(levelName.toLowerCase())}`, body, footer, css: ALERT_CSS });
  // Prea lungă: trecem pe câte un rând întâi riscul cel mai mic (la același risc, proiectele noi înaintea termenelor care se
  // închid) și o refacem. Textul simplu rămâne cum l-a ales rowsFor: pe el nu-l taie nimeni.
  let over = Buffer.byteLength(html) - HTML_BUDGET;
  const risk = ['green', 'yellow', 'red'];
  const rest = [...[...newBills].reverse(), ...[...closing].reverse()].filter((b) => !short.has(b.id)).sort((a, b) => risk.indexOf(a.level) - risk.indexOf(b.level));
  if (over > 0 && rest.length) {
    const shorter = new Set(short);
    for (const b of rest) {
      if (over <= 0) break;
      over -= Buffer.byteLength(alertCard(view(b))) - Buffer.byteLength(alertRow(view(b)));
      shorter.add(b.id);
    }
    return edition(level, data, anunt, shorter);
  }
  return { subject, html, text, featured: featured.map((b) => b.id), closing: closing.map((b) => b.id), corrections: corrections.flatMap((c) => c.ids), stats: { newBills: newBills.length, closing: closing.length, press: press.length, corrections: corrections.length, cards: featured.length - short.size, ...(short.size && { short: short.size }), ...(anunt && { anunt: ANUNT }) } };
}

// --- trimiterea ----------------------------------------------------------------------------------

function digestToken() {
  const token = process.env.DIGEST_TOKEN ?? loadDotEnv().DIGEST_TOKEN;
  if (!token) throw new Error('lipsește DIGEST_TOKEN în .env');
  return token;
}

async function activeSubscribers() {
  const r = await fetch(`${API}/api/digest/stats`, { headers: { authorization: `Bearer ${digestToken()}` } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`/api/digest/stats ${r.status} ${body.error ?? ''}`);
  return body.counts.filter((c) => c.status === 'active').reduce((n, c) => n + c.n, 0);
}

async function send(editions) {
  const token = digestToken();
  const payload = Object.fromEntries(Object.entries(editions).map(([k, e]) => [k, { subject: e.subject, html: e.html, text: e.text }]));
  const totals = { sent: 0, failed: 0, remaining: 0 };
  for (let round = 0; round < 200; round++) {
    const r = await fetch(`${API}/api/digest`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ day: DAY, editions: payload }),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`/api/digest ${r.status} ${body.error ?? ''}`);
    totals.sent += body.sent;
    totals.failed += body.failed;
    totals.remaining = body.remaining;
    if (body.stopped) {
      totals.stopped = body.stopped;
      break;
    }
    if (!body.remaining || body.sent === 0) break;
  }
  return totals;
}

function writeState(next) {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  writeFileAtomic(stateFile, JSON.stringify(next, null, 2) + '\n');
}

async function main() {
  const bills = await loadBills();
  const state = readJson(stateFile, null);
  if (!state) {
    if (!SEND) {
      console.log(`Nu există ${path.relative(ROOT, stateFile)}; cu --send notăm doar ce există acum, fără e-mail.`);
      return;
    }
    writeState(snapshot(bills, { articles: [], corrections: [], reminded: [] }));
    console.log('Prima rulare: am notat ce există acum; de la următoarea ediție trimitem doar noutăți.');
    return;
  }
  if (args.has('--de-azi')) {
    if (SEND || ANUNT) throw new Error('--de-azi nu trimite nimic: se folosește singur, fără --send și fără --anunt');
    const next = snapshot(bills, state, { sentBefore: state.sent ?? sentFromHistory(ROOT, DAY, state) });
    writeState(next);
    fs.rmSync(pendingFile, { force: true });
    console.log(`Evidența e la zi (${Object.keys(next.bills).length} proiecte, ${next.articles.length} articole): următoarea ediție cuprinde doar ce apare de acum înainte.`);
    return;
  }
  const data = collect(bills, state);
  const senateBills = readJson(path.join(DATA, 'senat-bills.json'), []).filter((b) => fs.existsSync(path.join(DATA, 'analyses', `${b.slug}.json`)));
  data.camera = cameraStats(DATA, senateBills, DAY);
  // O ediție începută în ziua aceasta și neterminată se reia; alegerea de mai jos s-a făcut când a plecat prima dată.
  // Reluată fără --anunt, ediția cu anunț rămâne cu anunțul ei.
  // Cu --stare= refacem o ediție din altă evidență: o ediție începută azi nu are ce căuta acolo.
  const pending = STATE_OVERRIDE ? null : readJson(pendingFile, null);
  const resume = pending?.day === DAY;
  const anuntName = ANUNT ?? (resume ? pending.anunt : null) ?? null;
  const anunt = anuntName ? writtenAnnouncement(anuntName) : null;
  if (anunt) console.log(`📣 anunț: ${path.relative(ROOT, path.join(ANUNT_DIR, `${anuntName}.md`))}`);

  const gap = Math.round((dayUtc(DAY) - dayUtc(state.day)) / 86_400_000);
  const stale =
    gap > MAX_GAP_DAYS && !anunt && !args.has('--tot') && !resume
      ? `Evidența e din ${formatDay(dayUtc(state.day), { day: 'numeric', month: 'long' })}: de ${gap} zile n-a plecat nicio ediție, iar cea de azi ar duce la toată lista tot ce s-a strâns ` +
        `(${countWord(data.newBills.length, 'proiect nou', 'proiecte noi')}, ${countWord(data.closing.length, 'termen apropiat', 'termene apropiate')}, ${countWord(data.press.length, 'articol', 'articole')}). ` +
        `Alege: --anunt=<nume> (un anunț din ${path.relative(ROOT, ANUNT_DIR)}/, apoi noutățile), --tot (ediția așa cum e) sau --de-azi (fără e-mail, de la zi înainte).` +
        (pending ? ` Ediția din ${pending.day} a rămas neterminată; se reia cu --send --day=${pending.day}.` : '')
      : null;
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const editions = {};
  for (const level of LEVEL_KEYS) {
    const e = edition(level, data, anunt);
    if (!e) {
      console.log(`· ${level}: nimic nou`);
      continue;
    }
    editions[level] = e;
    const base = path.join(OUT_DIR, `email-${DAY}-${level}`);
    fs.writeFileSync(`${base}.html`, e.html.replaceAll('{{prefs_url}}', `${SITE}/abonare/preferinte`).replaceAll('{{unsubscribe_url}}', `${SITE}/abonare/preferinte`));
    fs.writeFileSync(`${base}.txt`, e.text);
    // Gmail taie mesajele de peste ~102 KB, cu tot cu linkurile de dezabonare din subsol.
    const kb = Math.round(Buffer.byteLength(e.html) / 1000);
    if (kb > 95) console.log(`⚠ ${level}: ${kb} KB, aproape de limita de la care Gmail taie mesajul`);
    console.log(`✉ ${level}: „${e.subject}” ${JSON.stringify(e.stats)} → ${path.relative(ROOT, base)}.html`);
  }

  // Un termen care n-a intrat în ediția unui nivel nu se notează ca amintit acolo: poate însoți una de mâine, cât e deschis.
  const shown = new Set(Object.values(editions).flatMap((e) => e.featured));
  data.nextState = snapshot(bills, state, {
    closing: Object.fromEntries(Object.entries(editions).map(([l, e]) => [l, e.closing])),
    corrections: Object.values(editions).flatMap((e) => e.corrections),
    featured: [...data.newBills, ...data.closing].filter((b) => shown.has(b.id)),
    sentBefore: data.sent,
    sentNow: data.newBills.filter((b) => shown.has(b.id)),
  });

  if (!SEND) {
    if (stale) console.log(`⚠ ${stale}`);
    console.log('Doar previzualizare; cu --send trimitem și actualizăm data/digests/state.json.');
    return;
  }
  const pausedUntil = fs.existsSync(PAUSE_FILE) ? fs.readFileSync(PAUSE_FILE, 'utf8').trim() : '';
  // Pauza ține de ziua în care trimitem, nu de ziua ediției: o ediție mai veche, reluată după pauză, trebuie să poată pleca.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());
  if (!LOCAL && /^\d{4}-\d{2}-\d{2}$/.test(pausedUntil) && today <= pausedUntil) {
    console.log(`⏸ Trimiterea e oprită până pe ${pausedUntil} inclusiv (${path.relative(ROOT, PAUSE_FILE)}); nu trimitem nimic și nu mutăm evidența.`);
    return;
  }
  // Fără lista Senatului citită azi, ediția ar pleca cu datele de ieri: proiecte noi lipsă, termene numărate greșit.
  // O ediție începută se reia oricum: pleacă cea salvată de site, nu una făcută din datele de acum.
  const syncDay = fs.existsSync(SYNC_DAY_FILE) ? fs.readFileSync(SYNC_DAY_FILE, 'utf8').trim() : '';
  if (!LOCAL && !resume && syncDay !== today) {
    throw new Error(
      `Lista Senatului n-a fost citită azi (${syncDay ? `ultima sincronizare reușită: ${syncDay}` : 'nicio sincronizare notată'}); nu trimitem nimic și nu mutăm evidența. Întâi: node scripts/straja-sync.mjs`,
    );
  }
  if (stale) throw new Error(stale);
  // La reluare pleacă doar nivelurile ediției începute: Worker-ul le are salvate și le trimite celor care n-au primit-o.
  const levels = Object.keys(editions).filter((l) => !resume || pending.levels.includes(l));
  // Și fără abonați mutăm evidența: cine se abonează mâine primește noutățile de mâine, nu tot ce s-a strâns.
  if (levels.length && !(await activeSubscribers())) {
    console.log('Niciun abonat activ încă; nu trimitem nimic.');
  } else if (levels.length) {
    // Notăm ce cuprinde ediția înainte să plece: dacă se oprește pe drum, reluarea mută evidența la ea, nu la datele de atunci.
    if (!resume) writeFileAtomic(pendingFile, JSON.stringify({ day: DAY, levels, ...(anuntName && { anunt: anuntName }), state: data.nextState }, null, 2) + '\n');
    const totals = await send(Object.fromEntries(levels.map((l) => [l, editions[l]])));
    console.log(`✅ trimise: ${JSON.stringify(totals)}`);
    // Oprit de serviciul de e-mail (limită, cheie, domeniu neverificat, ediție refuzată): nu mutăm state.json. Ce rămâne
    // după erori la câte o adresă nu oprește ediția de mâine.
    if (totals.stopped) {
      console.error(`✗ Oprit de serviciul de e-mail (${totals.stopped}): au rămas ${totals.remaining}. Se reia cu aceeași comandă azi, sau mai târziu cu: node scripts/straja-digest.mjs --send --day=${DAY}`);
      process.exitCode = 1;
      return;
    }
  }
  writeState(resume ? pending.state : data.nextState);
  fs.rmSync(pendingFile, { force: true });
}

main().catch((err) => {
  console.error(`✗ ${err.message}`);
  process.exit(1);
});
