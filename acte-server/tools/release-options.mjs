// Opțiunile lui release.mjs. Fără efecte: aici se poate încerca orice combinație, fără să pornească scriptul care publică.

import { parseArgs } from 'node:util';

export const USAGE = `Construiește versiunea serverului actelor; o publică doar cu --publish.

  node acte-server/tools/release.mjs [opțiuni]        construiește în acte-server/.build/rel-<id>, nu urcă nimic
  node acte-server/tools/release.mjs --publish --launch [opțiuni]
                                                      urcă pe VM și activează
  node acte-server/tools/release.mjs --status         ce versiune e activă pe VM
  node acte-server/tools/release.mjs --rollback       înapoi la versiunea dinainte

  --publish          urcă și activează; cere și --launch sau --unlaunch
  --launch           paginile se pot indexa, sitemap-ul e plin (starea de azi a site-ului)
  --unlaunch         noindex pe toate paginile și sitemap gol
  --if-changed       cu --publish: nu urcă nimic dacă pachetul e la fel ca ultimul activat
  --reports          cu formularul de raportare a greșelilor
  --site-out <dir>   build-ul site-ului (implicit out/)
  --id <id>          id-ul versiunii (implicit data și commit-ul)
  --no-og            fără imaginile de previzualizare
  --data-schema a-b  schema de date cerută, doar pentru repetiții
  --help             textul acesta`;

const flag = { type: 'boolean', default: false };
const value = { type: 'string' };

/** Opțiunile din linia de comandă. Aruncă o eroare la una necunoscută și la un --publish care nu spune dacă paginile se indexează. */
export function readOptions(argv) {
  const o = parseArgs({
    args: argv,
    options: {
      help: { ...flag, short: 'h' }, publish: flag, launch: flag, unlaunch: flag, 'if-changed': flag, reports: flag, 'no-og': flag, status: flag, rollback: flag,
      'site-out': value, id: value, 'data-schema': value,
    },
  }).values;
  if (o.help) return o;
  if (o.launch && o.unlaunch) throw new Error('--launch și --unlaunch nu merg împreună.');
  if (o.publish && !o.launch && !o.unlaunch) throw new Error('--publish cere --launch (paginile rămân în Google) sau --unlaunch (noindex pe toate și sitemap gol).');
  if (o['if-changed'] && !o.publish) throw new Error('--if-changed are sens doar cu --publish.');
  if ((o.status || o.rollback) && argv.length > 1) throw new Error('--status și --rollback se dau singure.');
  if (o['data-schema'] && !/^\d+-\d+$/.test(o['data-schema'])) throw new Error('--data-schema se scrie ca 1-1.');
  return o;
}
