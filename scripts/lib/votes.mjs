// Ce spune un vot din plen și verificarea fișierelor data/votes, pentru scripts/straja-votes.mjs. Voturile sunt despre
// oameni cu nume: un fișier care nu se adună, un vot pus pe două proiecte sau unul de dinaintea proiectului nu se scrie.

/** Câte locuri are fiecare cameră în legislatura 2024–2028; la o ședință comună, amândouă. */
export const SEATS = { cdep: 331, senat: 134 };

const KEYS = ['pentru', 'contra', 'abtineri', 'nuAuVotat'];
/** Votul din lista nominală → coloana totalurilor; „fără vot” (listat de Senat, fără niciun X) nu e printre prezenți. */
const COLUMN = { pentru: 'pentru', contra: 'contra', abtinere: 'abtineri', 'nu a votat': 'nuAuVotat' };

/** Totalurile pe grupuri, numărate din lista nominală, în ordinea primei apariții. */
export function partiesOf(members) {
  const out = new Map();
  for (const m of members) {
    const key = COLUMN[m.vot ?? m.vote];
    if (!key) continue;
    const party = m.partid ?? m.party;
    const p = out.get(party) ?? { party, pentru: 0, contra: 0, abtineri: 0, nuAuVotat: 0, prezenti: 0 };
    p[key]++;
    p.prezenti++;
    out.set(party, p);
  }
  return [...out.values()];
}

/** Tabelul pe grupuri se adună exact la totalurile votului. */
export const addsUp = (parties, totals) => [...KEYS, 'prezenti'].every((k) => parties.reduce((n, p) => n + p[k], 0) === totals[k]);

const REJECTING_LAW = /^(legea|proiectul de lege) pentru respingerea ordonan/i;
/**
 * Întrebarea și rezultatul unui vot, din subiectul lui și din rândul fișei. O ordonanță se poate respinge printr-o lege
 * („legea pentru respingerea ordonantei adoptata de Senat”, PL-x 518/2024): legea a trecut, dar „pentru” înseamnă pentru
 * respingere, iar proiectul de aprobare a fost respins. „respingere” singur pe rând (o moțiune care n-a trecut) nu e un
 * rezultat.
 */
export function voteMeaning(subject, action = '') {
  if (REJECTING_LAW.test(action)) return { question: 'respingere', result: /\badoptat/i.test(action) ? 'respins' : null };
  return {
    question: /respingere/i.test(subject ?? '') ? 'respingere' : 'adoptare',
    result: /\brespins/i.test(action) ? 'respins' : /\badoptat/i.test(action) ? 'adoptat' : /majoritat/i.test(action) ? 'fara-majoritate' : null,
  };
}
/** Ce nu se potrivește într-un vot, ca listă de fraze; goală când votul e bun de publicat. */
export function voteProblems(v) {
  const out = [];
  const t = v.totals;
  if (KEYS.reduce((n, k) => n + t[k], 0) !== t.prezenti) out.push('totalurile nu se adună la cei prezenți');
  if (!addsUp(v.parties, t)) out.push('grupurile nu se adună la totaluri');
  if (!addsUp(partiesOf(v.members), t)) out.push('lista nominală nu se adună la totaluri');
  const seats = v.joint ? SEATS.cdep + SEATS.senat : SEATS[v.chamber];
  if (Math.max(t.prezenti, v.members.length) > seats) out.push(`${Math.max(t.prezenti, v.members.length)} de parlamentari, iar locuri sunt ${seats}`);
  const seen = new Set();
  for (const m of v.members) if (seen.size === seen.add(m.mp).size) out.push(`${m.name} apare de două ori`);
  if (v.result === 'adoptat' && v.question === 'adoptare' && t.pentru <= t.contra) out.push('adoptat cu mai multe voturi contra decât pentru');
  if (v.result === 'respins' && v.question === 'respingere' && t.pentru <= t.contra) out.push('respingere adoptată cu mai multe voturi contra decât pentru');
  return out;
}

/**
 * Toate fișierele din data/votes, cu proiectele lor: `files` = [{ slug, page, votes }], `bills` = Map(slug → { page,
 * registered }) cu paginile de acum și ziua (YYYY-MM-DD) înainte de care proiectul nu putea fi votat în camera lui.
 */
export function votesProblems(files, bills) {
  const out = [];
  const owner = new Map();
  for (const f of files) {
    const bill = bills.get(f.slug);
    if (!bill) out.push(`${f.slug}: fișierul nu e al niciunui proiect cu pagină`);
    else if (bill.page !== f.page) out.push(`${f.slug}: scrie pagina ${f.page}, dar proiectul e la ${bill.page}`);
    for (const v of f.votes) {
      const name = `${f.slug}, votul ${v.chamber} ${v.id} din ${v.date}`;
      for (const p of voteProblems(v)) out.push(`${name}: ${p}`);
      if (bill?.registered && v.chamber === bill.chamber && v.date < bill.registered) out.push(`${name}: dinaintea înregistrării proiectului (${bill.registered})`);
      const key = `${v.chamber}:${v.id}`;
      if (owner.has(key)) out.push(`${name}: e și la ${owner.get(key)}`);
      else owner.set(key, f.slug);
    }
  }
  return out;
}

/** Proiectele cu pagină, pentru votesProblems: rândurile Camerei fără legătură cu Senatul și proiectele Senatului. */
export function voteBills(chamberRows, senatBills) {
  const iso = (d) => d?.split('-').reverse().join('-') ?? null;
  return new Map([
    ...chamberRows.filter((r) => !r.senat).map((r) => [r.slug, { page: `/camera/${r.slug}`, chamber: 'cdep', registered: r.inregistrat }]),
    ...senatBills.map((b) => [b.slug, { page: `/legi/${b.slug}`, chamber: 'senat', registered: iso(b.timeline?.find((t) => /înregistrat la senat/i.test(t.action))?.date) }]),
  ]);
}
