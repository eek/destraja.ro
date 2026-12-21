// Opinia despre un proiect: memoriul Word (src/lib/memoriu.ts), e-mailul și formularul cer același lucru
// (src/lib/opinie.ts), iar niciun memoriu nu conține „undefined”.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { register } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Packer } from 'docx';

register('./ts-resolve.mjs', import.meta.url);
const { buildMemo } = await import('../../src/lib/memoriu.ts');
const { REQUEST, kitBill, opinionEmail } = await import('../../src/lib/opinie.ts');

/** Paragrafele unui .docx: { text, heading }. */
function paragraphs(file) {
  const xml = execFileSync('unzip', ['-p', file, 'word/document.xml'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  return [...xml.matchAll(/<w:p[ >].*?<\/w:p>/gs)].map(([p]) => ({
    heading: /w:pStyle w:val="Heading/.test(p),
    text: [...p.matchAll(/<w:t[^>]*>(.*?)<\/w:t>/gs)].map((m) => m[1]).join(''),
  }));
}
async function memo(input) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'memoriu-')), 'm.docx');
  fs.writeFileSync(file, await Packer.toBuffer(buildMemo(input)));
  const out = paragraphs(file);
  fs.rmSync(path.dirname(file), { recursive: true });
  return out;
}
/** Cuvinte rămase din cod sau un titlu fără nimic sub el. */
function broken(list) {
  const bad = list.filter((p) => /\bundefined\b|\bnull\b|\bNaN\b|\[object |\{\{/.test(p.text)).map((p) => p.text);
  list.forEach((p, i) => p.heading && (!p.text.trim() || !list[i + 1]?.text.trim() || list[i + 1].heading) && bad.push(`titlu gol: ${p.text}`));
  return bad;
}

// B731/2026, pe scurt: risc ridicat, iar ChatGPT își atinsese limita pe 18 decembrie 2026.
const verdict = (v) => ({ status: 'ok', riskScore: 7, verdictShort: v, keyFindings: [], blindSpotsCaught: '-', constitutionalityNote: 'Nota constituțională.', euLawNote: 'Nota europeană.' });
const FORM = { articleRef: 'Art. I pct. 1', proposalContent: 'Mandatul special rămâne soluție subsidiară.', argumentation: 'Art. 62 alin. (2) din Constituție.', otherComments: 'Lipsesc date de impact.' };
const BILL = {
  id: 'B731/2026',
  slug: 'b731-2026',
  cod: '30001',
  officialTitle: 'Propunere legislativă pentru modificarea Legii nr. 208/2015',
  consultationDeadline: '15-01-2027',
  daysRemaining: 24,
  sheetUrl: 'https://www.senat.ro/fisa',
  opinionsUrl: 'https://www.senat.ro/opinii',
  analysis: {
    consensus: { riskLevel: 'red', riskScore: 7, initiatorClaim: 'Promisiunea.', realityCheck: 'Efectul.', senatForm: FORM },
    council: { agy: verdict('Verdictul unu.'), claude: verdict('Verdictul doi.'), codex: { model: 'codex', status: 'error', durationMs: 5637, error: 'usage limit' } },
  },
};

test('B731/2026: un model fără răspuns lipsește din memoriu, iar nota de la final numără două', async () => {
  const m = await memo({ bill: BILL, analysis: BILL.analysis, form: FORM });
  assert.deepEqual(broken(m), []);
  assert.ok(!m.some((p) => p.text.startsWith('Impact economic și fiscal')));
  assert.match(m.at(-1).text, /pe baza analizei a două modele AI/);
});

test('același memoriu din datele trimise în pagină (kitBill) ca din analiza întreagă', async () => {
  const kit = kitBill(BILL);
  assert.deepEqual(await memo({ bill: kit, analysis: kit.analysis, form: FORM }), await memo({ bill: BILL, analysis: BILL.analysis, form: FORM }));
});

test('o notă lipsă nu devine „null” (ChatGPT, B576/2026) și nu lasă liniuța singură', async () => {
  const council = { ...BILL.analysis.council, claude: { ...verdict('Verdictul doi.'), constitutionalityNote: null, euLawNote: '' } };
  const m = await memo({ bill: BILL, analysis: { ...BILL.analysis, council }, form: FORM });
  assert.ok(m.some((p) => p.text === 'Constituționalitate și drept european: Verdictul doi.'));
});

test('textul schimbat de cititor ajunge în memoriu și în e-mail, cu aceeași cerere în amândouă', async () => {
  const form = { ...FORM, proposalContent: 'TEXTUL MEU EDITAT', otherComments: ' ' };
  const signer = { name: 'Popescu Andrei', role: 'Inginer' };
  const m = (await memo({ bill: BILL, analysis: BILL.analysis, form, signer })).map((p) => p.text);
  const { body } = opinionEmail(BILL, form, signer, 'senat');
  assert.ok(m.includes('Conținutul propunerii: TEXTUL MEU EDITAT'));
  assert.ok(!m.some((t) => t.includes(FORM.proposalContent)));
  assert.match(body, /2\. Conținutul propunerii: TEXTUL MEU EDITAT/);
  for (const t of [m.join('\n'), body]) {
    assert.ok(t.includes(REQUEST));
    // Proiectul e roșu, dar formularul cere o modificare: nici memoriul, nici e-mailul nu cer altceva.
    assert.doesNotMatch(t, /respingere/);
    assert.doesNotMatch(t, /Observații suplimentare/, 'un câmp golit nu apare');
    assert.match(t, /supusă consultării publice la Senat până pe 15 ianuarie 2027/);
    assert.match(t, /Popescu Andrei/);
  }
  assert.equal(m.filter((t) => t.startsWith('Subsemnatul/a')).length, 1);
});

test('niciun memoriu publicat nu are cuvinte din cod sau titluri goale', () => {
  const dir = new URL('../../public/docs/', import.meta.url).pathname;
  const bad = fs.readdirSync(dir).flatMap((f) => broken(paragraphs(path.join(dir, f))).map((t) => `${f}: ${t}`));
  assert.deepEqual(bad, []);
});
