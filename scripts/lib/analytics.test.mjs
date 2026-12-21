import assert from 'node:assert/strict';
import test from 'node:test';
import { register } from 'node:module';
import { publicAddress } from '../../src/lib/analytics.ts';

register('./ts-resolve.mjs', import.meta.url);
const { TARGET } = await import('../../worker/search.ts');

test('adresa trimisă la Google nu cuprinde căutarea, tokenul sau lista urmărită', () => {
  // 21 decembrie 2026: /cauta?q=… ajungea întreagă în page_location, deși /confidentialitate promite altceva.
  assert.equal(publicAddress('https://destraja.ro/cauta?q=diabet'), 'https://destraja.ro/cauta');
  assert.equal(publicAddress('https://destraja.ro/camera?risc=ridicat&q=ion%20popescu'), 'https://destraja.ro/camera');
  assert.equal(publicAddress('https://destraja.ro/acte/cauta?q=divor%C8%9B'), 'https://destraja.ro/acte/cauta');
  assert.equal(publicAddress('https://destraja.ro/abonare/preferinte#t=abc.def&a=dezabonare'), 'https://destraja.ro/abonare/preferinte');
  assert.equal(publicAddress('https://destraja.ro/urmarite#p=b563-2026,b584-2026'), 'https://destraja.ro/urmarite');
  assert.equal(publicAddress('https://ro.search.yahoo.com/search?p=lege'), 'https://ro.search.yahoo.com/search');
  assert.equal(publicAddress(''), '');
});

test('rămân doar etichetele puse de noi în linkuri', () => {
  assert.equal(
    publicAddress('https://destraja.ro/legi/b563-2026?utm_source=alerte&utm_medium=email&utm_campaign=2026-12-21&fbclid=x#presa'),
    'https://destraja.ro/legi/b563-2026?utm_source=alerte&utm_medium=email&utm_campaign=2026-12-21',
  );
  assert.equal(publicAddress('https://destraja.ro/?utm_source=ion@exemplu.ro'), 'https://destraja.ro/');
});

test('jurnalul căutărilor primește și paginile actelor și ale ordonanțelor, dar nu altă căutare', () => {
  for (const t of ['/legi/b616-2026', '/camera/plx-105-2026', '/acte/lege-95-2006', '/ordonante/oug-53-2026', 'presa:hotnews.ro']) assert.ok(TARGET.test(t), t);
  for (const t of ['/acte/cauta?q=divorț', '/admin/rapoarte', 'https://exemplu.ro/legi/b616-2026']) assert.ok(!TARGET.test(t), t);
});
