import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assemble } from './pdf-text.mjs';

// Rezultatele MinerU și Tesseract din .cache/ocr pentru două PDF-uri (paginile întregi, ca assemble să aibă vocabularul
// documentului): expunerea de motive a lui B658/2026, a cărei p. 4 e un tabel de semnături scris de mână pe o scanare
// pătată, și forma inițiatorului lui PL-x 280/2026, a cărei p. 1 MinerU o citește fără literele kkk) și lll).
const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'ocr-check');
const load = (name) => JSON.parse(fs.readFileSync(path.join(FIXTURES, name), 'utf8'));
const quiet = (fn) => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return fn();
  } finally {
    console.warn = warn;
  }
};
const clone = (x) => JSON.parse(JSON.stringify(x));

test('checkPage: tabelul de semnături citit de MinerU rămâne, cu titlul pe care MinerU l-a sărit luat de la Tesseract (B658/2026, p. 4)', () => {
  const { mineru, tesseract } = load('b658-2026-em.json');
  const res = quiet(() => assemble(mineru, tesseract, 'b658'));
  assert.deepEqual(res.fallbacks, []);
  assert.equal(res.method, 'mineru');
  const title = res.markdown.indexOf('Tabel - Propunere legislativă pentru modificarea și completarea Legii nr. 223/2015');
  const table = res.markdown.indexOf('<table>');
  assert.ok(title > 0 && table > title, 'titlul vine înaintea tabelului');
  for (const name of ['GODESCU LOHEL', 'TOADER ELENA-LAURA', 'JONESCU TUDOR', 'VIDRA VLAD-AVDREI']) assert.ok(res.markdown.includes(name), name);
  // Gunoiul lui Tesseract de pe scanare nu ajunge în text.
  assert.ok(!res.markdown.includes('TIMER ELEVA'));
});

test('checkPage: pe un tabel de semnături, un paragraf tipărit pe care MinerU nu-l are tot trimite pagina la Tesseract', () => {
  const { mineru, tesseract } = load('b658-2026-em.json');
  const tess = [...tesseract];
  tess[3] += '\nPentru considerentele expuse, se propune adoptarea Propunerii legislative pentru modificarea și completarea Legii privind pensiile militare de stat, în forma anexată.\n';
  const res = quiet(() => assemble(mineru, tess, 'b658'));
  assert.deepEqual(res.fallbacks.map((f) => f.page), [4]);
});

test('checkPage: regula tabelelor de semnături cere antetul cu semnătura; alt tabel cu titlul lipsă merge la Tesseract ca înainte', () => {
  const { mineru, tesseract } = load('b658-2026-em.json');
  const pages = clone(mineru);
  const body = pages[3].blocks[0].content[0];
  body.content = body.content.replace('Semnătura', 'Observații');
  const res = quiet(() => assemble(pages, tesseract, 'b658'));
  assert.deepEqual(res.fallbacks.map((f) => f.page), [4]);
});

test('checkPage: pagina din care MinerU a sărit rânduri de text e luată tot de la Tesseract (PL-x 280/2026, p. 1)', () => {
  const { mineru, tesseract } = load('plx-280-2026-fi.json');
  const res = quiet(() => assemble(mineru, tesseract, 'plx-280'));
  const p1 = res.fallbacks.find((f) => f.page === 1);
  assert.match(p1?.reason ?? '', /a sărit \d+ rânduri de text/);
  assert.ok(res.text.includes('kkk)'));
});
