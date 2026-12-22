// Codul serverului într-un singur fișier, fără dependențe npm la rulare (tools/release.mjs îl urcă pe VM).

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ACTE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// scripts/trimiteri/resolver.mjs pornește citirea fișierelor .ts ale site-ului; în pachet ele sunt deja incluse, iar
// fișierul pe care l-ar încărca nu există pe VM.
const noTsHook = {
  name: 'fara-ts-resolve',
  setup(build) {
    build.onResolve({ filter: /^node:module$/ }, ({ importer }) => (importer.endsWith('/scripts/trimiteri/resolver.mjs') ? { path: 'register', namespace: 'gol' } : null));
    build.onLoad({ filter: /.*/, namespace: 'gol' }, () => ({ contents: 'export const register = () => {};' }));
  },
};

export async function bundleServer(outfile) {
  const esbuild = await import('esbuild');
  await esbuild.build({
    entryPoints: [path.join(ACTE, 'server.mjs')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    outfile,
    legalComments: 'none',
    // Fără id și oră: --if-changed compară fișierele, iar versiunea e în manifest.json.
    banner: { js: '// construit de acte-server/tools/release.mjs' },
    logLevel: 'warning',
    plugins: [noTsHook],
  });
}
