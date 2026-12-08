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
  findings: VerifiedBillRow[];
  conflicts: VerifiedConflictRow[];
}

/**
 * Întoarce exclusiv erorile și conflictele VERIFICATE PE PDF pentru un slug de proiect (`/camera/[slug]` sau `/legi/[slug]`).
 * Nu expune niciodată semnalări neverificate individual.
 */
export async function getVerifiedBillNotices(slug: string): Promise<BillTrimiteriNotices | null> {
  const data = await getTrimiteriData();
  if (!data) return null;
  const findings = (data.verified_rows?.bills ?? []).filter((r) => r.bs === slug);
  const conflicts = (data.verified_rows?.conflicts ?? []).filter((c) => c.bills.some((b) => b.slug === slug));
  if (!findings.length && !conflicts.length) return null;
  return { findings, conflicts };
}
