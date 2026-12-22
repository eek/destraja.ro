import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// Copia locală a arhivei destraja.ro/acte (meta.sqlite + shard-urile de blob-uri), adusă de pe VM-ul de căutare de
// scripts/trimiteri/sync-acte.mjs. Nu e `.cache/acte`: acolo stau fișierele de lansare ale serverului actelor.
export const ACTE_DIR = process.env.TRIMITERI_ACTE_DIR || path.join(ROOT, '.cache/acte-arhiva');
export const DATA_DIR = path.join(ROOT, 'data');
/** Arhiva mică din teste: articole tăiate din documentele reale (scripts/trimiteri/fixtures/build.mjs). */
export const TEST_ACTE_DIR = path.join(ROOT, 'scripts/trimiteri/fixtures/acte');
/** Câteva proiecte reale, cu formă ca în data/ (citari, texts, cdep, senat-bills). */
export const TEST_DATA_DIR = path.join(ROOT, 'scripts/trimiteri/fixtures/data');

/** Există o generație folosibilă (`current/` sau `gen-<n>/` cu meta.sqlite) și shard-urile de blob-uri? */
export function hasActeArchive(dir = ACTE_DIR) {
  if (!fs.existsSync(path.join(dir, 'blobs'))) return false;
  if (fs.existsSync(path.join(dir, 'current', 'meta.sqlite'))) return true;
  try {
    return fs.readdirSync(dir).some((n) => /^gen-\d+$/.test(n) && fs.existsSync(path.join(dir, n, 'meta.sqlite')));
  } catch {
    return false;
  }
}

// Toate artefactele generate de motorul `trimiteri` stau în `.cache/trimiteri/` (ignorat în git și neatins de `next build`,
// care folosește `out/` pentru exportul static Cloudflare).
export const TRIMITERI_CACHE_DIR = path.join(ROOT, '.cache/trimiteri');
export const TRIMITERI_AKN_DIR = path.join(TRIMITERI_CACHE_DIR, 'akn');

// Registrele auditate manual (legislație, proiecte pe PDF, conflicte pe PDF) sunt surse de adevăr versionate în git.
export const TRIMITERI_AUDIT_DIR = path.join(ROOT, 'scripts/trimiteri/audits');

/** Rezolvă un registru de audit manual: preferă copia versionată din `scripts/trimiteri/audits/`, cu fallback în `cacheDir`. */
export function resolveAuditFile(filename, cacheDir = TRIMITERI_CACHE_DIR) {
  const versioned = path.join(TRIMITERI_AUDIT_DIR, filename);
  if (fs.existsSync(versioned)) return versioned;
  return path.join(cacheDir, filename);
}
