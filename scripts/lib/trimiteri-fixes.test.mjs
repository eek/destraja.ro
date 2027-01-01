// Textul corectat de pe paginile cazurilor (src/lib/trimiteri-fixes.ts): doar corecturile sigure, iar ce se vede e chiar
// fraza veche și fraza nouă din registru.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { caseKeys, fixParts, tighten, withFix } = await import('../../src/lib/trimiteri-fixes.ts');
const { getCases, getTrimiteriData, supText } = await import('../../src/lib/trimiteri.ts');
const { onSite } = await import('../trimiteri/corecturi.mjs');

const text = (parts) => parts.map((p) => p.t).join('');
const marked = (parts) => parts.filter((p) => p.c).map((p) => p.t);

test('se evidențiază doar ce s-a schimbat, cu „art.” sau „nr.” lângă număr', () => {
  const one = fixParts('4. La art. 148, alin. (3) lit. g) se abrogă.', '4. La art. 149, alin. (3) lit. g) se abrogă.', [['art. 148, alin. (3) lit. g)', 'art. 149, alin. (3) lit. g)']]);
  assert.deepEqual(marked(one.before), ['art. 148,']);
  assert.deepEqual(marked(one.after), ['art. 149,']);
  assert.equal(text(one.after), '4. La art. 149, alin. (3) lit. g) se abrogă.');
  // Un text adăugat se vede și în fraza veche, prin cuvântul vecin.
  const added = fixParts('din lege, se aplică', 'din lege, republicată, se aplică', [['lege,', 'lege, republicată,']]);
  assert.ok(marked(added.before).length && marked(added.after).length);
  assert.equal(text(added.after), 'din lege, republicată, se aplică');
  assert.deepEqual(tighten('a', 'b'), { lead: 0, tail: 0 });
});

test('o corectură care schimbă și altceva în frază nu se arată', () => {
  assert.throws(() => fixParts('La art. 5 se abrogă.', 'La art. 6 se modifică.', [['art. 5', 'art. 6']]), /nu dau fraza nouă/);
});

test('citatul cuprins deja în fraza de azi nu apare de două ori', () => {
  const fix = { texts: [{ where: 'x', before: [{ t: 'La ' }, { t: 'art. 5', c: 1 }, { t: ' se abrogă.' }], after: [] }], why: '', sources: [] };
  const quote = (t, mark = [0, 2]) => ({ label: 'l', text: t, mark });
  const { quotes } = withFix({ quotes: [quote('…La art. 5 se abrogă.'), quote('Altă frază'), quote('La art. 5', null)] }, fix);
  assert.deepEqual(quotes.map((q) => Boolean(q.inFix)), [true, false, false]);
});

test('pe site ajung doar corecturile sigure, confirmate și de al doilea model', () => {
  const k = (fel, verificat) => ({ fel, verificat });
  assert.equal(onSite('BV-0001', k('corectura', { parere: 'corect' })), true);
  assert.equal(onSite('BV-0001', k('corectura', { parere: 'incert', raspuns: 'verificat în lege' })), true);
  assert.equal(onSite('BV-0001', k('corectura', { parere: 'incert' })), false);
  assert.equal(onSite('BV-0001', k('corectura', {})), false);
  assert.equal(onSite('BV-0001', k('variante', { parere: 'corect' })), false);
  assert.equal(onSite('PM-0001', k('corectura', { parere: 'corect' })), false);
});

test('datele publicate: fiecare corectură e a cazului ei și se vede întreagă', async () => {
  const { cazuri } = JSON.parse(fs.readFileSync(new URL('../../data/trimiteri-corecturi.json', import.meta.url), 'utf8'));
  const [data, { proofs }] = await Promise.all([getTrimiteriData(), getCases()]);
  const keys = caseKeys(data);
  for (const [id, c] of Object.entries(cazuri)) {
    assert.ok(onSite(id, c), id);
    // Între două publicări un caz poate ieși de pe listă; corectura lui pur și simplu nu se mai arată.
    if (keys.get(id) !== c.cheie) continue;
    const { fix } = proofs[id];
    assert.ok(fix.texts.length || fix.what, `${id}: fără text și fără ce e de făcut`);
    assert.equal(fix.texts.length, c.propuneri[0].texte.length, id);
    for (const [i, t] of c.propuneri[0].texte.entries()) {
      assert.equal(text(fix.texts[i].before), supText(t.inainte), id);
      assert.equal(text(fix.texts[i].after), supText(t.dupa), id);
      assert.ok(marked(fix.texts[i].after).length && marked(fix.texts[i].before).length, id);
    }
    assert.doesNotMatch(`${fix.why} ${fix.also ?? ''} ${fix.what ?? ''} ${fix.sources.map((s) => s.label).join(' ')}`, /\^\d|undefined|null|gemini/i, id);
  }
});
