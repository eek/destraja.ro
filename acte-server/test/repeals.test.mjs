// Abrogările fără stare (contract v1.14): cu efect de la o zi care vine, căzute odată cu actul care abroga, ori legate de o condiție.
//   node --test acte-server/test/repeals.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Generation } from '../lib/data.mjs';
import * as R from '../lib/render.mjs';
import { actJson, relationsJson, textJson } from '../lib/api.mjs';
import { actFacts } from '../lib/og.mjs';
import { repealEnd } from '../lib/abrogari.mjs';
import { statusProblems } from '../lib/status.mjs';
import { buildFixture } from '../tools/build-fixture.mjs';
import { addRel, bySlug, synthAct } from './new-statuses.mjs';

const { ACT_HANDLERS } = await import('../../worker/mcp-acts.ts');
const TODAY = '2026-12-22';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acte-abrogari-'));
const OUG = { kind: 'oug', kind_label: 'Ordonanța de urgență a Guvernului' };
const LAW = 9900913;

const mutate = (ctx) => {
  const base = bySlug(ctx, 'lege-48-2026');
  const act = (id, number, more = {}) => synthAct(ctx, base, { id, number, year: 2020, title: `privind proba ${number}`, mo_date: '2020-02-03', has_text: 1, portal_id: id, ...more });
  const oug = (id, number, more = {}) => act(id, number, { ...OUG, slug: `oug-${number}-2020`, cite: `Ordonanța de urgență a Guvernului nr. ${number}/2020`, ...more });
  const text = (act_id, ...lines) => {
    const buf = Buffer.from(JSON.stringify({ v: 1, items: [{ k: 'u', u: { id: 'preambul', kind: 'preambul', label: 'Preambul', blocks: lines.map((t) => ({ t: 'p', text: t })) } }] }));
    const doc = crypto.createHash('sha256').update(buf).digest('hex');
    ctx.blobs.set(doc, { buf, kind: 'doc' });
    ctx.textRows.push({ ...ctx.textRows[0], id: 995000 + act_id - 9900000, act_id, portal_id: act_id, era: 0, origin: 'portal', completeness: null, doc, chars: buf.length });
  };
  const repeal = (by, to, more) => addRel(ctx, by, to, 'abroga', 'total', '2020-02-03', more);
  act(LAW, 913);
  // De la 1 ianuarie 2027: un act în vigoare și unul despre care nu știm.
  act(9900909, 909, { status: 'in_vigoare', status_source: 'amendments', status_by: LAW, status_from: '2020-02-03' });
  act(9900910, 910);
  for (const id of [9900909, 9900910]) repeal(LAW, id, { effective_on: '2027-01-01', effective_source: 'text' }), text(id, 'Textul legii.');
  // Legea nr. 31/1996: ordonanța care o abroga a fost respinsă.
  oug(9900914, 914, { status: 'respins', status_source: 'law', status_by: LAW, status_from: '2020-06-01' });
  act(9900911, 911);
  repeal(9900914, 9900911);
  addRel(ctx, LAW, 9900914, 'respinge', 'total', '2020-06-01');
  // OUG nr. 164/2000: respinsă și ea, după ordonanța care o abrogase.
  oug(9900915, 915);
  repeal(9900914, 9900915);
  addRel(ctx, LAW, 9900915, 'respinge', 'total', '2020-06-01');
  // Legea nr. 94/1992: ordonanța care o abroga a fost declarată neconstituțională; la a doua, Curtea a admis doar pentru o parte.
  for (const [n, ruling] of [[916, 'constată că Ordonanţa de urgență a Guvernului nr. 916/2020 privind proba 916, publicată în Monitorul Oficial al României, este neconstituţională.'], [917, 'Admite excepția și constată că Ordonanța de urgență a Guvernului nr. 917/2020 a fost legal adoptată; constată că poziția 8 din anexă este neconstituțională.']]) {
    oug(9900000 + n, n);
    act(9900000 + n + 10, n + 10);
    repeal(9900000 + n, 9900000 + n + 10);
    const decision = act(9900000 + n + 20, n + 20, { kind: 'decizie-ccr', kind_label: 'Decizia', slug: `decizie-ccr-${n + 20}-2020`, cite: `Decizia nr. ${n + 20}/2020` });
    text(decision.id, 'CURTEA, constată că a fost legal sesizată.', ruling);
    // Legătura citită în hotărâre (contract v1.14, sursa `ruling`): confirmată la una, la cealaltă doar „single”.
    addRel(ctx, decision.id, 9900000 + n, 'ccr_admite', null, '2020-07-01', { evidence_sources: '["ruling"]', confidence: n === 916 ? 'confirmed' : 'single' });
  }
  // Abrogări despre care datele spun de ce n-au (încă) efect, sau nu spun.
  for (const id of [9900912, 9900921, 9900922]) act(id, id - 9900000), repeal(LAW, id);
  // Abrogat, fără zi.
  act(9900920, 920, { status: 'abrogat', status_source: 'portal', status_by: LAW, status_from: null });
  repeal(LAW, 9900920);
  // OG nr. 19/2007: o lege o respinge, alta, din același Monitor, o abrogă de peste trei zile. OUG 929: numai abrogată; 930: abrogată și respinsă de aceeași lege.
  for (const n of [928, 929, 930]) oug(9900000 + n, n, { status: 'abrogat', status_source: 'portal', status_by: LAW, status_from: '2020-02-06' }), repeal(LAW, 9900000 + n, { effective_on: '2020-02-06', effective_source: 'text' });
  addRel(ctx, 9900920, 9900928, 'respinge', null, '2020-02-03');
  text(9900928, 'Textul ordonanței.');
  addRel(ctx, LAW, 9900930, 'respinge', null, '2020-02-03');
  // Un ordin comun care abrogă, trecut cu două numere: niciunul nu dă starea, amândouă își spun îndoiala.
  repeal(9900920, 9900912, { published_on: '2020-02-02' });
  // Legea nr. 94/1992: pe lângă abrogarea căzută, una semnalată ca greșită. Legea nr. 60/1881: una pe care sursele o au, dar neconfirmată.
  addRel(ctx, 9900920, 9900926, 'abroga', 'total', '2020-02-01', { confidence: 'contested' });
  act(9900923, 923);
  repeal(LAW, 9900923);
  addRel(ctx, 9900920, 9900923, 'abroga', 'total', '2020-03-01', { confidence: 'single' });
};
const fx = buildFixture({ outDir: path.join(tmp, 'fx'), generation: 59, synthetic: false, mutate });
const g = new Generation(fx.genDir, path.join(fx.dataDir, 'blobs')).open();
test.after(() => {
  g.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});
const why = { 'lege-921-2020': 'abia după ce se termină cadastrul în toată țara', 'lege-922-2020': ', dar a fost revocată prin HG nr. 798/1998' };
const evidence = g.evidence.bind(g);
g.evidence = (id) => {
  const to = g.byId(g.db.prepare('SELECT to_id FROM relations WHERE id = ?').get(id)?.to_id)?.slug;
  return why[to] ? [...evidence(id), { source: 'undone', label: why[to] }] : evidence(id);
};

const status = (slug, today = TODAY) => actJson(g, g.bySlug(slug), {}, today).act.status;
const page = (slug, today = TODAY) => String(R.actPage(R.FALLBACK_TEMPLATE, g, g.bySlug(slug), { today }));
const strip = (h) => h.replace(/<[^>]+>/g, '');
const line = (slug, today) => strip(/<p data-stare [^>]*>(.*?)<\/p>/.exec(page(slug, today))[1]);
const chip = (slug, today) => /<span class="inline-flex items-center gap-1\.5 rounded-full [^"]*">([^<]*)<\/span>/.exec(page(slug, today).split('</header>')[0])?.[1] ?? null;
const PORTAL = ' Verifică pe Portalul Legislativ.';
const ctx = {
  acts: async (p, query = {}) => {
    const [, slug, what] = /^\/api\/acte\/([^/]+)(?:\/(\w+))?$/.exec(p);
    const a = g.bySlug(slug);
    return JSON.parse(JSON.stringify(what === 'text' ? textJson(g, a, query, TODAY) : what === 'relatii' ? relationsJson(g, a, query) : actJson(g, a, query, TODAY)));
  },
};
const tool = (name, args) => ACT_HANDLERS.get(name)(ctx, args);

test('abrogarea cu efect de la o zi care vine: actul rămâne în vigoare până atunci, iar pagina, API-ul și imaginea spun ziua', () => {
  assert.equal(line('lege-909-2020'), 'În vigoare până la 1 ianuarie 2027, când va fi abrogată prin Legea nr. 913/2020.');
  assert.equal(chip('lege-909-2020'), 'În vigoare');
  assert.equal(line('lege-910-2020'), 'Va fi abrogată de la 1 ianuarie 2027 prin Legea nr. 913/2020.', 'fără o dovadă că e în vigoare, nu spunem că e');
  const st = status('lege-909-2020');
  assert.deepEqual([st.value, st.repealed_from.from, st.repealed_from.by.act_id, st.note], ['in_vigoare', '2027-01-01', 'lege-913-2020', line('lege-909-2020')]);
  for (const slug of ['lege-909-2020', 'lege-910-2020']) assert.equal(actFacts(g, g.bySlug(slug))[0], 'Abrogată de la 1 ianuarie 2027');
});

test('când ziua abrogării vine înaintea datelor noi, nimic nu mai spune „în vigoare”', () => {
  for (const day of ['2027-01-01', '2027-01-05']) {
    for (const slug of ['lege-909-2020', 'lege-910-2020']) assert.equal(line(slug, day), 'Abrogată de la 1 ianuarie 2027 prin Legea nr. 913/2020.');
    assert.equal(chip('lege-909-2020', day), null);
    assert.deepEqual([status('lege-909-2020', day).value, g.statusShown(g.bySlug('lege-909-2020'), day)], ['necunoscut', null]);
  }
  assert.equal(g.statusShown(g.bySlug('lege-909-2020'), '2026-12-31'), 'in_vigoare');
});

test('actul care abroga a căzut: pagina spune de ce, într-o propoziție', () => {
  assert.equal(line('lege-911-2020'), `Abrogarea prin OUG nr. 914/2020 nu mai are efect: Parlamentul a respins ordonanța prin Legea nr. 913/2020. Nu am confirmat că e în vigoare.${PORTAL}`);
  assert.equal(line('lege-926-2020'), `Abrogarea prin OUG nr. 916/2020 nu mai are efect: ordonanța a fost declarată neconstituțională prin Decizia nr. 936/2020. Nu am confirmat că e în vigoare.${PORTAL}`);
  assert.equal(line('oug-915-2020'), 'Respinsă de Parlament prin Legea nr. 913/2020.');
  assert.ok(!('repealed_from' in status('lege-911-2020')));
  assert.equal(chip('lege-911-2020'), null);
  assert.deepEqual(actFacts(g, g.bySlug('lege-911-2020')), []);
});

test('o decizie a Curții despre o parte din ordonanță nu trece drept „ordonanța e neconstituțională”', () => {
  assert.equal(line('lege-927-2020'), `OUG nr. 917/2020 spune că o abrogă, dar nu am confirmat că o abrogă cu totul și că abrogarea se aplică deja.${PORTAL}`);
});

test('abrogarea cu o condiție: motivul din date, iar fără el nu se trece sub tăcere; ziua necunoscută se spune', () => {
  assert.equal(line('lege-921-2020'), `Legea nr. 913/2020 o abrogă abia după ce se termină cadastrul în toată țara. Nu am confirmat că e în vigoare.${PORTAL}`);
  assert.equal(line('lege-922-2020'), `Legea nr. 913/2020 o abrogă, dar a fost revocată prin HG nr. 798/1998. Nu am confirmat că e în vigoare.${PORTAL}`);
  assert.equal(line('lege-912-2020'), `Legea nr. 913/2020 spune că o abrogă, dar nu am confirmat că o abrogă cu totul și că abrogarea se aplică deja.${PORTAL}`);
  assert.equal(line('lege-920-2020'), 'Abrogată prin Legea nr. 913/2020; nu știm din ce zi');
  assert.equal(chip('lege-920-2020'), 'Abrogată');
  for (const slug of ['lege-911-2020', 'lege-912-2020', 'lege-921-2020', 'lege-926-2020']) assert.ok(!/Nu am găsit o abrogare/.test(page(slug)), slug);
});

test('rândul din lista de legături nu contrazice antetul', () => {
  const row = (slug) => strip(page(slug)).match(/(?:Legea|Ordonanța de urgență a Guvernului) nr\. \d+\/2020 abrogă în întregime acest act[^<\n]{0,40}/)?.[0];
  assert.match(row('lege-911-2020'), /nr\. 914\/2020 abrogă în întregime acest act \(abrogarea nu mai are efect\)/);
  assert.match(row('lege-909-2020'), /nr\. 913\/2020 abrogă în întregime acest act, de la 1 ianuarie 2027/);
  assert.match(row('lege-920-2020'), /abrogă în întregime acest act(?!,| \()/);
  // Abrogările nesigure: rândul spune ce spune și antetul, nu „în întregime”.
  const all = (slug) => strip(page(slug));
  assert.match(all('lege-912-2020'), /nr\. 913\/2020 abrogă acest act, dar nu am confirmat că o abrogă cu totul și că abrogarea se aplică deja/);
  assert.match(all('lege-921-2020'), /nr\. 913\/2020 abrogă acest act abia după ce se termină cadastrul în toată țara/);
  assert.match(all('lege-922-2020'), /nr\. 913\/2020 abrogă acest act, dar a fost revocată prin HG nr\. 798\/1998/);
  assert.match(all('lege-912-2020'), /nr\. 920\/2020 abrogă acest act, dar nu am confirmat că o abrogă/, 'și a doua abrogare, nu doar cea mai nouă');
  for (const slug of ['lege-912-2020', 'lege-921-2020', 'lege-922-2020']) assert.ok(!/abrogă în întregime acest act/.test(all(slug)), slug);
});

test('o abrogare neconfirmată, dar posibilă, trece înaintea celei căzute; una semnalată ca greșită, nu', () => {
  assert.equal(line('lege-923-2020'), `Portalul Legislativ și copia publică a portalului o trec ca abrogată prin Legea nr. 920/2020, dar nu am confirmat încă.${PORTAL}`);
  assert.match(line('lege-926-2020'), /neconstituțională prin Decizia nr\. 936\/2020/);
});

test('MCP: relația de abrogare apare confirmată, așa că starea spune că abrogarea a căzut sau din ce zi vine', async () => {
  const fallen = (await tool('get_act', { id: 'lege-911-2020' })).act.status;
  assert.equal(fallen.value, 'necunoscut');
  assert.match(fallen.note, /^Abrogarea prin OUG nr\. 914\/2020 nu mai are efect: Parlamentul a respins ordonanța/);
  const ahead = (await tool('get_act', { id: 'lege-909-2020' })).act.status;
  assert.deepEqual([ahead.value, ahead.repealed_from.from, ahead.repealed_from.by.act_id], ['in_vigoare', '2027-01-01', 'lege-913-2020']);
  assert.match(JSON.stringify((await tool('get_act_text', { id: 'lege-909-2020' })).warnings), /În vigoare până la 1 ianuarie 2027, când va fi abrogată/);
});

test('legătura citită în hotărârea Curții are numele ei, pe pagină și în MCP', async () => {
  assert.match(strip(page('oug-917-2020')), /ce a hotărât Curtea, citit de noi în decizie/i);
  const { relations, items } = await tool('get_act_relations', { id: 'oug-916-2020', direction: 'in' });
  assert.match(JSON.stringify(relations ?? items), /"sources":\["ce a hotărât Curtea, citit de noi în decizie"\]/);
  assert.ok(!/\bruling\b/.test(strip(page('oug-916-2020')) + strip(page('oug-917-2020'))));
});

test('API și MCP: o abrogare totală și confirmată, dar fără efect, își spune starea lângă ea, din ambele sensuri', async () => {
  const notes = { 'lege-911-2020': /^Abrogarea prin OUG nr\. 914\/2020 nu mai are efect: Parlamentul a respins ordonanța/, 'lege-926-2020': /nu mai are efect: ordonanța a fost declarată neconstituțională/, 'lege-912-2020': /^Legea nr\. 913\/2020 spune că o abrogă, dar nu am confirmat/, 'lege-921-2020': /o abrogă abia după ce se termină cadastrul/, 'lege-909-2020': /^În vigoare până la 1 ianuarie 2027, când va fi abrogată/, 'oug-915-2020': /^OUG nr\. 915\/2020 a fost respinsă de Parlament prin Legea nr\. 913\/2020\.$/ };
  for (const [slug, note] of Object.entries(notes)) {
    const r = relationsJson(g, g.bySlug(slug), { dir: 'in' }).items.find((x) => x.effect === 'abroga' && x.confirmed);
    assert.deepEqual([r.scope, r.confidence], ['total', 'confirmed'], slug);
    assert.match(r.note, note, slug);
    const mcp = await tool('get_act_relations', { id: slug, direction: 'in' });
    assert.ok(JSON.stringify(mcp).includes(JSON.stringify(r.note).slice(1, -1)), `${slug} în MCP`);
    assert.ok(JSON.stringify(await tool('get_act', { id: slug })).includes(JSON.stringify(r.note).slice(1, -1)), `${slug} în get_act`);
  }
  // Dinspre actul care abrogă: tot cu nota ei. O abrogare care se aplică n-are niciuna.
  assert.match(relationsJson(g, g.bySlug('oug-914-2020'), { dir: 'out' }).items.find((x) => x.act?.act_id === 'lege-911-2020').note, notes['lege-911-2020']);
  assert.ok(!('note' in relationsJson(g, g.bySlug('lege-920-2020'), { dir: 'in' }).items.find((x) => x.effect === 'abroga')));
});

test('hotărârea Curții: „nu este neconstituțională” și „neconstituțională în ceea ce privește …” nu lovesc actul întreg; „în ansamblul ei”, da', () => {
  const orig = g.doc;
  const ruling = (text) => {
    g.doc = (h) => ({ items: [{ k: 'u', u: { id: 'preambul', blocks: [{ t: 'p', text }] } }] });
    try {
      return repealEnd(g, g.bySlug('lege-926-2020')).struck?.slug ?? null;
    } finally {
      g.doc = orig;
    }
  };
  const says = (end) => ruling(`Curtea constată că Ordonanța de urgență a Guvernului nr. 916/2020 privind proba ${end}`);
  assert.equal(says('este neconstituțională.'), 'decizie-ccr-936-2020');
  assert.equal(says('este neconstituțională în ansamblul ei.'), 'decizie-ccr-936-2020');
  assert.equal(says('nu este neconstituțională.'), null);
  assert.equal(says('este neconstituțională în ceea ce privește alin. (2).'), null);
});

test('o ordonanță abrogată de o lege și respinsă de alta, din aceeași zi: antetul, API-ul și MCP-ul le spun pe amândouă', async () => {
  const note = 'Parlamentul a și respins ordonanța, prin Legea nr. 920/2020.';
  const head = (slug) => strip(/<p data-stare[^>]*>.*?<\/p>/s.exec(page(slug))[0]).trim();
  assert.equal(head('oug-928-2020'), `Abrogată de la 6 februarie 2020 prin Legea nr. 913/2020. ${note}`);
  const { status } = actJson(g, g.bySlug('oug-928-2020'), {}, TODAY).act;
  assert.deepEqual([status.value, status.by.act_id, status.from, status.note], ['abrogat', 'lege-913-2020', '2020-02-06', note]);
  const mcp = await tool('get_act', { id: 'oug-928-2020' });
  assert.deepEqual([mcp.act.status.value, mcp.act.status.note], ['abrogat', note]);
  assert.ok((await tool('get_act_text', { id: 'oug-928-2020' })).warnings.includes(note));
  for (const slug of ['oug-929-2020', 'oug-930-2020']) {
    assert.equal(head(slug), 'Abrogată de la 6 februarie 2020 prin Legea nr. 913/2020', slug);
    assert.ok(!('note' in actJson(g, g.bySlug(slug), {}, TODAY).act.status), slug);
  }
});

test('poarta de la activare primește aceste acte', () => assert.deepEqual(statusProblems(g.db), []));
