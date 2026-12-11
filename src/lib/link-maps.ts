import fs from 'node:fs/promises';
import path from 'node:path';
import { getAllBills } from './bills';
import { getCdepSlugs } from './cdep';
import { canonicalPath } from './cross-chamber';
import { EMPTY_MAPS, type LinkMaps } from './linkify';
import { getIdIndex } from './open-data';

// Ce putem lega la build (src/lib/linkify.ts): actele cu pagină în biblioteca /acte, din data/acte-links.json (scris de
// scripts/acte-links.mjs în rularea zilnică), și numerele proiectelor care au pagină pe site, din indexul numerelor
// (același ca /date/index-id.json). Fără fișier sau fără index, textele rămân cum sunt.

let maps: Promise<LinkMaps> | null = null;

async function actMap(): Promise<Record<string, string>> {
  try {
    const file = JSON.parse(await fs.readFile(path.join(process.cwd(), 'data', 'acte-links.json'), 'utf8')) as { acts?: Record<string, string> };
    return file.acts ?? {};
  } catch {
    return {};
  }
}

async function billMap(): Promise<Record<string, string>> {
  const [index, senate, chamber] = await Promise.all([getIdIndex(), getAllBills(), getCdepSlugs()]);
  const senateSlugs = new Set(senate.map((b) => b.slug));
  const chamberSlugs = new Set(chamber);
  const hrefs = new Map<string, string | null>();
  const out: Record<string, string> = {};
  for (const [key, slug] of Object.entries(index.ids)) {
    // Doar numerele proiectelor (nu „idp:” sau „cod:”), și doar spre o pagină care există.
    if (key.includes(':')) continue;
    let href = hrefs.get(slug);
    if (href === undefined) {
      const page = senateSlugs.has(slug) ? `/legi/${slug}` : chamberSlugs.has(slug) ? `/camera/${slug}` : null;
      href = page ? await canonicalPath(page) : null;
      hrefs.set(slug, href);
    }
    if (href) out[key] = href;
  }
  return out;
}

/** Hărțile pentru legături, o dată pe build. */
export function getLinkMaps(): Promise<LinkMaps> {
  maps ??= Promise.all([actMap(), billMap()]).then(
    ([acts, bills]) => ({ acts, bills }),
    () => EMPTY_MAPS,
  );
  return maps;
}
