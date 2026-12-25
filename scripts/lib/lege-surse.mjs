// De unde vine textul în vigoare al unui act, în ordine:
// 1. biblioteca noastră de acte, din copia locală (lege-arhiva.mjs), fără rețea; pentru o ordonanță de urgență nouă, pe care
//    ea n-o are încă despărțită pe articole, textul din Monitorul Oficial de pe pagina ei (data/texts/oug-…);
// 2. Consiliul Legislativ (lege-consiliu.mjs), când biblioteca nu are actul, nu poate separa sigur un articol cerut sau
//    știe o schimbare publicată după forma ei;
// 3. legislatie.just.ro, când celelalte două nu au actul. Din 22 decembrie 2026 refuză programele: după un refuz nu-l mai
//    cerem deloc, nici în zilele următoare, până nu e repornit de mână (data/portal-just.json, lib/legislatie.mjs).
//
// Un articol pe care biblioteca îl are sigur și la zi rămâne al ei: Consiliul scrie uneori indicii ca cifre („alin. (21)” în
// loc de (2^1)) și păstrează texte abrogate sau căzute la Curtea Constituțională. De la Consiliu vin doar celelalte articole,
// fiecare cu forma lui. Un articol nesigur în ambele rămâne negăsit, cu motivul: mai bine lipsește decât să fie altul.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contractAtLeast } from './contract-acte.mjs';
import { archiveAct, articlesOf, changesSince, findAct, openArchive, recentChanges, touches } from './lege-arhiva.mjs';
import { COUNCIL_PAGE, CouncilError, councilLabel, councilSource } from './lege-consiliu.mjs';
import { PORTAL, PortalError, fetchAct } from './legislatie.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const COUNCIL_CACHE = path.join(ROOT, '.cache', 'consiliu');
const dayBefore = (iso) => new Date(Date.parse(`${iso}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);

/** Ordonanțele de urgență cu text la noi: apar pe site în ziua Monitorului, înainte să ajungă în bibliotecă. */
function ownOrdinances() {
  let items = [];
  try {
    items = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'ordonante', 'index.json'), 'utf8')).items;
  } catch {}
  return items.flatMap((x) => {
    const file = path.join(ROOT, 'data', 'texts', x.slug, 'ordonanta.txt');
    if (!x.mo?.date || !fs.existsSync(file)) return [];
    return [{ slug: x.slug, kind: 'oug', cite: `Ordonanța de urgență a Guvernului nr. ${x.n}/${x.year}`, title: x.title, date: x.mo.date, portalId: x.portalId ?? null, text: fs.readFileSync(file, 'utf8') }];
  });
}
const HEAD = /^(?:Art\.|Articolul)\s+(\d+(?:\^\d+)?|[IVXLC]+(?:\^\d+)?|unic)\.?(?:\s*[-–—]+\s*(.*))?$/;
/** Articolele unei ordonanțe din textul ei („Art. 46. — (1) …”), cu aceleași verificări ca în bibliotecă. */
export function ordinanceArticles(text) {
  const items = [];
  for (const line of text.split('\n')) {
    // Semnăturile și anexele vin după ultimul articol.
    if (/^\s*(?:PRIM-MINISTRU|ANEX[AĂ]\b)/.test(line)) break;
    const m = HEAD.exec(line.trim());
    if (m) items.push({ k: 'u', id: m[1], u: { kind: 'articol', label: `Articolul ${m[1]}`, blocks: [] } });
    const own = m ? m[2] : line;
    if (own) items.at(-1)?.u.blocks.push({ t: 'p', text: own });
  }
  return articlesOf({ items });
}

/**
 * Sursele unei rulări. `changed`: changedArticles (lib/baseline.mjs); `maxCouncil`: câte cereri poate primi Consiliul.
 * Restul opțiunilor sunt pentru teste.
 */
export function lawSources({ today, changed, maxCouncil = 60, archive = openArchive(), council, portal = fetchAct, ordinances = ownOrdinances }) {
  council ??= councilSource({ dir: COUNCIL_CACHE, today, max: maxCouncil });
  const own = ordinances();
  let recent = null;
  let portalDown = null;
  const memo = new Map();
  const once = (key, fn) => {
    if (!memo.has(key)) memo.set(key, fn());
    return memo.get(key);
  };
  // Fiecare schimbare a actului de după `since`, din relațiile bibliotecii și din textul legilor din ultimul an.
  const changes = (act, since, before) => {
    recent ??= recentChanges(archive, changed, { today, extra: own.filter((x) => x.date >= (archive.dataDate ?? today)) });
    const list = changesSince(archive, act, since, { recent, before });
    if (before || list.some((c) => c.effect === 'abroga_total')) return list;
    // O abrogare publicată înaintea ultimei forme se aplică uneori la câteva luni după ea (Legea nr. 263/2010). Un act cu o
    // formă mai nouă de atât a mers mai departe: relația greșește (Legea nr. 94/1992, republicată în 2009).
    const lastForm = archive.currentText(act, today, { articles: true })?.since;
    const repeal = changesSince(archive, act, null, { recent }).find((c) => c.effect === 'abroga_total' && c.sure && c.date <= since && !(Date.parse(lastForm) > Date.parse(c.date) + 400 * 864e5));
    // Uneori se aplică abia după câțiva ani (Legea nr. 277/2010, abrogată din 2024 de o lege din 2016): atunci starea actului o
    // confirmă, în datele de la contractul 1.14 încoace.
    const stands = act.status === 'abrogat' && contractAtLeast(archive.meta?.contract, 14);
    const total = repeal ?? (stands && changesSince(archive, act, null, { recent }).find((c) => c.effect === 'abroga_total' && c.sure && c.date <= since));
    return total ? [...list, total] : list;
  };

  /** De ce nu putem da articolul `num` al unei forme; null când textul e sigur (chiar dacă a fost schimbat după ea). */
  function trouble(entry, num) {
    const a = entry.article(num);
    if (entry.broken) return entry.broken;
    if (!a) return 'articolul nu apare în forma actului';
    if (a.unsure) return a.unsure;
    if (entry.since && (entry.since.some((c) => touches(c, num) && (!c.nums || noted(a, c))) || newerNote(a, entry.eve))) return 'schimbat de la publicarea ordonanței încoace, iar forma de dinainte nu e la noi';
    return null;
  }
  function entryOf(source, res, later, extra) {
    const byNum = new Map();
    for (const a of res.articles) {
      const same = byNum.get(a.num);
      if (same) same.duplicates = (same.duplicates ?? 0) + 1;
      else byNum.set(a.num, { ...a });
    }
    // „Articolul III” nu ține loc de „articolul 3”: în copia unei legi poate fi articolul alteia, dintr-o notă.
    const article = (num) => byNum.get(num) ?? (num === 'unic' ? byNum.get('1') : num === '1' ? byNum.get('unic') : null) ?? null;
    return { source, title: res.title, form: res.form, articles: res.articles, article, broken: res.broken ?? null, later, ...extra };
  }

  // Notele Consiliului pot pomeni o schimbare pe care biblioteca încă n-o știe: „Modificat prin LEGEA 61/2026 -- alin. (2)”.
  const NOTE_ACT = /\b(LEGEA|ORDONANȚA DE URGENȚĂ A GUVERNULUI|ORDONANȚA GUVERNULUI) (\d+)\/(\d{4}) --/;
  const NOTE_KIND = { LEGEA: 'LEGE', 'ORDONANȚA DE URGENȚĂ A GUVERNULUI': 'ORDONANȚĂ DE URGENȚĂ', 'ORDONANȚA GUVERNULUI': 'ORDONANȚĂ' };
  const number = (c) => c.cite.split(' ').at(-1);
  const noted = (a, c) => a.notes.some((n) => n.includes(` ${number(c)}`));
  const newerNote = (a, date) =>
    (a?.notes ?? []).some((n) => {
      const m = NOTE_ACT.exec(n);
      const from = m && Number(m[3]) >= Number(date.slice(0, 4)) && archive ? findAct(archive, { tipAct: NOTE_KIND[m[1]], numar: m[2], an: m[3] }) : null;
      return from?.mo_date > date;
    });

  const fromArchive = (act, before) =>
    once(`arhiva ${councilLabel(act)} ${before ?? ''}`, () => {
      // La o ordonanță: forma din ajunul publicării ei.
      const res = archive && archiveAct(archive, act, { day: before ? dayBefore(before) : today });
      return res ? entryOf('arhiva', res, changes(res.act, res.form.date, before), { portalId: res.portalId, act: res.act }) : null;
    });
  const fromOrdinance = (act, before) =>
    once(`ordonanță ${councilLabel(act)} ${before ?? ''}`, () => {
      const x = act.tipAct === 'ORDONANȚĂ DE URGENȚĂ' && own.find((o) => o.slug === `oug-${act.numar}-${act.an}`);
      const known = x && archive && findAct(archive, act);
      if (!x || x.date >= (before ?? '9')) return null;
      return entryOf('monitor', { title: `${x.cite} ${x.title ?? ''}`.trim(), form: { kind: 'published', date: x.date }, ...ordinanceArticles(x.text) }, known ? changes(known, x.date, before) : [], { portalId: known?.portal_id ?? x.portalId, act: known || null });
    });
  const fromCouncil = (act, lib, before) =>
    once(`consiliu ${councilLabel(act)} ${before ?? ''}`, async () => {
      const known = lib?.act ?? (archive && findAct(archive, act));
      // Forma Consiliului e doar cea de azi: la o ordonanță e bună pentru articolele neschimbate de la publicarea ei, și
      // pentru cele a căror schimbare nu e încă în notele lor, deci nici în text.
      const since = before && known ? changes(known, dayBefore(before), null) : null;
      if (before && !since) return null;
      const res = await council.get(act, { newest: lib?.later[0] ?? null });
      if (!res) return null;
      // Forma cuprinde schimbările publicate până la ultimul act din ea, cu el cu tot.
      const by = res.by?.tipAct && archive ? findAct(archive, res.by) : null;
      const form = by ? { ...res.form, date: by.mo_date, by: by.cite } : res.form;
      const extra = { portalId: lib?.portalId ?? known?.portal_id ?? null };
      if (before) return entryOf('consiliu', { ...res, form }, [], { ...extra, since: form.date < before ? [] : since, eve: dayBefore(before) });
      const later = (known ? changes(known, form.date, null) : []).filter((c) => number(c) !== `${res.by?.numar}/${res.by?.an}`);
      const entry = entryOf('consiliu', { ...res, form }, later, extra);
      // O schimbare publicată înainte, dar nepomenită în notele articolului ei, nu a fost pusă în text.
      const missed = (lib?.later ?? []).filter((c) => c.nums && c.date <= form.date).map((c) => ({ ...c, nums: c.nums.filter((n) => entry.article(n) && !noted(entry.article(n), c)) }));
      return { ...entry, later: [...later, ...missed.filter((c) => c.nums.length)] };
    });

  return {
    council,
    touches,
    /** Schimbările actului publicate după `since` care ating unul dintre articole; abrogarea întregului act, oricând a apărut. */
    changedSince(act, since, nums) {
      const known = archive && findAct(archive, act);
      return known ? changes(known, since, null).filter((c) => c.sure && (c.effect === 'abroga_total' || (c.date > since && nums.some((n) => touches(c, n))))) : [];
    },
    /**
     * Actul, din biblioteca noastră dacă are măcar un articol cerut, altfel din sursa următoare; articolele care nu sunt
     * sigure sau la zi acolo vin de la Consiliu, dacă le are mai bune (`from`: sursa și forma lor). `before`: ziua
     * Monitorului unei ordonanțe, pentru forma de dinaintea ei.
     * @returns {Promise<{ found: false, reason: string, retry?: boolean } | { found: true, source, form, title, url, articles, later, article, trouble, lateChange, from }>}
     */
    async get(act, nums, { before = null } = {}) {
      // Un articol care lipsește e mai rău decât unul cu textul dinaintea ultimei schimbări.
      const bad = (e, n) => (trouble(e, n) ? 2 : lateChange(e, n) ? 1 : 0);
      let lib = fromArchive(act, before);
      if (!lib || lib.broken) {
        const ordinance = fromOrdinance(act, before);
        if (ordinance && !ordinance.broken) lib = ordinance;
      }
      let best = lib;
      let other = null;
      let failed = null;
      // Sursa unui articol: biblioteca, dacă îl are cel puțin la fel de bun ca al Consiliului.
      const better = (n) => bad(other, n) - bad(lib, n) || (bad(lib, n) === 2 ? 0 : (newerNote(other.article(n), lib.form.date) || (bad(lib, n) && other.form.date > lib.form.date)) ? -1 : 0);
      const pick = (n) => (lib && other ? (better(n) < 0 ? other : lib) : (other ?? best));
      if (!lib || nums.some((n) => bad(lib, n)) || (lib.broken && !nums.length)) {
        try {
          other = await fromCouncil(act, lib, before);
          // Fără niciun articol cerut în bibliotecă, tot actul vine de la Consiliu.
          if (other && (!lib || (lib.broken && !other.broken) || (nums.length && nums.every((n) => pick(n) === other)))) best = other;
        } catch (err) {
          if (!(err instanceof CouncilError)) throw err;
          failed = `Consiliul Legislativ n-a răspuns (${err.message})`;
        }
      }
      if (!best && !before) {
        try {
          if (portalDown) throw portalDown;
          const res = await portal(act);
          if (res.found) best = entryOf('portal', { ...res, form: { kind: 'consolidated', date: null } }, [], { url: res.url });
        } catch (err) {
          if (!(err instanceof PortalError)) throw err;
          portalDown = err;
          // Nici biblioteca, nici Consiliul n-au putut fi întrebate: nu știm nimic despre act.
          if (!archive && failed) throw new PortalError(`${failed}; legislatie.just.ro: ${err.message}`);
        }
      }
      if (!best) return { found: false, reason: failed ? `nu e în biblioteca noastră, iar ${failed}` : before ? 'nu avem forma lui de dinaintea ordonanței' : 'nu e în biblioteca noastră și nici la Consiliul Legislativ', ...(failed && { retry: true }) };
      return {
        found: true,
        from: (num) => (pick(num) === best ? null : { source: pick(num).source, form: pick(num).form }),
        source: best.source,
        form: best.form,
        title: best.title,
        url: best.url ?? (best.portalId ? `${PORTAL}/Public/DetaliiDocument/${best.portalId}` : COUNCIL_PAGE),
        articles: best.articles,
        later: best.later.filter((c) => c.sure),
        ...(failed && nums.some((n) => bad(best, n)) && { retry: true }),
        article: (num) => pick(num).article(num),
        trouble: (num) => trouble(pick(num), num),
        // O schimbare spusă de o singură sursă ne face să mai căutăm, dar nu o dăm drept sigură.
        lateChange: (num) => lateChange({ later: pick(num).later.filter((c) => c.sure) }, num),
      };
    },
  };
}

/** Schimbarea de după formă care atinge articolul, sau null. Abrogarea întregului act e spusă o dată, la act. */
function lateChange(entry, num) {
  return entry.later.find((c) => c.effect !== 'abroga_total' && touches(c, num)) ?? null;
}
