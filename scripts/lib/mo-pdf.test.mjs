import test from 'node:test';
import assert from 'node:assert/strict';
import { moDate, moPdfUrl, ougText, ougsIn, pageLines } from './mo-pdf.mjs';

const it = (str, x, y, size = 10, width = str.length * 5) => ({ str, width, transform: [size, 0, 0, size, x, y] });

test('numerele ridicate se scriu cu ^, ca pe portal: alin. (1^1), nu (11)', () => {
  const items = [it('alin. (1', 30, 471.9, 10, 40), it('1', 70, 473.9, 7.5, 4), it(') se abrogă', 74, 471.9)];
  assert.deepEqual(pageLines(items), ['alin. (1^1) se abrogă']);
});

test('coloanele unui tabel rămân despărțite, iar cuvintele cu alt font nu se lipesc', () => {
  assert.deepEqual(pageLines([it('Bere', 30, 100, 10, 20), it('hl', 120, 100, 10, 10), it('48,4', 200, 100)]), ['Bere | hl | 48,4']);
  assert.deepEqual(pageLines([it('Guvernul României', 30, 100, 10, 80), it('adoptă', 112, 100)]), ['Guvernul României adoptă']);
});

const NUMBER = `PARTEA I
Anul 194 (XXXVIII) — Nr. 1040 Sâmbătă, 19 decembrie 2026
MONITORUL OFICIAL AL ROMÂNIEI, PARTEA I, Nr. 1040/19.XII.2026
2
GUVERNUL ROMÂNIEI
ORDONANȚĂ DE URGENȚĂ
privind unele măsuri
în domeniul pensiilor
Având în vedere că bugetul se aprobă,
ținând seama de termene,
în temeiul art. 115 alin. (4) din Constituție,
Guvernul României adoptă prezenta ordonanță de urgență.
Art. 1. — Se acordă un ajutor pensionarilor
cu venituri mici.
MONITORUL OFICIAL AL ROMÂNIEI, PARTEA I, Nr. 1040/19.XII.2026
3
CAPITOLUL II
Dispoziții finale
Art. 2. — Ajutorul se plătește în anul 2027.
PRIM-MINISTRU
X Y
București, 18 decembrie 2026.
Nr. 59.
ANEXA Nr. 1
Lista județelor
GUVERNUL ROMÂNIEI
HOTĂRÂRE
privind altceva
Art. 1. — Nu e al nostru.
PRIM-MINISTRU
X Y
București, 18 decembrie 2026.
Nr. 1.070.`;

test('ordonanța se ia întreagă, cu anexa ei, fără capetele de pagină și fără actul următor', () => {
  const [oug, ...rest] = ougsIn(NUMBER);
  assert.equal(rest.length, 0);
  assert.equal(oug.n, 59);
  assert.equal(oug.date, '2026-12-18');
  assert.equal(oug.title, 'privind unele măsuri în domeniul pensiilor');
  assert.match(oug.text, /^Având în vedere că bugetul se aprobă,\nținând seama de termene,\n/);
  assert.match(oug.text, /Art\. 1\. — Se acordă un ajutor pensionarilor cu venituri mici\.\nCAPITOLUL II Dispoziții finale\nArt\. 2\. — Ajutorul/);
  assert.match(oug.text, /ANEXA Nr\. 1\nLista județelor$/);
  assert.doesNotMatch(oug.text, /MONITORUL OFICIAL|altceva/);
  assert.match(ougText(oug, { number: 1040, date: '2026-12-19' }), /^ORDONANȚĂ DE URGENȚĂ nr\. 59 din 18 decembrie 2026 privind .*\nPublicat în\nMONITORUL OFICIAL nr\. 1040 din 19 decembrie 2026\n/);
});

test('fără semnătura ei, ordonanța nu se ia: hotărârea de după nu trece drept ordonanță', () => {
  assert.deepEqual(ougsIn(NUMBER.replace('Nr. 59.\n', '')), []);
});

test('ziua numărului vine din capul paginii, iar alt număr e respins', () => {
  assert.equal(moDate(NUMBER, 1040), '2026-12-19');
  assert.equal(moDate(NUMBER, 1041), null);
  assert.equal(moPdfUrl({ number: 73, date: '2027-01-28' }), 'http://86.105.216.122:83/MOfsWeb/2027/0073.pdf');
  assert.equal(moPdfUrl({ number: 73, bis: true, date: '2027-01-28' }), null);
});
