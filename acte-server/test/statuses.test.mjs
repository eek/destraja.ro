// Stările din contractul v1.6 (urmeaza_ordonanta pentru legile de aprobare, incorporat, ratificat, expirat): paginile, API-ul, imaginea,
// verificarea de la activare și regula golden; plus instantaneul unei generații fără ele (gen 34).
//   node --test acte-server/test/statuses.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Generation } from '../lib/data.mjs';
import * as R from '../lib/render.mjs';
import { actJson, search } from '../lib/api.mjs';
import { actFacts } from '../lib/og.mjs';
import { runGolden } from '../lib/golden.mjs';
import { statusProblems, STATUS_VALUES } from '../lib/status.mjs';
import { ratificationPhrase, shortCite } from '../lib/format.mjs';
import { buildFixture } from '../tools/build-fixture.mjs';
import { statusSnapshot, SNAPSHOT } from './status-snapshot.mjs';
import { withNewStatuses, IDS } from './new-statuses.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acte-stari-'));
const fx = buildFixture({ outDir: path.join(tmp, 'fx'), generation: 35, synthetic: false, mutate: withNewStatuses });
const g = new Generation(fx.genDir, path.join(fx.dataDir, 'blobs')).open();
const tpl = R.FALLBACK_TEMPLATE;
const UNKNOWN = /^Nu am găsit o abrogare, dar nici o confirmare că e în vigoare\. Verifică \[pe Portalul Legislativ\]/;
test.after(() => {
  g.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** Antetul paginii: eticheta de stare (text și clase) și fraza de stare, cu legăturile ca [text](href). */
function header(act) {
  const page = String(R.actPage(tpl, g, act));
  const h = page.slice(page.indexOf('<header'), page.indexOf('</header>') + 9);
  const chip = /<span class="inline-flex items-center gap-1\.5 rounded-full [^"]*?(bg-[^"]+)">([^<]*)<\/span>/.exec(h);
  const line = /<p data-stare [^>]*>(.*?)<\/p>/.exec(h)?.[1].replace(/<a class="[^"]*" href="([^"]*)"[^>]*>([^<]*)<\/a>/g, '[$2]($1)') ?? null;
  return { page, chip: chip ? { text: chip[2], cls: chip[1] } : null, line };
}

test('gen 34 (fără stările noi) arată ca în instantaneu: antetul, starea din API și imaginea, la fiecare act', () => {
  const tmp34 = fs.mkdtempSync(path.join(tmp, 'g34-'));
  const f = buildFixture({ outDir: tmp34, generation: 34, synthetic: false });
  const g34 = new Generation(f.genDir, path.join(f.dataDir, 'blobs')).open();
  try {
    const want = JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8'));
    const have = statusSnapshot(g34);
    assert.deepEqual(Object.keys(have), Object.keys(want));
    for (const slug of Object.keys(want)) assert.deepEqual(have[slug], want[slug], slug);
    // Nicio formulare nouă nu apare pe o generație fără valorile noi.
    for (const { slug } of g34.db.prepare('SELECT slug FROM acts').all()) {
      const p = String(R.actPage(tpl, g34, g34.bySlug(slug)));
      assert.ok(!/Urmează <a|Încorporat|Ratifică|Ratificare|Expirat|Aderarea|urmeaza_ordonanta/.test(p), slug);
    }
  } finally {
    g34.close();
  }
});

test('lege de aprobare (urmeaza_ordonanta): urmează ordonanța, cu starea ei și legătura spre ea', () => {
  const law = g.bySlug('lege-3-2026');
  const h = header(law);
  assert.deepEqual(h.chip, { text: 'Abrogată', cls: 'bg-risk-red-soft text-risk-red-text' });
  assert.equal(h.line, 'Urmează [OUG nr. 109/2024](/acte/oug-109-2024): abrogată de la 13 iunie 2026 prin [Legea nr. 900/2026](/acte/lege-900-2026)');
  assert.ok(h.page.includes('"legislationLegalForce":"https://schema.org/NotInForce"'));
  const st = actJson(g, law).act.status;
  assert.equal(st.value, 'urmeaza_ordonanta');
  assert.equal(st.source, 'ordinance');
  assert.equal(st.by.act_id, 'oug-109-2024');
  assert.equal(st.ordinance_status, 'abrogat');
  assert.equal(search(g, { q: 'Legea 3/2026' }).results[0].status, 'urmeaza_ordonanta');
  assert.deepEqual(actFacts(g, law), ['Urmează OUG nr. 109/2024, abrogată']);
  // Ordonanța își păstrează propria abrogare, neschimbată.
  assert.equal(header(g.bySlug('oug-109-2024')).line, 'Abrogată de la 13 iunie 2026 prin [Legea nr. 900/2026](/acte/lege-900-2026)');
  // Forma din brief, cu starea ordonanței pusă direct pe lege (status abrogat, status_source 'ordinance'): la fel.
  const brief = header({ ...law, status: 'abrogat', status_from: '2026-06-13' });
  assert.deepEqual(brief.chip, h.chip);
  assert.equal(brief.line, h.line);
});

test('lege de aprobare, fail-closed: starea ordonanței doar după regulile ei; status_by care nu e ordonanță, nimic', () => {
  const law = g.bySlug('lege-3-2026');
  const repeal = g.db.prepare("SELECT id FROM relations WHERE from_id = ? AND to_id = ? AND effect = 'abroga'").get(IDS.repealer, IDS.ord).id;
  const noStatus = 'Urmează [OUG nr. 109/2024](/acte/oug-109-2024), pe care o aprobă';
  try {
    // Abrogarea ordonanței contestată: legea o urmează în continuare, dar fără stare.
    g.setContested({ relations: [repeal], acts: [] });
    let h = header(law);
    assert.equal(h.chip, null);
    assert.equal(h.line, noStatus);
    assert.ok(!h.page.includes('NotInForce'));
    const st = actJson(g, law).act.status;
    assert.equal(st.value, 'urmeaza_ordonanta');
    assert.equal(st.ordinance_status, 'necunoscut');
    assert.deepEqual(actFacts(g, law), ['Urmează OUG nr. 109/2024']);
    // Ordonanța contestată (pagina ei nu mai arată nicio stare): la fel.
    g.setContested({ relations: [], acts: ['oug-109-2024'] });
    assert.equal(header(law).line, noStatus);
    // Legea contestată: nimic.
    g.setContested({ relations: [], acts: ['lege-3-2026'] });
    h = header(law);
    assert.equal(h.chip, null);
    assert.equal(h.line, null);
    assert.equal(actJson(g, law).act.status.value, 'necunoscut');
  } finally {
    g.setContested(null);
  }
  // status_by care nu e o OUG/OG, sau lipsă: nimic.
  assert.match(header({ ...law, status_by: g.bySlug('lege-48-2026').id }).line, UNKNOWN);
  assert.match(header({ ...law, status_by: null }).line, UNKNOWN);
  assert.equal(actJson(g, { ...law, status_by: null }).act.status.value, 'necunoscut');
});

test('incorporat: în actul modificat, sau în actele pe care le modifică; acordul după gen', () => {
  const one = header(g.bySlug('lege-5-2026'));
  assert.deepEqual(one.chip, { text: 'Încorporată', cls: 'bg-brand-soft text-link' });
  assert.equal(one.line, 'Încorporată în [Legea nr. 446/2006](/acte/lege-446-2006)');
  assert.equal(actJson(g, g.bySlug('lege-5-2026')).act.status.by.act_id, 'lege-446-2006');
  const many = header(g.bySlug('lege-180-2026'));
  assert.equal(many.chip.text, 'Încorporată');
  assert.equal(many.line, 'Încorporată în actele pe care le modifică');
  assert.deepEqual(actFacts(g, g.bySlug('lege-180-2026')), ['Încorporată în actele modificate']);
  // Ordonanța și hotărârea sunt la feminin; decretul și ordinul, la masculin.
  const law = g.bySlug('lege-5-2026');
  assert.equal(header({ ...law, kind_label: 'Ordonanța de urgență a Guvernului' }).chip.text, 'Încorporată');
  assert.equal(header({ ...law, kind_label: 'Hotărârea Guvernului' }).chip.text, 'Încorporată');
  assert.equal(header({ ...law, kind_label: 'Decretul' }).chip.text, 'Încorporat');
  assert.equal(header({ ...law, kind_label: 'Ordinul' }).line, 'Încorporat în [Legea nr. 446/2006](/acte/lege-446-2006)');
  // Fail-closed: fără sursa amended_act sau cu status_by inexistent, nicio etichetă.
  assert.equal(header({ ...law, status_source: 'title' }).chip, null);
  assert.equal(header({ ...law, status_by: 123456789 }).chip, null);
  assert.equal(actJson(g, { ...law, status_by: 123456789 }).act.status.value, 'necunoscut');
  // Actul în care s-a încorporat e abrogat: rândul o spune (portalul trece modificările ca abrogate odată cu actul de bază).
  const orig = g.statusView;
  g.statusView = (a) => (a?.slug === 'lege-446-2006' ? { value: 'abrogat' } : orig.call(g, a));
  try {
    assert.match(header(g.bySlug('lege-5-2026')).line, /^Încorporată în \[Legea nr\. 446\/2006\]\(\/acte\/lege-446-2006\), abrogată/);
    assert.equal(header(g.bySlug('lege-5-2026')).chip.text, 'Încorporată');
  } finally {
    g.statusView = orig;
  }
  assert.equal(header(g.bySlug('lege-5-2026')).line, 'Încorporată în [Legea nr. 446/2006](/acte/lege-446-2006)');
});

test('legea care aprobă o ordonanță încorporată sau expirată: „încorporată în”, „expirată la”, niciodată „prin” actul modificat', () => {
  // Legea nr. 245/2009 aprobă OUG nr. 26/2009, care a modificat OUG nr. 105/2001.
  const law = g.bySlug('lege-3-2026');
  const ord = g.byId(law.status_by);
  const orig = g.byId;
  const as = (fields) => (g.byId = (id) => (id === ord.id ? { ...ord, ...fields } : orig.call(g, id)));
  const base = g.bySlug('lege-446-2006');
  try {
    as({ status: 'incorporat', status_source: 'amended_act', status_by: base.id, status_from: '2009-03-24' });
    const ordRef = `[${shortCite(ord)}](/acte/${ord.slug})`;
    assert.equal(header(law).line, `Urmează ${ordRef}: încorporată în [Legea nr. 446/2006](/acte/lege-446-2006)`);
    const st = actJson(g, law).act.status;
    assert.deepEqual([st.ordinance_status, st.incorporated_into.act_id, st.by.act_id], ['incorporat', 'lege-446-2006', ord.slug]);
    assert.deepEqual(actFacts(g, law), [`Urmează ${shortCite(ord)}, încorporată`]);
    as({ status: 'incorporat', status_source: 'amended_act', status_by: null, status_from: '2009-03-24' });
    assert.equal(header(law).line, `Urmează ${ordRef}: încorporată în actele pe care le modifică`);
    assert.equal(actJson(g, law).act.status.incorporated_into, null);
    as({ status: 'expirat', status_source: 'budget_year', status_by: null, status_from: '2008-12-31' });
    assert.equal(header(law).line, `Urmează ${ordRef}: expirată la 31 decembrie 2008`);
    assert.ok(!('incorporated_into' in actJson(g, law).act.status));
  } finally {
    g.byId = orig;
  }
  assert.equal(actJson(g, g.bySlug('lege-5-2026')).act.status.incorporated_into.act_id, 'lege-446-2006');
});

test('ratificat: eticheta „Ratificare” și formularea după titlu', () => {
  const a = g.bySlug('lege-901-2026');
  const h = header(a);
  assert.deepEqual(h.chip, { text: 'Ratificare', cls: 'bg-brand-soft text-link' });
  assert.equal(h.line, 'Ratifică un acord internațional');
  assert.equal(header({ ...a, status_source: 'portal' }).chip, null);
  assert.equal(ratificationPhrase('privind ratificarea Convenției Consiliului Europei'), 'Ratifică o convenție internațională');
  assert.equal(ratificationPhrase('pentru ratificarea Acordului de împrumut dintre România și BIRD'), 'Ratifică un acord de împrumut');
  assert.equal(ratificationPhrase('pentru ratificarea Protocolului adițional'), 'Ratifică un protocol internațional');
  assert.equal(ratificationPhrase('pentru ratificarea Tratatului de la Lisabona'), 'Ratifică un tratat internațional');
  assert.equal(ratificationPhrase('pentru ratificarea Amendamentelor la Statut'), 'Ratifică amendamente la un acord internațional');
  assert.equal(ratificationPhrase('pentru aderarea României la Convenția privind'), 'Aderarea României la o convenție internațională');
  assert.equal(ratificationPhrase('pentru acceptarea Amendamentului la Protocolul de la Montreal'), 'Acceptă un amendament la un acord internațional');
  assert.equal(ratificationPhrase('pentru aprobarea Acordului dintre Guvernul României și Guvernul Japoniei'), 'Aprobă un acord internațional');
  assert.equal(ratificationPhrase('ceva nerecunoscut'), 'Ratifică un acord internațional');
  const r = search(g, { q: 'Legea 901/2026' }).results[0];
  assert.equal(r.act_id, 'lege-901-2026');
  assert.equal(r.status, 'ratificat');
});

test('expirat: bugetul unui an trecut, stins dar nu roșu; bugetul anului curent, în vigoare', () => {
  const a = g.bySlug('lege-902-2023');
  const h = header(a);
  assert.deepEqual(h.chip, { text: 'Expirată', cls: 'bg-sunken text-muted ring-1 ring-inset ring-line-strong' });
  assert.equal(h.line, 'Expirată la 31 decembrie 2024 (lege a bugetului pe un an)');
  assert.ok(h.page.includes('"legislationLegalForce":"https://schema.org/NotInForce"'));
  assert.deepEqual(actFacts(g, a), ['Expirată la 31 decembrie 2024']);
  assert.equal(actJson(g, a).act.status.from, '2024-12-31');
  assert.equal(header({ ...a, title: 'privind rectificarea bugetului de stat pe anul 2024' }).line, 'Expirată la 31 decembrie 2024 (rectificare a bugetului pe un an)');
  assert.equal(header({ ...a, kind: 'oug', kind_label: 'Ordonanța de urgență a Guvernului', title: 'privind unele măsuri bugetare' }).line, 'Expirată la 31 decembrie 2024 (rectificare a bugetului pe un an)');
  assert.equal(header({ ...a, status_from: '2024-06-30' }).chip, null, 'expirat doar la 31 decembrie');
  const now = header(g.bySlug('lege-903-2025'));
  assert.equal(now.chip.text, 'În vigoare');
  assert.equal(now.line, 'În vigoare.');
});

test('citarea scurtă: OUG, OG, HG; altfel citarea întreagă', () => {
  assert.equal(shortCite(g.bySlug('oug-109-2024')), 'OUG nr. 109/2024');
  assert.equal(shortCite({ kind: 'og', number_raw: '2', year: 2001, cite: 'x' }), 'OG nr. 2/2001');
  assert.equal(shortCite(g.bySlug('lege-5-2026')), 'Legea nr. 5/2026');
});

// ---- activarea și regula golden

function copyMeta(update) {
  const dir = fs.mkdtempSync(path.join(tmp, 'meta-'));
  const file = path.join(dir, 'meta.sqlite');
  fs.copyFileSync(path.join(fx.genDir, 'meta.sqlite'), file);
  const db = new DatabaseSync(file);
  if (update) db.exec(update);
  return db;
}

test('verificarea stărilor: valorile noi trec; o valoare necunoscută, un rând care încalcă tabelul v1.6 și o lege de aprobare abrogată fără ordonanța abrogată nu', () => {
  assert.deepEqual(STATUS_VALUES, ['in_vigoare', 'abrogat', 'suspendat', 'respins', 'necunoscut', 'urmeaza_ordonanta', 'incorporat', 'ratificat', 'expirat']);
  const ok = copyMeta();
  assert.deepEqual(statusProblems(ok), []);
  const golden = { cases: [{ case: 'stari-v1.6', checks: [
    { rule: 'status_values' },
    { act: 'lege-3-2026', expect: { status: 'urmeaza_ordonanta', status_source: 'ordinance', status_by: IDS.ord } },
    { act: 'lege-5-2026', expect: { status: 'incorporat', status_source: 'amended_act' } },
    { act: 'lege-180-2026', expect: { status: 'incorporat', status_by: null } },
    { act: 'lege-901-2026', expect: { status: 'ratificat', status_source: 'title' } },
    { act: 'lege-902-2023', expect: { status: 'expirat', status_from: '2024-12-31' } },
  ] }] };
  assert.deepEqual(runGolden(ok, golden), []);
  ok.close();

  const unknown = copyMeta(`UPDATE acts SET status = 'anulat' WHERE slug = 'lege-901-2026'`);
  assert.match(statusProblems(unknown)[0], /valoare necunoscută în acts 9900901 \(lege-901-2026\): anulat\/show/);
  assert.match(runGolden(unknown, { cases: [{ case: 'stari', checks: [{ rule: 'status_values' }] }] })[0].error, /anulat/);
  unknown.close();

  // Forma din brief: legea poartă direct „abrogat” (status_source 'ordinance'): ordonanța trebuie să fie abrogată.
  const brief = (sql) => copyMeta(`UPDATE acts SET status = 'abrogat' WHERE id = ${IDS.approval}; ${sql}`);
  const okBrief = brief('');
  assert.deepEqual(statusProblems(okBrief), []);
  okBrief.close();
  const live = brief(`UPDATE acts SET status = 'in_vigoare' WHERE id = ${IDS.ord}`);
  assert.match(statusProblems(live)[0], /lege de aprobare abrogată, dar ordonanța oug-109-2024 are starea in_vigoare/);
  live.close();
  const nullBy = brief(`UPDATE acts SET status_by = NULL WHERE id = ${IDS.approval}`);
  assert.match(statusProblems(nullBy)[0], /status_by \(NULL\) nu există/);
  nullBy.close();
  const missing = brief(`UPDATE acts SET status_by = 1 WHERE id = ${IDS.approval}`);
  assert.match(statusProblems(missing)[0], /status_by \(1\) nu există/);
  missing.close();

  // Tabelul din §3.3 (v1.6): tipul actului, status_source, status_by, data expirării, abrogarea proprie.
  const broken = [
    [`UPDATE acts SET status_by = (SELECT id FROM acts WHERE slug = 'lege-48-2026') WHERE id = ${IDS.approval}`, /urmeaza_ordonanta: status_by trebuie să fie o OUG sau OG \(am lege\)/],
    [`UPDATE acts SET status_by = NULL WHERE id = ${IDS.approval}`, /urmeaza_ordonanta: status_by trebuie să fie o OUG sau OG \(am NULL\)/],
    [`UPDATE acts SET status_by = 1 WHERE id = ${IDS.approval}`, /urmeaza_ordonanta: status_by = 1 nu există/],
    [`UPDATE acts SET status = 'urmeaza_ordonanta', status_source = 'ordinance', status_by = ${IDS.ord} WHERE slug = 'oug-7-2026'`, /oug-7-2026\), urmeaza_ordonanta: tipul oug/],
    [`UPDATE acts SET status_source = 'title' WHERE slug = 'lege-5-2026'`, /lege-5-2026\), incorporat: status_source = title, aștept amended_act/],
    [`UPDATE acts SET status_by = 1 WHERE slug = 'lege-5-2026'`, /lege-5-2026\), incorporat: status_by = 1 nu există/],
    [`UPDATE acts SET kind = 'hg' WHERE id = ${IDS.ratification}`, /ratificat: tipul hg/],
    [`UPDATE acts SET status_by = ${IDS.ord} WHERE id = ${IDS.ratification}`, /ratificat: status_by = 288278, aștept NULL/],
    [`UPDATE acts SET status_source = NULL WHERE id = ${IDS.budgetOld}`, /expirat: status_source = NULL, aștept budget_year/],
    [`UPDATE acts SET status_from = '2024-06-30' WHERE id = ${IDS.budgetOld}`, /expirat: status_from = 2024-06-30, aștept 31 decembrie/],
    [`UPDATE acts SET status_from = '2026-12-31' WHERE id = ${IDS.budgetOld}`, /expirat la 2026-12-31, dar data_date e din 2026/],
    [`UPDATE acts SET status = 'ratificat', status_source = 'title', status_by = NULL WHERE slug = 'lege-1-2011'`, /lege-1-2011\): starea ratificat, dar actul are o abrogare totală confirmată/],
  ];
  for (const [sql, re] of broken) {
    const db = copyMeta(sql);
    const p = statusProblems(db);
    assert.ok(p.length, sql);
    assert.match(p[0], re, sql);
    db.close();
  }
  // Legea de aprobare a unei ordonanțe în vigoare sau necunoscute trece.
  const fine = copyMeta(`UPDATE acts SET status = 'in_vigoare' WHERE id = ${IDS.ord}`);
  assert.deepEqual(statusProblems(fine), []);
  fine.close();
});

function stageRoot(golden) {
  const root = fs.mkdtempSync(path.join(tmp, 'srv-'));
  for (const d of ['incoming/blobs', 'data/blobs', 'release/rel-s']) fs.mkdirSync(path.join(root, d), { recursive: true });
  fs.writeFileSync(path.join(root, 'release', 'rel-s', 'golden.json'), JSON.stringify(golden));
  fs.writeFileSync(path.join(root, 'release', 'rel-s', 'manifest.json'), JSON.stringify({ data_schema: { min: 1, max: 1 } }));
  fs.symlinkSync('rel-s', path.join(root, 'release', 'current'));
  return root;
}
function upload(root, built) {
  const n = built.manifest.generation;
  fs.cpSync(built.genDir, path.join(root, 'incoming', `gen-${n}`), { recursive: true });
  for (const s of built.manifest.shards) fs.copyFileSync(path.join(built.dataDir, 'blobs', `${String(s.seq).padStart(6, '0')}.sqlite`), path.join(root, 'incoming', 'blobs', `${String(s.seq).padStart(6, '0')}.sqlite`));
}
function activate(root, ...a) {
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(HERE, '..', 'vm', 'activate-data.mjs'), ...a], { env: { ...process.env, ACTE_ROOT: root, ACTE_MIN_FREE: '0' }, encoding: 'utf8' });
  return { code: r.status, ...JSON.parse(r.stdout.trim().split('\n').pop()) };
}

test('activare: gen 34, apoi o generație cu stările noi trec; o valoare necunoscută și o lege de aprobare spre altceva decât o ordonanță sunt respinse', () => {
  const root = stageRoot({ cases: [{ case: 'stari', checks: [{ rule: 'status_values' }] }] });
  const b34 = buildFixture({ outDir: path.join(tmp, 'a34'), generation: 34, synthetic: false });
  upload(root, b34);
  const r34 = activate(root, 'activate', '34');
  assert.equal(r34.code, 0, JSON.stringify(r34));

  const bad = buildFixture({ outDir: path.join(tmp, 'a35'), generation: 35, synthetic: false, mutate: (ctx) => { withNewStatuses(ctx); ctx.acts.get(IDS.ratification).status = 'anulat'; } });
  upload(root, bad);
  const r35 = activate(root, 'activate', '35');
  assert.equal(r35.code, 1);
  assert.equal(r35.step, 'content');
  assert.match(r35.error, /anulat/);

  const badOrd = buildFixture({ outDir: path.join(tmp, 'a36'), generation: 36, synthetic: false, mutate: (ctx) => { withNewStatuses(ctx); ctx.acts.get(IDS.approval).status_by = ctx.acts.get(IDS.repealer).id; } });
  upload(root, badOrd);
  const r36 = activate(root, 'activate', '36');
  assert.equal(r36.code, 1);
  assert.equal(r36.step, 'content');
  assert.match(r36.error, /urmeaza_ordonanta: status_by trebuie să fie o OUG sau OG/);

  const good = buildFixture({ outDir: path.join(tmp, 'a37'), generation: 37, synthetic: false, mutate: withNewStatuses });
  upload(root, good);
  const r37 = activate(root, 'activate', '37');
  assert.equal(r37.code, 0, JSON.stringify(r37));
  assert.equal(fs.readlinkSync(path.join(root, 'data', 'current')), 'gen-37');
  assert.match(r37.golden, /1 cazuri/);
});

test('v1.6.1: legea de aprobare a unui decret urmează decretul (status_source decree); o OUG cu sursa decree nu trece', () => {
  const dec = [...g.db.prepare("SELECT * FROM acts WHERE kind IN ('decret','decret-lege') LIMIT 1").all()][0];
  const law = g.bySlug('lege-5-2026');
  assert.ok(dec, 'fixture-ul are un decret');
  const v = g.statusView({ ...law, status: 'urmeaza_ordonanta', status_source: 'decree', status_by: dec.id });
  assert.equal(v?.value, 'urmeaza_ordonanta');
  assert.equal(v.follows.id, dec.id);
  const oug = [...g.db.prepare("SELECT * FROM acts WHERE kind = 'oug' LIMIT 1").all()][0];
  assert.equal(g.statusView({ ...law, status: 'urmeaza_ordonanta', status_source: 'decree', status_by: oug.id }), null);
  assert.equal(g.statusView({ ...law, status: 'urmeaza_ordonanta', status_source: 'ordinance', status_by: dec.id }), null);
});
