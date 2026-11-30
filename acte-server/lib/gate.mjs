// Poarta numărătorilor la activare (contract §7 pasul 3 și §7.2 `merges`, v1.5). Fără efecte: primește numărătorile și,
// pentru acte, o funcție care verifică sluguri; activate-data.mjs transformă { ok: false } în respingere.

export const COUNTED = ['acts', 'relations', 'texts', 'versions'];
export const DROP = { acts: 0.02, relations: 0.02, texts: 0.02, versions: 0.05 };
/** Cât poate trece scăderea reală peste cea declarată: 5% din numărul declarat (rotunjit în jos). */
export const MERGE_SLACK_PCT = 5;
export const GROWTH_CEILING = 0.2;
const SHOW_MISSING = 10;

/** Validează `merges` din manifest. Întoarce { merges } (null dacă lipsește) sau { error }. */
export function parseMerges(raw) {
  if (raw === undefined || raw === null) return { merges: null };
  if (typeof raw !== 'object' || Array.isArray(raw)) return { error: 'merges trebuie să fie un obiect' };
  if (typeof raw.why !== 'string' || !raw.why.trim()) return { error: 'merges.why lipsește (de ce dispar rândurile)' };
  const merges = { why: raw.why.trim() };
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'why') continue;
    if (!COUNTED.includes(k)) return { error: `merges.${k}: tabel necunoscut (doar ${COUNTED.join(', ')})` };
    if (!Number.isInteger(v) || v < 1) return { error: `merges.${k}: trebuie un număr întreg pozitiv de rânduri scoase` };
    merges[k] = v;
  }
  if (!COUNTED.some((t) => merges[t])) return { error: 'merges nu declară niciun tabel' };
  return { merges };
}

/** Fiecare slug din generația activă trebuie să se rezolve în cea nouă: ca acts.slug sau ca act_aliases.alias spre un
 * act care există. Ambele baze sunt deschise de apelant (doar citire). */
export function unresolvedSlugs(liveDb, newDb, limit = SHOW_MISSING) {
  const resolves = newDb.prepare(
    'SELECT EXISTS (SELECT 1 FROM acts WHERE slug = ?) OR EXISTS (SELECT 1 FROM act_aliases al JOIN acts a ON a.id = al.act_id WHERE al.alias = ?) AS ok',
  );
  let total = 0;
  let lost = 0;
  const missing = [];
  for (const { slug } of liveDb.prepare('SELECT slug FROM acts ORDER BY slug').iterate()) {
    total++;
    if (resolves.get(slug, slug).ok) continue;
    lost++;
    if (missing.length < limit) missing.push(slug);
  }
  return { total, resolved: total - lost, missing };
}

/**
 * Compară numărătorile noi cu cele ale generației active.
 *  - scădere peste prag → respinsă, cu excepția unei scăderi declarate în `merges` care: nu depășește numărul declarat
 *    plus 5% din el și, pentru acte, lasă fiecare slug activ rezolvabil (checkSlugs);
 *  - creștere → liberă, raportată; actele au plafon de 20% fără backfill. `merges` nu se aplică creșterii.
 * @param {{ prev: object|null, counts: object, merges: object|null, backfill?: boolean, checkSlugs: () => ReturnType<typeof unresolvedSlugs> }} o
 * @returns {{ ok: true, changes: object } | { ok: false, error: string, changes: object, extra?: object }}
 */
export function countGate({ prev, counts, merges, backfill = false, checkSlugs }) {
  const changes = {};
  if (!prev) return { ok: true, changes };
  for (const t of COUNTED) {
    const a = prev[t];
    if (!a) continue;
    const d = (counts[t] - a) / a;
    const c = (changes[t] = { from: a, to: counts[t], pct: Math.round(d * 1000) / 10 });
    if (!(d < -DROP[t])) continue;
    const why = `${t} ${counts[t]} față de ${a} în generația activă (${(d * 100).toFixed(1)}%; scăderea permisă e ${DROP[t] * 100}%`;
    const declared = merges?.[t];
    if (!declared) return { ok: false, error: `${why}; manifestul nu declară merges.${t})`, changes };
    const actual = a - counts[t];
    const max = declared + Math.floor((declared * MERGE_SLACK_PCT) / 100);
    Object.assign(c, { declared_drop: declared, actual_drop: actual, max_drop: max });
    if (actual > max)
      return { ok: false, error: `${why}; merges.${t} declară ${declared}, scad ${actual}, peste ${max} = declarat + ${MERGE_SLACK_PCT}%)`, changes };
    if (t === 'acts') {
      const s = checkSlugs();
      c.slugs_resolved = `${s.resolved}/${s.total}`;
      if (s.resolved !== s.total)
        return {
          ok: false,
          error: `merges.acts: ${s.total - s.resolved} din ${s.total} sluguri ale generației active nu se mai rezolvă (nici act, nici alias spre un act): ${s.missing.join(', ')}${s.total - s.resolved > s.missing.length ? ', …' : ''}`,
          changes,
          extra: { unresolved: s.missing },
        };
    }
    c.merges_why = merges.why;
  }
  const ga = changes.acts ? changes.acts.pct / 100 : 0;
  if (ga > GROWTH_CEILING && backfill !== true)
    return { ok: false, error: `acts crește cu ${(ga * 100).toFixed(1)}% într-o generație (plafon ${GROWTH_CEILING * 100}%; manifestul poate spune backfill: true)`, changes };
  return { ok: true, changes };
}
