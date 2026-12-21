import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { positionsSummary } = await import('../../src/lib/positions.ts');
const { hasUnnamed, issuerNames, sameIssuer } = await import('../../src/lib/issuers.ts');

const pos = (issuer, stance, o = {}) => ({ issuer, stance, signatories: null, claimed: null, ...o });
const ARC = 'Asociația pentru Relații Comunitare (ARC)';
const FDSC = 'Fundația pentru Dezvoltarea Societății Civile (FDSC)';

test('B616/2026: scrisoarea semnată de peste 1.100 de organizații nu e o singură organizație', () => {
  const s = positionsSummary([
    pos(`${ARC} și peste 1.100 de organizații neguvernamentale semnatare`, 'retragere', { claimed: { organizations: 1100, relation: 'peste' } }),
    pos('IMM România', 'sustinere'),
    pos('Salvați Copiii Iași', 'modificare'),
    pos('Federația Patronatelor din Industria Ospitalității din România (FPIOR) și Asociația Patronală RESTO Constanța', 'sustinere'),
    pos('Confederația Patronală Concordia', 'retragere'),
  ]);
  assert.equal(s.line, 'Peste 1.100 de organizații (după document) cer retragerea sau modificarea proiectului; 3 organizații îl susțin');
  assert.deepEqual([s.against, s.againstLabel, s.claimed], [1100, 'peste 1.100', true]);
});

test('semnatari fără număr: nu comparăm numere pentru și împotrivă', () => {
  const s = positionsSummary([pos(`${ARC}, ${FDSC} și organizațiile semnatare`, 'retragere'), pos('IMM România', 'sustinere')]);
  assert.equal(s.line, 'Mai multe organizații cer retragerea proiectului; altele îl susțin');
  assert.equal(s.againstLabel, null);
});

test('lista numărată de noi: fiecare organizație o dată, chiar dacă e și emitent', () => {
  const s = positionsSummary([
    pos(FDSC, 'modificare', { removesProvisions: true, signatories: { organizations: 3, individuals: 0, names: ['Fundația pentru Dezvoltarea Societății Civile', 'Asociația A', 'Asociația B'] } }),
  ]);
  assert.equal(s.line, '3 organizații cer eliminarea unor prevederi');
  assert.equal(positionsSummary([pos('Confederația Patronală Concordia', 'retragere')]).line, 'Confederația Patronală Concordia cere retragerea proiectului');
  assert.equal(positionsSummary([]).line, null);
});

test('emitenții unui document comun, despărțiți; un nume cu virgule rămâne întreg', () => {
  assert.equal(issuerNames('Alianța „A Patra Putere”, ActiveWatch, Centrul pentru Jurnalism Independent (CJI), PEN România').length, 4);
  assert.deepEqual(issuerNames(`${ARC}, ${FDSC} și organizațiile neguvernamentale semnatare`), ['asociatia pentru relatii comunitare', 'fundatia pentru dezvoltarea societatii civile']);
  assert.equal(issuerNames('Sindicatul Național din Comerț, Turism și Servicii').length, 1);
  assert.equal(issuerNames('Camera de Comerț și Industrie a României (CCIR)').length, 1);
  assert.equal(hasUnnamed('Camera de Comerț și Industrie a României (CCIR)'), false);
});

test('sameIssuer: aceeași scrisoare ARC, cu trei nume; FPIOR cu RESTO, cu două', () => {
  const arc = [`${ARC} și peste 1.100 de organizații neguvernamentale semnatare`, `${ARC}, ${FDSC} și organizațiile neguvernamentale semnatare`, `${ARC}, ${FDSC} și organizațiile semnatare`];
  assert.ok(sameIssuer(arc[0], arc[1]) && sameIssuer(arc[1], arc[2]) && sameIssuer(arc[0], arc[2]));
  const fpior = 'Federația Patronatelor din Industria Ospitalității din România (FPIOR)';
  assert.ok(sameIssuer(`${fpior} și RESTO`, `${fpior} și Asociația Patronală RESTO Constanța`));
  assert.equal(sameIssuer('Colegiul Consilierilor Juridici București', 'Colegiul Consilierilor Juridici Constanța'), false);
});
