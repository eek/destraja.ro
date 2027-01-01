// Ce se întâmplă cu un caz care iese de pe /trimiteri: pagina lui (/trimiteri/bc-0055) rămâne, cu ultima dovadă publicată,
// ca linkurile trimise să nu dea 404. Scrise de build-site-data.mjs în data/trimiteri-incheiate.json; le citește
// src/lib/trimiteri.ts (getClosedCases), iar tipurile sunt în src/lib/trimiteri-closed.ts.

const GROUPS = ['broken', 'bills', 'cycles', 'conflicts'];
const empty = () => ({ cases: {}, verified_rows: Object.fromEntries(GROUPS.map((g) => [g, []])) });
const idsOf = (rows) => new Set(GROUPS.flatMap((g) => (rows?.[g] ?? []).map((r) => r.id)));

/** Aceeași prevedere, cu măcar două dintre aceleași proiecte: când unul iese, suprapunerea rămasă primește alt număr. */
function replacement(c, conflicts) {
  const mine = new Set(c.bills.map((b) => b.slug));
  const common = (x) => x.bills.filter((b) => mine.has(b.slug)).length;
  return conflicts
    .filter((x) => x.id !== c.id && x.target_slug === c.target_slug && x.target_unit === c.target_unit && common(x) >= 2)
    .sort((a, b) => common(b) - common(a))[0]?.id;
}

/**
 * @param old      arhiva de până azi (sau null)
 * @param before   verified_rows publicate data trecută
 * @param now      verified_rows de azi
 * @param confirmed  numerele pe care registrele le socotesc și azi adevărate; un caz care nu mai e printre ele e „retras”
 * @param held     numerele oprite azi de case-checks.mjs: tot „retras”, până trec verificările
 * @param day      ziua de azi (ISO)
 */
export function closeCases({ old, before, now, confirmed, held = new Set(), day }) {
  const out = structuredClone(old ?? empty());
  const live = idsOf(now);
  const drop = (id) => {
    for (const g of GROUPS) out.verified_rows[g] = out.verified_rows[g].filter((r) => r.id !== id);
  };
  for (const g of GROUPS)
    for (const r of before?.[g] ?? []) {
      if (live.has(r.id) || out.cases[r.id]) continue;
      const next = g === 'conflicts' ? replacement(r, now.conflicts ?? []) : undefined;
      out.cases[r.id] = { on: day, why: next ? 'inlocuit' : 'incheiat', ...(next ? { next } : {}) };
      out.verified_rows[g].push(r);
    }
  for (const [id, c] of Object.entries(out.cases)) {
    // Un caz care apare din nou e iar pe listă.
    if (live.has(id)) {
      delete out.cases[id];
      drop(id);
    } else if (!confirmed.has(id) || held.has(id)) {
      out.cases[id] = { on: c.on, why: 'retras' };
      drop(id);
    } else if (c.next && !live.has(c.next)) {
      // Și înlocuitorul a ieșit între timp: urmează-l pe al lui, dacă are, altfel cazul e încheiat.
      const further = out.cases[c.next]?.next;
      out.cases[id] = further && live.has(further) ? { on: c.on, why: 'inlocuit', next: further } : { on: c.on, why: 'incheiat' };
    }
  }
  return out;
}
