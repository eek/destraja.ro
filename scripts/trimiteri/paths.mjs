import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const ACTE_DIR = path.join(ROOT, '.cache/acte');
export const DATA_DIR = path.join(ROOT, 'data');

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
