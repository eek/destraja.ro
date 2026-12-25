// Formate și etichete în română pentru paginile actelor.

const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];

export function dateRo(iso) {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return String(iso);
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** Ziua de azi la București: după ea se aleg formele aplicabile și timpul verbelor. */
const BUCHAREST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' });
export const todayRo = () => BUCHAREST.format(new Date());

export const isIsoDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** „1 modificare”, „5 modificări”, „20 de modificări”. */
export function countWord(n, one, many) {
  if (n === 1) return `1 ${one}`;
  const rest = Math.abs(n) % 100;
  return `${n.toLocaleString('ro-RO')}${(rest === 0 && n !== 0) || rest >= 20 ? ' de' : ''} ${many}`;
}

/** „1, 2 și 3”. */
export const listRo = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} și ${xs.at(-1)}`);

/** „Din 28 de articole, 27 au fost abrogate (forma din 5 iulie 2019). A rămas doar articolul 6.”, din Generation.articlesLeft(). */
export function articlesLeftText({ total, left, since }) {
  const names = left.map((x) => x.label.replace(/^Articolul/, 'articolul'));
  const form = since ? ` (forma din ${dateRo(since)})` : '';
  if (!names.length) return `Toate cele ${countWord(total, 'articol', 'articole')} au fost abrogate${form}.`;
  const rest = names.length === 1 ? `A rămas doar ${names[0]}` : names.length <= 3 ? `Au rămas doar ${names.slice(0, -1).join(', ')} și ${names.at(-1)}` : `Au rămas ${names.length}`;
  return `Din ${countWord(total, 'articol', 'articole')}, ${total - names.length} au fost abrogate${form}. ${rest}.`;
}

/** Eticheta tipului se termină în -a (Legea, Decizia, Hotărârea) → feminin. */
export const feminine = (act) => /a$/.test((act.kind_label || '').split(' ')[0]);
/** „Normele”, „Instrucțiunile”, „Criteriile”, „Reguli”: plural. */
export const plural = (act) => /^(?:\p{L}+(?:ele|ile)|Norme|Anexe|Reguli|Standarde|Cerințe|Criterii|Condiții|Dispoziții|Instrucțiuni|Reglementări|Precizări|Proceduri|Metode|Metodologii|Atribuții|Amendamente|Protocoale|Programe|Măsuri|Prescripții|Tarife)(?!\p{L})/u.test(act.kind_label || '');
const PLURAL = { o: 'le', ei: 'lor' };
/** Forma după felul actului; pluralul se face din feminin: „Publicată” → „Publicate”, „o” → „le”. */
export const agree = (act, m, f) => (plural(act) ? (m === f ? f : PLURAL[f] ?? f.replace(/ă$/, 'e')) : feminine(act) ? f : m);
/** Ca agree(), pentru mai multe cuvinte: „a fost aprobat”, „a fost aprobată”, „au fost aprobate”. */
export const agreeAll = (act, m, f, many) => (plural(act) ? many : feminine(act) ? f : m);

const PART = { I: 'Partea I', V: 'Partea a V-a' };

/** „Publicată în Monitorul Oficial, Partea I, nr. 372 din 28 aprilie 2006”. */
export function moLine(act, mo = act) {
  const pub = agree(act, 'Publicat', 'Publicată');
  const part = mo.mo_part;
  if (mo.mo_number === 0) return `${pub} fără număr de Monitor (Portalul Legislativ îl trece la „nr. 0”: nu a apărut în Monitorul Oficial)`;
  const nr = mo.mo_number != null ? `nr. ${mo.mo_number}${mo.mo_bis ? ' bis' : ''}` : '';
  const din = mo.mo_date ? `din ${dateRo(mo.mo_date)}` : '';
  if (part === 'BO') return `${pub} în Buletinul Oficial ${[nr, din].filter(Boolean).join(' ')}`.trim();
  if (part === 'Broșură') return `${pub} într-o broșură${din ? `, ${din}` : ''}`;
  if (!nr && !din) return null;
  return `${pub} în Monitorul Oficial${PART[part] ? `, ${PART[part]}` : ''}${nr ? `, ${nr}` : ''}${din ? ` ${din}` : ''}`;
}

/** Monitorul în care a apărut un text, ca loc: „Monitorul Oficial nr. 1066 din 17 noiembrie 2004”. */
export function gazetteText(p) {
  if (p.mo_number === 0) return 'fără număr de Monitor Oficial';
  return `${p.mo_part === 'BO' ? 'Buletinul Oficial' : 'Monitorul Oficial'}${p.mo_number != null ? ` nr. ${p.mo_number}${p.mo_bis ? ' bis' : ''}` : ''}${p.mo_date ? ` din ${dateRo(p.mo_date)}` : ''}`;
}

export const EFFECT = {
  modifica: { verb: 'modifică', past: 'modificat', noun: 'modificare' },
  completeaza: { verb: 'completează', past: 'completat', noun: 'completare' },
  abroga: { verb: 'abrogă', past: 'abrogat', noun: 'abrogare' },
  suspenda: { verb: 'suspendă', past: 'suspendat', noun: 'suspendare' },
  proroga: { verb: 'prorogă', past: 'prorogat', noun: 'prorogare' },
  deroga: { verb: 'derogă de la', past: 'derogat', noun: 'derogare' },
  rectifica: { verb: 'rectifică', past: 'rectificat', noun: 'rectificare' },
  republica: { verb: 'republică', past: 'republicat', noun: 'republicare' },
  aproba: { verb: 'aprobă', past: 'aprobat', noun: 'aprobare' },
  aproba_cu_modificari: { verb: 'aprobă cu modificări', past: 'aprobat cu modificări', noun: 'aprobare cu modificări' },
  respinge: { verb: 'respinge', past: 'respins', noun: 'respingere' },
  ccr_admite: { verb: 'admite o excepție de neconstituționalitate privind', past: 'declarat neconstituțional', noun: 'decizie CCR' },
  ccr_interpretativa: { verb: 'interpretează (decizie CCR)', past: 'interpretat', noun: 'decizie CCR interpretativă' },
  interpreteaza: { verb: 'interpretează', past: 'interpretat', noun: 'interpretare' },
  pune_in_aplicare: { verb: 'pune în aplicare', past: 'pus în aplicare', noun: 'punere în aplicare' },
  alta: { verb: 'privește', past: 'legat', noun: 'legătură' },
};
export const effectVerb = (e) => (EFFECT[e] || EFFECT.alta).verb;

export const STATUS = {
  in_vigoare: { label: 'În vigoare', note: 'după Portalul Legislativ', tone: 'green' },
  abrogat: { label: 'Abrogat', labelF: 'Abrogată', tone: 'red' },
  suspendat: { label: 'Suspendat', labelF: 'Suspendată', tone: 'amber' },
  respins: { label: 'Respins', labelF: 'Respinsă', tone: 'red' },
  necunoscut: { label: 'Stare necunoscută', tone: 'muted' },
  // Contract v1.6: efectul a trecut în actul modificat (nu e abrogat, dar nici un act de sine stătător în vigoare).
  incorporat: { label: 'Încorporat', labelF: 'Încorporată', tone: 'info' },
  ratificat: { label: 'Ratificare', tone: 'info' },
  // Legea de aprobare a unei ordonanțe: pagina arată starea ordonanței (render.mjs), nu o etichetă proprie.
  urmeaza_ordonanta: { label: 'Urmează ordonanța', tone: 'info' },
  // Legea bugetului unui an trecut: s-a încheiat cu anul, fără să fi fost abrogată.
  expirat: { label: 'Expirat', labelF: 'Expirată', tone: 'expired' },
};

const SHORT_KIND = { oug: 'OUG', og: 'OG', hg: 'HG' };
/** „OUG nr. 109/2024”, „OG nr. 2/2001”, „HG nr. 1234/2022”; altfel citarea întreagă (sau numele codului). */
export function shortCite(a) {
  if (!a) return '';
  if (SHORT_KIND[a.kind] && a.number_raw && a.year) return `${SHORT_KIND[a.kind]} nr. ${a.number_raw}/${a.year}`;
  if (a.kind === 'cod' && a.code_name) return a.code_name;
  return a.cite;
}

// Ce ratifică o lege, după cuvântul de după verb: genitivul („ratificarea Acordului”) sau, după „aderarea (României) la”,
// nominativul („la Convenția”) → [articol, substantiv, gen pentru adjectiv; '' = fără adjectiv].
const INSTRUMENTS = [
  [/^acordu(?:lui|l)-cadru\b/i, 'un', 'acord-cadru', 'm'],
  [/^acordu(?:lui|l)\b/i, 'un', 'acord', 'm'],
  [/^acordurilor\b|^acordurile\b/i, '', 'acorduri', 'p'],
  [/^conven[țţ]i(?:ei|a)\b/i, 'o', 'convenție', 'f'],
  [/^conven[țţ]iilor\b|^conven[țţ]iile\b/i, '', 'convenții', 'p'],
  [/^protocolu(?:lui|l)\b/i, 'un', 'protocol', 'm'],
  [/^protoc[oa]alelor\b|^protocoalele\b/i, '', 'protocoale', 'p'],
  [/^tratatu(?:lui|l)\b/i, 'un', 'tratat', 'm'],
  [/^amendamentu(?:lui|l)\b/i, 'un', 'amendament la un acord internațional', ''],
  [/^amendamentelor\b|^amendamentele\b/i, '', 'amendamente la un acord internațional', ''],
  [/^memorandumu(?:lui|l)\b/i, 'un', 'memorandum', 'm'],
  [/^cartei\b|^carta\b/i, 'o', 'cartă', 'f'],
  [/^statutu(?:lui|l)\b/i, 'un', 'statut', 'm'],
  [/^aranjamentu(?:lui|l)\b/i, 'un', 'aranjament', 'm'],
  [/^contractu(?:lui|l)\b/i, 'un', 'contract', 'm'],
];
const KIND_OF_DEAL = /^(de (?:împrumut|imprumut|finan[țţ]are|garan[țţ]ie|grant|credit))\b/i;
const INTL = { m: 'internațional', f: 'internațională', p: 'internaționale' };
// Verbul din titlu (contract v1.6: ratificarea, aderarea, acceptarea sau aprobarea unui instrument internațional).
const VERBS = [
  [/\bratific[aă]r(?:ea|ii)\s+(.+)$/i, 'Ratifică'],
  [/\bacceptar(?:ea|ii)\s+(.+)$/i, 'Acceptă'],
  [/\baderar(?:ea|ii)\s+(?:Rom[âa]niei\s+)?la\s+(.+)$/i, 'Aderarea României la'],
  [/\baprobar(?:ea|ii)\s+(.+)$/i, 'Aprobă'],
];

/**
 * Ce face o lege de ratificare, după titlu: „Ratifică un acord internațional”, „Ratifică o convenție internațională”,
 * „Ratifică un acord de împrumut”, „Acceptă un amendament la un acord internațional”, „Aderarea României la o convenție
 * internațională”. Un titlu nerecunoscut dă „Ratifică un acord internațional”.
 */
export function ratificationPhrase(title) {
  for (const [verbRe, verb] of VERBS) {
    const m = verbRe.exec(title || '');
    if (!m) continue;
    const rest = m[1].trim();
    for (const [re, art, noun, g] of INSTRUMENTS) {
      if (!re.test(rest)) continue;
      const deal = KIND_OF_DEAL.exec(rest.replace(re, '').replace(/^[\s,]+/, ''));
      const tail = deal ? deal[1].toLowerCase().replace('imprumut', 'împrumut') : INTL[g];
      return `${verb} ${art ? `${art} ` : ''}${noun}${tail ? ` ${tail}` : ''}`;
    }
  }
  return 'Ratifică un acord internațional';
}

export const FOOTER_NOTE =
  'Copie informativă, după Portalul Legislativ (Ministerul Justiției). Textul oficial este cel publicat în Monitorul Oficial. destrajă.ro nu oferă consultanță juridică.';

export const portalUrl = (pid) => `https://legislatie.just.ro/Public/DetaliiDocument/${pid}`;
