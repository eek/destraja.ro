// Ce act a ieșit dintr-un proiect pus în consultare de un minister (scripts/straja-guvern.mjs --publicate). Actele vin din
// exportul bibliotecii (lib/acte-export.mjs), textul lor din /acte/api. Funcții pure, ca să le putem testa.
//
// Titlul singur nu ajunge: ministerele emit des acte cu același titlu (din decembrie 2025 până în decembrie 2026, 24 de
// ordine „privind modificarea și completarea anexei nr. 1 la Ordinul… nr. 5.994/2024”, prețurile medicamentelor), iar 13%
// dintre ordine sunt urmate în 60 de zile de altul aproape la fel. De aceea:
//   1. candidații au același fel, același emitent, Monitorul Oficial din ziua consultării sau de după și toate actele
//      citate în titlul proiectului;
//   2. dintr-un candidat luăm doar ce nu e și în actele surori (același emitent, titlu asemănător): formulele și titlul
//      repetat nu dovedesc nimic;
//   3. cel puțin 40% din ce rămâne trebuie să fie și în proiect, la un singur candidat. Altfel nu spunem nimic.

const KIND = { OUG: 'oug', OG: 'og', HG: 'hg', lege: 'lege', ordin: 'ordin' };
/** Emitentul din bibliotecă al ordinelor fiecărei surse (scripts/straja-guvern.mjs, SOURCES); ANRE are și ea „Energiei” în nume. */
const ISSUER = { mf: /finant/, mec: /educati/, ms: /sanat/, mmap: /mediu/, mmftss: /ministerul muncii/, me: /ministerul energiei/ };
export const ACT_KINDS = new Set(Object.values(KIND));

const MIN_TITLE = 0.6;
// Pe cele 48 de proiecte din decembrie 2026: potrivirile bune au între 0,47 și 0,93, celelalte cel mult 0,17.
const MIN_TEXT = 0.4;
// Sub atâtea secvențe proprii, un text e doar formulă: nu putem spune din ce proiect vine.
const MIN_OWN = 25;
const SIBLINGS = 4;

/** Litere mici, fără diacritice, cu „O r d i n” lipit și fără punctul de mii („1.094/2025” → „1094/2025”). */
const fold = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/(?<!\p{L})(?:\p{L} ){2,}\p{L}(?!\p{L})/gu, (m) => m.replace(/ /g, ''))
    .replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1');

const FILLER = new Set('de al ale ai la in si cu din pe pentru privind prin care unor unei unui un sau nr ulterioare modificarea modificarile completarea completarile'.split(' '));
/** Cuvintele care spun despre ce e actul: de la „privind”, „pentru” sau „cu privire la” încolo, fără cele de legătură. */
function subject(title) {
  const t = fold(title);
  const at = t.search(/\b(?:privind|pentru|cu privire la|bugetul\w*|metodolog\w*)\b/);
  return new Set((t.slice(Math.max(0, at)).match(/\d+(?:\/\d+)+|[a-z0-9]+/g) ?? []).filter((w) => w.length > 1 && !FILLER.has(w)));
}
/** Actele citate în titlu, cu numărul și anul: „1462/5761/2026”. */
const cited = (title) => fold(title).match(/\d+(?:\/\d+)*\/\d{4}/g) ?? [];
/** Secvențele de șase cuvinte ale unui text. */
function sequences(text) {
  const w = fold(text).match(/[a-z0-9]+/g) ?? [];
  const out = new Set();
  for (let i = 0; i + 6 <= w.length; i++) out.add(w.slice(i, i + 6).join(' '));
  return out;
}
const common = (a, b) => {
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n;
};
/** Cât din titlul mai scurt e și în celălalt (0–1). */
export function titleShare(a, b) {
  const [x, y] = [subject(a), subject(b)];
  return common(x, y) / Math.max(1, Math.min(x.size, y.size));
}

const sameSource = (a, b) => a.kind === b.kind && a.issuers?.[0] === b.issuers?.[0];

/** Actele care ar putea fi proiectul adoptat, după fel, emitent, dată, actele citate și titlu. */
export function candidates(draft, acts) {
  const refs = cited(draft.titlu);
  return acts.filter(
    (a) =>
      a.kind === KIND[draft.tip] &&
      (a.mo?.date ?? '') >= draft.publicat &&
      (a.kind !== 'ordin' || (a.issuers ?? []).some((i) => ISSUER[draft.sursa]?.test(fold(i)))) &&
      refs.every((r) => cited(a.title).includes(r)) &&
      titleShare(draft.titlu, a.title) >= MIN_TITLE,
  );
}

/** Actele surori: același emitent, titlu asemănător; cele mai apropiate ca dată. */
export function siblings(act, acts) {
  const far = (a) => Math.abs(Date.parse(a.mo.date) - Date.parse(act.mo.date));
  return acts
    .filter((a) => a.slug !== act.slug && a.mo?.date && sameSource(a, act) && titleShare(a.title, act.title) >= MIN_TITLE)
    .sort((a, b) => far(a) - far(b))
    .slice(0, SIBLINGS);
}

/** Cât din textul propriu actului (fără ce e și în actele surori) e și în proiect, sau invers; 0 când e doar formulă. */
export function textShare(draftText, actText, siblingTexts) {
  const template = new Set(siblingTexts.flatMap((t) => [...sequences(t)]));
  const own = (text) => new Set([...sequences(text)].filter((s) => !template.has(s)));
  const [d, a] = [own(draftText), own(actText)];
  const size = Math.min(d.size, a.size);
  return size < MIN_OWN ? 0 : common(d, a) / size;
}

/** Actul în care a devenit proiectul, dacă exact un candidat trece pragul; altfel null. */
export function matchOf(scored) {
  const good = scored.filter((x) => x.share >= MIN_TEXT);
  return good.length === 1 ? good[0] : null;
}
