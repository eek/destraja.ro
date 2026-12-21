// Ce face consiliul cu răspunsurile modelelor (scripts/lib/council.mjs), pe cazuri reale. node --test scripts/lib/
import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUPS, commonGroups, correctionFacts, foreignForm, publishedDocuments, readAnswer } from './council.mjs';

const whole = {
  sourceEndMarker: 'SF-48B512F8',
  riskScore: 6,
  riskLevel: 'yellow',
  plainTitle: 'Autorizarea construcțiilor când lipsesc planurile urbanistice',
  verdictShort: 'Proiectul rezolvă blocaje reale.',
  initiatorClaim: 'Inițiatorul urmărește continuitatea investițiilor.',
  realityCheck: 'Proiectul permite explicit inițierea PUZ.',
  affectedGroups: ['Proprietari & Imobiliare'],
  keyFindings: ['Art. 28: acordul tacit.'],
  blindSpotsCaught: 'Regula se aplică și procedurilor începute.',
  constitutionalityNote: 'Art. 1 alin. (5): corelarea definițiilor.',
  euLawNote: null,
  senatForm: { articleRef: 'Art. I', proposalContent: 'Lucrările încep după acordul expres.', argumentation: 'Protejează monumentele.', otherComments: '' },
};

test('un răspuns întreg trece, cu nota UE spusă pe scurt când nu se aplică nimic și fără câmpuri inventate', () => {
  const { answer, missing } = readAnswer({ ...whole, constitutionalityRisk: null, constitutionalityBasis: null });
  assert.deepEqual(missing, []);
  assert.equal(answer.euLawNote, 'Nu pare să se aplice o regulă UE anume.');
  // B576/2026: 718 câmpuri „constitutionality…” goale, 64 KB.
  assert.equal('constitutionalityRisk' in answer, false);
});

test('un răspuns cu scor, dar cu alte câmpuri, nu e o analiză (Pl-x 156/2026, Pl-x 585/2026, B576/2026)', () => {
  assert.deepEqual(readAnswer({ riskScore: 4, riskLevel: 'yellow', sinteza: 'Proiectul urmărește…', modificariImportante: [{ articol: 'Art. 906' }], senatForm: { destinatar: 'Comisia juridică', textPropus: '…' } }).missing, [
    'plainTitle', 'verdictShort', 'initiatorClaim', 'realityCheck', 'blindSpotsCaught', 'constitutionalityNote', 'keyFindings', 'affectedGroups', 'senatForm',
  ]);
  assert.deepEqual(readAnswer({ ...whole, keyFindings: [{ articleRef: 'Art. I', finding: 'Facilitatea privește 3,5% din impozit.' }] }).missing, ['keyFindings']);
  assert.deepEqual(readAnswer({ status: 'Verific textele legale' }).missing.includes('riskScore'), true);
  assert.deepEqual(readAnswer(null).missing.length, 10);
});

test('grupurile numite de două modele rămân, oricâte ar fi; cele numite de unul completează până la patru', () => {
  const [A, B, C, D, E, F] = GROUPS;
  const said = (...lists) => lists.map((affectedGroups) => ({ affectedGroups }));
  assert.deepEqual(commonGroups(said([A, B, C, D], [E, A], [E, F])), [A, E, B, C]);
  assert.deepEqual(commonGroups(said([A, B, C, D, E], [E, D, C, B, A])), [A, B, C, D, E]);
  // Un nume din afara listei (Pl-x 591/2025) nu se poate filtra pe site.
  assert.deepEqual(commonGroups(said([A], ['Administratorii aeroporturilor și gărilor vizate'], undefined)), [A]);
});

test('corecturile confirmate ajung la modele la o reanaliză (B584/2026)', () => {
  const reports = {
    items: [
      { ids: ['a5bc09b1'], status: 'fixed', claim: 'care nu au putut realiza niciodată stagiu de cotizare', before: 'care nu au putut realiza niciodată stagiu de cotizare', quote: 'Dreptul nu este condiționat de realizarea anterioară a unui stagiu de cotizare', why: 'Cei cu pensie mai mică primesc diferența.' },
      { ids: ['38adc7fc'], status: 'rejected', claim: 'scutirea nu are niciun plafon', quote: 'un singur autoturism' },
    ],
  };
  const facts = correctionFacts(reports, [
    { reportId: 'a5bc09b1', target: 'consensus' },
    { reportId: 'manual-2026-11-19-b563-k1', note: 'Lit. k¹) privește actele persoanelor juridice.' },
  ]);
  assert.deepEqual(facts, [
    '- Greșit: „care nu au putut realiza niciodată stagiu de cotizare”. Textul oficial spune: „Dreptul nu este condiționat de realizarea anterioară a unui stagiu de cotizare”. Cei cu pensie mai mică primesc diferența.',
    '- Lit. k¹) privește actele persoanelor juridice.',
  ]);
  assert.deepEqual(correctionFacts(null, undefined), []);
});

test('anexele publicate ajung la modele, iar cele necitite sunt numite (plafoanele pe 2027, Ministerul Finanțelor)', () => {
  const docs = [
    { eticheta: 'Proiect Lege', format: 'pdf', text: 'forma_initiatorului' },
    { eticheta: 'Anexa 1', format: 'pdf', text: 'anexa_1' },
    { eticheta: 'Anexa 3', format: 'pdf', stare: 'scanat' },
    // edu.ro leagă același document de două ori.
    { eticheta: 'Anexa_1.pdf', format: 'pdf', text: 'anexa_1_2' },
    { eticheta: 'proiect.pdf', format: 'pdf', text: 'document' },
  ];
  const r = publishedDocuments(docs, { forma_initiatorului: 'LEGE', document: 'LEGE\n', anexa_1: 'Bugetul de stat 456.271,5', anexa_1_2: 'Bugetul de stat 456.271,5' });
  assert.equal(r.list, '- Proiect Lege: inclus mai jos\n- Anexa 1: inclus mai jos\n- Anexa 3 (pdf): pe pagina instituției; conținutul nu a putut fi citit aici');
  assert.equal(r.text, '[Anexa 1]\nBugetul de stat 456.271,5');
  const long = publishedDocuments([{ eticheta: 'Anexa 1', text: 'a' }, { eticheta: 'Anexa 2', text: 'b' }], { a: 'x'.repeat(70_000), b: 'y' });
  assert.equal(long.list, '- Anexa 1: doar începutul, mai jos\n- Anexa 2: pe pagina instituției; nu a încăput aici');
});

test('forma inițiatorului de pe senat.ro e a altui proiect când titlul ei citează alt act (PL-x 50/2026)', () => {
  // Ca sameBillTitle (lib/senat-link.mjs), pe scurt: primul act citat, altfel cuvintele lungi.
  const acts = (s) => [...s.matchAll(/(\d+)\s*\/\s*(\d{4})/g)].map((m) => m[0]);
  const words = (s) => s.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length >= 5);
  const same = (a, b) => {
    if (acts(a).length && acts(b).length) return acts(a)[0] === acts(b)[0];
    const w = words(a);
    return w.filter((x) => words(b).includes(x)).length / w.length >= 0.7;
  };
  const cotton = 'Proiect de Lege privind reglementarea datoriei publice aferente împrumutului acordat de Guvernul SUA pentru cumpărarea de bumbac';
  assert.equal(foreignForm(cotton, 'LEGE pentru modificarea unor dispoziții din Legea nr. 161/2003 privind transparența în exercitarea demnităților publice', same), true);
  assert.equal(foreignForm(cotton, 'LEGE privind reglementarea datoriei publice aferente împrumutului acordat de Guvernul SUA pentru cumpărarea de bumbac', same), false);
  // PL-x 435/2026: doar numărul legii e scris greșit.
  assert.equal(foreignForm('Proiect de Lege privind modificarea art.3 din Legea nr.349/2002 pentru prevenirea și combaterea efectelor consumului produselor din tutun', 'LEGE privind modificarea și completarea Legii nr. 340/2002 pentru prevenirea și combaterea efectelor consumului produselor din tutun', same), false);
  // PL-x 434/2026: alt titlu, dar fără alt act.
  assert.equal(foreignForm('Proiect de Lege pentru aprobarea Programului național de înot pentru copii', 'Lege pentru aprobarea Programului Național de Înot "Johnny Weissmüller"', same), false);
  assert.equal(foreignForm(cotton, undefined, same), false);
});
