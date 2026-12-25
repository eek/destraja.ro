import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { senateOutcome, voteLine } = await import('../../src/lib/vote-text.ts');

const vote = (over, totals) => ({ chamber: 'senat', question: 'adoptare', result: 'respins', official: '', totals: { pentru: 43, contra: 56, abtineri: 9, prezenti: 108, ...totals }, ...over });

test('voteLine: spune ce s-a pus la vot, nu doar câți au fost „pentru”', () => {
  assert.equal(voteLine(vote(), '7 decembrie 2026'), 'Respins de Senat pe 7 decembrie 2026: 43 pentru, 56 contra, 9 abțineri');
  // Raport de respingere: „pentru” înseamnă pentru respingere (B517/2026).
  assert.equal(voteLine(vote({ question: 'respingere' }, { pentru: 80, contra: 3, abtineri: 26 }), '16 noiembrie 2026'), 'Respins de Senat pe 16 noiembrie 2026: 80 pentru respingere, 3 contra, 26 de abțineri');
  assert.equal(voteLine(vote({ result: 'adoptat' }, { pentru: 101, contra: 0, abtineri: 0 }), '23 noiembrie 2026'), 'Adoptat de Senat pe 23 noiembrie 2026: 101 pentru, 0 contra');
});

test('senateOutcome: rezultatul de pe fișa Camerei, inclusiv adoptarea tacită', () => {
  assert.equal(senateOutcome([{ actiune: 'respinsa de catre Senat' }]), 'Respins de Senat');
  assert.equal(senateOutcome([{ actiune: 'adoptat de Senat ca urmare a depasirii termenului de adoptare, potrivit art.75 alin.(2) teza a III-a din Constitutia României' }]), 'Adoptat tacit de Senat, după expirarea termenului');
  assert.equal(senateOutcome([{ actiune: 'proiectul de lege pentru aprobarea ordonantei adoptat de Senat adoptare cu respectarea prevederilor art.76' }]), 'Adoptat de Senat');
  assert.equal(senateOutcome([{ actiune: 'înregistrat la Camera Deputatilor pentru dezbatere' }]), null);
});
