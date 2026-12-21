// Legătura dintre un proiect al Senatului (B…, L…) și fișa lui de la Camera Deputaților (PL-x, Pl-x). Numărul singur nu
// ajunge: Senatul reia numerele în fiecare an, iar fișa Camerei scrie uneori anul greșit. Pl-x 182/2026 (ordinul de
// protecție, Legea 26/2024) scria L646/2026, adică B549/2026 (pensii, Legea 360/2023), deși la Senat fusese L646/2025:
// votul Senatului a ajuns pe pagina altei legi. De aceea legătura cere și același titlu, iar straja-cdep.mjs o reface la
// fiecare rulare din fișa păstrată, în loc s-o moștenească pe cea de ieri.
import { senatNumber } from './senat-votes.mjs';

const fold = (s) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase();
/** Actele citate în titlu, în ordine: „Legii nr.26/2024”, „Legii 147/2000” → ['26/2024', '147/2000']. */
const acts = (title) => [...fold(title).matchAll(/\b(\d{1,4})\s*\/\s*((?:18|19|20)\d{2})\b/g)].map((m) => `${m[1]}/${m[2]}`);
const longWords = (s) => new Set(fold(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 5));

/**
 * Două titluri ale aceluiași proiect, scrise de camere diferite: primul act citat într-unul apare și în celălalt; dacă
 * unul nu citează niciun act, cel puțin 70% din cuvintele lungi ale titlului mai scurt sunt și în celălalt.
 */
export function sameBillTitle(a, b) {
  const [x, y] = [acts(a), acts(b)];
  if (x.length && y.length) return x.includes(y[0]) || y.includes(x[0]);
  const [short, long] = [longWords(a), longWords(b)].sort((p, q) => p.size - q.size);
  return short.size > 0 && [...short].filter((w) => long.has(w)).length / short.size >= 0.7;
}

const iso = (d) => d?.split(/[-.]/).reverse().join('-') ?? '';

/** Proiectele din data/senat-bills.json, după numărul L și după numărul B, cu titlul și ziua înregistrării la Senat. */
export function senatIndex(senatBills) {
  const out = new Map();
  for (const b of senatBills) {
    const reg = (b.timeline ?? []).find((t) => /înregistrat la senat/i.test(t.action));
    const bill = { slug: b.slug, title: b.officialTitle, registered: iso(reg?.date) };
    for (const n of [senatNumber(b.id), senatNumber(b.senatNr)]) if (n) out.set(`${n.nr}/${n.an}`, bill);
  }
  return out;
}

/**
 * Proiectul Senatului scris pe o fișă a Camerei: { senat, an }. `senat` e slug-ul lui, doar când numărul și titlul sunt
 * ale aceluiași proiect, altfel null. `an` e anul adevărat al numărului: când Senatul a hotărât înainte să fie înregistrat
 * un proiect cu număr mai mic din același an, numărul e din anul de dinainte (L639/30.12.2026, votat pe 2 februarie 2026).
 */
export function senatLink(titlu, fisa, bills) {
  const n = senatNumber(fisa.numarSenat);
  if (!n) return { senat: null, an: null };
  const bill = bills.get(`${n.nr}/${n.an}`);
  if (bill && sameBillTitle(titlu, bill.title)) return { senat: bill.slug, an: n.an };
  const decided = fisa.timeline
    .filter((t) => t.camera === 'Senat' && /\b(adoptat|respins)/i.test(t.actiune))
    .map((t) => iso(t.data))
    .sort()[0];
  const smaller = [...bills].some(([key, b]) => {
    const m = senatNumber(key);
    return m.an === n.an && m.nr[0] === 'L' && Number(m.nr.slice(1)) <= Number(n.nr.slice(1)) && b.registered > decided;
  });
  return { senat: null, an: n.nr[0] === 'L' && decided?.startsWith(`${n.an}-`) && smaller ? n.an - 1 : n.an };
}

/**
 * Pune pe rândul din listă legătura cu Senatul (`senat`) sau o scoate, după fișă, și întoarce fișa cu anul corectat în
 * numărul Senatului; ce scrie cdep.ro rămâne în `numarSenatFisa`.
 */
export function linkSheet(row, fisa, bills) {
  const { senat, an } = senatLink(row.titlu, fisa, bills);
  if (senat) row.senat = senat;
  else delete row.senat;
  if (!an || an === senatNumber(fisa.numarSenat).an) return fisa;
  return { ...fisa, numarSenat: fisa.numarSenat.replace(/\d{4}$/, String(an)), numarSenatFisa: fisa.numarSenat };
}

/**
 * Fișa Camerei scrie numărul altui proiect al nostru de la Senat. B635/2026 (sălariile studenților) fusese legat după titlu
 * de Pl-x 819/2026, a cărui fișă scrie L627/2026, adică B528/2026: amândouă completează Codul fiscal.
 */
export function otherSenatBill(fisa, slug, bills) {
  const n = senatNumber(fisa.numarSenat);
  const other = n && bills.get(`${n.nr}/${n.an}`);
  return other && other.slug !== slug ? other.slug : null;
}

/** De ce o fișă a Camerei nu poate fi crezută (pagină de eroare sau tăiată), față de cea de dinainte; null când e bună. */
export function chamberSheetProblem(fisa, prev) {
  if (!fisa.timeline.length) return 'fișa nu are niciun pas din procedură';
  const had = prev?.timeline?.length ?? 0;
  return fisa.timeline.length * 2 < had ? `fișa are ${fisa.timeline.length} pași, față de ${had}` : null;
}
