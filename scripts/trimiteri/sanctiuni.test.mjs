import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { deflateSync, inflateSync } from 'node:zlib';
import { TEST_ACTE_DIR } from './paths.mjs';
import { sanctionRanges } from './sanctiuni.mjs';
import { runScan } from './scan.mjs';

const short = (text) => sanctionRanges(text).map((r) => [r.kind, r.min, r.max]);

test('amenzile, în lei (Codul muncii, art. 260; Legea nr. 198/2023, art. 148)', () => {
  assert.deepEqual(short('încălcarea obligației prevăzute la art. 164 alin. (2) cu amendă de la 5.000 lei la 10.000 lei.'), [['amendă', 5000, 10000]]);
  assert.deepEqual(short('se sancționează cu amendă contravențională de la 300 de lei până la 2.000 de lei'), [['amendă', 300, 2000]]);
  assert.deepEqual(short('amenda se achită în 15 zile, iar 5.000 lei se restituie'), []);
});

test('pedepsele cu închisoarea, în luni, cu cifre sau în cuvinte', () => {
  assert.deepEqual(short('se pedepsește cu închisoare de la 6 luni la 3 ani sau cu amendă'), [['închisoare', 6, 36]]);
  assert.deepEqual(short('se pedepsește cu închisoarea de la unu la 5 ani și interzicerea unor drepturi'), [['închisoare', 12, 60]]);
  assert.deepEqual(short('închisoare de la un an și 6 luni la șapte ani'), [['închisoare', 18, 84]]);
  assert.deepEqual(short('închisoare de la două\nluni la doi ani'), [['închisoare', 2, 24]]);
});

test('o lege cu minimul peste maxim se spune, iar scanarea merge mai departe (Legea nr. 265/2022, art. 129)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sanctiuni-'));
  fs.cpSync(TEST_ACTE_DIR, dir, { recursive: true });
  const scan = () => runScan({ acteDir: dir, outDir: path.join(dir, 'out'), log: () => {} });
  const before = scan();
  assert.ok(before.sanctions.ranges > 0);
  assert.deepEqual(before.sanctions.inverted, []);

  const db = new DatabaseSync(path.join(dir, 'blobs', '000001.sqlite'));
  for (const { hash, z } of db.prepare('SELECT hash, z FROM blob').all()) {
    const text = inflateSync(z).toString();
    const wrong = text.replace('amendă de la 500 lei la 1.000 lei. Constatarea', 'amendă de la 1.000 lei la 500 lei. Constatarea');
    if (wrong !== text) db.prepare('UPDATE blob SET z = ? WHERE hash = ?').run(deflateSync(wrong), hash);
  }
  db.close();
  const after = scan();
  fs.rmSync(dir, { recursive: true });
  assert.deepEqual(after.sanctions.inverted, [{ slug: 'lege-265-2022', unit_id: 'art-129', raw: 'amendă de la 1.000 lei la 500 lei' }]);
  assert.equal(after.combined.findings_total, before.combined.findings_total);
});
