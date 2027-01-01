// Câte un test pentru fiecare cauză de semnalare falsă găsită la prima verificare a celor 102 proiecte ale ministerelor
// (1 ianuarie 2027), cu textul care a înșelat-o.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TEST_ACTE_DIR } from './paths.mjs';
import { openStore } from './store.mjs';
import { buildActIndex } from './resolver.mjs';
import { isActList, isHistoricalOrRetrospectiveRef, lostSuperscript, repealedFromBelow, runBillLint } from './lint-bills.mjs';
import { articleAt, consultation, draftCitari, faultOrigin, ministryCases, orderAct, reflow } from './ministere.mjs';
import { applyVerdict, passage, refreshCases } from './verify-ministere.mjs';

const store = openStore(TEST_ACTE_DIR);
const actIndex = buildActIndex(store.meta);

/** Semnalările pentru un text de proiect, cu legile din arhiva mică a testelor. */
const lint = (text, { day = null, slug = 'guv-test-20261201-000000' } = {}) => {
  const clean = reflow(text);
  const cit = draftCitari(slug, clean, actIndex);
  const meta = { slug, billId: slug, title: 'Proiect de test', chamber: 'guvern', stage: 'proiect Guvern', registered: '2026-12-01', pending: true };
  return runBillLint({ acteDir: TEST_ACTE_DIR, sources: [{ slug, meta, cit, text: clean, missingRefs: true, day }], files: false, log: () => {} }).findings;
};

describe('textul unui proiect', () => {
  it('lipește rândurile rupte ale unei trimiteri, fără să facă un alineat din „(11) din …”', () => {
    assert.equal(reflow('potrivit art. 5 alin.\n(11) din Legea nr. 95/2006\nse aplică.'), 'potrivit art. 5 alin. (11) din Legea nr. 95/2006 se aplică.');
  });
  it('recunoaște cifra ridicată rămasă pe rând separat', () => {
    assert.match(reflow('La articolul 20, alineatul (3\n4\n) se modifică'), /alineatul \(3\^4\) se modifică/);
    assert.match(reflow('prevăzute la art. 20 1 , din lege'), /art\. 20\^1/);
  });
  it('nu ia numărul paginii drept cifră ridicată', () => {
    assert.ok(!/\^/.test(reflow('conform art. 7.\n\n 12 \n\nArt. 8. - Se aprobă.')));
  });
  it('unește litera ț despărțită de font: „Ordonan ța”', () => {
    assert.match(reflow('Ordonan ța de urgență a Guvernului nr. 115/2011'), /^Ordonanța de urgență/);
  });
  it('vede articolul scris fără punct: „Art.13 Legea nr. …”', () => {
    assert.match(reflow('Art.13 Legea nr. 207/2015 privind Codul de procedură fiscală se modifică'), /^Art\.13\. - Legea/);
  });
});

describe('ce nu e o greșeală', () => {
  it('o listă de acte dintr-un tabel de inventar nu trimite la ele', () => {
    assert.ok(isActList('Hotărârea Guvernului nr. 982/1998; Ordonanța de urgență a Guvernului nr. 1/2017; Legea nr. 213/1998;'));
    assert.ok(!isActList('Se aplică potrivit Legii nr. 213/1998; Legea nr. 15/1990; Legea nr. 18/1991;'));
  });
  it('„repartizate în baza art. 253 din Legea nr. 1/2011” vorbește despre trecut', () => {
    assert.ok(isHistoricalOrRetrospectiveRef('cadrele didactice repartizate pe perioada viabilității postului în baza art. 253 din Legea nr. 1/2011'));
    assert.ok(!isHistoricalOrRetrospectiveRef('bursele se acordă potrivit art. 253 din Legea nr. 1/2011'));
  });
  it('un ordin nu poate abroga o ordonanță: nota portalului e greșită', () => {
    assert.ok(repealedFromBelow({ kind: 'og' }, { broken_by_slug: 'ordin-1066-2025' }));
    assert.ok(!repealedFromBelow({ kind: 'hg' }, { broken_by_slug: 'hg-12-2017' }));
    assert.ok(!repealedFromBelow({ kind: 'lege' }, { broken_by_slug: 'oug-57-2019' }));
  });
  it('„alin. (41)” când legea are alin. (4^1) e o cifră ridicată pierdută', () => {
    const has = (u) => u === 'art-20/alin-4^1';
    assert.ok(lostSuperscript('art-20/alin-41', has));
    assert.ok(!lostSuperscript('art-20/alin-42', has));
  });
  it('un articol care schimbă normele aprobate printr-o hotărâre nu schimbă articolele hotărârii', () => {
    const cit = draftCitari('x', 'Art. I. - Normele metodologice de aplicare a Legii nr. 95/2006, aprobate prin Hotărârea Guvernului nr. 1.391/2006, se modifică după cum urmează:\n1. La articolul 2, alineatul (1) se abrogă.\n', actIndex);
    assert.equal(cit.acts.length, 0);
  });
  it('referatul de aprobare lipit după proiect nu e parte din el', () => {
    const cit = draftCitari('x', 'Art. 1. - Se aprobă regulamentul de mai jos, anexă.\n\nREFERAT DE APROBARE\nArt. 2. - Potrivit Legii nr. 571/2003 privind Codul fiscal, se acordă scutiri.', actIndex);
    assert.ok(!JSON.stringify(cit).includes('571/2003'));
  });
});

describe('verificarea unui proiect', () => {
  it('găsește trimiterea la o lege abrogată', () => {
    const f = lint('Art. 1. - Contribuțiile se calculează potrivit prevederilor art. 6 din Legea nr. 263/2010 privind sistemul unitar de pensii publice.');
    assert.deepEqual(f.map((x) => [x.check, x.target.slug]), [['bill_introduces_broken_ref', 'lege-263-2010']]);
  });
  it('un proiect publicat se compară cu legea din ajunul publicării', () => {
    const text = 'Art. 1. - Contribuțiile se calculează potrivit prevederilor art. 6 din Legea nr. 263/2010 privind sistemul unitar de pensii publice.';
    assert.equal(lint(text, { day: '2023-06-01' }).length, 0);
  });
});

describe('ce spunem despre o semnalare', () => {
  it('desparte greșeala proiectului de legea schimbată după ce a fost pus în consultare', () => {
    const at = (on) => faultOrigin({ target: {}, blame: { broken_on: on } }, '2026-12-15');
    assert.deepEqual(at('2026-03-02'), { origine: 'a-proiectului', cand: '2026-03-02' });
    assert.deepEqual(at('2026-12-20'), { origine: 'lege-noua', cand: '2026-12-20' });
    assert.equal(faultOrigin({ target: {}, blame: { blame_source: 'never_present_in_versions' } }, '2026-12-15').origine, 'a-proiectului');
    assert.equal(faultOrigin({ target: {}, blame: {} }, '2026-12-15').origine, 'nesigur');
  });
  it('spune dacă se mai pot trimite propuneri', () => {
    assert.deepEqual(consultation({ termen: '2027-01-10' }, '2027-01-01'), { stare: 'deschisa', pana: '2027-01-10' });
    assert.deepEqual(consultation({ termen: '2026-12-31', termenEstimat: true }, '2027-01-01'), { stare: 'incheiata', pana: '2026-12-31', estimat: true });
    assert.deepEqual(consultation({ termen: '2027-01-10', publicatCa: { slug: 'oug-54-2026', data: '2026-12-29' } }, '2027-01-01'), { stare: 'publicat', act: 'oug-54-2026', pe: '2026-12-29' });
  });
  it('numește articolul din anexă, cu alineatul, și articolul cu care începe propoziția', () => {
    const text = 'ANEXĂ\nArt. 7. - Posturile se publică.\nArt. 8. - (1) Norma se stabilește anual.\n(2) Posturile se constituie conform art. 165.\nArt. 9. - (1) Pensiile nu se actualizează.';
    assert.equal(articleAt(text, 'Posturile se constituie conform art. 165.'), 'art. 8 alin. (2)');
    assert.equal(articleAt(text, 'Art. 9. - (1) Pensiile nu se actualizează.'), 'art. 9 alin. (1)');
    assert.equal(articleAt(text, 'Nu e în text.'), null);
  });
  it('două litere citate în aceeași propoziție sunt o singură greșeală', () => {
    const f = (u) => ({ check: 'bill_introduces_broken_ref', bill: { slug: 'g' }, target: { slug: 'lege-141-2025', unit_id: u }, quote: 'conform art. 165 lit. b), e)' });
    const c = ministryCases([f('art-165/lit-e'), f('art-165/lit-b')]);
    assert.equal(c.length, 1);
    assert.equal(c[0].cheie, 'bill_introduces_broken_ref|g|lege-141-2025|art-165/lit-b,art-165/lit-e');
  });
});

describe('ordinele', () => {
  it('un ordin se recunoaște după ziua din Monitorul Oficial, nu după număr', () => {
    const asked = [];
    const index = { publishedAct: (...a) => (asked.push(a), { id: 1 }) };
    orderAct('Ordinul ministrului sănătății nr. 1.500/2009 privind aprobarea Regulamentului, publicat în Monitorul Oficial al României, Partea I, nr. 873 din 15 decembrie 2009, cu modificările ulterioare', index);
    assert.deepEqual(asked, [[['ordin'], '1.500', 2009, '2009-12-15']]);
    assert.equal(orderAct('Ordinul nr. 1.500/2009 se modifică', index), null);
  });
});

describe('registrul', () => {
  const c = { cheie: 'k', check: 'bill_introduces_broken_ref', bill: { slug: 'g', title: 'T' }, target: { slug: 'lege-1-2011', cite: 'Legea nr. 1/2011' }, prevederi: ['art-5'], unde: 'art. 1', quote: 'q', origine: 'a-proiectului', consultare: { stare: 'deschisa' } };
  it('primește doar ce confirmă modelul, cu o notă', () => {
    const reg = { cazuri: [], respinse: [] };
    assert.equal(applyVerdict(reg, c, { verdict: 'TP' }, { model: 'm', day: '2027-01-01' }), null);
    assert.equal(applyVerdict(reg, c, { verdict: 'unclear', note: 'n' }, { model: 'm', day: '2027-01-01' }), null);
    assert.equal(applyVerdict(reg, c, { verdict: 'TP', note: 'n' }, { model: 'm', day: '2027-01-01' }), 'tp');
    assert.equal(applyVerdict(reg, c, { verdict: 'FP', reason: 'r' }, { model: 'm', day: '2027-01-01' }), 'fp');
    assert.equal(reg.cazuri[0].id, 'PM-0001');
    assert.equal(reg.respinse.length, 1);
  });
  it('ține minte ziua în care greșeala a dispărut din proiect', () => {
    const reg = { cazuri: [{ cheie: 'k', proiect: 'g' }], respinse: [] };
    const projects = new Map([['g', { termen: '2027-01-10' }]]);
    refreshCases(reg, [], projects, '2027-01-02');
    refreshCases(reg, [], projects, '2027-01-03');
    assert.equal(reg.cazuri[0].disparutPe, '2027-01-02');
    refreshCases(reg, [{ cheie: 'k' }], projects, '2027-01-04');
    assert.equal(reg.cazuri[0].disparutPe, undefined);
  });
  it('dă modelului propoziția cu ce e în jurul ei', () => {
    assert.equal(passage('aaaa PROPOZIȚIA bbbb', 'PROPOZIȚIA', 3), 'aa PROPOZIȚIA bb');
  });
});
