// Exportul bibliotecii de acte (.cache/acte-site-export.ndjson.gz), așa cum îl descarcă o dată pe generație pasul
// „Legăturile spre acte” (scripts/acte-links.mjs): un act pe rând, cu titlul, emitentul, data, Monitorul Oficial și
// starea, fără text. Aici doar îl citim, fără cereri; îl folosesc scripts/straja-oug.mjs și scripts/straja-guvern.mjs.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const EXPORT_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.cache', 'acte-site-export.ndjson.gz');

/**
 * Actele pentru care `keep(act)` e adevărat, cu generația și ziua datelor; null dacă exportul nu e pe disc.
 * @param {(act: any) => boolean} keep
 * @returns {Promise<null | { generation: number|null, dataDate: string|null, acts: any[] }>}
 */
export async function readActeExport(keep, file = EXPORT_FILE) {
  if (!fs.existsSync(file)) return null;
  const out = { generation: null, dataDate: null, acts: [] };
  const lines = readline.createInterface({ input: fs.createReadStream(file).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line) continue;
    const a = JSON.parse(line);
    if (a.kind === 'acte-site-export') {
      out.generation = a.generation ?? null;
      out.dataDate = a.data_date ?? null;
    } else if (a.slug && keep(a)) out.acts.push(a);
  }
  return out;
}
