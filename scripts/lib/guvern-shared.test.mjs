import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { actName, gazette, groupRows, officialTitle, projectDescription, shortInstitution } = await import('../../src/lib/guvern-shared.ts');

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

test('descrierea paginii spune despre ce e proiectul, cu acordul corect la orice fel de act', () => {
  const p = { titlu: 'Proiect de Ordin pentru stabilirea unor măsuri privind comerțul cu specii sălbatice.', institutie: 'Ministerul Mediului, Apelor și Pădurilor', publicat: '2026-12-22', termen: '2027-01-11' };
  assert.equal(
    projectDescription(p, '2026-12-24'),
    'Ordin pentru stabilirea unor măsuri privind comerțul cu specii sălbatice. Proiectul a fost pus în consultare publică de Ministerul Mediului, Apelor și Pădurilor pe 22 decembrie 2026; propunerile se trimit până pe 11 ianuarie 2027.',
  );
  assert.match(projectDescription(p, '2027-01-12'), /; consultarea s-a încheiat pe 11 ianuarie 2027\.$/);
  assert.match(projectDescription({ ...p, publicatCa: ordin }, '2026-12-24'), /^Ordin pentru stabilirea .* a apărut ca Ordinul nr\. 700\/2026 al Ministerului Sănătății, în Monitorul Oficial nr\. 1030 din 16 decembrie 2026\.$/);
});

test('proiectele aceluiași minister cu același termen au descrieri diferite (Munca, 17 noiembrie; Energia, 4 decembrie)', () => {
  const munca = (judet) => ({ titlu: `Hotărâre a Guvernului privind scoaterea unui bun din administrarea Agenției Județene pentru Ocuparea Forței de Muncă ${judet}`, institutie: 'Ministerul Muncii', publicat: '2026-11-17', termen: '2026-11-26' });
  // Două variante ale aceleiași ordonanțe despre gaze: titlul e același, zilele nu.
  const gaze = (publicat, termen) => ({ titlu: 'Proiectul de Ordonanță de urgență privind asigurarea necesarului de gaze naturale', institutie: 'Ministerul Energiei', publicat, termen });
  const all = [munca('Constanța'), munca('Brăila'), munca('Cluj'), gaze('2026-11-26', '2026-12-15'), gaze('2026-12-04', '2026-12-14')].map((p) => projectDescription(p, '2026-12-24'));
  assert.equal(new Set(all).size, all.length);
  for (const d of all) assert.doesNotMatch(d, /(Hotărâre|Ordonanță)[^.;]* pus /);
});
