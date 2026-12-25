// Actele abrogate dintre cele pe care le schimbă proiectele: data/acte-abrogate.json, pentru rândul de pe pagina proiectului
// („Legea nr. 50/1991 a fost abrogată de la 25 august 2026 prin Legea nr. 169/2026.”, src/lib/act-abrogat.ts). Doar din starea
// actului în biblioteca destraja.ro/acte, fără rețea și fără modele. Îl scrie straja-baseline.mjs, la sfârșitul rulării.
//
// Un act fără stare sigură nu apare în fișier, deci pagina nu spune nimic despre el. Ziua e cea din care se aplică abrogarea,
// nu cea în care a apărut legea care abrogă: între ele pot trece luni (Legea nr. 169/2026) sau ani (Legea nr. 196/2016).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTE_DIR, hasActeArchive } from '../trimiteri/paths.mjs';
import { createBlameTracer } from '../trimiteri/redirect.mjs';
import { buildActIndex } from '../trimiteri/resolver.mjs';
import { openStore } from '../trimiteri/store.mjs';
import { writeFileAtomic } from './atomic.mjs';
import { contractAtLeast } from './contract-acte.mjs';
import { findAct, openArchive, repealFell } from './lege-arhiva.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASELINE_DIR = path.join(ROOT, 'data', 'baseline');
const OUT = path.join(ROOT, 'data', 'acte-abrogate.json');

/**
 * Abrogarea unui act: { by, on, published }, sau null când actul nu e abrogat ori nu știm sigur. `on` null: abrogat, dar ziua
 * nu reiese din lege. O abrogare care se aplică abia de la o zi viitoare are ziua aceea.
 * - `status`: { status, by, from } din bibliotecă; `trace`: abrogarea citită din textul legii (createBlameTracer);
 * - `pending`: abrogarea sigură care se aplică abia mai târziu: { by, on, published };
 * - `dated`: în datele cu contractul 1.14 sau mai nou `status_from` e chiar ziua aplicării. Înainte era uneori ziua publicării,
 *   deci luăm doar ziua din textul legii și, fără ea, nu spunem nimic.
 */
export function repealOf({ status, trace, pending = null, dated, today }) {
  if (status?.status !== 'abrogat') return dated && pending ? pending : null;
  const later = trace.broken_on > today;
  // Un act schimbat mult după „abrogare”, sau abrogat de o ordonanță căzută: starea greșește.
  if (trace.repeal_suspect && !later) return null;
  const on = dated ? (status.from ?? null) : trace.broken_on;
  if (!on && !dated) return null;
  return { by: trace.broken_by_id ?? status.by ?? null, on, published: trace.published_on ?? null };
}

/** Actele abrogate din lista `acts` ({ tipAct, numar, an }), după cheia din bază („LEGE 50/1991”). */
function repealedActs(acts, dir) {
  const archive = openArchive(dir);
  const store = openStore(dir);
  try {
    const meta = Object.fromEntries(store.meta.prepare('SELECT key, value FROM meta').all().map((r) => [r.key, r.value]));
    const index = buildActIndex(store.meta);
    const tracer = createBlameTracer(store, index);
    const dated = contractAtLeast(meta.contract, 14);
    const qPending = dated
      ? store.meta.prepare(
          `SELECT r.from_id AS "by", r.effective_on AS "on", r.published_on AS published FROM relations r JOIN acts a ON a.id = r.from_id
           WHERE r.to_id = ? AND r.effect = 'abroga' AND r.scope = 'total' AND r.confidence = 'confirmed' AND r.effective_on > ?
             AND coalesce(a.status, '') NOT IN ('respins', 'abrogat') ORDER BY r.effective_on LIMIT 1`,
        )
      : null;
    const out = {};
    for (const [key, wanted] of [...acts].sort(([a], [b]) => a.localeCompare(b, 'ro'))) {
      const found = findAct(archive, wanted);
      const act = found && index.getAct(found.id);
      if (!act) continue;
      const repeal = repealOf({ status: index.effectiveStatusOf(act), trace: tracer.traceActBreak(act, meta.data_date), pending: qPending?.get(act.id, meta.data_date) ?? null, dated, today: meta.data_date });
      if (!repeal) continue;
      const by = repeal.by ? index.getAct(repeal.by) : null;
      if (by && repealFell(act, by)) continue;
      const named = (x) => ({ slug: x.slug, cite: index.adoptingActOf(x)?.cite ?? x.cite });
      out[key] = { ...named(act), by: by && named(by), on: repeal.on, published: repeal.published };
    }
    return { generation: Number(meta.generation) || null, data_date: meta.data_date, acts: out };
  } finally {
    store.close();
    archive.close?.();
  }
}

/** Scrie data/acte-abrogate.json pentru actele din bazele proiectelor. Fără copia bibliotecii, fișierul rămâne cum e. */
export function writeRepealedActs({ dir = ACTE_DIR, baselines = BASELINE_DIR, out = OUT } = {}) {
  if (!hasActeArchive(dir)) return null;
  const acts = new Map();
  for (const f of fs.readdirSync(baselines)) {
    if (!f.endsWith('.json')) continue;
    for (const a of JSON.parse(fs.readFileSync(path.join(baselines, f), 'utf8')).acts ?? []) acts.set(`${a.tipAct} ${a.numar}/${a.an}`, a);
  }
  const data = repealedActs(acts, dir);
  const json = `${JSON.stringify({ schema: 1, ...data }, null, 1)}\n`;
  if (!fs.existsSync(out) || fs.readFileSync(out, 'utf8') !== json) writeFileAtomic(out, json);
  return data;
}
