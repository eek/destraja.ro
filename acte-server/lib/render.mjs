// Paginile HTML ale actelor, din șablonul site-ului (template.html, făcut la build din src/app/acte-shell) și
// șabloane escapate. Fără React și fără JavaScript în pagină, în afară de scriptul mic al antetului din șablon.

import { html, raw, jsonForScript, richText, safeUrl } from './html.mjs';
import { dateRo, todayRo, countWord, moLine, gazetteText, agree, agreeAll, EFFECT, effectVerb, STATUS, FOOTER_NOTE, portalUrl, shortCite, ratificationPhrase, articlesLeftText, feminine, plural, listRo } from './format.mjs';
import { openText, contents, itemLabel, isArticle, isAnnex, articleRange, annexRange, askedUnit, currentId, pageOfUnit, oversizedUnits, innerArticles, articleElsewhere, labelFromId, courtOutcome, hasRuling, noteShare } from './textul.mjs';
import { linker } from './legaturi.mjs';
import { annexGaps, annexNotes, completenessOf } from './anexe.mjs';
import { alsoRejected, repealAside, repealEnd, repealSentence, repealedWith, withApprover } from './abrogari.mjs';
import { commaBelow } from './norm.mjs';
import { isChange } from './data.mjs';

// Paginile stau pe destraja.ro/acte: Worker-ul site-ului le cere de la acest server (worker/acte.ts). Legăturile,
// adresele canonice și imaginile poartă prefixul; serverul primește cererile și cu el, și fără el (lib/server.mjs).
export const SITE = 'https://destraja.ro';
export const BASE = '/acte';
export const ORIGIN = `${SITE}${BASE}`;
const CHANGES_ON_PAGE = 10;
const UNITS_IN_ROW = 12;

const C = {
  container: 'mx-auto w-full max-w-[1240px] px-4 sm:px-8 lg:px-10',
  panel: 'rounded-2xl border border-line bg-surface',
  link: 'font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2',
  quiet: 'text-link underline decoration-1 underline-offset-4 hover:decoration-2',
  h2: 'font-display text-2xl font-normal text-ink sm:text-3xl',
  muted: 'text-sm leading-6 text-muted',
  input:
    'h-12 w-full rounded-lg border border-line-strong bg-surface px-4 text-[15px] text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15',
  btn: 'inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-brand px-5 text-sm font-semibold text-on-brand transition-colors hover:bg-brand-hover',
  chip: {
    green: 'bg-risk-green-soft text-risk-green-text',
    red: 'bg-risk-red-soft text-risk-red-text',
    amber: 'bg-risk-amber-soft text-risk-amber-text',
    muted: 'bg-sunken text-muted',
    // Stările v1.6: incorporat și ratificat sunt informații, nu alarme; expirat e stins, ca o stare încheiată, dar nu roșu.
    info: 'bg-brand-soft text-link',
    expired: 'bg-sunken text-muted ring-1 ring-inset ring-line-strong',
  },
};

export const actUrl = (a, sub = '') => `${ORIGIN}/${a.slug}${sub}`;
const actPath = (a, sub = '') => `${BASE}/${a.slug}${sub}`;
const unitHref = (id) => `#${encodeURIComponent(id).replace(/%2F/g, '/')}`;

// ---------------------------------------------------------------- șablonul

/** Pune capul și conținutul în șablon. tpl conține <!--ACT:HEAD--> și <!--ACT:MAIN-->. */
export function layout(tpl, { title, description, canonical, robots, jsonld, main, ogType = 'article', image = null }) {
  const img = image || OG_FALLBACK;
  const head = html`<title>${title}</title>
<meta name="description" content="${description || ''}">
${canonical ? html`<link rel="canonical" href="${canonical}">` : ''}
<meta name="robots" content="${robots || 'index, follow'}">
<meta property="og:title" content="${title}">
${description ? html`<meta property="og:description" content="${description}">` : ''}
<meta property="og:type" content="${ogType}">
<meta property="og:locale" content="ro_RO">
<meta property="og:site_name" content="destrajă.ro">
${canonical ? html`<meta property="og:url" content="${canonical}">` : ''}
<meta property="og:image" content="${img.url}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${img.alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${img.url}">
<meta name="twitter:image:alt" content="${img.alt}">
${jsonld ? html`<script type="application/ld+json">${jsonForScript(jsonld)}</script>` : ''}`;
  return tpl.replace('<!--ACT:HEAD-->', () => String(head)).replace('<!--ACT:MAIN-->', () => String(main));
}

/** Șablonul de rezervă (teste, dezvoltare fără build-ul site-ului). */
export const FALLBACK_TEMPLATE = `<!DOCTYPE html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><!--ACT:HEAD--></head><body><main id="continut"><!--ACT:MAIN--></main></body></html>`;

// ---------------------------------------------------------------- bucăți comune

function breadcrumb(items) {
  return html`<nav aria-label="Unde ești" class="pt-6 text-sm text-muted">
  <ol class="flex flex-wrap items-center gap-x-2 gap-y-1">
    <li><a class="${C.quiet}" href="${SITE}/">destrajă.ro</a></li>
    ${items.map(([label, href]) => html`<li aria-hidden="true">/</li><li>${href ? html`<a class="${C.quiet}" href="${href}">${label}</a>` : html`<span aria-current="page">${label}</span>`}</li>`)}
  </ol>
</nav>`;
}

function footerNote(g, extra = null) {
  return html`<aside class="mt-12 border-t border-line pt-6 ${C.muted}">
  <p>${FOOTER_NOTE}</p>
  ${extra}
  <p class="mt-2">Date actualizate pe ${dateRo(g.dataDate)} (generația ${g.generation}). Ai găsit o greșeală? <a class="${C.quiet}" href="mailto:contact@destraja.ro?subject=${encodeURIComponent('Greșeală pe destrajă.ro')}">Scrie-ne la contact@destraja.ro</a>.</p>
</aside>`;
}

export function refLink(g, id, fallback) {
  const a = id != null ? g.byId(id) : null;
  if (!a) return html`<span>${fallback || 'act necunoscut'}</span>`;
  return html`<a class="${C.quiet}" href="${actPath(a)}">${a.cite}</a>`;
}

function statusChip(g, act, today) {
  const v = g.statusView(act, today);
  if (upcoming(act, v, today)) return '';
  // Legea de aprobare poartă eticheta stării ordonanței, când ordonanța are una afișabilă.
  const shown = v?.follows ? v.inner : v?.value;
  if (!shown || !STATUS[shown]) return '';
  const st = STATUS[shown];
  return html`<span class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${C.chip[st.tone]}">${agree(act, st.label, st.labelF || st.label)}</span>`;
}

/** Data intrării în vigoare, dacă poate fi adevărată: portalul are și „1 iunie 6201” (contract §3.6). */
function forceDate(act) {
  const published = act.mo_date || act.act_date;
  return act.in_force_from && (!published || act.in_force_from.slice(0, 4) - published.slice(0, 4) <= 5) ? act.in_force_from : null;
}

/** Încă nu e în vigoare: atunci fraza de stare e data de la care intră. */
const upcoming = (act, v, today) => (!v || v.value === 'in_vigoare') && forceDate(act) > today;

/** Abrogarea totală pe care o trece o sursă, dar nu e confirmată: cea mai nouă, sau null. */
const doubtfulRepeal = (g, act) =>
  g.incoming(act.id).filter((r) => r.effect === 'abroga' && r.scope === 'total' && !g.isConfirmed(r)).sort((a, b) => (b.published_on || '').localeCompare(a.published_on || ''))[0];

/**
 * Fraza de stare din antet: fiecare act are una (contract §3.3–§3.4). Ce nu putem confirma spunem ca atare, cu locul unde
 * se poate verifica; nu deducem niciodată „în vigoare” din lipsa unei abrogări.
 */
function statusSentence(g, act, st, today) {
  const v = g.statusView(act, today);
  if (upcoming(act, v, today)) return html`Încă nu e în vigoare: intră pe ${dateRo(forceDate(act))}.`;
  const portal = act.portal_id ? html` Verifică <a class="${C.quiet}" href="${portalUrl(act.portal_id)}" rel="noopener">pe Portalul Legislativ</a>.` : '';
  // v1.14: abrogarea publicată, dar fără efect: încă (de la o zi care vine) sau deloc. Pe a doua o spunem doar când actul n-are stare.
  const end = !v || v.value === 'in_vigoare' ? repealEnd(g, act) : null;
  const actLink = (a) => html`<a class="${C.quiet}" href="${actPath(a)}">${shortCite(a)}</a>`;
  const endSentence = () => repealSentence(act, end, { today, inForce: !!v, t: html, link: actLink });
  if (end?.day) return endSentence();
  if (!v) {
    if (act.kind === 'decizie-ccr') return html`General obligatorie de la publicarea în Monitorul Oficial.`;
    const newer = newerEdition(g, act);
    if (newer) return html`Ediție mai veche: există <a class="${C.quiet}" href="${BASE}/${newer.slug}">${act.code_name} din ${newer.year}</a>.`;
    const rejects = g.outgoing(act.id).find((x) => x.effect === 'respinge' && x.to_id != null && !x.target_ambiguous && g.isConfirmed(x));
    if (rejects) return html`Respinge ${refLink(g, rejects.to_id)}.`;
    const r = doubtfulRepeal(g, act);
    // O abrogare nesigură poate fi totuși adevărată, deci trece înaintea uneia căzute; una semnalată ca greșită, nu.
    if (r && !end && g.confidence(r) === 'contested') return html`Abrogarea prin ${refLink(g, r.from_id)} a fost semnalată de un cititor ca greșită; o verificăm.${portal}`;
    if (r && g.confidence(r) !== 'contested') {
      const by = sourcesOf(g, r).map((s) => s.replace(/ \([^)]*\)/g, ''));
      return html`${capFirst(by.join(' și ')) || 'O sursă'} ${agree(act, 'îl', 'o')} ${by.length > 1 ? 'trec' : 'trece'} ca ${agree(act, 'abrogat', 'abrogată')} prin ${refLink(g, r.from_id)}, dar nu am confirmat încă.${portal}`;
    }
    if (end) return html`${endSentence()}${end.own ? '' : portal}`;
    return html`Nu am găsit o abrogare, dar nici o confirmare că e în vigoare.${portal}`;
  }
  if (v.follows) {
    const ord = v.follows;
    const link = html`<a class="${C.quiet}" href="${actPath(ord)}">${shortCite(ord)}</a>`;
    return v.inner ? html`Urmează ${link}: ${statusPhrase(g, ord, v.inner)}` : html`Urmează ${link}, pe care ${['decret', 'decret-lege'].includes(ord.kind) ? 'îl' : 'o'} aprobă`;
  }
  if (v.value === 'in_vigoare') {
    const by = g.byId(st.last_change_by);
    return by ? html`În vigoare, ${agree(act, 'modificat', 'modificată')} ultima dată prin ${refLink(g, by.id)}${st.last_change ? `, ${agree(by, 'publicat', 'publicată')} pe ${dateRo(st.last_change)}` : ''}.` : html`În vigoare.`;
  }
  if (v.value === 'ratificat') return html`${ratificationPhrase(act.title)}`;
  if (v.value === 'expirat') return html`${agree(act, 'Expirat', 'Expirată')} la ${dateRo(act.status_from)} (${budgetKind(act)})`;
  const rejected = alsoRejected(g, act, { today, t: html, link: actLink });
  return html`${raw(capFirst(String(statusPhrase(g, act, v.value))))}${rejected ? html`. ${rejected}` : ''}`;
}

/** Ce fel de act de buget a expirat: legea bugetului pe un an sau o rectificare a lui (lege, OUG sau OG). */
function budgetKind(act) {
  if (/rectific/i.test(act.title || '') || (act.kind !== 'lege' && /buget/i.test(act.title || ''))) return 'rectificare a bugetului pe un an';
  return act.kind === 'lege' ? 'lege a bugetului pe un an' : 'act al bugetului pe un an';
}

/**
 * Starea unui act spusă în urma altuia, cu literă mică: „abrogată de la 1 ianuarie 2025 prin Legea nr. 5/2024” sau, când
 * datele nu au ziua (status_from null), „abrogată prin Legea nr. 5/2024; nu știm din ce zi”. La „încorporată”, status_by e
 * actul în care a intrat modificarea, nu cel care a produs-o: „încorporată în OUG nr. 105/2001”, niciodată „prin”.
 */
function statusPhrase(g, a, value) {
  const st = STATUS[value];
  const word = agree(a, st.label, st.labelF || st.label).toLowerCase();
  // status_from e, la „în vigoare”, data ultimei dovezi, iar la o ordonanță respinsă, data legii care a respins-o.
  if (value === 'in_vigoare') return html`${word}`;
  if (value === 'incorporat') {
    // Dacă actul în care s-a încorporat a fost abrogat sau a expirat, o spunem: așa se vede de ce nici modificarea nu mai
    // are efect (portalul trece aceste acte ca abrogate odată cu actul de bază, dar textul abrogării nu le numește).
    const { into } = g.statusView(a);
    const end = into ? g.statusView(into)?.value : null;
    return html`${word} în ${into ? refLink(g, into.id) : 'actele pe care le modifică'}${['abrogat', 'expirat', 'suspendat'].includes(end) ? html`, ${statusPhrase(g, into, end)}` : ''}`;
  }
  if (value === 'expirat') return html`${word} la ${dateRo(a.status_from)}`;
  const fell = value === 'abrogat' ? repealedWith(g, a) : null;
  if (fell) return withApprover(a, fell, { t: html, link: (x) => refLink(g, x.id) });
  const by = a.status_by ? html` prin ${refLink(g, a.status_by)}` : '';
  if (value === 'respins') return html`${word}${by}`;
  return a.status_from ? html`${word} de la ${dateRo(a.status_from)}${by}` : html`${word}${by}; nu știm din ce zi`;
}

/** „Modificată de 14 ori în 3 ani, 9 dintre modificări (64%) prin ordonanțe de urgență. Ultima: …” (doar confirmate). */
export function counterSentence(g, act, st) {
  if (!st.verified) return 'Încă nu numărăm modificările acestui act: legăturile de mai jos nu sunt confirmate.';
  if (!st.changes)
    return st.unconfirmed
      ? `Nicio modificare confirmată; vezi legăturile neconfirmate de mai jos.`
      : `${agree(act, 'Nemodificat', 'Nemodificată')} potrivit legăturilor din Portalul Legislativ.`;
  const n = st.changes;
  const years = st.years ? Math.max(1, Math.round(st.years)) : null;
  let s = `${agree(act, 'Modificat', 'Modificată')} ${n === 1 ? 'o dată' : `de ${n} ${n % 100 >= 20 || n % 100 === 0 ? 'de ori' : 'ori'}`}`;
  if (years && !act.is_code) s += ` în ${countWord(years, 'an', 'ani')}`;
  if (act.is_code) s += ' de la intrarea în vigoare';
  if (n >= 3 && st.changes_oug) s += `, ${countWord(st.changes_oug, 'modificare', 'modificări')} (${Math.round((st.changes_oug / n) * 100)}%) prin ordonanțe de urgență`;
  s += '.';
  if (st.last_change_by) {
    const by = g.byId(st.last_change_by);
    if (by) s += ` Ultima: ${by.cite}${st.last_change ? `, ${agree(by, 'publicat', 'publicată')} pe ${dateRo(st.last_change)}` : ''}.`;
  }
  return s;
}

const SOURCE = {
  portal: 'Portalul Legislativ (Acțiuni induse)',
  scriptogre: 'copia publică a portalului (romanian-law-data)',
  version_note: 'notele formei consolidate',
  text: 'textul actului',
  manual: 'o verificare manuală',
  checked_text: 'textul actului care abrogă, citit de noi',
  ruling: 'ce a hotărât Curtea, citit de noi în decizie',
  approving_act: 'abrogarea actului prin care a fost aprobat',
};
function sourcesOf(g, r) {
  let src = [];
  try {
    src = JSON.parse(r.evidence_sources || '[]');
  } catch {}
  if (!src.length) src = g.evidence(r.id).map((e) => e.source);
  return [...new Set(src)].map((x) => SOURCE[x] || x);
}

// Unitatea cum o scriu sursele („ART. 270”, „ANEXA 2”, „PCT. 3.2”, „CAP 3”), cu litere mici ca în text: „art. 270”, „pct. 3.2”.
export const unitLabel = (u) =>
  u
    .replace(/^ART\./i, 'art.')
    .replace(/^ANEXA/i, 'anexa')
    .replace(/^(PCT|ALIN|LIT|CAP)(?:\.\s*|\s+)/i, (_, w) => `${w.toLowerCase()}. `);

const dateCell = (d) => html`<span class="w-36 shrink-0 text-sm tabular-nums text-muted">${d ? dateRo(d) : 'dată necunoscută'}</span>`;
const capFirst = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/** „art. 1, 43 și 46” din unitățile mai multor relații de același fel, în ordine; peste UNITS_IN_ROW, restul doar numărate. */
function unitList(rows) {
  // Ținta necunoscută se scrie cum a citat-o sursa („LEGE (R) 215 23/04/2001 ART. 90”), cu tot cu unitate.
  const raws = [...new Set(rows.filter((r) => r.units_raw && !(r.to_id == null && r.to_cite?.toUpperCase().includes(r.units_raw.toUpperCase()))).map((r) => unitLabel(r.units_raw)))];
  raws.sort((a, b) => a.localeCompare(b, 'ro', { numeric: true }));
  const shown = raws.slice(0, UNITS_IN_ROW).map((u, i, all) => {
    const kind = /^(art\.|pct\.|cap\.|anexa) /.exec(u)?.[0];
    return kind && all[i - 1]?.startsWith(kind) ? u.slice(kind.length) : u;
  });
  const more = raws.length - shown.length;
  return shown.length ? ` ${shown.join(', ')}${more ? ` și încă ${more}` : ''}` : '';
}

/** Relațiile strânse pe celălalt act (o lege care modifică 40 de articole e un rând, nu 40), cele mai noi întâi. */
function byAct(rows, dir) {
  const groups = new Map();
  for (const r of rows) {
    const key = dir === 'in' ? r.from_id : r.to_id == null || r.target_ambiguous ? `text:${r.to_cite}` : r.to_id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const date = (rs) => rs.reduce((d, r) => ((r.published_on || '') > d ? r.published_on : d), '');
  return [...groups].map(([key, rs]) => ({ key, rows: rs, date: date(rs) })).sort((a, b) => b.date.localeCompare(a.date));
}

/** Celălalt capăt al relației, ca legătură; ținta ambiguă sau necunoscută rămâne text. */
function otherEnd(g, r, dir) {
  if (dir === 'in') return refLink(g, r.from_id, 'un act necunoscut');
  return refLink(g, r.target_ambiguous ? null : r.to_id, r.to_cite || 'un act necunoscut');
}

/** Butonul „semnalează” al unui rând; ascuns fără JavaScript (îl arată acte-report.js). */
function reportButton(g, rows, dir) {
  if (!SITEKEY) return '';
  const r = rows[0];
  const other = dir === 'in' ? g.byId(r.from_id)?.cite : r.target_ambiguous || r.to_id == null ? r.to_cite : g.byId(r.to_id)?.cite;
  const label = `${(EFFECT[r.effect] || EFFECT.alta).noun}${other ? `, ${dir === 'in' ? 'de la' : 'spre'} ${other}` : ''}${unitList(rows)}`;
  return html`<button type="button" hidden data-report-rel="${r.id}" data-report-label="${label}" class="ml-2 text-xs text-muted underline underline-offset-4 hover:text-ink print:hidden">semnalează</button>`;
}

/** Formularul „Raportează o greșeală” (contract §3.5); trimiterea o face /_static/acte-report.js. */
function reportForm(g, act) {
  if (!SITEKEY) return '';
  return html`<details id="raporteaza" class="mt-10 rounded-xl border border-line bg-surface p-4 sm:p-5" data-act="${act.slug}" data-generation="${g.generation}" data-sitekey="${SITEKEY}">
  <summary class="cursor-pointer text-[15px] font-semibold text-ink">Raportează o greșeală</summary>
  <form class="mt-4 max-w-2xl space-y-4" novalidate>
    <p data-report-about class="text-sm text-muted">Despre ${act.cite}.</p>
    <input type="hidden" name="relation" value="">
    <label class="block text-sm text-ink">Ce e greșit? <span class="text-muted">(opțional)</span>
      <select name="type" class="mt-1 block h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-[15px] text-ink">
        <option value="">Alege</option>
        <option value="stare">Starea actului (abrogat, în vigoare)</option>
        <option value="modificare">O modificare lipsă sau greșită</option>
        <option value="legatura">O legătură spre alt act</option>
        <option value="text">Textul</option>
        <option value="altceva">Altceva</option>
      </select>
    </label>
    <label class="block text-sm text-ink">Descrie pe scurt ce ai găsit
      <textarea name="comment" rows="4" maxlength="1000" class="mt-1 block w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-[15px] text-ink"></textarea>
    </label>
    <div data-turnstile></div>
    <div class="flex flex-wrap items-center gap-3">
      <button type="submit" class="${C.btn}">Trimite raportul</button>
      <button type="button" data-report-reset class="text-sm text-muted underline underline-offset-4">despre tot actul</button>
    </div>
    <p data-report-status role="status" class="text-sm text-body"></p>
    <noscript><p class="text-sm text-muted">Formularul are nevoie de JavaScript pentru verificarea anti-roboți. Ne poți scrie la contact@destraja.ro.</p></noscript>
    <p class="text-xs leading-5 text-muted">Nu păstrăm adresa IP. Până verificăm raportul, legătura semnalată nu mai intră în numărătoarea modificărilor.</p>
  </form>
</details>
<script src="${BASE}/_static/acte-report.js?v=${RELEASE}" defer></script>`;
}

/**
 * Legea (ordonanța, decretul) care ratifică un tratat e o relație `aproba` (contract §3.1): verbul e cel din fraza ei sau din nota
 * tratatului, păstrată în relation_evidence.label („Se ratifică Acordul …”, „Ratificat prin LEGEA nr. 3 …”). Null la aprobările obișnuite.
 */
const RATIFYING = {
  ratific: { verb: 'ratifică', past: ['Ratificat', 'Ratificată', 'Ratificate'] },
  accept: { verb: 'acceptă', past: ['Acceptat', 'Acceptată', 'Acceptate'] },
  ader: { verb: 'aderă la', past: null },
  aprob: { verb: 'aprobă', past: ['Aprobat', 'Aprobată', 'Aprobate'] },
};
// O ordonanță „pentru aderarea României la …” e aprobată de legea ei, deși fraza legii spune „aderarea”: OG nr. 40/2006 nu e un tratat.
const DOMESTIC = new Set(['lege', 'og', 'oug', 'hg', 'cod', 'decret', 'decret-lege', 'constitutie', 'ordin', 'decizie', 'decizie-ccr', 'hotarare']);
function ratifying(g, r) {
  if (r.effect !== 'aproba' || DOMESTIC.has(g.byId(r.to_id)?.kind)) return null;
  const said = (g.evidence(r.id).find((e) => e.source === 'text')?.label ?? '').slice(0, 70).toLowerCase();
  const word = /aprob\S* aderarea/.test(said) ? 'ader' : /ratific|accept|ader|aprob/.exec(said)?.[0];
  return RATIFYING[word] ?? null;
}

/**
 * Un act și ce face, din relații confirmate: „Legea nr. 141/2025 modifică art. 1, 43; completează art. 46” sau, dinspre
 * act, „modifică art. 1, 43 din Codul fiscal”. Relațiile fără articole stau la urmă, lângă numele actului.
 */
function relationRow(g, { rows, date }, dir) {
  const effects = new Map();
  // „OUG nr. 23/1999 abrogă în întregime acest act” ar contrazice antetul, când abrogarea a căzut, nu e sigură sau vine abia de la o zi.
  const aside = dir === 'in' ? rows.map((r) => repealAside(g, r, { today: todayRo(), link: shortCite })).find(Boolean) : null;
  for (const r of rows) {
    const verb = `${ratifying(g, r)?.verb ?? effectVerb(r.effect)}${r.effect === 'abroga' && !r.units_raw ? (r.scope !== 'total' ? ' parțial' : aside?.whole === false ? '' : ' în întregime') : ''}`;
    if (!effects.has(verb)) effects.set(verb, []);
    effects.get(verb).push(r);
  }
  const parts = [...effects].map(([verb, rs]) => ({ verb, units: unitList(rs) })).sort((a, b) => (b.units ? 1 : 0) - (a.units ? 1 : 0));
  const what = parts.map((x) => x.verb + x.units).join('; ');
  const whole = !parts.at(-1).units;
  const other = otherEnd(g, rows[0], dir);
  const via = [...new Set(rows.map((r) => r.via_id).filter(Boolean))];
  // Regulamentul abrogat odată cu ordinul lui: actul abrogă ordinul, nu regulamentul.
  const repeal = rows.find((r) => r.effect === 'abroga' && r.scope === 'total' && r.to_id != null);
  const act = repeal ? g.byId(repeal.to_id) : null;
  const fell = act?.status_by === repeal?.from_id ? repealedWith(g, act) : null;
  const order = fell?.host ? refLink(g, fell.host.id) : null;
  const inText = () => (fell ? html`${other} ${what} ${order ? html`${order},` : 'actul'} prin care a fost aprobat acest act` : html`${other} ${what}${whole ? ' acest act' : ''}${aside?.row ?? ''}`);
  const outText = () => html`${what}${whole ? ' ' : ' din '}${other}${fell ? html`, odată cu ${order ?? `actul prin care ${agreeAll(act, 'a fost aprobat', 'a fost aprobată', 'au fost aprobate')}`}` : ''}`;
  return html`<li class="flex flex-col gap-1 border-b border-line py-3 last:border-0 sm:flex-row sm:gap-4">
  ${dateCell(date)}
  <span class="text-[15px] leading-7 text-body">${dir === 'in' ? inText() : outText()}${via.map((id) => html` (prin ${refLink(g, id)})`)}${reportButton(g, rows, dir)}</span>
</li>`;
}

/** De ce nu e confirmată o relație. Abrogările parțiale rămân neconfirmate oricâte surse le au: extragerea lor greșea des. */
function whyUnconfirmed(g, r) {
  const conf = g.confidence(r);
  if (conf === 'contested') return 'semnalată de un cititor, în verificare';
  if (conf === 'conflicting') return 'surse în dezacord';
  if (r.effect === 'abroga' && r.scope === 'partial' && sourcesOf(g, r).length > 1) return 'abrogare parțială, încă neverificată de noi';
  return conf === 'single' ? 'o singură sursă' : 'neconfirmată';
}

/** Relațiile neconfirmate cu un act, câte un rând pe tip și sursă: cine le listează, fără să afirmăm că s-au întâmplat. */
function unconfirmedRows(g, { rows, date }, dir) {
  const kinds = new Map();
  for (const r of rows) {
    const src = sourcesOf(g, r);
    const key = `${src.length ? capFirst(src.join(' și ')) : 'O sursă'} listează o legătură de tip „${(EFFECT[r.effect] || EFFECT.alta).noun}”|${whyUnconfirmed(g, r)}`;
    if (!kinds.has(key)) kinds.set(key, []);
    kinds.get(key).push(r);
  }
  return [...kinds].map(([key, rs]) => {
    const [what, why] = key.split('|');
    return html`<li class="flex flex-col gap-1 border-b border-dashed border-line py-3 last:border-0 sm:flex-row sm:gap-4">
  ${dateCell(date)}
  <span class="text-[15px] leading-7 text-body">${what} ${dir === 'in' ? 'de la' : 'spre'} ${otherEnd(g, rs[0], dir)}${unitList(rs)}.
  <span class="ml-1 text-sm text-muted">(${why})</span>${reportButton(g, rs, dir)}</span>
</li>`;
  });
}

/** Relațiile unui act (cu ale perechii cod–lege), împărțite: modificările confirmate, celelalte confirmate, neconfirmatele. */
function relationsOf(g, rows, dir) {
  const confirmed = rows.filter((r) => g.isConfirmed(r));
  return {
    changes: byAct(dir === 'in' ? confirmed.filter(isChange) : confirmed, dir),
    others: dir === 'in' ? byAct(confirmed.filter((r) => !isChange(r)), dir) : [],
    unconfirmed: byAct(rows.filter((r) => !g.isConfirmed(r)), dir),
  };
}

function unconfirmedSection(g, inc, out, { open = false } = {}) {
  if (!inc.length && !out.length) return '';
  return html`<details id="neconfirmate" class="mt-10 rounded-2xl border border-dashed border-line-strong bg-sunken p-5 sm:p-7"${open ? raw(' open') : ''}>
  <summary class="cursor-pointer font-display text-xl font-normal text-ink sm:text-2xl">Legături neconfirmate</summary>
  <p class="mt-2 ${C.muted}">Le arătăm cu sursa lor, dar nu le numărăm și nu ne bazăm pe ele: nu le-am confirmat sau au fost semnalate ca greșite.</p>
  ${inc.length ? html`<h3 class="mt-4 text-sm font-semibold text-ink">Spre acest act</h3><ul class="mt-1">${inc.map((x) => unconfirmedRows(g, x, 'in'))}</ul>` : ''}
  ${out.length ? html`<h3 class="mt-4 text-sm font-semibold text-ink">De la acest act</h3><ul class="mt-1">${out.map((x) => unconfirmedRows(g, x, 'out'))}</ul>` : ''}
</details>`;
}

// ---------------------------------------------------------------- textul

/**
 * Ancorele alineatelor și literelor dintr-un articol fără subunități (convertorul la nivel de articol, contract §4.2):
 * paragraful „(3) …” primește id-ul `art-54/alin-3`, litera „b) …” de sub el `art-54/alin-3/lit-b` (sau `art-54/lit-b`,
 * fără alineat), adică id-urile din contract (§4.3) pe care le va da și convertorul complet. Un id deja folosit nu se
 * repetă. „ș) …” și „ț) …” sunt litere ale lor, ca în legăturile site-ului (`lit-ș`, idPart din src/lib/citari-text.ts), nu
 * „s” și „t”. Paginile proiectelor de pe destraja.ro trimit aici, la alineatul citat.
 */
export function blockAnchors(unitId, blocks) {
  const seen = new Set();
  let alin = null;
  return (blocks || []).map((b) => {
    if (b.t && b.t !== 'p') return null;
    const t = String(b.text ?? '').trimStart();
    let m;
    let id = null;
    if ((m = /^\((\d+(?:\^\d+)?)\)\s/.exec(t))) {
      alin = `alin-${m[1]}`;
      id = `${unitId}/${alin}`;
    } else if ((m = /^([a-zăâîșțşţ](?:\^\d+)?)\)\s/.exec(t))) id = `${unitId}/${alin ? `${alin}/` : ''}lit-${commaBelow(m[1])}`;
    if (!id || seen.has(id)) return null;
    seen.add(id);
    return id;
  });
}

/**
 * Rândurile unui tabel (contract §4.2, v1.8): celulele unite (`span`: [rând, coloană, rânduri, coloane], de la 0, cu
 * rândurile de cap numărate) apar o dată, cu rowspan/colspan; pozițiile acoperite (scrise "" în grilă) nu se mai
 * desenează. Fără `span`, fiecare celulă e a ei.
 */
export function tableRows(b) {
  const spans = new Map();
  const covered = new Set();
  for (const sp of Array.isArray(b.span) ? b.span : []) {
    const [r, c, rs, cs] = (Array.isArray(sp) ? sp : []).map((x) => Math.trunc(Number(x)));
    if (!(r >= 0 && c >= 0 && rs >= 1 && cs >= 1) || (rs === 1 && cs === 1) || covered.has(`${r},${c}`)) continue;
    spans.set(`${r},${c}`, { rs: Math.min(rs, b.rows.length - r), cs });
    for (let i = r; i < r + rs; i++) for (let j = c; j < c + cs; j++) if (i !== r || j !== c) covered.add(`${i},${j}`);
  }
  return b.rows.map((row, r) =>
    (Array.isArray(row) ? row : []).flatMap((text, c) => (covered.has(`${r},${c}`) ? [] : [{ text: String(text ?? ''), ...(spans.get(`${r},${c}`) || { rs: 1, cs: 1 }) }])),
  );
}

const PERSONAL_DATA = /^Not[ăa]: Din cauza con[tțţ]inu[tțţ]ului (?:mare )?de date cu caracter personal/;
/** Blocurile unei unități, ca HTML; `linked`: textul fiecăruia cu legături (legaturi.mjs), unde are. */
export function renderBlocks(blocks, anchors = [], linked = []) {
  return (blocks || []).map((b, i) => {
    if (b.t === 'table' && Array.isArray(b.rows)) {
      const head = Math.max(0, Math.min(b.head || 0, b.rows.length));
      const rows = tableRows(b);
      const cell = (tag, c, extra) => raw(`<${tag}${c.rs > 1 ? ` rowspan="${c.rs}"` : ''}${c.cs > 1 ? ` colspan="${c.cs}"` : ''}${extra} class="${tag === 'th' ? 'border border-line bg-sunken px-2 py-1 text-left align-bottom font-semibold' : 'border border-line px-2 py-1 align-top'}">${richText(c.text)}</${tag}>`);
      return html`<div class="my-3 overflow-x-auto"><table class="min-w-full border-collapse text-sm">
${head ? html`<thead>${rows.slice(0, head).map((row) => html`<tr>${row.map((c) => cell('th', c, ' scope="col"'))}</tr>`)}</thead>` : ''}
<tbody>${rows.slice(head).map((row) => html`<tr>${row.map((c) => cell('td', c, ''))}</tr>`)}</tbody></table></div>`;
    }
    // O organigramă sau un formular desenat cu │ ─ ┼: coloanele se țin doar cu litere de aceeași lățime și fără rânduri rupte,
    // deci caseta lui derulează în lateral, nu pagina. Cu tabindex, se derulează și de la tastatură.
    if (b.t === 'pre')
      return html`<div role="group" aria-label="Schemă desenată din linii" tabindex="0" class="my-3 max-w-full overflow-x-auto rounded-lg border border-line bg-surface px-3 py-2 print:overflow-visible"><pre class="w-max whitespace-pre font-mono text-xs leading-tight text-body print:text-[8px]">
${String(b.text ?? '')}</pre></div>`;
    // Listele cu nume scoase de portal: nota spune că lipsește chiar conținutul actului, deci stă în caseta celor lipsă.
    if (b.t === 'note' && PERSONAL_DATA.test(b.text)) return html`<p class="mt-2 rounded-lg bg-risk-amber-soft px-3 py-2 text-sm leading-6 text-risk-amber-text">${richText(b.text.replace(/^Not[ăa]: |\s*[-_─]{4,}\s*$/g, ''))}</p>`;
    if (b.t === 'note') return html`<p${b.amend ? '' : raw(' data-nota')}${anchors[i] ? html` id="${anchors[i]}"` : ''} class="${b.amend ? 'mt-1 scroll-mt-24 text-xs leading-5 text-muted' : 'mt-2 scroll-mt-24 rounded-lg bg-sunken px-3 py-2 text-sm leading-6 text-muted'}">${linked[i] ?? richText(b.text)}</p>`;
    if (b.t === 'missing') {
      // v1.8: imaginile din actele portalului vin cu adresele lor (`links`), ca cititorul să le deschidă acolo.
      const links = (Array.isArray(b.links) ? b.links : []).map(safeUrl).filter(Boolean).slice(0, 40);
      const open = links.length
        ? html` Vezi pe Portalul Legislativ: ${links.map((u, j) => html`${j ? ', ' : ''}<a class="underline underline-offset-2" href="${u}" rel="noopener">${links.length > 1 ? `imaginea ${j + 1}` : 'imaginea'}</a>`)}.`
        : '';
      return html`<p class="mt-2 rounded-lg bg-risk-amber-soft px-3 py-2 text-sm leading-6 text-risk-amber-text">Lipsește din copia noastră (${b.what || 'conținut'}): ${b.text || 'vezi Portalul Legislativ'}.${open}</p>`;
    }
    if (b.glued)
      return html`<p class="mt-3 text-sm leading-6 text-muted">În copia noastră, o notă a portalului e lipită de textul actului: începutul paragrafului de mai jos poate fi nota.</p>
<p${anchors[i] ? html` id="${anchors[i]}"` : ''} class="mt-1 scroll-mt-24 text-[15px] leading-7 text-body">${linked[i] ?? richText(b.text ?? '')}</p>`;
    return anchors[i]
      ? html`<p id="${anchors[i]}" class="mt-2 scroll-mt-24 text-[15px] leading-7 text-body">${linked[i] ?? richText(b.text ?? '')}</p>`
      : html`<p class="mt-2 text-[15px] leading-7 text-body">${linked[i] ?? richText(b.text ?? '')}</p>`;
  });
}

/** Ancorele din interiorul unei unități de vârf: alineatele și literele unui articol, articolele scrise într-o unitate. */
function anchorsOf(u, top) {
  if (!top || u.children?.length) return [];
  const inner = innerArticles(u.id, u.blocks);
  return /^art-/.test(u.id) ? blockAnchors(u.id, u.blocks).map((id, i) => id ?? inner[i]) : inner;
}

/** La locul unei anexe fără text în copia noastră: unde se citește. */
function annexPointer(act, s) {
  if (s.doc) return html`<p class="mt-2 text-[15px] leading-7 text-body">Textul anexei: <a href="${actPath(s.doc)}">${s.doc.cite}${s.doc.title ? ` ${shorten(s.doc.title, 120)}` : ''}</a></p>`;
  const where = act.portal_id ? html`; <a class="underline underline-offset-2" href="${portalUrl(act.portal_id)}" rel="noopener">vezi actul pe Portalul Legislativ</a>` : '';
  return html`<p class="mt-2 rounded-lg bg-risk-amber-soft px-3 py-2 text-sm leading-6 text-risk-amber-text">${s.link ? 'Textul anexei nu e în copia noastră' : 'În copia noastră, anexa are doar titlul'}${where}.</p>`;
}

function renderUnit(u, link, pointer = null, depth = 0) {
  if (!u || typeof u !== 'object') return '';
  const top = depth === 0;
  return html`<section id="${u.id}" class="${top ? 'scroll-mt-24 border-t border-line pt-5 mt-5 first:border-0 first:mt-0 first:pt-0' : 'mt-2 pl-4'}">
${top ? html`<h3 class="text-base font-semibold text-ink"><a data-ancora href="${unitHref(u.id)}" title="Legătura spre ${u.label || u.id}" class="group hover:underline">${richText(u.label || u.id)}<span aria-hidden="true" class="ml-2 font-normal text-muted group-hover:text-link print:hidden">#</span></a>${u.title ? html`<span class="mt-1 block font-normal text-body">${richText(u.title)}</span>` : ''}</h3>` : u.label ? html`<span class="font-semibold text-ink">${richText(u.label)}</span>` : ''}
${renderBlocks(u.blocks, anchorsOf(u, top), link(u.blocks || []))}${pointer}
${(u.children || []).map((c) => renderUnit(c, link, null, depth + 1))}
${(u.notes || []).map((n) => html`<p class="mt-2 text-xs leading-5 text-muted">${richText(n.text)}</p>`)}
</section>`;
}

const HEADING_TAG = ['h2', 'h2', 'h3', 'h3', 'h4', 'h4'];
/**
 * `oldAnnex`: prima anexă a unui text ale cărui anexe au numere; „#anexa”, adresa ei dinainte, duce tot la ea. `pointer(id)`:
 * unde se citește o anexă fără text.
 */
function renderItems(items, link, { oldAnnex = null, pointer = () => null } = {}) {
  return items.map((it) => {
    if (it.k === 'h') {
      const tag = HEADING_TAG[Math.min(5, it.level - 1)];
      return raw(`<${tag} id="${it.id}" class="mt-8 scroll-mt-24 font-display text-xl font-normal text-ink">${richText(it.label)}${it.title ? ` <span class="block text-base text-body">${richText(it.title)}</span>` : ''}</${tag}>`);
    }
    if (it.k === 'note') return html`<p class="mt-2 text-xs leading-5 text-muted">${richText(it.text)}</p>`;
    if (it.k === 'u') return html`${it.u?.id === oldAnnex ? raw('<span id="anexa" class="block scroll-mt-24"></span>') : ''}${renderUnit(it.u, link, it.u && pointer(it.u.id))}`;
    return '';
  });
}

/** Id-urile care se pot deschide din elementele încărcate ale unei pagini: unități, subunități, alineate și litere, titluri. */
function idsOn(items) {
  const ids = new Set();
  const walk = (u, top) => {
    ids.add(u.id);
    for (const id of anchorsOf(u, top)) if (id) ids.add(id);
    for (const c of u.children || []) walk(c, false);
  };
  for (const it of items) it.k === 'u' ? it.u && walk(it.u, true) : it.id && ids.add(it.id);
  return ids;
}

const CHEVRON = raw('<svg aria-hidden="true" class="chevron ml-1 inline h-4 w-4 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>');
const TOC_ROWS = 40;
const TOC_ANNEXES = 6;

/**
 * Cuprinsul: cu titluri și capitole, ele, fiecare cu articolele lui („art. 7–12”), și unitățile din afara articolelor
 * (preambul, anexe, formula); fără capitole, toate unitățile, iar peste 20 de articole, pe rând, scurt („Art. 12”).
 * Să încapă pe telefon: peste TOC_ROWS rânduri, capitolele stau strânse sub titlul lor, iar anexele, de la TOC_ANNEXES în
 * sus, sunt un singur rând de numere. `href(id)`: adresa unei unități, pe pagina ei.
 */
export function toc(items, href = unitHref) {
  const entries = contents(items);
  const headings = entries.some((e) => e.level);
  const arts = items.filter(isArticle).length;
  const annexes = items.filter(isAnnex).length;
  const ruling = hasRuling(items);
  if (!headings && arts < 6 && annexes < 3 && !ruling) return '';
  const link = (e, label) => html`<a class="${C.quiet}" href="${href(e.id)}">${richText(label)}</a>`;
  const compact = !headings && arts > 20;
  const row = (e) => (e.level ? html`${link(e, e.label)}${e.title ? html` · ${richText(e.title)}` : ''}${e.range ? html` <span class="text-muted">(${richText(e.range)})</span>` : ''}` : link(e, compact && e.article ? e.label.replace(/^Articolul\s+/, 'Art. ') : e.label));
  // Rândurile: un titlu mare cu capitolele lui, un șir de anexe sau o singură intrare.
  const top = Math.min(...entries.filter((e) => e.level).map((e) => e.level));
  const rows = [];
  for (const e of entries) {
    const last = rows.at(-1);
    if (e.annex && annexes >= TOC_ANNEXES) last?.annexes ? last.annexes.push(e) : rows.push({ annexes: [e] });
    else if (entries.length > TOC_ROWS && (e.level > top || (!e.level && !e.annex && e.id !== 'formula')) && last?.e?.level === top) last.under.push(e);
    else rows.push({ e, under: [] });
  }
  const list = (es, cls) => html`<ol class="${cls}">${es.map((e) => html`<li class="${e.level > top + 1 ? 'pl-4' : ''}">${row(e)}</li>`)}</ol>`;
  return html`<details class="mt-4 rounded-xl bg-sunken p-4 text-sm print:hidden">
<summary class="cursor-pointer font-semibold text-ink">Cuprins${ruling && !arts && !annexes ? '' : ` (${[arts || !annexes ? countWord(arts, 'articol', 'articole') : '', annexes ? countWord(annexes, 'anexă', 'anexe') : ''].filter(Boolean).join(', ')})`}${CHEVRON}</summary>
<ol class="mt-3 leading-6 text-body ${compact ? 'flex flex-wrap gap-x-3 gap-y-2' : 'space-y-2 sm:space-y-1'}">${rows.map((r) =>
    r.annexes
      ? html`<li class="${compact ? 'w-full' : ''}">Anexe:<ol class="mt-1 flex flex-wrap gap-x-1 gap-y-1">${r.annexes.map((e) => html`<li><a class="inline-flex min-w-9 justify-center rounded-md border border-line bg-surface px-2 py-1 text-link hover:bg-sunken" href="${href(e.id)}" title="${e.label}">${richText(e.id.replace(/^anexa-?/, '') || 'anexa')}</a></li>`)}</ol></li>`
      : r.under.length
        ? html`<li><details><summary class="cursor-pointer">${row(r.e)}${CHEVRON}</summary>${list(r.under, 'mt-2 space-y-2 border-l border-line-strong pl-4 sm:space-y-1')}</details></li>`
        : html`<li class="${r.e.level > 2 ? 'pl-4' : ''}">${row(r.e)}</li>`,
  )}</ol>
</details>`;
}

/** Ce e pe o pagină a textului: „art. 1–3, anexele 1–29”. */
const pageRange = (items) => [articleRange(items), annexRange(items)].filter(Boolean).join(', ');
const pageBtn = (on, href, label) =>
  on ? html`<span aria-current="page" class="rounded-md bg-brand px-3 py-1 font-semibold text-on-brand">${label}</span>` : html`<a class="rounded-md border border-line px-3 py-1 hover:bg-sunken" href="${href}">${label}</a>`;

/** Adresele unui text împărțit pe pagini. Textul de azi stă chiar pe pagina actului, iar de la a doua pagină, pe /text. */
const CURRENT = (act) => ({ page: (n) => (n > 1 ? actPath(act, `/text?pagina=${n}`) : actPath(act)), ask: actPath(act, '/text') });
const AT = (act, sub) => ({ page: (n) => actPath(act, n > 1 ? `${sub}?pagina=${n}` : sub), ask: actPath(act, sub) });

/**
 * Adresa articolului cerut într-un text („15”, „5 indice 1”, „anexa 2”, „art-15/alin-2”) sau de pe o adresă veche: { href },
 * altfel, când textul nu îl are, { id, elsewhere, oversized }: unde mai e scris un articol cu acest număr (articleElsewhere).
 */
function findUnit(g, hash, where, asked) {
  const text = openText(g, hash);
  const id = currentId(text.items, askedUnit(asked));
  const page = id && pageOfUnit(text, id);
  const at = (unit, x) => `${where.page(text.pageOf.get(unit))}${unitHref(x)}`;
  if (!page) {
    const { list, own } = articleElsewhere(g.resolveItems(text.items), id);
    if (own) return { href: at(own.unit, own.id) };
    return { id, elsewhere: list.map((x) => ({ ...x, href: at(x.unit, x.id) })), oversized: oversizedUnits(text.items) };
  }
  const ids = idsOn(g.resolveItems(text.pages[page - 1]));
  let on = id;
  while (!ids.has(on)) on = on.slice(0, on.lastIndexOf('/'));
  return { href: `${where.page(page)}${unitHref(on)}` };
}
/** O decizie a unei instanțe: nu are articole ale ei; o adresă veche spre unul duce la decizie. */
export const isRuling = (g, act, hash) => /^decizie-(?:ccr|iccj)/.test(act.kind) || hasRuling(g.docShallow(hash).items);
/** Pentru `?articol=`: în textul de azi, în cel publicat sau într-o formă. */
export const findInCurrent = (g, act, cur, asked) => findUnit(g, cur.doc, CURRENT(act), asked);
export const findInText = (g, act, hash, sub, asked) => findUnit(g, hash, AT(act, sub), asked);

/**
 * Un text cu tot ce ajută la citit: „Mergi la articolul”, cuprinsul, paginile și legăturile spre alte acte. `where`: adresa
 * textului (`page(n)`: pagina n, `ask`: adresa care duce la un articol). null când pagina cerută nu există.
 */
function readingView(g, act, { hash, page = 1, where, date }) {
  const text = openText(g, hash);
  if (page > text.pages.length) return null;
  const items = g.resolveItems(text.pages[page - 1]);
  const ids = idsOn(items);
  const parent = (id) => id.slice(0, Math.max(0, id.lastIndexOf('/')));
  /** Unitatea cerută sau cea care o conține, pe pagina ei. */
  const here = (id) => {
    for (let x = id; x; x = parent(x)) {
      if (ids.has(x)) return unitHref(x);
      if (text.pageOf.has(x)) return `${where.page(text.pageOf.get(x))}${unitHref(x)}`;
    }
    return null;
  };
  const roman = items.some((it) => isArticle(it) && /^Articolul [IVXLC]+(?:\^\d+)?$/.test(itemLabel(it)));
  const link = linker(g, act, { here, roman, date, actHref: (a, id) => `${actPath(a)}${id ? unitHref(id) : ''}` });
  const nav =
    text.pages.length > 1
      ? html`<nav aria-label="Paginile textului" class="mt-6 flex flex-wrap gap-2 text-sm print:hidden">${text.pages.map((its, i) => pageBtn(i + 1 === page, where.page(i + 1), html`${i + 1}${pageRange(its) ? html`<span class="font-normal"> · ${richText(pageRange(its))}</span>` : ''}`))}</nav>`
      : '';
  const ask =
    text.articles >= 6
      ? html`<form method="get" action="${where.ask}" class="mt-5 flex flex-wrap items-center gap-3 text-sm print:hidden">
  <label for="articol" class="font-semibold text-ink">Mergi la articolul</label>
  <input id="articol" name="articol" required maxlength="40" autocomplete="off" placeholder="15" class="h-11 w-28 rounded-lg border border-line-strong bg-surface px-3 text-[15px] text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15">
  <button type="submit" class="h-11 rounded-lg bg-brand px-4 font-semibold text-on-brand hover:bg-brand-hover">Deschide</button>
</form>`
      : '';
  const gaps = annexGaps(g, act, text.items, text.doc?.completeness);
  const pointer = (id) => {
    const s = gaps.stubs.find((x) => x.id === id);
    return s ? annexPointer(act, s) : null;
  };
  // Ancora veche #anexa, doar când anexa are acum alt id.
  const oldAnnex = currentId(text.items, 'anexa');
  // Când nota portalului e mai lungă decât restul actului, ea e ce are de citit cititorul: cu litera textului, nu mic și gri.
  const noteFirst = text.pages.length === 1 && noteShare(items) > 0.5 ? ' [&_[data-nota]]:text-[15px] [&_[data-nota]]:leading-7 [&_[data-nota]]:text-body' : '';
  return html`${completenessNotes(g, act, text.doc, gaps)}${ask}${toc(text.items, here)}${nav}
<div class="mt-6 break-words [&_p]:max-w-[80ch] [&_p_a]:underline [&_p_a]:decoration-dotted [&_p_a]:decoration-faint [&_p_a]:underline-offset-[3px] [&_p_a:hover]:decoration-link${noteFirst}">${renderItems(items, link, { oldAnnex: oldAnnex === 'anexa' ? null : oldAnnex, pointer })}</div>${nav}`;
}

/**
 * Ce nu e în text: anexele (anexe.mjs) și tabelele care nu se pot citi. Anexele care sunt acte în arhivă nu lipsesc, deci
 * stau fără galben, cu legătura lor; cele pe care antetul le numește deja (`annexesOf`) nu se repetă aici.
 */
function completenessNotes(g, act, doc, gaps) {
  const said = new Set(g.annexesOf(act.id).map((a) => a.id));
  const { found, missing } = annexNotes({ ...gaps, stubs: gaps.stubs.filter((s) => !said.has(s.doc?.id)) }, act.portal_id ? portalUrl(act.portal_id) : null);
  const c = completenessOf(doc?.completeness ?? {}, { found, missing });
  const named = (n) => [...said].some((id) => n.includes(`(/${g.byId(id).slug})`));
  const rest = c.notes.filter((n) => !found.includes(n) && !missing.includes(n) && !named(n));
  const notes = [...missing, ...(c.tables === 'unreadable' ? ['Unele tabele nu se pot citi în copia noastră.'] : []), ...rest];
  return html`${found.length ? html`<ul class="mt-3 space-y-1 text-[15px] leading-7 text-body">${found.map((n) => html`<li>${noteWithLinks(n)}</li>`)}</ul>` : ''}${notes.length ? html`<ul class="mt-3 space-y-1 rounded-lg bg-risk-amber-soft px-3 py-2 text-sm leading-6 text-risk-amber-text">${notes.map((n) => html`<li>${noteWithLinks(capFirst(n))}</li>`)}</ul>` : ''}`;
}

/** Adresele din note devin legături: un act, „… Norma din 6 ianuarie 2016 (/act-174823)”, sau pagina lui de pe portal. */
function noteWithLinks(n) {
  return String(n)
    .split(/\((\/[a-z0-9][a-z0-9^-]*|https:\/\/legislatie\.just\.ro\/[\w/?=&]+)\)/)
    .map((x, i) => (i % 2 ? html`(<a class="underline" href="${x[0] === '/' ? `${BASE}${x}` : x}"${x[0] === '/' ? '' : raw(' rel="noopener"')}>deschide</a>)` : x));
}

// ---------------------------------------------------------------- pagina actului

function jsonLd(g, act, st, cur) {
  const o = {
    '@context': 'https://schema.org',
    '@type': 'Legislation',
    name: `${act.cite}${act.title ? ` ${act.title}` : ''}`,
    legislationIdentifier: act.cite,
    legislationType: act.kind_label,
    inLanguage: 'ro',
    url: actUrl(canonicalAct(g, act)),
    legislationJurisdiction: { '@type': 'AdministrativeArea', name: 'România' },
    isBasedOn: act.portal_id ? portalUrl(act.portal_id) : undefined,
  };
  if (act.act_date) o.legislationDate = act.act_date;
  if (act.mo_date) o.datePublished = act.mo_date;
  // Abrogat, expirat sau o lege de aprobare a unei ordonanțe abrogate: nu mai e în vigoare.
  const sv = g.statusView(act);
  const force = sv?.follows ? sv.inner : sv?.value;
  if (['abrogat', 'expirat', 'respins'].includes(force)) o.legislationLegalForce = 'https://schema.org/NotInForce';
  if (force === 'in_vigoare') o.legislationLegalForce = 'https://schema.org/InForce';
  // Data la care textul de pe pagină e la zi.
  if (cur?.kind === 'consolidated') o.legislationDateVersion = cur.since;
  const passed = act.issuers?.[0];
  if (passed) o.legislationPassedBy = { '@type': 'Organization', name: passed };
  if (st?.last_change) o.dateModified = st.last_change;
  return o;
}

// Contract §3.3: serverul aplică aceeași listă peste coloana indexable a rândului.
const INDEX_KINDS = new Set(['lege', 'oug', 'og', 'hg', 'decret-lege', 'cod', 'decizie-ccr', 'decizie-iccj', 'decizie-iccj-ril', 'decizie-iccj-hp', 'ordin', 'constitutie']);
// Până la lansare (porțile 0.9), versiunea spune launched: false și nimic nu se indexează.
let LAUNCHED = false;
let SITEKEY = null;
// Imaginile de previzualizare (lib/og.mjs): adresa lor doar când serverul le poate desena; altfel, cea de rezervă.
let OG_IMAGES = null;
// Id-ul versiunii, în adresa scripturilor din /_static care n-au amprentă în nume (acte-report.js).
let RELEASE = 'dev';
export const configure = ({ launched, sitekey, og, release }) => {
  if (release !== undefined) RELEASE = String(release);
  if (launched !== undefined) LAUNCHED = !!launched;
  if (sitekey !== undefined) SITEKEY = sitekey;
  if (og !== undefined) OG_IMAGES = og;
};
/** Imaginea de rezervă: cea a paginii „Monitorul Oficial, în cifre” de pe destraja.ro. */
export const OG_FALLBACK = { url: `${SITE}/monitorul-oficial/opengraph-image`, alt: 'Monitorul Oficial, în cifre, pe destrajă.ro' };
/** og:image pentru un act (sau pentru pagina de start, fără act); generația și versiunea desenului schimbă adresa. */
export function ogImage(g, act = null) {
  if (!OG_IMAGES || !g) return OG_FALLBACK;
  const v = `?v=${g.generation}-${OG_IMAGES.version}`;
  if (!act) return { url: `${ORIGIN}/imagine.png${v}`, alt: 'Actele din Monitorul Oficial, pe destrajă.ro' };
  return { url: `${actUrl(act, '/imagine.png')}${v}`, alt: `${act.cite}${act.text_policy === 'show' && act.title ? ` ${shorten(act.title, 140)}` : ''}, pe destrajă.ro` };
}
export const isLaunched = () => LAUNCHED;
export function robotsFor(act) {
  return LAUNCHED && act.indexable && act.text_policy === 'show' && !(act.flags || []).length && INDEX_KINDS.has(act.kind) ? 'index, follow' : 'noindex, follow';
}

/** Legea al cărei text e un cod are pagina canonică a codului: în Google e o singură pagină, cea cu textul. */
const canonicalAct = (g, act) => g.codePair(act)?.code ?? act;

/** Ce a mai rămas dintr-un act golit de abrogări, sub fraza de stare. */
function articlesLeftSentence(g, act, today) {
  const a = g.articlesLeft(act, today);
  return a ? html`<p class="mt-1 text-base leading-7 text-ink">${richText(articlesLeftText(a))}</p>` : '';
}

const JOINT = { ordin: 'Ordin comun', decizie: 'Decizie comună', hotarare: 'Hotărâre comună', norma: 'Normă comună', regulament: 'Regulament comun', protocol: 'Protocol comun', circulara: 'Circulară comună' };
/** „are și numerele 6.421 și 2.246”: la un rezultat al căutării găsit, poate, după unul dintre ele. */
function otherNumbers({ numbers, year }) {
  if (!numbers) return null;
  const rest = numbers.slice(1).map((n) => (n.year === year || !n.year ? n.number : `${n.number}/${n.year}`));
  return `are și ${rest.length === 1 ? 'nr.' : 'numerele'} ${shortList(rest)}`;
}

const JOINT_INLINE = 3;
const JOINT_SHOWN = 6;
const shortList = (nums) => (nums.length > JOINT_SHOWN + 1 ? `${nums.slice(0, JOINT_SHOWN).join(', ')} și încă ${nums.length - JOINT_SHOWN}` : listRo(nums));
/**
 * Un act semnat de mai multe instituții are câte un număr de la fiecare, dar o singură pagină, iar titlul are doar primul:
 * „Ordin comun: nr. 21.813 (Ministerul Cercetării …), nr. 6.421 (…) și nr. 2.246 (…), din 2022”. La multe numere, cele cu
 * instituția lor stau sub un rând care se deschide.
 */
function jointLine(g, act) {
  const all = g.jointNumbers(act);
  if (!all) return '';
  const year = all.every((x) => x.year === all[0].year) ? all[0].year : null;
  const num = (x) => (year || !x.year ? x.number : `${x.number}/${x.year}`);
  const joint = new Set(all.map((x) => x.issuer)).size > 1;
  const what = joint ? JOINT[act.kind] || 'Act comun' : 'Are mai multe numere';
  const tail = year ? `, din ${year}` : '';
  const pair = (x) => `nr. ${num(x)}${joint && x.issuer ? ` (${x.issuer})` : ''}`;
  if (all.length <= JOINT_INLINE) return html`<p data-numere class="mt-3 text-[15px] leading-6 text-body">${what}: ${listRo(all.map(pair))}${tail}.</p>`;
  return html`<details data-numere class="mt-3 text-[15px] leading-6 text-body"><summary class="cursor-pointer">${what}: nr. ${shortList(all.map(num))}${tail}${CHEVRON}</summary>
  <ul class="mt-2 space-y-1">${all.map((x) => html`<li>${pair(x)}</li>`)}</ul></details>`;
}

function actHeader(g, act, { sub = null, st = g.confirmedStats(act.id), today = todayRo(), outcome = null, ruling = null } = {}) {
  const mo = moLine(act);
  const starts = forceDate(act);
  const contested = g.contested.acts.has(act.slug);
  const iss = (act.issuers || []).join(', ');
  return html`<header class="${C.panel} mt-4 p-6 sm:p-9">
  <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
    ${statusChip(g, act, today)}
    <span class="tabular-nums text-muted">${act.kind_label}${iss ? ` · ${iss}` : ''}</span>
  </div>
  <h1 class="font-display mt-5 text-[clamp(1.8rem,4vw,2.8rem)] font-normal leading-[1.12] text-ink">${act.cite}${act.title ? html` <span class="block text-[0.62em] leading-snug text-body">${richText(act.title)}</span>` : ''}</h1>${jointLine(g, act)}
  ${sub ? html`<p class="mt-3 text-base text-muted">${sub}</p>` : ''}
  ${contested
      ? html`<p class="mt-4 text-base leading-7 text-risk-amber-text">Un cititor a semnalat o problemă la acest act; verificăm.</p>`
      : html`<p data-stare class="mt-4 text-base leading-7 text-ink">${statusSentence(g, act, st, today)}</p>${articlesLeftSentence(g, act, today)}`}
  ${outcome || ruling ? html`<p class="mt-1 text-base leading-7 text-ink">Ce a hotărât Curtea: ${outcome ? `${outcome}. ` : ''}${ruling ? html`<a class="${C.link}" href="${ruling}">${outcome ? 'Citește hotărârea' : 'citește hotărârea'}</a>.` : ''}</p>` : ''}
  <dl class="mt-5 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
    ${mo ? html`<div><dt class="sr-only">Publicare</dt><dd class="text-body">${mo}</dd></div>` : html`<div><dd class="text-muted">Nu știm în ce Monitor a apărut.</dd></div>`}
    ${starts && !upcoming(act, g.statusView(act), today) ? html`<div><dt class="sr-only">Intrare în vigoare</dt><dd class="text-body">${starts > today ? 'Intră' : agree(act, 'Intrat', 'Intrată')} în vigoare pe ${dateRo(starts)}${act.in_force_source === 'rule' ? ' (regula celor 3 zile de la publicare)' : ''}</dd></div>` : ''}
    ${wrapperLinks(g, act)}
    ${act.portal_id ? html`<div><dd><a class="${C.quiet}" href="${portalUrl(act.portal_id)}" rel="noopener">Pe Portalul Legislativ</a></dd></div>` : ''}
  </dl>
</header>`;
}

/** Unde e textul unui act-înveliș, și invers: legea care adoptă un cod → corpul codului; actul care aprobă anexe
 *  publicate separat → anexele; anexa → actul care o aprobă (contract §2.5, v1.7). */
const ANNEXES_INLINE = 5;
function wrapperLinks(g, act) {
  const row = (body) => html`<div class="sm:col-span-2"><dd class="text-body">${body}</dd></div>`;
  const out = [];
  const pair = g.codePair(act);
  const body = act.kind !== 'cod' ? g.codeBodyOf(act.id) : null;
  if (pair && act.id === pair.law.id) out.push(row(html`Textul acestei legi este ${refLink(g, pair.code.id)}.`));
  else if (body) out.push(row(html`Aprobă ${refLink(g, body.id)}; textul codului e pe pagina lui.`));
  if (act.kind === 'cod' && act.code_of) out.push(row(html`${pair ? 'Adoptat' : 'Aprobat'} prin ${refLink(g, act.code_of)}.`));
  if (act.annex_of) out.push(row(html`Anexă la ${refLink(g, act.annex_of)}, publicată ca act separat.`));
  for (const r of g.incoming(act.id).filter((x) => x.effect === 'aproba' && g.isConfirmed(x))) {
    const how = ratifying(g, r);
    if (how) out.push(row(how.past ? html`${agreeAll(act, ...how.past)} prin ${refLink(g, r.from_id)}.` : html`România a aderat prin ${refLink(g, r.from_id)}.`));
  }
  const annexes = g.annexesOf(act.id);
  const links = (list) => list.map((a, i) => html`${i ? '; ' : ''}${refLink(g, a.id)}`);
  if (annexes.length > ANNEXES_INLINE + 1)
    out.push(row(html`<details><summary class="cursor-pointer">Are ${countWord(annexes.length, 'anexă', 'anexe')} publicate ca acte separate${CHEVRON}</summary><ul class="mt-2 space-y-1">${annexes.map((a) => html`<li>${refLink(g, a.id)}</li>`)}</ul></details>`));
  else if (annexes.length) out.push(row(html`${annexes.length === 1 ? 'Anexa e publicată ca act separat' : 'Anexele sunt publicate ca acte separate'}: ${links(annexes)}.`));
  return out;
}

/**
 * Scriptul /_static/acte-articole.js: „În Parlament” și „Acest articol ar putea fi modificat” (proiectele aflate încă în
 * Parlament, din /date/articole/<id>.json ale site-ului, după id-urile actului pe Portalul Legislativ), copierea legăturii
 * spre un articol și mersul la articolul din adresă (#art-15) când e pe altă pagină a textului (`ask`). `panels`: textul de
 * pe pagină e cel de azi, deci proiectele se pot pune sub articole.
 */
function articlesScript(g, act, { panels = false, ask = null } = {}) {
  const ids = [...new Set(g.family(act.id).flatMap((id) => [g.byId(id)?.portal_id, ...g.portalIds(id)]))].filter((x) => Number.isInteger(x) && x > 0);
  return html`<script src="${BASE}/_static/acte-articole.js?v=${RELEASE}" data-act="${actPath(act)}" data-portal-ids="${ids.join(',')}"${ask ? html` data-cauta="${ask}"` : ''}${panels ? raw(' data-proiecte') : ''} defer></script>`;
}

const amber = (body) => html`<p class="mt-3 rounded-lg bg-risk-amber-soft px-4 py-3 text-[15px] leading-7 text-risk-amber-text [&_a]:underline [&_a]:underline-offset-4">${body}</p>`;
const actLink = (g, id) => html`<a href="${actPath(g.byId(id))}">${g.byId(id).cite}</a>`;

/** „OUG nr. 54/2026 (19 decembrie 2026), Legea nr. 5/2026 (…) și încă 3”, din modificările de după un text. */
function changesList(g, rows, max = 5) {
  return html`${rows.slice(0, max).map((r, i) => html`${i ? ', ' : ''}${actLink(g, r.from_id)}${r.published_on ? ` (${dateRo(r.published_on)})` : ''}`)}${rows.length > max ? ` și încă ${rows.length - max}` : ''}`;
}

/** Ce poate lipsi dintr-o formă consolidată: modificările confirmate publicate după data ei. */
function formNotes(g, act, form) {
  const after = g.changesAfter(act.id, form.valid_from);
  return after.length
    ? amber(html`După această dată ${after.length === 1 ? 'a mai apărut o modificare confirmată, care poate' : `au mai apărut ${countWord(after.length, 'modificare confirmată', 'modificări confirmate')}, care pot`} lipsi din text: ${changesList(g, after)}.`)
    : '';
}

/**
 * Textul de pe pagina actului: cel de azi (Generation.currentText), cu data și felul lui, ce poate lipsi din el și unde e
 * textul publicat inițial. null când pagina cerută nu există.
 */
function currentSection(g, act, cur, { page = 1, today }) {
  const wrap = (title, body) => html`<section aria-labelledby="text" class="mt-10"><h2 id="text" class="${C.h2} scroll-mt-24">${title}</h2>${body}</section>`;
  const onPortal = (what) => (act.portal_id ? html` ${what} <a class="${C.quiet}" href="${portalUrl(act.portal_id)}" rel="noopener">pe Portalul Legislativ</a>.` : '');
  const say = (text) => wrap('Textul', html`<p class="mt-3 text-[15px] leading-7 text-body">${text}</p>`);
  const pair = g.codePair(act);
  if (pair?.law.id === act.id)
    return say(html`Textul acestei legi este <a class="${C.link}" href="${actPath(pair.code)}">${pair.code.cite}</a>, cu articolele și modificările la zi.${g.texts(act.id).length ? html` Vezi și <a class="${C.quiet}" href="${actPath(act, '/publicat')}">textul publicat inițial al legii</a>.` : ''}`);
  if (act.text_policy === 'link_only') return say(html`Textul conține date personale și nu îl copiem.${onPortal('Îl găsești')}`);
  if (!cur) return say((act.flags || []).includes('too_large') ? html`Textul e prea mare ca să-l copiem (pagina portalului are peste 10 MB).${onPortal('Îl găsești')}` : html`Nu avem încă textul acestui act.${onPortal('Vezi-l')}`);

  const view = readingView(g, act, { hash: cur.doc, page, where: CURRENT(act), date: cur.since ?? act.mo_date });
  if (!view) return null;
  const gone = ['abrogat', 'respins', 'expirat'].includes(g.statusShown(act));
  const versions = g.versions(act.id);
  const next = gone ? null : versions.filter((v) => v.doc && v.valid_from > today).at(-1);
  const first = cur.text?.era === 0 ? null : g.texts(act.id)[0];
  const year = cur.publication?.mo_date?.slice(0, 4);
  const where = cur.publication ? gazetteText(cur.publication) : 'Monitorul Oficial';
  let title;
  let label;
  let warn = '';
  if (cur.kind === 'consolidated') {
    title = `${gone ? 'Ultimul text consolidat' : 'Textul consolidat'}, din ${dateRo(cur.since)}`;
    label = 'Formă consolidată informativă a Portalului Legislativ: textul cu modificările puse la locul lor, cum se aplică de la această dată.';
    warn = formNotes(g, act, cur.form);
  } else {
    title = `Textul ${cur.kind === 'republished' ? 'republicat' : 'publicat'}${year ? ` în ${year}` : ''}`;
    label = `${cur.kind === 'republished' ? 'Forma republicată' : 'Forma publicată'} în ${where}, după Portalul Legislativ.${cur.text.origin === 'scriptogre' ? ' Textul vine dintr-o copie publică a portalului (romanian-law-data).' : ''}`;
    const after = g.changesAfter(act.id, cur.since);
    if (after.length)
      warn = amber(html`Acesta nu e textul de azi: de la ${cur.kind === 'republished' ? 'republicare' : 'publicare'} l-${after.length === 1 ? 'a schimbat un act' : `au schimbat ${countWord(after.length, 'act', 'acte')}`}: ${changesList(g, after)}. Nu avem o formă consolidată cu aceste modificări.${onPortal('Caut-o')}`);
  }
  if (cur.partial) warn = html`${warn}${amber(html`Portalul Legislativ are o formă consolidată ${cur.form ? 'mai nouă, ' : ''}din ${dateRo(cur.partial.valid_from)}, dar copia noastră nu are textul ei întreg: <a href="${portalUrl(cur.partial.form_id)}" rel="noopener">deschide-o acolo</a>${g.hasArticles(cur.partial) ? html` sau <a href="${actPath(act, `/forma/${cur.partial.valid_from}`)}">citește articolele ei care sunt la noi</a>` : ''}.`)}`;
  const links = [
    first && html`<a class="${C.quiet}" href="${actPath(act, '/publicat')}">Textul publicat inițial</a>`,
    versions.some((v) => v.doc) && html`<a class="${C.quiet}" href="${actPath(act, `/forma/${(cur.form ?? versions.find((v) => v.doc)).valid_from}`)}">Textul la altă dată</a>`,
  ].filter(Boolean);
  return wrap(title, html`
<p class="mt-3 ${C.muted}">${label}${gone ? ` Actul nu mai e în vigoare; păstrăm textul pentru ${cur.kind === 'consolidated' ? 'cine are nevoie de el' : 'consultare'}.` : ''}</p>
${warn}
${next ? html`<p class="mt-3 text-[15px] leading-7 text-body">De la ${dateRo(next.valid_from)} se aplică altă formă: <a class="${C.quiet}" href="${actPath(act, `/forma/${next.valid_from}`)}">vezi textul de atunci</a>.</p>` : ''}
${missingAnnexes(g, act, cur, first)}
${links.length ? html`<p class="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[15px] print:hidden">${links}</p>` : ''}
${view}`);
}

/** Anexele pe care textul publicat le are (cu textul lor, nu doar legătura portalului), iar forma consolidată nu. */
function missingAnnexes(g, act, cur, first) {
  const has = (hash) => {
    const items = g.docShallow(hash).items.filter(isAnnex);
    return items.length > 0 && items.length > annexGaps(g, act, items).stubs.length;
  };
  if (cur.kind !== 'consolidated' || !first || g.docShallow(cur.doc).items.some(isAnnex) || !has(first.doc)) return '';
  return html`<p class="mt-3 text-[15px] leading-7 text-body">Forma consolidată nu are anexele; le găsești, cum erau la publicare, în <a class="${C.quiet}" href="${actPath(act, '/publicat')}">textul publicat inițial</a>.</p>`;
}

/** Proiectele se pun sub articole doar când textul de pe pagină e cel de azi (altfel articolele pot avea alte numere). */
const panelsOn = (g, act, cur) => (cur?.kind === 'consolidated' && !cur.partial) || (!!cur && !g.changesAfter(act.id, cur.since).length);

const jump = (href, label, attrs = '') => html`<a class="rounded-full border border-line px-3 py-1.5 text-body hover:bg-sunken" href="${href}"${raw(attrs)}>${label}</a>`;

/** Pagina actului: starea și textul de azi întâi, apoi modificările, proiectele din Parlament și ce schimbă actul. */
export function actPage(tpl, g, act, { today = todayRo() } = {}) {
  const st = g.confirmedStats(act.id);
  const law = g.codePair(act)?.law.id === act.id;
  const cur = act.text_policy === 'show' && !law ? g.currentText(act, today) : null;
  const inc = relationsOf(g, g.incoming(act.id), 'in');
  const out = relationsOf(g, g.outgoing(act.id), 'out');
  const pubs = g.publications(act.id).filter((p) => p.kind === 'republicare' || p.kind === 'rectificare');
  const eras = new Set(g.texts(act.id).map((t) => t.era));
  const mentions = [...new Map(g.mentionsIn(act.id, 40).map((m) => [m.from_id, m])).values()].slice(0, 12);
  const sentence = counterSentence(g, act, st);
  const top = (list) => list.slice(0, CHANGES_ON_PAGE);
  const all = [inc.changes, inc.others, inc.unconfirmed, out.changes, out.unconfirmed];
  const decision = act.kind.startsWith('decizie');
  const outcome = act.kind === 'decizie-ccr' && cur ? courtOutcome(g.doc(cur.doc).items) : null;
  const ruling = cur && hasRuling(g.docShallow(cur.doc).items) ? findInCurrent(g, act, cur, 'dispozitiv').href : null;

  const main = html`<div class="${C.container}">
${breadcrumb([['Acte', BASE], [act.cite, null]])}
<article>
${actHeader(g, act, { st, today, outcome, ruling })}
<nav aria-label="Pe pagină" class="mt-4 flex flex-wrap gap-2 text-sm print:hidden">
  ${jump('#text', 'Textul')}
  ${inc.changes.length ? jump('#modificari', html`Modificări (${inc.changes.length})`) : ''}
  ${jump('#in-parlament', 'În Parlament', ' data-articole-salt hidden')}
  ${out.changes.length ? jump('#modifica', 'Ce schimbă') : ''}
</nav>
${currentSection(g, act, cur, { today })}
${decision && !inc.changes.length ? '' : html`<section aria-labelledby="modificari" class="mt-12">
  <h2 id="modificari" class="${C.h2} scroll-mt-24">Modificări</h2>
  <p class="mt-3 text-lg leading-8 text-ink">${sentence}</p>
  ${st.verified ? html`<p class="${C.muted}">Numărăm doar legăturile confirmate din două surse sau citite direct în textul legii; pot lipsi modificări.</p>` : ''}
  ${inc.changes.length ? html`<ul class="mt-4">${top(inc.changes).map((x) => relationRow(g, x, 'in'))}</ul>` : ''}
</section>`}
<section id="in-parlament" data-articole-rezumat aria-labelledby="in-parlament-titlu" class="mt-10 scroll-mt-20 print:hidden" hidden></section>
${inc.others.length ? html`<section class="mt-10"><h2 class="${C.h2}">Alte legături confirmate</h2><ul class="mt-4">${top(inc.others).map((x) => relationRow(g, x, 'in'))}</ul></section>` : ''}
${out.changes.length ? html`<section aria-labelledby="modifica" class="mt-10"><h2 id="modifica" class="${C.h2} scroll-mt-24">Ce schimbă acest act</h2>
  <ul class="mt-4">${top(out.changes).map((x) => relationRow(g, x, 'out'))}</ul></section>` : ''}
${unconfirmedSection(g, top(inc.unconfirmed), top(out.unconfirmed))}
${all.some((list) => list.length > CHANGES_ON_PAGE) ? html`<p class="mt-4 print:hidden"><a class="${C.link}" href="${actPath(act, '/modificari')}">Toate legăturile, cu ${countWord(new Set(all.flat().map((x) => x.key)).size, 'act', 'acte')}</a></p>` : ''}
${pubs.length ? html`<section class="mt-10"><h2 class="${C.h2}">Republicări și rectificări</h2><ul class="mt-4 space-y-1 text-[15px] text-body">${pubs.map((p) => html`<li>${p.kind === 'republicare' ? (moLine(act, p) || `Portalul Legislativ, nr. ${p.portal_id}`).replace(/^Publicat/, 'Republicat') : `Rectificare: ${moLine(act, p) || `Portalul Legislativ, nr. ${p.portal_id}`}`}${p.kind === 'republicare' && eras.has(p.era) ? html` · <a class="${C.quiet}" href="${actPath(act, `/republicat-${p.era}`)}">textul</a>` : ''}</li>`)}</ul></section>` : ''}
${mentions.length ? html`<section class="mt-10"><h2 class="${C.h2}">Menționat în</h2><ul class="mt-4 space-y-1 text-[15px]">${mentions.map((m) => html`<li>${refLink(g, m.from_id)}</li>`)}</ul></section>` : ''}
${reportForm(g, act)}
${articlesScript(g, act, { panels: panelsOn(g, act, cur), ask: cur || law ? CURRENT(act).ask : null })}
${footerNote(g, (act.flags || []).includes('suspect_consolidation') ? html`<p class="mt-2">Rândul acesta poate fi o formă consolidată listată ca act; nu e verificat încă.</p>` : '')}
</article>
</div>`;

  const upToDate = cur?.kind === 'consolidated' && !cur.partial && !newerEdition(g, act) && !['abrogat', 'respins', 'expirat'].includes(g.statusShown(act));
  return layout(tpl, {
    title: `${act.cite}${act.title ? ` ${shorten(act.title, 90)}` : ''}: ${upToDate ? 'textul actualizat' : 'textul'} și modificările | destrajă.ro`,
    description: `${upToDate ? `Textul consolidat din ${dateRo(cur.since)}. ` : ''}${st.verified && st.changes ? `${sentence} ` : ''}${act.cite}${act.title ? ` ${shorten(act.title, 160)}` : ''}. ${moLine(act) || ''}`.trim().slice(0, 300),
    canonical: actUrl(canonicalAct(g, act)),
    robots: robotsFor(act),
    jsonld: jsonLd(g, act, st, cur),
    image: ogImage(g, act),
    main,
  });
}

/** /<slug>/text?pagina=N: paginile de după prima ale textului de azi. null când pagina nu există. */
export function textPage(tpl, g, act, cur, page, { today = todayRo() } = {}) {
  const section = currentSection(g, act, cur, { page, today });
  if (!section) return null;
  const main = html`<div class="${C.container}">
${breadcrumb([['Acte', BASE], [act.cite, actPath(act)], [`Textul, pagina ${page}`, null]])}
${actHeader(g, act, { today })}
${section}
${footerNote(g)}
${articlesScript(g, act, { panels: panelsOn(g, act, cur), ask: CURRENT(act).ask })}
</div>`;
  return layout(tpl, {
    title: `${act.cite}: textul, pagina ${page} | destrajă.ro`,
    description: `Textul ${act.cite}${act.title ? ` ${shorten(act.title, 160)}` : ''}, pagina ${page}.`,
    canonical: actUrl(act, `/text?pagina=${page}`),
    robots: robotsFor(act),
    image: ogImage(g, act),
    main,
  });
}

/**
 * /<slug>/publicat și /<slug>/republicat-<n>: textul cum a apărut în Monitorul Oficial. Nu se indexează: pagina actului are
 * textul de azi, iar cel vechi ar ajunge în Google în locul lui. null când pagina cerută nu există.
 */
export function publishedPage(tpl, g, act, text, sub, page = 1) {
  const pub = g.publicationOf(act, text);
  const word = text.era ? 'republicat' : 'publicat inițial';
  const where = pub ? gazetteText(pub) : 'Monitorul Oficial';
  const view = readingView(g, act, { hash: text.doc, page, where: AT(act, sub), date: pub?.mo_date });
  if (!view) return null;
  const main = html`<div class="${C.container}">
${breadcrumb([['Acte', BASE], [act.cite, actPath(act)], [`Textul ${word}`, null]])}
${actHeader(g, act)}
<section aria-labelledby="text" class="mt-10"><h2 id="text" class="${C.h2}">Textul ${word}</h2>
${amber(html`Acesta e textul vechi, cum a apărut în ${where}, fără modificările de după. <a href="${actPath(act)}">Vezi textul de azi</a>.`)}
${text.origin === 'scriptogre' ? html`<p class="mt-3 ${C.muted}">Textul vine dintr-o copie publică a portalului (romanian-law-data).</p>` : ''}
${view}</section>
${footerNote(g)}
${articlesScript(g, act, { ask: actPath(act, sub) })}
</div>`;
  return layout(tpl, {
    title: `${act.cite}: textul ${word}${page > 1 ? `, pagina ${page}` : ''} | destrajă.ro`,
    description: `Textul ${act.cite} cum a apărut în ${where}, fără modificările de după.`,
    canonical: actUrl(act, `${sub}${page > 1 ? `?pagina=${page}` : ''}`),
    robots: 'noindex, follow',
    image: ogImage(g, act),
    main,
  });
}

/** /<slug>/modificari: toate legăturile, câte un rând pe act, pe pagini de câte 100. null când pagina nu există. */
export function changesPage(tpl, g, act, page, perPage = 100) {
  const st = g.confirmedStats(act.id);
  const groups = byAct(g.incoming(act.id), 'in');
  const pages = Math.max(1, Math.ceil(groups.length / perPage));
  if (page > pages) return null;
  const inc = relationsOf(g, groups.slice((page - 1) * perPage, page * perPage).flatMap((x) => x.rows), 'in');
  const out = relationsOf(g, page === 1 ? g.outgoing(act.id) : [], 'out');
  const nav = pages > 1 ? html`<nav aria-label="Pagini" class="mt-6 flex flex-wrap gap-2 text-sm print:hidden">${Array.from({ length: pages }, (_, i) => pageBtn(i + 1 === page, actPath(act, `/modificari${i ? `?pagina=${i + 1}` : ''}`), i + 1))}</nav>` : '';
  const main = html`<div class="${C.container}">
${breadcrumb([['Acte', BASE], [act.cite, actPath(act)], ['Modificări', null]])}
${actHeader(g, act, { sub: 'Toate modificările și legăturile', st })}
<section class="mt-10"><h2 class="${C.h2}">Modificări confirmate</h2>
<p class="mt-3 text-lg leading-8 text-ink">${counterSentence(g, act, st)}</p>
${inc.changes.length ? html`<ul class="mt-4">${inc.changes.map((x) => relationRow(g, x, 'in'))}</ul>` : html`<p class="mt-4 text-muted">Nicio modificare confirmată${pages > 1 ? ' pe această pagină' : ''}.</p>`}
</section>
${inc.others.length ? html`<section class="mt-10"><h2 class="${C.h2}">Alte legături confirmate</h2><ul class="mt-4">${inc.others.map((x) => relationRow(g, x, 'in'))}</ul></section>` : ''}
${out.changes.length ? html`<section class="mt-10"><h2 id="modifica" class="${C.h2}">Ce schimbă acest act</h2><ul class="mt-4">${out.changes.map((x) => relationRow(g, x, 'out'))}</ul></section>` : ''}
${unconfirmedSection(g, inc.unconfirmed, out.unconfirmed, { open: true })}
${nav}
${reportForm(g, act)}
${footerNote(g)}
</div>`;
  return layout(tpl, {
    title: `${act.cite}: toate modificările${page > 1 ? `, pagina ${page}` : ''} | destrajă.ro`,
    description: `Lista legăturilor ${act.cite} din Portalul Legislativ, cu cele confirmate separat de cele neconfirmate.`,
    canonical: actUrl(canonicalAct(g, act), `/modificari${page > 1 ? `?pagina=${page}` : ''}`),
    robots: robotsFor(act),
    image: ogImage(g, act),
    main,
  });
}

/** Actele incluse într-o formă, cele mai noi întâi; cu dată doar când o știm. */
function includedActs(g, form) {
  const inc = g.includes(form.form_id).map((i) => ({ ...i, on: g.byId(i.amending_id)?.mo_date || '' })).sort((a, b) => b.on.localeCompare(a.on));
  if (!inc.length) return html`<p class="mt-3 ${C.muted}">${form.integrated === 'absent' ? 'Pagina formei nu numește actele pe care le include.' : 'Nu știm ce acte include această formă.'}</p>`;
  return html`<details class="mt-4 text-sm"><summary class="cursor-pointer font-semibold text-ink">Actele incluse în această formă, după Portalul Legislativ (${inc.length})</summary>
<ul class="mt-2 space-y-1 text-body">${inc.map((i) => html`<li>${refLink(g, i.amending_id, i.amending_cite)}${i.on ? `, din ${dateRo(i.on)}` : ''}${i.effective?.length ? ` · în vigoare de la ${i.effective.map(dateRo).join(', ')}` : ''}</li>`)}</ul></details>`;
}

/** /<slug>/forma/<data> și /forma/v<id>: o formă consolidată a portalului; niciodată indexată. null: pagina nu există. */
export function formPage(tpl, g, act, form, { asked = null, sub, page = 1, today = todayRo() }) {
  const versions = g.versions(act.id);
  const cur = g.currentText(act, today);
  const isCurrent = cur?.form?.form_id === form.form_id;
  const cut = !isCurrent && form.doc && !g.isWholeForm(act, form);
  const view = form.doc ? readingView(g, act, { hash: form.doc, page, where: AT(act, sub), date: form.valid_from }) : html`<p class="mt-3 text-muted">Textul acestei forme nu e preluat încă de pe Portalul Legislativ.</p>`;
  if (!view) return null;
  const main = html`<div class="${C.container}">
${breadcrumb([['Acte', BASE], [act.cite, actPath(act)], [`Forma din ${dateRo(form.valid_from)}`, null]])}
${actHeader(g, act, { today })}
<section aria-labelledby="text" class="mt-10"><h2 id="text" class="${C.h2}">Forma din ${dateRo(form.valid_from)}</h2>
<p class="mt-3 ${C.muted}">Formă consolidată informativă a Portalului Legislativ.</p>
${asked && asked !== form.valid_from ? html`<p class="mt-3 text-[15px] text-body">La ${dateRo(asked)} se aplica forma datată ${dateRo(form.valid_from)}${act.in_force_from && asked < act.in_force_from ? '; actul nu intrase încă în vigoare la această dată' : ''}.</p>` : ''}
${isCurrent
      ? formNotes(g, act, form)
      : form.valid_from > today
        ? amber(html`Forma se aplică abia de la ${dateRo(form.valid_from)}. <a href="${actPath(act)}">Vezi textul de azi</a>.`)
        : cur?.partial && form.valid_from >= cur.partial.valid_from
          ? ''
          : amber(html`E o formă mai veche. <a href="${actPath(act)}">Vezi textul de azi</a>.`)}
${cut ? amber(html`Copia noastră nu are textul întreg al acestei forme: <a href="${portalUrl(form.form_id)}" rel="noopener">deschide-o pe Portalul Legislativ</a>. Pe <a href="${actPath(act)}">pagina actului</a> e ${cur?.form ? `forma din ${dateRo(cur.since)}, ultima întreagă` : 'textul publicat'}.`) : ''}
<form method="get" action="${actPath(act, '/forma')}" class="mt-5 flex flex-wrap items-end gap-3 text-sm print:hidden">
  <label class="flex flex-col gap-1"><span class="text-muted">Altă dată</span><input type="date" name="la" class="h-10 rounded-lg border border-line-strong bg-surface px-3 text-ink" value="${asked || form.valid_from || ''}"></label>
  <button class="h-10 rounded-lg border border-line-strong bg-surface px-4 font-semibold text-ink hover:bg-sunken" type="submit">Arată</button>
</form>
<details class="mt-4 text-sm print:hidden"><summary class="cursor-pointer font-semibold text-ink">Toate formele (${versions.length})</summary>
<ol class="mt-2 space-y-1">${versions.map((v) => html`<li>${v.form_id === form.form_id ? html`<strong>${dateRo(v.valid_from)}</strong>` : html`<a class="${C.quiet}" href="${actPath(act, `/forma/v${v.form_id}`)}">${dateRo(v.valid_from)}</a>`}${v.doc ? '' : ' (textul nu e preluat încă)'}</li>`)}</ol></details>
${includedActs(g, form)}
${view}
</section>
${footerNote(g)}
${form.doc ? articlesScript(g, act, { panels: isCurrent, ask: actPath(act, sub) }) : ''}
</div>`;
  return layout(tpl, {
    title: `${act.cite}, forma din ${dateRo(form.valid_from)}${page > 1 ? `, pagina ${page}` : ''} | destrajă.ro`,
    description: `Forma consolidată informativă a Portalului Legislativ pentru ${act.cite}, datată ${dateRo(form.valid_from)}.`,
    canonical: actUrl(act, `/forma/${form.valid_from}${page > 1 ? `?pagina=${page}` : ''}`),
    robots: 'noindex, follow',
    image: ogImage(g, act),
    main,
  });
}

// ---------------------------------------------------------------- landing, căutare, erori

const smallChip = ({ tone, text, title }) => html`<span class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${C.chip[tone]}"${title ? html` title="${title}"` : ''}>${text}</span>`;
const listRow = (a, name, chip, sub) =>
  html`<li class="border-b border-line py-3 last:border-0"><span class="flex flex-wrap items-center gap-x-2 gap-y-1"><a class="${C.quiet} text-[15px]" href="${actPath(a)}">${name}</a>${chip ? smallChip(chip) : ''}</span>${sub ? html`<span class="mt-0.5 block text-sm text-muted">${richText(shorten(sub, 140))}</span>` : ''}</li>`;

/** Un act într-o listă: citarea, starea doar când o știm, titlul și un rând mic (`extra`). */
function actListItem(g, a, extra = null) {
  if (a.kind === 'cod' && a.code_name) return codeRow(g, a).html;
  const st = STATUS[g.statusShown(a)];
  return html`<li class="border-b border-line py-3 last:border-0"><a class="${C.quiet} text-[15px]" href="${actPath(a)}">${a.cite}</a>${st ? html` ${smallChip({ tone: st.tone, text: agree(a, st.label, st.labelF || st.label).toLowerCase() })}` : ''}${a.title ? html` <span class="text-[15px] text-body">${richText(shorten(a.title, 140))}</span>` : ''}${extra ? html`<span class="block text-sm text-muted">${extra}</span>` : ''}</li>`;
}

// ---------------------------------------------------------------- codurile de pe pagina de start

// Titlul care e chiar citarea actului de adoptare („Legea nr. 286/2009”, „Ordonanța nr. 29/1997 privind Codul aerian”).
const CITE_TITLE = /^(Legea|Ordonanța|Ordonanţa|Decretul|Decret-lege|Hotărârea|Decizia)\b/;
// Edițiile aceluiași cod se recunosc după nume doar la codurile țării (Parlamentul, Guvernul, Marea Adunare Națională):
// „Codul de etică” sau „Codul de reglementare” sunt nume comune pentru coduri diferite ale unor instituții diferite.
const NATIONAL_ISSUERS = ['parlamentul', 'guvernul', 'man', 'man-2'];
const newestCodes = new WeakMap();
/** Ediția cea mai nouă a unui cod al țării, după nume, dacă e mai nouă decât el (Codul silvic din 2008 → { slug, year: 2024 }). */
function newerEdition(g, a) {
  if (a.kind !== 'cod' || !a.code_name || a.year == null || !NATIONAL_ISSUERS.includes(a.issuer_key)) return null;
  if (!newestCodes.has(g)) {
    const sql = `SELECT code_name, slug, max(year) AS year FROM acts WHERE kind = 'cod' AND has_text = 1 AND code_name IS NOT NULL AND issuer_key IN (${NATIONAL_ISSUERS.map(() => '?').join(',')}) GROUP BY code_name`;
    newestCodes.set(g, new Map(g.db.prepare(sql).all(...NATIONAL_ISSUERS).map((r) => [r.code_name, r])));
  }
  const n = newestCodes.get(g).get(a.code_name);
  return n?.year > a.year ? n : null;
}

/**
 * Un cod în listă: numele cu anul („Codul penal (2009)”), o etichetă de stare doar când o știm (în vigoare, abrogat în
 * <an>, sau ediție veche când există una mai nouă cu același nume; „necunoscut” rămâne fără etichetă), iar dedesubt
 * actul de adoptare, când îl avem.
 */
export function codeRow(g, a) {
  const newer = newerEdition(g, a);
  const status = g.statusShown(a);
  const repealed = status === 'abrogat';
  const by = repealed ? g.byId(a.status_by)?.cite : null;
  const chip = status === 'in_vigoare'
    ? { tone: 'green', text: 'în vigoare' }
    : repealed
      ? { tone: 'red', text: `abrogat${a.status_from ? ` în ${a.status_from.slice(0, 4)}` : ''}`, title: by ? `Abrogat de ${by}` : null }
      : newer
        ? { tone: 'muted', text: 'ediție mai veche', title: `Există și ediția din ${newer.year}` }
        : null;
  const enact = a.title && CITE_TITLE.test(a.title) ? a.title : a.code_of ? g.byId(a.code_of)?.cite || null : null;
  const issued = [(a.issuers || []).join(', '), a.act_date ? dateRo(a.act_date) : null].filter(Boolean).join(', ');
  const sub = enact || (a.title && a.title !== a.code_name ? a.title : null) || moLine(a) || issued || null;
  const name = a.code_name ? `${a.code_name}${a.year ? ` (${a.year})` : ''}` : a.cite;
  return { historic: repealed || !!newer, name, year: a.year || 0, html: listRow(a, name, chip, sub) };
}

/** Constituția și codurile actuale (alfabetic, cu cele cunoscute sub alt nume: „codul rutier”), apoi cele istorice. */
function codesSection(g) {
  const rows = g.listIds('codes').map((id) => codeRow(g, g.byId(id)));
  for (const { alias, act_id } of g.q.popularCodes.all()) {
    const a = g.byId(act_id);
    const name = capFirst(alias.replace(/-/g, ' '));
    rows.push({ historic: false, name, html: listRow(a, name, g.statusShown(a) === 'in_vigoare' ? { tone: 'green', text: 'în vigoare' } : null, `${a.cite}${a.title ? ` ${a.title}` : ''}`) });
  }
  const current = rows.filter((r) => !r.historic).sort((x, y) => x.name.localeCompare(y.name, 'ro'));
  const old = rows.filter((r) => r.historic).sort((x, y) => y.year - x.year || x.name.localeCompare(y.name, 'ro'));
  const constitution = g.bySlug('constitutia-romaniei');
  return html`<section><h2 class="${C.h2}">${constitution ? 'Constituția și codurile' : 'Coduri'}</h2><ul class="mt-4">${constitution ? actListItem(g, constitution) : ''}${current.map((r) => r.html)}</ul>${old.length ? html`<h3 class="mt-8 text-base font-semibold text-ink">Coduri istorice</h3><ul class="mt-2">${old.map((r) => r.html)}</ul>` : ''}</section>`;
}

export function landingPage(tpl, g) {
  const amended = g.listIds('mostAmended', 12).map((id) => g.byId(id));
  const recent = g.listIds('recent', 12).map((id) => g.byId(id));
  const main = html`<div class="${C.container}">
${breadcrumb([['Acte', null]])}
<header class="mt-6 max-w-3xl">
  <h1 class="font-display text-[clamp(2.2rem,4.5vw,3.4rem)] font-normal leading-[1.05] text-ink">Actele din Monitorul Oficial</h1>
  <p class="mt-4 text-lg leading-8 text-body">Legi, ordonanțe, hotărâri și decizii ale Curții Constituționale, cu textul la zi și modificările lor, după Portalul Legislativ.</p>
</header>
<div class="mt-8 max-w-3xl">${searchFormSimple('')}</div>
<div class="mt-12 grid gap-10 lg:grid-cols-3">
  ${codesSection(g)}
  ${g.hasConfidence ? html`<section><h2 class="${C.h2}">Cele mai modificate</h2><ul class="mt-4">${amended.map((a) => [a, g.confirmedStats(a.id)]).filter(([, st]) => st.changes).map(([a, st]) => actListItem(g, a, `${countWord(st.changes, 'modificare confirmată', 'modificări confirmate')}`))}</ul></section>` : ''}
  <section><h2 class="${C.h2}">Publicate recent</h2><ul class="mt-4">${recent.map((a) => actListItem(g, a, a.mo_date ? dateRo(a.mo_date) : null))}</ul></section>
</div>
${footerNote(g)}
</div>`;
  return layout(tpl, {
    title: 'Actele din Monitorul Oficial: legi, ordonanțe, hotărâri | destrajă.ro',
    description: 'Caută o lege, o ordonanță sau o hotărâre după număr sau titlu și vezi textul la zi și cine a modificat-o, după Portalul Legislativ.',
    canonical: ORIGIN,
    robots: LAUNCHED ? 'index, follow' : 'noindex, follow',
    ogType: 'website',
    image: ogImage(g),
    main,
  });
}

function searchFormSimple(q, all = false) {
  return html`<form action="${BASE}/cauta" method="get" role="search">
  <label for="q" class="mb-2 block text-sm font-semibold text-ink">Caută după număr sau titlu</label>
  <div class="flex flex-col gap-3 sm:flex-row">
    <input id="q" name="q" type="search" value="${q}" maxlength="200" placeholder="OUG 34/2024, Legea 198/2023, codul fiscal" class="${C.input}">
    <button type="submit" class="${C.btn}">Caută</button>
  </div>
  <label class="mt-3 inline-flex items-center gap-2 text-sm text-muted"><input type="checkbox" name="toate" value="1"${all ? raw(' checked') : ''}> Arată și actele minore (rectificări, acte adiționale, Partea a V-a)</label>
</form>`;
}

export function searchPage(tpl, g, q, result, all) {
  const r = result;
  const main = html`<div class="${C.container}">
${breadcrumb([['Acte', BASE], ['Căutare', null]])}
<h1 class="font-display mt-6 text-4xl font-normal text-ink">Caută un act</h1>
<div class="mt-6 max-w-3xl">${searchFormSimple(q, all)}</div>
${q ? html`<section class="mt-8 max-w-3xl" aria-live="polite">
  ${r.error ? html`<p class="text-body">${r.error}</p>` : r.results.length ? html`<p class="${C.muted}">${r.citation ? 'Am recunoscut o citare. ' : ''}${countWord(r.results.length, 'rezultat', 'rezultate')}${r.more ? ' (primele)' : ''}.</p>
  <ul class="mt-3">${r.results.map((x) => actListItem(g, g.bySlug(x.act_id), [otherNumbers(x), x.mo?.date ? dateRo(x.mo.date) : null, x.match === 'exact' ? 'potrivire exactă' : null].filter(Boolean).join(' · ') || null))}</ul>` : html`<p class="text-body">Nu am găsit niciun act pentru „${q}”. Încearcă numărul și anul („OUG 34/2024”) sau câteva cuvinte din titlu.</p>`}
</section>` : ''}
${footerNote(g)}
</div>`;
  return layout(tpl, {
    title: q ? `„${shorten(q, 60)}”: căutare în acte | destrajă.ro` : 'Caută un act | destrajă.ro',
    description: 'Căutare după număr și titlu în actele din Monitorul Oficial.',
    canonical: `${ORIGIN}/cauta`,
    robots: 'noindex, follow',
    ogType: 'website',
    main,
  });
}

/**
 * Articolul cerut (sau de pe o adresă veche) nu e în text: ce spunem. `found`: ce a găsit findUnit. Poate fi scris în alt
 * articol, citat din legea pe care actul o modifică; în ordonanța pe care legea o aprobă; sau lipit de altul de convertor.
 */
export function articleMissing(g, act, asked, found, back) {
  const { id, elsewhere = [], oversized = [] } = found;
  const label = id && /^(?:art|anexa)(?:-|$)/.test(id) ? labelFromId(id.split('/')[0]) : null;
  const name = label ? label[0].toLowerCase() + label.slice(1) : `„${shorten(asked, 40)}”`;
  const what = richText(name);
  const have = plural(act) ? 'au' : 'are';
  if (elsewhere.length) {
    // `partea-6` (Titlul VI din Legea nr. 99/1999) e text al legii, cu articolele numerotate din nou: nu „din alt text”.
    const parts = elsewhere.filter((x) => /^partea-\d+$/.test(x.unit));
    const places = (parts.length ? parts : elsewhere).slice(0, 5).map((x, i) => html`${i ? ', ' : ''}<a href="${x.href}">${richText(x.label)}</a>`);
    if (parts.length) return html`${act.cite} ${have} ${what} doar în ${places}, unde articolele se numerotează din nou de la 1.`;
    return html`${act.cite} nu ${have} un ${richText(name.replace('articolul', 'articol'))} al ${agree(act, 'lui', 'ei')}. Un articol cu acest număr, din alt text, e scris în: ${places}.`;
  }
  const ord = g.statusView(act)?.follows;
  const cur = ord?.text_policy === 'show' ? g.currentText(ord, todayRo()) : null;
  const there = cur && findUnit(g, cur.doc, CURRENT(ord), asked).href;
  if (there) return html`${act.cite} nu ${have} ${what}. Îl are ${shortCite(ord)}, pe care ${act.kind === 'lege' ? 'legea' : 'actul'} ${feminine(ord) ? 'o' : 'îl'} aprobă: <a href="${there}">deschide-l acolo</a>.`;
  const near = oversized[0];
  return near
    ? html`Nu găsim separat ${what}. În copia noastră, unele articole sunt lipite unul de altul: caută-l în <a href="${back}${unitHref(near.id)}">${near.label}</a>.`
    : html`Textul de aici nu are ${what}. Poate are alt număr sau e într-o altă formă; vezi cuprinsul din <a href="${back}">pagina actului</a>.`;
}

/** O pagină cu un mesaj (404, 503); `text` poate fi html, cu legături. */
export function messagePage(tpl, g, { status, title, text }) {
  const main = html`<div class="${C.container}">
${breadcrumb([['Acte', BASE], [title, null]])}
<div class="mt-10 max-w-2xl">
  <p class="text-sm font-semibold tabular-nums text-muted">${status}</p>
  <h1 class="font-display mt-2 text-4xl font-normal text-ink">${title}</h1>
  <p class="mt-4 text-lg leading-8 text-body [&_a]:text-link [&_a]:underline [&_a]:underline-offset-4">${text}</p>
  <div class="mt-8">${searchFormSimple('')}</div>
</div>
${g ? footerNote(g) : ''}
</div>`;
  return layout(tpl, { title: `${title} | destrajă.ro`, description: String(text).replace(/<[^>]+>/g, ''), robots: 'noindex, follow', main, ogType: 'website' });
}

export function shorten(s, n) {
  if (!s) return '';
  s = String(s);
  return s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`;
}
