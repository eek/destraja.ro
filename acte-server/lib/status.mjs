// Stările actelor (contract §3.3, §3.4; v1.6 adaugă urmeaza_ordonanta, incorporat, ratificat și expirat; v1.10, respins
// pentru ordonanțele respinse de Parlament). Fără efecte:
// valorile permise și verificarea lor pe meta.sqlite, folosită la activare (vm/activate-data.mjs, pasul 5) și de regula
// golden `status_values` (lib/golden.mjs).

const APPROVED_ORDINANCE = ['oug', 'og'];
const APPROVED_DECREE = ['decret', 'decret-lege'];

export const STATUS_VALUES = ['in_vigoare', 'abrogat', 'suspendat', 'respins', 'necunoscut', 'urmeaza_ordonanta', 'incorporat', 'ratificat', 'expirat'];
export const TEXT_POLICIES = ['show', 'link_only'];

/**
 * Tabelul din §3.3 (v1.6): pe ce tipuri de acte stă fiecare stare nouă, cu ce status_source și ce status_by.
 * by: 'ordinance' = o OUG/OG care există; 'law' = o lege care există; 'act' = NULL sau un act care există; 'null' = NULL.
 */
export const V16 = {
  // v1.6.1: legea de aprobare urmează o OUG/OG (source 'ordinance') sau un decret/decret-lege (source 'decree').
  urmeaza_ordonanta: { kinds: ['lege'], source: ['ordinance', 'decree'], by: 'ordinance' },
  incorporat: { kinds: ['lege', 'oug', 'og'], source: 'amended_act', by: 'act' },
  ratificat: { kinds: ['lege'], source: 'title', by: 'null' },
  expirat: { kinds: ['lege', 'oug', 'og'], source: 'budget_year', by: 'null' },
  // v1.10: ordonanța respinsă de legea din status_by.
  respins: { kinds: ['oug', 'og'], source: 'law', by: 'law' },
};

/**
 * Problemele de stare dintr-o generație, cel mult `limit`: [] dacă nu e niciuna.
 *  - o valoare necunoscută în acts.status sau acts.text_policy;
 *  - o stare v1.6 care nu respectă rândul ei din tabel (tipul actului, status_source, status_by, iar expirat datat
 *    31 decembrie al unui an dinaintea celui din data_date);
 *  - o stare v1.6 pe un act cu propria abrogare totală confirmată (abrogarea câștigă, §3.3); la respins câștigă doar o
 *    abrogare dinaintea legii care a respins ordonanța (§3.3, v1.9): din ziua acelei legi ordonanța nu mai are ce pierde
 *    (OUG 32/2015, respinsă în 2020 și „abrogată” în 2021), iar portalul trece uneori și legea de respingere ca abrogare;
 *  - o lege de aprobare care poartă direct starea „abrogat” (status_source 'ordinance') fără o ordonanță abrogată în
 *    spate (status_by lipsă, inexistent sau cu altă stare).
 * Restul (o abrogare a ordonanței confirmată, nu contestată) îl aplică paginile, fail-closed.
 */
export function statusProblems(db, limit = 5) {
  const list = (a) => a.map((s) => `'${s}'`).join(',');
  const out = [];
  const push = (s) => out.length < limit && out.push(s);
  const bad = db
    .prepare(`SELECT id, slug, status, text_policy FROM acts WHERE status NOT IN (${list(STATUS_VALUES)}) OR text_policy NOT IN (${list(TEXT_POLICIES)}) LIMIT ?`)
    .all(limit);
  for (const r of bad) push(`valoare necunoscută în acts ${r.id} (${r.slug}): ${r.status}/${r.text_policy}`);

  const dataYear = Number(String(db.prepare("SELECT value FROM meta WHERE key = 'data_date'").get()?.value || '').slice(0, 4)) || null;
  const rows = db.prepare(`SELECT a.id, a.slug, a.kind, a.status, a.status_source, a.status_by, a.status_from, o.id AS by_id, o.kind AS by_kind
    FROM acts a LEFT JOIN acts o ON o.id = a.status_by WHERE a.status IN (${list(Object.keys(V16))})`);
  for (const r of rows.iterate()) {
    if (out.length >= limit) break;
    const rule = V16[r.status];
    const at = `acts ${r.id} (${r.slug}), ${r.status}`;
    if (!rule.kinds.includes(r.kind)) push(`${at}: tipul ${r.kind} nu poate avea starea (doar ${rule.kinds.join(', ')})`);
    else if (![rule.source].flat().includes(r.status_source)) push(`${at}: status_source = ${r.status_source ?? 'NULL'}, aștept ${[rule.source].flat().join(' sau ')}`);
    else if (rule.by === 'null' && r.status_by != null) push(`${at}: status_by = ${r.status_by}, aștept NULL`);
    else if (rule.by !== 'null' && r.status_by != null && r.by_id == null) push(`${at}: status_by = ${r.status_by} nu există`);
    else if (rule.by === 'ordinance' && !(r.status_source === 'decree' ? APPROVED_DECREE : APPROVED_ORDINANCE).includes(r.by_kind))
      push(`${at}: status_by trebuie să fie ${r.status_source === 'decree' ? 'un decret sau decret-lege' : 'o OUG sau OG'} (am ${r.by_kind ?? 'NULL'})`);
    else if (rule.by === 'law' && r.by_kind !== 'lege') push(`${at}: status_by trebuie să fie o lege (am ${r.by_kind ?? 'NULL'})`);
    else if (r.status === 'expirat') {
      const m = /^(\d{4})-12-31$/.exec(r.status_from || '');
      if (!m) push(`${at}: status_from = ${r.status_from ?? 'NULL'}, aștept 31 decembrie (AAAA-12-31)`);
      else if (dataYear && Number(m[1]) >= dataYear) push(`${at}: expirat la ${r.status_from}, dar data_date e din ${dataYear}`);
    }
  }

  const hasConfidence = db.prepare('PRAGMA table_info(relations)').all().some((c) => c.name === 'confidence');
  if (hasConfidence && out.length < limit) {
    const repealed = db
      .prepare(`SELECT a.id, a.slug, a.status FROM acts a WHERE a.status IN (${list(Object.keys(V16))}) AND EXISTS (SELECT 1 FROM relations r
        WHERE r.to_id = a.id AND r.effect = 'abroga' AND r.scope = 'total' AND r.confidence = 'confirmed'
        AND NOT (a.status = 'respins' AND (r.from_id = a.status_by OR r.published_on >= a.status_from))) LIMIT ?`)
      .all(limit);
    for (const r of repealed) push(`acts ${r.id} (${r.slug}): starea ${r.status}, dar actul are o abrogare totală confirmată (trebuie abrogat)`);
  }

  const ord = db
    .prepare(`SELECT a.id, a.slug, a.status_by, o.id AS ord_id, o.slug AS ord_slug, o.status AS ord_status FROM acts a
      LEFT JOIN acts o ON o.id = a.status_by
      WHERE a.status_source = 'ordinance' AND a.status = 'abrogat' AND (o.id IS NULL OR o.status <> 'abrogat') LIMIT ?`)
    .all(limit);
  for (const r of ord)
    push(
      r.ord_id == null
        ? `acts ${r.id} (${r.slug}): lege de aprobare abrogată, dar ordonanța din status_by (${r.status_by ?? 'NULL'}) nu există`
        : `acts ${r.id} (${r.slug}): lege de aprobare abrogată, dar ordonanța ${r.ord_slug} are starea ${r.ord_status}`,
    );
  return out;
}
