import test from 'node:test';
import assert from 'node:assert/strict';
import { entryDay, repealClauses, termDay, createDates, readRegister } from './vigoare.mjs';
import { createBlameTracer } from './redirect.mjs';
import { buildActIndex } from './resolver.mjs';
import { parseDocument, checkUnitPath } from './doc.mjs';
import { openStore } from './store.mjs';
import { TEST_ACTE_DIR } from './paths.mjs';

const l = (art, ...texts) => texts.map((text) => ({ art, text }));
/** Ziua abrogării, din text: articolul care abrogă și intrarea în vigoare a legii. */
const repealDay = (lines, target, law) => {
  const [clause, ...more] = repealClauses(lines, target);
  if (!clause || more.length || clause.when === 'alta') return null;
  return clause.when === 'intrare' ? entryDay(lines, { ...law, art: clause.art }) : clause.when;
};

test('termenele scrise în lege: zile, luni, o zi anume, publicarea', () => {
  assert.equal(termDay('Prezenta lege intră în vigoare la 3 luni de la data publicării în Monitorul Oficial.', '2024-07-08'), '2024-10-08');
  assert.equal(termDay('Prezenta hotărâre intră în vigoare la 10 zile de la data publicării.', '2017-06-23'), '2017-07-03');
  assert.equal(termDay('Prezentul cod intră în vigoare la data de 1 ianuarie 2016.', '2015-07-23'), '2016-01-01');
  assert.equal(termDay('intră în vigoare la data publicării în Monitorul Oficial', '2024-06-29'), '2024-06-29');
  assert.equal(termDay('intră în vigoare la o lună de la data publicării', '2024-01-31'), '2024-02-29');
  assert.equal(termDay('intră în vigoare în ziua alegerilor', '2024-01-31'), null);
});

test('fără termen în text: legea la trei zile de la publicare, ordonanța de urgență în aceeași zi', () => {
  assert.equal(entryDay([], { kind: 'lege', published: '2025-01-09' }), '2025-01-12');
  assert.equal(entryDay([], { kind: 'oug', published: '2024-08-29' }), '2024-08-29');
  assert.equal(entryDay([], { kind: 'lege', published: '2025-01-09', portal: '2025-02-01' }), null, 'portalul spune altceva: nu știm');
});

test('ziua abrogării nu e ziua în care a apărut legea care abrogă (Legea nr. 214/2024)', () => {
  const lines = [
    ...l('art-34', '(1) Prezenta lege intră în vigoare la 3 luni de la data publicării în Monitorul Oficial al României, Partea I.'),
    ...l('art-35', '(1) La data intrării în vigoare a prezentei legi se abrogă:', 'a) Legea nr. 455/2001 privind semnătura electronică, republicată; ...'),
  ];
  assert.equal(repealDay(lines, { number: '455', year: 2001 }, { kind: 'lege', published: '2024-07-08' }), '2024-10-08');
  assert.deepEqual(repealClauses(lines, { number: '45', year: 2001 }), [], 'alt număr');
});

test('o excepție care atinge articolul cu abrogarea: nicio zi (Legea nr. 196/2016, art. 96 și 97)', () => {
  const entry = 'Prezenta lege se aplică de la 1 aprilie 2023, cu excepția art. 94 și 96, care se aplică de la 1 ianuarie 2024.';
  const lines = [...l('art-96', 'La data intrării în vigoare a prezentei legi se abrogă:', 'b) Legea nr. 277/2010 privind alocația pentru susținerea familiei; ...'), ...l('art-97', entry)];
  assert.equal(repealDay(lines, { number: '277', year: 2010 }, { kind: 'lege', published: '2016-11-03' }), null);
  assert.equal(entryDay(l('art-97', entry.replace('94 și 96', '90-97')), { kind: 'lege', published: '2016-11-03', art: 'art-96' }), null, 'un interval');
  assert.equal(entryDay(l('art-97', entry), { kind: 'lege', published: '2016-11-03', art: 'art-12' }), '2023-04-01', 'celelalte articole');
});

test('abrogarea legată de altă lege: nicio zi (Legea nr. 71/2011, „la data intrării în vigoare a Codului civil”)', () => {
  const lines = l('art-230', 'La data intrării în vigoare a Codului civil se abrogă:', 's) art. 21-33 din Legea locuinței nr. 114/1996, republicată; ...');
  assert.deepEqual(repealClauses(lines, { number: '114', year: 1996 }), [{ art: 'art-230', when: 'alta' }]);
});

test('ziua scrisă chiar în articolul care abrogă (Legea nr. 360/2023, art. 168)', () => {
  const lines = l('art-168', '(2) Legea nr. 127/2019 privind sistemul public de pensii se abrogă la data de 1 ianuarie 2024.');
  assert.equal(repealDay(lines, { number: '127', year: 2019 }, { kind: 'lege', published: '2023-12-04' }), '2024-01-01');
});

test('registrul: fiecare zi are legea și fraza ei, iar ziua aplicării nu e înaintea apariției', () => {
  for (const [key, r] of readRegister()) {
    assert.match(key, /^[a-z0-9-]+(#(art|anexa)-.+)?$/, key);
    assert.ok(r.by && r.where && r.quote, `${key}: fără sursă`);
    assert.match(r.published, /^\d{4}-\d{2}-\d{2}$/, key);
    assert.ok(r.on === null || r.on >= r.published, `${key}: se aplică înainte să apară`);
  }
});

const withStore = (fn) => {
  const store = openStore(TEST_ACTE_DIR);
  try {
    fn(store, buildActIndex(store.meta));
  } finally {
    store.close();
  }
};

test('fără registru, o abrogare amânată rămâne fără zi, nu cu ziua ultimei forme', () =>
  withStore((store, idx) => {
    const dates = createDates(store, idx, { register: new Map() });
    const of = (slug) => dates.repealOf(idx.bySlug.get(slug));
    assert.equal(of('lege-277-2010').on, null);
    assert.equal(of('lege-277-2010').from, '2016-11-03');
    assert.equal(of('lege-455-2001').on, '2024-10-08');
    assert.equal(of('lege-46-2008').on, '2025-01-12');
  }));

test('o abrogare parțială nu scoate tot articolul (OUG nr. 60/2022, art. 6 alin. (6) lit. a)', () =>
  withStore((store, idx) => {
    const act = idx.bySlug.get('oug-60-2022');
    const { traceUnitBreak } = createBlameTracer(store, idx, { dates: createDates(store, idx, { register: new Map() }) });
    const last = store.meta.prepare('SELECT doc FROM versions WHERE act_id = ? AND doc IS NOT NULL ORDER BY seq DESC LIMIT 1').get(act.id);
    const doc = store.blob(last.doc);
    const now = checkUnitPath(parseDocument(doc, store.units(doc)), 'art-6/alin-6/lit-a');
    const b = traceUnitBreak(act, 'art-6/alin-6/lit-a', now);
    // OUG nr. 138/2022 a abrogat doar alin. (8).
    assert.deepEqual([b.broken_by_slug, b.broken_on], ['oug-91-2024', '2024-06-29']);
  }));

test('un număr rămas liber și ocupat din nou: ziua ultimei ocupări (Codul muncii, art. 56 alin. (1) lit. k)', () =>
  withStore((store, idx) => {
    const { traceUnitAdded } = createBlameTracer(store, idx, { dates: createDates(store, idx, { register: new Map() }) });
    assert.equal(traceUnitAdded(idx.bySlug.get('cod-muncii-2003'), 'art-56/alin-1/lit-k').on, '2026-04-27');
  }));

test('„scrisă după abrogare” cere o zi sigură și un act scris după ea (art. 118^1 din Codul muncii)', () =>
  withStore((store, idx) => {
    const { checkInsertedAfterBreak, traceActBreak } = createBlameTracer(store, idx);
    const target = idx.bySlug.get('lege-277-2010');
    const source = { sourceAct: idx.bySlug.get('lege-61-1991'), sourceUnitId: 'art-1', sourceUnitNotes: [], targetAct: target, unitPath: 'art-3' };
    assert.equal(checkInsertedAfterBreak({ ...source, brokenOn: null }).inserted_after_break, false);
    // Codul muncii a primit trimiterea pe 24 iulie 2023, cu cinci luni înainte de abrogare.
    assert.ok(traceActBreak(target).broken_on > '2023-07-24');
  }));

test('ziua abrogării nu vine dintr-o notă a portalului și nici dintr-un act cu un paragraf lipit de o notă', () => {
  const day = (...extra) => {
    const law = { id: 1, slug: 'lege-1-2026', kind: 'lege', number_norm: '1', year: 2026, mo_date: '2026-03-02', in_force_from: null };
    const old = { id: 2, slug: 'lege-9-2000', kind: 'lege', number_norm: '9', year: 2000 };
    const acts = new Map([law, old].map((a) => [a.id, a]));
    const blocks = [{ t: 'p', text: 'La data intrării în vigoare a prezentei legi se abrogă Legea nr. 9/2000.' }, ...extra];
    const store = { meta: { prepare: () => ({ all: () => [{ from_id: 1, published_on: '2026-03-02' }], get: () => null }) }, latestDoc: () => ({ doc: {} }), units: () => [{ id: 'art-3', unit: { blocks } }] };
    const index = { codeBodyByWrapper: new Map(), wrapperByCodeBody: new Map(), bySlug: new Map(), byId: acts, textTargetOf: (a) => a, adoptingActOf: () => null, isSameAct: (a, b) => a.id === b.id, effectiveStatusOf: (a) => (a.id === 2 ? { status: 'abrogat', by: 1, from: '2026-03-02' } : null) };
    return createDates(store, index, { register: new Map() }).repealOf(old).on;
  };
  assert.equal(day(), '2026-03-05');
  // Nota citează altă lege, cu alt termen: nu e al legii noastre.
  const entry = 'Prezenta lege intră în vigoare la 1 ianuarie 2027.';
  assert.equal(day({ t: 'note', text: entry }), '2026-03-05');
  assert.equal(day({ t: 'p', text: entry }), '2027-01-01');
  assert.equal(day({ t: 'p', glued: true, text: `Notă ... ${entry}` }), null);
});

// Fraza art. 12 alin. (1) din OUG nr. 4/2026, întocmai.
const OUG4 = '(1) La 30 de zile de la data intrării în vigoare a prezentei ordonanțe de urgență, Legea nr. 34/2017 privind instalarea infrastructurii pentru combustibili alternativi, publicată în Monitorul Oficial al României, Partea I, nr. 214 din 29 martie 2017, cu modificările și completările ulterioare, se abrogă.';

test('termenul scris în clauza abrogării: numărat de la intrarea în vigoare, o zi anume, o ultimă zi', () => {
  assert.deepEqual(repealClauses(l('art-12', OUG4), { number: '34', year: 2017 }), [{ art: 'art-12', when: 'intrare', after: { n: 30, unit: 'zi' } }]);
  const when = (text, number = '9', year = 2000) => repealClauses(l('art-3', ...[text].flat()), { number, year }).map((c) => (c.after ? `${c.when}+${c.after.n} ${c.after.unit}` : c.when));
  // OUG nr. 75/2005, art. 39; luni, cu termenul la sfârșit; capul unei liste.
  assert.deepEqual(when('La 3 luni de la intrarea în vigoare a prezentei ordonanțe de urgență, se abrogă Legea nr. 9/2000 privind ceva.'), ['intrare+3 luna']);
  assert.deepEqual(when('Legea nr. 9/2000 privind ceva se abrogă la 60 de zile de la data intrării în vigoare a prezentei legi.'), ['intrare+60 zi']);
  assert.deepEqual(when(['La 6 luni de la data intrării în vigoare a prezentei legi se abrogă:', 'a) Legea nr. 9/2000 privind ceva;']), ['intrare+6 luna']);
  assert.deepEqual(when('Pe data de 15 aprilie 2005 se abrogă Legea nr. 9/2000 privind ceva.'), ['2005-04-15']);
  assert.deepEqual(when('Începând cu 1 ianuarie 2007 se abrogă Legea nr. 9/2000 privind ceva.'), ['2007-01-01']);
  // O ultimă zi, un termen de la altceva, un eveniment: ziua nu e în frază.
  for (const s of ['În termen de 60 de zile de la data intrării în vigoare a prezentei legi se abrogă Legea nr. 9/2000.', 'Până la data de 1 iunie 2014 se abrogă Legea nr. 9/2000.', 'Legea nr. 9/2000 se abrogă la 30 de zile de la aprobarea normelor.', 'La data aderării României la Uniunea Europeană se abrogă Legea nr. 9/2000.']) assert.deepEqual(when(s), ['alta'], s);
  // Termenul intrării în vigoare, al altui alineat sau din titlul legii abrogate nu e al abrogării.
  for (const s of ['Prezenta lege intră în vigoare în termen de 30 de zile de la data publicării, dată la care se abrogă Legea nr. 9/2000.', '(1) În termen de 60 de zile se aprobă normele. ... (2) La data intrării în vigoare a prezentei legi se abrogă Legea nr. 9/2000.', 'La data intrării în vigoare a prezentei legi se abrogă Legea nr. 9/2000 privind plata în termen de 30 de zile.', 'La data intrării în vigoare a prezentei legi se abrogă Legea nr. 9/2000, cu excepția art. 66^1 care se abrogă la 90 de zile de la data intrării în vigoare a prezentei legi.']) assert.deepEqual(when(s), ['intrare'], s);
});

test('de la contractul 1.14 ziua e a bibliotecii, și când n-o dă; în datele vechi rămâne cea din lege', () => {
  const day = ({ contract, from, text, by = {}, status = 'abrogat' }) => {
    const law = { id: 1, slug: 'x', kind: 'oug', in_force_from: null, ...by };
    const old = { id: 2, slug: 'y', kind: 'og', number_norm: '9', year: 2000, ...by.old };
    const store = {
      meta: { prepare: (sql) => ({ all: () => [{ from_id: 1, published_on: law.mo_date }], get: () => (/'contract'/.test(sql) && contract ? { value: contract } : null) }) },
      latestDoc: () => ({ doc: {} }),
      units: () => [{ id: 'art-24', unit: { blocks: [{ t: 'p', text }] } }],
    };
    const index = { codeBodyByWrapper: new Map(), wrapperByCodeBody: new Map(), bySlug: new Map(), byId: new Map([[1, law], [2, old]]), textTargetOf: (a) => a, adoptingActOf: () => null, isSameAct: (a, b) => a.id === b.id, effectiveStatusOf: () => ({ status, by: 1, from }) };
    return createDates(store, index, { register: new Map([['y#art-1', { on: '2001-01-01' }]]) }).repealOf(old);
  };
  // OG nr. 15/2002, prin Legea nr. 226/2023: termenul a fost amânat de două ori, ultima oară la 1 octombrie 2026.
  const og15 = { by: { slug: 'lege-226-2023', kind: 'lege', mo_date: '2023-07-18', old: { slug: 'og-15-2002', number_norm: '15', year: 2002 } }, text: '(1) Ordonanța Guvernului nr. 15/2002 privind aplicarea tarifului de utilizare, publicată în Monitorul Oficial al României, Partea I, nr. 82 din 1 februarie 2002, se abrogă la data de 1 ianuarie 2026.' };
  assert.equal(day({ ...og15, from: '2023-07-18' }).on, '2026-01-01');
  const now = day({ ...og15, contract: '1.14', from: '2026-10-01' });
  assert.deepEqual([now.on, now.by.slug, now.from, now.source], ['2026-10-01', 'lege-226-2023', '2023-07-18', 'biblioteca']);
  assert.deepEqual([day({ ...og15, contract: '1.14', from: null }).on, day({ ...og15, contract: '1.14', from: null }).by.slug], [null, 'lege-226-2023']);
  assert.deepEqual(day({ ...og15, contract: '1.14', status: 'in_vigoare', from: null }), { on: null, by: null, from: null, source: null });
  // OUG nr. 4/2026, apărută pe 18 februarie 2026: 30 de zile mai târziu.
  const oug4 = { by: { slug: 'oug-4-2026', mo_date: '2026-02-18', in_force_from: '2026-02-18', old: { slug: 'lege-34-2017', number_norm: '34', year: 2017 } }, text: OUG4 };
  assert.equal(day({ ...oug4, from: '2026-02-18' }).on, '2026-03-20');
});
