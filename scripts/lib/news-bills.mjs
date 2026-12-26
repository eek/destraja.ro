// Proiectele pentru care citim presa din indexul de știri (scripts/straja-news.mjs --index): pe lângă cele ale Senatului
// (data/senat-bills.json), proiectele Camerei care au pagina lor cu analiză, inclusiv cele devenite lege. Cele trecute
// întâi pe la Senat rămân pe pagina lor de la Senat, ca peste tot pe site. Din 25 decembrie 2026 și proiectele puse în
// consultare de ministere, înainte de Guvern și de Parlament.

import fs from 'node:fs';
import path from 'node:path';

const readJson = (file, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
};

/** Un proiect al Camerei în forma folosită la presă: număr, slug, titlu, data înregistrării, numărul de la Senat. */
export function chamberPressBill(sheet) {
  return {
    id: sheet.numar,
    slug: sheet.slug,
    officialTitle: sheet.titlu,
    registered: sheet.inregistrat ?? null,
    senat: sheet.fisa?.numarSenat ?? null,
    chamber: true,
  };
}

/** Proiectele Camerei cu analiză (data/analyses/<slug>.json), fără cele care au pagina la Senat. */
export function chamberBills(dataDir) {
  const dir = path.join(dataDir, 'cdep', 'proiecte');
  let files;
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  // Lista anului curent și listele anilor trecuți, ca în src/lib/cdep.ts (getCdepIndex).
  const years = fs.existsSync(path.join(dataDir, 'cdep', 'ani')) ? fs.readdirSync(path.join(dataDir, 'cdep', 'ani')).filter((f) => /^\d{4}\.json$/.test(f)) : [];
  const rows = [path.join(dataDir, 'cdep', 'index.json'), ...years.map((f) => path.join(dataDir, 'cdep', 'ani', f))].flatMap((p) => readJson(p, { proiecte: [] }).proiecte ?? []);
  const viaSenate = new Set(rows.filter((r) => r.senat).map((r) => r.slug));
  const bills = [];
  for (const f of files) {
    const slug = f.slice(0, -5);
    if (viaSenate.has(slug) || !fs.existsSync(path.join(dataDir, 'analyses', f))) continue;
    const sheet = readJson(path.join(dir, f), null);
    if (!sheet?.numar || sheet.senat) continue;
    bills.push(chamberPressBill(sheet));
  }
  return bills;
}

const DRAFT_KIND = { OUG: 'ordonanță de urgență', OG: 'ordonanță', HG: 'hotărâre a Guvernului', lege: 'lege', ordin: 'ordin de ministru' };

/** Cuvintele titlului, fără felul actului („Proiectul de OUG…”), ca să recunoaștem același proiect publicat din nou. */
const titleKey = (t) =>
  [...new Set((t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^.*?\b(privind|pentru)\b/, '').match(/[a-z0-9]{3,}/g) ?? [])].sort().join(' ');

/** Ziua în care ministerul a publicat o versiune mai nouă a aceluiași proiect: de atunci, presa scrie despre aceea. */
const replacedOn = (p, all) =>
  all.filter((q) => q !== p && q.sursa === p.sursa && q.publicat > p.publicat && titleKey(q.titlu) === titleKey(p.titlu)).map((q) => q.publicat).sort()[0] ?? null;

/** Proiectele ministerelor (data/guvern/index.json), deschise sau încheiate; n-au număr, așa că le numim după fel și minister. */
export function draftBills(dataDir) {
  return (readJson(path.join(dataDir, 'guvern', 'index.json'), { proiecte: [] }).proiecte ?? []).map((p, _, all) => ({
    id: `proiect de ${DRAFT_KIND[p.tip] ?? 'act normativ'}, ${p.institutie}`,
    slug: p.slug,
    officialTitle: p.titlu,
    registered: p.publicat,
    draft: { kind: DRAFT_KIND[p.tip] ?? 'act normativ', by: p.institutie, on: p.publicat, until: replacedOn(p, all), act: p.publicatCa ? `${p.publicatCa.slug.split('-')[0].toUpperCase()} nr. ${p.publicatCa.numar}/${p.publicatCa.an}` : null },
  }));
}

/**
 * Ce propune un proiect al unui minister care n-are (încă) analiză, pentru cititorii presei (scripts/straja-stance.mjs):
 * „Schimbări preconizate” din nota de fundamentare; la referatele fără secțiuni, textul de după titlu; fără notă,
 * începutul proiectului. null fără niciun text. Ministerele au avut 14 proiecte încheiate înainte să le analizăm, iar
 * până pe 26 decembrie 2026 cele 48 de articole despre ele erau sărite fără niciun cuvânt.
 */
export function draftSummary(dataDir, slug, max = 1500) {
  const read = (name) => {
    try {
      return fs.readFileSync(path.join(dataDir, 'texts', slug, `${name}.txt`), 'utf8').replace(/\s+/g, ' ').trim();
    } catch {
      return '';
    }
  };
  const text = read('expunere_motive') || read('forma_initiatorului');
  if (!text) return null;
  // Titlul secțiunii, nu cuvintele pomenite într-o frază („principalele schimbări preconizate sunt…”).
  const section = /\d\.\s*\d\.?\s*Schimb[aăâ]ri preconizate[\s.:]*/i.exec(text) ?? /\bREFERAT\b/.exec(text);
  const from = text.slice(section ? section.index + section[0].length : 0).split(/\s\d\.\s*\d\.?\s*Alte informa/i)[0].trim();
  if (from.length <= max) return from;
  const part = from.slice(0, max);
  const end = Math.max(part.lastIndexOf('. '), part.lastIndexOf('; '));
  return end > max / 2 ? part.slice(0, end + 1) : `${part.replace(/\s\S*$/, '')}…`;
}

/** Legile publicate, după slugul proiectului (data/mo/legi.json): „plx-530-2026” → „180/2026”. */
export function lawNumbers(dataDir) {
  const bills = readJson(path.join(dataDir, 'mo', 'legi.json'), { bills: {} }).bills ?? {};
  return Object.fromEntries(Object.entries(bills).flatMap(([slug, b]) => (b?.law ? [[slug, b.law]] : [])));
}

/** Rândul „Număr” din întrebarea pentru model: camera, numărul de la cealaltă cameră și legea, dacă a devenit lege. */
export function numberLine(bill, law = null) {
  if (bill.draft) {
    const { kind, by, on, act } = bill.draft;
    return `fără număr; proiect de ${kind}, pus în consultare publică de ${by} pe ${on}${act ? `; adoptat, a devenit ${act}` : ''}`;
  }
  const where = bill.chamber ? `${bill.id} la Camera Deputaților${bill.senat ? ` (${bill.senat} la Senat)` : ''}` : `${bill.id} (cod Senat ${bill.cod})`;
  return law ? `${where}; adoptat, a devenit Legea nr. ${law}` : where;
}

/**
 * Ce nu merge la indexul de știri de pe VM-ul de căutare, sau null: jobul rulează la 30 de minute, iar ce n-a apucat să
 * citească așteaptă. Din 15 până pe 22 decembrie 2026 a murit la fiecare rulare, fără ca cineva să afle, iar 11.000 de
 * bucăți de articole au rămas necitite.
 */
export function indexProblem(finishedAt, waiting, now = Date.now()) {
  const hours = finishedAt ? Math.floor((now - Date.parse(finishedAt)) / 3_600_000) : null;
  if (hours === null) return 'nicio rulare nu s-a terminat';
  if (hours >= 6) return `ultima rulare întreagă s-a terminat acum ${hours} ore`;
  return waiting > 5000 ? `${waiting} de bucăți de articole așteaptă să fie citite` : null;
}
