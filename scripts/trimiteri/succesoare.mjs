// Unde a ajuns o prevedere abrogată: cea mai apropiată prevedere, ca text, din actul care i-a luat locul. Folosit de
// corecturi.mjs doar ca să arate un loc de verificat; asemănarea textelor nu dovedește că regula e aceeași.
import { parseDocument, checkUnitPath } from './doc.mjs';

const STOP = new Set('de la si in cu a al ale din pentru prin pe se sau care sunt este ori cel cea cei cele prevazute prevederile alin art lit nr legea lege modificarile completarile ulterioare privind prezenta prezentei un o unui unei fi va vor nu ca mai'.split(' '));
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Cuvintele cu înțeles ale unui text, tăiate la primele șapte litere (articolul hotărât și cazul nu contează). */
export const words = (s) => (fold(s).match(/[a-z]{3,}/g) ?? []).filter((w) => !STOP.has(w)).map((w) => w.slice(0, 7));

/** Cât de mult se acoperă două texte (0–1), după cuvinte și perechi de cuvinte vecine. */
export function likeness(a, b) {
  const grams = (s) => {
    const w = words(s);
    return new Set([...w, ...w.slice(1).map((x, i) => `${w[i]} ${x}`)]);
  };
  const x = grams(a);
  const y = grams(b);
  if (x.size < 4 || y.size < 4) return 0;
  let both = 0;
  for (const g of x) if (y.has(g)) both++;
  return (2 * both) / (x.size + y.size);
}

/** Toate unitățile unui document: articolele, alineatele și literele lor, cu textul fiecăreia. */
export function allUnits(parsed) {
  const out = [];
  const walk = (id, node) => {
    for (const c of node?.children ?? []) {
      const uid = `${id}/${c.id}`;
      const r = checkUnitPath(parsed, uid);
      if (r.text) out.push({ id: uid, text: r.text });
      walk(uid, c);
    }
  };
  for (const u of parsed.mainUnits) {
    const r = checkUnitPath(parsed, u.id);
    if (r.status === 'ok' && r.text) out.push({ id: u.id, text: r.text });
    walk(u.id, u.parsed?.root);
  }
  return out;
}

/** Primele `n` prevederi din `units` care seamănă cu `text`: [{ id, text, score }]. */
export const nearest = (text, units, n = 3) =>
  units
    .map((u) => ({ ...u, score: likeness(text, u.text) }))
    .filter((u) => u.score > 0.2)
    .sort((a, b) => b.score - a.score || b.id.split('/').length - a.id.split('/').length)
    .slice(0, n);

export const parsedDoc = (store, actId, day = null) => {
  const l = store.latestDoc(actId, day);
  return l ? { ...l, parsed: parseDocument(l.doc, store.units(l.doc)) } : null;
};
