// Ce face straja-council cu răspunsurile modelelor, fără modele și fără fișiere: verifică dacă un răspuns e o analiză
// întreagă, adună grupurile afectate, ține minte corecturile confirmate și spune modelelor ce documente sunt publicate.

// Câmpurile cerute în prompt. Restul nu se păstrează: pe 24 noiembrie 2026 ChatGPT a trimis la B576/2026 un răspuns cu 718
// câmpuri goale inventate, iar la Pl-x 156/2026 unul cu alte nume („sinteza”, „modificariImportante”), publicat fără
// constatări.
const TEXT_FIELDS = ['plainTitle', 'verdictShort', 'initiatorClaim', 'realityCheck', 'blindSpotsCaught', 'constitutionalityNote'];
const KEPT = ['sourceEndMarker', 'riskScore', 'riskLevel', ...TEXT_FIELDS, 'euLawNote', 'affectedGroups', 'keyFindings', 'senatForm', 'ceFace', 'unrelatedChanges'];
const isText = (x) => typeof x === 'string' && x.trim().length > 0;

/** Răspunsul curățat al unui model și câmpurile care îi lipsesc ([] = analiză întreagă). */
export function readAnswer(data) {
  const missing = [
    ...(Number.isFinite(data?.riskScore) && data.riskScore >= 1 && data.riskScore <= 10 ? [] : ['riskScore']),
    ...TEXT_FIELDS.filter((k) => !isText(data?.[k])),
    ...(Array.isArray(data?.keyFindings) && data.keyFindings.length && data.keyFindings.every(isText) ? [] : ['keyFindings']),
    ...(Array.isArray(data?.affectedGroups) ? [] : ['affectedGroups']),
    // La o lege fără probleme, propunerea poate fi goală.
    ...(['proposalContent', 'argumentation'].every((k) => typeof data?.senatForm?.[k] === 'string') ? [] : ['senatForm']),
  ];
  const answer = Object.fromEntries(KEPT.filter((k) => data?.[k] !== undefined).map((k) => [k, data[k]]));
  // null = nu se aplică nicio regulă UE. Pagina și memoriul arată mereu nota, deci o spunem într-o propoziție.
  return { answer: { ...answer, euLawNote: isText(answer.euLawNote) ? answer.euLawNote : 'Nu pare să se aplice o regulă UE anume.' }, missing };
}

/** Grupurile din care aleg modelele: filtrul de pe site le caută cu exact aceste nume. */
export const GROUPS = ['IMM & Antreprenori', 'IT & AI', 'Contabili & Fiscalitate', 'Angajați & HR', 'Șoferi & Auto', 'Proprietari & Imobiliare', 'Justiție & Drepturi Civile', 'Sănătate & Educație', 'Agricultură & Mediu', 'Toți cetățenii'];
/** Grupurile afectate: toate cele numite de cel puțin două modele, completate până la patru cu celelalte. */
export function commonGroups(answers) {
  const n = new Map();
  for (const r of answers) for (const g of new Set(r.affectedGroups ?? [])) if (GROUPS.includes(g)) n.set(g, (n.get(g) ?? 0) + 1);
  const groups = [...n].sort((a, b) => b[1] - a[1]);
  return groups.filter(([, k], i) => k >= 2 || i < 4).map(([g]) => g);
}

/**
 * Corecturile confirmate ale unui proiect, pentru promptul unei reanalize: fraza greșită și ce spune textul oficial, din
 * data/reports (rapoartele cititorilor corectate), plus notele corecturilor făcute de mână. Pe 24 noiembrie 2026 analiza lui
 * B584/2026 a fost refăcută fără ele și a repetat greșeala corectată în octombrie.
 */
export function correctionFacts(reports, corrections) {
  const fixed = (reports?.items ?? []).filter((x) => x.status === 'fixed');
  return [
    ...fixed.map((x) => `- Greșit: „${x.before ?? x.claim}”. Textul oficial spune: „${x.quote}”.${x.why ? ` ${x.why}` : ''}`),
    ...(corrections ?? []).filter((c) => c.note && !fixed.some((x) => x.ids.includes(c.reportId))).map((c) => `- ${c.note}`),
  ];
}

/**
 * Forma inițiatorului luată de pe senat.ro e a altui proiect? cdep.ro scrie uneori greșit numărul de la Senat: la PL-x 50/2026
 * (datoria pentru bumbac) am comparat textul cu B604/2026, iar la PL-x 35/2026 (OUG 76/2025) cu legea pentru OUG 74/2025. E
 * străină când titlul ei citează alt act decât fișa și nici restul titlului nu seamănă: un număr scris greșit singur („Legea
 * nr. 340/2002” pentru 349/2002, PL-x 435/2026) nu ajunge. `sameTitle`: sameBillTitle din lib/senat-link.mjs.
 */
export function foreignForm(title, text, sameTitle) {
  const head = (text ?? '').slice(0, 600);
  const act = /\d{1,4}\s*\/\s*(?:18|19|20)\d{2}/g;
  return act.test(head) && !sameTitle(title, head) && !sameTitle(title.replace(act, ''), head.replace(act, ''));
}

// Cât pot ocupa în prompt anexele și celelalte documente ale unui proiect de la ministere, împreună.
const DOCUMENTS_MAX = 60_000;
/**
 * Documentele publicate de minister pe lângă proiect, pentru prompt: lista lor, cu ce se găsește mai jos, și textul celor
 * citite. Fără ea, analiza plafoanelor pe 2027 (guv-mf-20261221-4eed93) spunea că anexele „nu au fost puse în consultare”,
 * deși erau pe pagina ministerului, iar două dintre ele și în textele noastre.
 */
export function publishedDocuments(documente, texts) {
  const seen = new Set();
  const parts = [];
  let room = DOCUMENTS_MAX;
  const rows = (documente ?? []).flatMap((d) => {
    const text = (texts[d.text] ?? '').trim();
    // Același document legat de două ori pe pagină (Ministerul Educației).
    if (text && seen.has(text)) return [];
    if (text) seen.add(text);
    if (d.text === 'forma_initiatorului' || d.text === 'expunere_motive') return [`- ${d.eticheta}: inclus mai jos`];
    if (!text) return [`- ${d.eticheta}${d.format ? ` (${d.format})` : ''}: pe pagina instituției; conținutul nu a putut fi citit aici`];
    const shown = text.slice(0, room);
    room -= shown.length;
    if (!shown) return [`- ${d.eticheta}: pe pagina instituției; nu a încăput aici`];
    parts.push(`[${d.eticheta}]\n${shown}`);
    return [`- ${d.eticheta}: ${shown.length < text.length ? 'doar începutul, ' : 'inclus '}mai jos`];
  });
  return { list: rows.join('\n'), text: parts.join('\n\n') };
}
