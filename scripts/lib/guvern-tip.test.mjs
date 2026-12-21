import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actType, analysisOrder } from './guvern-tip.mjs';

test('tipul vine din antetul textului, nu din titlul de pe pagina ministerului', () => {
  // guv-ms-20261209-d76119: titlul spune „Hotărâre”, documentul e o ordonanță de urgență.
  assert.equal(actType('Formă refăcută la proiectul de Hotărâre a Guvernului privind stabilirea cadrului instituțional', '', '1\n\nOrdonanță de Urgență\n\nprivind stabilirea cadrului instituțional'), 'OUG');
  assert.equal(actType('Proiect', '', '1\nCABINET MINISTRU\n\nO R D I N\nprivind aprobarea Metodologiei-cadru'), 'ordin');
  assert.equal(actType('Proiect', '', 'GUVERNUL ROMÂNIEI\n\n\nHOTĂRÂRE\npentru aprobarea'), 'HG');
  assert.equal(actType('Proiect', '', '1\nL E G E A\nbugetului asigurărilor sociale de stat pe anul 2027'), 'lege');
});

test('un act numit în titlu după „privind”, „pentru” sau „în baza” nu e felul proiectului', () => {
  // guv-mf-20261216-2ec0ca: un ghid, nu o hotărâre.
  assert.equal(actType('Proiect Ghidul solicitantului elaborat în baza Hotărârii Guvernului nr.643/2026 pentru instituirea unei scheme', '', 'GHIDUL SOLICITANTULUI\n\nelaborat în baza Hotărârii Guvernului nr. 643/2026'), 'altul');
  assert.equal(actType('Ordin pentru modificarea Hotărârii Guvernului nr. 1/2020'), 'ordin');
  assert.equal(actType('Ordonanță pentru modificarea Legii nr. 1/2020'), 'OG');
  assert.equal(actType('Metodologie-cadru privind mobilitatea personalului didactic', 'https://www.edu.ro/cons_pub_PO_mobilitate.pdf', 'Anexă la Ordinul ministrului educației'), 'ordin');
});

test('ordinea analizelor: bugetul de stat înaintea ordinelor de ministru cu termen mai apropiat', () => {
  const p = (slug, tip, publicat, termen) => ({ slug, tip, publicat, termen });
  const list = [
    p('guv-ms-20261218-563bb9', 'ordin', '2026-12-18', '2026-12-27'),
    p('guv-ms-20261216-c6590f', 'HG', '2026-12-16', '2026-12-25'),
    p('guv-mf-20261221-6bf4e2', 'lege', '2026-12-21', '2026-12-31'),
    p('guv-mf-20261216-adb298', 'OUG', '2026-12-16', '2026-12-26'),
  ];
  assert.deepEqual(list.sort(analysisOrder).map((x) => x.tip), ['lege', 'OUG', 'HG', 'ordin']);
});
