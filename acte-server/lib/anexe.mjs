// Anexele care nu sunt în textul unui act. Portalul publică multe anexe (norme, regulamente, tratate) ca documente separate,
// iar în locul lor textul are doar legătura: „NORMA 10/12/2002”. Cele mai multe sunt și ele acte în arhiva noastră: spunem
// care sunt și trimitem la ele. Restul le numim ca lipsă, cu actul de pe portal. `completeness.annexes = 'partial'` din date
// (contract §4.1) nu ajunge ca dovadă: înseamnă doar că textul are cuvântul „anexă” și nicio anexă a lui, deci o poartă și
// legile care modifică anexa altei legi.

import { countWord, listRo } from './format.mjs';
import { norm } from './norm.mjs';
import { isAnnex, itemLabel } from './textul.mjs';

const STUB_BYTES = 1500; // o anexă mai mare de atât are text
const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];

// „NORMA 30/08/2007”, „NORMA (R) 27/11/2001”, „REGULAMENT din 21 noiembrie 2001”, „1-3 ANEXA 11/08/2015”.
const LINK = /^(?:Anex\S*\s+)?(?:nr\.?\s+)?(?:([\d][\d, –-]*)\s)?((\p{Lu}[\p{Lu}+. -]{2,60}?)\s(?:(?:\(R\)|\d{1,4})\s)?(?:din\s)?(?:(\d{2})\/(\d{2})\/(\d{4})|(\d{1,2})\s(\p{Ll}+)\s(\d{4})))(?:\s\([\d-]+\))?$/u;

const textOf = (u) => [u.title, ...(u.blocks || []).map((b) => b.text)].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();

/** Legătura portalului care ține locul unei anexe: { label, word, date, numbers }, sau null când unitatea are text. */
export function annexLink(u) {
  if (u.children?.length || (u.blocks || []).some((b) => b.t && b.t !== 'p')) return null;
  const m = LINK.exec(textOf(u));
  if (!m) return null;
  const [, numbers, label, word, d, mo, y, day, month, year] = m;
  const date = d ? `${y}-${mo}-${d}` : `${year}-${String(MONTHS.indexOf(month) + 1).padStart(2, '0')}-${day.padStart(2, '0')}`;
  return { label, word, date, numbers: numbers?.trim() ?? null };
}

/** Titlul unei anexe care are doar titlu („REGULAMENT de organizare și funcționare a Direcției medicale”) sau nimic (''); altfel null. */
export function annexTitle(u) {
  if (u.children?.length || (u.blocks || []).some((b) => b.t && b.t !== 'p')) return null;
  const t = textOf(u);
  if (!t) return '';
  const lines = (u.blocks || []).flatMap((b) => String(b.text ?? '').split('\n'));
  return t.length <= 400 && /^\p{Lu}{4,}[\p{Lu}\s-]*\s\p{Ll}{2,}/u.test(t) && !/[;:]|[^r]\.(?:\s|$)|─|_{3}|abrog|elimin/iu.test(t) && !lines.some((l) => /^[\s\d.,-]+$/.test(l)) ? t : null;
}

/** Ultimul rând al unui act cu număr, după semnături, când e o legătură de anexă („ACORD 05/07/2006”) fără titlul „Anexă”. */
function trailingLink(g, act, items) {
  const last = items.findLast((it) => it.k === 'u');
  if (!last || !act.number_norm || !/^(?:formula|art-)/.test(last.u?.id ?? last.id) || (!last.u && (last.n ?? 0) > 20_000)) return null;
  const u = g.unit(last);
  const line = String((u.blocks || []).at(-1)?.text ?? '').split('\n').at(-1).trim();
  const link = line && annexLink({ blocks: [{ text: line }] });
  return link ? { id: u.id, name: 'Anexa', link, title: null } : null;
}

const stem = (word) => norm(word).slice(0, 4);

/** Documentul de pe portal e anexa asta: de același fel și din aceeași zi cu legătura ei, sau cu titlul ei. */
function fits(s, a) {
  if (s.link) return stem(a.kind_label) === stem(s.link.word) && a.act_date === s.link.date;
  const title = norm(a.title).slice(0, 80);
  return title.length >= 15 && stem(a.kind_label) === stem(s.title) && norm(s.title).includes(title);
}

/**
 * Actul din arhivă care e anexa: cel spre care duce chiar legătura portalului; altfel, unul dintre documentele fără număr puse
 * pe portal imediat după act. Când sunt câte anexe, la rând, potrivite una câte una, fiecare e a ei (și cea fără niciun text);
 * altfel, doar dacă la fel de multe anexe și documente au același fel și aceeași zi. Ce nu e limpede rămâne fără act.
 */
function documentsOf(g, act, stubs) {
  const found = new Map();
  for (const s of stubs) {
    if (!s.link) continue;
    const linked = g.linkedActs(act.id, s.link.label);
    const same = stubs.filter((x) => x.link?.label === s.link.label);
    if (linked.length === same.length) found.set(s.id, linked[same.indexOf(s)]);
  }
  const rest = stubs.filter((s) => !found.get(s.id));
  if (!rest.length) return found;
  const own = g.annexesOf(act.id);
  if (own.length === 1 && stubs.length === 1) return new Map([[stubs[0].id, own[0]]]);
  const next = [...new Map([...own, ...g.documentsAfter(act)].map((a) => [a.id, a])).values()];
  if (next.length >= stubs.length && stubs.some((s) => fits(s, next[stubs.indexOf(s)])) && stubs.every((s, i) => fits(s, next[i]) || (!s.link && !s.title))) {
    for (const s of rest) found.set(s.id, next[stubs.indexOf(s)]);
    return found;
  }
  for (const s of rest) {
    const docs = next.filter((a) => fits(s, a));
    const mine = s.link ? stubs.filter((x) => x.link && stem(x.link.word) === stem(s.link.word) && x.link.date === s.link.date) : [s];
    if (docs.length === mine.length) found.set(s.id, docs[mine.indexOf(s)]);
  }
  return found;
}

// „… prevăzute în anexa care face parte integrantă din prezentul ordin”: anexa e a actului, dacă „prezentul ordin” e el.
const OWN = /anex(?:a|ă|e|ele)(?!\p{L})[^.;:\n]{0,90}?\s(?:care\s+)?fac(?:e)?\s+parte\s+(?:integrant\p{L}*\s+)?din\s+(?:prezent\p{L}*|aceast\p{L}*|acest\p{L}*)\s+(\p{L}+)/iu;
const OWN_WORD = { lege: 'lege', oug: 'ordo', og: 'ordo', hg: 'hota', cod: 'cod' };
// Actul spune singur unde e anexa: „Anexa se comunică …”, „a fost comunicată”, „se publică în Monitorul Oficial nr. … bis”, e
// clasificată; sau o notă de subsol spune că documentul „se comunică părților”.
const EXPLAINED = /anex\p{L}*(?:[^.\n]|nr\.){0,140}?\s(?:(?:nu\s+)?se\s+(?:va\s+|vor\s+)?(?:afl|comunic|public|transmit|difuz|pun|afi[sș]|poate|g[ăa]s|distribui|[îi]naint|trimit|pred|p[ăa]str)|nu\s+(?:poate|pot)\s+fi|(?:este|sunt|va\s+fi|vor\s+fi|a\s+fost|au\s+fost)\s+(?:reprodus|publicat|comunicat|transmis|pus|editat|disponibil|clasificat|secret)|con[țţ]in\p{L}*\s+(?:informa[țţ]ii|date)\s+(?:clasificate|secrete))|\*\)(?:[^.\n]|nr\.){0,120}?\sse\s+(?:comunic|public|transmit)/iu;
// Anexa e în text, lipită de ultimul articol de convertor: „Anexa”, „Anexa 1 STATUTUL Societății …”, „Anexa la regulament MODEL”.
// (fără \s* după început de rând: la mii de rânduri goale, căutarea ar crește cu pătratul lor)
const GLUED = /(?:^|\n)[^\S\n]*[„"]?(?:ANEX(?:A|Ă|E|ELE)|Anex(?:a|ă|e|ele))(?:\s+(?:nr\.?\s*)?(?:\d+|[IVX]+|[A-F]|[a-z]\)))?\s*(?:\*+\)?)?[\s─_-]*(?:$|\n|\(|\p{Lu}|la\s(?!(?:lege|ordin|decret|hot[ăa]r|ordonan)\p{L}*\s+nr)\p{L}+)/u;
// Semnătura; un text lung sau un tabel după ea e anexa, pusă de convertor în ultimul articol, fără titlu.
const SIGNED = /PRIM-MINISTRU|PREȘEDINTE|Contrasemnează|Ministrul\s|Președintele\s|București,\s+\d/u;
const SIGNATURES_MAX = 700;
// Un act care schimbă altul: „anexa care face parte integrantă din prezenta hotărâre” e, de obicei, textul celuilalt.
const AMENDS = /(?:^|\s)(?:pentru|privind)\s+(?:modific|complet|abrog)/i;

/** Actul spune că are o anexă a lui, iar textul nostru nu o are, nici nu spune unde e. `units`: unitățile încărcate. */
export function saysOwnAnnex(act, units) {
  if (AMENDS.test(act.title ?? '')) return false;
  const blocks = units.flatMap((u) => (u.blocks || []).map((b) => String(b.text ?? '')));
  const word = OWN_WORD[act.kind] ?? stem(act.kind_label);
  const own = (t) => {
    const m = OWN.exec(t);
    return m && norm(m[1]).startsWith(word) && !/cuprins:/i.test(t.slice(0, m.index)); // „Articolul 4 va avea următorul cuprins: …”
  };
  if (!blocks.some(own)) return false;
  const end = (units.at(-1)?.blocks || []).map((b) => String(b.text ?? `│${b.t}`)).join('\n');
  const signed = SIGNED.exec(end);
  if (/^art-|^preambul/.test(units.at(-1)?.id) && (/[│┐└]/.test(end) || (signed && end.length - signed.index > SIGNATURES_MAX))) return false;
  return !blocks.some((t) => EXPLAINED.test(t) || GLUED.test(t));
}

/**
 * Anexele care nu sunt în textul arătat: { stubs: [{ id, name, link, title, doc }], unnamed }. `doc`: actul din arhivă care
 * e anexa, sau null; `link`: portalul are acolo doar o legătură; fără ea, `title` e tot ce are copia noastră din anexă;
 * `unnamed`: actul spune că are o anexă, dar textul nu o are deloc.
 */
export function annexGaps(g, act, items, completeness = null) {
  const annexes = items.filter(isAnnex);
  const stubs = annexes
    .filter((it) => it.u || (it.n ?? 0) <= STUB_BYTES)
    .map((it) => {
      const u = g.unit(it);
      const link = annexLink(u);
      return { id: u.id, name: link?.numbers ? `Anexele nr. ${link.numbers}` : itemLabel({ ...it, u }), link, title: link ? null : annexTitle(u) };
    })
    .filter((s) => s.link || s.title != null);
  const trailing = annexes.length ? null : trailingLink(g, act, items);
  if (trailing) stubs.push(trailing);
  const docs = stubs.length ? documentsOf(g, act, stubs) : new Map();
  return {
    stubs: stubs.map((s) => ({ ...s, doc: docs.get(s.id) ?? null })),
    unnamed: !annexes.length && !trailing && completeness?.annexes === 'partial' && saysOwnAnnex(act, g.resolveItems(items).filter((it) => it.k === 'u').map((it) => it.u)),
  };
}

const NAMED = 8;
/** Numerele la rând se scriu împreună: 1, 2, 3, 5 → „1–3”, „5”. */
function runs(numbers) {
  const out = [];
  for (const n of numbers) {
    const last = out.at(-1);
    if (last && /^\d+$/.test(n) && Number(n) === Number(last.to) + 1) last.to = n;
    else out.push({ from: n, to: n });
  }
  return out.flatMap((r) => (r.from === r.to ? [r.from] : Number(r.to) === Number(r.from) + 1 ? [r.from, r.to] : [`${r.from}–${r.to}`]));
}
/** „Anexa nr. 1”, „Anexele nr. 1–3 și 5”; când nu toate au număr sau sunt prea multe de înșirat, „12 anexe”: { name, many }. */
function nameOf(stubs) {
  const all = stubs.map((s) => s.name);
  if (all.length === 1) return { name: all[0], many: /^Anexele/.test(all[0]) };
  const numbers = all.map((n) => /^Anex\S*\s+(?:nr\.?\s*)?(\S.*)$/.exec(n)?.[1]);
  const pieces = numbers.every(Boolean) ? runs([...new Set(numbers)]) : [];
  return { name: pieces.length && pieces.length <= NAMED ? `Anexele nr. ${listRo(pieces)}` : countWord(all.length, 'anexă', 'anexe'), many: true };
}

/**
 * Ce spune pagina (și MCP-ul) despre anexele care nu sunt în text: `found`, cele care sunt acte în arhivă; `missing`, cele care
 * lipsesc. Adresele stau între paranteze, ca în notele din date: „(/act-41021)”; pagina le face legături.
 */
export function annexNotes(gaps, portal = null) {
  const at = portal ? ` (${portal})` : '';
  const docs = gaps.stubs.filter((s) => s.doc);
  const found = docs.slice(0, NAMED).map((s) => `${s.name} ${nameOf([s]).many ? 'sunt publicate' : 'e publicată'} ca act separat: ${s.doc.cite} (/${s.doc.slug}).`);
  if (docs.length > NAMED) found.push(`${docs.length - NAMED === 1 ? 'Încă o anexă e act separat; legătura e la locul ei' : `Încă ${countWord(docs.length - NAMED, 'anexă', 'anexe')} sunt acte separate; legătura e la locul fiecăreia`}, în text.`);
  const missing = [];
  const links = gaps.stubs.filter((s) => s.link && !s.doc);
  const titles = gaps.stubs.filter((s) => !s.link && !s.doc);
  if (links.length) {
    const { name, many } = nameOf(links);
    missing.push(`${name} nu ${many ? 'sunt în copia noastră; sunt documente separate' : 'e în copia noastră; e un document separat'} pe Portalul Legislativ${at}.`);
  }
  if (titles.length) {
    const { name, many } = nameOf(titles);
    missing.push(`${name} ${many ? 'au' : 'are'} în copia noastră doar titlul; ${many ? 'vezi-le' : 'vezi-o'} pe Portalul Legislativ${at}.`);
  }
  if (gaps.unnamed) missing.push(`Actul spune că are o anexă, dar copia noastră nu o are; vezi dacă e pe Portalul Legislativ${at}.`);
  return { found, missing };
}

const SEPARATE = /^Anex[ae]\S* (?:este|e|sunt) publicat[ăe] ca (?:document|act)/i;
/**
 * `completeness` pentru API: `annexes` spune adevărul despre anexele actului, nu doar că textul pomenește una („partial” din
 * date), iar notele spun care lipsesc și unde se citesc. Nota din date despre o anexă rămâne când noi nu numim actul ei.
 */
export function completenessOf(c, notes) {
  if (!c && !notes.found.length && !notes.missing.length) return null;
  const named = notes.found.join(' ');
  const kept = (c?.notes || []).filter((n) => n !== 'point_ids_ambiguous' && !(SEPARATE.test(n) && named.includes(/\((\/[^)]+)\)/.exec(n)?.[0] ?? '\0')));
  const separate = notes.found.length > 0 || kept.some((n) => SEPARATE.test(n));
  return { ...c, annexes: notes.missing.length ? 'partial' : separate ? 'missing' : 'ok', notes: [...notes.found, ...notes.missing, ...kept] };
}
