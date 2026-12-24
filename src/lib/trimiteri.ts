import fs from 'node:fs/promises';
import path from 'node:path';
import type { TrimiteriData, VerifiedBillRow, VerifiedConflictRow } from './trimiteri-shared';
import { caseProofs, caseRows, findReference } from './trimiteri-cases';
import type { CaseProofs, CaseRow } from './trimiteri-list';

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

/** Cazurile de pe /trimiteri, din datele publicate. */
export function getCases(): Promise<Cases> {
  cases ??= (async () => {
    const data = await getTrimiteriData();
    return data ? casesOf(data, await getLawTitles()) : { rows: [], proofs: {} };
  })();
  return cases;
}
