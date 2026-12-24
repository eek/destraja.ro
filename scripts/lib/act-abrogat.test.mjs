// Rândul „… a fost abrogată de la …” de pe pagina proiectului (src/lib/act-abrogat-text.ts): node --test scripts/lib/
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-resolve.mjs', import.meta.url);
const { amendsAct, isRepealed, lastText, ownRepeal, repealSentence } = await import('../../src/lib/act-abrogat-text.ts');
const { formatDateRo } = await import('../../src/lib/format.ts');

const TODAY = '2026-12-24';
const lege50 = { slug: 'lege-50-1991', cite: 'Legea nr. 50/1991', by: { slug: 'lege-169-2026', cite: 'Legea nr. 169/2026' }, on: '2026-08-25', published: '2026-08-10' };
const say = (r, filed = null) => repealSentence(r, TODAY, filed, formatDateRo).text;

test('propoziția: trecut, viitor, fără zi, și acordul cu numele actului', () => {
  assert.equal(say(lege50), 'Legea nr. 50/1991 a fost abrogată de la 25 august 2026 prin Legea nr. 169/2026.');
  assert.equal(say({ ...lege50, on: '2027-01-10' }), 'Legea nr. 50/1991 se abrogă de la 10 ianuarie 2027 prin Legea nr. 169/2026.');
  assert.equal(say({ ...lege50, on: null }), 'Legea nr. 50/1991 a fost abrogată prin Legea nr. 169/2026.');
  assert.equal(say({ ...lege50, by: null }), 'Legea nr. 50/1991 a fost abrogată de la 25 august 2026.');
  assert.match(say({ ...lege50, cite: 'Decretul-lege nr. 118/1990' }), /^Decretul-lege nr\. 118\/1990 a fost abrogat de la/);
  assert.ok(isRepealed(lege50, '2026-08-25') && !isRepealed(lege50, '2026-08-24'));
});

test('fără reproș: proiectul depus înainte e spus ca atare, doar când știm amândouă zilele', () => {
  assert.match(say(lege50, '2023-02-01'), / Proiectul a fost depus înainte de apariția legii noi\.$/);
  assert.match(say({ ...lege50, by: { slug: 'oug-4-2026', cite: 'Ordonanța de urgență a Guvernului nr. 4/2026' } }, '2023-02-01'), /ordonanței noi\.$/);
  for (const filed of ['2026-10-01', null]) assert.doesNotMatch(say(lege50, filed), /Proiectul/);
  // Fără ziua apariției, hotărăște ziua abrogării.
  assert.match(say({ ...lege50, published: null }, '2023-02-01'), /înainte de abrogare\.$/);
});

test('propoziția despre depunere urmează ziua arătată (OG nr. 15/2002, abrogată de o lege din 2023 de la 1 octombrie 2026)', () => {
  const og15 = { slug: 'og-15-2002', cite: 'Ordonanța Guvernului nr. 15/2002', by: { slug: 'lege-226-2023', cite: 'Legea nr. 226/2023' }, on: '2026-10-01', published: '2023-07-18' };
  // B545/2026, din 5 octombrie 2026: după abrogare, deci nimic.
  assert.equal(say(og15, '2026-10-05'), 'Ordonanța Guvernului nr. 15/2002 a fost abrogată de la 1 octombrie 2026 prin Legea nr. 226/2023.');
  assert.match(say(og15, '2026-09-30'), / Proiectul a fost depus înainte de abrogare\.$/);
  assert.match(say(og15, '2023-01-10'), / Proiectul a fost depus înainte de apariția legii noi\.$/);
  // În ziua abrogării nu mai e „înainte”; fără zi, doar apariția legii noi contează; o abrogare viitoare n-are nevoie de ea.
  for (const [r, filed] of [[og15, '2026-10-01'], [{ ...og15, on: null }, '2024-05-05'], [{ ...og15, on: '2027-03-01' }, '2024-05-05']]) assert.doesNotMatch(say(r, filed), /Proiectul/);
  assert.equal(say({ ...og15, on: null }, '2023-01-10'), 'Ordonanța Guvernului nr. 15/2002 a fost abrogată prin Legea nr. 226/2023. Proiectul a fost depus înainte de apariția legii noi.');
});

test('abrogarea făcută chiar de proiect sau de ordonanța pe care o aprobă nu e o veste', () => {
  const by = (slug) => ({ ...lege50, by: { slug, cite: slug } });
  assert.ok(ownRepeal(by('lege-223-2026'), { title: 'Proiect de Lege privind trecerea orașului Căzănești', law: '223/2026' }));
  assert.ok(ownRepeal(by('oug-92-2025'), { title: 'Proiect de Lege pentru aprobarea Ordonanţei de urgenţă a Guvernului nr.92/2025 privind ceva', law: null }));
  assert.ok(ownRepeal(by('og-7-2023'), { title: 'Lege privind respingerea Ordonanței Guvernului nr. 7/2023', law: null }));
  // Altă lege, altă ordonanță cu același număr, un titlu care doar pomenește ordonanța.
  assert.ok(!ownRepeal(by('lege-169-2026'), { title: 'Propunere legislativă', law: '223/2026' }));
  assert.ok(!ownRepeal(by('og-92-2025'), { title: 'Proiect de Lege pentru aprobarea Ordonanței de urgență a Guvernului nr. 92/2025', law: null }));
  assert.ok(!ownRepeal(by('oug-92-2025'), { title: 'Propunere legislativă pentru modificarea Ordonanței de urgență a Guvernului nr. 92/2025', law: null }));
});

test('un act doar pomenit nu e un act pe care proiectul îl schimbă', () => {
  const act = (numar, an, instruction, reason = 'instrucțiunea nu numește un articol') => ({ tipAct: 'LEGE', numar, an, reference: '', articles: [], unresolved: [{ reason, instruction }] });
  assert.ok(amendsAct({ ...act('50', '1991', ''), unresolved: [], articles: [{ num: '7', status: 'found' }] }));
  assert.ok(amendsAct({ ...act('50', '1991', ''), unresolved: [], repealed: true }));
  assert.ok(amendsAct(act('350', '2001', 'Legea nr.350/2001 privind amenajarea teritoriului și urbanismul, publicată în Monitorul Oficial al României, Partea I, nr.373 din 10 iulie 2001, cu modificările și completările ulterioare, se modifică după cum urmează:')));
  assert.ok(amendsAct(act('226', '2006', 'La anexa nr. 1 din Legea nr. 226/2006 …', 'anexă')));
  assert.ok(amendsAct(act('263', '2010', '1. După SECȚIUNEA a 4-a se introduce o nouă Secțiune, Secțiunea 4^1, „Pensia moștenită” cu un singur articol, cu următorul cuprins:')));
  assert.ok(!amendsAct(act('134', '1995', 'x) autorizație de înființare - autorizația emisă conform reglementărilor ANRE; y) licența de operare - licența pentru desfășurarea activității…')));
  assert.ok(!amendsAct(act('46', '2008', 'art. Legea nr. 46/2008, republicată, cu modificările și completările ulterioare, a făcut notificare către ocolul silvic, prin care solicită suspendarea recoltării de masă lemnoasă." 14. La articolul 9 litera f) se modifică și va avea următorul cuprins:')));
});

test('„textul în vigoare” devine ultimul text, dinainte de abrogare', () => {
  assert.equal(lastText('nu avem textul în vigoare al articolului.'), 'nu avem ultimul text al articolului, dinainte de abrogare.');
  assert.doesNotMatch(lastText('numerotarea din textul în vigoare sau din rezultat nu e în ordine.'), /în vigoare/);
});
