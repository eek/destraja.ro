import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { billKey, dayRo, findMentions, unitIdOf, unitLabel } from './text-refs.mjs';
import { ACTE_DIR } from './paths.mjs';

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
});

test('proiectele pomenite în text', () => {
  assert.deepEqual(pick('Pl-x 141/2026 și B641/2026 schimbă același text.').map((g) => g[2]), ['plx141/2026', 'b641/2026']);
});

// Pe arhiva actelor (doar unde există): fișele din exemplul pe care l-a cerut cititorul.
const hasArchive = fs.existsSync(ACTE_DIR);
test('fișele pentru Codul silvic: textul vechi și prevederea care l-a abrogat', { skip: !hasArchive && 'fără arhiva actelor' }, async () => {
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
    assert.match(unit.s, /abrogat la 9 ianuarie 2025/);
    assert.match(unit.h, /^\/acte\/cod-silvic-2008\/forma\/2025-01-08#art-68\/alin-2\^1$/);
    assert.equal(unit.rt, 'Art. 167 lit. a) din Codul silvic (Legea nr. 331/2024)');
    assert.equal(sp[2][2], 'cod-silvic-2024|art-167/lit-a');
    // Ancorele articolelor cu cifre romane sunt numerice pe pagina actului („Articolul II” → #art-2).
    const fiscal = refs.spans('Art. 291 alin. (3) din Codul fiscal, abrogat prin Legea nr. 141/2025.');
    assert.match(refs.cards()[fiscal.at(-1)[2]].h, /#art-2$/);
  } finally {
    store.close();
  }
});
