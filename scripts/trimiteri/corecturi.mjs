#!/usr/bin/env node
// Textul corectat pentru greșelile verificate de pe /trimiteri și din proiectele ministerelor: fraza de azi, fraza corectată,
// ce s-a schimbat, de ce și din ce lege se vede. Unde locul bun nu e sigur, nu ghicim: spunem ce variante sunt și cine alege.
//
//   node scripts/trimiteri/corecturi.mjs [--scrie] [--arata=BV-0001,…]
//   --scrie: scrie registrul întreg, .cache/trimiteri/corecturi.json, și ce arată site-ul, data/trimiteri-corecturi.json;
//   păstrează citirile făcute de model pentru corecturile neschimbate.
//
// Pe site ajung corecturile sigure și variantele, citite și de al doilea model (onSite). Deciziile fără text și proiectele
// ministerelor rămân în registrul de pe calculator: tot ce e în data/ ajunge pe GitHub.
//
// Ce iese (cheia e numărul cazului, BC-0055):
//   cheie      cheia naturală a semnalării: dacă numărul ajunge la alt caz, corectura nu se mai folosește
//   fel        „corectura”: textul bun e sigur; „variante”: măcar una are text, dar alege altcineva; „decizie”: nicio variantă
//              nu se poate scrie fără cineva care hotărăște
//   deCe       de ce e greșit și de unde vine textul nou
//   propuneri  [{ titlu?, ce?, texte: [{ unde, proiect?, inainte, dupa, schimbari: [[din, in]] }] }]
//   cine       cine hotărăște, la variante și decizii
//   atentie    ce mai trebuie schimbat sau verificat odată cu textul
//   locuri     la un proiect scris pe o lege înlocuită: unde e azi fiecare prevedere, după asemănarea textului
//   surse      [{ lege, nume, prevedere }]
//   verificat  { zi, generatie, model?, parere?, motiv? }: verificarea automată și citirea făcută de al doilea model
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ACTE_DIR, DATA_DIR, TRIMITERI_CACHE_DIR } from './paths.mjs';
import { openStore } from './store.mjs';
import { buildActIndex, extractReferences, findActMentions } from './resolver.mjs';
import { checkUnitPath } from './doc.mjs';
import { allUnits, likeness, nearest, parsedDoc } from './succesoare.mjs';
import { anchorSeg, continueList, freeAfter, freeAfterLive, insertedSegs, parseSeg, renumberHeader } from './numerotare.mjs';
import { ACTE, ATENTIE, CAZURI, CHEI, INCA, MUTAT_IN, MUTATE, RASPUNSURI } from './corecturi-reguli.mjs';
import { readBillFormText } from './lint-bills.mjs';
import { unitLabel } from './verify-conflicts.mjs';
import { filedOn, readFilings, refreshFilings } from './depuneri.mjs';
import { addDays } from '../lib/guvern-termen.mjs';

register('../lib/ts-resolve.mjs', import.meta.url);
const { supNorm } = await import('../../src/lib/citari-text.ts');

/** Registrul întreg, pe calculator. */
export const REGISTRU = path.join(TRIMITERI_CACHE_DIR, 'corecturi.json');
/** Ce arată paginile cazurilor. */
export const CORECTURI = path.join(DATA_DIR, 'trimiteri-corecturi.json');
const INITIATOR = 'inițiatorul sau comisia care lucrează la proiect';
const COMISII = 'comisiile care lucrează la aceste proiecte';
const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const roDay = (iso) => (iso ? `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : null);

export const flat = (s) => supNorm(String(s ?? '').normalize('NFC')).replace(/\s+/g, ' ').trim();
const shortCite = (c) =>
  c.replace('Ordonanța de urgență a Guvernului', 'OUG').replace('Ordonanța Guvernului', 'OG').replace('Hotărârea Guvernului', 'HG').replace('Codul silvic (2024)', 'Codul silvic nou (Legea nr. 331/2024)').replace('construcțiilor (2026)', 'construcțiilor (Legea nr. 169/2026)');
/** „Codul … a fost înlocuit”, „Legea … a fost înlocuită”. */
const ending = (name) => (/^Codul/.test(name) ? '' : 'ă');
/** „Art. 42 lit. b) și lit. c)”: mai multe prevederi din același loc. */
const list = (ids) => {
  const tail = ids.slice(1).map((u) => unitLabel(u.split('/').at(-1)));
  return [Place(ids[0]), ...tail.slice(0, -1)].join(', ') + (tail.length ? ` și ${tail.at(-1)}` : '');
};
/** Numerele unui proiect, unul după altul: „alin. (3^1)”, „alin. (3^1) și (3^2)”, „alin. (3^1)-(3^3)”. */
export const numbers = (segs) => {
  const first = unitLabel(segs[0]);
  const last = unitLabel(segs.at(-1)).replace(/^\S+\s/, '');
  return segs.length === 1 ? first : `${first}${segs.length === 2 ? ' și ' : '-'}${last}`;
};
/** „Art. 5 alin. (2)”, la început de frază. */
const Place = (uid) => unitLabel(uid).replace(/^./, (x) => x.toUpperCase());

// ─── Schimbarea unui text ────────────────────────────────────────────────────────────────────────────────────────

/** Aplică schimbările, fiecare o singură dată și în ordine. Aruncă dacă textul vechi lipsește sau apare de mai multe ori. */
export function applyChanges(before, changes) {
  let out = before;
  for (const [from, to] of changes) {
    const n = out.split(from).length - 1;
    if (n !== 1) throw new Error(`„${from}” apare de ${n} ori`);
    out = out.replace(from, () => to);
  }
  return out;
}

/** Restul frazei a rămas la fel: refacem textul nou din cel vechi, schimbare cu schimbare, de la stânga la dreapta. */
export function restUnchanged(before, after, changes) {
  let pos = 0;
  let out = '';
  for (const [from, to] of changes) {
    const at = before.indexOf(from, pos);
    if (at < 0) return false;
    out += before.slice(pos, at) + to;
    pos = at + from.length;
  }
  return out + before.slice(pos) === after;
}

/** Bucata din paragraf în care se schimbă ceva; un paragraf foarte lung se taie la marginile lui. */
export function excerpt(paragraph, changes, { max = 900, around = 260 } = {}) {
  if (paragraph.length <= max) return paragraph;
  const at = Math.min(...changes.map(([x]) => paragraph.indexOf(x)));
  const end = Math.max(...changes.map(([x]) => paragraph.indexOf(x) + x.length));
  const from = at <= around ? 0 : paragraph.indexOf(' ', at - around) + 1;
  const to = paragraph.length - end <= around ? paragraph.length : paragraph.lastIndexOf(' ', end + around);
  return `${from ? '… ' : ''}${paragraph.slice(from, to)}${to < paragraph.length ? ' …' : ''}`;
}

// ─── Legea și proiectul ──────────────────────────────────────────────────────────────────────────────────────────

export function createReader({ acteDir = ACTE_DIR, dataDir = DATA_DIR } = {}) {
  const store = openStore(acteDir);
  const actIndex = buildActIndex(store.meta);
  const docs = new Map();
  const bySlug = store.meta.prepare('SELECT id, cite FROM acts WHERE slug = ?');
  const actOf = (slug) => actIndex.bySlug.get(slug) ?? actIndex.getAct(bySlug.get(slug)?.id);
  const law = (slug, day = null) => {
    const key = `${slug}@${day ?? ''}`;
    if (!docs.has(key)) {
      const act = actOf(slug);
      // Textul unui cod stă fie la cod, fie la legea lui.
      const ids = act ? [actIndex.textTargetOf(act)?.id, act.id] : [];
      docs.set(key, ids.filter(Boolean).map((id) => parsedDoc(store, id, day)).find(Boolean) ?? null);
    }
    return docs.get(key);
  };
  const unit = (slug, uid, day = null) => {
    const l = law(slug, day);
    return l ? checkUnitPath(l.parsed, uid) : { status: 'missing' };
  };
  /** Numerele luate dintr-un loc al legii, cu cele abrogate. */
  const taken = (slug, parent) => {
    const p = law(slug)?.parsed;
    if (!p) return [];
    if (!parent) return p.mainUnits.map((u) => u.id);
    const [top, ...rest] = parent.split('/');
    let node = p.mainAllById.get(top)?.[0]?.parsed?.root;
    for (const seg of rest) node = node?.children?.find((c) => c.id === seg);
    return (node?.children ?? []).map((c) => c.id);
  };
  const units = new Map();
  const allOf = (slug) => {
    if (!units.has(slug)) units.set(slug, law(slug) ? allUnits(law(slug).parsed).filter((u) => !/^\W*(?:\S{1,8}\W+)?abrogat/iu.test(u.text)) : []);
    return units.get(slug);
  };
  const cites = new Map();
  const citari = (slug) => {
    const f = path.join(dataDir, 'citari', `${slug}.json`);
    if (!cites.has(slug)) cites.set(slug, fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
    return cites.get(slug);
  };
  const point = (slug, form, id) => citari(slug)?.own?.[form]?.[id] ?? null;
  const billText = (slug, form) => readBillFormText(slug, form, dataDir);
  return { store, actIndex, actOf, law, unit, taken, allOf, citari, point, billText, cite: (slug) => actOf(slug)?.cite ?? bySlug.get(slug)?.cite ?? slug };
}

/** Antetul unui punct: până la „… cu următorul cuprins:”. */
const headerOf = (text) => /^[\s\S]*?(?:cuprins|con[țţ]inut)\s*:/iu.exec(flat(text))?.[0] ?? flat(text).split(/[„“]/)[0].trim();

// ─── Corecturi din reguli ────────────────────────────────────────────────────────────────────────────────────────

const NUMBERING = ['lege-24-2000', 'art-60/alin-2'];

/**
 * Un antet care adaugă numere luate, cu numerele libere. `reserved`: ce au mai cerut alte proiecte (sau alte puncte ale
 * aceluiași proiect). Întoarce { inainte, dupa, schimbari, numere } sau null.
 */
function renumber(R, slug, target, header, reserved = []) {
  const parent = target.split('/').slice(0, -1).join('/');
  const kind = parseSeg(target.split('/').at(-1)).kind;
  const taken = [...R.taken(slug, parent), ...reserved];
  const asked = insertedSegs(header, target);
  const written = anchorSeg(header, kind);
  if (!asked.length || !written) return null;
  // „După alineatul (11)”, scris în loc de „(1^1)” (Pl-x 129/2024): îl punem la loc odată cu numărul.
  const digits = /^([a-z]+)-(\d{1,2})(\d)$/.exec(written);
  const anchor = !taken.includes(written) && digits && taken.includes(`${digits[1]}-${digits[2]}^${digits[3]}`) ? `${digits[1]}-${digits[2]}^${digits[3]}` : written;
  if (!taken.includes(anchor)) return null;
  // Legile nu adaugă după un text abrogat: numim ultima prevedere în vigoare de dinainte. Ce cer celelalte proiecte e ca și adoptat.
  const live = (seg) => reserved.includes(seg) || R.unit(slug, [parent, seg].filter(Boolean).join('/')).status === 'ok';
  const free = (live(anchor) ? null : continueList(anchor, R.taken(slug, parent), reserved, asked.length)) ?? freeAfterLive(anchor, taken, live, asked.length);
  if (!free) return null;
  const out = renumberHeader(header, asked.map((s, i) => [s, free.units[i]]), [written, free.anchor]);
  return out && { inainte: header, dupa: out.text, schimbari: out.changes, asked, numere: free.units, parent, scris: anchor === written ? null : [written, anchor] };
}

const samePlace = (b) => `${b.slug}|${b.target}|${b.parent}`;

function takenNumber(R, f, reservedByBill) {
  const { slug, bill_id: id, form, unit_id: point, unit_label: label } = f.bill;
  const text = R.point(slug, form, point)?.text ?? f.quote;
  const header = headerOf(text);
  const parent = f.target.unit_id.split('/').slice(0, -1).join('/');
  const key = samePlace({ slug, target: f.target.slug, parent });
  const reserved = reservedByBill.get(key) ?? [];
  const r = renumber(R, f.target.slug, f.target.unit_id, header, reserved.filter((x) => x.point !== point).map((x) => x.seg));
  const since = f.target.taken?.on && !f.target.taken.always ? ` din ${roDay(f.target.taken.on)}` : '';
  const place = unitLabel(f.target.unit_id);
  const surse = [[f.target.slug, f.target.unit_id], NUMBERING];
  const body = flat(text).slice(header.length);
  const old = f.target.existing_text ?? '';
  const at = body.search(new RegExp(`${f.target.unit_id.split('/').at(-1).replace(/^[a-z]+-/, '').replace('^', '\\^')}\\)?`));
  const alike = likeness(old, body.slice(Math.max(0, at), Math.max(0, at) + old.length * 1.15));
  if (alike >= 0.55) {
    return {
      fel: 'decizie',
      deCe: `${Place(f.target.unit_id)} există deja în lege${since}, aproape cu același text. Proiectul a fost depășit.`,
      propuneri: [{ ce: 'Punctul se scoate.', texte: [] }, { ce: `Dacă mai e ceva de schimbat, proiectul modifică ${place}, în loc să îl adauge.`, texte: [] }],
      cine: INITIATOR,
      surse: surse.slice(0, 1),
    };
  }
  if (!r) return null;
  reservedByBill.set(key, [...reserved, ...r.numere.map((seg) => ({ seg, point }))]);
  return {
    fel: 'corectura',
    deCe: `${Place(f.target.unit_id)} există deja în lege${since}, cu alt text. O prevedere nouă ia numărul celei după care se introduce, cu următorul indice liber.`,
    propuneri: [{ texte: [{ unde: `${id}, ${label}`, proiect: slug, inainte: r.inainte, dupa: r.dupa, schimbari: r.schimbari }] }],
    liber: r.numere.map((s) => [f.target.slug, [r.parent, s].filter(Boolean).join('/')]),
    atentie: (r.scris ? `Proiectul scrie ${unitLabel(r.scris[0])}, dar se referă la ${unitLabel(r.scris[1])}: indicele s-a pierdut. ` : '') + (r.numere.length > 1 ? 'Numerele se schimbă și în textul propus, și oriunde proiectul trimite la ele.' : 'Numărul se schimbă și în textul propus, și oriunde proiectul trimite la el.'),
    surse,
  };
}

/** `filed`: ziua depunerii unui proiect, și cea de la Senat, sau null când n-o știm (depuneri.mjs). */
export function conflict(R, c, filed = filedOn) {
  const place = unitLabel(c.target.unit_id);
  // Un proiect venit de la Senat a fost depus înainte să ajungă la Cameră. Cât timp nu știm toate zilele, nu spunem cine a fost primul.
  const days = new Map(c.bills.map((b) => [b, filed(b)]));
  const known = [...days.values()].every(Boolean);
  const dayOf = (b) => (known ? days.get(b) : b.registered) ?? '9999';
  const order = [...c.bills].sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || a.slug.localeCompare(b.slug, 'ro', { numeric: true }));
  const now = R.unit(c.target.slug, c.target.unit_id).status;
  const surse = [[c.target.slug, c.conflict_kind === 'concurrent_insert_collision' || !['ok', 'repealed'].includes(now) ? null : c.target.unit_id, now === 'repealed' && 'abrogat']];
  const atentie = now === 'repealed' && c.conflict_kind !== 'concurrent_insert_collision' ? { atentie: `În lege, ${place} e deja ${/\/lit-/.test(c.target.unit_id) ? 'abrogată' : 'abrogat'}.` } : {};
  if (c.conflict_kind === 'concurrent_repeal_vs_modify') {
    return { fel: 'decizie', deCe: `Un proiect abrogă ${place}, altul îi schimbă textul. Dacă abrogarea trece prima, celălalt nu mai are ce să modifice.`, propuneri: [{ ce: 'Comisia alege: prevederea dispare sau rămâne, cu textul nou.', texte: [] }], cine: COMISII, ...atentie, surse };
  }
  if (c.conflict_kind === 'concurrent_unit_modification') {
    return c.divergent_texts
      ? { fel: 'decizie', deCe: `Proiectele dau texte diferite pentru ${place}. Dacă trec amândouă, rămâne cel publicat ultimul, iar celălalt se pierde.`, propuneri: [{ ce: 'Comisia alege un text sau le unește într-unul singur.', texte: [] }], cine: COMISII, ...atentie, surse }
      : { fel: 'decizie', deCe: `Proiectele dau același text pentru ${place}.`, propuneri: [{ ce: 'Ajunge unul dintre proiecte; celălalt își scoate punctul.', texte: [] }], cine: COMISII, ...atentie, surse };
  }
  if (!c.divergent_texts) return { fel: 'decizie', deCe: `Proiectele adaugă același text la ${place}.`, propuneri: [{ ce: 'Ajunge unul dintre proiecte; celălalt își scoate punctul.', texte: [] }], cine: COMISII, ...atentie, surse };
  // Textul propus, fără formula de la sfârșit („Această lege a fost adoptată…”).
  const bodies = c.bills.map((b) => flat(R.point(b.slug, b.form, b.unit_id)?.text ?? b.body ?? '')).map((x) => x.slice(headerOf(x).length).split(/\s(?:Aceast[aă]|Acest)\s+(?:propunere|lege|proiect)/u)[0]);
  if (bodies.slice(1).every((x) => likeness(bodies[0], x) >= 0.85)) {
    return { fel: 'decizie', deCe: `Proiectele adaugă la ${place} aproape același text; diferă doar în amănunte.`, propuneri: [{ ce: 'Comisia alege unul dintre texte; cu numere diferite, legea ar avea aceeași regulă de două ori.', texte: [] }], cine: COMISII, surse };
  }
  // Când un antet nu spune după ce se introduce textul sau locul nu mai există în lege, numerele le dă comisia.
  const byHandOnly = { fel: 'decizie', deCe: `Proiectele cer același număr, ${place}, pentru texte diferite. Două prevederi nu pot avea același număr.`, propuneri: [{ ce: 'Comisia dă fiecărui text alt număr sau le unește într-unul singur.', texte: [] }], cine: COMISII, surse: [...surse, NUMBERING] };
  const reserved = [];
  const texte = [];
  const liber = [];
  const parent = c.target.unit_id.split('/').slice(0, -1).join('/');
  const inLaw = R.taken(c.target.slug, parent);
  let kept = null;
  const given = [];
  for (const b of order) {
    const header = headerOf(R.point(b.slug, b.form, b.unit_id)?.text ?? b.quote);
    const asked = insertedSegs(header, c.target.unit_id);
    if (!asked.length) return byHandOnly;
    if (!asked.some((s) => inLaw.includes(s) || reserved.includes(s))) {
      reserved.push(...asked);
      liber.push(...asked.map((s) => [c.target.slug, [parent, s].filter(Boolean).join('/')]));
      kept ??= b;
      given.push(`${b.bill_id} păstrează ${numbers(asked)}`);
      continue;
    }
    const r = renumber(R, c.target.slug, c.target.unit_id, header, reserved);
    if (!r) return byHandOnly;
    reserved.push(...r.numere);
    given.push(`${b.bill_id} primește ${numbers(r.numere)}`);
    liber.push(...r.numere.map((s) => [c.target.slug, [parent, s].filter(Boolean).join('/')]));
    texte.push({ unde: `${b.bill_id}, ${b.unit_label}`, proiect: b.slug, inainte: r.inainte, dupa: r.dupa, schimbari: r.schimbari });
  }
  if (!texte.length) return byHandOnly;
  const all = (xs) => (xs.length === 1 ? xs[0] : `${xs.slice(0, -1).join(', ')}, iar ${xs.at(-1)}`);
  const ce =
    kept === order[0]
      ? `Dacă trece întâi ${given[0].replace(' păstrează ', `${known && dayOf(order[0]) < dayOf(order[1]) ? ', depus primul,' : ','} el păstrează `)}. ${all(given.slice(1))}.`
      : `${kept ? '' : 'Numărul e luat și în lege, deci toate iau numere noi. '}Dacă trec în ${known ? 'ordinea în care au fost depuse' : 'ordinea aceasta'}, ${all(given)}.`;
  return {
    fel: 'variante',
    deCe: `Proiectele cer același număr, ${place}, pentru texte diferite. Două prevederi nu pot avea același număr.`,
    propuneri: [
      { titlu: 'Numere diferite', ce, texte },
      { titlu: 'Un singur text', ce: 'Dacă proiectele vor să rezolve aceeași problemă, comisia le unește.', texte: [] },
    ],
    cine: COMISII,
    atentie: 'Numărul se schimbă și în textul propus, și oriunde proiectul trimite la el.',
    liber,
    surse: [...surse, NUMBERING],
  };
}

/** Antetul care readuce o prevedere abrogată ca text nou, cu indice. */
function comeBack(R, slug, uid, header) {
  const segs = uid.split('/');
  const last = parseSeg(segs.at(-1));
  if (!last || segs.some((s) => !parseSeg(s))) return null;
  const parent = segs.slice(0, -1).join('/');
  // Când tot articolul e abrogat, un alineat al lui nu mai are unde să se întoarcă.
  if (parent && R.unit(slug, parent).status !== 'ok') return null;
  // În același loc, dar după ultima prevedere în vigoare de dinaintea celei abrogate: legile nu adaugă după un text abrogat.
  const near = R.taken(slug, parent).filter((x) => parseSeg(x)?.kind === last.kind);
  const before = near.slice(0, near.indexOf(segs.at(-1))).findLast((x) => R.unit(slug, [parent, x].filter(Boolean).join('/')).status === 'ok');
  if (!before) return null;
  const { anchor, units } = freeAfter(before, near);
  const v = (s) => s.replace(/^[a-z]+-/, '');
  const WORD = { art: ['articolul ', '', 'un nou articol, art. ', ''], alin: ['alineatul (', ')', 'un nou alineat, alin. (', ')'], lit: ['litera ', ')', 'o nouă literă, lit. ', ')'], pct: ['punctul ', '', 'un nou punct, pct. ', ''] };
  const at = segs.slice(0, -1).map((s) => `${WORD[parseSeg(s).kind][0]}${v(s)}${WORD[parseSeg(s).kind][1]}`).join(' ');
  const [a, b, n, m] = WORD[last.kind];
  const no = /^\s*\d+(?:\^\d+)?\s*\.\s*/.exec(header)?.[0] ?? '';
  const after = `după ${a}${v(anchor)}${b} se introduce ${n}${v(units[0])}${m}, cu următorul cuprins:`;
  return { text: `${no}${at ? `La ${at}, ${after}` : after[0].toUpperCase() + after.slice(1)}`, unit: [parent, units[0]].filter(Boolean).join('/') };
}

const UNIT_LIST = /(?:alineatele|literele|alin\.|lit\.)[^„“]*?(?:,|și|şi|-|–)\s*(?:alin\.?|lit\.?)?\s*\(?[\da-zăâîșț^]+\)/iu;

function repealedUnit(R, f) {
  const { slug, bill_id: id, unit_label: label } = f.bill;
  const header = headerOf(R.point(slug, f.bill.form, f.bill.unit_id)?.text ?? f.quote);
  const by = f.blame?.broken_by_cite ? ` de ${shortCite(f.blame.broken_by_cite)}` : '';
  const on = f.blame?.broken_on ? ` la ${roDay(f.blame.broken_on)}` : '';
  const many = UNIT_LIST.test(header);
  const gone = `${Place(f.target.unit_id)} ${/^lit-/.test(f.target.unit_id.split('/').at(-1)) ? 'a fost abrogată' : 'a fost abrogat'}${on}${by}.`;
  const surse = [[f.target.slug, f.target.unit_id, 'abrogat']];
  if (f.bill.op === 'abroga') {
    const ids = many ? (R.point(slug, f.bill.form, f.bill.unit_id)?.refs ?? []).flatMap((r) => r.ids) : [f.target.unit_id];
    const alive = ids.filter((u) => R.unit(f.target.slug, u).status === 'ok');
    return alive.length
      ? { fel: 'corectura', deCe: `${gone} Nu se poate abroga a doua oară.`, propuneri: [{ ce: `Punctul rămâne doar pentru ce mai e în vigoare: ${alive.map(unitLabel).join(', ')}.`, texte: [] }], surse }
      : { fel: 'corectura', deCe: `${ids.length > 1 ? `${list(ids)} sunt deja abrogate.` : gone} Proiectul cere un lucru deja făcut.`, propuneri: [{ ce: 'Punctul se scoate.', texte: [] }], surse };
  }
  const moved = MUTATE[`${f.target.slug}|${f.target.unit_id}`];
  const before = f.blame?.broken_on ? R.unit(f.target.slug, f.target.unit_id, addDays(f.blame.broken_on, -1)) : null;
  const near = !moved && before?.status === 'ok' ? nearest(before.text, R.allOf(f.target.slug), 1)[0] : null;
  const to = moved ?? (near?.score >= 0.75 ? near.id : null);
  const propuneri = [];
  if (to) {
    const no = /^\s*\d+(?:\^\d+)?\s*\.\s*/.exec(header)?.[0] ?? '';
    const WORDS = { art: ['articolul ', ''], alin: ['alineatul (', ')'], lit: ['litera ', ')'], pct: ['punctul ', ''] };
    const at = to.split('/').map((s) => `${WORDS[parseSeg(s).kind][0]}${s.replace(/^[a-z]+-/, '')}${WORDS[parseSeg(s).kind][1]}`).join(' ');
    const text = `${no}La ${at.replace(/ ([^ ]+ [^ ]+)$/, ', $1')} se modifică și va avea următorul cuprins:`;
    // Un punct care schimbă mai multe alineate deodată se împarte; antetul lui nu se poate scrie doar pentru unul.
    const one = !many;
    propuneri.push({ ce: `Despre asta vorbește acum ${unitLabel(to)}. Proiectul modifică acel loc.`, texte: !one ? [] : [{ unde: `${id}, ${label}`, proiect: slug, inainte: header, dupa: text, schimbari: [[header, text]] }] });
  }
  // Cât timp regula e în vigoare în alt loc, a o readuce ar însemna s-o scriem de două ori.
  const back = many || to ? null : comeBack(R, f.target.slug, f.target.unit_id, header);
  const top = f.target.unit_id.split('/')[0];
  const whole = f.target.unit_id !== top && R.unit(f.target.slug, top).status === 'repealed';
  const moveHint = MUTAT_IN[`${f.target.slug}|${top}`];
  if (!to) propuneri.push(
    back
      ? { ce: 'Dacă regula trebuie să revină, se scrie ca prevedere nouă.', texte: [{ unde: `${id}, ${label}`, proiect: slug, inainte: header, dupa: back.text, schimbari: [[header, back.text]] }] }
      : whole
        ? { ce: `Tot articolul e abrogat. ${moveHint ? `${moveHint}; ce lipsește se scrie acolo.` : 'Dacă regula trebuie să revină, se scrie într-un articol în vigoare.'}`, texte: [] }
        : { ce: 'Dacă regula trebuie să revină, se scrie ca prevedere nouă, cu indice.', texte: [] },
  );
  const part = /^lit-/.test(f.target.unit_id.split('/').at(-1)) ? 'litera' : 'alineatul';
  propuneri.push({ ce: `${to ? 'Dacă regula de azi ajunge' : 'Dacă abrogarea a fost voită'}, ${many ? `${part} se scoate din punct` : 'punctul se scoate'}.`, texte: [] });
  return {
    fel: propuneri.some((p) => p.texte.length) ? 'variante' : 'decizie',
    deCe: `${gone} Un text abrogat nu se mai modifică: abrogarea e definitivă.`,
    propuneri,
    cine: INITIATOR,
    ...(back && { liber: [[f.target.slug, back.unit]] }),
    ...(propuneri.some((p) => p.texte.length) && { atentie: to ? 'Textul propus se reface după forma de azi a prevederii.' : 'Numărul se schimbă și în textul propus.' }),
    surse: [...surse, ...(to ? [[f.target.slug, to]] : []), ['lege-24-2000', 'art-64/alin-3']],
  };
}

function repealedAct(R, f) {
  const next = ACTE[f.target.slug]?.nou;
  const old = shortCite(f.target.cite);
  const on = f.blame?.broken_on ? ` la ${roDay(f.blame.broken_on)}` : '';
  const own = R.citari(f.bill.slug)?.own?.[f.bill.form] ?? {};
  // Un proiect cu mai multe articole schimbă și alte legi: se rescrie doar articolul acesta.
  const alone = new Set(Object.keys(own).map((u) => u.split('/')[0])).size < 2;
  const what = alone ? 'Proiectul' : f.bill.unit_label.replace(/ (?:pct|alin|lit)\..*$/, '').replace(/^./, (x) => x.toUpperCase());
  if (f.bill.op === 'abroga' || /se\s+abrog[ăa]\s*\.?$/iu.test(flat(f.quote))) {
    return { fel: 'corectura', deCe: `${old} a fost abrogat${ending(old)}${on}${f.blame?.broken_by_cite ? ` de ${shortCite(f.blame.broken_by_cite)}` : ''}. Proiectul cere un lucru deja făcut.`, propuneri: [{ ce: 'Articolul se scoate.', texte: [] }], surse: [[f.target.slug, null, 'abrogat']] };
  }
  if (!next) return null;
  const day = f.blame?.broken_on ? addDays(f.blame.broken_on, -1) : null;
  const acts = R.citari(f.bill.slug)?.acts ?? [];
  const locuri = [];
  const oldUnits = day ? allUnits(R.law(f.target.slug, day)?.parsed ?? { mainUnits: [] }) : [];
  const top = f.bill.unit_id.split('/')[0];
  for (const [id, p] of Object.entries(own)) {
    if (id.split('/')[0] !== top) continue;
    // Doar prevederile pe care proiectul le schimbă, nu și cele pomenite în textul nou.
    const head = flat(p.text).replace(/[„“"][\s\S]*?[”"]/g, ' ');
    for (const ref of p.refs ?? []) {
      if (!head.includes(flat(ref.label))) continue;
      const act = R.actOf(acts[ref.act]?.acte ?? '');
      if (!act || !R.actIndex.isSameAct(act, R.actOf(f.target.slug))) continue;
      for (const u of ref.ids) {
        if (locuri.some((l) => l.vechi === u)) continue;
        const was = R.unit(f.target.slug, u, day);
        const hit = was.status === 'ok' ? nearest(was.text, R.allOf(next), 1)[0] : null;
        // Și invers: locul nou seamănă cel mai mult tot cu prevederea aceasta, nu cu alta din legea veche.
        if (hit?.score >= 0.55 && nearest(hit.text, oldUnits, 1)[0]?.id === u) locuri.push({ vechi: u, nou: hit.id, asemanare: Number(hit.score.toFixed(2)) });
      }
    }
  }
  const nextName = shortCite(R.cite(next));
  // Legea care a abrogat-o poate fi și ea înlocuită între timp (226/2006 → 263/2010 → 360/2023).
  const by = f.blame?.broken_by_cite;
  const direct = !by || R.actIndex.isSameAct(R.actOf(f.blame.broken_by_slug ?? next), R.actOf(next)) || shortCite(by) === nextName;
  return {
    fel: 'decizie',
    deCe: `${old} nu mai e în vigoare: a fost ${direct ? `înlocuit${ending(old)}${on} de ${nextName}` : `abrogat${ending(old)}${on} de ${shortCite(by)}, iar regulile sunt acum în ${nextName}`}. Proiectul schimbă un text care nu mai există.`,
    propuneri: [{ ce: `${what} se rescrie pe ${nextName}.`, texte: [] }, { ce: `${what} se ${alone ? 'retrage' : 'scoate'}, dacă legea nouă rezolvă deja problema.`, texte: [] }],
    cine: 'inițiatorul',
    ...(locuri.length && { locuri: locuri.slice(0, 8), legeaNoua: next }),
    surse: [[f.target.slug, null, 'abrogat'], [next, null]],
  };
}

function oldReference(R, f, paragraph) {
  const rule = ACTE[f.target.slug];
  if (!rule?.in) return null;
  const uid = f.target.unit_id ?? null;
  const to = uid ? rule.unitati?.[uid] : null;
  if (uid && to !== uid) return null; // o prevedere mutată la alt număr cere o regulă scrisă, în CAZURI
  const schimbari = [];
  let rest = paragraph;
  // Aceeași lege poate fi citată de două ori în frază.
  for (let m = rule.din.exec(rest); m; m = rule.din.exec(rest)) {
    schimbari.push([m[0], rule.in]);
    rest = rest.slice(m.index + m[0].length);
  }
  if (!schimbari.length) return null;
  const by = f.blame?.broken_on ? ` la ${roDay(f.blame.broken_on)}` : '';
  const nextName = shortCite(R.cite(rule.nou));
  return {
    fel: 'corectura',
    deCe: `${shortCite(f.target.cite)} a fost înlocuit${ending(shortCite(f.target.cite))}${by} de ${nextName}.${uid ? ` ${Place(uid)} are același rost în legea nouă.` : ''}`,
    schimbari,
    surse: [[rule.nou, uid]],
  };
}

// ─── Toate cazurile ──────────────────────────────────────────────────────────────────────────────────────────────

export const readJson = (p, d = null) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : d);
const readLines = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const conflictKey = (kind, slug, unit, bills) => [kind, slug, unit, bills.map((b) => b.slug).sort().join(',')].join('|');

/** Cazurile publicate și cele din registrul ministerelor, cu semnalarea lor întreagă: [{ id, cheie, tip, f }]. */
export function loadCases({ dataDir = DATA_DIR, cacheDir = TRIMITERI_CACHE_DIR } = {}) {
  const rows = readJson(path.join(dataDir, 'trimiteri.json')).verified_rows;
  const lint = new Map(readLines(path.join(cacheDir, 'bill-lint.ndjson')).map((f) => [[f.check, f.bill.slug, f.target.slug, f.target.unit_id ?? ''].join('|'), f]));
  const clash = new Map(readLines(path.join(cacheDir, 'bill-conflicts.ndjson')).map((c) => [conflictKey(c.conflict_kind, c.target.slug, c.target.unit_id, c.bills), c]));
  const out = [];
  for (const r of rows.bills) {
    const cheie = [r.ch, r.bs, r.ts, r.tu ?? ''].join('|');
    out.push({ id: r.id, cheie, tip: 'proiect', row: r, f: lint.get(cheie) ?? null });
  }
  for (const c of rows.conflicts) {
    const cheie = conflictKey(c.conflict_kind, c.target_slug, c.target_unit, c.bills);
    out.push({ id: c.id, cheie, tip: 'suprapunere', row: c, f: clash.get(cheie) ?? null });
  }
  for (const r of rows.broken) out.push({ id: r.id, cheie: [r.ch, r.ss, r.su, r.ts, r.tu ?? ''].join('|'), tip: 'lege', row: r, source: { slug: r.ss, unit: r.su, name: r.sc } });
  for (const r of rows.cycles) out.push({ id: r.id, cheie: ['self_reference', r.ns[0].s, r.ns[0].u].join('|'), tip: 'lege', row: r, source: { slug: r.ns[0].s, unit: r.ns[0].u, name: r.ns[0].c } });
  for (const r of readJson(path.join(cacheDir, 'ministere-registru.json'), { cazuri: [] }).cazuri) out.push({ id: r.id, cheie: r.cheie, tip: 'minister', row: r });
  return out;
}

/** Paragraful în care se schimbă ceva. Pentru proiecte, întâi în punctul semnalat, apoi în tot textul. */
function paragraphFor(R, c, needles, antet = null) {
  const has = (p) => needles.every((n) => p.includes(n));
  if (c.tip === 'minister') return has(flat(c.row.propozitie)) ? flat(c.row.propozitie) : null;
  if (c.tip === 'lege') {
    const text = R.unit(c.source.slug, c.source.unit).text ?? '';
    return [...text.split('\n'), text, c.row.q ?? ''].map(flat).find(has) ?? null;
  }
  const point = R.point(c.f.bill.slug, c.f.bill.form, c.f.bill.unit_id)?.text ?? '';
  const whole = String(R.billText(c.f.bill.slug, c.f.bill.form) ?? '').split('\n').map(flat);
  const from = antet ? [] : point.split('\n').map(flat);
  return [...from, ...whole].find((p) => has(p) && (!antet || p.startsWith(antet))) ?? null;
}

const placeOf = (c) => (c.tip === 'minister' ? c.row.unde : c.tip === 'lege' ? `${c.source.name}, ${unitLabel(c.source.unit)}` : `${c.f.bill.bill_id}, ${c.f.bill.unit_label}`);

function byHand(R, c, rule) {
  const wrap = (schimbari) => {
    const par = paragraphFor(R, c, [schimbari[0][0]], rule.antet);
    if (!par) throw new Error(`nu găsesc „${schimbari[0][0].slice(0, 80)}” în ${placeOf(c)}`);
    const inainte = excerpt(par, schimbari);
    return { unde: rule.antet ? `${c.f.bill.bill_id}, ${rule.antet}` : placeOf(c), ...(c.f && { proiect: c.f.bill.slug }), ...(c.tip === 'minister' && { proiect: c.row.proiect }), inainte, dupa: applyChanges(inainte, schimbari).replace(/\s+([,.;])/g, '$1'), schimbari };
  };
  const propuneri = rule.schimbari ? [{ texte: [wrap(rule.schimbari)] }] : rule.variante.map((v) => ({ ce: v.ce, texte: v.schimbari ? [wrap(v.schimbari)] : [] }));
  return { fel: rule.schimbari ? 'corectura' : propuneri.some((p) => p.texte.length) ? 'variante' : 'decizie', deCe: rule.deCe, propuneri, ...(rule.cine && { cine: rule.cine }), ...(rule.atentie && { atentie: rule.atentie }), liber: rule.liber, surse: rule.surse };
}

/** Ce poate strica o corectură, verificat pe legea din bibliotecă și pe textul proiectului. Listă goală = a trecut. */
export function checkCorrection(R, c, k) {
  const bad = [];
  const fresh = new Set((k.liber ?? []).map(([, u]) => u));
  for (const p of k.propuneri) {
    for (const t of p.texte) {
      const whole = t.schimbari.length === 1 && t.schimbari[0][0] === t.inainte;
      if (!whole && !restUnchanged(t.inainte, t.dupa, t.schimbari)) bad.push(`se schimbă și altceva în frază: ${t.unde}`);
      if (t.inainte === t.dupa) bad.push(`fraza a rămas la fel: ${t.unde}`);
      const src = c.tip === 'lege' ? `${R.unit(c.source.slug, c.source.unit).text ?? ''}\n${c.row.q ?? ''}` : c.tip === 'minister' ? c.row.propozitie : null;
      const text = src ?? `${Object.values(R.citari(t.proiect)?.own ?? {}).flatMap((f) => Object.values(f).map((u) => u.text)).join('\n')}\n${Object.keys(R.citari(t.proiect)?.own ?? { initiator: 1 }).map((f) => R.billText(t.proiect, f) ?? '').join('\n')}`;
      if (!flat(text).includes(flat(t.inainte.replace(/^… | …$/g, '')))) bad.push(`fraza nu e în text: ${t.unde}`);
      // Trimiterile noi din fraza corectată: legea e în vigoare și are prevederea.
      const host = (c.tip === 'lege' && R.actOf(c.source.slug)) || { id: -1, slug: 'proiect', kind: 'lege' };
      const refs = (s) => extractReferences(s.replace(/[„”«»"]/g, ' '), R.actIndex, host, { allowBareInternal: false }).refs.filter((r) => r.kind === 'external');
      const key = (r) => `${r.targetAct.id}|${(r.unitIds ?? []).join(',')}`;
      const had = new Set(refs(t.inainte).map(key));
      // Un act nou în frază, pe care biblioteca nu îl are, nu se poate verifica.
      const acts = (s) => findActMentions(s, R.actIndex).filter((m) => m.num);
      const old = new Set(acts(t.inainte).map((m) => `${m.num}/${m.year}`));
      for (const m of acts(t.dupa)) if (!old.has(`${m.num}/${m.year}`) && m.status !== 'resolved') bad.push(`actul nu e în bibliotecă: ${m.raw}`);
      for (const r of refs(t.dupa).filter((x) => !had.has(key(x)))) {
        if (R.actIndex.effectiveStatusOf(r.targetAct)?.status === 'abrogat') bad.push(`trimite la un act abrogat: ${r.targetAct.cite}`);
        if (r.unitIds?.length && !R.law(r.targetAct.slug)) bad.push(`nu avem textul actului: ${r.targetAct.cite}`);
        else for (const u of r.unitIds ?? []) if (!fresh.has(u) && R.unit(r.targetAct.slug, u).status !== 'ok') bad.push(`${r.targetAct.slug} nu are ${u}`);
      }
    }
  }
  for (const [slug, unit, gone] of k.surse) {
    if (!R.actOf(slug)) bad.push(`actul ${slug} nu e în bibliotecă`);
    else if (unit && !gone && R.unit(slug, unit).status !== 'ok') bad.push(`${slug} nu are ${unit} (${R.unit(slug, unit).status})`);
  }
  for (const [slug, unit] of k.liber ?? []) if (R.unit(slug, unit).status !== 'missing') bad.push(`numărul propus e luat: ${slug} ${unit}`);
  return bad;
}

/** Semnătura textului propus: o corectură schimbată se citește din nou. */
export const signature = (k) => createHash('sha256').update(JSON.stringify([k.fel, k.deCe, k.propuneri, k.cine ?? null, k.atentie ?? null])).digest('hex').slice(0, 12);

/** Se arată pe pagina cazului: are un text de propus, iar al doilea model l-a confirmat ori i-am răspuns din textul legii. */
export const onSite = (id, k) => !id.startsWith('PM-') && ['corectura', 'variante'].includes(k.fel) && (k.verificat.parere === 'corect' || Boolean(k.verificat.raspuns));

/** Registrul întreg și partea lui publică. */
export function saveCorrections(data) {
  fs.mkdirSync(path.dirname(REGISTRU), { recursive: true });
  fs.writeFileSync(REGISTRU, `${JSON.stringify(data, null, 1)}\n`);
  const shown = Object.entries(data.cazuri).filter(([id, k]) => onSite(id, k));
  fs.writeFileSync(CORECTURI, `${JSON.stringify({ zi: data.zi, cazuri: Object.fromEntries(shown) }, null, 1)}\n`);
  return shown.length;
}

/** Corecturile știute, cu citirile lor. Fără registrul de pe calculator, măcar cele publicate nu se mai citesc o dată. */
export const knownCorrections = () => ({ cazuri: { ...readJson(CORECTURI)?.cazuri, ...readJson(REGISTRU)?.cazuri } });

/** Toate corecturile: { cazuri: { id: corectură }, fara: [{ id, motiv }] }. */
export function buildCorrections({ acteDir = ACTE_DIR, dataDir = DATA_DIR, cacheDir = TRIMITERI_CACHE_DIR, day, previous = null } = {}) {
  const R = createReader({ acteDir, dataDir });
  const cases = loadCases({ dataDir, cacheDir });
  const cazuri = {};
  const fara = [];
  const filings = readFilings();
  const filed = (b) => filedOn(b, { items: filings, dataDir });
  const reserved = new Map();
  const wanted = new Map();
  const byKey = new Map(Object.entries(CHEI).map(([id, key]) => [key, id]));
  const generation = R.store.meta.prepare("SELECT value FROM meta WHERE key = 'generation'").get?.()?.value ?? null;
  // Punctele unui proiect, în ordinea lor: numărul dat unuia e luat pentru următorul.
  const order = (c) => (c.tip === 'proiect' ? `${c.row.bs}|${c.row.bu.replace(/\d+/g, (n) => n.padStart(4, '0'))}` : '~');
  for (const c of [...cases].sort((a, b) => order(a).localeCompare(order(b)) || a.id.localeCompare(b.id))) {
    const hand = byKey.get(c.cheie);
    let rule = CAZURI[hand];
    if (rule?.la) rule = CAZURI[rule.la];
    try {
      if (rule?.fals) throw new Error(rule.fals);
      if ((c.tip === 'proiect' || c.tip === 'suprapunere') && !c.f) throw new Error('semnalarea nu mai apare în verificarea de azi');
      let k = null;
      if (rule) k = byHand(R, c, rule);
      else if (c.tip === 'suprapunere') k = conflict(R, c.f, filed);
      else if (c.tip === 'proiect') {
        if (c.f.check === 'bill_insert_collision') k = takenNumber(R, c.f, reserved);
        else if (c.f.check === 'bill_targets_repealed_unit') k = repealedUnit(R, c.f);
        else if (c.f.check === 'bill_amends_repealed_act') k = repealedAct(R, c.f);
        else if (c.f.check === 'bill_introduces_broken_ref') {
          const par = paragraphFor(R, c, [flat(c.f.ref_raw)]) ?? flat(c.f.quote);
          const o = oldReference(R, c.f, par);
          if (o) k = byHand(R, c, o);
        }
      }
      if (!k) throw new Error('nicio regulă nu dă un text sigur');
      const bad = checkCorrection(R, c, k);
      if (bad.length) throw new Error(bad.join('; '));
      if (INCA[hand]) {
        const x = k.propuneri[0].texte[0];
        x.schimbari = [...x.schimbari, ...INCA[hand]].sort((a, b) => x.inainte.indexOf(a[0]) - x.inainte.indexOf(b[0]));
        x.dupa = INCA[hand].reduce((s, [a, b]) => applyChanges(s, [[a, b]]), x.dupa);
      }
      if (ATENTIE[hand]) k.atentie = [k.atentie, ATENTIE[hand]].filter(Boolean).join(' ');
      if (c.tip === 'proiect' && c.f.check === 'bill_insert_collision') for (const [s, u] of k.liber ?? []) wanted.set(`${s}|${u}`, [...(wanted.get(`${s}|${u}`) ?? []), c]);
      const { liber, ...rest } = k;
      const out = { cheie: c.cheie, ...rest, surse: k.surse.map(([lege, prevedere]) => ({ lege, nume: R.cite(lege), prevedere: prevedere ?? null })) };
      cazuri[c.id] = out;
    } catch (err) {
      fara.push({ id: c.id, motiv: err.message });
    }
  }
  // Mai multe proiecte care ar primi același număr nou: îl ia primul adoptat.
  for (const list of wanted.values()) {
    const bills = new Map(list.map((c) => [c.f.bill.slug, c.f.bill.bill_id]));
    if (bills.size < 2) continue;
    for (const c of list) {
      const others = [...bills].filter(([s]) => s !== c.f.bill.slug).map(([, id]) => id).join(', ');
      if (cazuri[c.id]) cazuri[c.id].atentie = `${cazuri[c.id].atentie} Același număr l-ar primi și ${others}: îl ia primul adoptat.`;
    }
  }
  // Același punct poate apărea în două suprapuneri, cu alte proiecte lângă el, deci cu alte numere.
  const seen = new Map();
  for (const [id, k] of Object.entries(cazuri)) if (id.startsWith('BC-')) for (const p of k.propuneri) for (const x of p.texte) seen.set(`${x.proiect}|${x.inainte}`, [...(seen.get(`${x.proiect}|${x.inainte}`) ?? []), [id, x.dupa]]);
  for (const list of seen.values()) {
    if (new Set(list.map(([, d]) => d)).size < 2) continue;
    for (const [id] of list) cazuri[id].atentie += ` Același punct e și la ${list.filter(([o]) => o !== id).map(([o]) => o).join(', ')}, cu alte numere: cel final depinde de ce proiecte trec.`;
  }
  for (const [id, out] of Object.entries(cazuri)) {
    const semn = signature(out);
    const old = previous?.cazuri?.[id]?.verificat;
    const read = old?.semn === semn ? { model: old.model, parere: old.parere, motiv: old.motiv, citit: old.citit } : {};
    const raspuns = read.parere && read.parere !== 'corect' ? RASPUNSURI[byKey.get(out.cheie)] : null;
    out.verificat = { zi: day, generatie: generation, semn, ...Object.fromEntries(Object.entries(read).filter(([, v]) => v != null)), ...(raspuns && { raspuns }) };
  }
  R.store.close();
  return { cazuri: Object.fromEntries(Object.entries(cazuri).sort(([a], [b]) => a.localeCompare(b))), fara };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });
  // Ziua depunerii la Senat, pentru proiectele care cer același număr: soluția începe cu cel depus primul.
  if (args.includes('--scrie')) await refreshFilings(loadCases().filter((c) => c.f?.conflict_kind === 'concurrent_insert_collision').flatMap((c) => c.f.bills));
  const r = buildCorrections({ day, previous: knownCorrections() });
  const only = args.find((a) => a.startsWith('--arata='))?.slice(8).split(',');
  for (const [id, k] of Object.entries(r.cazuri)) {
    if (!only?.some((o) => id.startsWith(o))) continue;
    console.log(`\n${id} [${k.fel}] ${k.deCe}`);
    for (const p of k.propuneri) {
      if (p.ce) console.log(`  • ${p.titlu ? `${p.titlu}. ` : ''}${p.ce}`);
      for (const t of p.texte) console.log(`    ${t.unde}\n    − ${t.inainte}\n    + ${t.dupa}`);
    }
    if (k.locuri) console.log(`  locuri: ${k.locuri.map((l) => `${l.vechi}→${l.nou} ${l.asemanare}`).join('; ')}`);
    if (k.cine) console.log(`  cine: ${k.cine}`);
    if (k.atentie) console.log(`  atenție: ${k.atentie}`);
  }
  const count = (fel) => Object.values(r.cazuri).filter((k) => k.fel === fel).length;
  const shown = args.includes('--scrie') ? saveCorrections({ zi: day, cazuri: r.cazuri, fara: r.fara }) : Object.entries(r.cazuri).filter(([id, k]) => onSite(id, k)).length;
  for (const x of r.fara) console.log(`  fără corectură: ${x.id} — ${x.motiv}`);
  console.log(`✅ corecturi: ${JSON.stringify({ cazuri: Object.keys(r.cazuri).length, corectura: count('corectura'), variante: count('variante'), decizie: count('decizie'), fara: r.fara.length, peSite: shown })}`);
}
