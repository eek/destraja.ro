import assert from 'node:assert/strict';
import test from 'node:test';
import { publicAddress } from '../../src/lib/analytics.ts';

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
