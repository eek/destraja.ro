// Textul unei ordonanțe de urgență așa cum a fost publicat, din biblioteca noastră de acte (destraja.ro/acte), pentru
// scripts/straja-oug.mjs. Din 22 decembrie 2026 Portalul Legislativ refuză programele, iar cele peste 4.000 de ordonanțe
// încă neanalizate nu-și mai puteau lua textul de nicăieri, deși biblioteca îl are la toate în afară de OUG nr. 5/2003.
//
// Biblioteca ține separat formele consolidate (`versions`) și textul fiecărei publicări (`texts`). Analiza are nevoie de al
// doilea: ce a adoptat Guvernul, fără schimbările de după. Era 0 e publicarea inițială, celelalte sunt republicări.
//
// Pe 24 decembrie 2026, la cele 60 de ordonanțe cu textul luat de la portal, cel din bibliotecă e același cuvânt cu cuvânt,
// în afară de scrierea unui titlu („Articol unic” / „Articolul unic”). Copia are și defecte: la 21 de ordonanțe lipsesc
// cuvinte de după un semn „<” (la 6, mai mult de 30), ca în textul luat de la portal. Articolele citate dintr-o altă lege
// sunt despărțite uneori ca ale actului, dar ordinea și cuvintele rămân, deci aici nu strică nimic.
import { findAct } from './lege-arhiva.mjs';
import { commaBelow, roDate } from './oug.mjs';

// Butonul de pliere al portalului, rămas în text ca „ ... ” la sfârșitul unui punct sau înaintea următorului: acolo se rupe
// rândul. Punctele de completat dintr-un formular („nr. ... din ...”) rămân.
const ITEM = String.raw`\(?(?:\d{1,3}|[a-zăâîșț]{1,2}|[ivx]{1,4})(?:\^\d+)?[.)]\s`;
const FOLD = new RegExp(String.raw`(?<=[;:,”“"»)])(?:\s+\.\.\.)+(?=\s|$)|(?<=\.)(?:\s+\.\.\.)+(?=\s*$|\s*\n|\s+[\p{Lu}„"«(\d])|\s+\.\.\.\s+(?=${ITEM})`, 'gu');
// Liniile de despărțire și, la copiile din scriptogre, începutul unei etichete la sfârșitul textului.
const RULE = /\s*(?:-{5,}|[─—]{3,})\s*|\s*<\/?div>?\s*$/gu;

const linesOf = (text) =>
  commaBelow(text)
    .replace(FOLD, '\n')
    .replace(RULE, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t\u00a0]+/g, ' ').replace(/ +([,;)]|\.(?!\.))/g, '$1').trim())
    .filter((l) => l && l !== '...');

const blockLines = (b) => {
  if (b.t === 'missing') return [];
  if (b.t === 'table') return (b.rows ?? []).flatMap((r) => linesOf(r.map((c) => String(c ?? '').replace(/\s+/g, ' ').trim()).join(' | ')));
  return linesOf(b.text ?? '');
};

/** Rândurile actului, cu titlurile capitolelor, ale articolelor și ale anexelor, ca pe pagina portalului. */
export function docLines(doc) {
  const lines = (doc.items ?? []).flatMap((it) => {
    if (it.k === 'h') return linesOf([it.label, it.title].filter(Boolean).join('\n'));
    const titled = !['preambul', 'formula'].includes(it.u.kind);
    return [...(titled ? linesOf([it.u.label ?? it.label, it.u.title].filter(Boolean).join('\n')) : []), ...(it.u.blocks ?? []).flatMap(blockLines)];
  });
  // „Articolul VII^1” a ajuns în copie pe două rânduri, „Articolul VII” și „^1”.
  return lines.join('\n').replace(/^(Articolul [IVXLC]+)\n(\^\d+)[ \n]*/gm, '$1$2\n').split('\n');
}

const SIGNATURE = /Bucure[șs]ti,?\s+(\d{1,2}\s+[a-zăâîșț]+\s+\d{4})[\s.,]*Nr\.?\s*([\d.]*\d)\.?/gi;
// Semnătura, nu „viceprim-ministru” și nici prim-ministrul pomenit într-un articol.
const PREMIER = /PRIM[- –]*MINISTRU|(?:^|\n)\s*(?:p\.\s*)?Prim[- –]*ministru/;
const HAS_ARTICLE = /(?:^|\n)\s*(?:Articol(?:ul)?|ART\.?|Art\.?)\s*(?:\d|[IVX]+|unic)/i;
const OWN_ANNEX = /anex(?:a|ele|ei|elor)\b[^.;\n]{0,70}?\bfac(?:e)?\s+parte\s+integrant[ăa]\s+din\s+prezenta\s+ordonan/i;
// Ce rămâne după semnături când anexa e doar numită: titlul ei sau o legătură („Anexă PROTOCOL 8 20/10/1999”).
const ANNEX_STUB = /(?:^|\n)\s*Anex[aăe]\S*(?:\s+nr\.?\s*\d+)?|[A-ZĂÂÎȘȚ]{4,}[A-ZĂÂÎȘȚ .]*(?:\d+\s+)?\d{2}\/\d{2}\/\d{4}/gu;

/** Ordonanța își anunță o anexă care nu e în text: după semnături nu mai urmează nimic. */
function lacksAnnex(text) {
  if (!OWN_ANNEX.test(text)) return false;
  const signed = [...text.matchAll(SIGNATURE)].at(-1);
  if (signed) return text.slice(signed.index + signed[0].length).replace(ANNEX_STUB, '').trim().length < 60;
  // Fără „București, …. Nr. …” (ordonanțele vechi) după prim-ministru vin miniștrii, fără cifre; o anexă are cifre sau e lungă.
  const after = text.slice(text.search(PREMIER)).replace(ANNEX_STUB, '');
  return !/\d/.test(after) && after.length < 1500;
}

/** O imagine în locul unei formule sau al unui tabel, înaintea semnăturilor (cele din anexe sunt sigle și schițe). */
function imageInAct(doc) {
  for (const it of doc.items ?? []) {
    if (it.k !== 'u') continue;
    if (it.u.kind === 'anexa') return false;
    for (const b of it.u.blocks ?? []) {
      if (b.t === 'missing') return true;
      if (/(?:^|\n)\s*ANEX[AĂE]/i.test(b.text ?? '') || PREMIER.test(b.text ?? '')) return false;
    }
  }
  return false;
}

/**
 * Textul unui document „published” din bibliotecă, dacă e întreg și al ordonanței cerute ({ n, date }).
 * @returns {{ ok: true, text: string } | { ok: false, reason: string }}
 */
export function publishedText(doc, item) {
  const no = (reason) => ({ ok: false, reason: `biblioteca noastră: ${reason}` });
  if (doc?.kind !== 'published' || doc.era) return no('nu are textul primei publicări');
  // „ORDONANȚĂ DE URGENȚĂ nr. 83 din 18 decembrie 2025”; copiile din scriptogre au aici alte forme, fără număr sau fără zi.
  const head = /\bnr\.\s*([\d.]+)\s+din\s+(\d{1,2}\s+\S+\s+\d{4})$/i.exec(commaBelow(doc.header?.designation));
  const text = docLines(doc).join('\n');
  const signed = [...text.matchAll(SIGNATURE)].at(-1);
  for (const [number, day] of [head && [head[1], head[2]], signed && [signed[2], signed[1]]].filter(Boolean)) {
    if (Number(number.replace(/\./g, '')) !== item.n) return no(`textul e al ordonanței nr. ${number}`);
    if (roDate(day.toLowerCase()) !== item.date) return no(`în text scrie altă zi, ${day}`);
  }
  if (!HAS_ARTICLE.test(text)) return no('textul n-are niciun articol');
  if (!signed && !PREMIER.test(text)) return no('textul se oprește înaintea semnăturilor');
  if (doc.completeness?.annexes === 'missing') return no('anexa e publicată ca document separat');
  if (lacksAnnex(text)) return no('lipsește anexa');
  if (imageInAct(doc)) return no('o formulă sau un tabel e imagine');
  return { ok: true, text };
}

/** Textul publicat al ordonanței din copia locală a arhivei (openArchive din lege-arhiva.mjs), cu numărul, anul și ziua ei. */
export function archiveText(g, item) {
  const act = findAct(g, { tipAct: 'ORDONANȚĂ DE URGENȚĂ', numar: String(item.n), an: item.year });
  if (!act) return null;
  if (act.act_date !== item.date) return { ok: false, reason: `biblioteca noastră: ordonanța cu numărul acesta e din ${act.act_date}` };
  const first = g.texts(act.id).find((t) => t.era === 0);
  return first ? publishedText(g.doc(first.doc), item) : null;
}

/**
 * Același text, din răspunsurile /acte/api/acte/<slug>/text?forma=publicata, când copia locală nu-l are. `ask(url)` face
 * cererea și întoarce JSON-ul (sau null la 404); textele lungi vin pe bucăți, cu `next_unit`.
 */
export async function apiText(ask, api, item) {
  const items = [];
  let from = '';
  let first = null;
  do {
    const r = await ask(`${api}/acte/${item.slug}/text?forma=publicata&max=30000${from ? `&de_la=${encodeURIComponent(from)}` : ''}`);
    if (!r?.available) return { ok: false, reason: 'biblioteca noastră: nu are textul' };
    first ??= r;
    for (const u of r.units ?? []) {
      if (u.text_truncated) return { ok: false, reason: `biblioteca noastră: ${u.label} e prea lung pentru API` };
      const kind = /^anexa/.test(u.id) ? 'anexa' : ['preambul', 'formula'].includes(u.id) ? u.id : 'articol';
      items.push({ k: 'u', id: u.id, u: { kind, label: u.label, blocks: [{ text: u.text }] } });
    }
    from = r.next_unit;
  } while (from);
  // Actul e cel cerut după numărul, anul și ziua Monitorului: ziua ordonanței se verifică în text, la semnături.
  const mo = item.mo && `nr. ${item.mo.number}${item.mo.bis ? ' bis' : ''} din `;
  const at = mo ? first.label.indexOf(mo) : -1;
  if (!first.act?.cite?.endsWith(`nr. ${item.n}/${item.year}`) || at < 0 || !first.label.slice(at + mo.length).startsWith(dayRo(item.mo.date))) return { ok: false, reason: 'biblioteca noastră: API-ul a dat alt act' };
  return publishedText({ kind: first.form?.kind, era: first.form?.era, header: {}, completeness: first.completeness, items }, item);
}
const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const dayRo = (iso) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
