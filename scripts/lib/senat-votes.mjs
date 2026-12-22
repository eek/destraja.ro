// Voturile din plenul Senatului (senat.ro), pentru scripts/straja-votes.mjs.
//
// Unde le publică Senatul:
//   legis/lista.aspx?nr_cls=L593&an_cls=2026   fișa proiectului după numărul L (aceeași cu Legis/Lista.aspx?cod=N). În
//            derularea procedurii, rândul „adoptat/respins de Senat” are linkul „rezultat vot” către pagina votului.
//   VoturiPlenDetaliu.aspx?AppID=<GUID>        un vot din plen: proiectul, totalurile (prezenți, pentru, contra,
//            abțineri, prezent - nu au votat), totalurile pe grupuri și lista nominală (nume, prenume, grup, un X în
//            coloana votului, tipul votului), cu linkul FisaSenator.aspx?ParlamentarID=<GUID> la fiecare senator.
//            Senatorii fără niciun X sunt listați, dar n-au vot înregistrat.
//   Voturiplen.aspx                            toate voturile unei zile, cu postback pe calendar (ASP.NET, ziua =
//            zile de la 1 ianuarie 2000). Nu-l folosim: fișa proiectului duce direct la vot.
// Senatul e mai îngăduitor decât Camera, dar cerem politicos: o cerere la cel puțin o secundă și jumătate, cu un
// User-Agent care spune cine suntem.

import { addsUp, partiesOf } from './votes.mjs';

export const SENAT = 'https://www.senat.ro';
const UA = 'DeStraja/1.0 (+https://destraja.ro; contact@destraja.ro)';
const PAUSE_MS = 1500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const senatSheetUrl = (nr, an) => `${SENAT}/legis/lista.aspx?nr_cls=${nr}&an_cls=${an}`;
export const senatVoteUrl = (appId) => `${SENAT}/VoturiPlenDetaliu.aspx?AppID=${appId}`;

// Cât de des se recitește fișa unui proiect urmărit de la Senat (straja-sync: fișa întreagă; straja-votes: voturile din
// plen): zilnic cât s-a mișcat ceva în ultima lună, apoi tot mai rar. După un stadiu final, săptămânal încă două luni
// (reexaminări, corecturi), apoi deloc.
const FINAL_STAGE = /retras|respins definitiv|clasat|promulgat|devenit[ăa]? lege|[îi]ncetat/i;
/** La câte zile recitim fișa proiectului `b` din data/senat-bills.json (Infinity = deloc). */
export function senatRereadDays(b, now = Date.now()) {
  const last = (b.timeline ?? []).map((t) => t.date.split('-').reverse().join('-')).sort().at(-1);
  const idleDays = last ? (now - Date.parse(`${last}T12:00:00Z`)) / 86_400_000 : 0;
  if (FINAL_STAGE.test(b.stage ?? '')) return idleDays <= 60 ? 7 : Infinity;
  return idleDays <= 30 ? 1 : idleDays <= 120 ? 3 : idleDays <= 365 ? 7 : 30;
}

let last = 0;
let requests = 0;
/** Câte cereri am făcut la senat.ro în rularea asta. */
export const senatRequests = () => requests;

async function pacedFetch(url, init = {}, quiet) {
  for (;;) {
    const wait = Math.max(last + PAUSE_MS - Date.now(), quiet?.() ?? 0);
    if (wait <= 0) break;
    await sleep(Math.min(wait, 30_000));
  }
  last = Date.now();
  requests++;
  const res = await fetch(url, { ...init, headers: { 'User-Agent': UA, Accept: 'text/html', ...init.headers }, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} la ${url}`);
  return res;
}

/** O pagină de pe senat.ro, la cel puțin PAUSE_MS după cea de dinainte; `quiet` ca la fetchCdep (orele fără rețea). */
export async function fetchSenat(url, { quiet } = {}) {
  return (await pacedFetch(url, {}, quiet)).text();
}

/**
 * Căutarea proiectelor din legis/lista.aspx (formular ASP.NET): întâi pagina goală, pentru VIEWSTATE și cookie-ul de
 * sesiune, apoi formularul trimis cu `fields` (numele scurte: ddAni, ddAprobare…), fără paginare. Două cereri.
 */
export async function searchSenatLegis(fields, { quiet } = {}) {
  const url = `${SENAT}/legis/lista.aspx`;
  const first = await pacedFetch(url, {}, quiet);
  const cookie = (first.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  const form = await first.text();
  const hidden = (name) => form.match(new RegExp(`name="${name}"[^>]*value="([^"]*)"`))?.[1] ?? '';
  const P = 'ctl00$B_Center$Lista$';
  const body = new URLSearchParams({
    __EVENTTARGET: `${P}btnCauta2`,
    __EVENTARGUMENT: '',
    __VIEWSTATE: hidden('__VIEWSTATE'),
    __VIEWSTATEGENERATOR: hidden('__VIEWSTATEGENERATOR'),
    __VIEWSTATEENCRYPTED: hidden('__VIEWSTATEENCRYPTED'),
    [`${P}chkFaraPaginare`]: 'on',
    ...Object.fromEntries(['txtNri', 'ddAni', 'ddStadiu', 'ddTipInitiativa', 'ddIni', 'txtIns', 'ddPri', 'txtTitlu', 'txtOrgn', 'ddAni2', 'ddAprobare'].map((k) => [`${P}${k}`, String(fields[k] ?? '')])),
  });
  const res = await pacedFetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: url, ...(cookie && { Cookie: cookie }) } }, quiet);
  return res.text();
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const clean = (html = '') =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) =>
      e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENTITIES[e.toLowerCase()] ?? m),
    )
    .replace(/ş/g, 'ș')
    .replace(/Ş/g, 'Ș')
    .replace(/ţ/g, 'ț')
    .replace(/Ţ/g, 'Ț')
    .replace(/\s+/g, ' ')
    .trim();

/** „L83/03.02.2026”, „L604/2025” sau „B582/2026” → { nr: „L83”, an: 2026 }. */
export function senatNumber(raw) {
  const m = String(raw ?? '').match(/\b([BL])\s*(\d+)\s*\/\s*(?:\d{2}\.\d{2}\.)?(\d{4})/i);
  return m ? { nr: `${m[1].toUpperCase()}${m[2]}`, an: +m[3] } : null;
}

/**
 * Grupurile cum le scrie Senatul („Senatori neafiliați”, „UUR (minorități)”) → numele de pe site. PIR e grupul „PACE -
 * Întâi România” (până în octombrie 2026), căruia și Camera, și fișele proiectelor îi spun PACE.
 */
export function senatParty(raw = '') {
  const p = clean(raw);
  if (!p || /neafilia|f[aă]r[aă] apartenen/i.test(p)) return 'Neafiliați';
  if (/minorit/i.test(p)) return 'Minorități';
  if (/^SOS\b/i.test(p)) return 'SOS';
  if (/^PIR$/i.test(p)) return 'PACE';
  return p.toUpperCase();
}

// Numele întregi din lista senatorilor (FisaSenatori.aspx): „Grupul parlamentar al Partidului Social Democrat”.
const GROUP_NAMES = [
  [/neafilia/i, 'Neafiliați'],
  [/social democrat/i, 'PSD'],
  [/unirea rom[âa]nilor/i, 'AUR'],
  [/na[țt]ional liberal/i, 'PNL'],
  [/salva[țt]i rom[âa]nia/i, 'USR'],
  [/democrate? maghiar/i, 'UDMR'],
  [/[îi]nt[âa]i rom[âa]nia/i, 'PACE'],
  [/s\.?\s?o\.?\s?s\.? rom[âa]nia/i, 'SOS'],
  [/minorit/i, 'Minorități'],
];
/** Grupul din lista oficială a senatorilor, cu numele de pe site; null pentru un grup pe care nu-l știm încă. */
export const senatGroup = (raw = '') => GROUP_NAMES.find(([re]) => re.test(clean(raw)))?.[1] ?? null;

/** Voturile din plen legate din fișa Senatului: data, ce scrie pe rând și pagina votului. */
export function parseSenatSheetVotes(html) {
  const out = [];
  for (const [, date, cell] of html.matchAll(/<tr[^>]*>\s*<td>\s*(\d{2}-\d{2}-\d{4})\s*<\/td>\s*<td>([\s\S]*?)<\/td>/gi)) {
    const link = cell.match(/VoturiPlenDetaliu\.aspx\?AppID=([0-9a-f-]{36})/i);
    if (!link) continue;
    const appId = link[1].toLowerCase();
    if (out.some((v) => v.appId === appId)) continue;
    out.push({ appId, url: senatVoteUrl(appId), date: date.split('-').reverse().join('-'), actiune: clean(cell.split(/<input/i)[0]) });
  }
  return out;
}

/** Titlul proiectului de pe fișa lui de la Senat. */
export const senatSheetTitle = (html) => clean(html.match(/lista-legis-table-title-container">\s*<p[^>]*>\s*<b>([\s\S]*?)<\/b>/i)?.[1] ?? '');

const COLS = ['pentru', 'contra', 'abtinere', 'nu a votat'];
// Senatul scrie numele de familie cu majuscule („ȘIPOȘ Eugen-Cristian”); pe site le scriem ca la Cameră.
const properCase = (name) =>
  name
    .split(' ')
    .map((w) => (w.length > 1 && w === w.toUpperCase() && /\p{L}/u.test(w) ? w.split('-').map((x) => x.charAt(0) + x.slice(1).toLowerCase()).join('-') : w))
    .join(' ');

/** Pagina unui vot (VoturiPlenDetaliu.aspx): data, proiectul, subiectul, totalurile, grupurile și lista nominală. */
export function parseSenatVote(html) {
  const h2 = html.match(/VOTUL ELECTRONIC\s+din\s+(\d{2})\/(\d{2})\/(\d{4})([\s\S]*?)<\/h2>/i);
  const date = h2 ? `${h2[3]}-${h2[2]}-${h2[1]}` : null;
  const parts = h2 ? h2[4].split(/<br\s*\/?>/i).map(clean).filter(Boolean) : [];
  const numar = clean(html.match(/<h4>([\s\S]*?)<\/h4>/i)?.[1] ?? '') || parts[0] || null;
  const titlu = clean(html.match(/<h5>([\s\S]*?)<\/h5>/i)?.[1] ?? '') || null;
  const subiect = parts.slice(1).join(' ') || null;
  const total = (label) => Number(html.match(new RegExp(`<li>\\s*${label}[^<]*:\\s*<strong>(\\d+)</strong>`, 'i'))?.[1] ?? 0);
  const totals = { prezenti: total('Prezen'), pentru: total('Pentru'), contra: total('Contra'), abtineri: total('Ab[țţ]ineri'), nuAuVotat: total('Prezent - Nu au votat') };

  const tables = [...html.matchAll(/<table class="display responsive-table"[^>]*>([\s\S]*?)<\/table>/gi)].map((m) => m[1]);
  const cellsOf = (row) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1]);
  const groupTable = tables.find((t) => /<th>Grup<\/th>\s*<th>Pentru/i.test(t)) ?? '';
  const memberTable = tables.find((t) => /<th>Nume<\/th>/i.test(t)) ?? '';
  const n = (s) => Number(clean(s)) || 0;
  let parties = [];
  for (const [, row] of groupTable.matchAll(/<tr>([\s\S]*?)<\/tr>/gi)) {
    const c = cellsOf(row);
    if (c.length < 5) continue;
    const p = { party: senatParty(c[0]), pentru: n(c[1]), contra: n(c[2]), abtineri: n(c[3]), nuAuVotat: n(c[4]) };
    const same = parties.find((x) => x.party === p.party);
    if (same) for (const k of ['pentru', 'contra', 'abtineri', 'nuAuVotat']) same[k] += p[k];
    else parties.push(p);
  }
  for (const p of parties) p.prezenti = p.pentru + p.contra + p.abtineri + p.nuAuVotat;

  const members = [];
  for (const [, row] of memberTable.matchAll(/<tr>([\s\S]*?)<\/tr>/gi)) {
    const c = cellsOf(row);
    if (c.length < 7) continue;
    const id = row.match(/ParlamentarID=([0-9a-f-]{36})/i)?.[1]?.toLowerCase() ?? null;
    const col = c.slice(3, 7).findIndex((x) => /x/i.test(clean(x)));
    members.push({
      senatorId: id,
      nume: properCase(`${clean(c[0])} ${clean(c[1])}`.trim()),
      partid: senatParty(c[2]),
      vot: col >= 0 ? COLS[col] : 'fără vot',
      ...(c[7] && clean(c[7]) && !/electronic/i.test(clean(c[7])) && { tip: clean(c[7]) }),
    });
  }
  // Pe 29 iunie și pe 14 septembrie 2026 tabelul grupurilor era dublat sau triplat (PSD 54 la 89 de prezenți): când nu se
  // adună la totaluri, grupurile se numără din lista nominală, care se adună.
  if (!addsUp(parties, totals)) parties = partiesOf(members);
  return { date, numar, titlu, subiect, totals, parties, members };
}
