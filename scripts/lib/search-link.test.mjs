// O adresă lipită în căutarea de pe site (src/lib/search.ts) duce exact la proiectul ei, după /date/index-id.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billsFromLink, isLink } from '../../src/lib/bill-ids.ts';

const index = {
  ids: { 'cod:27972': 'b533-2026', 'idp:22931': 'plx-540-2026', b5332026: 'b533-2026' },
  ambiguous: { 'cod:1': ['plx-144-2026', 'plx-763-2026'] },
};

test('fișa de pe senat.ro duce la proiect, cu site-ul ei', () => {
  assert.deepEqual(billsFromLink('https://www.senat.ro/Legis/Lista.aspx?cod=27972', index), { host: 'senat.ro', slugs: ['b533-2026'] });
  assert.deepEqual(billsFromLink('  senat.ro/legis/lista.aspx?COD=27972 ', index), { host: 'senat.ro', slugs: ['b533-2026'] });
});

test('fișa de pe cdep.ro și pagina de pe destrajă.ro', () => {
  assert.deepEqual(billsFromLink('https://www.cdep.ro/pls/proiecte/upl_pck2015.proiect?cam=2&idp=22931', index), {
    host: 'cdep.ro',
    slugs: ['plx-540-2026'],
  });
  assert.deepEqual(billsFromLink('https://destraja.ro/legi/b533-2026', index), { host: 'destraja.ro', slugs: ['b533-2026'] });
});

test('o cheie cu mai multe proiecte le dă pe toate', () => {
  assert.deepEqual(billsFromLink('https://www.senat.ro/Legis/Lista.aspx?cod=1', index).slugs, ['plx-144-2026', 'plx-763-2026']);
});

test('adresă necunoscută: niciun proiect, dar se știe că e o adresă', () => {
  assert.deepEqual(billsFromLink('https://www.senat.ro/Legis/Lista.aspx?cod=99999999', index), { host: 'senat.ro', slugs: [] });
  assert.deepEqual(billsFromLink('https://legislatie.just.ro/Public/DetaliiDocument/71139', index), { host: 'legislatie.just.ro', slugs: [] });
});

test('textul care nu e adresă rămâne căutare după sens', () => {
  assert.equal(billsFromLink('chirii pentru tineri', index), null);
  assert.equal(billsFromLink('B533/2026', index), null);
  assert.equal(isLink('senat.ro/legis'), true);
  assert.equal(isLink('ce face senat.ro'), false);
});
