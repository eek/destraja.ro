// Termenul pentru propuneri la proiectele puse în consultare de ministere (scripts/straja-guvern.mjs): datele de pe
// pagini, regula termenului, ziua în care se închide consultarea și adresa la care se trimit propunerile. Funcții pure, ca
// să le putem testa.

const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const pad = (n) => String(n).padStart(2, '0');

/** „2026-11-02T14:43…”, „29.10.2026” sau „2 Noiembrie 2026” → „2026-11-02”. */
export function isoDate(s = '') {
  let m = /(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return m[0];
  m = /\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b/.exec(s);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  m = /\b(\d{1,2})\s+([a-zăâîșţț]+)\s+(\d{4})\b/i.exec(s);
  const month = m && MONTHS.indexOf(m[2].toLowerCase()) + 1;
  return month ? `${m[3]}-${pad(month)}-${pad(m[1])}` : null;
}

export const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// Zilele libere legale (Codul muncii, art. 139); Vinerea Mare, Paștele și Rusaliile ortodoxe se schimbă de la an la an.
const HOLIDAYS = ['01-01', '01-02', '01-06', '01-07', '01-24', '05-01', '06-01', '08-15', '11-30', '12-01', '12-25', '12-26'];
const MOVABLE = { 2026: ['04-10', '04-12', '04-13', '05-31', '06-01'], 2027: ['04-30', '05-02', '05-03', '06-20', '06-21'] };
const isWorkday = (iso) => {
  const day = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return day !== 0 && day !== 6 && !HOLIDAYS.includes(iso.slice(5)) && !(MOVABLE[iso.slice(0, 4)] ?? []).includes(iso.slice(5));
};
export function addWorkdays(iso, n) {
  let d = iso;
  while (n > 0) {
    d = addDays(d, 1);
    if (isWorkday(d)) n--;
  }
  return d;
}

/**
 * Un termen care cade într-o zi nelucrătoare: prima zi lucrătoare de după el, altfel null. Legea nr. 52/2003 nu spune nimic
 * despre asta; regula generală e în Codul civil, art. 2.551 și 2.554 („termenul se consideră împlinit la sfârșitul primei
 * zile lucrătoare care îi urmează”). De Crăciunul din 2026, 17 din 22 de consultări se închideau în zile libere.
 */
export const workdayAfter = (iso) => (isWorkday(iso) ? null : addWorkdays(iso, 1));

const KEYWORD = /(?<!\p{L})(propuner|sugesti|observa[țţt]ii|opinii|termen|cet[ăa][țţ]enii|persoanele\s+interesate)/giu;
const DATE = /p[âa]n[ăa]\s+(?:la\s+data\s+de|[îi]n\s+data\s+de|pe|la)\s+(\d{1,2}[./]\d{1,2}[./]\d{4}|\d{1,2}\s+[a-zăâîșț]+\s+\d{4})/gi;
// „în perioada 18.12.2026 – 27.12.2026”, „(21.12.2026 – 23.12.2026)”, „17.11 – 26.11.2026” (Ministerul Muncii): ultima zi e a
// doua dată, și când alături scrie „10 zile” (ministerul numără și ziua publicării, deci numărate de noi ar ieși una în plus).
const PERIOD = /\d{1,2}\.\d{1,2}(?:\.\d{4})?\s*[–—-]\s*(\d{1,2}\.\d{1,2}\.\d{4})/g;
// „Cea de a 10-a zi de la data introducerii pe site” (MS): ministerul nu spune dacă numără și ziua publicării. Arătăm ziua
// mai apropiată (publicarea + 9), ca nimeni să nu trimită prea târziu, și spunem asta lângă termen. Oricum ar fi, sunt cele
// 10 zile cerute de Legea nr. 52/2003, art. 7: o consultare de „9 zile” e doar citirea noastră, nu o greșeală a ministerului.
const ORDINAL = /a\s+(\d{1,2})-a\s+zi(\s+lucr[ăa]toare)?/gi;
const DAYS = [/(\d{1,2})\s+zile(\s+lucr[ăa]toare)?/gi, ORDINAL];
// Cât de departe în urmă căutăm începutul propoziției despre propuneri, de la numărul de zile sau de la dată.
const BACK = 400;

/**
 * Unde începe propoziția despre propuneri pentru o potrivire aflată la `at`: cuvântul-cheie cel mai apropiat dinainte,
 * iar dacă printre cele din urmă e unul cu majusculă („Propunerile, sugestiile şi opiniile … în termen de 10 zile”),
 * de la cel mai apropiat dintre acestea. Pe paginile fără puncte între meniu și text (MF), „termen mediu” din meniu
 * nu mai e luat drept început.
 */
function ruleStart(s, at) {
  const before = [...s.slice(Math.max(0, at - BACK), at).matchAll(KEYWORD)].map((m) => ({ index: m.index + Math.max(0, at - BACK), word: m[0] }));
  if (!before.length) return -1;
  const capital = before.filter((k) => /^\p{Lu}/u.test(k.word));
  return (capital.at(-1) ?? before.at(-1)).index;
}

/**
 * Regula termenului, din propoziția despre propuneri: o dată anume („până la data de 12.11.2026”), o perioadă („18.12.2026 –
 * 27.12.2026”), „în termen de 10 zile calendaristice/lucrătoare” sau „cea de a 10-a zi de la data introducerii pe site”.
 * Textul regulii începe la cuvântul-cheie dinaintea datei sau a numărului de zile (vezi ruleStart), nu la primul din
 * „propoziție”: pe unele pagini meniul și textul n-au niciun punct între ele.
 */
export function deadlineRule(text) {
  const sentences = text.replace(/\s+/g, ' ').split(/(?<=[.;])\s+/);
  for (const s of sentences) {
    for (const re of [DATE, PERIOD]) {
      for (const m of s.matchAll(re)) {
        const start = ruleStart(s, m.index);
        if (start !== -1 && isoDate(m[1])) return { date: isoDate(m[1]), text: s.slice(start).trim().slice(0, 300) };
      }
    }
    for (const re of DAYS) {
      for (const m of s.matchAll(re)) {
        const start = ruleStart(s, m.index);
        if (start !== -1) return { days: Number(m[1]), workdays: Boolean(m[2]), ...(re === ORDINAL && { ordinal: true }), text: s.slice(start).trim().slice(0, 300) };
      }
    }
  }
  return null;
}

/**
 * Ziua în care se închide consultarea, din data publicării și regula găsită (fără regulă: minimul legal de 10 zile).
 * `termenPrudent`: regula se poate citi și cu o zi mai târziu („a 10-a zi”), iar noi arătăm ziua mai apropiată.
 */
export function deadline(published, rule) {
  if (rule?.date) return { termen: rule.date, termenRegula: rule.text };
  if (rule?.days) {
    const n = rule.ordinal ? rule.days - 1 : rule.days;
    return { termen: rule.workdays ? addWorkdays(published, n) : addDays(published, n), termenRegula: rule.text, ...(rule.ordinal && { termenPrudent: true }) };
  }
  return { termen: addDays(published, 10), termenRegula: 'nespecificat pe pagină; minimul legal de 10 zile (Legea nr. 52/2003, art. 7)', termenEstimat: true };
}

/** Adresa pentru propuneri: prima de după fraza despre ele. La Mediu, numele direcției și persoana de contact vin înainte. */
export const contactEmail = (text) => /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(/(propuner|sugesti|observa)[\s\S]{0,600}/i.exec(text)?.[0] ?? '')?.[0] ?? null;

/**
 * Rândurile despre consultare din promptul consiliului: fraza ministerului, cu aceeași zi ca pe pagină, și regula că
 * durata nu se comentează. Pe 18 decembrie 2026 modelele au primit doar data socotită de noi și au scris, în e-mailurile
 * propuse la patru proiecte ale Ministerului Sănătății, că „9 zile” sunt „sub minimul de 10 zile din Legea 52/2003”.
 */
export function consultationFacts({ publicat, termen, termenRegula, termenEstimat, termenPrudent }) {
  return [
    `- Publicat pentru consultare: ${publicat}`,
    termenEstimat
      ? `- Termen pentru propuneri: pagina ministerului nu-l spune; am socotit ${termen}, minimul legal de 10 zile`
      : `- Termen pentru propuneri: ${termen}, după regula de pe pagina ministerului: „${termenRegula}”${termenPrudent ? ' (ministerul nu spune dacă numără și ziua publicării; am ales ziua mai apropiată)' : ''}`,
    '- Data de mai sus e socotită de noi. Nu scrie nicăieri câte zile ține consultarea, că ar fi prea scurtă sau că ar încălca Legea nr. 52/2003.',
  ].join('\n');
}
