import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

// Un nume folosit fără import cade abia când rulează rândul lui. Pe 22 decembrie 2026 o îmbinare de ramuri a pierdut un
// import din straja-cdep-vechi.mjs, toate testele au trecut, iar pasul a murit în rularea zilnică.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CANNOT_FIND_NAME = [2304, 2552];

test('niciun script nu folosește un nume pe care nu-l are', () => {
  const files = ['scripts', 'email', 'acte-server']
    .flatMap((dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).map((f) => path.join(ROOT, dir, f)))
    .filter((f) => f.endsWith('.mjs') && !f.includes('node_modules'));
  assert.ok(files.length > 100);
  const program = ts.createProgram(files, { allowJs: true, checkJs: true, noEmit: true, skipLibCheck: true, noResolve: true, types: ['node'], target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, lib: ['lib.esnext.d.ts', 'lib.dom.d.ts'] });
  const missing = files.flatMap((f) => {
    const source = program.getSourceFile(f);
    return program
      .getSemanticDiagnostics(source)
      // Globalele lui Node pe care tipurile nu le văd fără rezolvarea modulelor (setImmediate) există la rulare.
      .filter((d) => CANNOT_FIND_NAME.includes(d.code) && !(source.text.substr(d.start, d.length) in globalThis))
      .map((d) => `${path.relative(ROOT, f)}:${source.getLineAndCharacterOfPosition(d.start).line + 1} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
  });
  assert.deepEqual(missing, []);
});
