import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPressArticle, pressArticle, pressMention, stanceCounts, stanceLine } from '../../src/lib/press.ts';

const reader = (o = {}) => ({ stance: 'supportive', stanceP: 0.9, source: 'local_news', sourceP: 0.9, about: 0.9, release: 0.1, ...o });
const item = (models, o = {}) => ({ url: 'https://x.ro/un-proiect-de-lege-nou', title: 't', outlet: 'X', domain: 'x.ro', publishedAt: '2026-12-15', decision: { models }, ...o });

test('pressArticle: doi din trei de acord dau poziția', () => {
  const a = pressArticle(item({ glide: reader(), d3: reader(), luna: reader({ stance: 'neutral' }) }), true, 't');
  assert.equal(a.stance, 'supportive');
  assert.equal(a.release, false);
});

test('pressArticle: un singur cititor nu dă nicio etichetă (PL-x 786/2026: „3 critice” venea doar de la d3-ultra)', () => {
  const critic = pressArticle(item({ d3: reader({ stance: 'critical', stanceP: 0.99 }) }), true, 't');
  assert.equal(critic.stance, null);
  const comunicat = pressArticle(item({ d3: reader({ release: 0.99 }) }), true, 't');
  assert.equal(comunicat.release, false);
});

test('pressArticle: un comunicat preluat e „doar comunicat”, fără poziție, și nu intră la poziții', () => {
  const r = reader({ release: 0.8 });
  const a = pressArticle(item({ glide: r, d3: r, luna: reader({ release: 0.2 }) }), true, 't');
  assert.equal(a.release, true);
  assert.equal(a.stance, null, 'nici „susținere”, deși toți trei spun așa');
  assert.equal(stanceCounts([a]).supportive, 0);
});

test('același comunicat al CCIR (B616/2026) are aceeași etichetă la b1tv.ro, dcbusiness.ro și evz.ro', () => {
  for (const release of [[0.64, 0.02, 0.9], [0.61, 0.97, 0.94], [0.55, 0.02, 0.9]]) {
    const [glide, luna, d3] = release.map((r) => reader({ release: r }));
    assert.equal(pressArticle(item({ glide, luna, d3 }), true, 't').release, true);
  }
});

test('un articol care doar pomenește proiectul nu e printre cele despre proiect', () => {
  // economedia.ro, „Dacă Parlamentul ar fi o companie…”: pomenește B616/2026 într-un paragraf.
  const raw = item({ d3: reader({ stance: 'critical', about: 0.001 }) });
  assert.equal(pressArticle(raw, true, 't'), null);
  assert.equal(pressMention(raw, 't').domain, 'x.ro');
  assert.equal(pressMention(item({ d3: reader() }), 't'), null, 'cel despre proiect nu apare și aici');
  assert.equal(pressMention({ ...raw, decision: undefined }, 't'), null, 'cel necitit rămâne la articole');
});

test('o publicație din afara listei apare doar citită de doi cititori și dacă nu e o preluare', () => {
  const agg = reader({ source: 'aggregator' });
  assert.equal(pressArticle(item({ d3: reader() }), false, 't'), null);
  assert.equal(pressArticle(item({ d3: agg, glide: agg }), false, 't'), null);
  assert.ok(pressArticle(item({ d3: reader(), glide: agg }), false, 't'));
});

test('reclamele marcate și paginile cu mai multe articole nu sunt presă', () => {
  const no = [
    ['https://observatornews.ro/advertoriale/p-de-la-5000-la-25000-de-lei-cum-se-schimba-conditiile-unui-credit-in-functie-de-suma-674271.html', 'De la 5.000 la 25.000 de lei'],
    ['https://observatornews.ro/bani/credite-674271.html', '(P) De la 5.000 la 25.000 de lei: cum se schimbă condițiile unui credit'],
    ['https://agerpres.ro/comunicate/183', 'AGERPRES • Actualizează lumea'],
    ['https://www.ct100.ro/category/investigatii', 'Investigații'],
    ['https://expressdebanat.ro/actualitate/national', 'Național - Express de Banat'],
    ['https://epochtimes-romania.com/', 'AUR vrea să condiţioneze accesul la funcţiile de conducere'],
  ];
  for (const [url, title] of no) assert.equal(isPressArticle({ url, title }), false, url);
  const yes = [
    ['https://www.cotidianul.ro/?p=1026366', 'AUR propune o lege pentru victimele violenței domestice'],
    ['https://www.gandul.ro/politica/aur-proiect-deplasari-mirabela-gradinaru-21035347/amp', 'AUR vrea să-i interzică'],
    ['https://www.sfin.ro/fumatul-in-masina', 'Proiect pentru interzicerea fumatului în mașină'],
    ['https://www.realitatea.net/stiri/social/amenzi-de-pana-la-20000-de-lei-pentru-publicitatea-ilegala-cine-risca-sanctiunile-zlv0yu', 'Amenzi pentru publicitatea ilegală'],
    ['https://agerpres.ro/comunicate/2026/10/17/comunicat-de-presa---alianta-pentru-unirea-romanilor--1604062', 'Comunicat de presă - Alianța pentru Unirea Românilor'],
  ];
  for (const [url, title] of yes) assert.equal(isPressArticle({ url, title }), true, url);
});

test('linia din antet spune ce relatează articolele, nu ce crede publicația', () => {
  assert.equal(stanceLine({ critical: 3, supportive: 1, neutral: 5, mixed: 0 }), '3 cu critici, 1 cu susținere');
});
