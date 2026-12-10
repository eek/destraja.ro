import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBillVerdict, billKey, buildBillPrompt, gapGuard, preCheck } from './verify-bill-findings.mjs';
import { billNaturalKey } from '../straja-trimiteri-daily.mjs';

const finding = (over = {}) => ({
  id: 'BL-0042',
  check: 'bill_targets_repealed_unit',
  bill: { slug: 'plx-276-2026', bill_id: 'Pl-x 276/2026', form: 'initiator', unit_id: 'art-i/pct-2', unit_label: 'Art. I pct. 2' },
  target: { slug: 'cod-fiscal-2015', cite: 'Codul fiscal (Legea nr. 227/2015)', unit_id: 'art-464/alin-2/lit-h', integrated: 'confirmed', unit_text: 'h) abrogată;' },
  blame: { broken_by_cite: 'Ordonanța Guvernului nr. 6/2026', broken_on: '2026-01-30' },
  quote: '2. La articolul 464, alineatul (2), litera h) se modifică și va avea următorul cuprins:',
  ...over,
});
const pages = { pdf: '/x/data/pdfs/plx-276-2026/forma_initiatorului_pl295.pdf', images: [{ page: 1, path: '/w/p1.png' }, { page: 2, path: '/w/p2.png' }] };

test('cheia e aceeași cu a cozii zilnice, pentru semnalarea brută și pentru rândul din registru', () => {
  const f = finding();
  assert.equal(billKey(f), billNaturalKey(f));
  const row = { check: f.check, bill_slug: f.bill.slug, target_slug: f.target.slug, target_unit_id: f.target.unit_id };
  assert.equal(billKey(row), billNaturalKey(row));
});

test('gapGuard: numerotare cu goluri sau trunchiată în arhivă → om; numerotare întreagă → model', () => {
  assert.match(gapGuard('art-87/alin-11', ['alin-1', 'alin-2', 'alin-3', 'alin-4', 'alin-5', 'alin-6']), /doar până la 6/);
  assert.match(gapGuard('art-128/alin-9', ['alin-1', 'alin-2', 'alin-3', 'alin-11']), /sare de la 3 la 11/);
  assert.equal(gapGuard('art-7/alin-4', ['alin-1', 'alin-2', 'alin-3']), null);
  assert.equal(gapGuard('art-7/lit-e', ['lit-a', 'lit-b', 'lit-c', 'lit-d']), null);
});

test('preCheck: forma neconfirmată ca integrată merge la om (copia veche din auditul de mână)', () => {
  assert.match(preCheck(finding({ target: { ...finding().target, integrated: 'absent' } })), /nu e confirmată/);
  assert.equal(preCheck(finding()), null);
});

test('promptul spune ce știm despre lege și regulile pentru renumerotare', () => {
  const p = buildBillPrompt(finding(), pages);
  assert.match(p, /e abrogată, prin Ordonanța Guvernului nr\. 6\/2026 \(2026-01-30\)/);
  assert.match(p, /pagina 2: \/w\/p2\.png/);
  const c = buildBillPrompt(finding({ check: 'bill_insert_collision', target: { ...finding().target, unit_id: 'art-68/alin-4^3', existing_text: 'Text existent.' } }), pages);
  assert.match(c, /există deja: „Text existent\.”/);
  assert.match(c, /renumerotează/);
});

test('applyBillVerdict publică doar cu pagina arătată și cu notă; FP intră în auto_rejected', () => {
  const audit = { items: [] };
  const opts = { model: 'gemini-test', day: '2026-12-10' };
  assert.equal(applyBillVerdict(audit, finding(), pages, { verdict: 'TP', pdf_page: 7, note: 'x' }, opts), null);
  assert.equal(applyBillVerdict(audit, finding(), pages, { verdict: 'TP', pdf_page: 2, note: '' }, opts), null);
  assert.equal(applyBillVerdict(audit, finding(), pages, { verdict: 'unclear' }, opts), null);
  assert.equal(applyBillVerdict(audit, finding(), pages, { verdict: 'TP', pdf_page: 2, note: 'Pct. 2 modifică lit. h), abrogată.' }, opts), 'tp');
  assert.equal(audit.auto_verified[0].id, 'BV-0001');
  assert.equal(audit.auto_verified[0].pdf_file, 'forma_initiatorului_pl295.pdf');
  assert.equal(audit.auto_verified[0].pdf_pages, '2');
  assert.equal(audit.auto_verified[0].natural_key, billKey(finding()));
  assert.equal(applyBillVerdict(audit, finding({ check: 'bill_insert_collision' }), pages, { verdict: 'FP', reason: 'renumerotare' }, opts), 'fp');
  assert.equal(audit.auto_rejected[0].id, 'BV-0002');
  assert.equal(audit.items.length, 0, 'eșantionul de audit rămâne neatins');
});
