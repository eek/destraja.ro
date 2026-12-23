import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { maskCnp } from '../../acte-server/lib/cnp.mjs';
import { dedent, elementById, leanDecl } from './legi-ca-date.mjs';
import { matchesQuery } from '../../src/lib/trimiteri-shared.ts';

const ROOT = path.join(import.meta.dirname, '../..');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/legi-ca-date.json'), 'utf8'));
const read = (file) => fs.readFileSync(path.join(ROOT, 'public', file), 'utf8');

test('fiecare fișier oferit la descărcare există, cu mărimea scrisă pe pagină, și niciunul nu e în plus', () => {
  for (const f of data.files) assert.equal(fs.statSync(path.join(ROOT, 'public', f.file)).size, f.bytes, f.file);
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'public/trimiteri/xml')).sort(), data.files.map((f) => path.basename(f.file)).sort());
});

test('fișierele nu au CNP-uri și au identificatori unici', () => {
  for (const f of data.files) {
    const xml = read(f.file);
    assert.ok(maskCnp(xml) === xml, `CNP în ${f.file}`);
    const ids = [...xml.matchAll(/ eId="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, f.file);
  }
});

test('exemplele de pe pagină sunt tăiate din fișierele care se descarcă', () => {
  const flat = (s) => s.replace(/\s+/g, ' ');
  for (const ex of data.examples)
    for (const p of ex.parts) {
      const xml = flat(read(p.file));
      for (const line of p.code.split('\n').filter((l) => l.trim())) assert.ok(xml.includes(flat(line.trim())), `${ex.id}: ${line.trim().slice(0, 80)}`);
      for (const m of p.mark) assert.ok(p.code.includes(m), `${ex.id}: ${m}`);
    }
});

test('elementById și leanDecl iau bucata întreagă', () => {
  assert.equal(elementById('<a>\n  <article eId="art_1">\n    <num>1</num>\n  </article>\n</a>', 'art_1'), '<article eId="art_1">\n  <num>1</num>\n</article>');
  assert.throws(() => elementById('<a/>', 'art_2'));
  assert.equal(dedent('    a\n      b'), 'a\n  b');
  assert.equal(leanDecl('/-- x -/\ntheorem unu :\n    1 = 1 := by\n  rfl\n\ndef doi := 2', 'unu'), 'theorem unu :\n    1 = 1 := by\n  rfl');
});

test('căutarea nu ține cont de diacritice și nu confundă art. 90 cu art. 905', () => {
  assert.ok(matchesQuery('Art. 118¹ din Codul muncii trimite la Legea nr. 277/2010', 'codul MUNCII 118^1'));
  assert.ok(matchesQuery('Ordonanța de urgență nr. 57/2019', 'ordonanta urgenta 57/2019'));
  assert.ok(matchesQuery('Art. 90 din Legea nr. 265/2022', 'art. 90'));
  assert.ok(!matchesQuery('Art. 905 din Codul civil', 'art. 90'));
});
