// Ce fel de act e un proiect pus în consultare de un minister (scripts/straja-guvern.mjs): OUG, OG, HG, lege, ordin sau
// „altul” (un ghid, o metodologie fără ordinul ei). Funcții pure, ca să le putem testa.

const TYPES = [
  ['OUG', /\bOUG\b|ordonan[țţt][ăa]\s+de\s+urgen[țţt][ăa]/i],
  ['OG', /\bOG\b|\bordonan[țţt][ăa](?!\p{L})(?!\s+de\s+urgen)/iu],
  ['HG', /\bHG\b|\bhot[ăa]r[âa]r(e|ea|ii)\b/i],
  ['lege', /\blege\b|\blegea\b|\blegii\b/i],
  ['ordin', /\bordin(ul|ului)?\b/i],
];
// Când nici textul, nici titlul nu spun tipul, îl spune uneori adresa (edu.ro: „cons_pub_PHG_…”, „cons_pub_PO_…”).
const HINTS = [
  ['OUG', /OUG/],
  ['HG', /PHG|proiectHG|[^a-z]HG[^a-z]/i],
  ['ordin', /_PO\d?_|proiectordin/i],
  ['lege', /proiectlege/i],
];

// Antetul actului, singur pe rând sau la începutul lui: „ORDONANȚĂ DE URGENȚĂ”, „O R D I N Nr…”, „L E G E A”.
const HEADINGS = [
  ['OUG', /^ORDONAN[ȚŢT][ĂA] DE URGEN[ȚŢT][ĂA](?!\p{L})/iu],
  ['OG', /^ORDONAN[ȚŢT][ĂA](?!\p{L})/u],
  ['HG', /^HOT[ĂA]R[ÂA]RE\b/u],
  ['lege', /^LEGEA?\b/u],
  ['ordin', /^ORDIN\b/u],
];
const HEADING_LINES = 15;

/** Tipul din antetul documentului: e pe primele rânduri, după numele instituției, înainte de titlu. */
function headingType(text) {
  const lines = String(text ?? '')
    .split('\n')
    .map((l) => l.replace(/^[\s\d`]+/, '').replace(/(?<!\p{L})(?:\p{L} ){2,}\p{L}(?!\p{L})/gu, (m) => m.replace(/ /g, '')).trim())
    .filter(Boolean)
    .slice(0, HEADING_LINES);
  for (const line of lines) {
    const found = HEADINGS.find(([, re]) => re.test(line));
    if (found) return found[0];
    // De aici încolo e titlul: un act numit în el nu e felul acestuia.
    if (/^(privind|pentru|cu privire la|elaborat)\b/i.test(line)) return null;
  }
  return null;
}

/**
 * Tipul proiectului: din antetul textului, dacă îl avem (guv-ms-20261209-d76119 are titlul „…proiectul de Hotărâre a
 * Guvernului”, iar textul e o ordonanță de urgență), apoi din titlu, apoi din adresă. În titlu contează doar ce e înainte
 * de „privind” sau „pentru”: „Ghidul solicitantului elaborat în baza Hotărârii Guvernului…” nu e o hotărâre.
 */
export function actType(title, hint = '', text = '') {
  const heading = headingType(text);
  if (heading) return heading;
  const head = title.split(/\s(?:privind|pentru|cu privire la|[îi]n baza|de aplicare)\s/i)[0];
  let best = null;
  for (const [t, re] of TYPES) {
    const m = re.exec(head);
    if (m && (!best || m.index < best.index)) best = { t, index: m.index };
  }
  return best?.t ?? HINTS.find(([, re]) => re.test(hint))?.[0] ?? 'altul';
}

/**
 * Ordinea în care merită analizate proiectele deschise: legile și ordonanțele întâi (bugetul, codurile), apoi hotărârile și
 * restul; în fiecare grup, cele mai noi întâi, fiindcă multe se adoptă în câteva zile, înainte de termen.
 */
const WEIGHT = { OUG: 0, OG: 0, lege: 0, HG: 1 };
export const analysisOrder = (a, b) => (WEIGHT[a.tip] ?? 2) - (WEIGHT[b.tip] ?? 2) || b.publicat.localeCompare(a.publicat) || a.termen.localeCompare(b.termen) || a.slug.localeCompare(b.slug);
