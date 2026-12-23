// Textul în vigoare de la Consiliul Legislativ: căutarea din „Evidența legislației”, legată de pe www.clr.ro. Un act
// modificat are acolo forma consolidată la zi, ca XML; unul nemodificat încă nu apare.
//
// API-ul nu e documentat. Îl folosim cu grijă: doar pentru actele pe care biblioteca noastră nu le are curate sau la zi
// (lege-surse.mjs), o cerere la cel puțin 5 secunde, un act cel mult o dată pe zi, și ne oprim până a doua zi la primul refuz.
// Răspunsul are și numele angajaților care au lucrat la text: nu le scriem nicăieri.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { maskCnp } from '../../acte-server/lib/cnp.mjs';
import { writeFileAtomic } from './atomic.mjs';
import { UA, pacer } from './legislatie.mjs';

const SEARCH_URL = 'http://86.105.216.125:5006/api/searchFC';
const PAUSE_MS = 5000;
const TIMEOUT_MS = 120_000;
/** Pagina din care citește căutarea, pentru cine vrea să verifice. */
export const COUNCIL_PAGE = 'http://86.105.216.125:81';

const PREFIX = { LEGE: 'L', 'ORDONANȚĂ DE URGENȚĂ': 'OUG', ORDONANȚĂ: 'OG', HOTĂRÂRE: 'HG', 'DECRET-LEGE': 'DL' };
/** Eticheta actului în evidența Consiliului: „L95/2006”. */
export const councilLabel = ({ tipAct, numar, an }) => `${PREFIX[tipAct]}${numar}/${an}`;

/** Consiliul nu răspunde sau refuză: nu înseamnă că actul nu există acolo. */
export class CouncilError extends Error {}

// ─── Cererile ───────────────────────────────────────────────────────────────────────────────────────────────────

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/**
 * Căutarea, cu un act cerut cel mult o dată pe zi (răspunsul stă în `dir`, fără numele angajaților). `max`: câte cereri
 * poate face rularea. Un refuz (403, 429, o pagină în locul JSON-ului) oprește cererile până a doua zi, în toate procesele.
 */
export function councilSource({ dir, today, max = Infinity, fetchImpl = fetch, pauseMs = PAUSE_MS }) {
  const pace = pacer(dir, pauseMs);
  const refusal = path.join(dir, 'refuz.json');
  const stats = { requests: 0 };
  async function ask(label) {
    const no = readJson(refusal);
    if (no?.day === today) throw new CouncilError(`cererile sunt oprite azi: ${no.reason}`);
    if (stats.requests >= max) throw new CouncilError(`cele ${max} cereri ale rulării s-au terminat`);
    stats.requests++;
    const criteria = { etichetaAct: label, emitent: '', nrAct: '', anPublicare: '', anEmitere: '', categAct: '', titlu: '', cuvinteCheie: '' };
    let res, body;
    try {
      await pace.turn();
      res = await fetchImpl(SEARCH_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'User-Agent': UA, 'Content-Type': 'application/json', 'Accept-Language': 'ro-RO,ro;q=0.9' },
        body: JSON.stringify({ searchCriteria: criteria }),
      });
      body = await res.text();
    } catch (err) {
      throw new CouncilError(err.name === 'TimeoutError' ? `fără răspuns în ${TIMEOUT_MS / 1000} s` : String(err.message));
    } finally {
      pace.done();
    }
    let data = null;
    try {
      data = JSON.parse(body).data;
    } catch {}
    if (!res.ok || !Array.isArray(data)) {
      const reason = `HTTP ${res.status}${res.ok ? ', fără JSON-ul așteptat' : ''}`;
      if ([401, 403, 429].includes(res.status) || res.ok) writeFileAtomic(refusal, JSON.stringify({ day: today, reason }));
      throw new CouncilError(reason);
    }
    return data;
  }
  return {
    stats,
    /** Forma consolidată a actului, sau null când Consiliul nu-l are. `newest`: ultima schimbare știută, { cite, date }. */
    async get(act, { newest = null, maxAgeDays = 7 } = {}) {
      const label = councilLabel(act);
      const file = path.join(dir, `${label.replace('/', '-')}.json.gz`);
      let saved = null;
      try {
        saved = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
      } catch {}
      // Un răspuns de zilele trecute e bun cât timp nu știm o schimbare mai nouă decât forma din el.
      const last = saved && lastChange(saved.rows[0]?.file);
      const has = !newest || (last && (newest.cite.endsWith(` ${last.numar}/${last.an}`) || newest.date <= last.date));
      const fresh = saved && (saved.day === today || (has && Date.parse(today) - Date.parse(saved.day) < maxAgeDays * 864e5));
      if (!fresh) {
        try {
          // Doar câmpurile de mai jos: restul răspunsului are numele angajaților.
          const rows = (await ask(label)).filter((d) => d.etichetaAct === label && d.continutXML).map((d) => ({ title: d.titlu, version: d.versiune, file: d.denumireFisierConsolidare, made: (d.dataCreare ?? '').slice(0, 10) || null, xml: maskCnp(d.continutXML) }));
          saved = { label, day: today, rows };
          writeFileAtomic(file, zlib.gzipSync(JSON.stringify(saved)));
        } catch (err) {
          if (!(err instanceof CouncilError) || !saved) throw err;
        }
      }
      const row = saved.rows[0];
      if (!row) return null;
      const by = lastChange(row.file);
      return { title: clean(row.title).replace(/\s*\^\)/g, ''), by, form: { kind: 'consolidated', date: by?.date ?? row.made }, articles: councilArticles(row.xml, today) };
    },
  };
}

/**
 * Ultimul act cuprins în formă, din numele fișierului: „L952006V1_DST_OUG492026_10-12-2026.xml” e Legea nr. 95/2006 cu OUG
 * nr. 49/2026 cu tot. Ziua e a semnării lui, nu a publicării în Monitorul Oficial (OUG nr. 54/2026: 18 și 19 decembrie).
 */
function lastChange(file) {
  const m = /_DST_([A-Z]+)(\d+)(\d{4})_(\d{2})-(\d{2})-(\d{4})\.xml$/i.exec(file ?? '');
  return m && { tipAct: Object.keys(PREFIX).find((k) => PREFIX[k] === m[1].toUpperCase()) ?? null, numar: m[2], an: m[3], date: `${m[6]}-${m[5]}-${m[4]}` };
}

// ─── Textul din XML ─────────────────────────────────────────────────────────────────────────────────────────────

const ENTITY = { lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', amp: '&' };
const decode = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (ENTITY[name] ?? all)));
const CEDILLA = { ş: 'ș', ţ: 'ț', Ş: 'Ș', Ţ: 'Ț' };
const clean = (s) => decode(s ?? '').replace(/[şţŞŢ]/g, (c) => CEDILLA[c]).replace(/\s+/g, ' ').trim();

/** Arborele de elemente <P Tip="…" Et="…">: { tip, et, tag, kids: [text | element] }. */
function parseXml(xml) {
  const root = { tip: 'ACT', kids: [] };
  const stack = [root];
  for (const m of xml.matchAll(/<(\/?)([A-Za-z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g)) {
    const top = stack.at(-1);
    if (m[5] !== undefined) {
      const text = clean(m[5]);
      if (text) top.kids.push(text);
    } else if (m[2] === 'ACT' || m[2] === 'br') continue;
    // O formulă e o imagine scrisă chiar în XML; elementul ei nu se închide.
    else if (m[2] === 'img') top.kids.push('[formulă: imagine]');
    else if (m[1]) {
      if (stack.length > 1) stack.pop();
    } else {
      const attrs = Object.fromEntries([...m[3].matchAll(/([\w:]+)="([^"]*)"/g)].map((x) => [x[1], clean(x[2])]));
      const node = { tip: attrs.Tip ?? '', et: attrs.Et ?? '', tag: attrs.Tag ?? '', kids: [] };
      top.kids.push(node);
      if (!m[4]) stack.push(node);
    }
  }
  return root;
}

const textOf = (node) => node.kids.map((k) => (typeof k === 'string' ? k : textOf(k))).join(' ');
// „^) A se vedea LEGEA 35/2019: în tot cuprinsul legii, sintagma „CMDR” se înlocuiește cu sintagma „CMSR””: Consiliul nu
// schimbă expresia în text, ci o însoțește de semnul ^).
const REPLACED = /^\^\)\s*/;
const stems = (s) => s.toLowerCase().match(/[\p{L}\d]+/gu)?.map((w) => w.slice(0, 4)) ?? [];
/** Expresiile înlocuite de notă, fiecare ca lista rădăcinilor ei: „stagiului de cotizare” e „stagiu de cotizare”. */
const replacedIn = (note) => [...note.split(/\bse (?:înlocui|va citi|vor citi|modific)/)[0].matchAll(/[„«"]([^”»"]{2,})[”»"]/g)].map((m) => stems(m[1])).filter((x) => x.length);

// Consiliul pune în text și o schimbare care se aplică abia de la o zi viitoare; doar nota spune asta.
const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const datesIn = (note) => [...note.matchAll(new RegExp(`(\\d{1,2})(?:-a)? (${MONTHS.join('|')}) (\\d{4})`, 'g'))].map((m) => `${m[3]}-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`);
// Un text declarat neconstituțional rămâne și el în formă, cu nota deciziei. Când a căzut toată legea care l-a pus, textul de
// dinaintea ei nu mai e în formă (Legea nr. 208/2015 cu OUG nr. 26/2020).
const ANNULLED = /neconstitu\p{L}+,? în (?:ansamblul|întregime|totalitate)/iu;
// Pragurile achizițiilor publice (Legea nr. 98/2016, art. 7) se schimbă la doi ani fără o lege; în formă au rămas cele din 2018.
const OLD_SUMS = /praguri modificate de către Comisia Europeană/i;
const isWarning = (note, today) => /gradual|neconstitu/i.test(note) || datesIn(note).some((d) => d > today);

/**
 * Articolele actului, cu forma celor de pe portal. Consiliul păstrează textul abrogat și îl marchează (Tag="Abrogat"): în
 * locul lui scriem „Abrogat.”, ca nimeni să nu-l creadă în vigoare. Notele de care depinde sensul
 * textului (se aplică abia după `today`, declarat neconstituțional) vin primele. Articolele din anexe nu sunt ale actului.
 */
export function councilArticles(xml, today) {
  const articles = [];
  const everywhere = [];
  const lines = (node, notes, out, mark = '') => {
    // Primul rând al elementului: marcajul și textul de până la primul copil.
    let open = mark;
    const flush = (text) => {
      const line = [open, text].filter(Boolean).join(' ');
      if (line) out.push(line);
      open = '';
    };
    for (const k of node.kids) {
      if (typeof k === 'string') {
        flush(k);
        continue;
      }
      if (k.tip === 'NFC' || REPLACED.test(textOf(k))) {
        notes.push(clean(textOf(k)));
        continue;
      }
      if (open) flush('');
      // Un articol în articol e textul nou al altei legi, citat (Tip="CIT").
      const label = /^[-–—]$/.test(k.et) ? '-' : k.tip === 'PAR' ? '' : k.tip === 'Art' ? `Articolul ${k.et}` : k.et;
      if (k.tag === 'Abrogat') {
        out.push(`${label} Abrogat.`.trim());
        k.kids.filter((x) => x.tip === 'NFC').forEach((x) => notes.push(clean(textOf(x))));
      } else lines(k, notes, out, label);
    }
    if (open) flush('');
  };
  const walk = (node) => {
    let article = null;
    let title = null;
    for (const k of node.kids) {
      if (typeof k === 'string') continue;
      if (k.tip === 'Art') {
        const num = k.et.replace(/\s+/g, '').replace(/\.(?=\d{3})|\.$/g, '').toLowerCase();
        const [body, notes] = [[], []];
        if (title) body.push(title);
        title = null;
        lines(k, notes, body);
        article = { num, label: `Articolul ${k.et.replace(/\s+/g, '')}`, content: k.tag === 'Abrogat' ? 'Abrogat.' : body.join('\n'), notes };
        articles.push(article);
      } else if (k.tip === 'NFC') {
        // Nota de după articol e a lui; după un titlu de capitol, a capitolului.
        article?.notes.push(clean(textOf(k)));
      } else {
        article = null;
        const text = clean(textOf(k));
        // Denumirea marginală stă înaintea articolului ei.
        if (k.tip === 'DM') title = text;
        else if (k.tip === 'PAR' && REPLACED.test(text)) everywhere.push(text.replace(REPLACED, ''));
        else if (!/^AN/i.test(k.tip)) walk(k);
      }
    }
  };
  walk(parseXml(xml));
  for (const a of articles) {
    if (a.notes.some((n) => ANNULLED.test(n))) a.unsure = 'Consiliul Legislativ arată încă textul unei legi declarate neconstituționale în întregime';
    const warnings = a.notes.filter((n) => isWarning(n, today));
    if (warnings.length) a.notes = [...warnings.map((n) => `Notă: ${n}`), ...a.notes.filter((n) => !warnings.includes(n))];
    if (!/\^\)/.test(a.content)) continue;
    // Notele expresiilor însemnate chiar în articol: cuvintele dinaintea semnului sunt ale notei. Un semn fără nota lui aduce
    // toate notele de felul ăsta ale actului.
    const marks = [...a.content.matchAll(/\^\)/g)].map((m) => stems(a.content.slice(Math.max(0, m.index - 200), m.index)));
    const says = (note, before) => (/denumirea actuală/.test(note) ? before.slice(-20).some((w) => /^(?:mini|auto|agen)/.test(w)) : replacedIn(note).some((words) => words.every((w, i) => before.at(i - words.length) === w)));
    const lost = marks.some((before) => !everywhere.some((note) => says(note, before)));
    a.notes.unshift(...everywhere.filter((note) => lost || marks.some((before) => says(note, before))).map((note) => `Notă: ${note}`));
    a.content = a.content.replace(/\s*\^\)/g, '');
    if (a.notes.some((n) => OLD_SUMS.test(n))) a.unsure = 'Consiliul Legislativ arată sume vechi, schimbate între timp de Comisia Europeană';
  }
  return articles;
}
