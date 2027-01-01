#!/usr/bin/env node
// Trimiterile din proiectele puse în consultare de ministere (data/guvern/index.json), verificate cu aceleași reguli ca
// proiectele din Parlament (lint-bills.mjs). Deocamdată rezultatele nu apar pe site.
//
//   node scripts/trimiteri/ministere.mjs [--json=<fișier>]
//
// Ce e altfel decât la Parlament:
// - citim proiectul întreg, nu doar punctele pomenite în analiză: 42 din cele 102 proiecte n-au fișier în data/citari;
// - textul vine din documentul original când îl avem în .cache/guvern, cu cifrele ridicate („alin. (1^1)”), altfel din
//   data/texts. Fără ele, „alin. (1^1)” se citea „alin. (11)” (guv-me-20261216-da1f9f);
// - un proiect devenit act se compară cu legea din ajunul publicării. Altfel, OUG nr. 43/2026 părea să citeze un articol
//   abrogat, pe care chiar ea îl abrogase (guv-mf-20261029-e2da56);
// - fiecare semnalare spune dacă greșeala e a proiectului sau legea s-a schimbat după ce a fost pus în consultare.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ROOT, ACTE_DIR, DATA_DIR } from './paths.mjs';
import { openStore } from './store.mjs';
import { buildActIndex, findActMentions } from './resolver.mjs';
import { runBillLint } from './lint-bills.mjs';
import { readDocumentText } from '../lib/guvern-document.mjs';
import { addDays } from '../lib/guvern-termen.mjs';

register('../lib/ts-resolve.mjs', import.meta.url);
const { billSections, findRefs, refIds } = await import('../../src/lib/citari.ts');
const { supNorm } = await import('../../src/lib/citari-text.ts');

const CACHE_DIR = process.env.GUVERN_CACHE_DIR || path.join(ROOT, '.cache/guvern');
const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];

// ─── Textul ──────────────────────────────────────────────────────────────────────────────────────────────────────

const STARTS = /^(?:(?:Art|ART)(?:icol(?:ul)?|ICOL(?:UL)?)?\.?\s*(?:[IVXL]+|\d|unic)|ARTICOL|Articol\s+unic|\(\s*\d{1,3}(?:\^\d+)?\s*\)|[a-zăâîșț](?:\^\d+)?\)|\d{1,3}(?:\^\d+)?[.)]\s|[„"“«”]|[-–•*]\s|ANEX|Anexa\s+nr|CAP|SEC|TITL|Capitolul|Secțiunea)/u;
const OPEN_END = /(?:^|[\s(])(?:art|alin|lit|pct|nr|articolul(?:ui)?|articolele|alineatul(?:ui)?|alineatele|litera|literele|punctul|din|la|de|și|sau|,)\.?$/iu;
/**
 * Rândurile unui PDF, lipite în paragrafe: o trimitere ruptă pe două rânduri se citește întreagă, iar un „(11) din OUG …”
 * care urmează după „alin.” nu e un alineat nou.
 */
export function reflow(text) {
  const out = [];
  // Textele păstrate până pe 1 ianuarie 2027 au cifrele ridicate pe rând separat sau despărțite: „alin. (3\n4\n)”, „art. 20 1 ,”.
  const src = supNorm(String(text ?? '').normalize('NFC'))
    // Numărul paginii, singur pe rând la ruptura de pagină.
    .replace(/\n\s*\n\s*\d{1,3}\s*\n/g, '\n\n')
    .replace(/((?:(?<!\p{L})(?:art|alin|pct)\.?|articol(?:ul|ului)?|alineat(?:ul|ului)?|punctul)\s*\(?\d{1,3}|\(\d{1,3})[ \n]+(\d{1,2})(?=[ \n]*(?:[),]|\n|\s+(?:se|din|cu|alin|lit)(?!\p{L})))/giu, '$1^$2')
    .replace(/(\^\d+)[ \n]+(?=\))/g, '$1')
    // „Ordonan ța”, „institu țional”: fontul documentului desparte litera ț de cuvânt.
    .replace(/(?<=\p{Ll})[ \n](?=ț(?:a|ă|e|ei|ii|ie|iei|ia|iile|iilor|iune\p{Ll}*|iuni\p{Ll}*|ional\p{Ll}*|iona\p{Ll}*|elor|ele|ilor|i)(?!\p{L}))/gu, '');
  for (const raw of src.split('\n')) {
    const line = raw
      .replace(/\s+/g, ' ')
      .trim()
      // „Art.13 Legea nr. 207/2015 … se modifică”: fără punct sau liniuță după număr, articolul nu se vedea.
      .replace(/^(Art(?:icolul)?\.?\s*(?:\d{1,3}|[IVXL]+)(?:\^\d+)?)\s+(?=(?:Legea|Ordonan|Hot[ăa]r|Codul|Ordinul|Anexa|\(1\)))/u, '$1. - ');
    if (!line) {
      if (out.at(-1) !== '') out.push('');
      continue;
    }
    // O frază ruptă de sfârșitul paginii continuă cu literă mică.
    if (out.length > 1 && out.at(-1) === '' && /^\p{Ll}/u.test(line) && !STARTS.test(line) && !/[.;:!?”"»]$/.test(out.at(-2))) out.pop();
    const prev = out.at(-1);
    const wrapped = prev && (OPEN_END.test(prev) || (!/[.;:!?”"»]$/.test(prev) && !STARTS.test(line) && !(/^\p{Lu}/u.test(line) && /^[^\p{Ll}]{4,}$/u.test(prev))));
    if (wrapped) out[out.length - 1] = `${prev} ${line}`;
    else out.push(line);
  }
  return out.join('\n').trim();
}

const cacheFile = (url, dir = CACHE_DIR) => path.join(dir, crypto.createHash('sha1').update(url).digest('hex').slice(0, 24));
const NORMATIVE = /(?:^|\n)\s*(?:H\s*O\s*T\s*[ĂA]\s*R\s*[ÂA]\s*R\s*E|O\s*R\s*D\s*I\s*N|O\s*R\s*D\s*O\s*N\s*A\s*N\s*[ȚT]\s*[ĂA]|L\s*E\s*G\s*E)/iu;

/**
 * Documentele de verificat ale unui proiect: [{ nume, text, sursa, url }]. Întâi proiectul, apoi anexele; un „document”
 * intră doar când arată a act (edu.ro pune două hotărâri în același proiect), nu un tabel, un contract sau o notă.
 * `sursa`: „original” (citit acum din documentul descărcat) sau „text” (ce am păstrat atunci, poate fără indici).
 */
export async function draftDocuments(p, { dataDir = DATA_DIR, cacheDir = CACHE_DIR } = {}) {
  const out = [];
  for (const d of p.documente ?? []) {
    if (!d.text || /^expunere/.test(d.text)) continue;
    const stored = path.join(dataDir, 'texts', p.slug, `${d.text}.txt`);
    const file = cacheFile(d.url, cacheDir);
    let text = null;
    let sursa = 'text';
    if (fs.existsSync(file) && ['pdf', 'docx', 'doc'].includes(d.format)) {
      text = await readDocumentText(file, d.format).catch(() => null);
      if (text) sursa = 'original';
    }
    if (!text && fs.existsSync(stored)) text = fs.readFileSync(stored, 'utf8');
    if (!text) continue;
    const draft = d.text === 'forma_initiatorului' || /^anexa/.test(d.text) || (NORMATIVE.test(text.slice(0, 2500)) && /(?:^|\n)\s*(?:Art\.?|Articol(?:ul)?)\s*(?:1|I|unic)\b/iu.test(text) && !/tabel|contract|raport|protocol|not[ăa]/iu.test(d.eticheta));
    if (draft) out.push({ nume: d.text, text: reflow(text), sursa, url: d.url, format: d.format, file: fs.existsSync(file) ? file : null });
  }
  return out.sort((a, b) => Number(/^anexa/.test(a.nume)) - Number(/^anexa/.test(b.nume)));
}

// ─── Punctele proiectului, în forma din data/citari ─────────────────────────────────────────────────────────────

const ORDER = new RegExp(
  String.raw`Ordin(?:ul|ului)\s+[^;:„"]{0,260}?nr\.\s*(?<nr>\d{1,3}(?:\.\d{3})+|\d{1,5})(?:\/[\d./]+?)?\/(?<an>(?:19|20)\d{2})[^;:„"]{0,700}?publicat[ăe]?\s+[îi]n\s+Monitorul\s+Oficial(?:\s+al\s+Rom[âa]niei)?,?\s+Partea\s+I,?\s+nr\.\s*[\d.]+(?:\s+(?:bis|[șş]i\s+\d+\s*bis))?\s+din\s+(?:data\s+de\s+)?(?<zi>\d{1,2})\s+(?<luna>${MONTHS.join('|')})\s+(?<anmo>\d{4})`,
  'iu',
);
/** Ordinul numit cu Monitorul Oficial în care a apărut; numărul singur se repetă la fiecare minister. */
export function orderAct(text, actIndex) {
  const g = ORDER.exec(text)?.groups;
  if (!g) return null;
  const day = `${g.anmo}-${String(MONTHS.indexOf(g.luna.toLowerCase()) + 1).padStart(2, '0')}-${g.zi.padStart(2, '0')}`;
  return actIndex.publishedAct(['ordin'], g.nr, Number(g.an), day);
}

// „Normele metodologice de aplicare a Legii nr. 200/2006 …, aprobate prin Hotărârea Guvernului nr. 1.850/2006 … se modifică”,
// „Anexa nr. 1 la Ordinul …”: punctele schimbă articolele anexei, nu pe ale actului. Anexele nu le putem căuta pe articole.
const ANNEX_HEAD = /^\s*(?:Art(?:icol(?:ul)?)?\.?\s*(?:unic|[IVXL]+|\d{1,3})(?:\^\d+)?\s*[.\s–—:-]*)?(?:(?:La\s+)?Anex(?:a|ele)|Norm(?:a|ele)|Metodologi(?:a|ile)|Regulament(?:ul|ele)|Procedur(?:a|ile)|Instruc[țţ]iunile|Ghidul|Statutul|Criteriile|Condi[țţ]iile|Planul|Lista|Nomenclatorul|Strategia|Programul)(?!\p{L})/iu;
// Referatul de aprobare și nota de fundamentare stau uneori în același document, după proiect.
const MEMO_HEAD = /\n\s*(?:REFERAT\s+DE\s+APROBARE|NOT[ĂA]\s+DE\s+FUNDAMENTARE|EXPUNERE\s+DE\s+MOTIVE)\s*(?:\n|$)/u;

const AMENDS = /(?<!\p{L})se\s+(?:modific|completeaz|abrog|introduc|prorog|[îi]nlocui|renumerot)/iu;
/** Actul schimbat de un articol al proiectului: primul numit în antet, dacă antetul chiar schimbă ceva. */
function amendedAct(body, actIndex) {
  const head = body.slice(0, 1600).split(/[„“"]|:\s*(?:\n|$)/)[0];
  if (!AMENDS.test(head)) return null;
  if (ANNEX_HEAD.test(head)) return null;
  // „Hotărârea de Guvern nr. …” și „Legea bugetului de stat pe anul 2026 nr. 43/2026” scapă tiparului obișnuit.
  const plain = head.replace(/(Hot[ăa]r[âa]rea)\s+de\s+Guvern(?!\p{L})/giu, '$1 Guvernului').replace(/(Legea)\s+bugetului\s[^;:„"]{0,120}?(nr\.?\s*\d{1,3}\/\d{4})/iu, '$1 $2');
  const law = findActMentions(plain, actIndex).find((m) => m.status === 'resolved' && !m.isHistoryTail);
  const order = ORDER.exec(head);
  if (order && (!law || order.index < law.start)) return orderAct(head, actIndex);
  return law?.act ?? null;
}

/** Un document al proiectului ca fișier din data/citari: actele schimbate și toate punctele, cu textul întreg. */
export function draftCitari(slug, text, actIndex, { whole = false } = {}) {
  const acts = [];
  const indexOf = (act) => {
    let i = acts.findIndex((a) => a.portalId === act.id);
    if (i < 0) i = acts.push({ key: act.slug, acte: act.slug, portalId: act.id, cite: act.cite }) - 1;
    return i;
  };
  const own = {};
  const add = (id, label, body, act) => {
    if (body.trim().length < 20) return;
    const i = act ? indexOf(act) : null;
    const head = body.split('\n')[0].split(/[„“"]/)[0];
    const refs = act ? findRefs(head).filter((r) => !r.roman).map((r) => ({ act: i, ids: refIds(r), label: head.slice(r.start, r.end) })) : [];
    own[id] = { label, text: body.trim(), ...(act && { act: i }), ...(refs.length && { refs }) };
  };
  // Anexa (normele, metodologia) își ia numerotarea de la capăt: articolele ei nu sunt ale proiectului.
  if (!whole) text = text.slice(0, MEMO_HEAD.exec(text)?.index ?? text.length);
  const cut = whole ? 0 : (/\n\s*ANEX[AĂ](?:\s+nr\.?\s*\d+|\s*$|\s*\n)/m.exec(text)?.index ?? text.length);
  const main = text.slice(0, cut);
  const { sections } = whole ? { sections: [] } : billSections(main, []);
  if (!whole) add('preambul', 'Preambul', main.slice(0, sections[0]?.start ?? main.length), null);
  for (const s of sections) {
    const body = main.slice(s.start, s.end);
    const act = amendedAct(body, actIndex);
    if (!act || !s.points.length) add(s.id, s.label, body, act);
    else {
      add(s.id, s.label, body.slice(0, s.points[0].start - s.start), act);
      for (const pt of s.points) add(pt.id, pt.label, main.slice(pt.start, pt.end), act);
    }
  }
  if (cut < text.length) add('anexa', 'Anexa', text.slice(cut), null);
  return { slug, billId: slug, acts, own: { initiator: own }, approval: /Se\s+aprob[ăa]\s+Ordonan[țţ]a/iu.test(main.slice(0, 4000)) };
}

// ─── Ce înseamnă o semnalare ─────────────────────────────────────────────────────────────────────────────────────

/** Unde e proiectul azi: în consultare (până când), publicat ca act, sau cu consultarea încheiată. */
export function consultation(p, today) {
  if (p.publicatCa) return { stare: 'publicat', act: p.publicatCa.slug, pe: p.publicatCa.mo?.data ?? p.publicatCa.data };
  return { stare: p.termen >= today ? 'deschisa' : 'incheiata', pana: p.termen, ...(p.termenEstimat && { estimat: true }) };
}

/**
 * Greșeala e a proiectului („a-proiectului”) sau legea s-a schimbat după ce a fost pus în consultare („lege-noua”)?
 * `cand`: ziua schimbării. „nesigur” când știm că prevederea a dispărut, dar nu și când.
 */
export function faultOrigin(f, publicat) {
  const t = f.target.taken;
  const day = t ? (t.published_on ?? t.on) : (f.blame?.published_on ?? f.blame?.broken_on);
  if (day) return day > publicat ? { origine: 'lege-noua', cand: day } : { origine: 'a-proiectului', cand: day };
  const form = t ? t.in_form : f.blame?.vanished_in_form;
  if (form) return form <= publicat ? { origine: 'a-proiectului' } : { origine: 'nesigur' };
  if (t?.always || (!t && ['never_present_in_versions', 'untraced'].includes(f.blame?.blame_source))) return { origine: 'a-proiectului' };
  return { origine: 'nesigur' };
}

/**
 * Unde e propoziția în document, după ultimul „Art. N” de dinaintea ei: anexa (normele, metodologia) o citim întreagă, iar
 * „Anexa” singură nu spune cititorului unde să se uite. null când propoziția nu se găsește sau n-are niciun articol înainte.
 */
export function articleAt(text, sentence) {
  const at = text.indexOf(sentence.trim().slice(0, 120));
  if (at < 0) return null;
  // Propoziția poate începe chiar cu „Art. 44. - (1)”.
  const own = /^\s*(?:Art(?:icolul)?\.?\s*(?:\d{1,3}(?:\^\d+)?|[IVXL]+)\s*\.?\s*[–—-]?\s*)?(?:\(\d{1,3}(?:\^\d+)?\))?/iu.exec(sentence.trim())[0].length;
  const head = text.slice(0, at + own + 1);
  const art = [...head.matchAll(/(?:^|\n)\s*(?:Art(?:icolul)?\.?|ART\.?)\s*(\d{1,3}(?:\^\d+)?|[IVXL]+)(?![\p{L}\d])/gu)].at(-1);
  if (!art) return null;
  const para = [...head.slice(art.index).matchAll(/(?:^|\n|[–—-]\s)\s*\((\d{1,3}(?:\^\d+)?)\)/g)].at(-1);
  return `art. ${art[1]}${para ? ` alin. (${para[1]})` : ''}`;
}

/**
 * Semnalările ca greșeli de arătat: una pe propoziție și lege citată. „art. 165 lit. b), e) … din Legea nr. 141/2025” dă două
 * semnalări (literele b și e), dar e o singură greșeală.
 */
export function ministryCases(findings) {
  const out = new Map();
  for (const f of findings) {
    const key = [f.check, f.bill.slug, f.target.slug, f.quote.trim()].join('|');
    const c = out.get(key);
    if (c) c.prevederi.push(f.target.unit_id);
    else out.set(key, { ...f, prevederi: [f.target.unit_id ?? null] });
  }
  return [...out.values()].map((c) => ({ ...c, cheie: [c.check, c.bill.slug, c.target.slug, [...c.prevederi].sort().join(',')].join('|') }));
}

/** Verifică toate proiectele ministerelor. Întoarce { findings, drafts }: semnalările și ce am citit din fiecare proiect. */
export async function runMinistryLint({ acteDir = ACTE_DIR, dataDir = DATA_DIR, cacheDir = CACHE_DIR, today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' }), only = null, log = console.log } = {}) {
  const index = JSON.parse(fs.readFileSync(path.join(dataDir, 'guvern/index.json'), 'utf8'));
  const store = openStore(acteDir);
  const actIndex = buildActIndex(store.meta);
  const sources = [];
  const drafts = new Map();
  for (const p of index.proiecte) {
    if (only && !only.includes(p.slug)) continue;
    const docs = await draftDocuments(p, { dataDir, cacheDir });
    const meta = { slug: p.slug, billId: p.slug, title: p.titlu, chamber: 'guvern', stage: 'proiect Guvern', registered: p.publicat, pending: !p.publicatCa, url: `https://destraja.ro/guvern/${p.slug}`, sourceUrl: p.pagina };
    const read = { slug: p.slug, documente: [], puncte: 0, acte: [] };
    for (const d of docs) {
      const cit = draftCitari(p.slug, d.text, actIndex, { whole: /^anexa/.test(d.nume) });
      const points = Object.keys(cit.own.initiator).length;
      read.documente.push({ nume: d.nume, sursa: d.sursa, puncte: points });
      read.puncte += points;
      read.acte.push(...cit.acts.map((a) => a.acte));
      if (points) sources.push({ slug: p.slug, meta, cit, text: d.text, doc: d, missingRefs: true, day: p.publicatCa ? addDays(p.publicatCa.mo?.data ?? p.publicatCa.data, -1) : null });
    }
    drafts.set(p.slug, { ...read, proiect: p, docs });
  }
  store.close();
  const findings = [];
  const stats = { proiecte: drafts.size, cu_text: 0, puncte: 0 };
  for (const d of drafts.values()) {
    if (d.puncte) stats.cu_text++;
    stats.puncte += d.puncte;
  }
  const { findings: raw, summary } = runBillLint({ acteDir, dataDir, sources, files: false, log: () => {} });
  for (const f of raw) {
    const { proiect: p } = drafts.get(f.bill.slug);
    const src = sources.find((s) => s.slug === p.slug && Object.values(s.cit.own.initiator).some((u) => u.label === f.bill.unit_label && u.text.includes(f.quote.slice(0, 60))));
    findings.push({ ...f, id: null, document: src?.doc.nume ?? null, unde: articleAt(src?.text ?? '', f.quote) ?? f.bill.unit_label, consultare: consultation(p, today), ...faultOrigin(f, p.publicat) });
  }
  log(`[ministere] ${stats.proiecte} proiecte, ${stats.cu_text} cu text, ${stats.puncte} articole și puncte → ${findings.length} semnalări în ${new Set(findings.map((f) => f.bill.slug)).size} proiecte`);
  return { findings, drafts, stats, data_generation: summary.data_generation, data_date: summary.data_date };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv.find((a) => a.startsWith('--json='))?.slice(7);
  const r = await runMinistryLint();
  const cases = ministryCases(r.findings);
  if (out) fs.writeFileSync(out, `${JSON.stringify(cases, null, 2)}\n`);
  for (const f of cases) console.log(`${f.bill.slug} ${f.unde} [${f.origine}${f.cand ? ` ${f.cand}` : ''}, ${f.consultare.stare}] ${f.check} → ${f.target.slug} ${f.prevederi.join(', ')}\n    ${f.quote.replace(/\s+/g, ' ').slice(0, 260)}`);
}
