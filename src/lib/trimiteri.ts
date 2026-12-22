import fs from 'node:fs/promises';
import path from 'node:path';
import type { TrimiteriData, VerifiedBillRow, VerifiedConflictRow } from './trimiteri-shared';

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
