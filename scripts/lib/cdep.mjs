// Paginile publice ale Camerei Deputaților (cdep.ro) despre proiecte: listele pe an și fișa unui proiect.
//   upl_pck2015.lista?cam=2&anp=AN   proiectele cu număr de Cameră (PL-x, Pl-x, PL…) înregistrate în anul AN
//   upl_pck2015.lista?cam=2&anb=AN   propunerile deputaților trimise întâi la Senat (BP), încă fără număr de Cameră
//   upl_pck2015.proiect?cam=2&idp=N  fișa proiectului; `idp` rămâne același de la BP la PL-x
//   structura2015.co?idc=N&leg=2024&cam=2  pagina unei comisii (adresa de e-mail)
//   /ords/pls/steno/evot2015.Nominal?idv=N  un vot din plen, legat din fișă („rezultat vot”): subiectul, totalurile pe
//            grupuri și lista nominală a celor prezenți (absenții nu apar); aceeași listă e și în evot2015.xml?par1=2&par2=N
// cdep.ro are un firewall care, după prea multe cereri, răspunde cu HTTP 200 și o pagină de captcha: o recunoaștem
// după conținut și ne oprim două ore, iar cererile sunt rare, comune tuturor proceselor (vezi pace).

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mirrorGet, peerBlocked, peerTurn, syncMirror } from './cdep-peer.mjs';
import { writeFileAtomic } from './atomic.mjs';

export const CDEP = 'https://www.cdep.ro';
export const listUrl = (kind, year) => `${CDEP}/ords/pls/proiecte/upl_pck2015.lista?cam=2&${kind}=${year}`;
export const sheetUrl = (idp) => `${CDEP}/ords/pls/proiecte/upl_pck2015.proiect?cam=2&idp=${idp}`;
export const committeeUrl = (idc) => `${CDEP}/ords/pls/parlam/structura2015.co?idc=${idc}&leg=2024&cam=2`;
export const voteUrl = (idv) => `${CDEP}/ords/pls/steno/evot2015.Nominal?idv=${idv}`;

/** Adresa de e-mail publicată pe pagina unei comisii (cp11@cdep.ro, cti@cdep.ro…), fără cea a webmasterului. */
export const parseCommitteeEmail = (html) =>
  [...html.matchAll(/mailto:([\w.+-]+@cdep\.ro)/gi)].map((m) => m[1].toLowerCase()).find((e) => e !== 'webmaster@cdep.ro') ?? null;

const UA = 'DeStraja/1.0 (+https://destraja.ro; contact@destraja.ro)';
// O cerere pe minut și cel mult 60 pe oră, din toate procesele. Pe 29 octombrie captcha a venit o dată după vreo 200
// de cereri în 80 de minute și încă o dată după 78 de cereri în 26 de minute (cinci secunde între ele): firewall-ul
// numără pe o fereastră scurtă, așa că cererile trebuie întinse, nu doar numărate pe oră. IP-ul e același cu al celui
// care navighează pe cdep.ro de acasă.
// CDEP_PAUSE_MS și CDEP_PER_HOUR schimbă ritmul pentru o rulare anume, când Radu cere explicit mai repede.
const PAUSE_MS = Number(process.env.CDEP_PAUSE_MS) || 60_000;
const PER_HOUR = Number(process.env.CDEP_PER_HOUR) || 60;
const HOUR = 3_600_000;
// După un captcha nu mai cerem nimic de la cdep.ro atâta timp.
const BACKOFF_MS = 2 * HOUR;
// Pauza și bugetul sunt comune tuturor proceselor (citirea fișelor și mai multe loturi de analize în paralel): orele
// cererilor din ultima oră stau într-un fișier, iar un director creat atomic face de lacăt. Un lacăt mai vechi de un
// minut e al unui proces mort. Ora până la care așteptăm după un captcha stă în alt fișier.
const PACE_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.cache/cdep-last-request');
const LOCK = `${PACE_FILE}.lock`;
const BLOCK_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.cache/cdep-blocked-until');
const CAPTCHA_URL_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.cache/cdep-captcha-url');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const readNumber = (file) => {
  try {
    return Number(fs.readFileSync(file, 'utf8')) || 0;
  } catch {
    return 0;
  }
};

/** Orele cererilor din ultima oră (fișierul vechi ținea doar ora ultimei cereri, ca număr). */
function recentRequests(now) {
  let times = [];
  try {
    const v = JSON.parse(fs.readFileSync(PACE_FILE, 'utf8'));
    times = Array.isArray(v) ? v : [v];
  } catch {
    // fără fișier sau stricat
  }
  return times.filter((t) => Number.isFinite(t) && t > now - HOUR).sort((a, b) => a - b);
}

async function lock() {
  for (;;) {
    try {
      fs.mkdirSync(LOCK);
      return;
    } catch {
      try {
        if (Date.now() - fs.statSync(LOCK).mtimeMs > 60_000) fs.rmSync(LOCK, { recursive: true, force: true });
      } catch {}
      await sleep(250);
    }
  }
}

/**
 * Așteaptă rândul la cdep.ro: PAUSE_MS după cererea de dinainte și cel mult PER_HOUR cereri într-o oră.
 * `quiet`, opțional: o funcție care spune câte milisecunde mai trebuie așteptat înainte de orice cerere (0 = acum se
 * poate), verificată chiar când vine rândul; așa o rulare lungă nu cere nimic în orele în care Mac-ul e pe drum.
 */
export async function pace({ quiet } = {}) {
  fs.mkdirSync(path.dirname(PACE_FILE), { recursive: true });
  for (;;) {
    const until = readNumber(BLOCK_FILE);
    if (Date.now() < until) {
      throw new CdepBlocked(`cdep.ro a cerut captcha; nu mai cerem nimic până la ${new Date(until).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })}`);
    }
    await lock();
    let wait;
    try {
      const now = Date.now();
      const times = recentRequests(now);
      const next = Math.max((times.at(-1) ?? 0) + PAUSE_MS, times.length >= PER_HOUR ? times[times.length - PER_HOUR] + HOUR : 0);
      wait = Math.max(next - now, quiet?.() ?? 0);
      if (wait <= 0) {
        writeFileAtomic(PACE_FILE, JSON.stringify([...times, now]));
        break;
      }
    } finally {
      fs.rmSync(LOCK, { recursive: true, force: true });
    }
    await sleep(Math.min(wait, 30_000));
  }
  // Când Mac-ul are același IP public ca VM-ul destraja, bugetul e unul singur, ținut pe VM (scripts/lib/cdep-peer.mjs).
  const { blockedUntil, hold } = await peerTurn();
  if (hold) throw new CdepBlocked(hold);
  if (blockedUntil) {
    writeFileAtomic(BLOCK_FILE, String(blockedUntil));
    throw new CdepBlocked(`cdep.ro a cerut captcha pe VM, de pe același IP; nu mai cerem nimic până la ${new Date(blockedUntil).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })}`);
  }
}

/**
 * Captcha: notăm până când nu mai cerem nimic, pentru toate procesele, și o dată (cât ține pauza) anunțăm pe Mac
 * pagina pe care Radu o poate deschide ca să rezolve captcha-ul: firewall-ul pare să deblocheze IP-ul, nu browserul.
 * Adresa rămâne în .cache/cdep-captcha-url; după ce e rezolvat, ștergi .cache/cdep-blocked-until.
 */
export function blocked(url = CDEP) {
  const announced = readNumber(BLOCK_FILE) > Date.now();
  writeFileAtomic(BLOCK_FILE, String(Date.now() + BACKOFF_MS));
  fs.writeFileSync(CAPTCHA_URL_FILE, `${url}\n`);
  peerBlocked(Date.now() + BACKOFF_MS);
  if (!announced && process.platform === 'darwin') {
    const msg = `cdep.ro cere captcha. Deschide ${url} și rezolvă-l, apoi spune-i lui Claude.`;
    spawnSync('osascript', ['-e', `display notification ${JSON.stringify(msg)} with title "destrajă" sound name "Glass"`], { timeout: 10_000 });
  }
  return new CdepBlocked('cdep.ro cere captcha; ne oprim până la rularea următoare');
}

export class CdepBlocked extends Error {}

// Ce a citit VM-ul destraja (scripts/lib/cdep-peer.mjs, copia din .cache/cdep-mirror) vine înaintea oricărei cereri:
// o listă citită în ultimele 6 ore, o fișă sau altă pagină în ultimele 12. Cine știe stadiul din listă (straja-cdep) cere
// cu `key`, adică doar o fișă citită de VM pentru același stadiu, și cu `since`, ziua de la care copia e bună: cea citită de
// VM după-amiază trebuie să ajungă în rularea de a doua zi, la 09:30. Copia se aduce de pe VM o dată pe proces.
const MIRROR_AGE = (url) => (url.includes('.lista?') ? 6 : 12) * 3_600_000;
let mirrorSynced = null;
export async function fromMirror(url, { key = null, since = null } = {}) {
  mirrorSynced ??= syncMirror().catch(() => false);
  await mirrorSynced;
  // Cu `since` (ziua din care fișa trebuia citită din nou, sau ziua fișei pe care o avem) primim orice copie păstrată,
  // citită de atunci încoace: și pe cea de vineri după-amiază, luni dimineață.
  if (since != null) return mirrorGet(url, 5 * 24 * 3_600_000, key, since);
  return key != null ? mirrorGet(url, 24 * 3_600_000, key) : mirrorGet(url, MIRROR_AGE(url));
}

/** Pagina de la `url`. Cu `fresh` nu se mulțumește cu copia de pe VM: o recitire vrea pagina de acum. */
export async function fetchCdep(url, { quiet, fresh = false } = {}) {
  const cached = fresh ? null : await fromMirror(url);
  if (cached != null) return cached;
  await pace({ quiet });
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} la ${url}`);
  const html = await res.text();
  if (/Firewall Captcha Authentication/i.test(html)) throw blocked(url);
  return html;
}

/** Un PDF de pe cdep.ro, cu aceeași pauză între cereri; o pagină HTML în loc de PDF înseamnă captcha sau eroare. */
export async function fetchCdepFile(url) {
  await pace();
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} la ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.subarray(0, 5).toString() !== '%PDF-') {
    if (/Firewall Captcha Authentication/i.test(buf.toString('utf8'))) throw blocked(url);
    throw new Error(`${url} nu e un PDF`);
  }
  return buf;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENTITIES[e.toLowerCase()] ?? m),
  );
/** Text dintr-o bucată de HTML, pe un rând, cu diacriticele cu virgulă. */
// Titlurile Camerei scriu ghilimelele ca „<< Noua casă >>” și exponenții ca „art.1<sup>1</sup>”: le păstrăm înainte să
// scoatem etichetele HTML, altfel „<< Noua casă >” arată ca o etichetă și dispare.
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export const clean = (html = '') =>
  decode(
    html
      .replace(/<sup>\s*(\d+)\s*<\/sup>/gi, (_, d) => [...d].map((x) => SUP[x]).join(''))
      .replace(/<<\s*/g, '„')
      .replace(/\s*>>/g, '”')
      .replace(/<\/?[a-z!][^>]*>/gi, ' '),
  )
    .replace(/"([^"]+)"/g, '„$1”')
    .replace(/ş/g, 'ș')
    .replace(/Ş/g, 'Ș')
    .replace(/ţ/g, 'ț')
    .replace(/Ţ/g, 'Ț')
    .replace(/\s+/g, ' ')
    .trim();

/** „PL-x 691/26.10.2026” sau „BP760/06.10.2026” → { numar: „PL-x 691/2026”, tip, nr, an, data }. */
export function parseNumber(raw) {
  const m = clean(raw).match(/^(BP|PL-x|Pl-x|PL|Pl|PHCD|PHC)\s*(\d+)\/(\d{2})\.(\d{2})\.(\d{4})/i);
  if (!m) return null;
  const [, tip, nr, zi, luna, an] = m;
  return { numar: `${tip}${tip.toUpperCase() === 'BP' ? '' : ' '}${nr}/${an}`, tip, nr: +nr, an: +an, data: `${an}-${luna}-${zi}` };
}

/** Rândurile unei liste pe an: idp, număr, titlu, stadiu și data stadiului. */
export function parseList(html) {
  const rows = [];
  for (const [, row] of html.matchAll(/<tr[^>]*>\s*<td>\d+\.<\/td>([\s\S]*?)<\/tr>/g)) {
    const link = row.match(/upl_pck2015\.proiect\?cam=2&(?:amp;)?idp=(\d+)">([^<]+)<\/a>/);
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1]);
    const number = link && parseNumber(link[2]);
    if (!number || cells.length < 3) continue;
    const [stadiu, stadiuData] = cells[2].split(/<br\s*\/?>/i).map(clean);
    rows.push({ idp: +link[1], ...number, titlu: clean(cells[1]), stadiu, stadiuData: stadiuData ?? null });
  }
  return rows;
}

// Culoarea celulei cu data, în derularea procedurii: albastru la Senat, portocaliu la Cameră, galben pal după votul final.
const SIDE = /bgcolor="?#(dfefff|fff0d8|ffffe8)/i;

/**
 * Rândurile primului tabel din `html`, fiecare cu celulele lui ({ open: eticheta <td>, html: conținutul }). Tabelele din
 * celule (comisiile de la „primire aviz de la:”, documentele) rămân întregi în celula lor: o expresie ne-lacomă
 * <td>…</td> s-ar opri la primul </td> din tabelul interior și ar pierde ce urmează (numele comisiei).
 */
export function procedureRows(html) {
  const rows = [];
  let depth = 0;
  let row = null;
  let cell = null;
  const endCell = (at) => {
    if (row && cell) row.push({ open: cell.open, html: html.slice(cell.from, at) });
    cell = null;
  };
  const endRow = (at) => {
    endCell(at);
    if (row) rows.push(row);
    row = null;
  };
  for (const m of html.matchAll(/<(\/?)(table|tr|td|th)\b[^>]*>/gi)) {
    const [tag, close, name] = m;
    if (/^table$/i.test(name)) {
      if (close && depth === 0) continue;
      depth += close ? -1 : 1;
      if (depth === 0) {
        endRow(m.index);
        break;
      }
    } else if (depth === 1) {
      if (/^tr$/i.test(name)) {
        endRow(m.index);
        if (!close) row = [];
      } else {
        endCell(m.index);
        if (!close && row) cell = { open: tag, from: m.index + tag.length };
      }
    }
  }
  endRow(html.length);
  return rows;
}

/**
 * Textul unei celule de acțiune. Un tabel din celulă devine numele comisiilor din el („primire aviz de la: Comisia pentru
 * industrii și servicii”, mai multe despărțite cu „; ”, apoi „ — ” înaintea notei care urmează, dacă e una: termenele,
 * „face parte din categoria legilor organice”); unul fără comisii (PDF-urile, „Forma adoptată de Senat”) dispare.
 */
const actionText = (html = '') =>
  clean(
    html.replace(/<table\b[\s\S]*?<\/table>/gi, (t) => {
      const names = [...t.matchAll(/structura2015\.co\?[^"'>]*?\bidc=\d+[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => clean(m[1])).filter(Boolean);
      return names.length ? ` ${names.join('; ')} — ` : ' ';
    }),
  ).replace(/(\s—)+$/, '').replace(/—(\s—)+/g, '—');

/** Fișa unui proiect: numerele (BPI, Cameră, Senat), camera decizională, stadiul, inițiatorii și derularea procedurii. */
export function parseSheet(html) {
  const start = html.indexOf('Nr. înregistrare');
  const head = html.slice(Math.max(0, start - 4000), start);
  const titles = [...head.matchAll(/<b>([^<]{20,})<\/b>/g)].map((m) => clean(m[1]));
  const field = (label) => {
    const m = html.slice(start).match(new RegExp(`${label}[^<]*</td>\\s*<td[^>]*>([\\s\\S]*?)</td>`, 'i'));
    return m ? clean(m[1]) : null;
  };
  const initiatori = [];
  let party = null;
  const initBlock = html.slice(start).match(/Initiator:([\s\S]*?)Obiect de reglementare/i)?.[1] ?? '';
  // Fiecare bucată începe cu numele (linkul fișei) și se poate termina cu eticheta partidului următor („- PNL:”).
  // Când semnează și senatori, grupurile arată ca „deputati - PSD:” sau „senatori - neafiliati:”: de acolo luăm și camera.
  // Când semnează doar deputați, fișa scrie „25 deputati, din care:” și apoi doar „- PSD:”. Liniuța din eticheta
  // partidului are spațiu înainte; cea din numele compuse („Sergiu-Mircea”) nu, așa că nu le confundăm.
  let rol = /^\s*\d+\s+senatori/i.test(clean(initBlock)) ? 'senator' : /^\s*\d+\s+deputati/i.test(clean(initBlock)) ? 'deputat' : null;
  // leg: legislatura mandatului din linkul fișei („leg=2020”). idm-ul e numărul din lista alfabetică a legislaturii, deci
  // același idm înseamnă alt om în altă legislatură (src/lib/signed.ts leagă semnăturile de pagina parlamentarului).
  for (const piece of initBlock.split(/(?=<a )/i)) {
    const name = piece.match(/structura2015\.mp\?idm=(\d+)([^>]*)>([^<]+)<\/a>/);
    const leg = name?.[2].match(/\bleg=(\d{4})/)?.[1];
    if (name) initiatori.push({ idm: +name[1], nume: clean(name[3]), partid: party, ...(rol && { rol }), ...(leg && { leg: +leg }) });
    const labels = [...clean(piece).matchAll(/(?:^|\s)(?:(deputati|senatori)\s*)?-\s*([^:,\-]{1,30}):/gi)];
    if (labels.length) {
      const [, who, label] = labels.at(-1);
      if (who) rol = /^senat/i.test(who) ? 'senator' : 'deputat';
      party = label.trim();
    }
  }
  const timeline = [];
  const proc = html.slice(html.indexOf('Derularea procedurii'));
  // Al doilea pas din aceeași zi are celula datei goală, doar colorată: ia data rândului de deasupra. Până pe 23 noiembrie
  // 2026 rândurile acestea se pierdeau (o treime din pași: raportul, dezbaterea și votul final din aceeași zi).
  let day = null;
  for (const cells of procedureRows(proc)) {
    const first = clean(cells[0]?.html);
    const date = first.match(/^\d{2}\.\d{2}\.\d{4}$/)?.[0];
    if (date) day = date;
    else if (!day || first !== '' || !SIDE.test(cells[0]?.open ?? '')) continue;
    const action = cells.slice(1).map((c) => actionText(c.html)).find((c) => c.length > 3);
    if (!action) continue;
    // Camera se vede după culoarea celulei cu data, și a celei goale: albastru la Senat, portocaliu la Cameră; galbenul
    // pal (#ffffe8) de după votul final nu e al niciunei camere.
    const color = cells[0].open.match(SIDE)?.[1]?.toLowerCase();
    const camera = color === 'dfefff' ? 'Senat' : color === 'fff0d8' ? 'Camera Deputaților' : null;
    // Votul din plen are linkul „rezultat vot” către lista nominală (scripts/straja-votes.mjs o citește).
    const idv = Number(cells.map((c) => c.html).join('').match(/evot2015\.Nominal\?idv=(\d+)/i)?.[1]) || null;
    timeline.push({ camera, data: day, actiune: action, ...(idv && { idv }) });
  }

  // Documentele: fiecare PDF stă într-o celulă, iar eticheta lui („Forma adoptată de Senat”) în celula următoare.
  const documente = [];
  for (const [, href, label] of html.matchAll(/<a href="(\/proiecte\/[^"]+\.pdf)"[^>]*>[\s\S]*?<\/a>\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/gi)) {
    if (!documente.some((d) => d.url.endsWith(href))) documente.push({ url: `${CDEP}${href}`, eticheta: clean(label) });
  }
  // Formele votate stau în derularea procedurii, cu adresă relativă („docs?2026/pl001_cd001_26.pdf”) și o celulă goală
  // înaintea etichetei („Forma adoptată de Cameră”).
  for (const [, href, label] of html.matchAll(/<a href="(docs\?[^"]+\.pdf)"[^>]*>[\s\S]*?<\/a>\s*<\/td>(?:\s*<td[^>]*>\s*(?:&nbsp;)?\s*<\/td>)?\s*<td[^>]*>([\s\S]*?)<\/td>/gi)) {
    const url = `${CDEP}/ords/pls/proiecte/${href}`;
    if (!documente.some((d) => d.url === url)) documente.push({ url, eticheta: clean(label) });
  }

  // Ultima trimitere la comisii: cine face raportul, cine dă aviz și termenele (amendamente, raport).
  const committees = (block) =>
    [...(block ?? '').matchAll(/structura2015\.co\?idc=(\d+)[^"]*">([^<]+)<\/a>/g)].map(([, idc, nume]) => ({ idc: +idc, nume: clean(nume) }));
  const isoDate = (d) => d?.replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, '$3-$2-$1') ?? null;
  const raport = [...proc.matchAll(/trimis pentru raport la:([\s\S]*?)<\/td>\s*<\/tr>/g)].at(-1)?.[1];
  const aviz = [...proc.matchAll(/trimis pentru aviz la:([\s\S]*?)<\/td>\s*<\/tr>/g)].at(-1)?.[1];
  const comisii = raport
    ? {
        raport: committees(raport),
        aviz: committees(aviz),
        termenAmendamente: isoDate(raport.match(/termen depunere amendamente:\s*([\d.]+)/)?.[1]),
        termenRaport: isoDate(raport.match(/termen depunere raport:\s*([\d.]+)/)?.[1]),
      }
    : null;

  // Consultarea publică de la Cameră: apare doar când Camera e prima sesizată, cu termenul, câte propuneri s-au trimis și
  // butonul „Trimite propunere” (un formular pe cdep.ro). null când fișa n-are rândul.
  const consultBlock = html.slice(start).match(/Consultare public[ăa]:([\s\S]*?)<\/table>/i)?.[1];
  const consultare = consultBlock
    ? {
        termen: isoDate(consultBlock.match(/Termen:\s*(\d{2}\.\d{2}\.\d{4})/)?.[1]),
        propuneri: Number(consultBlock.match(/propuneri\/sugestii depuse:\s*(\d+)/i)?.[1] ?? 0),
        formular: consultBlock.match(/href="(\/ords\/pls\/proiecte\/upl_pck2015\.form_sugestie\?idp=\d+)"/)?.[1]
          ? `${CDEP}${consultBlock.match(/href="(\/ords\/pls\/proiecte\/upl_pck2015\.form_sugestie\?idp=\d+)"/)[1]}`
          : null,
      }
    : null;
  // Rapoartele comisiilor (rp…pdf): au anexele cu amendamentele admise și respinse, cu autorul fiecăruia.
  const rapoarte = [...new Set([...html.matchAll(/href="(\/comisii\/[^"]+\/pdf\/\d{4}\/rp[^"]*\.pdf)"/gi)].map((m) => `${CDEP}${m[1]}`))];
  // Când Senatul a trimis inițiativa Camerei „ca primă Cameră sesizată” (art. 75 alin. (1) din Constituție), Senatul decide
  // la final, oricât ar scrie câmpul „Camera decizionala” al fișei: pe Pl-x 747 și 748/2026 fișa zicea „Camera
  // Deputaţilor”, deși adresa Senatului din 9 noiembrie 2026 le dă competența decizională Senatului.
  const decizionalaFisa = field('Camera decizionala:');
  const primaCamera = timeline.some((r) => /trimiterea .*la Camera Deputa\S*,? ca prim[ăa] Camer[ăa]/i.test(r.actiune));
  const cameraDecizionala = primaCamera && /^camera deputa/i.test(decizionalaFisa ?? '') ? 'Senatul' : decizionalaFisa;
  return {
    titlu: titles.at(-1) ?? null,
    bpi: field('- B\\.P\\.I\\.:'),
    numarCamera: field('- Camera Deputa'),
    numarSenat: field('- Senat:'),
    cameraDecizionala,
    ...(cameraDecizionala !== decizionalaFisa && { cameraDecizionalaFisa: decizionalaFisa }),
    caracter: field('Caracter:'),
    urgenta: field('Procedura de urgenta:'),
    stadiu: field('Stadiu:'),
    initiatori,
    obiect: field('Obiect de reglementare:'),
    timeline,
    documente,
    comisii,
    consultare: consultare?.termen ? consultare : null,
    rapoarte,
  };
}

const LUNI = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
/** Grupurile cum le scrie Camera („Neafil.”, „Mino”, „SOS RO”, „PSD(afiliat)”, „PSD afiliat”) → numele de pe site. */
export function voteParty(raw = '') {
  const p = clean(raw).replace(/[\s(]+afiliat\)?\s*$/i, '').trim();
  if (!p || /^neafil/i.test(p)) return 'Neafiliați';
  if (/^mino/i.test(p)) return 'Minorități';
  if (/^SOS\b/i.test(p)) return 'SOS';
  return p.toUpperCase();
}
const CDEP_VOTE = { DA: 'pentru', NU: 'contra', AB: 'abtinere', '-': 'nu a votat' };
const TOTAL_ROWS = { prezenti: /^- Prezenti/i, pentru: /^- Pentru/i, contra: /^- Contra/i, abtineri: /^- Abtineri/i, nuAuVotat: /^- Nu au votat/i };

/**
 * Pagina unui vot din plen (evot2015.Nominal): data și ora, subiectul („Vot final” / „Respingere”, numărul proiectului),
 * totalurile (pe toată Camera și pe grupuri) și lista nominală a celor prezenți, cu `idm`-ul fișei fiecărui deputat
 * (senatorii de la o ședință comună vin cu `senator: true`, fără `idm`, iar votul cu `joint: true`).
 * Deputații afiliați unui grup („PSD(afiliat)”) sunt numărați de Cameră la grupul acela; îi păstrăm la fel, cu `afiliat`.
 */
export function parseVote(html) {
  const head = clean(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? '');
  const d = head.match(/(\d{1,2})\s+([a-zăâîșț]+)\s+(\d{4})/i);
  const month = d ? LUNI.indexOf(d[2].toLowerCase()) + 1 : 0;
  const date = d && month ? `${d[3]}-${String(month).padStart(2, '0')}-${d[1].padStart(2, '0')}` : null;
  const time = head.match(/ora\s+(\d{1,2}:\d{2})/)?.[1] ?? null;

  const subjectCell = html.match(/Subiect vot:<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/i)?.[1] ?? '';
  const subiect = clean(subjectCell.match(/<b>([\s\S]*?)<\/b>/i)?.[1] ?? '') || null;
  const detaliu = clean(subjectCell.replace(/<b>[\s\S]*?<\/b>/i, '').split(/<a /i)[0]) || null;
  const bill = subjectCell.match(/upl_pck2015\.proiect\?idp=(\d+)[^>]*>([^<]+)<\/a>/i);

  // Tabelul totalurilor: prima coloană e eticheta, a doua totalul, apoi câte una pe grup, în ordinea din antet.
  const table = html.match(/<b>Optiune:<\/b>([\s\S]*?)<\/table>/i)?.[1] ?? '';
  const rows = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) => [...r[1].matchAll(/<td[^>]*>([\s\S]*?)(?=<td|$)/gi)].map((c) => clean(c[1])));
  const headRows = table.split(/<tr/i);
  const cellsOf = (row) => (row.match(/<td[^>]*>[\s\S]*?(?=<td|$)/gi) ?? []).map((c) => clean(c));
  // La o ședință comună antetul are două rânduri: „Camera Deputatilor” și „Senat”, apoi grupurile fiecăreia. Grupurile
  // cu același nume din cele două camere se adună.
  const joint = /colspan/i.test(headRows[0]);
  const groups = (joint ? cellsOf(headRows[1] ?? '') : cellsOf(headRows[0]).slice(1)).map(voteParty); // fără „Total”
  const num = (s) => (/^\d+$/.test(s ?? '') ? Number(s) : 0);
  const totals = { prezenti: 0, pentru: 0, contra: 0, abtineri: 0, nuAuVotat: 0 };
  const parties = [];
  const slots = groups.map((party) => parties.find((p) => p.party === party) ?? parties[parties.push({ party, prezenti: 0, pentru: 0, contra: 0, abtineri: 0, nuAuVotat: 0 }) - 1]);
  for (const cells of rows) {
    const key = Object.keys(TOTAL_ROWS).find((k) => TOTAL_ROWS[k].test(cells[0] ?? ''));
    if (!key) continue;
    totals[key] = num(cells[1]);
    for (const p of new Set(slots)) p[key] = 0;
    cells.slice(2).forEach((c, i) => slots[i] && (slots[i][key] += num(c)));
  }

  // La o ședință comună lista îi are și pe senatori, cu o coloană în plus („senator” / „deputat”). `idm`-ul unui senator
  // (cam=1) e din alt șir de numere decât al deputaților, deci nu-l păstrăm: s-ar lega de fișa unui deputat.
  const members = [];
  for (const [, idm, cam, nume, tip, grup, vot] of html.matchAll(
    /structura2015\.mp\?idm=(\d+)(?:&(?:amp;)?cam=(\d))?[^"]*">([^<]+)<\/a><\/td>\s*(?:<td[^>]*>\s*(senator|deputat)\s*<\/td>\s*)?<td[^>]*>([^<]*)<\/td>\s*<td[^>]*>\s*([^<]*?)\s*<\/td>/gi,
  )) {
    const senator = cam === '1' || /^senator$/i.test(tip ?? '');
    members.push({ ...(senator ? { senator: true } : { idm: +idm }), nume: clean(nume), partid: voteParty(grup), ...(/\(afiliat\)/i.test(grup) && { afiliat: true }), vot: CDEP_VOTE[vot.trim()] ?? (vot.trim() || 'nu a votat') });
  }
  return { date, time, subiect, detaliu, proiect: bill ? { idp: +bill[1], numar: clean(bill[2]) } : null, ...(members.some((m) => m.senator) && { joint: true }), totals, parties, members };
}
