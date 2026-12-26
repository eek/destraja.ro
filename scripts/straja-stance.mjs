#!/usr/bin/env node
// Clasifică articolele din data/news/<slug>.json cu trei cititori: GLiDE (Fastino), model de decizie rulat local
// (scripts/local-models), mobius-1 (vLLM), model deschis întrebat prin System One (scripts/lib/systemone.mjs), și
// GPT-6 Luna prin Codex, în același mediu izolat ca restul modelelor (scripts/lib/ai-cli.mjs). Pentru fiecare link verificat, din `articles` și din `pending`, fiecare
// răspunde la patru întrebări cu variante fixe: poziția față de proiect, tipul sursei, dacă articolul chiar e despre
// proiect și dacă e de fapt comunicatul unui partid sau politician. Niciunul nu are unelte; articolul e doar „starea”
// pe care o citesc. Site-ul pune eticheta doar unde cel puțin doi sunt de acord (src/lib/press.ts).
//
// Fiecare articol primește doar răspunsurile care îi lipsesc: dacă Luna nu răspunde azi, îl întrebăm mâine, fără să
// rulăm din nou ceilalți cititori.
//
// d3-ultra a luat locul lui d1-3B (Liquid AI, local) pe 15 decembrie 2026, după un test pe 514 articole față de
// etichetele pe care Gemini 4 Neon și GPT 6.1 Sol le-au dat la fel (~/work/destraja-eval/stance-d3-prompts/REPORT.md):
// cu GLiDE și Luna, poziția corectă apare la ~81% din articole în loc de ~77%, cu jumătate din etichetele greșite, iar
// tipul sursei corect la ~84% în loc de ~70%.
//
// Din 24 decembrie 2026, serviciul gratuit nu mai are d3-ultra, ci urmașul lui, mobius-1. Pe 208 articole din același test,
// mobius-1 citește poziția corect la 81% (d3-ultra: 87%) și tipul sursei la 92% (89%). Pe site, etichetele greșite nu sunt
// mai dese (3 din 90, față de 4 din 108), dar sunt mai puține. Răspunsurile date de d3-ultra rămân, sub cheia „d3”.
//
//   node scripts/straja-stance.mjs              articolele cărora le lipsește un răspuns
//   node scripts/straja-stance.mjs --all        reclasifică tot (de exemplu după ce schimbi întrebările)
//   node scripts/straja-stance.mjs b563         doar proiectele al căror slug conține „b563”
//   node scripts/straja-stance.mjs --no-luna    fără Luna
//   node scripts/straja-stance.mjs --readers=mobius doar cititorii numiți (glide, mobius, luna)
//   node scripts/straja-stance.mjs --prepare    doar citește paginile și scrie cererile în .cache/decide, fără modele
//   node scripts/straja-stance.mjs --max=60     cel mult 60 de articole, cele mai noi întâi; restul la rularea următoare
//
// Fără GLiDE instalat (scripts/local-models/README.md) sau fără VLLM_API_KEY, rulează cititorii care au rămas.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { articleText, fetchPage, mapLimit, pageTitle, quoteFound, urlKey } from './lib/web.mjs';
import { DECISION_MODELS, available, decide, extractArticles } from './lib/decide.mjs';
import { client as systemOne, EndpointDown } from './lib/systemone.mjs';
import { runModel } from './lib/ai-cli.mjs';
import { writeFileAtomic } from './lib/atomic.mjs';
import { chamberBills, draftBills, draftSummary } from './lib/news-bills.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NEWS = path.join(ROOT, 'data', 'news');
// Versiunea întrebărilor: o schimbare de formulare cere --all, altfel clasificările vechi și noi s-ar amesteca.
const VERSION = 2;

const args = process.argv.slice(2);
const all = args.includes('--all');
const prepare = args.includes('--prepare');
const readers = args.find((a) => a.startsWith('--readers='))?.slice(10).split(',');
const use = (key) => !readers || readers.includes(key);
const luna = !args.includes('--no-luna') && use('luna');
const only = args.find((a) => !a.startsWith('--'));
// Un singur articol durează cam un minut cu trei cititori; în rularea zilnică, un val mare (636 de articole pe 14
// decembrie 2026, presa nouă pentru proiectele Camerei) ținea publicarea pe loc ore întregi. Restul rămâne pe a doua zi.
const max = Number(args.find((a) => a.startsWith('--max='))?.slice(6)) || Infinity;

// Modelele au fost antrenate pe scheme în engleză; starea (proiectul și articolul) rămâne în română.
const QUESTIONS = {
  stance: {
    type: 'choice',
    instructions: 'What position does the article take on the bill described in the state?',
    criteria: {
      critical: 'The article mainly criticises the bill, or mainly reports objections and calls to withdraw, reject or amend it.',
      supportive:
        "The article argues for the bill, or is promotional: it carries the initiators' case as its own message, with praise for the bill and no independent or critical voices.",
      neutral:
        "The article mainly reports what the bill would change, possibly citing the initiators' stated reasons, without arguing for or against it.",
      mixed: 'The article gives substantial space both to supporters and to critics of the bill.',
    },
  },
  source: {
    type: 'choice',
    instructions: 'What kind of publication is this, judging by the outlet, the address and the text?',
    criteria: {
      national_news: 'A national news outlet with its own newsroom.',
      local_news: 'A local or regional news outlet.',
      trade_press: 'Specialist or trade press (law, business sector, construction, energy, IT).',
      party_or_politician: "A party's or a politician's own communication, including a press release published as news.",
      aggregator: "A site that republishes other outlets' stories or press releases with little or no own reporting.",
      opinion_blog: 'A blog or opinion site.',
      ngo_or_institution: 'An NGO, association, professional body or public institution.',
    },
  },
  about: {
    type: 'noul',
    instructions: 'Is the article mainly about this bill, rather than mentioning it in passing?',
  },
  // Un comunicat de partid preluat de un site local tot site local rămâne la `source`; întrebarea asta îl prinde.
  release: {
    type: 'noul',
    instructions: "Is the text mainly a party's or a politician's own statement or press release, published with little or no independent reporting?",
  },
};

// mobius-1 primește două cereri, ca d3-ultra înaintea lui: poziția, „despre” și „comunicat” cu întrebările de mai sus, iar
// tipul sursei singur, cu criterii mai clare. Testul din 15 decembrie: d3 citea presa economică și juridică drept presă națională; cu întrebarea
// asta, pusă singură, tipul sursei e corect la 89% din articole în loc de 75%. GLiDE și Luna rămân la întrebarea de sus
// (cu formularea nouă, Luna a ieșit mai slabă).
const OPEN_SOURCE = {
  type: 'choice',
  instructions:
    'What kind of publication is this? Classify the outlet itself, judging mainly by its name and web address and then by the text. The topic of the bill does not decide it: a general news site writing about an energy bill is still general news.',
  criteria: {
    national_news: 'A general-interest national news outlet with its own newsroom: a national daily, TV or radio station, news agency, or a news site covering all topics.',
    local_news: 'A local or regional news outlet: a city or county newspaper, news site, TV or radio station, often named after its city, county or region, even when it covers national politics.',
    trade_press:
      'Specialist or trade press: business, finance and economic news (for example Profit.ro, Ziarul Financiar, Economica.net, Economedia, DCBusiness, Bursa, Wall-Street.ro), legal news (for example Juridice.ro, Avocatnet.ro), and sector press (construction, energy, IT, agriculture, health, transport).',
    party_or_politician: QUESTIONS.source.criteria.party_or_politician,
    aggregator:
      "A site that mostly republishes other outlets' stories or press releases, rewritten or verbatim, with little or no own reporting; it often credits another source or reads like an automatic news feed.",
    opinion_blog: 'A blog, a personal site or an opinion site.',
    ngo_or_institution: QUESTIONS.source.criteria.ngo_or_institution,
  },
};
const OPEN_GROUPS = [
  { stance: QUESTIONS.stance, about: QUESTIONS.about, release: QUESTIONS.release },
  { source: OPEN_SOURCE },
];

// Cel mult 6.000 de caractere, în jurul pasajului cu citatul verificat la găsire.
function window(text, quote) {
  const at = quote ? text.indexOf(quote.slice(0, 60)) : -1;
  const start = at > 0 ? Math.max(0, at - 2500) : 0;
  return text.slice(start, start + 6000);
}

const round = (p) => Math.round(p * 1000) / 1000;

// Aceleași întrebări, puse lui GPT-6 Luna (modelul din spatele Decisions API al OpenAI) printr-un prompt; răspunsul are
// forma System One, iar „confidence” e cât de sigur se declară modelul, nu o probabilitate calibrată.
const lunaPrompt = (request) => `You are a decision model. Read the state (a Romanian bill and a press article about it) and answer every question with exactly one allowed option.

STATE:
${JSON.stringify(request.state)}

QUESTIONS:
${JSON.stringify(request.questions, null, 1)}

Reply with JSON only, no prose:
{"stance": {"choice": "<option id>", "confidence": <0..1>}, "source": {"choice": "<option id>", "confidence": <0..1>}, "about": {"noul": <probability of true, 0..1>}, "release": {"noul": <probability of true, 0..1>}}`;

async function askLuna(requests, onProgress) {
  const answers = new Map();
  let saved = 0;
  const valid = (a) =>
    a?.stance?.choice in QUESTIONS.stance.criteria &&
    a?.source?.choice in QUESTIONS.source.criteria &&
    [a.stance.confidence, a.source.confidence, a.about?.noul, a.release?.noul].every((x) => typeof x === 'number' && x >= 0 && x <= 1);
  await mapLimit(requests, 4, async (r) => {
    const res = await runModel('codex', lunaPrompt(r), { codexModel: 'gpt-6-luna'});
    if (res.status === 'ok' && valid(res.data)) answers.set(r.id, res.data);
    if (answers.size > saved) {
      saved = answers.size;
      onProgress?.(answers);
    }
  });
  return answers;
}

// mobius-1: cele două cereri ale unui articol (OPEN_GROUPS), unite într-un răspuns cu forma celorlalți cititori. Dacă
// serviciul cade, ne oprim cu ce avem; restul se cere la rularea următoare.
async function askMobius(api, requests, onProgress) {
  const answers = new Map();
  const read = (questions) => (a) => (Object.keys(questions).every((q) => a[q]) ? a : null);
  let down = null;
  await mapLimit(requests, 8, async (r) => {
    if (down) return;
    try {
      const parts = await Promise.all(OPEN_GROUPS.map((questions) => api.request(r.state, questions, read(questions))));
      answers.set(r.id, Object.assign({}, ...parts));
      onProgress?.(answers);
    } catch (err) {
      if (err instanceof EndpointDown) down = err;
      else console.log(`  mobius-1, articolul ${r.id}: ${err.message}`);
    }
  });
  if (down) console.log(`  mobius-1 nu răspunde (${down.message}); ${answers.size} din ${requests.length} articole, restul data viitoare`);
  return answers;
}

async function main() {
  const models = DECISION_MODELS.filter((m) => use(m.key) && available(m));
  const mobius = use('mobius') ? systemOne({ root: ROOT }) : null;
  const remote = [...(mobius?.hasKey ? ['mobius'] : []), ...(luna ? ['luna'] : [])];
  if (!models.length && !remote.length && !prepare) {
    console.log('Niciun cititor disponibil (GLiDE nu e instalat, lipsește VLLM_API_KEY, fără Luna); sar peste clasificare.');
    return;
  }
  const wanted = [...models.map((m) => m.key), ...remote];
  // Un articol citit de d3-ultra nu mai trece pe la mobius-1: ar fi patru cititori, doi din aceeași familie.
  const has = (answers, key) => Boolean(answers[key] || (key === 'mobius' && answers.d3));
  const files = fs
    .readdirSync(NEWS)
    .filter((f) => f.endsWith('.json') && (!only || f.includes(only.toLowerCase())))
    .map((f) => path.join(NEWS, f));
  // Proiectele Senatului și ale Camerei (presa din index le are pe amândouă), pentru numărul și titlul oficial.
  const senate = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'senat-bills.json'), 'utf8'));
  const bills = Object.fromEntries([...senate, ...chamberBills(path.join(ROOT, 'data')), ...draftBills(path.join(ROOT, 'data'))].map((b) => [b.slug, b]));
  const docs = new Map();
  const todo = [];
  const subjects = {};
  // Cu ce compară cititorii articolul: titlul și rezumatul din analiză sau, la un proiect al unui minister fără analiză,
  // titlul oficial și ce spune ministerul că schimbă.
  const subject = (slug) =>
    (subjects[slug] ??= (() => {
      const file = path.join(ROOT, 'data', 'analyses', `${slug}.json`);
      if (fs.existsSync(file)) {
        const c = JSON.parse(fs.readFileSync(file, 'utf8')).consensus;
        return { titlu: c.plainTitle, rezumat: c.summaryTlDr };
      }
      const rezumat = bills[slug]?.draft ? draftSummary(path.join(ROOT, 'data'), slug) : null;
      return rezumat ? { titlu: bills[slug].officialTitle, rezumat } : { lipsa: true };
    })());
  const skipped = new Map();
  for (const file of files) {
    const news = JSON.parse(fs.readFileSync(file, 'utf8'));
    docs.set(file, news);
    if (subject(news.slug).lipsa) {
      const n = (news.articles ?? []).length + (news.pending ?? []).length;
      if (n) skipped.set(news.slug, n);
      continue;
    }
    for (const kind of ['articles', 'pending']) {
      for (const item of news[kind] ?? []) {
        const kept = !all && item.decision?.v === VERSION ? item.decision.models : {};
        const need = wanted.filter((k) => !has(kept, k));
        if (need.length) todo.push({ file, slug: news.slug, item, kept, need });
      }
    }
  }
  if (skipped.size) console.log(`⚠️  ${[...skipped.values()].reduce((a, b) => a + b, 0)} articole sărite, la proiecte fără analiză și fără text: ${[...skipped.keys()].join(', ')}`);
  if (!todo.length) {
    console.log('✅ clasificare: nimic nou');
    return;
  }
  // Întâi articolele care n-au încă doi cititori, deci nu pot avea etichetă, apoi cele cărora le lipsește doar al treilea;
  // în fiecare grup, cele mai noi întâi. Doar după dată, un val nou le-ar fi ținut pe cele vechi necitite.
  const newest = (t) => t.item.firstSeenAt ?? t.item.publishedAt ?? '';
  const unlabelled = (t) => Object.keys(t.kept).length < 2;
  todo.sort((a, b) => Number(unlabelled(b)) - Number(unlabelled(a)) || newest(b).localeCompare(newest(a)));
  const postponed = todo.length > max ? todo.splice(max).length : 0;
  console.log(`📰 ${todo.length} articole de clasificat${postponed ? ` (${postponed} amânate pe data viitoare, cel mult ${max} odată)` : ''}; le citesc din nou…`);

  const pages = await mapLimit(todo, 6, async ({ item }) => (await fetchPage(item.url)).html ?? null);
  const extracted = await extractArticles(pages.flatMap((html, i) => (html ? [[String(i), html]] : [])));
  const sources = [];
  const requests = todo.map(({ slug, item }, i) => {
    const html = pages[i];
    // trafilatura scoate cel mai puțin zgomot; dacă a pierdut pasajul cu citatul verificat, folosim extractorul nostru,
    // iar dacă pagina nu se mai încarcă, modelele judecă după titlu și citat.
    const clean = extracted.get(String(i)) ?? '';
    let body;
    if (clean.length >= 300 && (!item.quote || quoteFound(item.quote, clean))) [body, sources[i]] = [clean, 'trafilatura'];
    else if (html) [body, sources[i]] = [articleText(html), 'pagina'];
    else [body, sources[i]] = [item.quote ?? '', 'citat'];
    const { titlu, rezumat } = subject(slug);
    return {
      id: String(i),
      state: {
        proiect: { id: bills[slug]?.id ?? slug, titlu, titlu_oficial: bills[slug]?.officialTitle, rezumat },
        articol: {
          publicatie: item.outlet,
          domeniu: item.domain,
          titlu: (html && pageTitle(html)) || item.title,
          text: window(body, item.quote),
        },
      },
      questions: QUESTIONS,
    };
  });
  if (prepare) {
    const file = path.join(ROOT, '.cache', 'decide', 'stance-requests.jsonl');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, requests.map((r, i) => JSON.stringify({ ...r, id: `${todo[i].slug}|${urlKey(todo[i].item.url)}` })).join('\n') + '\n');
    console.log(`✅ ${requests.length} cereri în ${path.relative(ROOT, file)}`);
    return;
  }

  const start = Date.now();
  const byModel = {};
  const asked = (key) => requests.filter((_, i) => todo[i].need.includes(key));
  const today = new Date().toISOString().slice(0, 10);

  // Scriem fiecare răspuns imediat ce vine (modelele locale, din 10 în 10 secunde): dacă pasul se oprește din orice
  // motiv, ce s-a citit deja rămâne salvat, iar data viitoare se cere doar ce lipsește.
  const save = () => {
    const touched = new Set();
    let ok = 0;
    todo.forEach(({ file, item, kept, need }, i) => {
      const answers = { ...kept };
      for (const key of need) {
        const a = byModel[key]?.get(String(i));
        if (!a) continue;
        answers[key] = {
          stance: a.stance.choice,
          stanceP: round(a.stance.confidence),
          source: a.source.choice,
          sourceP: round(a.source.confidence),
          about: round(a.about.noul),
          release: round(a.release.noul),
        };
      }
      // Ce lipsește încă (de exemplu Luna, fără răspuns azi) se cere la rularea următoare.
      if (!Object.keys(answers).length) return;
      // GLiDE a luat locul lui Clef, iar mobius-1 pe al lui d3-ultra și d1-3B: cu amândoi ar fi patru cititori și „doi din trei”
      // n-ar mai fi o majoritate.
      if (answers.glide) delete answers.clef;
      if (answers.mobius) delete answers.d3;
      if (answers.d3 || answers.mobius) delete answers.d1;
      item.decision = { v: VERSION, checkedAt: today, text: sources[i], models: answers };
      delete item.clef;
      touched.add(file);
      if (wanted.every((k) => has(answers, k))) ok++;
    });
    // Articolele au fost completate pe loc, în obiectele citite la început; scriem doar fișierele atinse.
    for (const file of touched) writeFileAtomic(file, JSON.stringify(docs.get(file), null, 2) + '\n');
    return ok;
  };
  // mobius-1 răspunde o dată la câteva secunde: pe parcurs salvăm cel mult o dată la 10 secunde, ca la modelele locale.
  let lastSave = 0;
  const throttledSave = () => {
    if (Date.now() - lastSave < 10_000) return;
    lastSave = Date.now();
    save();
  };

  for (const model of models) {
    if (!asked(model.key).length) continue;
    byModel[model.key] = await decide(model, asked(model.key), 'stance', {
      onProgress: (answers) => {
        byModel[model.key] = answers;
        save();
      },
    });
    save();
  }
  if (remote.includes('mobius') && asked('mobius').length) {
    byModel.mobius = await askMobius(mobius, asked('mobius'), (answers) => {
      byModel.mobius = answers;
      throttledSave();
    });
    save();
  }
  if (luna && asked('luna').length) {
    byModel.luna = await askLuna(asked('luna'), (answers) => {
      byModel.luna = answers;
      save();
    });
  }
  const ok = save();
  const left = todo.length - ok + postponed;
  // Pe 18 decembrie 2026 pasul a lucrat 46 de minute și n-a terminat niciun articol din 60, cu bifă în jurnal.
  console.log(`${ok ? '✅' : '✗'} clasificare: ${JSON.stringify({ complete: ok, total: todo.length, left, postponed, models: wanted, seconds: Math.round((Date.now() - start) / 1000) })}`);
  if (!ok) process.exitCode = 1;
}

main().catch((err) => {
  console.error(`✗ ${err.message}`);
  process.exit(1);
});
