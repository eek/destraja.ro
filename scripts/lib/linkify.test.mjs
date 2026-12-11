// Trimiterile la acte și la proiecte din textele site-ului (src/lib/linkify.ts): ce recunoaștem și ce legăm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { findCites, linkSpans, splitLinks, pickMaps, selfHrefs } = await import('../../src/lib/linkify.ts');

const cites = (t) => findCites(t).map((f) => [t.slice(f.start, f.end), f.key]);

test('actele, scrise în felurile obișnuite', () => {
  assert.deepEqual(cites('Promulgat ca Legea nr. 180/2026 prin Decretul nr. 733/2026.'), [
    ['Legea nr. 180/2026', 'lege-180-2026'],
    ['Decretul nr. 733/2026', 'decret-733-2026'],
  ]);
  assert.deepEqual(cites('modificarea Ordonanței de urgență a Guvernului nr. 57/2019 privind Codul administrativ'), [['Ordonanței de urgență a Guvernului nr. 57/2019', 'oug-57-2019']]);
  assert.deepEqual(cites('potrivit legii nr.51/1995, OUG 57/2019, O.U.G. nr. 1/1999 și HG nr. 1/2020'), [
    ['legii nr.51/1995', 'lege-51-1995'],
    ['OUG 57/2019', 'oug-57-2019'],
    ['O.U.G. nr. 1/1999', 'oug-1-1999'],
    ['HG nr. 1/2020', 'hg-1-2020'],
  ]);
  assert.deepEqual(cites('Legea învățământului preuniversitar nr. 198/2023'), [['Legea învățământului preuniversitar nr. 198/2023', 'lege-198-2023']]);
  assert.deepEqual(cites('Decretul nr. 733 din 5 decembrie 2026'), [['Decretul nr. 733 din 5 decembrie 2026', 'decret-733-2026']]);
  assert.deepEqual(cites('Decretul-lege nr. 118/1990'), [['Decretul-lege nr. 118/1990', 'decret-lege-118-1990']]);
  assert.deepEqual(cites('Decretul-Lege nr. 118/1990 și Decret-Lege nr. 9/1990'), [
    ['Decretul-Lege nr. 118/1990', 'decret-lege-118-1990'],
    ['Decret-Lege nr. 9/1990', 'decret-lege-9-1990'],
  ]);
  assert.deepEqual(cites('Ordonanța Guvernului nr. 2/2001'), [['Ordonanța Guvernului nr. 2/2001', 'og-2-2001']]);
});

test('fișele Camerei: fără articol și fără diacritice', () => {
  assert.deepEqual(cites('promulgata prin Decret nr. 733/2026'), [['Decret nr. 733/2026', 'decret-733-2026']]);
  assert.deepEqual(cites('Lege nr. 180/2026'), [['Lege nr. 180/2026', 'lege-180-2026']]);
  assert.deepEqual(cites('aprobarea Ordonantei de urgenta a Guvernului nr. 5/2020'), [['Ordonantei de urgenta a Guvernului nr. 5/2020', 'oug-5-2020']]);
  assert.deepEqual(cites('Ordonanță de urgență nr. 9/2021 și Hotărâre a Guvernului nr. 3/2019'), [
    ['Ordonanță de urgență nr. 9/2021', 'oug-9-2021'],
    ['Hotărâre a Guvernului nr. 3/2019', 'hg-3-2019'],
  ]);
  assert.deepEqual(cites('propunerea de lege a fost inregistrata sub nr. 530/2026'), []);
  assert.deepEqual(cites('Decizia nr. 7/2020 a Curtii Constitutionale'), [['Decizia nr. 7/2020 a Curtii Constitutionale', 'decizie-ccr-7-2020']]);
});

test('deciziile Curții Constituționale, codurile și Constituția', () => {
  assert.deepEqual(cites('Decizia Curții Constituționale nr. 390/2021 și Decizia nr. 2/2014 a Curții Constituționale'), [
    ['Decizia Curții Constituționale nr. 390/2021', 'decizie-ccr-390-2021'],
    ['Decizia nr. 2/2014 a Curții Constituționale', 'decizie-ccr-2-2014'],
  ]);
  assert.deepEqual(cites('modifică Codul penal și Codului de procedură penală'), [
    ['Codul penal', 'lege-286-2009'],
    ['Codului de procedură penală', 'lege-135-2010'],
  ]);
  // Aceeași lege, scrisă și cu numele codului: o singură legătură.
  assert.deepEqual(cites('Legea nr. 286/2009 privind Codul penal'), [['Legea nr. 286/2009', 'lege-286-2009']]);
  assert.deepEqual(cites('contrar Constituției României, art. 1'), [['Constituției României', 'constitutia-1991']]);
  // Codurile vechi nu sunt cele în vigoare.
  assert.deepEqual(cites('Codul penal din 1968 a lăsat un vid; Codul penal anterior; vechiul Codul civil'), []);
  assert.deepEqual(cites('Codul penal din 2009 a mărit prescripția'), [['Codul penal', 'lege-286-2009']]);
  assert.deepEqual(cites('Constituția din 1965 și Constituția Republicii Moldova'), []);
  assert.deepEqual(cites('Curtea Constituțională și controlul constituțional'), []);
});

test('nu inventăm acte din fraze', () => {
  assert.deepEqual(cites('Legea a fost publicată în Monitorul Oficial nr. 1083/2026'), []);
  assert.deepEqual(cites('Legea a fost publicată în nr. 5/2026'), []);
  assert.deepEqual(cites('Legea, publicată în Monitorul Oficial, Partea I, nr. 1083 din 5 decembrie 2026'), []);
  assert.deepEqual(cites('art. 5 alin. (2) din lege'), []);
  // Sedilele nu schimbă pozițiile.
  const t = 'Ordonanţa de urgenţă nr. 1/2020';
  assert.deepEqual(cites(t), [['Ordonanţa de urgenţă nr. 1/2020', 'oug-1-2020']]);
});

test('proiectele: PL-x, B, L și BP', () => {
  assert.deepEqual(cites('Pl-x 530/2026, PL-x nr. 12/2025, PLx 3/2024, Pl‑x 7/2026'), [
    ['Pl-x 530/2026', 'plx5302026'],
    ['PL-x nr. 12/2025', 'plx122025'],
    ['PLx 3/2024', 'plx32024'],
    ['Pl‑x 7/2026', 'plx72026'],
  ]);
  assert.deepEqual(cites('B563/2026, L464/2026, L630/22.12.2025 și BP692/2026'), [
    ['B563/2026', 'b5632026'],
    ['L464/2026', 'l4642026'],
    ['L630/22.12.2025', 'l6302025'],
    ['BP692/2026', 'bp6922026'],
  ]);
  assert.deepEqual(cites('lit. B, ALB12/2020, 12/2020'), []);
});

test('legăm doar ce are pagină, și nu pagina pe care stăm', () => {
  const maps = { acts: { 'lege-180-2026': 'lege-180-2026', 'lege-286-2009': 'lege-286-2009' }, bills: { plx5302026: '/camera/plx-530-2026', b5632026: '/legi/b563-2026' } };
  const text = 'Legea nr. 180/2026, promulgată prin Decretul nr. 733/2026; vezi Pl-x 530/2026 și B563/2026.';
  assert.deepEqual(
    linkSpans(text, maps).map((s) => [text.slice(s.start, s.end), s.href]),
    [
      ['Legea nr. 180/2026', '/acte/lege-180-2026'],
      ['Pl-x 530/2026', '/camera/plx-530-2026'],
      ['B563/2026', '/legi/b563-2026'],
    ],
  );
  assert.deepEqual(
    linkSpans(text, maps, selfHrefs('plx-530-2026')).map((s) => s.href),
    ['/acte/lege-180-2026', '/legi/b563-2026'],
  );
  const parts = splitLinks('Vezi Codul penal.', maps);
  assert.equal(parts.length, 3);
  assert.equal(parts[1].href, '/acte/lege-286-2009');
  assert.equal(parts[1].text, 'Codul penal');
  assert.deepEqual(splitLinks('fără trimiteri', maps), ['fără trimiteri']);
  assert.deepEqual(pickMaps(maps, ['Codul penal', null, 'B563/2026']), { acts: { 'lege-286-2009': 'lege-286-2009' }, bills: { b5632026: '/legi/b563-2026' } });
  // Cheile care nu sunt ale noastre nu ies din prototip.
  assert.deepEqual(linkSpans('Legea nr. 1/2020', { acts: Object.create({ 'lege-1-2020': 'x' }), bills: {} }), []);
});
