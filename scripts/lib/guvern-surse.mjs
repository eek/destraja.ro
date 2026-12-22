// Cum se citesc paginile de consultare ale ministerelor (scripts/straja-guvern.mjs, SOURCES): din HTML, proiectele din
// listă, iar de pe pagina unui proiect documentele, regula termenului și adresa pentru propuneri. Funcții pure, testate pe
// paginile reale din fixtures/guvern-surse.
import { decode, pageText } from './web.mjs';
import { contactEmail, deadlineRule, isoDate } from './guvern-termen.mjs';

export const line = (html) => pageText(html).replace(/\s+/g, ' ').trim();
export const absolute = (href, base) => new URL(decode(href).trim(), base).toString();
export const links = (html, base, hrefRe) =>
  [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)]
    .filter((m) => hrefRe.test(m[1]))
    .map((m) => ({ eticheta: line(m[2]), url: absolute(m[1], base) }))
    .filter((d, i, all) => d.eticheta && all.findIndex((x) => x.url === d.url) === i);

/**
 * Un document cu lista proprietarilor expropriați: numele fiecăruia și suma primită. Rămâne doar pe site-ul ministerului: nu
 * copiem numele unor oameni în datele noastre și nu le dăm modelelor.
 */
export const listsOwners = (text) => /numele\s+[șsş]i\s+prenumele\s+(?:proprietar|de[țtţ]in)/i.test(text);

const REDONE = /ref[ăa]cut[ăa]/i;

/** Ministerul Muncii (WordPress): lista are titlul întreg și data; restul e pe pagina proiectului. */
export const mmftss = {
  list: (html) =>
    [...html.matchAll(/<h4 class="pt-cv-title"><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<time datetime="([^"]+)"/g)].map(([, href, titlu, data]) => ({
      href,
      titlu: line(titlu),
      publicat: isoDate(data),
    })),
  /** Arhivele lunare spre care duce lista: adresa și luna („2026-12”). */
  archives: (html) => [...html.matchAll(/href="([^"]*\/arhiva-transparenta-decizionala-(\d{1,2})-(\d{4})\/)"/g)].map(([, url, m, y]) => ({ url, luna: `${y}-${m.padStart(2, '0')}` })),
  page(html, url) {
    // Doar textul proiectului: coloana din dreapta arată alte proiecte, cu titlurile și datele lor.
    const body = /class="entry-content[^"]*"[^>]*>([\s\S]*?)<div class="wp-block-column/.exec(html)?.[1];
    if (!body) throw new Error(`pagina nu mai are structura știută: ${url}`);
    // Un proiect refăcut stă pe aceeași pagină, sub forma veche și cu aceleași etichete: îl marcăm și îl punem primul, ca
    // el să fie textul citit (munca pe platforme digitale, 15 decembrie 2026).
    const documente = [...body.matchAll(/<li[\s>][\s\S]*?<\/li>/g)]
      .flatMap(([li]) => links(li, url, /\/wp-content\/uploads\/.+\.(pdf|docx?|xlsx?|zip|rar)$/i).map((d) => (REDONE.test(line(li)) ? { ...d, eticheta: `${d.eticheta} (formă refăcută)` } : d)))
      .sort((a, b) => Number(REDONE.test(b.eticheta)) - Number(REDONE.test(a.eticheta)));
    // „Publicat în perioada…” e altceva decât perioada propunerilor. O dată e uneori ruptă în două etichete („18” și
    // „.12.2026”), dar pe pagină se vede legată.
    const proposals = [...body.matchAll(/<p[\s>][\s\S]*?<\/p>/g)].map(([p]) => line(p).replace(/(\d) \.(?=\d)/g, '$1.')).find((t) => /propuneri/i.test(t)) ?? '';
    return { documente, rule: deadlineRule(proposals), email: contactEmail(proposals) };
  },
};

/** Ministerul Energiei (WordPress): lista are titlul întreg și data; documentele și, uneori, anunțul cu termenul sunt pe pagina proiectului. */
export const me = {
  // Invitațiile și anunțurile de dezbatere stau în aceeași listă, fără proiect: le sărim.
  list: (html) =>
    [...html.matchAll(/<article[^>]*class="box-post"[\s\S]*?<\/article>/g)]
      .map(([block]) => {
        const a = /<h2 class="project-title">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(block);
        return { href: a?.[1], titlu: line(a?.[2] ?? ''), publicat: isoDate(line(/class="project-label">([\s\S]*?)<\/div>/.exec(block)?.[1] ?? '')) };
      })
      .filter((it) => it.href && !/^(invita|anun)/i.test(it.titlu)),
  page(html, url) {
    if (!html.includes('class="page-title"')) throw new Error(`pagina nu mai are structura știută: ${url}`);
    const documente = [...html.matchAll(/class="description">([\s\S]*?)<\/div>[\s\S]*?<a href="([^"]+)"/g)].map(([, label, href]) => ({ eticheta: line(label), url: absolute(href, url) }));
    const rule = deadlineRule(pageText(html));
    // Fraza se oprește la dată: urmează adresa poștală, cu puncte de prescurtare în ea („Bvd. Dacia nr. 140”).
    return { documente, rule: rule && { ...rule, text: rule.text.replace(/\s*,\s*la adresa Ministerului[\s\S]*$/, '') }, email: contactEmail(pageText(html)) };
  },
};
