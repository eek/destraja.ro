// „Urmărește acest proiect” (src/lib/follow.ts, src/lib/follow-data.ts): id-urile pașilor oficiali, ce socotim schimbare
// de la ultima verificare, lista din localStorage, linkul de rezervă (/urmarite#p=…), evenimentul de calendar și
// fișierul /urmarite/stare.json făcut din datele din data/.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./ts-resolve.mjs', import.meta.url);
const f = await import('../../src/lib/follow.ts');
const { getFollowManifest } = await import('../../src/lib/follow-data.ts');

const TODAY = '2026-12-14';

// ─── Pașii oficiali ──────────────────────────────────────────────────────────────────────────────────────────────

test('stepType: felul pasului din începutul rândului, la fel cu sau fără diacritice', () => {
  const cases = [
    ['Înregistrat la Senat pentru dezbatere cu nr.b632', 'inregistrat'],
    ['înregistrat la Camera Deputatilor pentru dezbatere', 'inregistrat'],
    ['trimis pentru aviz la Consiliul Legislativ (termen: 16.12.2026)', 'cerere-aviz'],
    ['trimis pentru punct de vedere la Guvern', 'cerere-aviz'],
    ['primire aviz de la Consiliul Economic şi Social - cu nr. 7761/27.11.2026 (favorabil)', 'aviz'],
    ['primire aviz de la: Comisia pentru mediu și echilibru ecologic', 'aviz'],
    ['primire punct de vedere de la Guvern - cu nr.2353/12.03.2024 (negativ)', 'aviz'],
    ['trimis pentru raport la Comisia juridică, de numiri, disciplină, imunități și validări (TERMEN: 22/12/2026)', 'trimis-raport'],
    ['primire raport de respingere de la: Comisia pentru industrii și servicii', 'raport'],
    ['înscris pe ordinea de zi a plenului din 16 decembrie 2026', 'ordine-zi'],
    ['adoptat de Senat rezultat vot pentru= 82 contra=0 abțineri=1', 'vot'],
    ['respinsa de catre Camera Deputatilor', 'vot'],
    ['retragerea din lista de iniţiatori a domnului X', 'initiatori'],
    ['completarea listei de inițiatori', 'initiatori'],
    ['trimitere la Presedintele României pentru promulgare', 'promulgare'],
    ['ceva ce nu cunoaștem', 'alt'],
  ];
  for (const [action, type] of cases) assert.equal(f.stepType(action), type, action);
});

test('stepIds: ziua, felul și al câtelea pas de același fel din aceeași zi; nu textul, nu locul în fișă', () => {
  const steps = [
    { date: '2026-11-11', action: 'Înregistrat la Senat pentru dezbatere cu nr.b632' },
    { date: '2026-11-16', action: 'trimis pentru aviz la Consiliul Economic şi Social' },
    { date: '2026-11-16', action: 'trimis pentru aviz la Consiliul Legislativ (termen: 16.12.2026)' },
    { date: '2026-11-27', action: 'primire aviz de la Consiliul Economic şi Social - cu nr. 7761/27.11.2026 (favorabil)' },
  ];
  const ids = f.stepIds(steps, 's');
  assert.deepEqual(ids, ['s20261111-inregistrat-1', 's20261116-cerere-aviz-1', 's20261116-cerere-aviz-2', 's20261127-aviz-1']);
  // Fișa își schimbă formularea (eticheta PDF-ului lipită la coadă, cu sau fără sedilă): id-urile rămân.
  const reworded = steps.map((s) => ({ ...s, action: `${s.action.replace(/ş/g, 'ș')} avizul Consiliului` }));
  assert.deepEqual(f.stepIds(reworded, 's'), ids);
  // Un rând nou în altă zi, chiar mai sus în fișă, nu mută id-urile celorlalte.
  assert.deepEqual(f.stepIds([{ date: '2026-12-01', action: 'trimis pentru raport la Comisia juridică' }, ...steps], 's').slice(1), ids);
  // Aceeași zi pe fișa Camerei: altă sursă, alt id.
  assert.equal(f.stepIds([steps[0]], 'c')[0], 'c20261111-inregistrat-1');
  assert.equal(f.eventDate('c20261207-trimis-raport-3'), '2026-12-07');
});

// ─── Schimbările ─────────────────────────────────────────────────────────────────────────────────────────────────

const ev = (id, text = id) => ({ id, date: f.eventDate(id), text });
const entry = (over = {}) => ({
  id: 'B632/2026',
  url: '/legi/b632-2026',
  title: 'Camere de corp pentru inspectorii de mediu',
  risk: 'yellow',
  phase: 'committees',
  chamber: 'senat',
  status: 'La comisiile Senatului',
  deadlines: [{ type: 'committee_report', chamber: 'senat', date: '2026-12-22' }],
  events: [ev('s20261127-aviz-1'), ev('s20261116-cerere-aviz-2'), ev('s20261116-cerere-aviz-1')],
  n: 4,
  last: '2026-11-27',
  ...over,
});

test('detectChanges: nimic nou când starea e aceeași', () => {
  const now = entry();
  const c = f.detectChanges(f.snapshotOf(now, '2026-12-01'), now, TODAY);
  assert.equal(c.any, false);
  assert.deepEqual([c.stage, c.events, c.more, c.deadlines], [null, [], 0, []]);
});

test('detectChanges: faza sau camera schimbată; textul stadiului singur nu e o schimbare', () => {
  const seen = f.snapshotOf(entry(), '2026-12-01');
  assert.equal(f.detectChanges(seen, entry({ status: 'La comisiile Senatului (altă formulare)' }), TODAY).any, false);
  const c = f.detectChanges(seen, entry({ phase: 'plenary', status: 'Pe ordinea de zi a plenului Senatului' }), TODAY);
  assert.deepEqual(c.stage, { from: 'La comisiile Senatului', to: 'Pe ordinea de zi a plenului Senatului' });
  assert.ok(f.detectChanges(seen, entry({ chamber: 'camera', status: 'La comisiile Camerei' }), TODAY).stage);
});

test('detectChanges: pașii cu id nou; scorul, titlul și presa nu contează', () => {
  const seen = f.snapshotOf(entry(), '2026-12-01');
  const now = entry({
    risk: 'red',
    title: 'Alt titlu după o analiză refăcută',
    events: [ev('s20261210-raport-1', 'Raport favorabil'), ev('s20261127-aviz-1'), ev('s20261116-cerere-aviz-2'), ev('s20261116-cerere-aviz-1')],
    n: 5,
  });
  const c = f.detectChanges(seen, now, TODAY);
  assert.deepEqual(c.events.map((e) => e.text), ['Raport favorabil']);
  assert.equal(c.more, 0);
  assert.equal(f.detectChanges(seen, entry({ risk: 'red', title: 'Alt titlu' }), TODAY).any, false);
});

test('detectChanges: un pas vechi nu reapare ca nou când pașii noi îi împing pe cei văzuți afară din fereastră', () => {
  const all = Array.from({ length: 9 }, (_, i) => ev(`c202610${String(10 + i)}-aviz-1`)).reverse();
  const page = f.snapshotOf(entry({ events: all.slice(0, f.EVENTS_KEPT), n: all.length }), '2026-10-20');
  const newer = [ev('c20261205-raport-1'), ev('c20261201-aviz-1')];
  const now = entry({ events: [...newer, ...all].slice(0, f.EVENTS_KEPT), n: all.length + 2 });
  const c = f.detectChanges(page, now, TODAY);
  assert.deepEqual(c.events.map((e) => e.id), newer.map((e) => e.id));
  assert.equal(c.more, 0);
  // Cititorul a lipsit mult: pașii noi mai vechi decât fereastra se numără din totaluri.
  const far = f.detectChanges(page, entry({ events: newer, n: all.length + 9 }), TODAY);
  assert.equal(far.events.length, 2);
  assert.equal(far.more, 7);
});

test('detectChanges: un instantaneu din altă versiune nu compară pașii (id-uri altfel făcute), dar compară stadiul', () => {
  const seen = { ...f.snapshotOf(entry(), '2026-12-01'), v: 0, ids: ['vechi'] };
  const c = f.detectChanges(seen, entry({ phase: 'report', status: 'La Senat, cu raportul comisiei depus' }), TODAY);
  assert.deepEqual([c.events, c.more], [[], 0]);
  assert.ok(c.stage);
});

test('detectChanges: termene noi, mutate, înlocuite după ce au trecut; cele trecute nu mai apar', () => {
  const seen = f.snapshotOf(
    entry({
      deadlines: [
        { type: 'committee_report', chamber: 'senat', date: '2026-12-22' },
        { type: 'plenary_scheduled', chamber: 'camera', date: '2026-12-10' },
      ],
    }),
    '2026-12-01',
  );
  const now = entry({
    deadlines: [
      { type: 'committee_report', chamber: 'senat', date: '2027-01-12' },
      { type: 'plenary_scheduled', chamber: 'camera', date: '2026-12-16' },
      { type: 'amendments', chamber: 'camera', date: '2026-12-18' },
      { type: 'public_consultation', chamber: 'senat', date: '2026-12-13' },
    ],
  });
  const c = f.detectChanges(seen, now, TODAY);
  assert.deepEqual(
    c.deadlines.map((d) => [d.kind, d.deadline.type, d.deadline.date, d.from]),
    [
      ['new', 'plenary_scheduled', '2026-12-16', undefined],
      ['new', 'amendments', '2026-12-18', undefined],
      ['moved', 'committee_report', '2027-01-12', '2026-12-22'],
    ],
  );
  assert.deepEqual(f.upcoming(now.deadlines, TODAY).map((d) => d.date), ['2026-12-16', '2026-12-18', '2027-01-12']);
});

// ─── Fișierul stare.json ─────────────────────────────────────────────────────────────────────────────────────────

test('packManifest / unpackManifest: aceleași intrări, adresa implicită a Camerei lipsește', () => {
  const m = {
    v: 1,
    built_at: '2026-12-14T08:00:00.000Z',
    bills: {
      'b632-2026': entry(),
      'plx-10-2025': entry({ id: 'PL-x 10/2025', url: '/camera/plx-10-2025', risk: null, chamber: null, phase: 'law', status: 'Legea nr. 1/2026', deadlines: [], events: [], n: 12, last: null }),
    },
  };
  const packed = f.packManifest(m);
  assert.equal(packed.bills['plx-10-2025'].h, undefined);
  assert.equal(packed.bills['b632-2026'].h, '/legi/b632-2026');
  assert.equal(packed.stages.length, 2);
  assert.deepEqual(f.unpackManifest(JSON.parse(JSON.stringify(packed))), m);
});

test('stare.json din data/: proiectele cu pagină, sub 1 MB, pași recenți cu id-uri unice', async () => {
  const m = await getFollowManifest();
  const slugs = Object.keys(m.bills);
  assert.ok(slugs.length > 100);
  assert.ok(slugs.some((s) => m.bills[s].url.startsWith('/legi/')) && slugs.some((s) => m.bills[s].url.startsWith('/camera/')));
  const bytes = Buffer.byteLength(JSON.stringify(f.packManifest(m)));
  assert.ok(bytes < 1_000_000, `stare.json are ${bytes} octeți`);
  for (const [slug, b] of Object.entries(m.bills)) {
    assert.match(b.url, /^\/(legi|camera)\/[a-z0-9-]+$/, slug);
    assert.ok(b.events.length <= f.EVENTS_KEPT);
    assert.equal(new Set(b.events.map((e) => e.id)).size, b.events.length, slug);
    assert.ok(b.events.every((e, i) => i === 0 || e.date <= b.events[i - 1].date), slug);
    assert.ok(b.n >= b.events.length);
  }
});

// ─── Lista din localStorage și linkul de rezervă ────────────────────────────────────────────────────────────────

test('parseList: lista stricată sau străină nu strică pagina; dublurile și slug-urile greșite se lasă deoparte', () => {
  assert.deepEqual(f.parseList(null), f.EMPTY_LIST);
  assert.deepEqual(f.parseList('nu e json'), f.EMPTY_LIST);
  assert.deepEqual(f.parseList('{"items":42}'), f.EMPTY_LIST);
  const seen = f.snapshotOf(entry(), '2026-12-01');
  const raw = JSON.stringify({
    v: 1,
    items: [
      { slug: 'b632-2026', followedAt: '2026-12-01', seen },
      { slug: 'b632-2026', followedAt: '2026-12-02', seen: null },
      { slug: '../etc', followedAt: '2026-12-01', seen: null },
      { slug: 'plx-10-2025', followedAt: 'ieri', seen: { v: 1, at: 'x' } },
    ],
  });
  const list = f.parseList(raw);
  assert.deepEqual(list.items.map((i) => i.slug), ['b632-2026', 'plx-10-2025']);
  assert.deepEqual(list.items[0].seen, seen);
  assert.equal(list.items[1].seen, null);
  assert.equal(list.items[1].followedAt, '1970-01-01');
});

test('addFollow, removeFollow, markSeen: cel nou întâi, fără dubluri; doar proiectele cerute primesc instantaneu nou', () => {
  let list = f.addFollow(f.EMPTY_LIST, 'b632-2026', TODAY, null);
  list = f.addFollow(list, 'plx-10-2025', TODAY, null);
  assert.equal(f.addFollow(list, 'b632-2026', TODAY, null), list);
  assert.deepEqual(list.items.map((i) => i.slug), ['plx-10-2025', 'b632-2026']);
  const seen = f.snapshotOf(entry(), TODAY);
  list = f.markSeen(list, { 'b632-2026': seen });
  assert.deepEqual(list.items.map((i) => i.seen), [null, seen]);
  assert.deepEqual(f.removeFollow(list, 'plx-10-2025').items.map((i) => i.slug), ['b632-2026']);
});

test('linkul de rezervă: #p=slug,slug; importul adaugă doar ce lipsește și păstrează ce era', () => {
  assert.equal(f.listHash(['b632-2026', 'plx-10-2025']), '#p=b632-2026,plx-10-2025');
  assert.deepEqual(f.parseHash('#p=b632-2026,plx-10-2025'), ['b632-2026', 'plx-10-2025']);
  assert.deepEqual(f.parseHash('#p=B632-2026,%20plx-10-2025,,b632-2026,<script>,../x'), ['b632-2026', 'plx-10-2025']);
  assert.equal(f.parseHash('#proiecte'), null);
  assert.equal(f.parseHash(''), null);
  assert.deepEqual(f.parseHash('#p='), []);
  const seen = f.snapshotOf(entry(), '2026-12-01');
  const mine = { v: 1, items: [{ slug: 'b632-2026', followedAt: '2026-12-01', seen }] };
  const { list, added } = f.mergeSlugs(mine, ['plx-10-2025', 'b632-2026'], TODAY);
  assert.deepEqual(added, ['plx-10-2025']);
  assert.deepEqual(list.items, [mine.items[0], { slug: 'plx-10-2025', followedAt: TODAY, seen: null }]);
});

// ─── Calendarul ──────────────────────────────────────────────────────────────────────────────────────────────────

test('deadlineIcs: o zi întreagă, UID stabil pe proiect și fel de termen, text scăpat, rânduri de cel mult 75 de octeți', () => {
  const input = {
    slug: 'b660-2026',
    billId: 'B660/2026',
    title: 'Primăriile și instituțiile vor putea refuza sau taxa mai ușor cererile de informații publice; „Legea 544”, modificată',
    url: 'https://destraja.ro/legi/b660-2026',
    deadline: { type: 'public_consultation', chamber: 'senat', date: '2026-12-31' },
    stamp: new Date('2026-12-14T09:30:00Z'),
  };
  const { filename, text } = f.deadlineIcs(input);
  assert.equal(filename, 'b660-2026-consultare.ics');
  assert.ok(text.endsWith('\r\n'));
  const lines = text.split('\r\n').slice(0, -1);
  for (const l of lines) assert.ok(Buffer.byteLength(l) <= 75, l);
  const unfolded = text.replace(/\r\n /g, '');
  assert.match(unfolded, /\r\nUID:b660-2026-public_consultation-senat@destraja\.ro\r\n/);
  assert.match(unfolded, /\r\nDTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n/);
  assert.match(unfolded, /\r\nDTSTAMP:20261214T093000Z\r\n/);
  assert.match(unfolded, /\r\nSUMMARY:Ultima zi a consultării publice la Senat: B660\/2026\r\n/);
  assert.match(unfolded, /informații publice\\; „Legea 544”\\, modificată\\n/);
  assert.match(unfolded, /nu se actualizează singur/);
  // Alt build, aceeași zi mutată: același UID.
  const moved = f.deadlineIcs({ ...input, deadline: { ...input.deadline, date: '2027-01-08' }, stamp: new Date() });
  assert.match(moved.text.replace(/\r\n /g, ''), /UID:b660-2026-public_consultation-senat@destraja\.ro/);
});

test('ședința din plen e doar „pe ordinea de zi publicată”, niciodată „va fi dezbătut” sau „votat”', () => {
  const d = { type: 'plenary_scheduled', chamber: 'camera', date: '2026-12-16' };
  const t = f.deadlineText(d);
  const ics = f.deadlineIcs({ slug: 'plx-530-2026', billId: 'Pl-x 530/2026', title: 'Reforma ANI', url: 'https://destraja.ro/camera/plx-530-2026', deadline: d, stamp: new Date() }).text.replace(/\r\n /g, '');
  for (const s of [t.title, t.note, ics]) assert.doesNotMatch(s, /va fi|dezb[aă]tut|votat/i);
  assert.match(t.title, /ordinea de zi publicată/);
  assert.match(ics, /SUMMARY:Pl-x 530\/2026 e pe ordinea de zi publicată a plenului Camerei/);
});
