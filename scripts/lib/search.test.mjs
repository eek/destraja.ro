// Căutarea de pe site (src/lib/search.ts): numerele de proiect din indexul static, ce rămâne când serverul de căutare nu
// răspunde, stadiul din fișa oficială și ordonanțele analizate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { billsByNumber, matchOrdinances, mergePress, searchSite, stageOf } = await import('../../src/lib/search.ts');

const index = {
  ids: { l1802026: 'plx-333-2026', l1802025: 'plx-88-2025', l5612021: 'plx-102-2022', plx5302026: 'plx-530-2026', plx5302025: 'plx-530-2025', l5302026: 'plx-664-2026', b5712026: 'b571-2026' },
  ambiguous: { b132026: ['plx-144-2026', 'plx-763-2026'] },
};
const bill = (slug, id, o = {}) => ({
  id, slug, page_chamber: slug.startsWith('b') ? 'senat' : 'camera', numbers: [id], title: `Titlul oficial ${id}`, plain_title: null, risk: null, in_debate: true,
  url: `https://destraja.ro/${slug.startsWith('b') ? 'legi' : 'camera'}/${slug}`, ...o,
});

test('numerele L ale Senatului și scrierile obișnuite duc la proiect', () => {
  const at = (q) => billsByNumber(q, index)?.slugs;
  assert.deepEqual(at('L 180/2026'), ['plx-333-2026']);
  assert.deepEqual(at('L180/2026'), ['plx-333-2026']);
  assert.deepEqual(at('L561/2021'), ['plx-102-2022']);
  assert.deepEqual(at('PL-x nr. 530/2026'), ['plx-530-2026']);
  assert.deepEqual(at('Pl‑x 530/2026'), ['plx-530-2026'], 'cratima care nu se rupe');
  assert.deepEqual(at('L180'), ['plx-333-2026', 'plx-88-2025'], 'fără an: toți anii, cel mai nou întâi');
  assert.deepEqual(at('plx 530'), ['plx-530-2026', 'plx-530-2025']);
  assert.deepEqual(at('B571'), ['b571-2026']);
  assert.deepEqual(at('B13/2026'), ['plx-144-2026', 'plx-763-2026'], 'numărul ambiguu le dă pe amândouă');
  assert.deepEqual(at('L999/2026'), [], 'un număr pe care nu-l avem, nu altceva');
  assert.deepEqual(billsByNumber('530/2026', index), { slugs: ['plx-664-2026', 'plx-530-2026'], bare: true });
  assert.equal(at('Legea 180/2026'), undefined, 'o lege nu e un număr de proiect');
  assert.equal(at('chirii pentru tineri'), undefined);
});

/** Înlocuiește fetch cu fișierele statice date; serverul de căutare primește `api`. */
async function withFetch(files, api, run) {
  const real = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url, init) => {
    asked.push(String(url));
    if (String(url).startsWith('https://cauta.')) return api(init);
    const body = files[url];
    return body ? Response.json(body) : new Response('', { status: 404 });
  };
  try {
    return { found: await run(new AbortController().signal), asked };
  } finally {
    globalThis.fetch = real;
  }
}
const files = {
  '/date/index-id.json': index,
  '/date/proiecte/plx-333-2026.json': bill('plx-333-2026', 'Pl-x 333/2026', { numbers: ['Pl-x 333/2026', 'L180/2026'] }),
  '/date/proiecte/plx-530-2026.json': bill('plx-530-2026', 'Pl-x 530/2026'),
  '/date/proiecte/plx-664-2026.json': bill('plx-664-2026', 'PL-x 664/2026'),
  '/date/proiecte.json': {
    bills: [
      bill('plx-10-2020', 'PL-x 10/2020', { title: 'Pensiile speciale ale magistraților' }),
      bill('b716-2026', 'B716/2026', { title: 'Propunere privind pensiile speciale' }),
      bill('plx-20-2026', 'PL-x 20/2026', { title: 'Pensii de urmaș', in_debate: false }),
    ],
  },
};
const down = () => new Response('', { status: 502 });

test('un număr exact arată doar proiectul lui, fără serverul de căutare', async () => {
  const { found, asked } = await withFetch(files, down, (s) => searchSite('L180/2026', s));
  assert.deepEqual(found.bills.map((b) => [b.slug, b.exact, b.url, b.numbers]), [['plx-333-2026', true, '/camera/plx-333-2026', ['L180/2026']]]);
  assert.equal(found.number, 'found');
  assert.equal(found.partial, false);
  assert.ok(!asked.some((u) => u.startsWith('https://cauta.')));
});

test('un număr necunoscut: spunem că nu există, nu arătăm altceva', async () => {
  const { found } = await withFetch(files, down, (s) => searchSite('L999/2026', s));
  assert.deepEqual([found.bills, found.number], [[], 'missing']);
});

test('„530/2026”: proiectele cu numărul acesta și cele care se referă la actul cu același număr', async () => {
  const hit = (slug, why) => ({ slug, id: slug, title: slug, official: '', url: '', source: 'camera', risk: null, score: null, exact: false, why, match: null });
  const api = () => Response.json({ results: [hit('plx-1-2026', { kind: 'law', label: 'actul nr. 530/2026' }), hit('plx-2-2026', null)], presa: [] });
  const { found } = await withFetch(files, api, (s) => searchSite('530/2026', s));
  assert.deepEqual(found.bills.map((b) => b.slug), ['plx-530-2026', 'plx-664-2026', 'plx-1-2026']);
});

test('serverul de căutare nu răspunde: proiectele cu cele mai multe cuvinte în titlu, marcate ca parțiale', async () => {
  const { found } = await withFetch(files, down, (s) => searchSite('pensii speciale', s));
  assert.deepEqual(found.bills.map((b) => b.slug), ['b716-2026', 'plx-10-2020']);
  assert.equal(found.partial, true);
  const none = await withFetch(files, down, (s) => searchSite('asdfgh qwerty', s));
  assert.deepEqual(none.found.bills, []);
  // „Legea 95/2006”: doar titlurile cu 95 și 2006, nu orice lege din 2006.
  const laws = { ...files, '/date/proiecte.json': { bills: [bill('plx-1-2026', 'PL-x 1/2026', { title: 'pentru modificarea Legii nr.95/2006' }), bill('plx-2-2026', 'PL-x 2/2026', { title: 'pentru modificarea Legii nr.51/2006' })] } };
  assert.deepEqual((await withFetch(laws, down, (s) => searchSite('Legea 95/2006', s))).found.bills.map((b) => b.slug), ['plx-1-2026']);
});

test('un server blocat e lăsat după 8 secunde', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const hang = (init) => new Promise((_, no) => init.signal.addEventListener('abort', () => no(new DOMException('', 'AbortError'))));
  const search = withFetch(files, hang, (s) => searchSite('pensii speciale', s));
  await new Promise((r) => setImmediate(r));
  t.mock.timers.tick(8000);
  assert.equal((await search).found.partial, true);
});

test('stadiul: din fișa oficială, iar o consultare încheiată de la build nu mai pare deschisă', () => {
  const site = { statuses: ['Pe ordinea de zi a plenului Camerei', 'În consultare publică la Senat', 'La comisiile Camerei'], bills: { 'plx-129-2025': [0, 1], 'b598-2026': [1, 1, '2026-11-27'], 'plx-9-2026': [2, 1, '2026-12-30'] }, ordinances: [] };
  assert.equal(stageOf(site, 'plx-129-2025', '2026-12-22').text, 'Pe ordinea de zi a plenului Camerei', 'nu „la Camera Deputaților: -”');
  assert.deepEqual(stageOf(site, 'b598-2026', '2026-11-27'), { text: 'În consultare publică la Senat până pe 27 noiembrie 2026', debate: true, open: true });
  assert.deepEqual(stageOf(site, 'b598-2026', '2026-12-13'), { text: 'Consultarea publică s-a încheiat pe 27 noiembrie 2026', debate: true, open: false });
  assert.equal(stageOf(site, 'plx-9-2026', '2026-12-22').text, 'La comisiile Camerei; consultare publică până pe 30 decembrie 2026');
  assert.equal(stageOf(site, 'necunoscut', '2026-12-22'), null);
});

test('ordonanțele analizate se găsesc după număr și după titlu', () => {
  const list = [
    { n: 53, year: 2026, id: 'OUG nr. 53/2026', url: '/ordonante/oug-53-2026', title: 'Bani pentru transportatori', official: 'Ordonanța de urgență privind ajutorul de stat', risk: 'yellow', score: 5, stage: null },
    { n: 40, year: 2026, id: 'OUG nr. 40/2026', url: '/ordonante/oug-40-2026', title: 'Prețul energiei', official: 'privind energia electrică', risk: 'green', score: 2, stage: null },
  ];
  const ids = (q) => matchOrdinances(list, q).hits.map((o) => o.n);
  for (const q of ['OUG 53/2026', 'OUG nr. 53/2026', 'ordonanța de urgență 53/2026', 'OUG 53 din 2026', 'oug 53']) assert.deepEqual(ids(q), [53], q);
  assert.deepEqual(ids('energie electrica'), [40]);
  assert.deepEqual(ids('OUG 53/2025'), []);
  assert.deepEqual(ids('ordonanta de urgenta'), [], 'cuvintele din orice titlu nu aleg nimic');
});

test('presa găsită de căutare: întâi articolele proiectului, fără reclame', () => {
  const press = { outlets: {}, bills: { 'b644-2026': { id: 'B644/2026', href: '/legi/b644-2026', articles: [['https://a.ro/dobanzi-la-ifn', 'Dobânzi', 'A', 'a.ro', '2026-12-01']] } } };
  const found = [
    { url: 'https://observatornews.ro/advertoriale/p-de-la-5000-la-25000-de-lei-674271.html', title: '(P) De la 5.000', domain: 'observatornews.ro', outlet: 'Observator', published: null },
    { url: 'https://www.a.ro/dobanzi-la-ifn/', title: 'Dobânzi', domain: 'a.ro', outlet: 'A', published: null },
  ];
  assert.deepEqual(mergePress(found, ['b644-2026'], press).map((a) => a.url), ['https://a.ro/dobanzi-la-ifn']);
});
