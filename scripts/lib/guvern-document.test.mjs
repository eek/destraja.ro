import { test } from 'node:test';
import assert from 'node:assert/strict';
import { docHtmlText, docxXmlText } from './guvern-document.mjs';
import { supText } from './pdf-untrusted.mjs';

const r = (t, sup = false) => `<w:r>${sup ? '<w:rPr><w:vertAlign w:val="superscript"/></w:rPr>' : ''}<w:t>${t}</w:t></w:r>`;

test('docx: cifra ridicată rămâne indice, nu se lipește de număr', () => {
  // guv-me-20261216-da1f9f: „alin. (1^1)” se citea „alin. (11)”.
  assert.equal(docxXmlText(`<w:p>${r('alineatele (1')}${r('1', true)}${r(') și (1')}${r('2', true)}${r(')')}</w:p>`).trim(), 'alineatele (1^1) și (1^2)');
});
test('docx: un indice din două bucăți e un singur număr, iar textul șters la revizie nu intră', () => {
  assert.equal(docxXmlText(`<w:p>${r('art. 7')}${r('1', true)}${r('0', true)}${r(' rămâne')}<w:del><w:r><w:delText> se abrogă</w:delText></w:r></w:del></w:p>`).trim(), 'art. 7^10 rămâne');
});
test('docx: literele ridicate (note, „m²” scris cu literă) nu devin indici', () => {
  assert.equal(docxXmlText(`<w:p>${r('nota')}${r('a', true)}</w:p>`).trim(), 'notaa');
});
test('doc vechi: <sup> din textutil devine indice', () => {
  assert.equal(docHtmlText('<html><body><p>art. 94<sup><span>1</span></sup> alin. (2)</p></body></html>').trim(), 'art. 94^1 alin. (2)');
});

const item = (str, y, h) => ({ str, transform: [h, 0, 0, h, 0, y] });
test('pdf: o cifră mică și ridicată e indice, iar rândul continuă după ea', () => {
  assert.equal(supText([item('alin. (1', 700, 12), item('1', 704, 7), item(') se modifică', 700, 12)]), 'alin. (1^1) se modifică');
});
test('pdf: numărul paginii și rândul următor nu sunt indici', () => {
  assert.equal(supText([item('art. 7', 700, 12), item('12', 680, 12)]), 'art. 7\n12');
});
