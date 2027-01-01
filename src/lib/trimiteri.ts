import fs from 'node:fs/promises';
import path from 'node:path';
import type { TrimiteriData, VerifiedBillRow, VerifiedConflictRow } from './trimiteri-shared';
import { caseProofs, caseRows, findReference } from './trimiteri-cases';
import { KINDS, type CaseProof, type CaseProofs, type CaseRow } from './trimiteri-list';
import { NO_CLOSED, type ClosedCase, type ClosedCases } from './trimiteri-closed';
import { caseFix, caseKeys, withFix, type Corrections } from './trimiteri-fixes';

export * from './trimiteri-shared';

let cache: TrimiteriData | null = null;

export async function getTrimiteriData(): Promise<TrimiteriData | null> {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(path.join(process.cwd(), 'data/trimiteri.json'), 'utf8');
    cache = JSON.parse(raw) as TrimiteriData;
    return cache;
  } catch {
    return null;
  }
}

export interface BillTrimiteriNotices {
  /** Greșeli: legea era deja așa când proiectul a fost depus. */
  findings: VerifiedBillRow[];
  /** Proiectul era corect la depunere; o lege de după a schimbat textul la care se referă. */
  overtaken: VerifiedBillRow[];
  conflicts: VerifiedConflictRow[];
}

/**
 * Întoarce exclusiv greșelile, depășirile și conflictele VERIFICATE PE PDF pentru pagina unui proiect (`/camera/<slug>` sau `/legi/<slug>`).
 * Nu expune niciodată semnalări neverificate individual.
 */
export async function getVerifiedBillNotices(pagePath: string): Promise<BillTrimiteriNotices | null> {
  const data = await getTrimiteriData();
  if (!data) return null;
  // După pagină, nu după slug: un proiect al Camerei cu pereche la Senat apare pe pagina Senatului (bp / bill_path).
  const rows = (data.verified_rows?.bills ?? []).filter((r) => r.bp === pagePath);
  const findings = rows.filter((r) => !r.dp);
  const overtaken = rows.filter((r) => r.dp);
  const conflicts = (data.verified_rows?.conflicts ?? []).filter((c) => c.bills.some((b) => b.bill_path === pagePath));
  if (!rows.length && !conflicts.length) return null;
  return { findings, overtaken, conflicts };
}

const readJson = async <T>(file: string): Promise<T | null> => {
  try {
    return JSON.parse(await fs.readFile(path.join(process.cwd(), 'data', file), 'utf8')) as T;
  } catch {
    return null;
  }
};

/** Titlurile oficiale ale legilor, pentru cele care n-au încă un nume scris de mână. */
export const getLawTitles = async () => (await readJson<Record<string, { n?: string | null } | null>>('trimiteri-refs.json')) ?? {};

export interface Cases {
  rows: CaseRow[];
  proofs: CaseProofs;
}

/** Rândurile listei și dovada fiecărui caz, cu ce vrea proiectul (din analiza lui); le cere și scripts/trimiteri/build-site-data.mjs. */
export async function casesOf(data: Pick<TrimiteriData, 'verified_rows'>, titles: Awaited<ReturnType<typeof getLawTitles>>): Promise<Cases> {
  const wants = new Map<string, string>();
  const texts = new Map<string, string>();
  await Promise.all(
    data.verified_rows.bills.map(async (r) => {
      const analysis = await readJson<{ consensus?: { plainTitle?: string } }>(`analyses/${r.bs}.json`);
      if (analysis?.consensus?.plainTitle) wants.set(r.bs, analysis.consensus.plainTitle);
      // Forma din care e citatul („forma_senat_se325.pdf” → forma_senat.txt).
      const form = r.pdf.match(/^forma_[a-z]+/)?.[0];
      texts.set(r.id, form ? await fs.readFile(path.join(process.cwd(), 'data/texts', r.bs, `${form}.txt`), 'utf8').catch(() => '') : '');
    }),
  );
  return {
    rows: caseRows(data, titles),
    proofs: caseProofs(data, (r) => findReference(r, texts.get(r.id) ?? ''), (slug) => wants.get(slug)),
  };
}

let cases: Promise<Cases> | null = null;

/** Cazurile de pe /trimiteri, din datele publicate, cu textul corectat unde îl știm sigur. */
export function getCases(): Promise<Cases> {
  cases ??= (async () => {
    const data = await getTrimiteriData();
    if (!data) return { rows: [], proofs: {} };
    const [{ rows, proofs }, fixes] = await Promise.all([casesOf(data, await getLawTitles()), readJson<Corrections>('trimiteri-corecturi.json')]);
    for (const [id, key] of caseKeys(data)) {
      const c = fixes?.cazuri[id];
      if (c?.cheie === key) proofs[id] = withFix(proofs[id], caseFix(c));
    }
    return { rows, proofs };
  })();
  return cases;
}

let closed: Promise<Cases & { info: ClosedCases['cases'] }> | null = null;

/** Cazurile ieșite de pe listă, cu ultima lor dovadă (src/lib/trimiteri-closed.ts). */
export function getClosedCases() {
  closed ??= (async () => {
    const data = (await readJson<ClosedCases>('trimiteri-incheiate.json')) ?? NO_CLOSED;
    return { ...(await casesOf(data, await getLawTitles())), info: data.cases };
  })();
  return closed;
}

/** Toate numerele care au pagină: cazurile de azi și cele ieșite de pe listă. */
export async function getCaseIds(): Promise<string[]> {
  const [{ rows }, { info }] = await Promise.all([getCases(), getClosedCases()]);
  return [...new Set([...rows.map((r) => r.id), ...Object.keys(info)])];
}

/** Cazul de pe pagina lui; `row` lipsește la unul retras, a cărui dovadă nu se mai arată. */
export async function getCase(id: string): Promise<{ row?: CaseRow; proof?: CaseProof; closed?: ClosedCase } | null> {
  const { rows, proofs } = await getCases();
  const row = rows.find((r) => r.id === id);
  if (row) return { row, proof: proofs[id] };
  const old = await getClosedCases();
  const info = Object.hasOwn(old.info, id) ? old.info[id] : undefined;
  return info ? { row: old.rows.find((r) => r.id === id), proof: old.proofs[id], closed: info } : null;
}

/** Paginile proiectelor și legea pe care le atinge un caz, ca să găsim cazurile din apropiere. */
const touches = (data: TrimiteriData) =>
  new Map<string, { pages: readonly string[]; law: string }>([
    ...data.verified_rows.broken.map((r) => [r.id, { pages: [], law: r.ss }] as const),
    ...data.verified_rows.cycles.map((r) => [r.id, { pages: [], law: r.ns[0].s }] as const),
    ...data.verified_rows.bills.map((r) => [r.id, { pages: [r.bp], law: r.ts }] as const),
    ...(data.verified_rows.conflicts ?? []).map((c) => [c.id, { pages: c.bills.map((b) => b.bill_path), law: c.target_slug }] as const),
  ]);

/** Alte cazuri din aceleași proiecte, apoi din aceeași lege. */
export async function getNearbyCases(id: string, max = 5): Promise<CaseRow[]> {
  const [data, { rows }] = await Promise.all([getTrimiteriData(), getCases()]);
  if (!data) return [];
  const map = touches(data);
  const own = map.get(id);
  if (!own) return [];
  const near = (r: CaseRow) => {
    const t = map.get(r.id);
    return !t || r.id === id ? 0 : t.pages.some((p) => own.pages.includes(p)) ? 2 : t.law === own.law ? 1 : 0;
  };
  return rows
    .filter(near)
    .sort((a, b) => near(b) - near(a))
    .slice(0, max);
}

/**
 * Cazurile unui proiect, pentru capul paginii lui: întâi greșelile, apoi suprapunerile, la urmă ce a depășit o lege nouă.
 * `others`: celelalte proiecte dintr-o suprapunere.
 */
const ON_BILL = ['proiect', 'loc', 'depasit', 'lege'] as const satisfies readonly (typeof KINDS)[number][];
export async function getBillCases(pagePath: string): Promise<(CaseRow & { others: string[] })[]> {
  const [data, { rows }] = await Promise.all([getTrimiteriData(), getCases()]);
  if (!data) return [];
  const map = touches(data);
  const overlaps = new Map((data.verified_rows.conflicts ?? []).map((c) => [c.id, c.bills.filter((b) => b.bill_path !== pagePath).map((b) => b.bill_id)]));
  return rows
    .filter((r) => map.get(r.id)?.pages.includes(pagePath))
    .map((r) => ({ ...r, others: overlaps.get(r.id) ?? [] }))
    .sort((a, b) => ON_BILL.indexOf(a.kind) - ON_BILL.indexOf(b.kind));
}
