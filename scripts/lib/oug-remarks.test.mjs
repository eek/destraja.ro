// Observațiile de pe pagina unei ordonanțe (src/lib/oug-remarks.ts): sunt texte fixe, deci testul ține de ce se strică în
// timp: ordonanța are pagină, sursele au adresă, iar după ziua de reverificare pagina spune că textul e vechi.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

register('./ts-resolve.mjs', import.meta.url);
const { ougRemark, remarkSlugs } = await import('../../src/lib/oug-remarks.ts');

test('ougRemark: null la ordonanțele fără observație', () => {
  assert.equal(ougRemark('oug-55-2026', '2026-12-24'), null);
  assert.equal(ougRemark('constructor', '2026-12-24'), null);
});

test('fiecare observație e la o ordonanță cu pagină, cu surse și cu date în ordine', () => {
  for (const slug of remarkSlugs) {
    const r = ougRemark(slug, '2000-01-01');
    assert.ok(fs.existsSync(new URL(`../../data/analyses/${slug}.json`, import.meta.url)), `${slug} n-are pagină`);
    assert.ok(r.sources.length > 0, `${slug} n-are surse`);
    for (const s of r.sources) assert.match(s.href, /^(\/acte\/[a-z0-9-]+(#[a-z0-9^/-]+)?|https:\/\/[^\s]+)$/, s.href);
    assert.ok(r.checked < r.reviewFrom, slug);
    assert.doesNotMatch(JSON.stringify(r), /[şţŞŢ]/, `${slug}: diacritice cu sedilă`);
  }
});

test('OUG nr. 54/2026: rândul despre verificare, înainte și după 1 ianuarie 2027', () => {
  const before = ougRemark('oug-54-2026', '2026-12-31');
  assert.equal(before.outdated, false);
  assert.equal(before.status, 'Verificat pe 24 decembrie 2026: Monitorul Oficial până la nr. 1054 din 24 decembrie, fără numerele bis.');
  const after = ougRemark('oug-54-2026', '2027-01-01');
  assert.equal(after.outdated, true);
  assert.match(after.status, /Textul e scris înainte de 1 ianuarie 2027 și n-a mai fost verificat de atunci\.$/);
});
