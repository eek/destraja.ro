import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { candidates, matchOf, siblings, textShare, titleShare } from './guvern-publicat.mjs';

// Ordine și proiecte reale ale Ministerului Sănătății, din decembrie 2026.
const { acte, proiecte } = JSON.parse(fs.readFileSync(new URL('./fixtures/guvern-publicat.json', import.meta.url), 'utf8'));
const act = (slug) => acte.find((a) => a.slug === slug);
const draft = (id) => proiecte.find((p) => p.slug.endsWith(id));
const match = (p, acts = acte) => matchOf(candidates(p, acts).map((a) => ({ act: a, share: textShare(p.text, a.text, siblings(a, acts).map((s) => s.text)) })));

test('rezidențiat: proiectul din 14 decembrie a devenit Ordinul MS nr. 700/2026, din Monitorul din 16 decembrie', () => {
  const p = draft('301e0b');
  assert.deepEqual(candidates(p, acte).map((a) => a.slug), ['ordin-ms-700-2026']);
  // Ordinul modificat (1.462/2026) e actul soră: metodologia lui nu dovedește nimic.
  assert.deepEqual(siblings(act('ordin-ms-700-2026'), acte).map((a) => a.slug), ['ordin-ms-1462-2026']);
  const found = match(p);
  assert.equal(found.act.slug, 'ordin-ms-700-2026');
  assert.ok(found.share > 0.7, String(found.share));
});

test('prețurile medicamentelor: alt ordin cu același titlu nu e proiectul, oricât de asemănător', () => {
  const p = draft('ee5eab');
  const same = act('ordin-ms-596-2026');
  // Titlul e identic, iar Ordinul nr. 596 a apărut la două zile după proiect. Dar ordinul „intră în vigoare în luna
  // decembrie 2026”, iar proiectul „începând cu 1 ianuarie 2027”: e alt act.
  assert.ok(titleShare(p.titlu, same.title) > 0.95);
  assert.deepEqual(candidates(p, acte).map((a) => a.slug), ['ordin-ms-596-2026', 'ordin-ms-640-2026']);
  assert.equal(match(p), null);
  // Fără actele surori, formula comună ar fi trecut drept dovadă.
  assert.ok(textShare(p.text, same.text, []) > 0.7);
});

test('un act apărut înaintea consultării nu poate fi proiectul', () => {
  assert.deepEqual(candidates(draft('676210'), acte), []);
});

test('un ordin al altui minister, altă lege citată sau alt fel de act nu sunt candidați', () => {
  const p = draft('301e0b');
  const good = act('ordin-ms-700-2026');
  assert.equal(candidates(p, [{ ...good, issuers: ['Ministerul Finanțelor'] }]).length, 0);
  assert.equal(candidates(p, [{ ...good, title: good.title.replace('1.462/5.761/2026', '1.463/5.761/2026') }]).length, 0);
  assert.equal(candidates(p, [{ ...good, kind: 'hg' }]).length, 0);
  assert.equal(candidates({ ...p, tip: 'altul' }, [good]).length, 0);
  // La Energie, un ordin ANRE nu e al ministerului.
  const energie = (issuer) => candidates({ ...p, sursa: 'me' }, [{ ...good, issuers: [issuer] }]).length;
  assert.deepEqual([energie('Ministerul Energiei'), energie('Autoritatea Națională de Reglementare în Domeniul Energiei')], [1, 0]);
});

test('doi candidați buni sau un text prea scurt: nu spunem nimic', () => {
  const a = act('ordin-ms-700-2026');
  assert.equal(matchOf([{ act: a, share: 0.8 }, { act: act('ordin-ms-596-2026'), share: 0.6 }]), null);
  assert.equal(matchOf([]), null);
  assert.equal(textShare('un text scurt', a.text, []), 0);
});
