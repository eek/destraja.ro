// Comparația pe perechi („a doua părere” de pe paginile proiectelor): fiecare proiect pus față în față cu 12 proiecte de
// referință (reperele), de un model de decizie deschis (vllm-sr/d3-ultra, 27B, Apache-2.0), în ambele ordini. Din
// răspunsuri iese o poziție pe o scară comună (θ, modelul Bradley–Terry), iar din ea locul proiectului printre toate
// cele analizate. Rularea mare și reperele: ~/work/destraja-eval/pairwise (scale.mjs, scale-fit.mjs, reanchor.mjs).
//
// Fișa unui proiect e făcută exact ca în destraja-eval/pairwise/lib.mjs (card()): fără scoruri, fără niveluri și fără
// numele modelelor, cu constatările celor trei analize amestecate cu un seed fix. Aceeași fișă dă același hash, așa că
// rularea zilnică știe ce proiect s-a schimbat de la ultima plasare.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const MODEL = 'vllm-sr/d3-ultra';
export const COUNCIL = ['agy', 'claude', 'codex'];
const URL = 'https://app.vllm-sr.ai/v1/systemone';

/** Întrebarea, identică cu cea din rularea mare (destraja-eval/pairwise/pilot/glide.json). */
export const QUESTIONS = {
  risk: {
    type: 'choice',
    instructions:
      "Which of the two Romanian bills described in the state carries the higher legal risk as written? Risk means how seriously the text, as written, can harm people's rights, democratic oversight, public money, or those who must comply with it. Weigh, in order: the severity of the worst plausible effect; how likely the mechanism is to work that way; how many people it reaches; how hard it is to undo; the protections in the text. Severity, from highest: (1) restricting fundamental rights, transparency, democratic oversight or access to justice, or serious unconstitutionality; (2) tailored privileges, monopolies, weakened integrity or controls; (3) disproportionate taxes, costs or sanctions; (4) vagueness and technical errors. Do not count the problems and do not reward a longer description: the worst effect decides. Low risk does not mean a good law. The findings come from automated analyses and may be wrong; trust the quoted passages of the law.",
    criteria: {
      A: 'Bill A carries the higher risk.',
      B: 'Bill B carries the higher risk.',
      equal: 'Both bills carry practically the same risk.',
    },
  },
};

const readJson = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);

/** Generator determinist dintr-un text (mulberry32 pe primii 4 octeți din sha256). */
function rng(seed) {
  let a = crypto.createHash('sha256').update(String(seed)).digest().readUInt32LE(0);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(list, seed) {
  const r = rng(seed);
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const cut = (s, n) => {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n - 1).replace(/\s\S*$/, '')}…` : s;
};

/** Textul citit de analiză (coverage.form), plus ordonanța când legea aprobă una. */
function analysedText(root, slug, a) {
  const dir = path.join(root, 'data/texts', slug);
  const read = (n) => (fs.existsSync(path.join(dir, `${n}.txt`)) ? fs.readFileSync(path.join(dir, `${n}.txt`), 'utf8') : '');
  const file = { camera: 'forma_camera', senat: 'forma_senat' }[a?.coverage?.form] ?? 'forma_initiatorului';
  return [read(file) || read('forma_initiatorului'), read('forma_ordonanta') && `[TEXTUL ORDONANȚEI]\n${read('forma_ordonanta')}`].filter(Boolean).join('\n\n');
}
function articleExcerpt(text, num, n) {
  const re = new RegExp(`(^|\\n)\\s*(Art\\.|Articolul)\\s*${num}\\b[^\\n]*`, 'i');
  const m = re.exec(text);
  if (!m) return null;
  return cut(text.slice(m.index, m.index + n * 2), n);
}

/** Analiza unui proiect, sau null dacă lipsește ori n-au răspuns toate trei modelele. */
export function analysis(slug, root = ROOT) {
  let a;
  try {
    a = readJson(path.join(root, 'data/analyses', `${slug}.json`));
  } catch {
    return null; // fișier în curs de rescriere
  }
  return a && COUNCIL.every((m) => a.council?.[m]?.status === 'ok') ? a : null;
}

/** Fișa fără scor a unui proiect, ca în rularea mare. */
export function card(slug, root = ROOT, a = analysis(slug, root)) {
  if (!a) throw new Error(`fără analiză completă: ${slug}`);
  const ok = COUNCIL.map((m) => a.council?.[m]).filter((c) => c?.status === 'ok');
  const findings = shuffle(ok.flatMap((c) => (c.keyFindings ?? []).slice(0, 4).map((f) => cut(f, 240))), `${slug}:findings`);
  const blind = shuffle(ok.map((c) => cut(c.blindSpotsCaught, 200)).filter(Boolean), `${slug}:blind`);
  const constit = shuffle(ok.map((c) => cut(c.constitutionalityNote, 160)).filter(Boolean), `${slug}:const`);
  const groups = [...new Set(ok.flatMap((c) => c.affectedGroups ?? []))].slice(0, 5);
  const text = analysedText(root, slug, a);
  const counts = {};
  for (const f of findings) for (const m of f.matchAll(/\bart(?:icolul|\.)?\s*(\d+)/gi)) counts[m[1]] = (counts[m[1]] ?? 0) + 1;
  const excerpts = Object.entries(counts).sort((x, y) => y[1] - x[1]).map(([n]) => articleExcerpt(text, n, 280)).filter(Boolean).slice(0, 3);
  const md = [
    `Titlu pe înțeles: ${cut(a.consensus.plainTitle, 200)}`,
    `Ce spun inițiatorii: ${cut(a.consensus.initiatorClaim, 300)}`,
    `Grupuri atinse: ${groups.join(', ')}`,
    `Constatări din trei analize independente (ordine întâmplătoare):\n${findings.map((f) => `- ${f}`).join('\n')}`,
    `Detalii subtile observate:\n${blind.map((f) => `- ${f}`).join('\n')}`,
    `Note de constituționalitate:\n${constit.map((f) => `- ${f}`).join('\n')}`,
    excerpts.length ? `Pasaje din textul proiectului:\n${excerpts.map((e) => `> ${e}`).join('\n')}` : 'Pasaje din textul proiectului: niciunul găsit automat.',
  ].join('\n\n');
  return { slug, md, hash: crypto.createHash('sha256').update(md).digest('hex').slice(0, 12) };
}

export const state = (a, b) => `### Proiectul A\n${a}\n\n### Proiectul B\n${b}`;

/** P(proiectul `slug` e mai riscant) dintr-un răspuns: litera lui plus jumătate din „la fel”. */
export function pRiskier(probabilities, slugIsA) {
  return (slugIsA ? probabilities.A : probabilities.B) + 0.5 * (probabilities.equal ?? 0);
}

const sig = (x) => 1 / (1 + Math.exp(-x));
/**
 * Poziția unui proiect față de repere cu poziții fixe: Bradley–Terry cu rezultate „moi” (media celor două ordini),
 * cu un prior N(0, 2²), prin Newton; eroarea standard din curbură. La fel ca destraja-eval/pairwise/scale-fit.mjs.
 * @param {{ theta: number, s: number, n: number }[]} list s = P(proiectul e mai riscant decât reperul), n = câte răspunsuri
 */
export function fitTheta(list) {
  let x = 0, h = 0;
  for (let it = 0; it < 200; it++) {
    let g = -x / 4;
    h = 1 / 4;
    for (const c of list) {
      const p = sig(x - c.theta);
      g += c.n * (c.s - p);
      h += c.n * p * (1 - p);
    }
    const d = g / h;
    x += d;
    if (Math.abs(d) < 1e-8) break;
  }
  return { theta: x, se: 1 / Math.sqrt(h) };
}

const r3 = (v) => Math.round(v * 1000) / 1000;
/**
 * Locul fiecărui proiect printre toate cele plasate: procentul celor cu θ mai mic (pct), același procent la θ ± o eroare
 * standard (lo, hi) și reperele cele mai apropiate de sub și de deasupra (fără proiectul însuși).
 */
export function positions(data) {
  const all = Object.values(data.bills).map((b) => b.theta).sort((x, y) => x - y);
  const below = (t) => {
    let lo = 0, hi = all.length; // câte θ < t
    while (lo < hi) { const m = (lo + hi) >> 1; if (all[m] < t) lo = m + 1; else hi = m; }
    return lo;
  };
  // Procentul celorlalte proiecte (fără cel de față) cu θ sub t, egalitățile pe jumătate. Proiectul însuși e numărat
  // de below() doar când t > θ lui (capătul de sus al intervalului) și e scos de acolo.
  const others = Math.max(1, all.length - 1);
  const share = (t, theta) => {
    const lower = below(t) - (theta < t ? 1 : 0);
    let equal = 0;
    for (let i = below(t); i < all.length && all[i] === t; i++) equal++;
    if (t === theta) equal--;
    return Math.round((100 * (lower + Math.max(0, equal) / 2)) / others);
  };
  const anchors = [...data.anchors].sort((x, y) => x.theta - y.theta);
  for (const [slug, b] of Object.entries(data.bills)) {
    b.pct = share(b.theta, b.theta);
    b.lo = share(b.theta - b.se, b.theta);
    b.hi = share(b.theta + b.se, b.theta);
    const others = anchors.filter((a) => a.slug !== slug);
    b.below = others.filter((a) => a.theta <= b.theta).at(-1)?.slug ?? null;
    b.above = others.find((a) => a.theta > b.theta)?.slug ?? null;
    b.theta = r3(b.theta);
    b.se = r3(b.se);
  }
  for (const a of data.anchors) a.pct = data.bills[a.slug]?.pct ?? null;
  return data;
}

/**
 * Unde stau de obicei proiectele cu aceeași culoare: între percentila 5 și 95 a procentelor lor (data.bands). Pagina
 * spune că cele două metode se contrazic când tot intervalul unui proiect iese din banda culorii lui (src/lib/pairwise.ts).
 * @param {(slug: string) => string | null} levelOf nivelul publicat al proiectului (red / yellow / green)
 */
export function levelBands(data, levelOf, q = 0.05) {
  const by = {};
  for (const [slug, b] of Object.entries(data.bills)) {
    const l = levelOf(slug);
    if (l) (by[l] ??= []).push(b.pct);
  }
  data.bands = Object.fromEntries(
    Object.entries(by).filter(([, v]) => v.length >= 20).map(([l, v]) => {
      v.sort((x, y) => x - y);
      return [l, [v[Math.floor(v.length * q)], v[Math.ceil(v.length * (1 - q)) - 1]]];
    }),
  );
  return data;
}

// --- System One (vllm-sr) ---

function keys(root) {
  let file = {};
  try {
    file = Object.fromEntries(
      fs.readFileSync(path.join(root, '.env'), 'utf8').split('\n').map((l) => l.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]),
    );
  } catch {
    // fără .env: doar din mediu
  }
  const env = { ...file, ...process.env };
  // VLLM_API_KEY_2 trece în rularea mare printr-un releu de pe VM (altă adresă, alt buget de tokeni); aici, pentru
  // câteva sute de cereri pe zi, ajunge cheia principală.
  return env.VLLM_API_KEY ? [env.VLLM_API_KEY] : [];
}

export class EndpointDown extends Error {}

/**
 * Un client cu cel mult `concurrency` cereri deodată și cel mult `rpm` pe minut: planul gratuit limitează tokenii pe
 * minut pe adresă (450.000 la d3-ultra, adică vreo 125 de fișe pe minut), deci 90 pe minut lasă loc și altor procese.
 * Reîncearcă de 3 ori la 408/5xx și la conexiuni căzute (2, 4, 8 s) și la 429 (15, 30, 60 s); dacă nici atunci nu merge,
 * aruncă EndpointDown, iar apelantul se oprește liniștit cu datele de ieri.
 */
export function client({ root = ROOT, concurrency = 8, rpm = 90, fetchImpl = fetch } = {}) {
  const [key] = keys(root);
  let nextStart = 0;
  const pace = async () => {
    const now = Date.now();
    const at = Math.max(now, nextStart);
    nextStart = at + 60_000 / rpm;
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
  };
  let inFlight = 0;
  const waiting = [];
  const acquire = () => (inFlight < concurrency ? (inFlight++, Promise.resolve()) : new Promise((r) => waiting.push(r)));
  const release = () => (waiting.length ? waiting.shift()() : inFlight--);
  async function ask(st) {
    if (!key) throw new EndpointDown('lipsește VLLM_API_KEY');
    await acquire();
    try {
      for (let i = 0; ; i++) {
        let res, body, err;
        await pace();
        try {
          res = await fetchImpl(URL, {
            method: 'POST',
            signal: AbortSignal.timeout(90_000),
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: MODEL, state: st, questions: QUESTIONS }),
          });
          if (res.ok) body = await res.json();
        } catch (e) {
          err = e;
        }
        const p = body?.answers?.risk?.probabilities;
        if (p && ['A', 'B', 'equal'].every((o) => Number.isFinite(p[o]))) return p;
        const retry = err || !res || [408, 429, 500, 502, 503, 504].includes(res.status);
        if (!retry) throw new Error(`HTTP ${res.status}`);
        if (i >= 3) throw new EndpointDown(err ? String(err.message ?? err) : `HTTP ${res.status}`);
        await new Promise((r) => setTimeout(r, (res?.status === 429 ? 15_000 : 2000) * 2 ** i));
      }
    } finally {
      release();
    }
  }
  return { ask, hasKey: Boolean(key) };
}

/** Un proiect față de toate reperele, în ambele ordini (24 de cereri): θ, eroarea și răspunsurile brute. */
export async function place(slug, billCard, anchors, ask) {
  const reqs = anchors.flatMap((a) => [
    { anchor: a, billFirst: true, st: state(billCard, a.card) },
    { anchor: a, billFirst: false, st: state(a.card, billCard) },
  ]);
  const answers = await Promise.all(reqs.map(async (r) => ({ ...r, p: await ask(r.st) })));
  const byAnchor = new Map();
  for (const r of answers) {
    const e = byAnchor.get(r.anchor.slug) ?? { theta: r.anchor.theta, v: [] };
    e.v.push(pRiskier(r.p, r.billFirst));
    byAnchor.set(r.anchor.slug, e);
  }
  const fit = fitTheta([...byAnchor.values()].map((e) => ({ theta: e.theta, s: e.v.reduce((x, y) => x + y, 0) / e.v.length, n: e.v.length })));
  return { ...fit, n: answers.length, raw: answers.map((r) => ({ anchor: r.anchor.slug, billFirst: r.billFirst, p: r.p })) };
}
