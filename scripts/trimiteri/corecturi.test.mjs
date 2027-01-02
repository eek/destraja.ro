// Corecturile propuse pentru greșelile verificate: numerele libere, fraza rămasă la fel în rest, locul nou care există în lege.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TEST_ACTE_DIR } from './paths.mjs';
import { anchorSeg, continueList, freeAfter, freeAfterLive, insertedSegs, renumberHeader } from './numerotare.mjs';
import { likeness } from './succesoare.mjs';
import { ATENTIE, CAZURI, CHEI, RASPUNSURI } from './corecturi-reguli.mjs';
import { CORECTURI, applyChanges, checkCorrection, conflict, createReader, excerpt, numbers, restUnchanged, signature } from './corecturi.mjs';
import { applyAnswers, needsReading, parseAnswers } from './citire-corecturi.mjs';

/** Antetul renumerotat, cum îl face corecturi.mjs. */
const renumber = (header, target, taken) => {
  const kind = target.split('/').at(-1).split('-')[0];
  const asked = insertedSegs(header, target);
  const anchor = anchorSeg(header, kind);
  const free = freeAfter(anchor, taken, asked.length);
  return renumberHeader(header, asked.map((s, i) => [s, free.units[i]]), [anchor, free.anchor]);
};

describe('numărul unei prevederi noi', () => {
  it('alin. (5) luat: numărul celui dinainte, cu indice', () => {
    const r = renumber('1. La articolul 663, după alineatul (4) se introduce un nou alineat, alin. (5), cu următorul cuprins:', 'art-663/alin-5', ['alin-4', 'alin-5']);
    assert.equal(r.text, '1. La articolul 663, după alineatul (4) se introduce un nou alineat, alin. (4^1), cu următorul cuprins:');
  });
  it('(1^1) luat: trece după el și ia (1^2)', () => {
    const r = renumber('1. La articolul 22, după alineatul (1) se introduce un nou alineat, alin. (1^1), cu următorul cuprins:', 'art-22/alin-1^1', ['alin-1', 'alin-1^1', 'alin-2']);
    assert.equal(r.text, '1. La articolul 22, după alineatul (1^1) se introduce un nou alineat, alin. (1^2), cu următorul cuprins:');
  });
  it('un șir de articole rămâne șir', () => {
    const r = renumber('9. După articolul 36, se introduc șase noi articole, art. 36^1 – 36^6, cu următorul cuprins:', 'art-36^1', ['art-36', 'art-36^1', 'art-36^2', 'art-36^3', 'art-37']);
    assert.equal(r.text, '9. După articolul 36^3, se introduc șase noi articole, art. 36^4 – 36^9, cu următorul cuprins:');
  });
  it('litera nouă, fără să atingă articolul și alineatul din antet', () => {
    const r = renumber('3. La art. 91, alin. (3), după lit. c) se introduce o nouă literă, lit. d), care va avea următorul cuprins:', 'art-91/alin-3/lit-d', ['lit-a', 'lit-b', 'lit-c', 'lit-d']);
    assert.equal(r.text, '3. La art. 91, alin. (3), după lit. c) se introduce o nouă literă, lit. c^1), care va avea următorul cuprins:');
  });
  it('un număr abrogat nu se dă din nou', () => {
    assert.deepEqual(freeAfter('art-18', ['art-18', 'art-18^1', 'art-18^2', 'art-18^3']), { anchor: 'art-18^3', units: ['art-18^4'] });
  });
  it('nu adaugă după un text abrogat, dar nici nu-i dă numărul din nou', () => {
    const live = (...dead) => (s) => !dead.includes(s);
    assert.deepEqual(freeAfterLive('art-18', ['art-18', 'art-18^1', 'art-18^2', 'art-18^3', 'art-19'], live('art-18^2', 'art-18^3')), { anchor: 'art-18^1', units: ['art-18^4'] });
    assert.deepEqual(freeAfterLive('pct-22', ['pct-20', 'pct-21', 'pct-22', 'pct-23'], live('pct-22')), { anchor: 'pct-21', units: ['pct-21^1'] });
    assert.deepEqual(freeAfterLive('alin-2', ['alin-1', 'alin-2', 'alin-2^1'], live(), 2), { anchor: 'alin-2^1', units: ['alin-2^2', 'alin-2^3'] });
    assert.equal(freeAfterLive('alin-1', ['alin-1', 'alin-2'], live('alin-1')), null);
  });
  it('la sfârșitul listei, după un text abrogat, continuă numerotarea celuilalt proiect', () => {
    assert.deepEqual(continueList('pct-22', ['pct-21', 'pct-22'], ['pct-23']), { anchor: 'pct-23', units: ['pct-24'] });
    assert.equal(continueList('pct-22', ['pct-21', 'pct-22', 'pct-23'], ['pct-24']), null);
    assert.equal(continueList('pct-22', ['pct-21', 'pct-22'], []), null);
    assert.equal(continueList('lit-x', ['lit-y', 'lit-x'], ['lit-z']), null);
  });
  it('numărul legii din antet nu se ia drept articol', () => {
    const h = 'Art. I Legea nr. 61/1993 privind alocația de stat pentru copii se completează după articolul 3 cu un nou articol, articolul 3^1, cu următorul cuprins:';
    const r = renumber(h, 'art-3^1', ['art-3', 'art-3^1']);
    assert.match(r.text, /Legea nr\. 61\/1993 .* după articolul 3\^1 cu un nou articol, articolul 3\^2/);
    assert.ok(restUnchanged(h, r.text, r.changes));
  });
});

describe('fraza corectată', () => {
  it('se schimbă doar ce scrie la schimbări', () => {
    const before = 'potrivit Legii nr.263/2010 privind sistemul unitar de pensii publice, cu modificările ulterioare';
    const changes = [['Legii nr.263/2010 privind sistemul unitar de pensii publice', 'Legii nr. 360/2023 privind sistemul public de pensii']];
    const after = applyChanges(before, changes);
    assert.ok(restUnchanged(before, after, changes));
    assert.ok(!restUnchanged(before, after.replace('ulterioare', 'următoare'), changes));
  });
  it('un text care apare de două ori nu se înlocuiește pe ghicite', () => {
    assert.throws(() => applyChanges('art. 5 și art. 5', [['art. 5', 'art. 6']]), /apare de 2 ori/);
  });
  it('un paragraf lung se taie la margine de cuvânt, cu schimbarea înăuntru', () => {
    const par = `${'cuvânt '.repeat(200)}art. 7 din lege ${'alt '.repeat(200)}`.trim();
    const cut = excerpt(par, [['art. 7 din lege', 'art. 8 din lege']]);
    assert.match(cut, /^… cuvânt .*art\. 7 din lege .* …$/);
  });
  it('recunoaște un text aproape la fel', () => {
    const a = 'Dispozițiile art. 4 din Codul penal sunt aplicabile și atunci când, în urma unei decizii a Curții Constituționale, o faptă nu mai întrunește elementele constitutive';
    assert.ok(likeness(a, a.replace('o faptă', 'o faptă determinată')) > 0.8);
    assert.ok(likeness(a, 'Cuantumul bursei sociale se aprobă prin hotărâre a Guvernului, la propunerea ministerului') < 0.2);
  });
});

describe('proiecte care cer același număr', () => {
  const ask = { 'plx-2-2026': 'alin. (4)', 'b9-2026': 'alin. (4)', 'plx-7-2026': 'alineate, alin. (4) și (5)' };
  const body = { 'plx-2-2026': 'Trotinetele se înmatriculează la primăria din localitate.', 'b9-2026': 'Bursa de merit se dă elevilor cu medii mari, în fiecare lună.', 'plx-7-2026': 'Cabinetele medicale trimit rapoarte despre vaccinuri și rețete.' };
  const R = {
    unit: (_, uid) => ({ status: uid === 'art-70/alin-4' ? 'missing' : 'ok' }),
    taken: () => ['alin-1', 'alin-2', 'alin-3'],
    point: (slug) => ({ text: `1. La articolul 70, după alineatul (3) se introduce un nou ${/^alineate/.test(ask[slug]) ? ask[slug] : `alineat, ${ask[slug]}`}, cu următorul cuprins: „${body[slug]}”` }),
  };
  const bill = (slug, registered) => ({ slug, bill_id: slug.replace(/^plx-(\d+)-/, 'Pl-x $1/').replace(/^b(\d+)-/, 'B$1/'), unit_label: 'Art. I pct. 1', registered });
  const c = (...bills) => ({ conflict_kind: 'concurrent_insert_collision', divergent_texts: true, target: { slug: 'oug-195-2002', unit_id: 'art-70/alin-4' }, bills });
  const a = bill('plx-2-2026', '2026-02-10');
  const b = bill('b9-2026', '2026-01-20');
  const d = bill('plx-7-2026', '2026-03-01');
  const first = (k) => k.propuneri[0];

  it('începe cu cel depus primul, chiar dacă a ajuns mai târziu la Cameră', () => {
    const k = conflict(R, c(a, b), (x) => (x === a ? '2025-10-01' : x.registered));
    assert.equal(k.fel, 'variante');
    assert.equal(first(k).titlu, 'Numere diferite');
    assert.equal(first(k).ce, 'Dacă trece întâi Pl-x 2/2026, depus primul, el păstrează alin. (4). B9/2026 primește alin. (3^1).');
    assert.deepEqual(first(k).texte.map((t) => t.proiect), ['b9-2026']);
    assert.ok(k.cine);
  });
  it('fără toate zilele de depunere, nu spune cine a fost primul', () => {
    const k = conflict(R, c(a, b), (x) => (x === a ? null : x.registered));
    assert.equal(first(k).ce, 'Dacă trece întâi B9/2026, el păstrează alin. (4). Pl-x 2/2026 primește alin. (3^1).');
  });
  it('trei proiecte: fiecare cu numerele lui, fără suprapuneri', () => {
    const k = conflict(R, c(a, b, d), (x) => x.registered);
    assert.equal(first(k).ce, 'Dacă trece întâi B9/2026, depus primul, el păstrează alin. (4). Pl-x 2/2026 primește alin. (3^1), iar Pl-x 7/2026 primește alin. (3^2) și (3^3).');
    assert.match(first(k).texte[1].dupa, /după alineatul \(3\^1\) se introduce .* alin\. \(3\^2\) și \(3\^3\)/);
  });
  it('numărul luat și în lege: toate primesc numere noi', () => {
    const k = conflict({ ...R, taken: () => ['alin-3', 'alin-4'] }, c(a, b), (x) => x.registered);
    assert.equal(first(k).ce, 'Numărul e luat și în lege, deci toate iau numere noi. Dacă trec în ordinea în care au fost depuse, B9/2026 primește alin. (3^1), iar Pl-x 2/2026 primește alin. (3^2).');
  });
  it('scrie un șir de numere pe scurt', () => {
    assert.equal(numbers(['lit-u^1']), 'lit. u^1)');
    assert.equal(numbers(['art-6^2', 'art-6^3', 'art-6^4']), 'art. 6^2-6^4');
  });
});

describe('verificarea automată', () => {
  const R = createReader({ acteDir: TEST_ACTE_DIR });
  const row = { id: 'PM-X', propozitie: 'Se aplică art. 2 din Legea nr. 263/2010 privind sistemul unitar de pensii publice.', unde: 'art. 1', proiect: 'guv-test' };
  const c = { id: 'PM-X', tip: 'minister', row };
  const make = (to) => {
    const schimbari = [['art. 2 din Legea nr. 263/2010 privind sistemul unitar de pensii publice', to]];
    return { propuneri: [{ texte: [{ unde: 'art. 1', proiect: 'guv-test', inainte: row.propozitie, dupa: applyChanges(row.propozitie, schimbari), schimbari }] }], surse: [] };
  };
  it('oprește o trimitere nouă la un articol care nu există', () => {
    assert.match(checkCorrection(R, c, make('art. 9999 din Legea nr. 227/2015')).join(), /nu are art-9999/);
  });
  it('oprește un act pe care biblioteca nu îl are', () => {
    assert.match(checkCorrection(R, c, make('Legea nr. 9999/2024')).join(), /nu e în bibliotecă/);
  });
  it('lasă una care există', () => {
    assert.deepEqual(checkCorrection(R, c, make('art. 291 alin. (1) din Legea nr. 227/2015')), []);
  });
  it('oprește o frază care nu e în proiect', () => {
    const k = make('art. 291 alin. (1) din Legea nr. 227/2015');
    assert.match(checkCorrection(R, { ...c, row: { ...row, propozitie: 'Alt text.' } }, k).join(), /fraza nu e în text/);
  });
});

describe('registrul de corecturi', () => {
  const data = JSON.parse(fs.readFileSync(CORECTURI, 'utf8'));
  it('fiecare corectură spune de ce și din ce lege, iar variantele, cine hotărăște', () => {
    for (const [id, k] of Object.entries(data.cazuri)) {
      assert.ok(k.deCe && k.propuneri.length && k.surse.length && k.cheie, id);
      if (k.fel !== 'corectura') assert.ok(k.cine, id);
      if (k.fel === 'variante') assert.ok(k.propuneri.some((p) => p.texte.length), id);
    }
  });
  it('fraza nouă e cea veche cu schimbările scrise lângă ea', () => {
    for (const [id, k] of Object.entries(data.cazuri))
      for (const t of k.propuneri.flatMap((p) => p.texte)) if (t.schimbari[0][0] !== t.inainte) assert.ok(restUnchanged(t.inainte, t.dupa, t.schimbari), id);
  });
  it('nu rămâne o corectură publicabilă pe care al doilea model a găsit-o greșită', () => {
    for (const [id, k] of Object.entries(data.cazuri)) assert.notEqual(k.verificat.parere === 'gresit' && !k.verificat.raspuns, true, id);
  });
  it('regulile scrise de mână trimit la cazuri care există', () => {
    for (const r of Object.values(CAZURI)) if (r.la) assert.ok(CAZURI[r.la]);
    for (const id of [...Object.keys(CAZURI), ...Object.keys(ATENTIE), ...Object.keys(RASPUNSURI)]) assert.ok(CHEI[id], id);
  });
});

describe('citirea de către al doilea model', () => {
  it('înțelege răspunsul cu sau fără ``` și sare peste ce nu cunoaște', () => {
    assert.equal(parseAnswers('```json\n[{"id":"BV-1","parere":"corect","motiv":"x"},{"id":"BV-2","parere":"poate"}]\n```').length, 1);
    assert.deepEqual(parseAnswers('nu știu'), []);
  });
  it('o corectură schimbată se citește din nou, una neschimbată nu', () => {
    const k = { fel: 'corectura', deCe: 'a', propuneri: [] };
    assert.equal(signature(k), signature({ ...k, surse: [1] }));
    assert.notEqual(signature(k), signature({ ...k, deCe: 'b' }));
  });
  it('trece părerea în registru doar la cazurile care există', () => {
    const d = { cazuri: { 'BV-1': { verificat: {} } } };
    assert.equal(applyAnswers(d, [{ id: 'BV-1', parere: 'corect', motiv: 'da' }, { id: 'BV-9', parere: 'corect' }], { model: 'm', day: '2027-01-01' }), 1);
    assert.deepEqual(d.cazuri['BV-1'].verificat, { model: 'm', parere: 'corect', motiv: 'da', citit: '2027-01-01' });
  });
  it('o alegere între două proiecte, fără text propus, nu se trimite la citit', () => {
    assert.equal(needsReading({ tip: 'suprapunere' }, { fel: 'decizie' }), false);
    assert.equal(needsReading({ tip: 'suprapunere' }, { fel: 'variante' }), true);
  });
});
