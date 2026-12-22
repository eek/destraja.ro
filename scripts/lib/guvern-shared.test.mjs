import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { actName, gazette, groupRows, officialTitle, shortInstitution } = await import('../../src/lib/guvern-shared.ts');

const act = (slug, numar, emitent, mo) => ({ slug, numar, an: 2026, data: '2026-12-14', emitent, mo: { bis: false, ...mo } });
const ordin = act('ordin-ms-700-2026', '700', 'Ministerul Sănătății', { numar: 1030, data: '2026-12-16' });
const row = (slug, termen, published = null) => ({ slug, termen, act: published });

test('actul publicat: numele și Monitorul, pe înțeles', () => {
  assert.equal(actName(ordin), 'Ordinul nr. 700/2026 al Ministerului Sănătății');
  assert.equal(gazette(ordin), 'Monitorul Oficial nr. 1030 din 16 decembrie 2026');
  assert.equal(actName(act('oug-54-2026', '54', 'Guvernul', { numar: 1038, data: '2026-12-19' })), 'OUG nr. 54/2026');
  assert.equal(actName(act('hg-1068-2026', '1.068', 'Guvernul', { numar: 1038, data: '2026-12-19' })), 'HG nr. 1.068/2026');
});

test('un proiect publicat nu e în consultare, deși termenul lui n-a trecut (guv-ms-20261214-301e0b, 22 decembrie)', () => {
  const rows = [row('guv-ms-20261214-301e0b', '2026-12-23', ordin), row('guv-mmap-20261207-b5c378', '2026-12-21'), row('guv-ms-20261218-563bb9', '2026-12-27'), row('guv-mmap-20261209-3760f4', '2026-12-23')];
  const slugs = (g) => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map((r) => r.slug.slice(-6))]));
  assert.deepEqual(slugs(groupRows(rows, '2026-12-22')), { open: ['3760f4', '563bb9'], published: ['301e0b'], closed: ['b5c378'] });
  // Cu o zi înainte, la build, b5c378 era încă în consultare: grupurile se refac în browser.
  assert.deepEqual(slugs(groupRows(rows, '2026-12-21')).open, ['b5c378', '3760f4', '563bb9']);
});

test('titlurile de la Energie și numele scurt al ministerelor noi', () => {
  assert.equal(officialTitle('Proiectului de HOTĂRÂRE privind declararea Proiectului „Unitățile 3 și 4 CNE Cernavodă”'), 'HOTĂRÂRE privind declararea Proiectului „Unitățile 3 și 4 CNE Cernavodă”');
  assert.equal(officialTitle('Proiectul de Ordonanță de urgență pentru modificarea unor acte'), 'Ordonanță de urgență pentru modificarea unor acte');
  assert.equal(shortInstitution('Ministerul Muncii, Familiei, Tineretului și Solidarității Sociale'), 'Ministerul Muncii');
});
