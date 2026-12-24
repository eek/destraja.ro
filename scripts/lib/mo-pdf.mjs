// Textul unui act din Monitorul Oficial, Partea I, citit din PDF-ul numărului de la Consiliul Legislativ („Evidența
// legislației”, legată de pe www.clr.ro). Folosit de straja-oug.mjs când legislatie.just.ro nu răspunde: din 22 decembrie
// 2026 portalul cere o verificare Cloudflare pe care un program n-o poate trece.
//
// PDF-urile au text adevărat, nu scanări. Față de portal păstrează ghilimelele textelor introduse, dar numerele ridicate
// (art. 3^1, alin. (2^2)) sunt doar cifre mai mici, scrise puțin mai sus: le recunoaștem după mărime și înălțime. Fără asta,
// „art. 3^1” s-ar citi „art. 31”.
import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './atomic.mjs';

export const MO_PDF_BASE = 'http://86.105.216.122:83/MOfsWeb';
const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
export const dayRo = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

/** Adresa PDF-ului; null la numerele bis, a căror adresă n-o știm încă. */
export function moPdfUrl({ number, bis = false, date }) {
  if (!number || !date || bis) return null;
  return `${MO_PDF_BASE}/${date.slice(0, 4)}/${String(number).padStart(4, '0')}.pdf`;
}

/** PDF-ul numărului, din cache sau descărcat cu `fetchUrl` (care ține pauza); null dacă sursa nu-l are încă (404). */
export async function moPdf(mo, { cacheDir, fetchUrl }) {
  const url = moPdfUrl(mo);
  if (!url) return null;
  const file = path.join(cacheDir, `${mo.date.slice(0, 4)}-${mo.number}.pdf`);
  if (fs.existsSync(file)) return fs.readFileSync(file);
  const res = await fetchUrl(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Consiliul Legislativ: HTTP ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  if (body.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error('Consiliul Legislativ: răspunsul nu e un PDF');
  fs.mkdirSync(cacheDir, { recursive: true });
  writeFileAtomic(file, body);
  return body;
}

/** Rândurile unei pagini din bucățile de text ale PDF-ului: [{ str, transform, width }]. */
export function pageLines(items) {
  const lines = [];
  let line = null;
  for (const it of items) {
    if (!it.str) continue;
    const size = Math.abs(it.transform[3]) || Math.abs(it.transform[0]);
    const [x, y] = [it.transform[4], it.transform[5]];
    const rise = line ? y - line.y : 0;
    // Exponent: cifre mai mici decât rândul, ridicate cu cel mult jumătate de rând, lipite de ce e în stânga lor.
    if (line && /^\d{1,3}$/.test(it.str.trim()) && size <= line.size * 0.85 && rise > 0.5 && rise < line.size * 0.6 && x - line.end < size * 0.5 && x >= line.end - 2) {
      line.text = `${line.text.trimEnd()}^${it.str.trim()}`;
      line.end = x + it.width;
      continue;
    }
    if (line && Math.abs(rise) < 1.5 && x >= line.end - 3) {
      const gap = x - line.end;
      const glued = /\s$/.test(line.text) || /^\s/.test(it.str);
      // Golurile mari despart coloanele unui tabel; cele mici, cuvintele scrise cu alt font.
      line.text += (gap > line.size * 1.2 && !/\.{4,}\s*$/.test(line.text) ? ' | ' : !glued && gap > line.size * 0.12 ? ' ' : '') + it.str;
      line.end = x + it.width;
      continue;
    }
    line = { text: it.str, x, y, end: x + it.width, size };
    lines.push(line);
  }
  return lines.map((l) => l.text.replace(/[\s\u00a0]+/g, ' ').trim()).filter(Boolean);
}

/** Textul întreg al numărului, un rând de PDF pe rând. `pdfParse` e pdf-parse încărcat de apelant. */
export async function moText(buffer, pdfParse) {
  const { text } = await pdfParse(buffer, {
    pagerender: async (page) => pageLines((await page.getTextContent({ normalizeWhitespace: false, disableCombineTextItems: false })).items).join('\n'),
  });
  return text;
}

const fix = (s) => s.replace(/ş/g, 'ș').replace(/ţ/g, 'ț').replace(/Ş/g, 'Ș').replace(/Ţ/g, 'Ț');
// Capul paginii („MONITORUL OFICIAL AL ROMÂNIEI, PARTEA I, Nr. 1038/19.XII.2026”) și numărul ei, pe unul sau mai multe rânduri.
const PAGE_HEAD = /^(?:\d{1,3}\s*\|?\s*)?MONITORUL OFICIAL AL ROMÂNIEI,\s*PARTEA I\s*,\s*Nr\.\s*\d+(?:\s*bis)?\/\d+\.[IVX]+\.\d{4}(?:\s*\|?\s*\d{1,3})?$/gim;
// Un rând nou începe aici și când cel dinainte nu s-a terminat cu punct.
const PREAMBLE = /^(?:având în vedere|ținând (?:cont|seama)|luând în considerare|întrucât|în considerarea|în temeiul|pentru a |văzând)/i;
const STARTS = /^(?:[„"]?(?:Art\.\s|(?:Articolul|CAPITOLUL|Capitolul|SECȚIUNEA|Secțiunea|TITLUL|Titlul)\s|ANEX[AE](?:\s|$))|[„"]?\(\d+(?:\^\d+)?\)|[„"]?\d+(?:\^\d+)?\.\s|[„"]?[a-z]{1,2}(?:\^\d+)?\)|[–—-]\s|\||București, \d|Nr\. \d+\.$|PRIM-MINISTRU|Contrasemnează)/;
// Rândurile de semnături și titlul unei anexe nu se lipesc de ce urmează.
const ALONE = /^(?:PRIM-MINISTRU|Contrasemnează:?|ANEX[AE](?: [Nn]r\. ?\d+)?)$/;

/** Rândurile de PDF lipite în paragrafe, ca în textul de pe portal. */
export function paragraphs(lines) {
  const out = [];
  for (const line of lines) {
    const prev = out.at(-1);
    const flows = prev != null && !(PREAMBLE.test(line) && /,$/.test(prev)) && !STARTS.test(line) && !line.includes(' | ') && !prev.includes(' | ') && !/[.;:!?”"]$/.test(prev) && !ALONE.test(prev);
    // Cratima de la capăt de rând rămâne: în Monitorul Oficial cuvintele nu se despart în silabe, dar „2014-2020” da.
    if (flows) out[out.length - 1] = `${prev}${/[a-zăâîșț\d]-$/i.test(prev) ? '' : ' '}${line}`;
    else out.push(line);
  }
  return out;
}

/** Rândurile numărului, fără capetele de pagină. */
function actLines(text) {
  return fix(text)
    .replace(/(MONITORUL OFICIAL AL ROMÂNIEI,)\s*\n\s*(PARTEA I)\s*\n?\s*(,\s*Nr\.)/g, '$1 $2$3')
    .replace(PAGE_HEAD, '\u0000')
    .replace(/\u0000\n\d{1,3}(?=\n)/g, '\u0000')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && l !== '\u0000');
}

const SIGNED = /^București, (\d{1,2}) ([a-z]+) (\d{4})\.$/;
// Actul următor sau capul altei părți a sumarului: acolo se termină anexele.
const NEXT_ACT = /^(?:GUVERNUL ROMÂNIEI|PARLAMENTUL ROMÂNIEI|PREȘEDINTELE ROMÂNIEI|(?:ACTE|DECIZII|DECRETE|HOTĂRÂRI|ORDONANȚE|LEGI|RECTIFICĂRI)\b.*[A-ZȚȘĂÂÎ]|ORDONANȚĂ|HOTĂRÂRE|DECIZIE|ORDIN|DECRET|LEGE|EDITOR:)/;
const isOugHead = (l) => /^ORDONANȚĂ DE URGENȚĂ$/.test(l);

/** Ziua Monitorului, din capul paginii („Nr. 1038/19.XII.2026”); null dacă PDF-ul e al altui număr. */
export function moDate(text, number) {
  const m = /Nr\.\s*(\d+)\/(\d{1,2})\.([IVX]+)\.(\d{4})/.exec(text);
  const month = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'].indexOf(m?.[3]) + 1;
  return m && month && Number(m[1]) === number ? `${m[4]}-${String(month).padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
}

/**
 * Ordonanțele de urgență dintr-un număr (moText): { n, date, title, text }, cu anexele lor. Capetele sunt rândul „ORDONANȚĂ DE
 * URGENȚĂ” și „București, <data>. / Nr. <n>.” de sub semnături; fără amândouă, ordonanța nu se ia, ca să nu ajungă textul altui
 * act pe pagina ei.
 */
export function ougsIn(text) {
  const all = actLines(text);
  const found = [];
  let from = -1;
  for (let i = 0; i < all.length; i++) {
    if (isOugHead(all[i])) from = i;
    const m = SIGNED.exec(all[i]);
    if (!m) continue;
    const n = Number(/^Nr\. (\d+)\.$/.exec(all[i + 1] ?? '')?.[1]);
    const month = MONTHS.indexOf(m[2]) + 1;
    if (from >= 0 && n && month) {
      let end = i + 2;
      if (/^ANEX/.test(all[end] ?? '')) while (end < all.length && !NEXT_ACT.test(all[end])) end++;
      const body = all.slice(from + 1, end);
      const cut = body.findIndex((l) => PREAMBLE.test(l) || /^(?:Guvernul României|Art(?:\.|icolul)|CAPITOLUL)/.test(l));
      if (cut > 0) {
        found.push({
          n,
          date: `${m[3]}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}`,
          title: body.slice(0, cut).join(' '),
          text: paragraphs(body.slice(cut)).join('\n'),
        });
      }
    }
    // Semnătura încheie actul: următorul are capul lui.
    from = -1;
  }
  return found;
}

/** Textul de scris în ordonanta.txt, cu același cap ca al portalului; fără Monitor când nu-l știm. */
export function ougText({ n, date, title, text }, mo) {
  const head = ['ORDONANȚĂ DE URGENȚĂ nr.', n, 'din', dayRo(date), title, 'EMITENT GUVERNUL ROMÂNIEI'].filter(Boolean).join(' ');
  return `${head}${mo?.number ? `\nPublicat în\nMONITORUL OFICIAL nr. ${mo.number}${mo.bis ? ' bis' : ''} din ${dayRo(mo.date)}` : ''}\n${text}`;
}
