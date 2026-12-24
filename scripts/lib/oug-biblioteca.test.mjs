import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { apiText, docLines, publishedText } from './oug-biblioteca.mjs';
import { ougText } from './mo-pdf.mjs';

const DOCS = JSON.parse(fs.readFileSync(new URL('./fixtures/oug-biblioteca.json', import.meta.url), 'utf8'));
const item = (n, date, mo) => ({ slug: `oug-${n}-${date.slice(0, 4)}`, n, year: Number(date.slice(0, 4)), date, title: 'privind ceva', mo });
const read = (slug, date) => publishedText(DOCS[slug], item(Number(slug.split('-')[1]), date));

test('textul primei publicări: articolele, semnăturile și ziua, fără resturile copiei', () => {
  const r = read('oug-88-2025', '2025-12-23');
  assert.equal(r.ok, true);
  assert.match(r.text, /^Având în vedere/);
  assert.match(r.text, /\nArticolul I\nOrdonanța de urgență a Guvernului nr\. 108\/2022/);
  assert.match(r.text, /București, 23 decembrie 2025\. Nr\. 88\.$/, 'copiile din scriptogre se încheie cu „<div”');
});

test('„Articolul XXXVI^1”, ajuns în copie pe două rânduri, e pus la loc', () => {
  assert.match(read('oug-47-2026', '2026-11-26').text, /\nArticolul XXXVI\^1\n/);
});

test('altă ordonanță, altă zi: nu luăm textul', () => {
  assert.match(publishedText(DOCS['oug-88-2025'], item(87, '2025-12-23')).reason, /e al ordonanței nr\. 88/);
  assert.match(read('oug-88-2025', '2025-12-24').reason, /altă zi, 23 decembrie 2025/);
  // În Monitor scrie „București, 3 februarie 2020”, la o ordonanță din 2021: rămâne de văzut de om.
  assert.match(read('oug-5-2021', '2021-02-03').reason, /altă zi, 3 februarie 2020/);
});

test('un text pe jumătate e lăsat deoparte, cu motivul', () => {
  assert.equal(read('oug-135-2024', '2024-11-21').reason, 'biblioteca noastră: lipsește anexa');
  assert.equal(read('oug-45-1999', '1999-04-13').reason, 'biblioteca noastră: lipsește anexa', 'ordonanțele vechi n-au „București, …. Nr. …”');
  assert.equal(read('oug-84-2024', '2024-06-28').reason, 'biblioteca noastră: o formulă sau un tabel e imagine');
  const good = DOCS['oug-88-2025'];
  const cut = { ...good, items: good.items.map((it) => ({ ...it, u: { ...it.u, blocks: it.u.blocks.filter((b) => !/MINISTRU|București, \d/.test(b.text ?? '')) } })) };
  assert.match(publishedText(cut, item(88, '2025-12-23')).reason, /se oprește înaintea semnăturilor/);
  assert.match(publishedText({ ...good, completeness: { annexes: 'missing' } }, item(88, '2025-12-23')).reason, /document separat/);
});

test('forma consolidată și republicările nu sunt textul adoptat', () => {
  assert.equal(publishedText({ ...DOCS['oug-88-2025'], kind: 'consolidated' }, item(88, '2025-12-23')).ok, false);
  assert.equal(publishedText({ ...DOCS['oug-88-2025'], era: 1 }, item(88, '2025-12-23')).ok, false);
});

test('butonul de pliere al portalului rupe rândul; punctele unui formular rămân', () => {
  const doc = { items: [{ k: 'u', id: 'art-1', u: { kind: 'articol', label: 'Articolul 1', blocks: [{ text: 'a) unu; ... b) doi. ...' }, { t: 'table', rows: [['Nr.\ncrt.', 'Suma'], ['1.', '5']] }, { text: 'Subsemnatul, posesor al C.I. nr. ... din ... declar' }] } }] };
  assert.deepEqual(docLines(doc), ['Articolul 1', 'a) unu;', 'b) doi.', 'Nr. crt. | Suma', '1. | 5', 'Subsemnatul, posesor al C.I. nr. ... din ... declar']);
});

test('ougText: capul ca al portalului, cu „bis”, fără titlu sau fără Monitor când nu le știm', () => {
  const o = { n: 133, date: '2010-12-28', title: '', text: 'Articolul 1' };
  assert.equal(ougText(o, { number: 894, bis: true, date: '2010-12-30' }), 'ORDONANȚĂ DE URGENȚĂ nr. 133 din 28 decembrie 2010 EMITENT GUVERNUL ROMÂNIEI\nPublicat în\nMONITORUL OFICIAL nr. 894 bis din 30 decembrie 2010\nArticolul 1');
  assert.equal(ougText({ ...o, title: 'privind ceva' }, null), 'ORDONANȚĂ DE URGENȚĂ nr. 133 din 28 decembrie 2010 privind ceva EMITENT GUVERNUL ROMÂNIEI\nArticolul 1');
});

test('fără copia locală, textul vine pe bucăți de la /acte/api, cu aceleași verificări', async () => {
  const mo = { number: 1201, bis: false, date: '2025-12-24' };
  const it = item(88, '2025-12-23', mo);
  const units = DOCS['oug-88-2025'].items.map(({ id, u }) => ({ id, label: u.label, text: u.blocks.map((b) => b.text).join('\n') }));
  const asked = [];
  const reply = (over = {}) => async (url) => {
    asked.push(url);
    const at = units.findIndex((u) => u.id === new URL(url).searchParams.get('de_la'));
    const from = Math.max(0, at);
    return { available: true, act: { cite: 'Ordonanța de urgență a Guvernului nr. 88/2025' }, form: { kind: 'published', era: 0 }, label: 'Forma publicată în Monitorul Oficial nr. 1201 din 24 decembrie 2025, după Portalul Legislativ.', completeness: { annexes: 'ok' }, units: units.slice(from, from + 1), next_unit: units[from + 1]?.id ?? null, ...over };
  };
  const r = await apiText(reply(), 'https://x/api', it);
  assert.equal(r.ok, true);
  assert.equal(asked.length, units.length);
  assert.equal(r.text, publishedText(DOCS['oug-88-2025'], it).text);
  assert.match((await apiText(reply(), 'https://x/api', { ...it, mo: { ...mo, number: 120 } })).reason, /alt act/);
  assert.match((await apiText(reply({ units: [{ id: 'art-1', label: 'Articolul 1', text: '…', text_truncated: true }] }), 'https://x/api', it)).reason, /prea lung/);
  assert.match((await apiText(async () => null, 'https://x/api', it)).reason, /nu are textul/);
});
