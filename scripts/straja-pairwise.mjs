#!/usr/bin/env node
// Comparația pe perechi de pe paginile proiectelor: locul fiecărui proiect printre toate cele analizate, din comparații pe perechi
// cu 12 proiecte de referință (scripts/lib/pairwise.mjs). Scrie data/pairwise.json (pozițiile) și citește
// data/pairwise/anchors.json (reperele, cu fișele lor înghețate la rularea mare, ca orice proiect nou să fie comparat cu
// aceleași texte pe care s-au fixat pozițiile lor).
//
//   node scripts/straja-pairwise.mjs [--max=40] [--slug=b604-2026] [--dry]
//       proiectele noi și cele cu fișa schimbată (analiză refăcută), câte 24 de cereri fiecare, cel mult --max pe rulare;
//       fiecare proiect plasat se salvează pe loc. Dacă serviciul nu răspunde, se oprește liniștit, cu datele de ieri.
//   node scripts/straja-pairwise.mjs --import=~/work/destraja-eval/pairwise/scale/2026-11-25
//       pozițiile din rularea mare (result.json, repere.json, cards.json din folderul rulării).
//
// `model` din fișier e cel al rulării mari; un proiect plasat de altul îl are scris la el (pagina îl numește).
// Pozițiile reperelor rămân fixe între rulările mari: un proiect nou nu le mută, doar își găsește locul între ele.
// Ultima linie, pentru rezumatul rulării zilnice: „✅ pairwise: {…}”.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, MODEL, analysis, card, client, place, positions, levelBands, EndpointDown } from './lib/pairwise.mjs';
import { writeFileAtomic } from './lib/atomic.mjs';

const DATA = path.join(ROOT, 'data', 'pairwise.json');
const ANCHORS = path.join(ROOT, 'data', 'pairwise', 'anchors.json');
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const has = (k) => process.argv.includes(`--${k}`);
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const save = (data) => {
  data.updatedAt = new Date().toISOString();
  writeFileAtomic(DATA, JSON.stringify(levelBands(positions(data), (slug) => analysis(slug)?.consensus?.riskLevel ?? null), null, 1) + '\n');
};

if (arg('import')) {
  const dir = arg('import').replace(/^~/, process.env.HOME ?? '');
  const result = readJson(path.join(dir, 'result.json'));
  const repere = readJson(path.join(dir, 'repere.json')).repere;
  const cards = readJson(path.join(dir, 'cards.json')).cards;
  const anchors = repere.map((r) => ({ slug: r.slug, id: r.id, title: r.title, mean: r.mean, theta: result.anchors[r.slug], se: result.anchorSe?.[r.slug] ?? null }));
  writeFileAtomic(ANCHORS, JSON.stringify({ run: result.run, model: MODEL, anchors: anchors.map((a) => ({ ...a, card: cards[a.slug].md, hash: cards[a.slug].hash })) }, null, 1) + '\n');
  const bills = {};
  for (const a of anchors) bills[a.slug] = { theta: a.theta, se: a.se ?? 0.3, n: 2 * (anchors.length - 1), card: cards[a.slug].hash, at: result.at.slice(0, 10), anchor: true };
  for (const b of result.bills) bills[b.slug] = { theta: b.theta, se: b.se, n: 2 * b.comparisons, card: cards[b.slug]?.hash ?? null, at: result.at.slice(0, 10) };
  save({ model: MODEL, run: result.run, anchors: anchors.map(({ slug, id, title, theta }) => ({ slug, id, title, theta })), bills });
  console.log(`✅ pairwise: ${JSON.stringify({ imported: Object.keys(bills).length, run: result.run })}`);
  process.exit(0);
}

if (!fs.existsSync(DATA) || !fs.existsSync(ANCHORS)) {
  console.log('Comparația pe perechi: lipsesc data/pairwise.json sau reperele; întâi --import din rularea mare.');
  console.log(`✅ pairwise: ${JSON.stringify({ placed: 0, skipped: 'no-data' })}`);
  process.exit(0);
}
const data = readJson(DATA);
const anchors = readJson(ANCHORS).anchors;
const isAnchor = new Set(anchors.map((a) => a.slug));
const max = Number(arg('max') ?? 40);

// Ce e de plasat: analizele complete fără poziție sau cu fișa schimbată; proiectele fără analiză ies din listă.
// Ordonanțele de urgență (straja-council --oug) nu intră: banda e a proiectelor de lege, cu reperele ei.
const slugs = fs
  .readdirSync(path.join(ROOT, 'data', 'analyses'))
  .filter((f) => f.endsWith('.json') && !f.startsWith('oug-'))
  .map((f) => f.slice(0, -5));
const todo = [];
let dropped = 0;
for (const slug of arg('slug') ? [arg('slug')] : slugs) {
  if (isAnchor.has(slug)) continue;
  const a = analysis(slug);
  if (!a) {
    if (data.bills[slug] && !fs.existsSync(path.join(ROOT, 'data', 'analyses', `${slug}.json`))) (delete data.bills[slug], dropped++);
    continue;
  }
  const c = card(slug, ROOT, a);
  if (data.bills[slug]?.card !== c.hash) todo.push({ slug, card: c, fresh: !data.bills[slug] });
}
// Întâi proiectele noi (n-au deloc loc pe bandă), apoi cele refăcute.
todo.sort((x, y) => Number(y.fresh) - Number(x.fresh) || x.slug.localeCompare(y.slug));
const batch = todo.slice(0, max);
console.log(`Comparația pe perechi: ${todo.length} de plasat (${todo.filter((t) => t.fresh).length} noi), acum ${batch.length}${dropped ? `; ${dropped} scoase` : ''}`);
if (has('dry')) {
  for (const t of batch) console.log(`  ${t.slug}${t.fresh ? ' (nou)' : ''}`);
  process.exit(0);
}

const api = client();
let placed = 0, failed = 0, down = null;
if (!api.hasKey && batch.length) down = 'lipsește VLLM_API_KEY';
for (const t of down ? [] : batch) {
  try {
    const r = await place(t.slug, t.card.md, anchors, api.ask);
    data.bills[t.slug] = { theta: r.theta, se: r.se, n: r.n, card: t.card.hash, at: new Date().toISOString().slice(0, 10), model: MODEL };
    save(data);
    placed++;
    console.log(`  ${t.slug}: θ ${r.theta.toFixed(2)} ± ${r.se.toFixed(2)}, ${data.bills[t.slug].pct}%`);
  } catch (err) {
    if (err instanceof EndpointDown) {
      down = err.message;
      break;
    }
    failed++;
    console.log(`  ${t.slug}: ${String(err.message ?? err).slice(0, 160)}`);
  }
}
if (dropped && !placed) save(data);
if (down) console.log(`Serviciul nu răspunde (${down.slice(0, 120)}); rămân pozițiile de până acum.`);
console.log(`✅ pairwise: ${JSON.stringify({ placed, failed, left: todo.length - placed, down: down ? down.slice(0, 160) : false })}`);
