// „Cum s-ar modifica legea” (src/lib/simulare.ts): citirea instrucțiunilor, textul dintre ghilimele, îmbinarea în
// textul în vigoare doar când e exactă (altfel „proposal_only”, cu motivul), numerele ca șiruri („76^1”, „(1^1)”) și
// diferențele cuvânt cu cuvânt. La sfârșit, pe toate proiectele din data/: fiecare rând nou ajunge întocmai în articol.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

register('./ts-resolve.mjs', import.meta.url);
const { parseInstruction, quotedText, simulateBill, diffWords, diffArticle, fold, prep } = await import('../../src/lib/simulare.ts');
const { simulateSlug, getSimulare, getSimulareFile } = await import('../../src/lib/simulare-data.ts');
const { INLINE_CHARS, articleChars, inlineKeys, keyOf } = await import('../../src/lib/simulare-split.ts');

// ─── Instrucțiunile ──────────────────────────────────────────────────────────────────────────────────────────────

const ok = (head) => {
  const p = parseInstruction(head);
  assert.ok(p.ok, `${head} → ${p.reason}`);
  return p;
};
const bad = (head) => {
  const p = parseInstruction(head);
  assert.equal(p.ok, false, head);
  return p.reason;
};

test('alineat înlocuit, cu numerele ca șiruri', () => {
  const p = ok('La articolul 76^1, alineatul (2) se modifică și va avea următorul cuprins:');
  assert.equal(p.op, 'alineat_inlocuit');
  assert.deepEqual(p.nums, ['76^1']);
  assert.deepEqual(p.target, { kind: 'par', ids: ['2'] });
  const q = ok('La articolul 5, alineatul (1^1) se modifică și va avea următorul cuprins:');
  assert.deepEqual(q.target.ids, ['1^1']);
});

test('alineate introduse după o ancoră, cu interval și numărul spus în cuvinte', () => {
  const p = ok('La articolul 5, după alineatul (5) se introduc trei noi alineate, alin. (5^1)-(5^3), cu următorul cuprins:');
  assert.equal(p.op, 'alineat_introdus');
  assert.equal(p.anchor, '5');
  assert.deepEqual(p.target.ids, ['5^1', '5^2', '5^3']);
  assert.equal(bad('La articolul 5, după alineatul (2) se introduc două noi alineate, alin. (3)-(5), cu următorul cuprins:'), 'numere_diferite');
  // Un interval între numere de alt fel nu-l ghicim.
  assert.equal(parseInstruction('La articolul 5, după alineatul (4) se introduc două noi alineate, alin. (5)-(5^1), cu următorul cuprins:').ok, false);
});

test('alte ordini ale cuvintelor', () => {
  const p = ok('Alineatul (3) al articolului 68 se modifică și va avea următorul cuprins:');
  assert.deepEqual([p.op, p.nums, p.target.ids], ['alineat_inlocuit', ['68'], ['3']]);
  const q = ok('După alin. (2) al art. 10 se introduce un nou alineat, alin. (2^1), cu următorul cuprins:');
  assert.deepEqual([q.op, q.nums, q.anchor, q.target.ids], ['alineat_introdus', ['10'], '2', ['2^1']]);
  const r = ok('La articolul 7, alineatul (2)^1 se modifică și va avea următorul cuprins:');
  assert.deepEqual(r.target.ids, ['2^1']);
});

test('litere: înlocuite, introduse, abrogate, cu intervale', () => {
  const p = ok('La articolul 7 alineatul (2), literele f)-h) se modifică și vor avea următorul cuprins:');
  assert.deepEqual([p.op, p.target], ['litera_inlocuita', { kind: 'let', par: '2', ids: ['f', 'g', 'h'] }]);
  const q = ok('La articolul 140^2, după litera c) se introduce o nouă literă, lit. c^1), cu următorul cuprins:');
  assert.deepEqual([q.op, q.nums, q.anchor, q.target.ids], ['litera_introdusa', ['140^2'], 'c', ['c^1']]);
  const r = ok('La articolul 88 alineatul (1), literele i) – k) se abrogă.');
  assert.deepEqual([r.op, r.target.ids], ['litera_abrogata', ['i', 'j', 'k']]);
});

test('abrogări de articol și de alineat', () => {
  assert.equal(ok('Articolul 12 se abrogă.').op, 'articol_abrogat');
  const p = ok('La articolul 92, alineatele (4) - (6) se abrogă.');
  assert.deepEqual([p.op, p.target.ids], ['alineat_abrogat', ['4', '5', '6']]);
});

test('ce nu aplicăm are un motiv', () => {
  assert.equal(bad('La articolul 3 alineatul (1), sintagma „autoritatea” se înlocuiește cu sintagma „agenția”.'), 'sintagma');
  assert.equal(bad('Anexa nr. 2 se modifică și se înlocuiește cu anexa la prezenta lege.'), 'anexa');
  assert.equal(bad('La articolul 4 alineatul (2), teza a doua se modifică și va avea următorul cuprins:'), 'teza');
});

// ─── Textul dintre ghilimele ─────────────────────────────────────────────────────────────────────────────────────

test('ghilimele în ghilimele și blocuri citate unul după altul', () => {
  const q = quotedText('„(2) Agenția, denumită în continuare „ANI”, verifică declarațiile.”');
  assert.ok(q.ok);
  assert.equal(q.text, '(2) Agenția, denumită în continuare „ANI”, verifică declarațiile.');
  const two = quotedText('„(3) Primul.”\n„(4) Al doilea.”');
  assert.ok(two.ok);
  assert.equal(two.text, '(3) Primul.\n(4) Al doilea.');
});

test('ghilimele neînchise care înghit punctul următor: nu', () => {
  const q = quotedText('„(2) Textul nou, fără închidere.\n3. La articolul 9, alineatul (1) se modifică și va avea următorul cuprins:\n„(1) Altceva.”');
  assert.equal(q.ok, false);
});

test('o instrucțiune lipită după citat: nu', () => {
  const q = quotedText('„(2) Textul nou.” La articolul 9 se introduce un nou alineat cu următorul cuprins:');
  assert.equal(q.ok, false);
  assert.equal(q.reason, 'text_dupa_citat');
});

test('fără ghilimele: tot restul punctului, marcat ca necitat', () => {
  const q = quotedText('(2) Textul nou al alineatului.');
  assert.ok(q.ok);
  assert.equal(q.quoted, false);
});

test('normalizare: ş/ţ cu sedilă, ghilimele, spații', () => {
  assert.equal(fold('Agenţia „Naţională”  are'), fold('Agenția "Națională" are'));
  assert.equal(prep('art. 76^{1}'), 'art. 76^1');
});

// ─── Îmbinarea, pe un proiect inventat ───────────────────────────────────────────────────────────────────────────

const ACT = { reference: 'Legea nr. 100/2020', tipAct: 'LEGE', numar: '100', an: '2020', status: 'found' };
const article = (num, text, instructions) => ({ num, status: 'found', label: `Articolul ${num}`, text: `Articolul ${num}\n${text}`, instructions });
const bill = (points) =>
  [
    'Art. I. – Legea nr. 100/2020 privind ceva, publicată în Monitorul Oficial al României, Partea I, nr. 1 din 1 ianuarie 2020, se modifică și se completează după cum urmează:',
    ...points,
    'Art. II. – Prezenta lege intră în vigoare la 30 de zile de la publicare.',
  ].join('\n');
const simOf = (text, articles) => {
  const [res] = simulateBill(text, [{ ...ACT, articles }]);
  return Object.fromEntries(res.sims.map((s) => [s.num, s]));
};

test('alineat înlocuit și alineat introdus după ancoră, în același articol', () => {
  const ins = ['1. La articolul 5, alineatul (2) se modifică și va avea următorul cuprins:', '2. La articolul 5, după alineatul (2) se introduce un nou alineat, alin. (2^1), cu următorul cuprins:'];
  const text = bill([ins[0], '„(2) Termenul este de 30 de zile.”', ins[1], '„(2^1) Termenul se poate prelungi o singură dată.”']);
  const s = simOf(text, [article('5', '(1) Cererea se depune în scris.\n(2) Termenul este de 10 zile.\n(3) Răspunsul se comunică.', ins)])['5'];
  assert.equal(s.outcome, 'merged', s.reason);
  assert.deepEqual(s.ops, ['alineat_inlocuit', 'alineat_introdus']);
  assert.equal(s.merged, '(1) Cererea se depune în scris.\n(2) Termenul este de 30 de zile.\n(2^1) Termenul se poate prelungi o singură dată.\n(3) Răspunsul se comunică.');
});

test('textul unui act abrogat se arată doar când pagina spune că e abrogat', () => {
  const ins = '1. La articolul 5, alineatul (2) se modifică și va avea următorul cuprins:';
  const run = (extra) => simulateBill(bill([`${ins}\n„(2) Doi, nou.”`]), [{ ...ACT, articles: [article('5', '(1) Unu.\n(2) Doi.', [ins])], ...extra }])[0].sims[0];
  const later = [{ slug: 'lege-169-2026', repeals: true }];
  // Știm din textul legii noi că e abrogat, dar biblioteca nu are încă starea: nu-l dăm drept text în vigoare.
  assert.deepEqual([run({ later }).outcome, run({ later }).current], ['proposal_only', null]);
  assert.deepEqual([run({ later, repealShown: true }).outcome, run({ later, repealShown: true }).merged], ['merged', '(1) Unu.\n(2) Doi, nou.']);
});

test('un text care nu mai e cel de acum nu se îmbină și nu se arată', () => {
  const text = bill(['1. La articolul 5, alineatul (2) se modifică și va avea următorul cuprins:\n„(2) Doi, nou.”']);
  const run = (extra) => {
    const [res] = simulateBill(text, [{ ...ACT, articles: [{ num: '5', status: 'found', label: 'Articolul 5', text: 'Articolul 5\n(1) Unu.\n(2) Doi.', instructions: ['1. La articolul 5, alineatul (2) se modifică și va avea următorul cuprins:'], ...extra }] }]);
    return [res.sims[0].outcome, res.sims[0].reason ?? null, res.sims[0].current === null];
  };
  assert.equal(run({})[0], 'merged');
  const off = ['proposal_only', 'fara_text_in_vigoare', true];
  assert.deepEqual(run({ changedBy: { cite: 'Legea nr. 1/2026', date: '2026-02-01' } }), off);
  assert.deepEqual(run({ source: 'consiliu', notes: ['Notă: A se vedea LEGEA 35/2019: sintagma „doi” se înlocuiește cu „trei”.'] }), off);
  assert.equal(run({ source: 'consiliu', notes: ['Modificat prin LEGEA 35/2019 -- aln. (2)'] })[0], 'merged');
});

test('litera introdusă după ancoră, în alineatul numit', () => {
  const ins = ['1. La articolul 8 alineatul (1), după litera b) se introduce o nouă literă, lit. b^1), cu următorul cuprins:'];
  const text = bill([ins[0], '„b^1) organizațiile neguvernamentale;”']);
  const s = simOf(text, [article('8', '(1) Pot depune cereri:\na) persoanele fizice;\nb) persoanele juridice;\nc) autoritățile publice.\n(2) Cererile se soluționează în 30 de zile.', ins)])['8'];
  assert.equal(s.outcome, 'merged', s.reason);
  assert.match(s.merged, /b\) persoanele juridice;\nb\^1\) organizațiile neguvernamentale;\nc\) autoritățile/);
});

test('abrogări: alineat (rămâne „Abrogat.”) și articol întreg', () => {
  const ins = ['1. La articolul 5, alineatul (3) se abrogă.', '2. Articolul 6 se abrogă.'];
  const sims = simOf(bill(ins), [article('5', '(1) Unu.\n(2) Doi.\n(3) Trei.', [ins[0]]), article('6', 'Textul articolului.', [ins[1]])]);
  assert.equal(sims['5'].outcome, 'merged');
  assert.equal(sims['5'].merged, '(1) Unu.\n(2) Doi.\n(3) Abrogat.');
  assert.equal(sims['6'].outcome, 'repeal');
});

test('ancoră care lipsește sau un număr care există deja: proposal_only, tot articolul', () => {
  const ins = ['1. La articolul 5, alineatul (1) se modifică și va avea următorul cuprins:', '2. La articolul 5, după alineatul (7) se introduce un nou alineat, alin. (7^1), cu următorul cuprins:'];
  const text = bill([ins[0], '„(1) Nou.”', ins[1], '„(7^1) Altul.”']);
  const s = simOf(text, [article('5', '(1) Vechi.\n(2) Doi.', ins)])['5'];
  assert.equal(s.outcome, 'proposal_only');
  assert.equal(s.reason, 'ancora_negasita');
  assert.equal(s.merged, null);

  const ins2 = ['1. La articolul 5, după alineatul (1) se introduce un nou alineat, alin. (2), cu următorul cuprins:'];
  const s2 = simOf(bill([ins2[0], '„(2) Altul.”']), [article('5', '(1) Unu.\n(2) Doi.', ins2)])['5'];
  assert.equal(s2.reason, 'numar_existent');
});

test('un alineat deja în vigoare cu exact textul propus: articolul rămâne neschimbat', () => {
  const ins = ['1. La articolul 5, după alineatul (1) se introduce un nou alineat, alin. (2), cu următorul cuprins:'];
  const s = simOf(bill([ins[0], '„(2) Doi.”']), [article('5', '(1) Unu.\n(2) Doi.', ins)])['5'];
  assert.equal(s.outcome, 'merged');
  assert.equal(s.unchanged, true);
});

test('76^1 nu devine 761, (1^1) nu devine (11)', () => {
  const ins = ['1. La articolul 76^1, după alineatul (1) se introduce un nou alineat, alin. (1^1), cu următorul cuprins:'];
  const text = bill([ins[0], '„(1^1) Prin excepție, termenul este de 5 zile.”']);
  const sims = simOf(text, [article('76^1', '(1) Unu.\n(2) Doi.', ins), article('761', '(1) Alt articol.\n(11) Alt alineat.', [])]);
  assert.equal(sims['76^1'].outcome, 'merged', sims['76^1'].reason);
  assert.equal(sims['76^1'].merged, '(1) Unu.\n(1^1) Prin excepție, termenul este de 5 zile.\n(2) Doi.');
  assert.equal(sims['761'].steps.length, 0);
});

test('o literă rătăcită după o frază încheiată cu punct (rest de notă): nu îmbinăm', () => {
  const ins = ['1. La articolul 9, alineatul (1) se modifică și va avea următorul cuprins:'];
  const s = simOf(bill([ins[0], '„(1) Nou.”']), [article('9', '(1) Vechi.\nc) prevederile art. II se aplică de la 1 ianuarie;\n(2) Doi.', ins)])['9'];
  assert.equal(s.outcome, 'proposal_only');
  assert.equal(s.reason, 'ordine');
});

test('numărul de pagină din mijlocul citatului nu ajunge în text', () => {
  const ins = ['1. La articolul 5, alineatul (2) se modifică și va avea următorul cuprins:'];
  const s = simOf(bill([ins[0], '„(2) Termenul este', '2', 'de 30 de zile.”']), [article('5', '(1) Unu.\n(2) Doi.', ins)])['5'];
  assert.equal(s.outcome, 'merged', s.reason);
  assert.equal(s.merged, '(1) Unu.\n(2) Termenul este de 30 de zile.');
});

// ─── Diferențele ─────────────────────────────────────────────────────────────────────────────────────────────────

test('diferențe cuvânt cu cuvânt', () => {
  const segs = diffWords('Termenul este de 10 zile.', 'Termenul este de 30 de zile.');
  const del = segs.filter((x) => x.t === 'del').map((x) => x.s.trim());
  const ins = segs.filter((x) => x.t === 'ins').map((x) => x.s.trim());
  assert.deepEqual(del, ['10']);
  assert.deepEqual(ins, ['30 de']);
});

test('diferențe pe rânduri: schimbat, adăugat, la fel', () => {
  const rows = diffArticle('(1) Unu.\n(2) Doi.\n(3) Trei.', '(1) Unu.\n(2) Doi modificat.\n(2^1) Nou.\n(3) Trei.');
  assert.deepEqual(
    rows.map((r) => r.kind),
    ['same', 'changed', 'added', 'same'],
  );
});

// ─── Pe datele reale ─────────────────────────────────────────────────────────────────────────────────────────────

test('pe toate proiectele: fiecare rând nou ajunge întocmai în articolul îmbinat', async () => {
  const slugs = fs
    .readdirSync('data/baseline')
    .filter((f) => /^(?:b|plx)-?\d.*\.json$/.test(f))
    .map((f) => f.replace(/\.json$/, ''));
  let merged = 0;
  for (const slug of slugs) {
    const sim = await simulateSlug(slug);
    for (const act of sim?.acts ?? []) {
      for (const s of act.sims) {
        if (s.outcome !== 'merged') continue;
        merged++;
        const all = fold(s.merged.replace(/\n/g, ' '));
        for (const st of s.steps) {
          for (const l of (st.text ?? '').split('\n').filter(Boolean)) {
            // Eticheta articolului („Art. 5. –”) nu intră în text; restul rândului da.
            const body = l.replace(/^(?:Art\.?|Articolul)\s*[\d^]+[\s:.\-–—]*/i, '');
            if (body) assert.ok(all.includes(fold(body)), `${slug} art. ${s.num}: lipsește „${body.slice(0, 80)}”`);
          }
        }
        // Numerele alineatelor rămân unice.
        const pars = s.merged.split('\n').map((l) => /^\((\d+(?:\^\d+)?)\)\s/.exec(l)?.[1]).filter(Boolean);
        assert.equal(new Set(pars).size, pars.length, `${slug} art. ${s.num}: alineat dublat`);
      }
    }
  }
  assert.ok(merged > 500, `doar ${merged} articole îmbinate`);
});

test('pe toate proiectele: pagina ține articolele până la INLINE_CHARS, iar restul e întreg în /simulare/<slug>.json', async () => {
  const slugs = fs.readdirSync('data/baseline').filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
  let files = 0;
  for (const slug of slugs) {
    const view = await getSimulare(slug);
    if (!view) continue;
    const inline = inlineKeys(view);
    const file = await getSimulareFile(slug);
    const all = view.acts.flatMap((act, i) => act.articles.map((a) => [keyOf(i, a.num), a]));
    // Fiecare articol e fie în pagină, fie în fișier, niciodată în amândouă sau în niciunul.
    for (const [k, a] of all) assert.equal(inline.has(k), !file?.a[k], `${slug} ${k}`);
    if (file) {
      files++;
      for (const [k, a] of all) if (file.a[k]) assert.deepEqual(file.a[k], a, `${slug} ${k}`);
    }
    // În pagină: un început continuu al secțiunii, sub prag.
    const kept = all.filter(([k]) => inline.has(k));
    assert.deepEqual(kept, all.slice(0, kept.length), `${slug}: articolele din pagină nu sunt primele`);
    assert.ok(kept.reduce((n, [, a]) => n + articleChars(a), 0) <= INLINE_CHARS, slug);
  }
  // Cele mai multe proiecte încap întregi; doar cele cu mult text au fișier.
  assert.ok(files > 0 && files < slugs.length / 4, `${files} fișiere`);
});

test('pe toate proiectele: rândul despre abrogare vine doar din starea actului, o dată pentru fiecare act', async () => {
  const { acts } = JSON.parse(fs.readFileSync('data/acte-abrogate.json', 'utf8'));
  const known = new Set(Object.values(acts).map((a) => a.slug));
  let lines = 0;
  for (const f of fs.readdirSync('data/baseline').filter((x) => /^(?:plx|b\d).*\.json$/.test(x))) {
    const slug = f.slice(0, -5);
    const view = await getSimulare(slug);
    if (!view) continue;
    const shown = [...view.acts.map((a) => a.repeal).filter(Boolean), ...view.repealed].map((r) => r.slug);
    assert.equal(new Set(shown).size, shown.length, `${slug}: un act spus de două ori`);
    for (const s of shown) assert.ok(known.has(s), `${slug}: ${s}`);
    const wanted = new Set(JSON.parse(fs.readFileSync(`data/baseline/${f}`, 'utf8')).acts.map((a) => acts[`${a.tipAct} ${a.numar}/${a.an}`]?.slug).filter(Boolean));
    for (const s of shown) assert.ok(wanted.has(s), `${slug}: ${s} nu e în baza proiectului`);
    lines += shown.length;
  }
  assert.ok(lines >= known.size / 2, `${lines} rânduri`);
});
