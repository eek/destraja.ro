import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addWorkdays, consultationFacts, contactEmail, deadline, deadlineRule, isoDate, workdayAfter } from './guvern-termen.mjs';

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

test('o perioadă: ultima zi e a doua dată, nu publicarea plus numărul de zile', () => {
  const rule = (s) => deadlineRule(`Propunerile cu privire la acest proiect pot fi transmise ${s}`);
  assert.equal(rule('în termen de 5 zile calendaristice de la data publicării pe site ( 06.11.2026 – 10.11.2026 )').date, '2026-11-10');
  assert.equal(rule('în perioada: 17.11 – 26.11.2026').date, '2026-11-26');
  // Perioada în care stă proiectul pe pagină, fără nimic despre propuneri înaintea ei, nu e un termen.
  assert.equal(deadlineRule('Publicat în perioada 07.12.2026 – 21.01.2027 Ordin'), null);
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

test('„a 10-a zi”: arătăm ziua mai apropiată și spunem că regula se poate citi și altfel', () => {
  const ms = deadlineRule('Termenul limita pana la care se pot face propuneri este cea de a 10-a zi de la data introducerii pe site a textului proiectului de act normativ.');
  const d = deadline('2026-12-18', ms);
  assert.equal(d.termen, '2026-12-27');
  assert.equal(d.termenPrudent, true);
  assert.equal('termenPrudent' in deadline('2026-12-15', deadlineRule(MF)), false);
});

test('promptul primește fraza ministerului și interdicția de a comenta durata (guv-ms-20261218-563bb9)', () => {
  const rule = 'Termenul limita pana la care se pot face propuneri este cea de a 10-a zi de la data introducerii pe site a textului proiectului de act normativ.';
  const facts = consultationFacts({ publicat: '2026-12-18', termen: '2026-12-27', termenRegula: rule, termenPrudent: true });
  assert.match(facts, /2026-12-27, după regula de pe pagina ministerului: „Termenul limita/);
  assert.match(facts, /ministerul nu spune dacă numără și ziua publicării/);
  assert.match(facts, /Nu scrie nicăieri câte zile ține consultarea/);
  assert.match(consultationFacts({ publicat: '2026-10-26', termen: '2026-11-05', termenRegula: 'nespecificat', termenEstimat: true }), /pagina ministerului nu-l spune; am socotit 2026-11-05/);
});

test('adresa pentru propuneri: și când vine după numele direcției și al persoanei de contact (guv-mmap-20261207-b5c378)', () => {
  const text =
    'Cetățenii și instituțiile interesate pot transmite opinii/propuneri/sugestii, în termen de 10 zile lucrătoare de la data publicării, la Ministerul Mediului, Apelor și Pădurilor, ' +
    'Direcția Generală Management Financiar, Investiții și Logistică.\nPersoana de contact este dna. Cristina Păun, consilier, Direcția Generală Management Financiar, Investiții și Logistică, ' +
    'telefon: 021/4089567, e-mail: cristina.paun@mmediu.ro .\nAtașamente';
  assert.equal(contactEmail(text), 'cristina.paun@mmediu.ro');
  assert.equal(contactEmail('Contact: secretariat@ms.ro. Propunerile pot fi transmise pe adresa:propuneri@ms.ro, Termenul limita'), 'propuneri@ms.ro');
  assert.equal(contactEmail('Fără adresă despre propuneri.'), null);
});

test('termenul dintr-o zi nelucrătoare ține până la prima zi lucrătoare (Codul civil, art. 2.554)', () => {
  assert.equal(workdayAfter('2026-12-25'), '2026-12-28'); // vineri, Crăciunul, apoi sâmbătă și duminică
  assert.equal(workdayAfter('2026-12-26'), '2026-12-28');
  assert.equal(workdayAfter('2026-12-27'), '2026-12-28');
  assert.equal(workdayAfter('2027-01-01'), '2027-01-04');
  assert.equal(workdayAfter('2027-01-06'), '2027-01-08'); // Boboteaza și Sfântul Ioan, una după alta
  assert.equal(workdayAfter('2026-12-31'), null); // joi, zi lucrătoare
  assert.equal(workdayAfter('2026-12-28'), null);
});
