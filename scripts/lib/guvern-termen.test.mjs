import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addWorkdays, deadline, deadlineRule, isoDate } from './guvern-termen.mjs';

// Pagina MF: meniul, firimiturile și fraza despre propuneri, fără niciun punct între ele.
const MF =
  'Planificare strategică pe termen mediu - 2025-2031 Priorități strategice și planuri de acțiune ale MF Programul de guvernare ' +
  'RO e-Factura Media --> Comunicate de presă Contact Căutare null Breadcrumb Proiecte de acte normative proiecte-acte-normative - ' +
  'Acasa propuneri transparenta decizionala Propunerile, sugestiile şi opiniile cu privire la proiectele de acte normative, pot fi ' +
  'transmise la adresa de e-mail: publicinfo@mfinante.gov.ro , în termen de 10 zile calendaristice de la data publicării pe site. ' +
  'Asset Publisher RSS Proiect Hotărâre pentru modificarea Hotărârii Guvernului nr.1094/2025';

test('MF: regula începe la fraza despre propuneri, nu la „termen mediu” din meniu', () => {
  assert.deepEqual(deadlineRule(MF), {
    days: 10,
    workdays: false,
    text: 'Propunerile, sugestiile şi opiniile cu privire la proiectele de acte normative, pot fi transmise la adresa de e-mail: publicinfo@mfinante.gov.ro , în termen de 10 zile calendaristice de la data publicării pe site.',
  });
  assert.equal(deadline('2026-12-15', deadlineRule(MF)).termen, '2026-12-25');
});

test('zile lucrătoare, a 10-a zi și o dată anume', () => {
  const mmap = deadlineRule('Acasă Transparență. Cetățenii, instituțiile și organizațiile interesate pot transmite opinii/propuneri în termen de 10 zile lucrătoare de la data publicării pe site.');
  assert.equal(mmap.days, 10);
  assert.equal(mmap.workdays, true);
  assert.match(mmap.text, /^Cetățenii, instituțiile/);

  const mmap2 = deadlineRule('Regulamentul aprobat prin Ordinul nr. 1106/2018. Persoanele interesate pot formula propuneri și observații în termen de maximum 10 zile de la data postării pe site. Persoana de contact: X.');
  assert.equal(mmap2.text, 'Persoanele interesate pot formula propuneri și observații în termen de maximum 10 zile de la data postării pe site.');

  const ms = deadlineRule('Persoana de contact: X. Termenul limita pana la care se pot face propuneri este cea de a 10-a zi de la data introducerii pe site a textului proiectului.');
  assert.equal(ms.days, 10);
  assert.equal(ms.ordinal, true);
  assert.match(ms.text, /^Termenul limita/);
  // A 10-a zi, cu ziua publicării ca prima: publicat pe 16 decembrie, ultima zi e 25 decembrie.
  assert.equal(deadline('2026-12-16', ms).termen, '2026-12-25');
  assert.equal(deadline('2026-12-15', mmap2).termen, '2026-12-25');

  const dated = deadlineRule('Dezbatere publică. Propunerile se pot trimite până la data de 11 noiembrie 2026, la adresa de e-mail.');
  assert.equal(dated.date, '2026-11-11');
  assert.equal(deadline('2026-11-02', dated).termen, '2026-11-11');
});

test('fără cuvânt-cheie înainte, numărul de zile nu e o regulă; fără regulă, minimul legal', () => {
  assert.equal(deadlineRule('Programul durează 30 zile. Nimic despre consultare.'), null);
  const d = deadline('2026-12-18', null);
  assert.equal(d.termen, '2026-12-28');
  assert.equal(d.termenEstimat, true);
});

test('zilele lucrătoare sar peste weekend și sărbători', () => {
  // Vineri 18 decembrie 2026 + 5 zile lucrătoare: 21, 22, 23, 24, (25 și 26 libere, 27 duminică) 28.
  assert.equal(addWorkdays('2026-12-18', 5), '2026-12-28');
  assert.equal(isoDate('2 Noiembrie 2026'), '2026-11-02');
  assert.equal(isoDate('29.10.2026'), '2026-10-29');
});
