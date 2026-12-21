// Cererile cu care VM-ul probează o versiune înainte s-o activeze (smoke.json, citit de vm/activate-release.mjs):
// `fixture` pe datele de test din pachet, `live` pe datele active.

export const smokeChecks = ({ og }) => ({
  fixture: [
    { path: '/', contains: ['Actele din Monitorul Oficial', '/acte/_static/'] },
    // Cu prefixul, cum cere Worker-ul site-ului (destraja.ro/acte): adresa canonică și legăturile poartă /acte.
    { path: '/acte/lege-95-2006', contains: ['<link rel="canonical" href="https://destraja.ro/acte/lege-95-2006">'] },
    { path: '/acte/', status: [301] },
    { path: '/lege-95-2006', contains: ['Legea nr. 95/2006', 'application/ld+json', 'Copie informativă', 'data-stare'] },
    // Meniurile de pe desktop: butoanele cu panourile lor și scriptul care le deschide (și care ascultă tasta „/”).
    { path: '/lege-95-2006', contains: ['data-top="true"', 'aria-controls="meniu-parlament"', 'id="meniu-parlament"', "BTN='[data-top][aria-controls]'", "k==='/'"] },
    // Textul: /text e la adresa actului, un articol cerut cu numărul lui, o pagină care nu există.
    { path: '/lege-95-2006/text', status: [301] },
    { path: '/lege-95-2006/text?articol=2', status: [302] },
    { path: '/lege-95-2006/text?pagina=999', status: [404] },
    { path: '/acte/_static/acte-articole.js', contains: ['data-cauta'] },
    { path: '/lege-1-2011', contains: ['Abrogat'] },
    { path: '/codul-fiscal', status: [301] },
    { path: '/cauta?q=oug+109%2F2024', contains: ['oug-109-2024'] },
    { path: '/api/acte/lege-95-2006', contains: ['"act_id":"lege-95-2006"'] },
    { path: '/nu-exista-1', status: [404] },
    // Cu resvg în versiune, imaginea trebuie să se deseneze pe VM (altfel ar trimite spre imaginea de rezervă, 302).
    ...(og ? [{ path: '/lege-95-2006/imagine.png', status: [200], contains: ['PNG'] }, { path: '/lege-95-2006', contains: ['/lege-95-2006/imagine.png?v='] }] : []),
  ],
  live: [
    { path: '/', status: [200] },
    { path: '/api/sanatate', contains: ['"ok":true'] },
    { path: '/acte/api/sanatate', contains: ['"ok":true'] },
    { path: '/lege-95-2006', status: [200] },
    { path: '/codul-fiscal', status: [200, 301] },
    { path: '/cauta?q=legea+95%2F2006', status: [200] },
    { path: '/api/cauta?q=codul+fiscal', status: [200] },
  ],
});
