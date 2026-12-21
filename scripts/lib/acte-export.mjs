// Exportul public al bibliotecii destraja.ro/acte (contractul, §12): un rând pe act, cu titlu, Monitor, date și stare.
// Îl folosesc scripts/acte-links.mjs și scripts/straja-mo.mjs; o singură copie în .cache, descărcată când se schimbă ETag-ul.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';

export const EXPORT_URL = process.env.ACTE_EXPORT_URL || 'https://destraja.ro/acte/date/site-export.ndjson.gz';
export const exportFile = (root) => path.join(root, '.cache', 'acte-site-export.ndjson.gz');

/** Aduce exportul dacă s-a schimbat. Nu aruncă: întoarce ce s-a întâmplat, iar copia veche rămâne. */
export async function refreshExport(root, { offline = false, url = EXPORT_URL } = {}) {
  if (offline) return 'offline';
  const file = exportFile(root);
  const etagFile = file.replace(/\.ndjson\.gz$/, '.etag');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const etag = fs.existsSync(file) && fs.existsSync(etagFile) ? fs.readFileSync(etagFile, 'utf8').trim() : null;
  const headers = { 'User-Agent': 'destraja-acte-links/1 (+https://destraja.ro)', ...(etag ? { 'If-None-Match': etag } : {}) };
  try {
    // Serverul nu răspunde cu 304 la acest fișier: întâi HEAD, iar cele 20 MB doar când s-a schimbat ETag-ul.
    if (etag) {
      const head = await fetch(url, { method: 'HEAD', headers, signal: AbortSignal.timeout(60_000) });
      if (head.status === 304 || (head.ok && head.headers.get('etag') === etag)) return 'neschimbat';
    }
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(180_000) });
    if (res.status === 304) return 'neschimbat';
    if (!res.ok) return `HTTP ${res.status}`;
    const buf = Buffer.from(await res.arrayBuffer());
    zlib.gunzipSync(buf.subarray(0, Math.min(buf.length, 1 << 20)), { finishFlush: zlib.constants.Z_SYNC_FLUSH });
    fs.writeFileSync(`${file}.part`, buf);
    fs.renameSync(`${file}.part`, file);
    const tag = res.headers.get('etag');
    if (tag) fs.writeFileSync(etagFile, tag);
    else fs.rmSync(etagFile, { force: true });
    return `descărcat (${(buf.length / 1e6).toFixed(1)} MB)`;
  } catch (e) {
    return `eroare: ${e.message}`;
  }
}

/** Întâi antetul ({ generation, data_date, count }), apoi actele, pe rând. */
export async function* readExport(root) {
  const rl = readline.createInterface({ input: fs.createReadStream(exportFile(root)).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  let first = true;
  for await (const line of rl) {
    if (!line) continue;
    const row = JSON.parse(line);
    if (first && row.kind !== 'acte-site-export') yield { kind: 'acte-site-export', generation: null, data_date: null };
    first = false;
    yield row;
  }
}
