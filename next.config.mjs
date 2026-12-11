import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Build ID din cod, nu aleator. Next scrie ID-ul în fiecare pagină, așa că un ID nou la fiecare build făcea ca toate cele
// ~17.000 de fișiere să pară schimbate, iar publicarea le urca din nou pe ~9.400 în fiecare zi (11 decembrie 2026). Cu
// ID-ul legat de cod, o zi fără schimbări de cod urcă doar paginile ale căror date s-au schimbat. Codul înseamnă src/
// și ce schimbă pachetele trimise browserului (dependențele, configurațiile); datele din data/ nu intră.
function codeHash() {
  const h = createHash('sha256');
  const add = (p) => {
    h.update(p);
    h.update(fs.readFileSync(p));
  };
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else add(p);
    }
  };
  walk('src');
  for (const f of ['package-lock.json', 'next.config.mjs', 'postcss.config.mjs', 'tsconfig.json']) if (fs.existsSync(f)) add(f);
  return h.digest('hex').slice(0, 21);
}

// Rularea zilnică nu schimbă codul, iar verificarea tipurilor (~20 s) se face la fiecare commit; acolo build-ul o sare
// (SKIP_BUILD_CHECKS=1, pus de scripts/straja-daily.mjs doar pentru pasul de build).
const skipChecks = process.env.SKIP_BUILD_CHECKS === '1';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Site static: `next build` scrie paginile în out/, de unde le servește Cloudflare.
  output: 'export',
  images: { unoptimized: true },
  // Permite un build de producție în paralel cu `next dev`, fără să-și calce fișierele.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  generateBuildId: async () => codeHash(),
  typescript: { ignoreBuildErrors: skipChecks },
  eslint: { ignoreDuringBuilds: skipChecks },
};

export default nextConfig;
