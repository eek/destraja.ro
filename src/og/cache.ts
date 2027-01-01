// Imaginile de previzualizare ale paginilor de proiect și de parlamentar (~3.200) se desenau din nou la fiecare build,
// deși aproape niciuna nu se schimbă de la o zi la alta. Le ținem în .cache/og, după conținut: cheia e chiar arborele
// desenat (textele, culorile, cifrele) plus sursa desenului (og.tsx, fonturile), așa că orice schimbare care se vede în
// imagine o redesenează, iar restul vin din fișier.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ReactElement } from 'react';
import { ImageResponse } from 'next/og';

const DIR = path.join(process.cwd(), '.cache', 'og');
const SOURCES = ['og.tsx', 'cache.ts', 'serif-400.ttf', 'serif-600.ttf', 'sans-400.ttf', 'sans-600.ttf'].map((f) => path.join(process.cwd(), 'src', 'og', f));

let sourceHash: Promise<string> | null = null;
function sources() {
  sourceHash ??= Promise.all(SOURCES.map((f) => fs.readFile(f).catch(() => Buffer.from(f)))).then((bufs) => {
    const h = createHash('sha256');
    for (const b of bufs) h.update(b);
    return h.digest('hex');
  });
  return sourceHash;
}

// Componentele (Glyph, Frame) intră în cheie după nume; ce desenează ele e acoperit de og.tsx din SOURCES.
const plain = (_k: string, v: unknown) => (typeof v === 'function' ? `fn:${v.name}` : typeof v === 'symbol' ? undefined : v);

type Options = ConstructorParameters<typeof ImageResponse>[1];

/** Ca `new ImageResponse(tree, options)`, dar o imagine deja desenată vine din .cache/og. Fonturile nu intră în cheie. */
export async function ogImage(tree: ReactElement, options: Options): Promise<Response> {
  const { fonts: _fonts, ...rest } = options ?? {};
  const key = createHash('sha256').update(JSON.stringify([tree, rest], plain)).update(await sources()).digest('hex');
  const file = path.join(DIR, `${key}.png`);
  const png = await fs.readFile(file).catch(() => null);
  if (png) {
    // Data folosirii ține fișierul în viață: scripts/straja-daily.mjs șterge ce n-a mai fost folosit de 30 de zile.
    const now = new Date();
    await fs.utimes(file, now, now).catch(() => {});
    return new Response(png, { headers: { 'content-type': 'image/png' } });
  }
  const fresh = Buffer.from(await new ImageResponse(tree, options).arrayBuffer());
  await fs.mkdir(DIR, { recursive: true });
  // Două pagini pot avea aceeași imagine și o pot desena deodată, în același proces: fiecare cu fișierul ei temporar.
  const tmp = `${file}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, fresh);
  await fs.rename(tmp, file);
  return new Response(fresh, { headers: { 'content-type': 'image/png' } });
}
