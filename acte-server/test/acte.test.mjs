// Testele serverului actelor: normalizare, citări, escapare, paginile cazurilor grele pe datele de test, API-ul,
// rutele HTTP, activarea generațiilor (respingeri) și transformarea șablonului.
//   node --test acte-server/test/

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { norm, numberNorm, isValidSlug } from '../lib/norm.mjs';
import { parseCitation, ftsQuery } from '../lib/cite.mjs';
import { html, richText, jsonForScript } from '../lib/html.mjs';
import { Generation } from '../lib/data.mjs';
import * as R from '../lib/render.mjs';
import { search, actJson, relationsJson, textJson, ApiError } from '../lib/api.mjs';
import { createActeServer } from '../lib/server.mjs';
import { buildFixture } from '../tools/build-fixture.mjs';
import { blobReader, runGolden } from '../lib/golden.mjs';
import { transformShell } from '../tools/template.mjs';
import { openText, withHeadings } from '../lib/textul.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acte-test-'));
const fx = buildFixture({ outDir: path.join(tmp, 'fx'), generation: 1 });
const g = new Generation(fx.genDir, path.join(fx.dataDir, 'blobs')).open();
const tpl = R.FALLBACK_TEMPLATE;
test.after(() => {
  g.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('norm() urmează contractul §3.2 (norm-cases.json)', () => {
  const cases = JSON.parse(fs.readFileSync(path.join(HERE, 'norm-cases.json'), 'utf8'));
  for (const c of cases.norm) assert.equal(norm(c.input), c.norm, JSON.stringify(c.input));
  for (const c of cases.number_norm) assert.equal(numberNorm(c.input), c.number_norm);
  assert.equal(norm('Şcoala ţării'), norm('Școala țării'));
});

test('sluguri: gramatica și cuvintele rezervate', () => {
  for (const s of ['lege-198-2023', 'cod-fiscal-2015', 'ordin-anaf-1802-2014', 'act-311910', 'constitutia-romaniei']) assert.ok(isValidSlug(s), s);
  for (const s of ['api', 'cauta', 'sitemap-1', 'Lege-1-2000', 'lege--1', 'codul-fiscal', '-a1', 'a'.repeat(121) + '1']) assert.ok(!isValidSlug(s), s);
});

test('citări', () => {
  assert.deepEqual(parseCitation('OUG 34/2024'), { kind: 'oug', number: '34', year: 2024 });
  assert.deepEqual(parseCitation('O.U.G. nr. 34 din 2024'), { kind: 'oug', number: '34', year: 2024 });
  assert.deepEqual(parseCitation('Legea 198/2023'), { kind: 'lege', number: '198', year: 2023 });
  assert.deepEqual(parseCitation('Legea 82 1991 2008'), { kind: 'lege', number: '82', year: 1991 }, 'doar ordinele comune au mai multe numere');
  assert.deepEqual(parseCitation('Ordinul 21.813/6.421/2.246/2022'), { kind: 'ordin', number: '21813', year: 2022 });
  assert.deepEqual(parseCitation('L198/2023'), { kind: 'lege', number: '198', year: 2023 });
  assert.deepEqual(parseCitation('HG nr. 1.234/2022'), { kind: 'hg', number: '1234', year: 2022 });
  assert.deepEqual(parseCitation('Hotărârea Guvernului nr. 1234 din 12 mai 2022'), { kind: 'hg', number: '1234', year: 2022 });
  assert.deepEqual(parseCitation('Decizia CCR 390/2021'), { kind: 'decizie-ccr', number: '390', year: 2021 });
  assert.deepEqual(parseCitation('Ordonanța Guvernului nr. 2/2001'), { kind: 'og', number: '2', year: 2001 });
  assert.deepEqual(parseCitation('https://legislatie.just.ro/Public/DetaliiDocument/71139'), { portalId: 71139 });
  assert.equal(parseCitation('codul fiscal'), null);
  assert.equal(parseCitation('permise de munca'), null);
});

test('interogarea FTS e construită termen cu termen', () => {
  assert.equal(ftsQuery('Legea privind permisele de muncă'), '"permisele"* "munca"*');
  assert.equal(ftsQuery('a OR b NEAR c'), '"or" "b" "near"* "c"');
  assert.equal(ftsQuery('"); DROP TABLE acts; --'), '"drop"* "table"* "acts"*');
  assert.equal(ftsQuery('pentru privind'), '"pentru"* "privind"*');
});

test('escapare: text, JSON-LD, exponenți', () => {
  assert.equal(String(html`<p>${'<script>"x"&'}</p>`), '<p>&lt;script&gt;&quot;x&quot;&amp;</p>');
  assert.equal(String(richText('art. 5^1 <b>')), 'art. 5<sup>1</sup> &lt;b&gt;');
  assert.ok(!String(jsonForScript({ a: '</script><!--' })).includes('</script>'));
});

test('cazurile grele se randează (fiecare act din datele de test)', () => {
  const acts = g.db.prepare("SELECT slug FROM acts WHERE flags IS NULL OR flags NOT LIKE '%fixture_stub%'").all();
  assert.ok(acts.length >= 30);
  for (const { slug } of acts) {
    const a = g.bySlug(slug);
    const page = R.actPage(tpl, g, a);
    assert.match(page, /<title>[^<]+<\/title>/, slug);
    // Legea care adoptă un cod are pagina canonică a codului: textul e acolo.
    assert.match(page, new RegExp(`<link rel="canonical" href="https://destraja.ro/acte/${g.codePair(a)?.code.slug ?? slug}">`), slug);
    assert.match(page, /<p data-stare [^>]*>[^<]*\S/, `${slug}: fiecare act are o frază de stare`);
    assert.match(page, /application\/ld\+json/, slug);
    assert.ok(page.includes('Copie informativă, după Portalul Legislativ'), slug);
    assert.ok(!/undefined|\[object Object\]|NaN/.test(page.replace(/<script type="application\/ld\+json">.*?<\/script>/s, '')), `${slug}: undefined/NaN în pagină`);
  }
});

test('pagini: abrogare, cod, text prea mare, ordin comun, noindex', () => {
  const l1 = R.actPage(tpl, g, g.bySlug('lege-1-2011'));
  assert.ok(l1.includes('Abrogată'), 'lege-1-2011 abrogată');
  assert.ok(l1.includes('Legea nr. 198/2023'));
  assert.ok(l1.includes('NotInForce'));
  const big = R.actPage(tpl, g, g.bySlug('lege-43-2026'));
  assert.ok(big.includes('prea mare ca să-l copiem'));
  assert.equal(g.resolve('codul-fiscal').act.slug, 'cod-fiscal-2015');
  assert.equal(g.resolve('ordin-cnsp-1-2026').act.slug, 'ordin-anap-12-2026');
  assert.equal(g.byPortalId(84137).slug, 'lege-95-2006');
  const rect = R.actPage(tpl, g, g.bySlug('act-311910'));
  assert.match(rect, /<meta name="robots" content="noindex, follow">/);
  assert.match(R.actPage(tpl, g, g.bySlug('lege-95-2006')), /<meta name="robots" content="noindex, follow">/, 'înainte de lansare, nimic indexat');
  R.configure({ launched: true });
  const law = R.actPage(tpl, g, g.bySlug('lege-95-2006'));
  R.configure({ launched: false });
  assert.match(law, /<meta name="robots" content="index, follow">/);
  // Starea necunoscută nu se afișează ca etichetă; fraza spune ce nu știm.
  assert.ok(!law.includes('Stare necunoscută'));
  assert.match(R.actPage(tpl, g, { ...g.bySlug('lege-95-2006'), status: 'necunoscut', status_source: null }), /Nu am găsit o abrogare, dar nici o confirmare că e în vigoare\. Verifică <a/);
});

test('fără încrederea pe relații: nicio stare, niciun contor, totul la „neconfirmate”', () => {
  const f = buildFixture({ outDir: path.join(tmp, 'noconf'), generation: 1, synthetic: false, confidence: false });
  const g0 = new Generation(f.genDir, path.join(f.dataDir, 'blobs')).open();
  try {
    assert.equal(g0.hasConfidence, false);
    const l1 = R.actPage(tpl, g0, g0.bySlug('lege-1-2011'));
    assert.ok(!l1.includes('Abrogat'), 'fără stare afirmată');
    assert.ok(l1.includes('Încă nu numărăm modificările'));
    assert.ok(l1.includes('Legături neconfirmate'));
    assert.ok(!/Modificat[ă]? de \d+/.test(l1));
    assert.ok(!l1.includes('NotInForce'));
    const j = actJson(g0, g0.bySlug('lege-1-2011'));
    assert.equal(j.act.status.value, 'necunoscut');
    assert.equal(j.stats, null);
    assert.equal(relationsJson(g0, g0.bySlug('lege-95-2006'), {}).items.every((r) => r.confirmed === false), true);
  } finally {
    g0.close();
  }
});

test('relațiile confirmate se numără, celelalte sunt separate; ținta ambiguă nu are legătură', () => {
  const law = R.actPage(tpl, g, g.bySlug('lege-95-2006'));
  assert.match(law, /Modificată de \d+ ori/);
  assert.ok(law.includes('Legături neconfirmate'));
  assert.ok(law.includes('listează o legătură de tip'));
  const st = g.confirmedStats(71139);
  assert.ok(st.changes >= 1 && st.unconfirmed >= 1);
  const amb = g.db.prepare('SELECT * FROM relations WHERE target_ambiguous = 1').get();
  assert.ok(amb);
  const out = relationsJson(g, g.bySlug('lege-95-2006'), { dir: 'out', limit: '100' });
  const a = out.items.find((x) => x.relation_id === amb.id);
  assert.equal(a.act, null);
  assert.equal(a.target_ambiguous, true);
  const page = R.changesPage(tpl, g, g.bySlug('lege-95-2006'), 1);
  assert.ok(page.includes(amb.to_cite));
});

test('lista contestată ascunde starea și scoate relația din contor', () => {
  const rel = g.db.prepare("SELECT id FROM relations WHERE to_id = 125150 AND effect = 'abroga' AND scope = 'total'").get();
  assert.equal(g.statusShown(g.bySlug('lege-1-2011')), 'abrogat');
  g.setContested({ relations: [rel.id], acts: [] });
  try {
    assert.equal(g.statusShown(g.bySlug('lege-1-2011')), null);
    assert.ok(R.actPage(tpl, g, g.bySlug('lege-1-2011')).includes('semnalată de un cititor'));
    g.setContested({ relations: [], acts: ['lege-95-2006'] });
    assert.ok(R.actPage(tpl, g, g.bySlug('lege-95-2006')).includes('Un cititor a semnalat o problemă'));
  } finally {
    g.setContested(null);
  }
});

test('ancorele alineatelor și literelor, ca id-urile din contract (§4.3)', () => {
  const blocks = [
    { t: 'p', text: 'Definiția microîntreprinderii' },
    { t: 'p', text: '(1) În sensul prezentului titlu:' },
    { t: 'p', text: 'a) Abrogată.' },
    { t: 'p', text: 'c) a realizat venituri;' },
    { t: 'p', text: '(la 25-02-2026, Litera c) a fost modificată)' },
    { t: 'p', text: '(1^1) Persoana juridică este legată dacă:' },
    { t: 'p', text: 'c) o a treia persoană;' },
    { t: 'note', text: '(2) o notă nu e alineat' },
    { t: 'p', text: '(2) Al doilea.' },
    { t: 'p', text: '(2) Repetat.' },
  ];
  assert.deepEqual(R.blockAnchors('art-47', blocks), [
    null,
    'art-47/alin-1',
    'art-47/alin-1/lit-a',
    'art-47/alin-1/lit-c',
    null,
    'art-47/alin-1^1',
    'art-47/alin-1^1/lit-c',
    null,
    'art-47/alin-2',
    null,
  ]);
  assert.deepEqual(R.blockAnchors('art-5', [{ t: 'p', text: 'a) fără alineat;' }]), ['art-5/lit-a']);
  // Legile numără și cu ș), ț): fiecare cu ancora ei, și când textul are litera cu sedilă.
  assert.deepEqual(R.blockAnchors('art-7', ['s) unu;', 'ș) doi;', 't) trei;', 'ţ) patru;', 'ț^1) cinci;'].map((text) => ({ t: 'p', text }))), ['art-7/lit-s', 'art-7/lit-ș', 'art-7/lit-t', 'art-7/lit-ț', 'art-7/lit-ț^1']);
  // Pe paginile actelor din datele de test, paragrafele „(1) …” ale articolelor au id-ul alineatului.
  const pages = g.db
    .prepare("SELECT slug FROM acts WHERE flags IS NULL OR flags NOT LIKE '%fixture_stub%'")
    .all()
    .map(({ slug }) => R.actPage(tpl, g, g.bySlug(slug)))
    .join('\n');
  assert.match(pages, /<p id="art-[0-9a-z^]+\/alin-1" class="mt-2 scroll-mt-24/);
});

test('textul lung se împarte în pagini și se randează repede', () => {
  const a = g.bySlug('cod-fiscal-2015');
  const cur = g.currentText(a, '2026-12-22');
  const t0 = performance.now();
  const p1 = R.actPage(tpl, g, a);
  const ms = performance.now() - t0;
  assert.ok(p1.includes('Articolul 1001'));
  assert.ok(p1.length > 200_000);
  assert.ok(ms < 1000, `actPage ${ms.toFixed(0)} ms`);
  const { pages, pageOf } = openText(g, cur.doc);
  assert.ok(pages.length >= 4);
  // Butoanele paginilor spun ce articole au, iar cuprinsul duce la pagina fiecărui articol.
  assert.match(p1, /href="\/acte\/cod-fiscal-2015\/text\?pagina=2"[^>]*>2<span[^>]*> · art\. \d+–\d+</);
  const later = pages[2].find((it) => it.k === 'u').id;
  assert.equal(pageOf.get(later), 3);
  assert.equal(R.findInCurrent(g, a, cur, later.replace('art-', 'art. ')).href, `/acte/cod-fiscal-2015/text?pagina=3#${later}`);
  assert.match(R.textPage(tpl, g, a, cur, 3), /<link rel="canonical" href="https:\/\/destraja\.ro\/acte\/cod-fiscal-2015\/text\?pagina=3">/);
  assert.equal(R.textPage(tpl, g, a, cur, pages.length + 1), null, 'o pagină care nu există');
});

test('API: căutare, act, unități, relații', () => {
  const s = search(g, { q: 'OUG 109/2024' });
  assert.equal(s.results[0].act_id, 'oug-109-2024');
  assert.equal(s.results[0].match, 'exact');
  assert.equal(search(g, { q: 'codul fiscal' }).results[0].act_id, 'cod-fiscal-2015');
  assert.ok(search(g, { q: 'permisele de muncă' }).results.some((r) => r.act_id === 'lege-203-1999'));
  assert.equal(search(g, { q: 'act adițional contract colectiv' }).results.length, 0, 'actele minore sunt ascunse');
  assert.ok(search(g, { q: 'act adițional contract colectiv', toate: '1' }).results.length > 0);
  const a = actJson(g, g.bySlug('lege-95-2006'), { unitati: 'art-1,art-2,art-99999' });
  assert.equal(a.act.act_id, 'lege-95-2006');
  assert.equal(a.text.units.length, 2);
  assert.deepEqual(a.text.missing, ['art-99999']);
  assert.ok(a.notice.startsWith('Copie informativă'));
  const r1 = relationsJson(g, g.bySlug('lege-95-2006'), { limit: '3' });
  assert.equal(r1.items.length, 3);
  const r2 = relationsJson(g, g.bySlug('lege-95-2006'), { limit: '3', cursor: r1.next_cursor });
  assert.ok(r2.items.length > 0);
  assert.ok(!r2.items.some((x) => r1.items.some((y) => y.relation_id === x.relation_id)), 'paginile nu se suprapun');
});

test('API pentru MCP: textul pe bucăți, cuprinsul, unitățile și formele', () => {
  const a = g.bySlug('lege-95-2006');
  const p1 = textJson(g, a, { max: '3000' });
  assert.equal(p1.available, true);
  assert.equal(p1.form.kind, 'published', 'fără formă consolidată cu text: forma publicată');
  assert.match(p1.label, /Forma publicată în Monitorul Oficial nr\. 372 din 28 aprilie 2006/);
  assert.ok(p1.units.length >= 1 && p1.next_unit);
  assert.ok(p1.units.every((u) => typeof u.text === 'string' && u.label && Array.isArray(u.path)));
  const p2 = textJson(g, a, { max: '3000', de_la: p1.next_unit });
  assert.equal(p2.units[0].id, p1.next_unit);
  assert.ok(!p2.units.some((u) => p1.units.some((x) => x.id === u.id)), 'paginile nu se suprapun');
  assert.equal(p2.position, p1.units.length + 1);
  let pages = 0;
  for (let cur = textJson(g, a, { max: '30000' }); cur.next_unit && pages < 200; cur = textJson(g, a, { max: '30000', de_la: cur.next_unit })) pages++;
  assert.ok(pages > 10 && pages < 200, `pagini: ${pages}`);
  const toc = textJson(g, a, { cuprins: '1' });
  assert.ok(toc.toc.some((x) => x.heading) && toc.toc.some((x) => x.id === 'art-1'));
  assert.equal(toc.units, undefined);
  assert.equal(toc.total_units, toc.toc.filter((x) => x.id).length);
  const one = textJson(g, a, { unitati: 'art-1,art-1/alin-9,art-99999' });
  assert.deepEqual(one.units.map((u) => u.id), ['art-1']);
  assert.deepEqual(one.missing, ['art-99999'], 'un alineat care nu e separat nu e „lipsă” cât timp articolul există');
  const within = textJson(g, a, { unitati: 'art-1/alin-9' });
  assert.deepEqual(within.units.map((u) => [u.id, u.within]), [['art-1', 'art-1/alin-9']]);
  assert.deepEqual(within.missing, []);
  assert.throws(() => textJson(g, a, { de_la: 'art-99999' }), (e) => e instanceof ApiError && e.status === 400);
  assert.throws(() => textJson(g, a, { forma: '2001-01-01' }), (e) => e instanceof ApiError && e.status === 404);
  assert.throws(() => textJson(g, a, { forma: 'altceva' }), (e) => e instanceof ApiError && e.status === 400);
  assert.equal(textJson(g, { ...a, text_policy: 'link_only' }, {}).available, false);
  const huge = textJson(g, g.bySlug('cod-fiscal-2015'), { max: '1000' });
  assert.ok(huge.units.length === 1 || huge.units.reduce((n, u) => n + u.text.length, 0) <= 1000 + 10);
  const j = actJson(g, a);
  assert.equal(j.versions_total, j.versions.length);
  assert.ok(j.versions.every((v) => 'form_id' in v && 'valid_from' in v && typeof v.has_text === 'boolean'));
  assert.deepEqual(j.texts.map((t) => t.era), [0]);
});

test('API pentru MCP: forma consolidată implicită, modificările de după ea și formele cerute', () => {
  const dir = path.join(tmp, 'fx-forms');
  const fx2 = buildFixture({
    outDir: dir,
    generation: 1,
    mutate: (ctx) => {
      const pub = ctx.textRows.find((t) => t.act_id === 71139);
      const vs = ctx.verRows.filter((v) => v.act_id === 71139).sort((x, y) => (x.valid_from < y.valid_from ? -1 : 1));
      Object.assign(vs[0], { doc: pub.doc, chars: pub.chars, valid_from: '2010-01-01' });
    },
  });
  const g2 = new Generation(fx2.genDir, path.join(fx2.dataDir, 'blobs')).open();
  try {
    const a = g2.bySlug('lege-95-2006');
    const cur = textJson(g2, a, { max: '2000' }, '2026-11-25');
    assert.equal(cur.form.kind, 'consolidated');
    assert.equal(cur.form.valid_from, '2010-01-01');
    assert.match(cur.label, /Formă consolidată informativă a Portalului Legislativ, aplicabilă de la 1 ianuarie 2010/);
    assert.ok(Array.isArray(cur.changes_after_form));
    for (const c of cur.changes_after_form) assert.ok(c.published_on > '2010-01-01');
    assert.equal(textJson(g2, a, { forma: 'publicata' }, '2026-11-25').form.kind, 'published');
    assert.equal(textJson(g2, a, { forma: '2015-06-01' }, '2026-11-25').form.valid_from, '2010-01-01');
    assert.equal(textJson(g2, a, {}, '2009-01-01').form.kind, 'published', 'înainte de prima formă: textul publicat');
    assert.equal(textJson(g2, a, {}, '2009-01-01').newer_form.valid_from, '2010-01-01');
    const v = g2.versions(a.id).find((x) => x.doc);
    assert.equal(textJson(g2, a, { forma: `v${v.form_id}` }).form.form_id, v.form_id);
  } finally {
    g2.close();
  }
});

test('API pentru MCP: relațiile filtrate după încredere, pe pagini', () => {
  const a = g.bySlug('lege-95-2006');
  for (const incredere of ['confirmat', 'neconfirmat']) {
    const r1 = relationsJson(g, a, { incredere, limit: '2' });
    assert.equal(r1.confidence_filter, incredere);
    assert.ok(r1.items.every((x) => x.confirmed === (incredere === 'confirmat')), incredere);
    if (r1.next_cursor) {
      const r2 = relationsJson(g, a, { incredere, limit: '2', cursor: r1.next_cursor });
      assert.ok(r2.items.every((x) => x.confirmed === (incredere === 'confirmat')));
      assert.ok(!r2.items.some((x) => r1.items.some((y) => y.relation_id === x.relation_id)));
    }
  }
  const all = relationsJson(g, a, { limit: '100' }).items.length;
  const split = relationsJson(g, a, { limit: '100', incredere: 'confirmat' }).items.length + relationsJson(g, a, { limit: '100', incredere: 'neconfirmat' }).items.length;
  assert.equal(split, all);
});

test('codurile de pe pagina de start: nume cu anul, starea doar când o știm, actul de adoptare, cele istorice separat', () => {
  const text = (r) => String(r.html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const fiscal = g.bySlug('cod-fiscal-2015');
  const cur = R.codeRow(g, fiscal);
  assert.equal(cur.name, 'Codul fiscal (2015)');
  assert.equal(cur.historic, false);
  // O ediție mai veche cu același nume: istorică, fără să spunem „abrogat” fără confirmare.
  const old = R.codeRow(g, { ...fiscal, id: -1, slug: 'cod-fiscal-2003', year: 2003, status: 'necunoscut', status_by: null, title: null, code_of: null, mo_part: 'I', mo_number: 927, mo_date: '2003-12-23' });
  assert.equal(old.historic, true);
  assert.match(text(old), /^Codul fiscal \(2003\) ediție mai veche Publicat în Monitorul Oficial/);
  assert.ok(String(old.html).includes('title="Există și ediția din 2015"'));
  // Un nume comun („Codul de etică”) la o instituție oarecare: nu e o ediție a codului țării.
  assert.equal(R.codeRow(g, { ...fiscal, id: -3, issuer_key: 'ms', year: 2003, status: 'necunoscut' }).historic, false);
  // Fără act de adoptare, titlu sau Monitor: emitentul și data.
  assert.match(text(R.codeRow(g, { ...fiscal, id: -4, year: 2015, title: null, code_of: null, mo_part: null, mo_number: null, mo_date: null })), /Parlamentul, 8 septembrie 2015$/);
  // „Abrogat” doar cu abrogarea confirmată, ca pe pagina actului.
  const orig = g.statusView;
  g.statusView = (a) => (a.code_name === 'Codul vechi' ? { value: 'abrogat' } : orig.call(g, a));
  const rep = R.codeRow(g, { ...fiscal, id: -2, code_name: 'Codul vechi', year: 1865, status: 'abrogat', status_from: '2012-05-30', status_by: fiscal.id, title: null, code_of: null });
  g.statusView = orig;
  assert.equal(rep.historic, true);
  assert.match(text(rep), /^Codul vechi \(1865\) abrogat în 2012/);
  assert.ok(String(rep.html).includes(`title="Abrogat de ${fiscal.cite}"`));
  // Necunoscut și fără ediție mai nouă: fără etichetă de stare.
  assert.ok(!/rounded-full/.test(String(R.codeRow(g, { ...fiscal, status: 'necunoscut' }).html)));
  const landing = R.landingPage(tpl, g);
  assert.ok(landing.includes('Codul fiscal (2015)'));
});

// ---- HTTP

function get(port, p, headers = {}) {
  return new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path: p, headers }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      })
      .on('error', reject);
  });
}

test('HTTP: rute, 301, 404, ETag/304, gzip, cache, limită pe IP', async () => {
  const rel = path.join(tmp, 'rel-launched');
  fs.mkdirSync(rel, { recursive: true });
  fs.writeFileSync(path.join(rel, 'manifest.json'), JSON.stringify({ id: 'test', launched: true }));
  const s = createActeServer({ dataDir: fx.dataDir, releaseDir: rel, pollMs: 100000, ratePerMin: 30, log: () => {} });
  await new Promise((r) => s.server.listen(0, '127.0.0.1', r));
  const port = s.server.address().port;
  try {
    assert.equal((await get(port, '/')).status, 200);
    const r = await get(port, '/codul-fiscal');
    assert.equal(r.status, 301);
    assert.equal(r.headers.location, '/acte/cod-fiscal-2015');
    assert.equal((await get(port, '/Lege-95-2006/')).headers.location, '/lege-95-2006');
    assert.equal((await get(port, '/p/306516')).headers.location, '/acte/ordin-anap-12-2026');
    assert.equal((await get(port, '/nu-exista-1')).status, 404);
    for (const p of ['/lege-95-2006/modificari?pagina=0', '/lege-95-2006/modificari?pagina=50', '/cod-fiscal-2015/text?pagina=99', '/lege-95-2006/text?articol=99999', '/lege-95-2006/republicat-3']) assert.equal((await get(port, p)).status, 404, p);
    // Textul de azi e la adresa actului; /text rămâne pentru paginile următoare și pentru „Mergi la articolul”.
    assert.deepEqual([(await get(port, '/lege-95-2006/text')).status, (await get(port, '/lege-95-2006/text')).headers.location], [301, '/acte/lege-95-2006']);
    assert.equal((await get(port, '/lege-95-2006/text?articol=2')).headers.location, '/acte/lege-95-2006#art-2');
    const decision = await get(port, '/decizie-ccr-1224-2008/text?articol=art-999');
    assert.deepEqual([decision.status, decision.headers.location], [302, '/acte/decizie-ccr-1224-2008'], 'o decizie nu are articole ale ei: adresa veche duce la ea');
    const lawOfCode = JSON.parse((await get(port, '/api/acte/cod-fiscal-2015')).body).act.code_of.act_id;
    assert.equal((await get(port, `/${lawOfCode}/text?articol=2`)).headers.location, '/acte/cod-fiscal-2015/text?articol=2', 'legea care adoptă codul duce la cod');
    const page = await get(port, '/lege-95-2006');
    assert.equal(page.status, 200);
    assert.ok(page.headers.etag);
    assert.match(page.headers['cache-control'], /stale-if-error/);
    assert.match(page.headers['content-security-policy'], /default-src 'self'/);
    assert.equal((await get(port, '/lege-95-2006', { 'If-None-Match': page.headers.etag })).status, 304);
    assert.equal((await get(port, '/lege-95-2006', { 'If-None-Match': `"altul", W/${page.headers.etag}` })).status, 304, 'slab și în listă');
    const gz = await get(port, '/lege-95-2006', { 'Accept-Encoding': 'gzip' });
    assert.equal(gz.headers['content-encoding'], 'gzip');
    assert.equal(zlib.gunzipSync(gz.body).toString(), page.body.toString());
    const noidx = await get(port, '/act-311910');
    assert.equal(noidx.headers['x-robots-tag'], 'noindex, follow');
    const api = JSON.parse((await get(port, '/api/acte/lege-95-2006')).body);
    assert.equal(api.generation, 1);
    assert.equal((await get(port, '/api/acte/nu-exista-1')).status, 404);
    const tx = JSON.parse((await get(port, '/api/acte/lege-95-2006/text?max=2000')).body);
    assert.ok(tx.units.length && tx.next_unit);
    const tx2 = JSON.parse((await get(port, `/api/acte/lege-95-2006/text?max=2000&de_la=${tx.next_unit}`)).body);
    assert.equal(tx2.units[0].id, tx.next_unit, 'de_la intră în cheia cache-ului');
    assert.equal((await get(port, '/api/acte/codul-fiscal/text?cuprins=1')).status, 200);
    assert.equal((await get(port, '/api/acte/lege-95-2006/text?de_la=art-0')).status, 400);
    assert.equal((await get(port, '/api/cauta?q=')).status, 400);
    assert.match((await get(port, '/robots.txt')).body.toString(), /Sitemap: https:\/\/destraja.ro\/acte\/sitemap.xml/);
    assert.match((await get(port, '/sitemap-1.xml')).body.toString(), /<loc>https:\/\/destraja.ro\/acte\/lege-95-2006<\/loc>/);
    assert.ok(!(await get(port, '/sitemap-1.xml')).body.toString().includes('act-311910'));
    assert.ok(!(await get(port, '/sitemap-1.xml')).body.toString().includes(`/${lawOfCode}<`), 'legea cu pagina canonică a codului nu e în sitemap');
    assert.equal((await get(port, '/date/site-export.ndjson.gz')).status, 200);
    assert.equal(page.headers['x-robots-tag'], undefined, 'lansat: fără noindex pe actele indexabile');
    // Limita pe IP privește doar randările noi; paginile din cache trec.
    let limited = 0;
    for (let i = 0; i < 40; i++) if ((await get(port, `/cauta?q=x${i}`, { 'CF-Connecting-IP': '203.0.113.9' })).status === 429) limited++;
    assert.ok(limited >= 5, `limitate: ${limited}`);
    assert.equal((await get(port, '/lege-95-2006', { 'CF-Connecting-IP': '203.0.113.9' })).status, 200, 'cache hit nelimitat');
  } finally {
    s.server.close();
    R.configure({ launched: false });
  }
});

test('HTTP: prefixul /acte (destraja.ro/acte, prin Worker) și cheia originii', async () => {
  const key = 'k'.repeat(64);
  const s = createActeServer({ dataDir: fx.dataDir, releaseDir: path.join(tmp, 'norel'), pollMs: 100000, log: () => {}, originKeys: [key], openHosts: ['acte.destraja.ro'] });
  await new Promise((r) => s.server.listen(0, '127.0.0.1', r));
  const port = s.server.address().port;
  const viaWorker = { Host: 'acte-origin.destraja.ro', 'CF-Connecting-IP': '198.51.100.1', 'X-Acte-Key': key };
  try {
    // Prin Cloudflare, fără cheie (sau cu una greșită): 404, marcat ca refuz, fără cache.
    for (const h of [{ Host: 'acte-origin.destraja.ro', 'CF-Connecting-IP': '198.51.100.1' }, { ...viaWorker, 'X-Acte-Key': 'x'.repeat(64) }, { Host: '127.0.0.1', 'CF-Connecting-IP': '198.51.100.1' }]) {
      const r = await get(port, '/acte/lege-95-2006', h);
      assert.equal(r.status, 404);
      assert.equal(r.headers['x-acte-denied'], '1');
      assert.equal(r.headers['cache-control'], 'no-store');
    }
    // Cu cheia: paginile cu prefix, legături și adresa canonică pe destraja.ro/acte.
    const page = await get(port, '/acte/lege-95-2006', viaWorker);
    assert.equal(page.status, 200);
    const body = page.body.toString();
    assert.ok(body.includes('<link rel="canonical" href="https://destraja.ro/acte/lege-95-2006">'));
    assert.ok(body.includes('href="/acte/lege-95-2006/modificari"') || body.includes('href="/acte/'), 'legături cu prefix');
    assert.ok(!/href="\/(?!acte\/|acte"|\/)[a-z]/.test(body), 'nicio legătură relativă fără prefix');
    assert.equal((await get(port, '/acte', viaWorker)).status, 200);
    assert.equal((await get(port, '/acte/', viaWorker)).headers.location, '/acte');
    assert.equal((await get(port, '/acte/codul-fiscal', viaWorker)).headers.location, '/acte/cod-fiscal-2015');
    assert.equal((await get(port, '/ACTE/Lege-95-2006', viaWorker)).headers.location, '/acte/lege-95-2006');
    assert.equal(JSON.parse((await get(port, '/acte/api/acte/lege-95-2006', viaWorker)).body).act.url, 'https://destraja.ro/acte/lege-95-2006');
    // ETag: aceeași pagină cu și fără prefix; W/ în față (Cloudflare) tot 304.
    assert.equal((await get(port, '/acte/lege-95-2006', { ...viaWorker, 'If-None-Match': `W/${page.headers.etag}` })).status, 304);
    // Gazda veche, deschisă cât durează mutarea: fără cheie, cu și fără prefix.
    const old = { Host: 'acte.destraja.ro', 'CF-Connecting-IP': '198.51.100.2' };
    assert.equal((await get(port, '/lege-95-2006', old)).status, 200);
    assert.equal((await get(port, '/acte/lege-95-2006', old)).status, 200);
    // Local (operatorul, probele versiunii): fără cheie.
    assert.equal((await get(port, '/api/sanatate')).status, 200);
    assert.equal((await get(port, '/acte/api/sanatate')).status, 200);
  } finally {
    s.server.close();
  }
});

test('HTTP: hotărârile Guvernului intră în sitemap doar din 2015 încoace', async () => {
  const fx2 = buildFixture({ outDir: path.join(tmp, 'hg'), generation: 1, synthetic: false });
  const db = new DatabaseSync(path.join(fx2.genDir, 'meta.sqlite'));
  db.exec("UPDATE acts SET kind = 'hg', act_date = '2014-12-30' WHERE slug = 'lege-203-1999'; UPDATE acts SET kind = 'hg', act_date = '2015-01-07' WHERE slug = 'lege-95-2006'");
  db.close();
  const rel = path.join(tmp, 'rel-hg');
  fs.mkdirSync(rel, { recursive: true });
  fs.writeFileSync(path.join(rel, 'manifest.json'), JSON.stringify({ id: 'test', launched: true }));
  const s = createActeServer({ dataDir: fx2.dataDir, releaseDir: rel, pollMs: 100000, ratePerMin: 30, log: () => {} });
  await new Promise((r) => s.server.listen(0, '127.0.0.1', r));
  try {
    const map = (await get(s.server.address().port, '/sitemap-1.xml')).body.toString();
    assert.ok(map.includes('/acte/lege-95-2006<'));
    assert.ok(!map.includes('/acte/lege-203-1999<'));
  } finally {
    s.close?.();
    s.server.close();
  }
});

test('HTTP: înainte de lansare, noindex peste tot și sitemap gol', async () => {
  const s = createActeServer({ dataDir: fx.dataDir, releaseDir: path.join(tmp, 'norel'), pollMs: 100000, log: () => {} });
  await new Promise((r) => s.server.listen(0, '127.0.0.1', r));
  const port = s.server.address().port;
  try {
    assert.equal((await get(port, '/lege-95-2006')).headers['x-robots-tag'], 'noindex, follow');
    assert.equal((await get(port, '/')).headers['x-robots-tag'], 'noindex, follow');
    assert.ok(!(await get(port, '/sitemap.xml')).body.toString().includes('<sitemap>'));
    assert.equal((await get(port, '/sitemap-1.xml')).status, 404);
  } finally {
    s.server.close();
  }
});

test('HTTP: generația se schimbă din mers; una stricată nu înlocuiește una bună', async () => {
  const dir = path.join(tmp, 'swap');
  const f1 = buildFixture({ outDir: dir, generation: 1, synthetic: false });
  const s = createActeServer({ dataDir: f1.dataDir, releaseDir: path.join(tmp, 'norel'), pollMs: 100000, log: () => {} });
  await new Promise((r) => s.server.listen(0, '127.0.0.1', r));
  const port = s.server.address().port;
  try {
    assert.equal(JSON.parse((await get(port, '/api/sanatate')).body).generation, 1);
    buildFixture({ outDir: dir, generation: 2, synthetic: false, dataDate: '2026-11-26' });
    s.poll();
    const h = JSON.parse((await get(port, '/api/sanatate')).body);
    assert.equal(h.generation, 2);
    assert.equal(h.data_date, '2026-11-26');
    // O generație cu meta.sqlite stricat: serverul rămâne pe 2 și raportează eroarea.
    fs.mkdirSync(path.join(f1.dataDir, 'gen-3'));
    fs.writeFileSync(path.join(f1.dataDir, 'gen-3', 'manifest.json'), JSON.stringify({ kind: 'acte-data', generation: 3, shards: [] }));
    fs.writeFileSync(path.join(f1.dataDir, 'gen-3', 'meta.sqlite'), 'nu e sqlite');
    fs.unlinkSync(path.join(f1.dataDir, 'current'));
    fs.symlinkSync('gen-3', path.join(f1.dataDir, 'current'));
    s.poll();
    const h3 = JSON.parse((await get(port, '/api/sanatate')).body);
    assert.equal(h3.generation, 2);
    assert.match(h3.pending_error, /gen-3/);
    assert.equal((await get(port, '/lege-95-2006')).status, 200);
  } finally {
    s.server.close();
  }
});

// ---- activarea generațiilor (vm/activate-data.mjs) pe un /srv/acte local

function stageRoot() {
  const root = fs.mkdtempSync(path.join(tmp, 'srv-'));
  for (const d of ['incoming/blobs', 'data/blobs', 'release']) fs.mkdirSync(path.join(root, d), { recursive: true });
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

test('activare: o generație bună trece; încărcarea incompletă, schema și numărătorile sunt respinse', () => {
  const root = stageRoot();
  const b1 = buildFixture({ outDir: path.join(tmp, 'b1'), generation: 1, synthetic: false });
  upload(root, b1);
  const ok = activate(root, 'activate', '1');
  assert.equal(ok.code, 0, JSON.stringify(ok));
  assert.equal(fs.readlinkSync(path.join(root, 'data', 'current')), 'gen-1');

  // Încărcare întreruptă: meta.sqlite trunchiat.
  const b2 = buildFixture({ outDir: path.join(tmp, 'b2'), generation: 2, synthetic: false });
  upload(root, b2);
  const meta = path.join(root, 'incoming', 'gen-2', 'meta.sqlite');
  fs.truncateSync(meta, Math.floor(fs.statSync(meta).size / 2));
  const cut = activate(root, 'activate', '2');
  assert.equal(cut.code, 1);
  assert.equal(cut.step, 'upload');
  assert.equal(fs.readlinkSync(path.join(root, 'data', 'current')), 'gen-1', 'generația activă rămâne');
  assert.ok(!fs.existsSync(path.join(root, 'incoming', 'gen-2')), 'încărcarea respinsă e ștearsă');

  // Fragment cu același nume și alt conținut.
  const b3 = buildFixture({ outDir: path.join(tmp, 'b3'), generation: 3, synthetic: false });
  upload(root, b3);
  b3.manifest.shards[0].seq = 1;
  fs.renameSync(path.join(root, 'incoming', 'blobs', '000003.sqlite'), path.join(root, 'incoming', 'blobs', '000001.sqlite'));
  fs.writeFileSync(path.join(root, 'incoming', 'gen-3', 'manifest.json'), JSON.stringify(b3.manifest));
  const imm = activate(root, 'activate', '3');
  assert.equal(imm.code, 1);
  assert.match(imm.error, /000001/);

  // Date proaste: o parte din acte lipsă (numărătoarea scade cu peste 2%).
  const b4 = buildFixture({
    outDir: path.join(tmp, 'b4'),
    generation: 4,
    synthetic: false,
    mutate: (ctx) => {
      const ids = [...ctx.acts.keys()].filter((id) => !ctx.acts.get(id).has_text).slice(0, 40);
      for (const id of ids) ctx.acts.delete(id);
    },
  });
  upload(root, b4);
  const shrink = activate(root, 'activate', '4');
  assert.equal(shrink.code, 1, JSON.stringify(shrink));
  assert.equal(shrink.step, 'counts');

  // Schema pe care versiunea activă n-o suportă.
  fs.mkdirSync(path.join(root, 'release', 'rel-x'));
  fs.writeFileSync(path.join(root, 'release', 'rel-x', 'manifest.json'), JSON.stringify({ data_schema: { min: 2, max: 2 } }));
  fs.symlinkSync('rel-x', path.join(root, 'release', 'current'));
  const b5 = buildFixture({ outDir: path.join(tmp, 'b5'), generation: 5, synthetic: false });
  upload(root, b5);
  const sch = activate(root, 'activate', '5');
  assert.equal(sch.code, 1);
  assert.equal(sch.step, 'schema');
  fs.unlinkSync(path.join(root, 'release', 'current'));

  // O generație mai veche decât cea activă.
  upload(root, b1);
  assert.equal(activate(root, 'activate', '1').step, 'upload');

  // Slug rezervat.
  const b6 = buildFixture({ outDir: path.join(tmp, 'b6'), generation: 6, synthetic: false, mutate: (ctx) => (ctx.acts.get(71139).slug = 'api') });
  upload(root, b6);
  const res = activate(root, 'activate', '6');
  assert.equal(res.step, 'content');

  // Creșterea e liberă (versiunile cresc cu crawl-ul), dar apare în răspuns; actele au plafon de 20%.
  const b8 = buildFixture({ outDir: path.join(tmp, 'b8'), generation: 8, synthetic: false, mutate: (ctx) => { for (let i = 0; i < 60; i++) ctx.acts.set(9000000 + i, { ...ctx.acts.get(71139), id: 9000000 + i, slug: `lege-${9000 + i}-2026`, portal_id: null }); } });
  upload(root, b8);
  const ceil = activate(root, 'activate', '8');
  assert.equal(ceil.step, 'counts');
  assert.match(ceil.error, /plafon/);

  // Și, la final, una bună: trece, iar cea veche rămâne ca anterioară.
  const b7 = buildFixture({ outDir: path.join(tmp, 'b7'), generation: 7, synthetic: false });
  upload(root, b7);
  const ok7 = activate(root, 'activate', '7');
  assert.equal(ok7.code, 0, JSON.stringify(ok7));
  assert.equal(ok7.changes.acts.pct, 0);
  const st = activate(root, 'status');
  assert.equal(st.live.generation, 7);
  assert.equal(st.previous.generation, 1);
  assert.deepEqual(fs.readdirSync(path.join(root, 'data')).filter((d) => d.startsWith('gen-')).sort(), ['gen-1', 'gen-7']);
  // Înapoi la generația anterioară, apoi nimic mai vechi de atât.
  const rb = activate(root, 'rollback');
  assert.equal(rb.code, 0, JSON.stringify(rb));
  assert.equal(fs.readlinkSync(path.join(root, 'data', 'current')), 'gen-1');
  assert.equal(activate(root, 'rollback').code, 1);
});

test('activare: un caz golden picat respinge generația și numește cazul', () => {
  const root = stageRoot();
  fs.mkdirSync(path.join(root, 'release', 'rel-g'));
  const golden = { cases: [
    { case: 'cod', checks: [{ alias: 'codul-fiscal', resolves_to: 'cod-fiscal-2015' }] },
    { case: 'ordin-comun', checks: [{ same_act: [306515, 306516] }] },
    { case: 'forma', checks: [{ portal_id: 84137, resolves_to: 'lege-95-2006', not_an_act: true }] },
    { case: 'aprobare', checks: [{ relation: { from: 'lege-3-2026', to: 'oug-109-2024', effect: 'aproba' }, exists: true }] },
    { case: 'indexare', checks: [{ rule: 'indexable_whitelist' }] },
    { case: 'fara-tabele', checks: [{ text: 'lege-3-2026', table_blocks: { max: 0 } }] },
  ] };
  fs.writeFileSync(path.join(root, 'release', 'rel-g', 'golden.json'), JSON.stringify(golden));
  fs.writeFileSync(path.join(root, 'release', 'rel-g', 'manifest.json'), JSON.stringify({ data_schema: { min: 1, max: 1 } }));
  fs.symlinkSync('rel-g', path.join(root, 'release', 'current'));
  const good = buildFixture({ outDir: path.join(tmp, 'g1'), generation: 1, synthetic: false });
  upload(root, good);
  const ok = activate(root, 'activate', '1');
  assert.equal(ok.code, 0, JSON.stringify(ok));
  assert.match(ok.golden, /6 cazuri/);
  const bad = buildFixture({ outDir: path.join(tmp, 'g2'), generation: 2, synthetic: false, mutate: (ctx) => { ctx.aliases.length = 0; } });
  upload(root, bad);
  const r = activate(root, 'activate', '2');
  assert.equal(r.code, 1);
  assert.equal(r.step, 'golden');
  assert.equal(r.case, 'cod');
  assert.equal(fs.readlinkSync(path.join(root, 'data', 'current')), 'gen-1');
});

test('activare: un blob stricat în fragment e prins', () => {
  const root = stageRoot();
  const b = buildFixture({ outDir: path.join(tmp, 'bb'), generation: 1, synthetic: false });
  upload(root, b);
  const shard = path.join(root, 'incoming', 'blobs', '000001.sqlite');
  const db = new DatabaseSync(shard);
  const row = db.prepare('SELECT hash FROM blob LIMIT 1').get();
  db.prepare('UPDATE blob SET z = ? WHERE hash = ?').run(zlib.deflateSync(Buffer.from('{"altceva":1}')), row.hash);
  db.close();
  // Manifestul e actualizat, ca să treacă verificarea sumelor și să ajungem la verificarea blob-urilor.
  const m = JSON.parse(fs.readFileSync(path.join(root, 'incoming', 'gen-1', 'manifest.json'), 'utf8'));
  const buf = fs.readFileSync(shard);
  m.shards[0].bytes = buf.length;
  m.shards[0].sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  fs.writeFileSync(path.join(root, 'incoming', 'gen-1', 'manifest.json'), JSON.stringify(m));
  const r = activate(root, 'activate', '1');
  assert.equal(r.code, 1);
  assert.equal(r.step, 'blobs');
});

test('șablonul: scripturile Next ies, rămân tema și antetul, legăturile duc pe destraja.ro', () => {
  const shell = `<!DOCTYPE html><html lang="ro"><head><meta charSet="utf-8"/><link rel="stylesheet" href="/_next/static/css/a1.css" data-precedence="next"/><link rel="preload" as="script" fetchPriority="low" href="/_next/static/chunks/webpack-1.js"/><title>ACTE_SHELL</title><meta name="description" content="x"/><meta name="robots" content="noindex, nofollow"/><meta property="og:title" content="y"/><script>(function(){try{var t=localStorage.getItem('lastraja-theme')}catch(e){}})();</script><script src="/_next/static/chunks/main.js" async=""></script></head><body><header class="sticky"><a href="/">x</a><a href="/senat">Senat</a><button type="button" data-top="true" aria-expanded="false" aria-controls="meniu-date">Date</button><div id="meniu-date"></div><button type="button" aria-label="Treci la tema întunecată" class="c"><span></span></button><button type="button" aria-expanded="false" aria-controls="meniu-mobil" aria-label="Deschide meniul"><svg class="lucide-menu"></svg></button></header><nav id="meniu-mobil" hidden=""></nav><main><div id="act-root"><!--ACT:MAIN--></div></main><div role="radiogroup" aria-label="Tema site-ului"><button type="button" role="radio" aria-checked="true" class="x">Automată</button></div><script>self.__next_f.push([1,"x"])</script></body></html>`;
  const { html: out, assets } = transformShell(shell);
  assert.deepEqual(assets, ['css/a1.css']);
  assert.ok(out.includes('href="/acte/_static/css/a1.css"'));
  assert.ok(out.includes('href="https://destraja.ro/senat"'));
  assert.ok(out.includes('href="https://destraja.ro/"'));
  assert.ok(!out.includes('ACTE_SHELL') && !out.includes('og:title') && !out.includes('__next_f') && !out.includes('main.js'));
  assert.ok(out.includes('data-acte-theme') && out.includes('data-acte-pref="system"'));
  assert.equal((out.match(/<script/g) || []).length, 2);
  assert.ok(out.includes('<header class="print:hidden sticky">'), 'la tipărire rămâne doar actul');
  assert.throws(() => transformShell(shell.replace('<!--ACT:MAIN-->', '')), /ACT:MAIN/);
  // Meniurile de pe desktop le deschide scriptul antetului, după data-top și panoul din aria-controls.
  assert.throws(() => transformShell(shell.replace('data-top="true"', '')), /meniurile antetului/);
  assert.throws(() => transformShell(shell.replace('id="meniu-date"', '')), /meniurile antetului/);
});

test('legea care doar adoptă un cod: actul arată corpul codului, iar textul cerut vine din cod, cu notă', () => {
  const fiscal = g.bySlug('cod-fiscal-2015');
  const law = g.byId(fiscal.code_of);
  assert.ok(law, 'legea de adoptare e în date');
  assert.equal(g.codeBodyOf(law.id).slug, 'cod-fiscal-2015');
  assert.equal(g.codeBodyOf(fiscal.id), null, 'codul însuși nu are alt corp');
  assert.equal(actJson(g, law).act.code_body.act_id, 'cod-fiscal-2015');
  assert.equal(actJson(g, fiscal).act.code_body, null);
  const own = textJson(g, fiscal, { unitati: 'art-1' });
  const viaLaw = textJson(g, law, { unitati: 'art-1' });
  assert.equal(viaLaw.act.act_id, 'cod-fiscal-2015');
  assert.equal(viaLaw.asked_for.act_id, law.slug);
  assert.match(viaLaw.text_note, /adoptă Codul fiscal; textul de mai jos e al codului/);
  assert.deepEqual(viaLaw.units.map((u) => u.id), own.units.map((u) => u.id));
  assert.equal(textJson(g, fiscal, { max: '3000' }).text_note, undefined, 'codul cerut direct: fără notă');
  assert.deepEqual(actJson(g, law).act.annexes, [], 'generația fără annex_of: fără anexe');
});

test('anexa publicată ca act separat (acts.annex_of, v1.7): legături în ambele sensuri, textul vine din anexă la un act-înveliș', () => {
  const fx2 = buildFixture({ outDir: path.join(tmp, 'annex'), generation: 1, synthetic: false });
  const file = path.join(fx2.genDir, 'meta.sqlite');
  const db = new DatabaseSync(file);
  const shell = db.prepare("SELECT id, slug FROM acts WHERE has_text = 0 AND code_of IS NULL AND is_code = 0 AND (flags IS NULL OR flags NOT LIKE '%fixture_stub%') ORDER BY id LIMIT 1").get();
  const shell2 = db.prepare("SELECT id, slug FROM acts WHERE has_text = 0 AND code_of IS NULL AND is_code = 0 AND id > ? AND (flags IS NULL OR flags NOT LIKE '%fixture_stub%') ORDER BY id LIMIT 1").get(shell.id);
  db.exec('ALTER TABLE acts ADD COLUMN annex_of INTEGER');
  db.prepare("UPDATE acts SET annex_of = ? WHERE slug = 'lege-95-2006'").run(shell.id);
  db.prepare("UPDATE acts SET annex_of = ? WHERE slug IN ('lege-203-1999', 'lege-265-2005')").run(shell2.id);
  db.close();
  const ga = new Generation(fx2.genDir, path.join(fx2.dataDir, 'blobs')).open();
  try {
    const hg = ga.bySlug(shell.slug);
    const annex = ga.bySlug('lege-95-2006');
    assert.equal(actJson(ga, annex).act.annex_of.act_id, shell.slug);
    assert.deepEqual(actJson(ga, hg).act.annexes.map((a) => a.act_id), ['lege-95-2006']);
    const t = textJson(ga, hg, { max: '3000' });
    assert.equal(t.act.act_id, 'lege-95-2006');
    assert.equal(t.asked_for.act_id, shell.slug);
    assert.match(t.text_note, /e publicată ca act separat; textul de mai jos e al anexei \(Legea nr\. 95\/2006\)/);
    assert.equal(textJson(ga, annex, { max: '3000' }).text_note, undefined, 'anexa cerută direct: fără notă');
    const many = textJson(ga, ga.bySlug(shell2.slug), { max: '3000' });
    assert.equal(many.act.act_id, shell2.slug, 'două anexe cu text: rămâne textul actului, cu lista');
    assert.equal(many.annexes.length, 2);
    assert.match(many.text_note, /Anexele la .+ sunt publicate ca acte separate: /);
    const page = R.actPage(tpl, ga, hg);
    assert.match(page, /Anexa e publicată ca act separat: <a [^>]*href="\/acte\/lege-95-2006"/);
    assert.match(R.actPage(tpl, ga, annex), /Anexă la <a /);
  } finally {
    ga.close?.();
  }
});

test('tabelele (contract §4.2, v1.8): celulele unite apar o dată, cu rowspan/colspan; fără span, grila întreagă', () => {
  const b = { t: 'table', head: 1, rows: [['Bunuri', '', 'Valoare'], ['Teren', 'intravilan', '100'], ['', 'extravilan', '50']], span: [[0, 0, 1, 2], [1, 0, 2, 1]] };
  const rows = R.tableRows(b);
  assert.deepEqual(rows.map((r) => r.map((c) => c.text)), [['Bunuri', 'Valoare'], ['Teren', 'intravilan', '100'], ['extravilan', '50']]);
  assert.equal(rows[0][0].cs, 2);
  assert.equal(rows[1][0].rs, 2);
  // span stricat sau 1×1: ignorat, celula rămâne a ei
  assert.deepEqual(R.tableRows({ rows: [['a', 'b']], span: [[0, 0, 1, 1], ['x'], [5, 5, 2, 2]] }).map((r) => r.length), [2]);
  // rowspan care trece de ultimul rând e tăiat la tabel
  assert.equal(R.tableRows({ rows: [['a'], ['']], span: [[0, 0, 9, 1]] })[0][0].rs, 2);
});

test('cuprinsul: fără capitole are articolele (legea de modificare I–XIII), cu eticheta elementului din v1.8', () => {
  const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  const items = [{ k: 'u', id: 'preambul' }, ...romans.map((r, i) => ({ k: 'u', id: `art-${i + 1}`, label: `Articolul ${r}` })), { k: 'u', id: 'formula' }];
  const out = String(R.toc(items));
  assert.match(out, /Cuprins \(7 articole\)/);
  assert.match(out, /href="#art-3">Articolul III</);
  assert.match(out, /Preambul/);
  // puține articole fără capitole: fără cuprins
  assert.equal(String(R.toc(items.slice(0, 4))), '');
  // cu capitole: capitolele și unitățile din afara articolelor, ca până acum
  const withH = withHeadings([{ k: 'h', level: 1, label: 'Capitolul I', title: 'Dispoziții generale' }, ...items]);
  const outH = String(R.toc(withH));
  assert.match(outH, /href="#capitolul-1">Capitolul I<\/a> · Dispoziții generale <span[^>]*>\(art\. I–VII\)/, 'capitolul duce la el și spune ce articole are');
  assert.doesNotMatch(outH, /Articolul III/);
  // multe articole fără capitole: pe rând, scurt
  const many = Array.from({ length: 30 }, (_, i) => ({ k: 'u', id: `art-${i + 1}` }));
  assert.match(String(R.toc(many)), />Art\. 30</);
});

test('cuprinsul pe telefon: multe anexe pe un rând de numere, capitolele multe strânse sub titlul lor', () => {
  const annexes = (n) => Array.from({ length: n }, (_, i) => ({ k: 'u', id: `anexa-${i + 1}`, label: `Anexa nr. ${i + 1}` }));
  const items = [{ k: 'u', id: 'art-1' }, ...annexes(81), { k: 'u', id: 'anexa-12^1', label: 'Anexa nr. 12^1' }];
  const out = String(R.toc(items));
  assert.match(out, /Cuprins \(1 articol, 82 de anexe\)/);
  assert.equal(out.split('Anexe:').length, 2, 'un singur rând');
  assert.match(out, /href="#anexa-81" title="Anexa nr\. 81">81<\/a>/);
  assert.match(out, />12<sup>1<\/sup><\/a>/);
  assert.match(String(R.toc([{ k: 'u', id: 'art-1' }, ...annexes(3)])), />Anexa nr\. 3<\/a>/, 'puține anexe: cu numele lor');
  assert.equal(String(R.toc([{ k: 'u', id: 'art-1' }, ...annexes(2)])), '');

  // Codul civil: cărți, titluri și capitole; pe pagină se văd întâi cărțile.
  const book = (b) => [{ k: 'h', level: 1, label: `Cartea ${b}`, title: 'Despre ceva' }, ...['I', 'II', 'III', 'IV'].flatMap((t) => [{ k: 'h', level: 2, label: `Titlul ${t}`, title: '' }, { k: 'h', level: 3, label: 'Capitolul I', title: '' }, { k: 'u', id: `art-${b}${t}` }])];
  const civil = String(R.toc(withHeadings([{ k: 'u', id: 'preambul' }, ...['I', 'II', 'III', 'IV', 'V'].flatMap(book), ...annexes(1), { k: 'u', id: 'formula' }])));
  assert.equal(civil.split('<li><details>').length, 6);
  assert.match(civil, /<\/ol><\/details><\/li><li class=""><a [^>]*href="#anexa-1">/, 'anexa și formula stau după cărți, nu sub ultima');
  assert.ok(!String(R.toc(withHeadings(book('I')))).includes('<li><details>'), 'un cuprins scurt rămâne întreg');
});

test('golden `act`: actul se găsește și la adresa veche, dar nu unul care lipsește', () => {
  const run = (act, expect) => runGolden(g.db, { cases: [{ case: 't', checks: [{ act, expect }] }] });
  // Generația 52 a dat OUG nr. 1/1993 adresa ei firească, iar cea dinainte a rămas ca trimitere: respinsă pe VM, trecută pe NAS.
  assert.deepEqual(run('codul-fiscal', { slug: 'cod-fiscal-2015' }), []);
  assert.match(run('codul-fiscal', { slug: 'altceva' })[0].error, /slug/);
  assert.match(run('lege-999-2026')[0].error, /actul lege-999-2026 lipsește/);
});

test('golden `text` (v1.8): tabelele din textul publicat, pe unități și coloane', () => {
  const real = blobReader(g.db, { blobsDir: path.join(fx.dataDir, 'blobs') });
  const doc = g.db.prepare("SELECT t.doc FROM texts t JOIN acts a ON a.id = t.act_id WHERE a.slug = 'lege-3-2026' AND t.era = 0").get().doc;
  const run = (tb, readBlob = real) => runGolden(g.db, { cases: [{ case: 't', checks: [{ text: 'lege-3-2026', table_blocks: tb }] }] }, readBlob);
  assert.deepEqual(run({ max: 0 }), []);
  assert.match(run({ min: 1 })[0].error, /0 tabele, aștept cel puțin 1/);
  // Același document, cu o anexă care are un tabel de 3 coloane și unul de 2.
  const withTables = (h) => {
    if (h !== doc) return real(h);
    const d = real(h);
    d.items = [...d.items, { k: 'u', id: 'anexa-1', u: { id: 'anexa-1', kind: 'anexa', label: 'Anexa nr. 1', blocks: [
      { t: 'table', head: 0, rows: [['A', 'B', 'C'], ['1', '2', '3']] },
      { t: 'table', head: 0, rows: [['x', 'y']] },
    ] } }];
    return d;
  };
  assert.deepEqual(run({ min: 1, unit: 'anexa', min_cols: 3 }, withTables), []);
  assert.match(run({ min: 2, unit: 'anexa', min_cols: 3 }, withTables)[0].error, /1 tabele în anexa\* cu cel puțin 3 coloane/);
  assert.match(run({ max: 0, unit: 'art-' }, withTables).length ? 'x' : 'ok', /ok/);
  assert.match(runGolden(g.db, { cases: [{ case: 't', checks: [{ text: 'lege-3-2026', table_blocks: { max: 0 } }] }] })[0].error, /cere fragmentele/);
});

test('blocul „missing” (v1.8): imaginile duc la Portalul Legislativ, doar pe https și pe gazde cunoscute', () => {
  const out = String(R.renderBlocks([{ t: 'missing', what: 'imagine', text: '2 imagini în Anexa nr. 3', links: ['https://legislatie.just.ro/ImaginiDinActe/1_H1.jpg', 'javascript:alert(1)', 'https://legislatie.just.ro/ImaginiDinActe/1_H2.jpg'] }]));
  assert.match(out, /2 imagini în Anexa nr\. 3/);
  assert.match(out, /href="https:\/\/legislatie\.just\.ro\/ImaginiDinActe\/1_H2\.jpg"[^>]*>imaginea 2</);
  assert.doesNotMatch(out, /javascript/);
});
