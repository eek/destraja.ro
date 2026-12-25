import fs from 'node:fs/promises';
import path from 'node:path';
import type { RepealedAct } from './act-abrogat-text';

let file: Promise<Record<string, RepealedAct>> | null = null;
/** Actele abrogate, după tip și număr („LEGE 50/1991”); gol fără fișier. */
export function getRepealedActs(): Promise<Record<string, RepealedAct>> {
  file ??= fs
    .readFile(path.join(process.cwd(), 'data', 'acte-abrogate.json'), 'utf8')
    .then((raw) => (JSON.parse(raw) as { acts: Record<string, RepealedAct> }).acts)
    .catch(() => ({}));
  return file;
}
