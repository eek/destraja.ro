import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { billKey, dayRo, findMentions, unitIdOf, unitLabel } from './text-refs.mjs';
import { TEST_ACTE_DIR as ACTE_DIR } from './paths.mjs';
import { miniStore } from './fixtures/mini-store.mjs';

register('../lib/ts-resolve.mjs', import.meta.url);
const { findRefs, refIds } = await import('../../src/lib/citari.ts');
const { anchorFor, extract } = await import('../../src/lib/citari-text.ts');
const { billHeadline, formatUnitId } = await import('../../src/lib/trimiteri-shared.ts');

const pick = (text) => findMentions(text).map((m) => [text.slice(m.s, m.e), m.type, m.unit ?? m.name ?? m.num ?? m.id]);

test('unitIdOf și unitLabel scriu prevederea la fel ca arhiva', () => {
  assert.equal(unitIdOf('68', ' alin. (2^1)'), 'art-68/alin-2^1');
  assert.equal(unitIdOf('XXVIII', ''), 'art-xxviii');
  assert.equal(unitIdOf('7', ' alin. (4)–(6)'), 'art-7/alin-4');
  assert.equal(unitLabel('art-ii/pct-43'), 'art. II pct. 43');
  assert.equal(dayRo('2025-01-09'), '9 ianuarie 2025');
});

test('billKey dă aceeași cheie pentru „PL-x”, „Pl-x” și „Pl-x 141/2026”', () => {
  assert.equal(billKey('PL-x 141/2026'), 'plx141/2026');
  assert.equal(billKey('Pl-x141/2026'), 'plx141/2026');
  assert.equal(billKey('B641/2026'), 'b641/2026');
  assert.equal(billKey('Legea nr. 141/2026'), null);
});

test('fraza cu Codul silvic: articolul, legea cu numele codului și legea care a abrogat', () => {
  const got = pick('Forma Senatului modifică art. 68 alin. (2^1) din Legea nr. 46/2008 – Codul silvic, abrogată la 2025-01-09 prin Legea nr. 331/2024.');
  assert.deepEqual(got.map((g) => g[0]), ['art. 68 alin. (2^1)', 'Legea nr. 46/2008 – Codul silvic', 'Legea nr. 331/2024']);
  assert.equal(got[0][2], 'art-68/alin-2^1');
});

test('„Codul amenajării (Legea nr. 169/2026)” e un singur loc; „același cod” se leagă de codul de dinainte', () => {
  assert.deepEqual(pick('Codul amenajării (Legea nr. 169/2026) trimite la Legea nr. 95/2016.').map((g) => g[0]), [
    'Codul amenajării (Legea nr. 169/2026)',
    'Legea nr. 95/2016',
  ]);
  const same = findMentions('Art. 315^3 din Codul fiscal trimite la art. 291 alin. (3) din același cod.');
  assert.equal(same[2].same, true);
});

test('legi cu nume între tip și număr, numere cu punct, ordonanțe și hotărâri', () => {
  assert.deepEqual(pick('Ambele adaugă un art. 73^2 în Legea energiei nr. 123/2012.').map((g) => g[0]), ['art. 73^2', 'Legea energiei nr. 123/2012']);
  assert.deepEqual(pick('HG nr. 1.178/2024 aplică OUG nr. 96/2024.').map((g) => g[0]), ['HG nr. 1.178/2024', 'OUG nr. 96/2024']);
});

test('un articol fără act e păstrat „bare”, ca să fie legat doar când contextul îl lămurește', () => {
  const ms = findMentions('Art. II pct. 2 introduce un alt art. 73^2 privind sistemele de balcon.');
  assert.deepEqual(ms.map((m) => [m.unit, Boolean(m.bare)]), [['art-ii/pct-2', true], ['art-73^2', true]]);
  // Articolele cu literă după indice (Legea nr. 312/2015): nici 295^28, nici 295.
  assert.deepEqual(findMentions('Vezi art. 295^28a alin. (1).').map((m) => m.unit), ['art-295^28a/alin-1']);
  assert.deepEqual(findMentions('Autorizarea (art. 295^28a) se retrage.').map((m) => m.unit), ['art-295^28a']);
});

test('proiectele pomenite în text', () => {
  assert.deepEqual(pick('Pl-x 141/2026 și B641/2026 schimbă același text.').map((g) => g[2]), ['plx141/2026', 'b641/2026']);
});

// Pe arhiva din teste: fișele din exemplul pe care l-a cerut cititorul.
test('fișele pentru Codul silvic: textul vechi și prevederea care l-a abrogat', async () => {
  const { openStore } = await import('./store.mjs');
  const { createTextRefs } = await import('./text-refs.mjs');
  const store = openStore(ACTE_DIR);
  try {
    const refs = createTextRefs(store, { dataDate: '2026-12-09' });
    const sp = refs.spans('Forma Senatului modifică art. 68 alin. (2^1) din Legea nr. 46/2008 – Codul silvic, abrogată la 2025-01-09 prin Legea nr. 331/2024.');
    const cards = refs.cards();
    const unit = cards[sp[0][2]];
    assert.match(unit.l, /^Ce scria înainte de abrogare/);
    assert.match(unit.x, /Transportul cu orice mijloace de transport al materialelor lemnoase/);
    // Noul cod a apărut pe 9 ianuarie și se aplică de pe 12.
    assert.match(unit.s, /abrogat la 12 ianuarie 2025/);
    assert.match(unit.h, /^\/acte\/cod-silvic-2008\/forma\/2025-01-11#art-68\/alin-2\^1$/);
    assert.equal(unit.rt, 'Art. 167 lit. a) din Codul silvic (Legea nr. 331/2024)');
    assert.equal(sp[2][2], 'cod-silvic-2024|art-167/lit-a');
    // Ancorele articolelor cu cifre romane sunt numerice pe pagina actului („Articolul II” → #art-2).
    const fiscal = refs.spans('Art. 291 alin. (3) din Codul fiscal, abrogat prin Legea nr. 141/2025.');
    assert.match(refs.cards()[fiscal.at(-1)[2]].h, /#art-2$/);
  } finally {
    store.close();
  }
});

test('literele ș) și ț) rămân ele însele: în text, în listă, în adresă și pe etichetă', () => {
  assert.deepEqual(findRefs('art. 11 alin. (1) lit. ț)').map(refIds), [['art-11/alin-1/lit-ț']]);
  assert.deepEqual(findRefs('art. 11 lit. s)-ț)').map(refIds), [['art-11/lit-s', 'art-11/lit-t', 'art-11/lit-ț']]);
  assert.deepEqual(findRefs('art. 11 lit. ş) și ţ)').map(refIds), [['art-11/lit-ș', 'art-11/lit-ț']]);
  const text = '(2) Se pedepsește:\ns) unu;\nș) doi;\nt) trei;\nț) patru;';
  assert.equal(extract({ text }, ['alin-2', 'lit-ț']).text, 'ț) patru;');
  assert.equal(extract({ text }, ['alin-2', 'lit-t']).text, 't) trei;');
  // Adresa e cea a literei: serverul actelor îi dă același id (blockAnchors, acte-server/lib/render.mjs).
  assert.equal(anchorFor('art-11/alin-1/lit-ț', true), '#art-11/alin-1/lit-%C8%9B');
  assert.equal(formatUnitId('art-153/alin-1/lit-f^8'), 'art. 153 alin. (1) lit. f⁸)');
});

test('un proiect depășit de o lege nouă nu e scris ca greșeală', () => {
  const row = { ch: 'bill_introduces_broken_ref', tc: 'Legea nr. 263/2010', tu: null };
  assert.match(billHeadline(row), /care nu mai e în vigoare\.$/);
  assert.match(billHeadline({ ...row, dp: '2023-12-04' }), /legea s-a schimbat după ce proiectul a fost depus\.$/);
  assert.match(billHeadline({ ch: 'bill_insert_collision', tc: 'Legea nr. 69/2000', tu: 'art-88/lit-q', dp: '2026-01-15' }), /folosit între timp de o lege nouă/);
});

// Pl-x 222/2020 (BV-0106, 24 decembrie 2026): fișa spunea „nu mai apare din forma din 19 decembrie 2025”, iar rândul ei
// 3 august 2025. Nota de sub articol numește ziua și ordinul, dar noi căutam în ea doar legi și ordonanțe.
test('un alineat abrogat printr-un ordin: ziua și actul din nota de sub articol, nu ziua următoarei forme', async () => {
  const { createTextRefs } = await import('./text-refs.mjs');
  const cardOf = (without) => {
    const store = miniStore('og-18-2009.json', { without });
    try {
      const refs = createTextRefs(store, { dataDate: '2026-12-23' });
      const key = refs.keyFor('og-18-2009', 'art-3/alin-1');
      return { ...refs.cards()[key], by: refs.repealKeyFor('og-18-2009', 'art-3/alin-1') };
    } finally {
      store.close();
    }
  };
  const card = cardOf([]);
  assert.equal(card.s, 'Art. 3 alin. (1) a fost abrogat la 3 august 2025 prin Ordinul nr. 1.066/2025.');
  assert.equal(card.by, 'ordin-ms-1066-2025');
  assert.match(card.x, /^\(1\) Ministerul Sănătății organizează admiterea în rezidențiat/);
  // Când arhiva nu are actul din notă, ziua rămâne cea din notă.
  const unknown = cardOf(['ordin-ms-1066-2025']);
  assert.equal(unknown.s, 'Art. 3 alin. (1) a fost abrogat la 3 august 2025.');
  assert.equal(unknown.by, null);
});
