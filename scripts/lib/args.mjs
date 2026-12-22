// Opțiunile unui script, verificate înainte să facă ceva: o opțiune necunoscută sau scrisă greșit oprește scriptul cu
// codul 2, iar --help arată antetul fișierului (comentariul de sus, care explică scriptul) și opțiunile, apoi iese.
//
// De ce: pe 21 decembrie 2026 „release.mjs --help” a publicat paginile actelor, iar pe 30 octombrie straja-council.mjs,
// pornit cu --status fără --versions, a rescris analizele Senatului. Nici un script nu se uita la opțiunile pe care nu le
// știa, așa că orice greșeală pornea modul implicit, adică cel care publică, trimite sau scrie.
//
// Se cheamă imediat după importuri, înaintea oricărui alt rând:
//
//   guardArgs(import.meta.url, ['--send', '--day='], '[slug…]');
//
// „--day=” cere o valoare (--day=2026-12-21), „--send” nu primește una. Al treilea argument spune ce urmează fără „--”;
// fără el, scriptul nu primește nimic altceva.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Ce nu e în regulă cu `argv`, ca text, sau null. */
export function argsProblem(argv, options = [], free = '') {
  const flags = new Set(options.filter((o) => !o.endsWith('=')));
  const valued = options.filter((o) => o.endsWith('='));
  for (const a of argv) {
    if (!a.startsWith('-')) {
      if (free) continue;
      return `nu știu ce e „${a}”`;
    }
    if (flags.has(a)) continue;
    const name = valued.find((o) => a.startsWith(o) || a === o.slice(0, -1));
    if (!name) return `opțiune necunoscută: ${a}`;
    if (a.length <= name.length) return `${name.slice(0, -1)} cere o valoare: ${name}…`;
  }
  return null;
}

/** Comentariul de la începutul fișierului, fără „//”. */
const headerOf = (file) => {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const from = lines[0].startsWith('#!') ? 1 : 0;
  const end = lines.findIndex((l, i) => i >= from && !l.startsWith('//'));
  return lines.slice(from, end).map((l) => l.replace(/^\/\/ ?/, '')).join('\n');
};

/** Verifică opțiunile scriptului pornit din linia de comandă; un fișier doar importat nu e verificat. */
export function guardArgs(url, options = [], free = '') {
  const file = fileURLToPath(url);
  if (!process.argv[1] || fs.realpathSync(process.argv[1]) !== fs.realpathSync(file)) return;
  const argv = process.argv.slice(2);
  const accepted = `Opțiuni: ${[...options, '--help'].join(' ')}${free ? `\nFără „--”: ${free}` : ''}`;
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(`${headerOf(file)}\n\n${accepted}`);
    process.exit(0);
  }
  const problem = argsProblem(argv, options, free);
  if (!problem) return;
  console.error(`✗ ${problem}. N-am făcut nimic.\n${accepted}`);
  process.exit(2);
}
