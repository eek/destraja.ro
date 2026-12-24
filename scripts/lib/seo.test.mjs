import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { headInfo, pagePath, parseRedirects } from '../check-seo.mjs';

test('pagePath: fișierul din out/ → adresa paginii, fără / la final', () => {
  assert.equal(pagePath('index.html'), '/');
  assert.equal(pagePath('legi/b517-2026.html'), '/legi/b517-2026');
  assert.equal(pagePath('monitorul-oficial/inainte-de-1990.html'), '/monitorul-oficial/inainte-de-1990');
  assert.equal(pagePath('camera/index.html'), '/camera');
});

test('headInfo: titlu, descriere, canonical și noindex din <head>', () => {
  const h = headInfo(
    '<html><head><title>B517/2026: Ceva &amp; altceva</title><meta name="description" content="O frază"/><link rel="canonical" href="https://destraja.ro/legi/b517-2026"/><meta name="robots" content="noindex, follow"/></head><body><link rel="canonical" href="/nu"/></body></html>',
  );
  assert.equal(h.title, 'B517/2026: Ceva & altceva');
  assert.equal(h.description, 'O frază');
  assert.deepEqual(h.canonicals, ['https://destraja.ro/legi/b517-2026']);
  assert.equal(h.noindex, true);
  assert.equal(headInfo('<head><title>x</title></head>').noindex, false);
});

test('parseRedirects: reguli fixe și cu :nume', () => {
  const rules = parseRedirects('# comentariu\n/legi /senat 301\n/:a/ /:a 301\n');
  const match = (p) => rules.map((r) => r(p)).find(Boolean) ?? null;
  assert.equal(match('/legi'), '/senat');
  assert.ok(match('/metodologie/'));
  assert.equal(match('/legi/b517-2026'), null);
});

test('public/_redirects: adresele cu / sau .html la final au regulă, deci 301, nu 307 de la Cloudflare', () => {
  const rules = parseRedirects(fs.readFileSync(new URL('../../public/_redirects', import.meta.url), 'utf8'));
  const match = (p) => rules.map((r) => r(p)).find(Boolean) ?? null;
  for (const p of ['/index.html', '/senat.html', '/legi/b578-2026.html', '/legi/b578-2026/versiuni.html', '/legi/b578-2026/']) assert.ok(match(p), p);
  for (const p of ['/', '/senat', '/legi/b578-2026', '/sitemap.xml']) assert.equal(match(p), null, p);
});
