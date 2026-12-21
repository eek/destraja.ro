// Orice număr sau adresă → proiectul lui (getIdIndex din src/lib/open-data.ts), pe patru proiecte de la Senat și fișele
// lor de la Cameră din 9 decembrie 2026 (fixtures/id-index). Pe datele zilei testul ținea doar până se mișca un proiect:
// BP692/2026 a devenit între timp Pl-x 819/2026.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

register('./ts-resolve.mjs', import.meta.url);
// Modulele din src/lib citesc data/ din dosarul curent, luat la import.
process.chdir(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'id-index'));
const { parseBillRef } = await import('../../src/lib/bill-ids.ts');
const { getIdIndex } = await import('../../src/lib/open-data.ts');

test('idp-ul fișei BP duce la proiectul Senatului; unul comun la două proiecte rămâne ambiguu', async () => {
  const index = await getIdIndex();
  assert.deepEqual(parseBillRef('https://www.cdep.ro/ords/pls/proiecte/upl_pck2015.proiect?cam=2&idp=23630').keys, ['idp:23630']);
  assert.equal(index.ids['idp:23630'], 'b621-2026', 'BP821/2026 → B621/2026');
  assert.equal(index.ids['idp:23667'], 'b604-2026', 'Pl-x 755/2026 rămâne la B604/2026');
  // BP692/2026 (idp 23523) e legat și de B528/2026, și de B635/2026: nu alegem.
  assert.equal(index.ids['idp:23523'], undefined);
  assert.deepEqual(index.ambiguous['idp:23523'], ['b528-2026', 'b635-2026']);
  assert.deepEqual(index.ambiguous.bp6922026, ['b528-2026', 'b635-2026']);
});
