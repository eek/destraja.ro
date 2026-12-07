// Legea de aprobare a unei ordonanțe de urgență, cât e la Senat (fără cereri, ca să poată fi încercat): căutarea din
// legis/lista.aspx, fișa proiectului și ce scriem pe pagină. Cererile le face scripts/straja-oug.mjs --senat.
//
// Senatul are în căutarea proiectelor un filtru „Pentru aprobarea: Ordonanței de Urgență a Guvernului”. Cu anul
// înregistrării (ddAni) lista e mică (52 de proiecte în 2026, 190 KB); fără an vin toate, de la 1992 (4.265, 9,7 MB):
// le-am cerut o singură dată, pe 7 decembrie 2026, pentru legătura dintre fiecare ordonanță și proiectul ei de la Senat.
// Fiecare rând are numărul (L640/2026, sau B671/2026 cât nu e încă prezentat în Biroul permanent), titlul și stadiul.
// Fișa (legis/lista.aspx?nr_cls=L640&an_cls=2026) dă restul: prima cameră, termenul de adoptare tacită, votul din plen
// și, după trimitere, numărul de la Cameră.
import { approvedOugs, decodeEntities, foldRo } from './oug.mjs';

/** Textul unui fragment HTML, pe un rând, cu diacriticele cu virgulă (ţ → ț) și ã → ă, cum scrie Senatul „publicatã”. */
export function senatText(html) {
  return decodeEntities(String(html ?? '').replace(/<[^>]+>/g, ' '))
    .replace(/ş/g, 'ș')
    .replace(/Ş/g, 'Ș')
    .replace(/ţ/g, 'ț')
    .replace(/Ţ/g, 'Ț')
    .replace(/ã/g, 'ă')
    .replace(/\s+/g, ' ')
    .trim();
}

const roDay = (dd, mm, yyyy) => `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;

/**
 * Rezultatele căutării: fiecare proiect de aprobare (sau de respingere) a unei ordonanțe de urgență, cu ordonanța lui.
 * Lista e de la cel mai nou la cel mai vechi; la o ordonanță cu două proiecte îl păstrăm pe cel mai nou.
 * @returns {{ slug: string, kind: string, numar: string, titlu: string, stadiu: string }[]}
 */
export function parseSenatSearch(html) {
  const table = String(html ?? '').split('id="ctl00_B_Center_Lista_grdLista"')[1]?.split('</table>')[0] ?? '';
  const out = [];
  const seen = new Set();
  for (const [, row] of table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const numar = row.match(/<font[^>]*>\s*([BL]\d+\/\d{4})\s*<\/font>/i)?.[1];
    if (!numar) continue;
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1]);
    const titlu = senatText(row.match(/<b>([\s\S]*?)<\/b>/i)?.[1] ?? '');
    const stadiu = senatText(cells.at(-1) ?? '');
    for (const a of approvedOugs(titlu)) {
      if (seen.has(a.slug)) continue;
      seen.add(a.slug);
      out.push({ slug: a.slug, kind: a.kind, numar, titlu, stadiu });
    }
  }
  return out;
}

/**
 * Fișa unui proiect de la Senat: numerele, prima cameră, stadiul, termenul de adoptare tacită, rândurile din „Derularea
 * procedurii” și votul din plen (sau adoptarea tacită), cu data.
 */
export function parseSenatSheet(html) {
  const h = String(html ?? '');
  if (!/Stadiu\s*:/i.test(h)) return null;
  const field = (label) => {
    const m = h.match(new RegExp(`${label}\\s*:\\s*</td>\\s*<td[^>]*>([\\s\\S]*?)</td>`, 'i'));
    return m ? senatText(m[1]) || null : null;
  };
  const timeline = [];
  for (const m of h.matchAll(/<tr[^>]*>\s*<td[^>]*>\s*(\d{2})-(\d{2})-(\d{4})\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/gi)) {
    const action = senatText(m[4].split(/<input/i)[0]);
    if (action) timeline.push({ date: roDay(m[1], m[2], m[3]), action });
  }
  const tacit = field('Termen adoptare')?.match(/se [îi]mpline[șs]te la data de (\d{2})\.(\d{2})\.(\d{4})/i);
  // „adoptat de Senat rezultat vot pentru= 85 contra=0 abțineri=1”; „respins de Senat …”; „adoptat tacit …”.
  let vote = null;
  for (const t of timeline) {
    const m = t.action.match(/^(adoptat|respins)\b(?:[^.]*?)\b(?:de Senat|tacit)/i);
    if (!m) continue;
    const n = (k) => Number(t.action.match(new RegExp(`${k}\\s*=\\s*(\\d+)`, 'i'))?.[1] ?? NaN);
    vote = {
      kind: m[1].toLowerCase() === 'respins' ? 'respins' : 'adoptat',
      tacit: /tacit/i.test(t.action),
      date: t.date,
      ...(Number.isFinite(n('pentru')) && { pentru: n('pentru'), contra: n('contra'), abtineri: n('ab[țţt]ineri') }),
    };
  }
  const sent = timeline.findLast((t) => /trimis (?:la|spre) Camera Deputa/i.test(t.action));
  const cdep = field('Număr de înregistrare Camera Deputaților');
  return {
    numar: field('Număr de înregistrare Senat')?.match(/[BL]\d+\/\d{4}/)?.[0] ?? null,
    cdepNr: cdep?.match(/PL-?x\s*\d+\/\d{4}/i)?.[0]?.replace(/^PL-?x\s*/i, 'PL-x ') ?? null,
    primaCamera: field('Prima cameră'),
    stadiu: field('Stadiu'),
    termenTacit: tacit ? roDay(tacit[1], tacit[2], tacit[3]) : null,
    vote,
    sentAt: sent?.date ?? null,
    timeline,
  };
}

/**
 * Stadiul, ca o cheie: din rândul căutării (`stadiu`) și, dacă am citit-o, din fișă. Vezi `senatStageLabel` pentru ce scrie.
 * @returns {'inregistrat'|'comisii'|'raport'|'ordine_de_zi'|'adoptat'|'respins'|'camera'|'promulgare'|'lege'|'reexaminare'|'mediere'|'retras'|'respins_cdep'|'altul'}
 */
export function senatStage(stadiu, sheet = null) {
  const s = foldRo(stadiu);
  if (/a devenit legea/.test(s)) return 'lege';
  if (/promulgare/.test(s)) return 'promulgare';
  if (/trimis la camera/.test(s)) return 'camera';
  if (/respins de camera deputatilor/.test(s)) return 'respins_cdep';
  if (/retras|clasat|restituit/.test(s)) return 'retras';
  if (/reexaminare/.test(s)) return 'reexaminare';
  if (/mediere/.test(s)) return 'mediere';
  if (/^respins/.test(s)) return 'respins';
  if (/^adoptat/.test(s)) return 'adoptat';
  if (/ordinea de zi|dezbatere in plen|in dezbatere/.test(s)) return 'ordine_de_zi';
  if (/raport/.test(s)) return 'raport';
  if (/comisii/.test(s)) return 'comisii';
  if (/inregistrat/.test(s)) return 'inregistrat';
  return sheet?.vote ? sheet.vote.kind : 'altul';
}

/** Stadiile în care proiectul e încă la Senat (fișa se mai schimbă). */
export const SENATE_OPEN = new Set(['inregistrat', 'comisii', 'raport', 'ordine_de_zi', 'adoptat', 'respins', 'reexaminare', 'altul']);

const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
/** „2026-11-25” → „25 noiembrie 2026”. */
export const dayRo = (iso) => (iso ? `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : '');

/**
 * Ce scriem lângă „Legea de aprobare” cât proiectul e (sau a fost) la Senat, fără numărul lui (îl pune pagina, cu
 * legătura spre fișă). `item` e rândul din data/ordonante/senat.json: { numar, stadiu, sheet? }.
 * @returns {{ stage: string, label: string, note: string|null, law?: { n: number, year: number } }}
 */
export function senatStageLabel(item, today) {
  const sheet = item.sheet ?? null;
  const stage = senatStage(item.stadiu, sheet);
  const vote = sheet?.vote ?? null;
  const voted = (kind) => {
    const how = vote?.tacit ? `${kind === 'respins' ? 'Respinsă' : 'Adoptată'} tacit de Senat` : `${kind === 'respins' ? 'Respinsă' : 'Adoptată'} de Senat`;
    return vote?.date ? `${how} pe ${dayRo(vote.date)}` : how;
  };
  const tacit = sheet?.termenTacit && sheet.termenTacit >= today ? `termenul de adoptare tacită: ${dayRo(sheet.termenTacit)}` : null;
  switch (stage) {
    case 'inregistrat':
      return /comun/i.test(sheet?.primaCamera ?? '')
        ? { stage, label: 'Înregistrată la Senat, pentru ședința comună a Camerei și Senatului', note: null }
        : { stage, label: 'Înregistrată la Senat, încă netrimisă la comisii', note: tacit };
    case 'comisii':
      return { stage, label: 'La comisiile Senatului', note: tacit };
    case 'raport':
      return { stage, label: 'La Senat, cu raportul comisiilor', note: tacit };
    case 'ordine_de_zi':
      return { stage, label: 'Pe ordinea de zi a plenului Senatului', note: tacit };
    case 'adoptat':
    case 'respins':
      return { stage, label: voted(vote?.kind ?? stage), note: null };
    case 'camera':
      return { stage, label: `${voted(vote?.kind ?? 'adoptat')}, trimisă la Cameră${sheet?.cdepNr ? ` (${sheet.cdepNr})` : ''}`, note: null };
    case 'promulgare':
      return { stage, label: 'Adoptată de Parlament, trimisă la promulgare', note: null };
    case 'lege': {
      const m = item.stadiu.match(/Legea nr\.\s*(\d+)\s*\/\s*(?:\d{1,2}\.\d{1,2}\.)?(\d{4})/i);
      return m
        ? { stage, label: `A devenit Legea nr. ${m[1]}/${m[2]}`, note: null, law: { n: Number(m[1]), year: Number(m[2]) } }
        : { stage, label: 'A devenit lege', note: null };
    }
    case 'respins_cdep':
      return { stage, label: 'Respinsă de Camera Deputaților', note: null };
    case 'reexaminare':
      return { stage, label: 'În reexaminare la Senat', note: null };
    case 'mediere':
      return { stage, label: 'În mediere între Cameră și Senat', note: null };
    case 'retras':
      return { stage, label: `La Senat: ${item.stadiu.charAt(0).toLowerCase()}${item.stadiu.slice(1)}`, note: null };
    default:
      return { stage, label: `La Senat: ${item.stadiu}`, note: null };
  }
}

/**
 * Fișa proiectului merită citită azi? Cât e la Senat: prima dată, după un alt stadiu sau alt număr în listă și apoi o
 * dată pe săptămână. Trimis la Cameră: o singură dată, pentru data votului și numărul de la Cameră. Lege, promulgare,
 * retras: niciodată, lista spune tot (pe 7 decembrie 2026, 370 din cele 386 de ordonanțe fără proiect în lista Camerei).
 */
export function sheetDue(item, today) {
  const stage = senatStage(item.stadiu, item.sheet);
  if (!SENATE_OPEN.has(stage) && stage !== 'camera') return false;
  if (!item.sheet || item.sheet.listStadiu !== item.stadiu || item.sheet.numar !== item.numar) return true;
  if (stage === 'camera') return false;
  const last = item.sheet.readAt?.slice(0, 10) ?? '0000-00-00';
  return (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${last}T12:00:00Z`)) / 86_400_000 >= 7;
}
