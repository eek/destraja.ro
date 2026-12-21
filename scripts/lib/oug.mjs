// Ordonanțele de urgență ale Guvernului (OUG): funcții pure pentru scripts/straja-oug.mjs (detectare, catalog, texte),
// pentru straja-council.mjs (--oug) și pentru site (src/lib/ordonante.ts). Tot ce vine de pe portaluri e conținut nesigur:
// îl citim doar ca date, cu regex.
//
// Surse (verificate pe 5 decembrie 2026):
// - legislatie.just.ro (Portalul Legislativ, Ministerul Justiției): fără robots.txt, termenii permit reutilizarea
//   textelor. Lista ordonanțelor publicate într-un interval: GET /Public/RezultateCautare?tipdoc=18&publicatnume=1&… (18 =
//   ORDONANȚĂ DE URGENȚĂ, 1 = Monitorul Oficial). Textul așa cum a fost publicat: DetaliiDocument/<id>?isFormaDeBaza=True.
// - monitoruloficial.ro: doar prima pagină (robots.txt o permite; listele zilelor stau sub /ramo_customs/, interzis),
//   cu ultimele 12 acte din Partea I. Arată numărul ordonanței înainte ca portalul să o indexeze.
// - gov.ro: notele de fundamentare (/ro/guvernul/procesul-legislativ/note-de-fundamentare), cu textul în pagină.

/** Câte ordonanțe vechi analizează rularea zilnică pe zi, de la cele mai noi spre cele mai vechi. */
export const BACKFILL_PER_DAY = 5;

export const ougSlug = (n, year) => `oug-${n}-${year}`;
/** „oug-49-2026” → { n: 49, year: 2026 }; null pentru altceva. */
export function parseOugSlug(slug) {
  const m = /^oug-(\d{1,4})-(\d{4})$/.exec(String(slug ?? ''));
  return m ? { n: Number(m[1]), year: Number(m[2]) } : null;
}
export const isOugSlug = (slug) => parseOugSlug(slug) !== null;
/** „OUG nr. 49/2026”: cum o numim în prompt și în jurnal. */
export const ougId = (n, year) => `OUG nr. ${n}/${year}`;
/** Ordinea listei: cea mai nouă întâi (data actului, apoi numărul). */
export const newestFirst = (a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.year - a.year || b.n - a.n;

const MONTHS = { ianuarie: 1, februarie: 2, martie: 3, aprilie: 4, mai: 5, iunie: 6, iulie: 7, august: 8, septembrie: 9, octombrie: 10, noiembrie: 11, decembrie: 12 };

/** „26 noiembrie 2026” (și „04 decembrie 2026”, „4 Decembrie 2026”) → „2026-11-26”; null altfel. */
export function roDate(s) {
  const m = String(s ?? '').toLowerCase().match(/(\d{1,2})\s+([a-zăâîșşțţ]+)\s+(\d{4})/);
  if (!m || !MONTHS[m[2]]) return null;
  return `${m[3]}-${String(MONTHS[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

/** Diacriticele cu sedilă (ş ţ) devin cu virgulă (ș ț). */
export const commaBelow = (s) => String(s ?? '').replace(/ş/g, 'ș').replace(/Ş/g, 'Ș').replace(/ţ/g, 'ț').replace(/Ţ/g, 'Ț');

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  icirc: 'î', Icirc: 'Î', acirc: 'â', Acirc: 'Â', abreve: 'ă', Abreve: 'Ă', atilde: 'ã', Atilde: 'Ã', scedil: 'ș', Scedil: 'Ș', tcedil: 'ț', Tcedil: 'Ț',
  bdquo: '„', rdquo: '”', ldquo: '“', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘', ndash: '–', mdash: '—', hellip: '…', deg: '°', middot: '·', shy: '',
};
export function decodeEntities(s) {
  return String(s ?? '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return ENTITIES[e] ?? ENTITIES[e.toLowerCase()] ?? m;
  });
}
/** Textul unui fragment HTML, pe un rând. */
export const inline = (h) => commaBelow(decodeEntities(String(h ?? '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim());

// ─── Portalul Legislativ: lista ordonanțelor ────────────────────────────────────────────────────────────────────

/** Adresa listei ordonanțelor publicate între două zile (ISO), 50 pe pagină (rezultatePerPagina=5) sau 10 (=1). */
export function portalListUrl(from, to, page = 1, perPageCode = 5) {
  const d = (iso) => iso.replaceAll('-', '/');
  return `https://legislatie.just.ro/Public/RezultateCautare?page=${page}&rezultatePerPagina=${perPageCode}&tipdoc=18&publicatnume=1&publicatinceputtext=${d(from)}&publicatsfarsittext=${d(to)}`;
}

/**
 * O pagină de rezultate: câte sunt în total și ordonanțele de pe ea. Republicările („ORD DE URGENTA (R)”) și orice alt tip
 * decât ordonanța de urgență se lasă deoparte: o republicare are același număr ca ordonanța, dar alt Monitor.
 * @returns {{ total: number|null, items: object[], skipped: number }}
 */
export function parsePortalList(html) {
  const total = Number(String(html).match(/(\d+)\s+document\(e\)\s+găsit\(e\)/)?.[1] ?? NaN);
  const items = [];
  let skipped = 0;
  for (let c of String(html).split('<div class="search_result_item">').slice(1)) {
    c = c.split('<hr />')[0];
    const portalId = Number(c.match(/\/Public\/DetaliiDocument\/(\d+)/)?.[1]);
    const head = inline(c.match(/<a href="\/Public\/DetaliiDocument\/\d+">([\s\S]*?)<\/a>/)?.[1] ?? '');
    // „5. ORD DE URGENTA 48 26/11/2026”; republicările: „ORD DE URGENTA (R) 26 09/06/1997”.
    const hm = head.match(/^\d+\.\s+(.+?)\s+(?:\((\w+)\)\s+)?(\d+)?\s*(\d{2}\/\d{2}\/\d{4})?$/);
    const den = inline(c.match(/<span class="S_DEN">([\s\S]*?)<\/span>/)?.[1] ?? '');
    const title = inline(c.match(/<span class="S_PAR"[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? '');
    const pub = inline(c.match(/<span class="S_PUB_BDY">([\s\S]*?)<\/span>/)?.[1] ?? '');
    const inForce = c.match(/Data intrarii in vigoare:\s*([^<]+)/)?.[1]?.trim();
    const type = hm?.[1]?.trim() ?? '';
    const dm = den.match(/nr\.\s*([0-9.]+)\s+din\s+(\d{1,2}\s+\S+\s+\d{4})/i);
    const n = dm ? Number(dm[1].replace(/\./g, '')) : Number(hm?.[3]);
    const date = dm ? roDate(dm[2]) : hm?.[4] ? hm[4].split('/').reverse().join('-') : null;
    if (!/^(?:ORD(?:ONANTA)? DE URGENTA|OUG)$/i.test(type) || hm?.[2] || !Number.isFinite(portalId) || !n || !date) {
      skipped++;
      continue;
    }
    items.push({
      slug: ougSlug(n, Number(date.slice(0, 4))),
      n,
      year: Number(date.slice(0, 4)),
      date,
      title,
      mo: parsePublication(pub),
      inForce: inForce ? roDate(inForce) : null,
      portalId,
    });
  }
  return { total: Number.isFinite(total) ? total : null, items, skipped };
}

/** „Monitorul Oficial nr. 955 bis din 17 noiembrie 2026” → { number, bis, date }; null altfel. */
export function parsePublication(s) {
  const m = String(s ?? '').match(/Monitorul Oficial(?: al României)?(?:,? Partea I)?\s+nr\.\s*(\d+)\s*(bis)?\s+din\s+(\d{1,2}\s+\S+\s+\d{4})/i);
  if (!m) return null;
  return { number: Number(m[1]), bis: Boolean(m[2]), date: roDate(m[3]) };
}

// ─── Portalul Legislativ: textul ordonanței ────────────────────────────────────────────────────────────────────

/** Adresa textului așa cum a fost publicat (fără parametru, portalul arată ultima formă consolidată). */
export const portalTextUrl = (portalId) => `https://legislatie.just.ro/Public/DetaliiDocument/${portalId}?isFormaDeBaza=True`;
export const portalPageUrl = (portalId) => `https://legislatie.just.ro/Public/DetaliiDocument/${portalId}`;

/**
 * Pagina unui act (DetaliiDocument/<id>?isFormaDeBaza=True) → textul lui, rând cu rând. Elementele ascunse ale paginii
 * (rezumatele „…” ale punctelor strânse, butoanele „+” de desfacere, display:none) nu intră în text.
 * @returns {{ ok: boolean, reason?: string, denomination?: string, title?: string, publication?: string, text?: string }}
 */
export function parseActPage(html) {
  const src = String(html ?? '');
  const start = src.indexOf('<div id="div_Formaconsolidata"');
  if (start < 0) return { ok: false, reason: /<title>[^<]*Error/i.test(src) ? 'pagină de eroare' : 'pagina nu are textul actului' };
  let end = src.indexOf('<div id="div_Formadebaza"', start);
  if (end < 0) end = src.indexOf('<!-- end document_info', start);
  if (end < 0) end = start + 4_000_000;
  const content = src.slice(start, end).replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, ' ');
  const visible = dropHidden(content);
  const pick = (cls) => {
    const m = visible.match(new RegExp(`<span class="${cls}"[^>]*>([\\s\\S]*?)</span>`));
    return m ? inline(m[1]) : null;
  };
  // Portalul încheie textul cu o linie de liniuțe.
  const text = htmlToText(visible).replace(/\n-{3,}$/, '');
  const denomination = pick('S_DEN');
  if (!denomination && text.length < 50) return { ok: false, reason: 'pagina are textul gol' };
  return { ok: true, denomination, title: pick('S_HDR'), publication: pick('S_PUB_BDY'), text };
}

/** Scoate elementele ascunse: span-urile cu display:none, *_SHORT și TAG_COLLAPSED, cu tot ce e în ele. */
function dropHidden(html) {
  const out = [];
  const stack = [];
  let hidden = 0;
  const re = /<!--[\s\S]*?-->|<(\/?)span\b([^>]*)>|<[^>]*>|[^<]+|</gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const tok = m[0];
    if (tok.startsWith('<!--')) continue;
    if (/^<\/?span\b/i.test(tok)) {
      if (m[1] !== '/') {
        const attrs = m[2] ?? '';
        const cls = /class="([^"]*)"/.exec(attrs)?.[1] ?? '';
        const hide = /display:\s*none/i.test(attrs) || cls.endsWith('_SHORT') || cls === 'TAG_COLLAPSED';
        stack.push(hide);
        if (hide) hidden++;
        if (!hidden) out.push(tok);
      } else {
        const wasHidden = stack.pop();
        if (!hidden) out.push(tok);
        if (wasHidden) hidden--;
      }
      continue;
    }
    if (!hidden) out.push(tok);
  }
  return out.join('');
}

/** Textul unei pagini de act: un rând pe element de bloc, fără spații în plus. */
export function htmlToText(h) {
  const marked = String(h)
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|table)>/gi, '\n')
    .replace(/<span class="S_(ART|PAR|ALN|LIT|PCT|SMN_PAR|SMN|PUB|EMT|CAP|SEC|TTL|ANX|NTA|CIT)\b/g, '\n$&');
  let t = commaBelow(decodeEntities(marked.replace(/<[^>]+>/g, ' ')));
  t = t.replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n');
  // Spațiul pe care portalul îl lasă înaintea virgulei, după trimiteri („Legea nr. 90/2012 ,”).
  t = t.replace(/ +([,;.)])/g, '$1');
  return t.trim();
}

/**
 * Textul din word/document.xml al unui .docx: un rând pe paragraf. Etichetele dispar fără spațiu în locul lor: Word
 * taie cuvintele în bucăți („act” + „ului”), care trebuie lipite la loc.
 */
export function docxXmlText(xml) {
  const flat = String(xml ?? '')
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<\/w:p>|<w:br\/>/g, '\n')
    .replace(/<[^>]+>/g, '');
  return commaBelow(decodeEntities(flat))
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

// ─── monitoruloficial.ro: ultimele acte din Partea I ───────────────────────────────────────────────────────────

/**
 * Caseta „Cele mai recente acte publicate în Monitorul Oficial, Partea I” de pe prima pagină → actele din ea și, separat,
 * ordonanțele de urgență (numărul, data, titlul, Monitorul).
 */
export function parseMoHome(html) {
  const box = String(html ?? '').split('<div class="ramo-carousel-wrapper"')[1]?.split('</section>')[0] ?? '';
  const acts = box
    .split('<div class="swiper-slide">')
    .slice(1)
    .map((s) => {
      const mo = s.match(/M\. Of\. nr\.\s*<strong>(\d+)(?:\s*(bis))?<\/strong>\s*din\s*<strong>([^<]+)<\/strong>/i);
      const nr = s.match(/<p class="pnr">\s*Nr\.\s*([^<]*)<br>\s*([^<]+)<\/p>/i);
      const title = inline(s.match(/<p style="text-align:justify;">([\s\S]*?)<\/p>/)?.[1] ?? '');
      return {
        moNumber: mo ? Number(mo[1]) : null,
        bis: Boolean(mo?.[2]),
        moDate: mo ? roDate(mo[3]) : null,
        issuer: inline(s.match(/<p class="pemt">([\s\S]*?)<\/p>/)?.[1] ?? ''),
        title,
        number: nr ? inline(nr[1]) || null : null,
        actDate: nr ? roDate(nr[2]) : null,
      };
    });
  const ougs = acts
    .filter((a) => /^Ordonan[țţ][aă] de urgen[țţ][aă](?=\s|$)/i.test(a.title) && /^Guvernul/i.test(a.issuer) && /^\d+$/.test(a.number ?? '') && a.actDate)
    .map((a) => ({
      slug: ougSlug(Number(a.number), Number(a.actDate.slice(0, 4))),
      n: Number(a.number),
      year: Number(a.actDate.slice(0, 4)),
      date: a.actDate,
      title: a.title.replace(/^Ordonan[țţ][aă] de urgen[țţ][aă]\s+/i, ''),
      mo: a.moNumber ? { number: a.moNumber, bis: a.bis, date: a.moDate } : null,
    }));
  return { acts, ougs, top: Math.max(0, ...acts.map((a) => a.moNumber ?? 0)) || null };
}

// ─── gov.ro: notele de fundamentare ─────────────────────────────────────────────────────────────────────────────

export const GOV_NF_LIST = 'https://gov.ro/ro/guvernul/procesul-legislativ/note-de-fundamentare';

/** Lista notelor de fundamentare → cele ale ordonanțelor de urgență: numărul, anul, data și pagina. */
export function parseGovNfList(html) {
  const seen = new Map();
  for (const m of String(html ?? '').matchAll(/href=['"](https:\/\/gov\.ro\/ro\/guvernul\/procesul-legislativ\/note-de-fundamentare\/[^'"]+)['"][^>]*>\s*Nota de Fundamentare\s*-\s*OUG\s+nr\.\s*(\d+)\s*\/\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/gi)) {
    const [, url, n, d, mo, y] = m;
    const slug = ougSlug(Number(n), Number(y));
    if (!seen.has(slug)) seen.set(slug, { slug, n: Number(n), year: Number(y), date: `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`, url: url.replace(/&amp;/g, '&') });
  }
  return [...seen.values()];
}

/**
 * Pagina unei note de fundamentare → textul notei din pagină (blocul „descriereDet”: de obicei secțiunile 1 și 2, adică
 * titlul, motivul emiterii și schimbările preconizate; nota întreagă e în documentul atașat) și adresa documentului.
 * Null dacă pagina nu are notă.
 */
export function parseGovNfPage(html) {
  const src = String(html ?? '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ');
  const doc = src.match(/href=['"](https:\/\/gov\.ro\/fisiere\/subpagini_fisiere\/[^'"]+\.(?:docx?|pdf))['"]/i)?.[1] ?? null;
  const at = src.indexOf('<div class="descriereDet">');
  if (at < 0) return null;
  const body = src.slice(at, src.indexOf('</div>', at));
  const text = htmlToText(body);
  return /NOT[AĂ] DE FUNDAMENTARE/i.test(text.slice(0, 200)) && text.length > 200 ? { text, doc } : null;
}

// ─── Legile de aprobare ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * Un titlu fără diacritice, cu litere mici și fără entități HTML, ca să-l potrivim oricum ar fi scris: Senatul scrie
 * „Ordonanţei de urgenţã” (ţ cu sedilă, ã în loc de ă) și uneori „urgenţ&atilde;”, Camera „Ordonanţei de urgenţă”.
 */
export const foldRo = (s) =>
  decodeEntities(String(s ?? '').replace(/&amp;/gi, '&'))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');

/**
 * Titlul unui proiect de lege care aprobă sau respinge ordonanțe de urgență → lista lor ([] dacă nu e lege de aprobare).
 * „…pentru aprobarea Ordonanței de urgență a Guvernului nr.93/2025 privind…”; „…privind respingerea Ordonanței de urgență…”;
 * în listele vechi ale Senatului și „Ordonanţei de urgenţă 6/1998” (fără „a Guvernului nr.”) sau „nr. 89//2010”.
 */
export function approvedOugs(title) {
  const t = foldRo(title);
  const out = [];
  for (const m of t.matchAll(/\b(aprobarea|respingerea)\s+ordonantei\s+de\s+urgenta\s+(?:a\s+guvernului\s+)?(?:nr\.?\s*)?(\d+)\s*\/+\s*(\d{4})/g)) {
    const slug = ougSlug(Number(m[2]), Number(m[3]));
    if (!out.some((x) => x.slug === slug)) out.push({ slug, kind: m[1] === 'aprobarea' ? 'aprobare' : 'respingere' });
  }
  return out;
}

// ─── Biblioteca actelor: lista întreagă și ordonanțele respinse ─────────────────────────────────────────────────

/** Titlul din bibliotecă, dacă e titlu: la câteva zeci de acte vechi, câmpul are începutul preambulului („În baza…”). */
function libraryTitle(title) {
  const t = String(title ?? '')
    .replace(/^\([^)]*\)\s*/, '')
    .replace(/^ORDONAN[TȚ][AĂ]\b[\s\S]*?\s(?=(?:privind|pentru|cu privire)\s)/i, '');
  return /^(?:pentru|privind|cu privire|referitoare|prin)\s/i.test(t) ? t : '';
}

/**
 * Rândul unei ordonanțe din exportul bibliotecii (lib/acte-export.mjs). Monitorul Oficial intră doar dacă e din cel mult
 * 60 de zile de după adoptare: la 85 de ordonanțe exportul are Monitorul altui act sau al unei republicări (OUG nr. 8/2013,
 * cu un Monitor din 2015). `acte` e slug-ul din bibliotecă, când nu e cel obișnuit („oug-7-2024-278935”).
 */
export function libraryOug(act) {
  const n = Number(String(act.number).replace(/\./g, ''));
  const year = act.year;
  const slug = ougSlug(n, year);
  const days = act.mo?.date ? (Date.parse(act.mo.date) - Date.parse(act.act_date)) / 864e5 : NaN;
  return {
    slug,
    n,
    year,
    date: act.act_date,
    title: libraryTitle(act.title),
    mo: act.mo?.number && days >= 0 && days <= 60 ? { number: act.mo.number, bis: Boolean(act.mo.bis), date: act.mo.date } : null,
    inForce: act.in_force_from ?? null,
    portalId: act.portal_ids?.[0] ?? null,
    ...(act.slug !== slug && { acte: act.slug }),
  };
}

/**
 * Lista completată din bibliotecă: ordonanțele care ne lipsesc și, la cele pe care le avem, doar câmpurile goale (ce a
 * venit de la portal rămâne). Lucrează pe `items`.
 * @returns {{ added: string[], filled: number }}
 */
export function mergeLibrary(items, acts) {
  const bySlug = new Map(items.map((x) => [x.slug, x]));
  const added = [];
  let filled = 0;
  for (const act of acts) {
    const row = libraryOug(act);
    const old = bySlug.get(row.slug);
    if (!old) {
      items.push(row);
      added.push(row.slug);
      continue;
    }
    const empty = Object.keys(row).filter((k) => !old[k] && row[k]);
    for (const k of empty) old[k] = row[k];
    if (empty.length) filled++;
  }
  return { added, filled };
}

/**
 * Ordonanțele respinse de Parlament, după titlul legilor din bibliotecă („privind respingerea Ordonanței de urgență a
 * Guvernului nr. 159/2022…”) → legea care le respinge. Senatul păstrează titlul proiectului, „pentru aprobarea…”, și când
 * legea adoptată respinge ordonanța, iar starea din bibliotecă nu are respingerea (21 decembrie 2026).
 * @returns {Map<string, { slug: string, cite: string, from: string|null }>}
 */
export function rejectedOugs(laws) {
  const out = new Map();
  for (const l of laws) {
    if (!/^(?:privind |pentru )?respingerea /.test(foldRo(l.title).trim())) continue;
    // Doar prima: titlul ordonanței respinse poate numi, la rândul lui, alte ordonanțe.
    const [oug] = approvedOugs(l.title);
    if (oug?.kind === 'respingere') out.set(oug.slug, { slug: l.slug, cite: `Legea nr. ${l.number}/${l.year}`, from: l.in_force_from ?? null });
  }
  return out;
}

// ─── Actele numite într-un text ─────────────────────────────────────────────────────────────────────────────────

const ACT_KINDS = [
  [/^legea|^legii|^lege$/i, 'lege'],
  [/^ordonan[țt]ei de urgen[țt][aă]|^ordonan[țt]a de urgen[țt][aă]|^o\.?u\.?g\.?$/i, 'oug'],
  [/^ordonan[țt]ei|^ordonan[țt]a|^o\.?g\.?$/i, 'og'],
  [/^hot[aă]r[aâ]rea|^hot[aă]r[aâ]rii|^h\.?g\.?$/i, 'hg'],
  [/^decretul|^decretului|^decret-lege/i, 'decret'],
];
const ACT_RE =
  /\b(Legea|Legii|Ordonan[țt](?:a|ei) de urgen[țt][aă](?: a Guvernului)?|Ordonan[țt](?:a|ei)(?: Guvernului)?|O\.?U\.?G\.?|O\.?G\.?|Hot[aă]r[aâ]r(?:ea|ii)(?: Guvernului)?|H\.?G\.?|Decretul(?:ui)?)\s*(?:nr\.\s*)?(\d{1,3}(?:\.\d{3})+|\d{1,4})\s*\/\s*(\d{4})/gi;

/** Actul citat la începutul unui text („Legea nr. 227/2015 privind Codul fiscal”) → slug-ul din biblioteca actelor. */
export function actSlugOf(text) {
  const s = commaBelow(String(text ?? ''));
  ACT_RE.lastIndex = 0;
  const m = ACT_RE.exec(s);
  if (!m) return /cod(?:ul|ului)? fiscal/i.test(s) ? 'lege-227-2015' : null;
  const word = m[1].replace(/\s+a Guvernului$|\s+Guvernului$/i, '').trim();
  const kind = ACT_KINDS.find(([re]) => re.test(word))?.[1];
  return kind ? `${kind}-${Number(m[2].replace(/\./g, ''))}-${m[3]}` : null;
}

// ─── Schimbările fără legătură cu subiectul ─────────────────────────────────────────────────────────────────────

const MODELS = ['agy', 'claude', 'codex'];
const str = (v, max) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s && s.toLowerCase() !== 'null' ? s.slice(0, max) : null;
};
/**
 * Un text al modelului, scurtat fără să se rupă în mijlocul unei fraze: până la ultimul punct, dacă e destul de departe,
 * altfel până la ultimul cuvânt întreg, cu „…”. Citatele nu trec pe aici: ele se verifică exact cum le-a dat modelul.
 */
export function prose(v, max) {
  const s = str(v, Infinity);
  if (!s || s.length <= max) return s;
  // Sfârșit de frază: punct (sau ! ?) urmat de o literă mare ori de ghilimele, sau punct și virgulă; nu „nr.”, „art.”,
  // „alin.” și celelalte prescurtări din trimiteri („OUG nr. 12/2026”).
  const head = s.slice(0, max + 2);
  const ends = [...head.matchAll(/[.!?](?=\s+[A-ZĂÂÎȘȚ„"«])|;(?=\s)/g)]
    .map((m) => m.index)
    .filter((i) => i < max && !/\b(?:nr|art|alin|lit|pct|Of|ș\.a|etc|ex|cca)$/i.test(head.slice(0, i)));
  const stop = ends.at(-1) ?? -1;
  if (stop >= max * 0.6) return `${head.slice(0, stop)}${head[stop] === ';' ? '.' : head[stop]}`;
  return words(s, max);
}

/** Tăiat la ultimul cuvânt întreg, cu „…” (numele unui act, o trimitere: fără căutarea unui sfârșit de frază). */
export function words(v, max) {
  const s = str(v, Infinity);
  if (!s || s.length <= max) return s;
  return `${s.slice(0, max).replace(/[\s,;:(]+\S*$/, '')}…`;
}
const keyOfAct = (act) => actSlugOf(act) ?? str(act, 200)?.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');

/**
 * Răspunsul unui model la întrebarea „schimbă lucruri fără legătură cu subiectul?”, curățat: fiecare act modificat o
 * singură dată, cu citatul păstrat doar dacă apare cuvânt cu cuvânt în textul ordonanței (`verify(quote)` → citatul sau null).
 */
export function cleanUnrelated(raw, verify = () => null) {
  const items = Array.isArray(raw?.items) ? raw.items : [];
  const seen = new Set();
  const out = [];
  for (const x of items) {
    const act = words(x?.act, 400);
    const what = prose(x?.what, 500);
    if (!act || !what) continue;
    const key = keyOfAct(act);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      act,
      actSlug: actSlugOf(act),
      article: words(x?.article, 160),
      what,
      why: prose(x?.why, 400),
      inTitle: x?.inTitle === true ? true : x?.inTitle === false ? false : null,
      quote: verify(str(x?.quote, 600)),
    });
  }
  return { mainSubject: prose(raw?.mainSubject, 200), items: out.slice(0, 12) };
}

/**
 * Ce spun modelele împreună: un act modificat e „fără legătură” când îl numesc cel puțin două dintre modelele care au
 * răspuns (sau singurul, dacă a răspuns doar unul). Celelalte rămân la `mentions`, ca pagina să le poată arăta separat,
 * cu numele modelului. Textul vine de la Claude când l-a numit și el, altfel de la primul model care l-a numit.
 * @param {Record<string, any>} council  răspunsurile modelelor (status 'ok' și câmpul unrelatedChanges deja curățat)
 */
export function mergeUnrelated(council) {
  const answered = MODELS.filter((m) => council?.[m]?.status === 'ok' && council[m].unrelatedChanges);
  if (!answered.length) return null;
  const order = ['claude', 'agy', 'codex'].filter((m) => answered.includes(m));
  const byKey = new Map();
  for (const m of order) {
    for (const it of council[m].unrelatedChanges.items ?? []) {
      const e = byKey.get(it.key) ?? { ...it, models: [] };
      e.models.push(m);
      if (!e.quote && it.quote) e.quote = it.quote;
      if (e.inTitle === null && it.inTitle !== null) e.inTitle = it.inTitle;
      byKey.set(it.key, e);
    }
  }
  const need = answered.length === 1 ? 1 : 2;
  const all = [...byKey.values()].sort((a, b) => b.models.length - a.models.length);
  const items = all.filter((x) => x.models.length >= need);
  const mentions = all.filter((x) => x.models.length < need);
  const primary = order[0];
  return {
    // Câte modele au găsit cel puțin o schimbare fără legătură, din câte au răspuns.
    flaggedBy: answered.filter((m) => (council[m].unrelatedChanges.items ?? []).length > 0),
    answered,
    mainSubject: council[primary].unrelatedChanges.mainSubject,
    items,
    mentions,
  };
}

// ─── Promptul consiliului (straja-council --oug) ────────────────────────────────────────────────────────────────

/** Fișierele de text ale unei ordonanțe: textul publicat și nota de fundamentare (memoriul, ca expunerea de motive). */
export const OUG_TEXT = 'ordonanta';
export const OUG_MEMO = 'nota_fundamentare';
/** Forma analizată, cum o înregistrează analiza (coverage.form) și lib/fresh.mjs. */
export const OUG_FORM = 'ordonanta';

const dayRo = (iso) => (iso ? `${Number(iso.slice(8, 10))} ${Object.keys(MONTHS)[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : 'necunoscută');

/** Analiza unei ordonanțe pornește de la rândul ei din data/ordonante/index.json. */
export function ougBill(item) {
  return {
    id: ougId(item.n, item.year),
    slug: item.slug,
    officialTitle: `Ordonanța de urgență a Guvernului nr. ${item.n}/${item.year} ${item.title ?? ''}`.trim(),
    oug: { n: item.n, year: item.year, date: item.date, title: item.title ?? '', mo: item.mo ?? null, inForce: item.inForce ?? item.mo?.date ?? null, portalId: item.portalId ?? null },
  };
}

/** Ziua de la care textul de pe portal poate include modificările ordonanței: ziua Monitorului Oficial (lib/baseline.mjs). */
export const ougBefore = (bill) => bill.oug.mo?.date ?? bill.oug.inForce ?? bill.oug.date;

/**
 * Bucățile promptului care diferă la o ordonanță: ordonanța e deja în vigoare, deci întrebarea e ce schimbă, nu ce ar
 * schimba; plus întrebarea despre schimbările fără legătură cu subiectul ei și fraza „ce face”.
 */
export function ougPromptParts(bill, { hasMemo }) {
  const o = bill.oug;
  return {
    intro:
      'Analizează următoarea ordonanță de urgență a Guvernului, publicată în Monitorul Oficial și DEJA ÎN VIGOARE. Spune ce schimbă de acum, nu ce ar schimba: efectele ei se produc deja, iar Parlamentul o poate doar aproba, modifica sau respinge printr-o lege',
    facts: `DATE OFICIALE (Portalul Legislativ al Ministerului Justiției):
- Actul: ${bill.id}
- Titlu oficial: ${o.title}
- Adoptată de Guvern pe: ${dayRo(o.date)}
- Publicată în: ${o.mo ? `Monitorul Oficial, Partea I, nr. ${o.mo.number}${o.mo.bis ? ' bis' : ''} din ${dayRo(o.mo.date)}` : 'Monitorul Oficial (numărul încă necunoscut)'}
- În vigoare de la: ${dayRo(o.inForce)}
- O ordonanță de urgență intră în vigoare la publicare și se depune la Parlament, care o aprobă sau o respinge printr-o lege (art. 115 din Constituție).`,
    textLabel: 'TEXTUL ORDONANȚEI, AȘA CUM A FOST PUBLICAT ÎN MONITORUL OFICIAL',
    memoLabel: 'NOTA DE FUNDAMENTARE A GUVERNULUI',
    noMemo: hasMemo ? null : '[Nota de fundamentare nu e publicată pe gov.ro; motivarea urgenței e în preambulul ordonanței]',
    formRule:
      '4. Câmpul "senatForm" conține aici propunerea pe care un cetățean o trimite parlamentarilor din comisia care dezbate legea de aprobare a ordonanței (Parlamentul o poate modifica la aprobare): articleRef = articolul vizat, proposalContent = textul propus pentru articol (sau eliminarea lui), argumentation = motivarea, otherComments = alte observații. Respectă STRICT limitele de caractere:',
    extraRules: `5. ORDONANȚA E ÎN VIGOARE: scrie la prezent („scutește”, „indexează”), nu la viitor sau condițional. Scorul are aceeași scară ca la proiectele de lege.
6. SCHIMBĂRI FĂRĂ LEGĂTURĂ CU SUBIECTUL: Guvernul pune uneori într-o ordonanță despre un subiect și modificări la alte legi care n-au legătură cu el (de exemplu o ordonanță despre sănătate care schimbă și impozitele locale din Codul fiscal). Întâi stabilește subiectul principal al ordonanței, din titlu, din preambul (motivarea urgenței) și din nota de fundamentare ("mainSubject"; la un titlu general, ca „pentru modificarea unor acte normative”, subiectul e ce justifică preambulul). Apoi treci prin TOATE actele pe care ordonanța le modifică, le completează sau le abrogă, până la ultimul articol, și pune în "unrelatedChanges.items" fiecare act a cărui modificare nu ține de acest subiect principal. Contează și când titlul numește actul („precum și pentru modificarea Legii nr. 227/2015”): numirea în titlu nu face o schimbare să țină de subiect. Nu pune pe listă corelările tehnice care decurg direct din subiect (trimiteri actualizate, o instituție redenumită peste tot) sau actele din același domeniu. Pentru fiecare: "act" = actul modificat, cu tipul, numărul și anul (de exemplu „Legea nr. 227/2015 privind Codul fiscal”); "article" = articolul din ordonanță care îl modifică; "what" = ce schimbă concret, cu cifrele din text, în cel mult 300 de caractere; "inTitle" = true dacă titlul ordonanței numește actul, altfel false; "why" = de ce nu ține de subiectul principal, în cel mult 200 de caractere; "quote" = un fragment copiat EXACT din textul ordonanței, între 8 și 40 de cuvinte. Dacă nu există asemenea schimbări, "items" e [].
7. "ceFace": ce face ordonanța, într-o singură frază pe înțelesul oricui, la prezent, de cel mult 200 de caractere. Numește întâi efectul cu cea mai mare greutate pentru oameni, chiar dacă nu e cel din titlu.`,
    extraFields: `  "ceFace": "O frază, max 200 de caractere: ce face ordonanța, la prezent",
  "unrelatedChanges": {
    "mainSubject": "Subiectul principal al ordonanței, în câteva cuvinte",
    "items": [
      { "act": "Legea nr. ... privind ...", "article": "Art. ...", "what": "Ce schimbă concret", "inTitle": true, "why": "De ce nu ține de subiectul principal", "quote": "fragment copiat exact din ordonanță" }
    ]
  },`,
  };
}

/**
 * După ce au răspuns modelele: răspunsul fiecăruia la întrebarea despre schimbările fără legătură, curățat (citatele
 * verificate în textul ordonanței cu `verify`), și ce intră în consens: fraza „ce face” (a lui Claude, altfel a primului
 * model) și schimbările numite de cel puțin două modele.
 */
export function ougConsensus(council, verify) {
  for (const m of MODELS) {
    const r = council[m];
    if (r?.status === 'ok') r.unrelatedChanges = cleanUnrelated(r.unrelatedChanges, verify);
  }
  const ok = ['claude', 'agy', 'codex'].map((m) => council[m]).filter((r) => r?.status === 'ok');
  const ceFace = ok.map((r) => prose(r.ceFace, 260)).find(Boolean) ?? null;
  return { ceFace, unrelated: mergeUnrelated(council) };
}
