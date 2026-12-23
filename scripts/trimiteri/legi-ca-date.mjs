#!/usr/bin/env node
// Fișierele paginii /trimiteri/legi-ca-date, făcute de mână din exportul XML și din verificarea Lean de pe 22 decembrie
// 2026. Nu face parte din lanțul zilnic: pagina arată starea de atunci și îi spune data.
//
//   node scripts/trimiteri/legi-ca-date.mjs [--xml <folderul akn cu acts/ și bills/>]
//
// Scrie public/trimiteri/xml/<nume>.akn.xml (fișierele care se pot descărca) și data/legi-ca-date.json (cifrele, exemplele
// și lista fișierelor). Exemplele sunt tăiate din fișierele scrise, nu copiate de mână. CNP-urile se ascund cu aceeași
// regulă ca pe /acte (acte-server/lib/cnp.mjs).
//
// Codul care a făcut exportul și proiectul Lean nu mai sunt în main de la 495516f5c; se găsesc la commitul de mai jos.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { maskCnp } from '../../acte-server/lib/cnp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const COMMIT = 'ffbd2563d52cc92bc47d1011f57913171cae37cf';
const RUN_ON = '2026-12-22';
const OUT_XML = path.join(ROOT, 'public/trimiteri/xml');
const OUT_JSON = path.join(ROOT, 'data/legi-ca-date.json');

const git = (file) => execFileSync('git', ['show', `${COMMIT}:${file}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64e6 });

/** Numele scurt al actului, așa cum îl știe cititorul; restul titlului rămâne în fișier. */
const ACT_NAME = {
  'cod-fiscal-2015': 'Codul fiscal',
  'cod-muncii-2003': 'Codul muncii',
  'cod-de-procedura-civila-2010': 'Codul de procedură civilă',
  'cod-silvic-2024': 'Codul silvic',
  'cod-amenajarii-2026': 'Codul amenajării teritoriului, urbanismului și construcțiilor',
  'oug-57-2019': 'Codul administrativ (OUG nr. 57/2019)',
  'oug-195-2002': 'Codul rutier (OUG nr. 195/2002)',
  'lege-544-2001': 'Legea nr. 544/2001, informațiile de interes public',
  'og-2-2001': 'OG nr. 2/2001, regimul contravențiilor',
  'lege-143-2000': 'Legea nr. 143/2000, traficul și consumul de droguri',
  'lege-18-1991': 'Legea nr. 18/1991, fondul funciar',
  'lege-198-2023': 'Legea nr. 198/2023, învățământul preuniversitar',
  'lege-243-2024': 'Legea nr. 243/2024, costul creditelor',
  'lege-265-2022': 'Legea nr. 265/2022, registrul comerțului',
  'lege-349-2002': 'Legea nr. 349/2002, fumatul',
  'oug-124-2021': 'OUG nr. 124/2021, banii din PNRR',
};

/** Exemplele de pe pagină: ce fragment, din ce fișier, ce se subliniază. Textele explicative sunt în pagină. */
const EXAMPLES = [
  { id: 'insusi', parts: [{ slug: 'lege-265-2022', eId: 'art_90', mark: ['eId="art_90"', 'href="#art_90"'] }] },
  { id: 'abrogata', parts: [{ slug: 'cod-amenajarii-2026', eId: 'art_197__para_2', mark: ['href="/akn/ro/act/lege/2016/95"'] }] },
  {
    id: 'acelasi-numar',
    parts: ['plx-111-2026', 'plx-82-2026'].map((slug) => ({ slug, mod: '/akn/ro/act/lege/2003/53#art_260__para_1__point_v', mark: ['#art_260__para_1__point_v'] })),
  },
  { id: 'termen', parts: [{ slug: 'lege-544-2001', eId: 'art_7__para_1', facts: 'art_7__para_1', mark: ['amount="10" unit="zile"'] }] },
];

/** Teoremele arătate: fișierul, ce definiție trebuie văzută înainte și felul lor (regulă generală, numere scoase din
 * legi sau model scris de noi). */
const LEAN = [
  { id: 'ordine', kind: 'regula', file: 'PatchAlgebra', names: ['insert_collision_non_commutative'] },
  { id: 'amenzi', kind: 'fapte', file: 'Generated/WholeCorpus', names: ['whole_corpus_all_1323_sanctions_valid', 'whole_corpus_all_693_criminal_penalties_valid'] },
  { id: 'plafon', kind: 'model', file: 'CodFiscal', names: ['pfaLoanInterestCapBps', 'pfa_fx_loan_cap_undefined_in_gen40'] },
  { id: 'transe', kind: 'model', file: 'CodFiscal', names: ['plx571DailyCapTenthBps', 'plx571_has_boundary_gap_at_15000_50_lei'] },
  { id: 'part-time', kind: 'model', file: 'CodFiscal', names: ['partTimeContributionScaled', 'part_time_exceeds_100_percent_gross'] },
  { id: 'reexaminare', kind: 'model', file: 'Constitutie', names: ['president_cannot_request_reexamination_twice'] },
];

const unescapeXml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const plain = (xml) => unescapeXml(xml.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

/** Elementul cu acest eId, cu tot cu rândurile lui; indentarea comună se scoate. */
export function elementById(xml, eId) {
  const at = xml.indexOf(` eId="${eId}"`);
  if (at < 0) throw new Error(`eId lipsă: ${eId}`);
  const open = xml.lastIndexOf('<', at);
  const tag = /^<([\w:]+)/.exec(xml.slice(open))[1];
  const end = xml.indexOf(`</${tag}>`, open) + tag.length + 3;
  return dedent(xml.slice(xml.lastIndexOf('\n', open) + 1, end));
}

export function dedent(s) {
  const lines = s.split('\n');
  const pad = Math.min(...lines.filter((l) => l.trim()).map((l) => /^ */.exec(l)[0].length));
  return lines.map((l) => l.slice(pad)).join('\n');
}

/** Textul pentru cititor: un rând pentru fiecare paragraf, cu numărul lui în față; numărul articolului are rândul lui. */
function readable(fragment) {
  const rows = [];
  let num = '';
  for (const m of fragment.matchAll(/<num>([\s\S]*?)<\/num>|<p>([\s\S]*?)<\/p>/g)) {
    if (m[1] !== undefined) {
      num = plain(m[1]);
      if (/^Articolul /.test(num)) {
        rows.push(num);
        num = '';
      }
    }
    if (m[2] !== undefined) {
      rows.push([num, plain(m[2])].filter(Boolean).join(' '));
      num = '';
    }
  }
  return rows;
}

/** O definiție sau o teoremă din fișierul Lean, fără comentariul de deasupra. */
export function leanDecl(src, name) {
  const lines = src.split('\n');
  const from = lines.findIndex((l) => new RegExp(`^(theorem|def) ${name}\\b`).test(l));
  if (from < 0) throw new Error(`Lean: lipsește ${name}`);
  let to = from + 1;
  while (to < lines.length && lines[to].trim() && !/^(\/--|\/-!|theorem |def |end )/.test(lines[to])) to++;
  return lines.slice(from, to).join('\n').trimEnd();
}

function main() {
  const i = process.argv.indexOf('--xml');
  const dir = i > 0 ? path.resolve(process.argv[i + 1]) : path.join(ROOT, '.cache/trimiteri/akn');
  const old = JSON.parse(git('data/trimiteri.json'));
  const fp = old.formal_pipeline;
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const whole = JSON.parse(fs.readFileSync(path.join(dir, 'whole-corpus-semantics.json'), 'utf8'));
  if (whole.acts_xml_valid !== fp.akn_xml.whole_corpus_valid || whole.total_articles !== fp.akn_xml.whole_corpus_articles)
    throw new Error('Exportul de pe disc nu e cel din commit: cifrele diferă.');

  fs.rmSync(OUT_XML, { recursive: true, force: true });
  fs.mkdirSync(OUT_XML, { recursive: true });
  const xmlOf = new Map();
  let masked = 0;
  const files = [...manifest.acts, ...manifest.bills].map((f) => {
    const raw = fs.readFileSync(path.join(dir, f.file), 'utf8');
    const safe = maskCnp(raw);
    if (safe !== raw) masked++;
    // Exportul scria mereu 8 decembrie ca zi a generării (valoarea implicită din program); fișierele sunt din 22 decembrie.
    const xml = safe.replace(/<FRBRdate date="[\d-]+" name="generation"\/>/, `<FRBRdate date="${RUN_ON}" name="generation"/>`);
    const ids = [...xml.matchAll(/ eId="([^"]+)"/g)].map((m) => m[1]);
    if (new Set(ids).size !== ids.length) throw new Error(`${f.slug}: eId repetat`);
    const name = `${f.slug}.akn.xml`;
    fs.writeFileSync(path.join(OUT_XML, name), xml);
    execFileSync('xmllint', ['--noout', path.join(OUT_XML, name)]);
    xmlOf.set(f.slug, xml);
    const form = /<FRBRExpression>[\s\S]*?<FRBRdate date="([\d-]+)"/.exec(xml)?.[1] ?? null;
    return {
      slug: f.slug,
      kind: f.kind,
      name: f.kind === 'act' ? ACT_NAME[f.slug] : f.bill_id.replace(/^PL-x/, 'Pl-x'),
      title: plain(/<docTitle>([\s\S]*?)<\/docTitle>/.exec(xml)?.[1] ?? ''),
      form,
      articles: f.articles,
      refs: f.inline_refs,
      bytes: Buffer.byteLength(xml),
      file: `/trimiteri/xml/${name}`,
    };
  });
  for (const f of files) if (!f.name) throw new Error(`Fără nume: ${f.slug}`);

  const examples = EXAMPLES.map((ex) => ({
    id: ex.id,
    parts: ex.parts.map((p) => {
      const xml = xmlOf.get(p.slug);
      const file = files.find((f) => f.slug === p.slug);
      let text;
      let code;
      if (p.mod) {
        const mod = [...xml.matchAll(/^ *<textualMod [\s\S]*?<\/textualMod>/gm)].map((m) => m[0]).find((m) => m.includes(`"${p.mod}"`));
        const src = /<source href="#([^"]+)"/.exec(mod)[1];
        code = dedent(mod);
        // Doar cererea de modificare și litera nouă; restul punctului (alte litere, formula de adoptare) nu ține de exemplu.
        text = readable(elementById(xml, src).replace(/<num>[\s\S]*?<\/num>/, '')).slice(0, 2);
      } else {
        const el = elementById(xml, p.eId);
        text = readable(el);
        code = el;
        if (p.facts) code = dedent(xml.split('\n').filter((l) => l.includes(`<sl:`) && l.includes(`unitEid="${p.facts}"`)).join('\n'));
      }
      for (const m of p.mark) if (!code.includes(m)) throw new Error(`${ex.id}: lipsește ${m}`);
      return { slug: p.slug, name: file.name, file: file.file, text, code, mark: p.mark };
    }),
  }));

  const lean = {
    toolchain: fp.lean4.toolchain,
    theorems: fp.lean4.theorems_count,
    on_facts: fp.lean4.mechanical_theorems_count,
    on_models: fp.lean4.model_theorems_count,
    examples: LEAN.map((l) => {
      const file = `lean/StrajaLegi/StrajaLegi/${l.file}.lean`;
      const src = git(file);
      return { id: l.id, kind: l.kind, file, code: l.names.map((n) => leanDecl(src, n)).join('\n\n') };
    }),
  };

  const out = {
    run_on: RUN_ON,
    data_date: old.meta.data_date,
    commit: COMMIT,
    whole: {
      acts: whole.acts_xml_valid,
      articles: whole.total_articles,
      bytes: whole.total_bytes,
      fines: whole.total_sanctions,
      prison_terms: whole.total_criminal_penalties,
      deadlines: whole.total_deadlines,
    },
    files,
    examples,
    lean,
    sample: { drawn_on: old.sample.drawn_on, judged_by: old.sample.judged_by, laws: old.sample.laws, bills: old.sample.bills },
  };
  fs.writeFileSync(OUT_JSON, `${JSON.stringify(out, null, 1)}\n`);
  const mb = files.reduce((s, f) => s + f.bytes, 0) / 1e6;
  console.log(`${files.length} fișiere XML (${mb.toFixed(1)} MB), ${masked} cu CNP-uri ascunse; ${examples.length} exemple, ${lean.examples.length} fragmente Lean → ${path.relative(ROOT, OUT_JSON)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
