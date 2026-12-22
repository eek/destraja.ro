// Cardul și rândul unui proiect în ediția de alerte (email/alert-bill.mjs): ce arată, linkurile, mărimea și textul simplu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALERT_CSS, alertCard, alertCardText, alertRow, alertRowText, balanceBlock, clip, countdown, gauge, riskStrip } from '../../email/alert-bill.mjs';

const U = 'https://destraja.ro/legi/b711-2026?utm_source=alerte&utm_medium=email&utm_campaign=2026-12-17';
const view = (over = {}) => ({
  id: 'B711/2026',
  title: 'Fără camere și microfoane ascunse în casa oamenilor',
  oneLiner: 'Propunerea întărește protecția locuinței, dar e redactată prea larg.',
  level: 'yellow',
  score: 6.7,
  days: 29,
  until: 'consultare până pe 15 ianuarie',
  deadline: 'mai ai 29 de zile, până pe 15 ianuarie',
  daysShort: 'mai ai 29 de zile',
  urls: { bill: U, kit: `${U}#kit-actiune`, sim: `${U}#simulare`, press: `${U}#presa`, balance: `${U}#bine-rau` },
  models: [
    { key: 'agy', name: 'Gemini', score: 8, level: 'red' },
    { key: 'claude', name: 'Claude', score: 5, level: 'yellow' },
    { key: 'codex', name: 'ChatGPT', score: 7, level: 'red' },
  ],
  agreement: { tone: 'partial', label: 'acord parțial' },
  groups: ['Justiție & Drepturi Civile', 'Toți cetățenii', 'Proprietari & Imobiliare', 'A patra grupă'],
  balance: { good: [3, 2], bad: [3, 2, 1], removes: [], verdict: 'Cu probleme', worst: 'Interzice filmarea și în anchetele pentru terorism.' },
  opinions: [{ name: 'Consiliul Legislativ', short: 'Consiliul Legislativ' }],
  errors: ['Adaugă art. 294¹ în Codul fiscal, dar numărul acesta e deja folosit.'],
  overlaps: [{ label: 'PL-x 715/2026', url: 'https://destraja.ro/camera/plx-715-2026?utm_source=alerte&utm_medium=email&utm_campaign=2026-12-17' }],
  urgency: 'requested',
  press: [{ title: 'Camerele din case', url: 'https://ziar.ro/a', outlet: 'Ziar', date: '16 decembrie', stance: 'Critic' }],
  pressCount: 4,
  simulare: 2,
  note: 'A fost în alerta din 18 noiembrie; acum se închide consultarea.',
  noteShort: 'în alerta din 18 noiembrie',
  ...over,
});

test('alertCard: tot ce ajută la decizie, cu linkurile ediției', () => {
  const html = alertCard(view());
  for (const s of [
    'Risc moderat · 6,7',
    'B711/2026',
    'A fost în alerta din 18 noiembrie',
    'Gemini&nbsp;',
    'acord parțial',
    'Îi privește pe:',
    'Cu probleme',
    'Cel mai grav:',
    'Aviz negativ:',
    'Greșeală în text, confirmată:',
    'Urgență cerută:',
    'PL-x 715/2026',
    'Nou în presă',
    'Încă 3 articole',
    'cum s-ar modifica legea',
    'Trimite o obiecție',
    'Vezi proiectul',
    'de zile rămase',
  ])
    assert.ok(html.includes(s), s);
  // Cel mult trei grupe, ca să încapă pe un rând.
  assert.ok(!html.includes('A patra grupă'));
  // Obiecția duce la formularul de pe pagină; toate linkurile spre site au eticheta ediției.
  assert.ok(html.includes(`href="${U.replaceAll('&', '&amp;')}#kit-actiune"`));
  for (const [, href] of html.matchAll(/href="(https:\/\/destraja\.ro[^"]*)"/g)) assert.match(href, /utm_source=alerte&amp;utm_medium=email&amp;utm_campaign=2026-12-17/);
  // HTML de e-mail: fără imagini, scripturi sau SVG, iar culoarea benzii de sus rămâne și în tema întunecată.
  assert.doesNotMatch(html, /<(img|script|svg)\b/);
  assert.match(html, /class="lt-surface lt-top-yellow"/);
  assert.match(ALERT_CSS, /\.lt-top-yellow \{ border-top-color:#dd9c12 !important; \}/);
  // Un card cu de toate rămâne mic: Gmail taie ediția întreagă de la ~102 KB.
  assert.ok(Buffer.byteLength(html) < 9000, `${Buffer.byteLength(html)} B`);
});

test('alertCard: fără date în plus, doar esențialul; riscul redus pune proiectul înaintea părerii', () => {
  const html = alertCard(view({ level: 'green', score: 2.3, balance: null, opinions: [], errors: [], overlaps: [], urgency: null, press: [], pressCount: 0, simulare: 0, note: null, groups: [] }));
  for (const s of ['Cel mai grav', 'Aviz negativ', 'Greșeală', 'Urgență', 'Nou în presă', 'Pe pagina lui', 'Îi privește pe']) assert.ok(!html.includes(s), s);
  assert.ok(html.indexOf('Vezi proiectul') < html.indexOf('Spune-ți părerea'));
  assert.ok(!html.includes('Trimite o obiecție'));
  assert.ok(Buffer.byteLength(html) < 5500, `${Buffer.byteLength(html)} B`);
});

test('alertCard: fără articole noi, numărul articolelor din presă stă lângă „cum s-ar modifica legea”', () => {
  const html = alertCard(view({ press: [], pressCount: 4 }));
  assert.match(html, /Pe pagina lui: .*cum s-ar modifica legea<\/a> · <a [^>]*#presa"[^>]*>4 articole în presă<\/a>/);
});

test('gauge: zonele de risc și porțiunea plină dintre scorurile modelelor', () => {
  const widths = (html) => [...html.matchAll(/<td width="([\d.]+)%" height="10" bgcolor="(#[0-9a-f]+)"/g)].map((m) => [Number(m[1]), m[2]]);
  // 5–8: plin de la 5 la 6,8 (moderat), apoi de la 6,8 la 8 (ridicat).
  const w = widths(gauge(view().models, 6.7));
  assert.equal(Math.round(w.reduce((n, [x]) => n + x, 0)), 100);
  assert.deepEqual(w, [
    [38, '#e4f1e7'],
    [12, '#f9efd6'],
    [18, '#dd9c12'],
    [12, '#d0372b'],
    [20, '#fbe8e5'],
  ]);
  // Scoruri egale: o bandă îngustă, nu nimic.
  const same = widths(gauge([3, 3, 3].map((score) => ({ score })), 3));
  assert.deepEqual(same.find(([, c]) => c === '#3b8a52'), [4, '#3b8a52']);
});

test('balanceBlock: două bucăți, binele și răul după importanță, și problema cea mai gravă', () => {
  const html = balanceBlock(view().balance, `${U}#bine-rau`);
  // 3 + 2 = 5 bine, 3 + 2 + 1 = 6 rău.
  assert.match(html, /<td width="45.5%" height="8" bgcolor="#3b8a52">/);
  assert.match(html, /<td width="54.5%" height="8" bgcolor="#d0372b">/);
  assert.match(html, /2 bune<\/span> · <span[^>]*>3 rele/);
  assert.equal(balanceBlock(null, U), '');
});

test('countdown: zilele rămase, cu „Azi” și „Mâine” în ultimele zile', () => {
  assert.match(countdown(0), />Azi<\/span><br><span[^>]*>ultima zi</);
  assert.match(countdown(1), />Mâine<\/span>/);
  assert.match(countdown(2), />2<\/span><br><span[^>]*>zile rămase</);
  assert.match(countdown(29), />29<\/span><br><span[^>]*>de zile rămase</);
});

test('alertRow: scorul, titlul și semnalele pe un rând', () => {
  const html = alertRow(view({ level: 'red', score: 7.4 }));
  assert.match(html, /▲&nbsp;7,4/);
  for (const s of ['mai ai 29&nbsp;de zile', 'aviz negativ: Consiliul Legislativ', 'greșeală confirmată în text', 'urgență cerută', 'aceeași prevedere ca PL-x 715/2026', '4 articole în presă', 'în alerta din 18 noiembrie'])
    assert.ok(html.includes(s), s);
  assert.ok(Buffer.byteLength(html) < 1500);
});

test('riskStrip: bara doar când sunt cel puțin două niveluri', () => {
  assert.equal(riskStrip({ red: 0, yellow: 7, green: 0 }, 'x'), '');
  const html = riskStrip({ red: 1, yellow: 3, green: 6 }, 'Cele 10 proiecte noi, după risc');
  assert.match(html, /width="10%"[^>]*bgcolor="#d0372b"/);
  assert.match(html, /▲<\/span>&nbsp;<strong[^>]*>1<\/strong>&nbsp;ridicat/);
});

test('textul simplu: cardul are toate rândurile, rândul scurt doar ce trebuie', () => {
  const text = alertCardText(view());
  for (const s of [
    '- Fără camere și microfoane ascunse în casa oamenilor',
    '  Risc moderat 6,7 · B711/2026 · mai ai 29 de zile, până pe 15 ianuarie',
    '  A fost în alerta din 18 noiembrie; acum se închide consultarea.',
    '  Modelele: Gemini 8,0 · Claude 5,0 · ChatGPT 7,0 (acord parțial)',
    '  Îi privește pe: Justiție & Drepturi Civile, Toți cetățenii, Proprietari & Imobiliare',
    '  Ce e bine și ce strică: Cu probleme (2 bune, 3 rele). Cel mai grav:',
    '  Aviz negativ: Consiliul Legislativ',
    '  În presă: Camerele din case (Ziar, critic) https://ziar.ro/a',
    `  Cum s-ar modifica legea: ${U}#simulare`,
    `  Trimite o obiecție: ${U}#kit-actiune`,
    `  Vezi proiectul: ${U}`,
  ])
    assert.ok(text.includes(s), s);
  assert.doesNotMatch(text, /<|&nbsp;|&amp;/);
  assert.equal(
    alertRowText(view({ opinions: [], errors: [], overlaps: [], urgency: null, pressCount: 0, noteShort: null })),
    `- Fără camere și microfoane ascunse în casa oamenilor\n  Risc moderat 6,7 · B711/2026 · mai ai 29 de zile, până pe 15 ianuarie\n  ${U}`,
  );
});

test('clip: taie la un cuvânt, cu „…”', () => {
  assert.equal(clip('scurt', 10), 'scurt');
  assert.equal(clip('Nu există un termen total cert, iar completările nu au limite.', 30), 'Nu există un termen total…');
});
