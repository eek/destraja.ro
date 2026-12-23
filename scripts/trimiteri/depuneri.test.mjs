import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraFiling, filedOn, readFilings, senateFiling } from './depuneri.mjs';

const sheet = (fisa) => ({ inregistrat: '2024-03-18', fisa: { timeline: [], ...fisa } });

test('un proiect venit de la Senat n-are ziua depunerii în fișa Camerei', () => {
  const from = cameraFiling(sheet({ bpi: '101/11.03.2024', numarSenat: 'L727/2023', timeline: [{ data: '18.03.2024', actiune: 'prezentare în Biroul Permanent' }] }));
  assert.deepEqual(from, { senat: ['L727', '2023'] });
  assert.deepEqual(cameraFiling(sheet({ numarSenat: 'L805/08.11.2022' })), { senat: ['L805', '2022'] });
});

test('un proiect pornit de la Cameră: ziua cea mai veche din fișa ei', () => {
  const steps = [{ data: '16.09.2025', actiune: 'înregistrat' }, { data: '20.10.2025', actiune: 'înaintat la Senat' }];
  assert.deepEqual(cameraFiling(sheet({ inregistrat: null, numarSenat: 'L1/2026', timeline: steps })), { on: '2024-03-18' });
  assert.deepEqual(cameraFiling({ inregistrat: '2025-09-17', fisa: { bpi: '490/16.09.2025', timeline: [] } }), { on: '2025-09-16' });
});

test('ziua din fișa Senatului, doar dacă fișa e a proiectului', () => {
  const timeline = [{ date: '2023-12-04', action: 'înregistrat' }, { date: '2023-11-28', action: 'înregistrat la Senat' }];
  assert.equal(senateFiling({ cdepNr: 'PL-x 176/2024', timeline }, 'plx-176-2024'), '2023-11-28');
  assert.equal(senateFiling({ cdepNr: 'PL-x 17/2022', timeline }, 'plx-176-2024'), null);
  assert.equal(senateFiling(null, 'plx-176-2024'), null);
});

test('filedOn: registrul întâi; fără fișă, nicio zi', () => {
  assert.equal(filedOn({ slug: 'plx-176-2024', chamber: 'camera', registered: '2024-03-18' }), readFilings()['plx-176-2024'].on);
  assert.equal(filedOn({ slug: 'plx-1-1990', chamber: 'camera', registered: '1990-01-01' }, { items: {} }), null);
  assert.equal(filedOn({ slug: 'b1-2026', chamber: 'senat', registered: '2026-02-02' }, { items: {} }), '2026-02-02');
});
