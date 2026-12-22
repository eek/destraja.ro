// Niciun script nu folosește un nume pe care nu l-a definit sau importat. `node --check` nu vede asta: pe 22 decembrie 2026
// straja-cdep-vechi.mjs chema senatIndex fără import, iar doi pași ai rulării au căzut abia când au ajuns la el.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CANNOT_FIND_NAME = new Set([2304, 2552, 18004]);
// Definite de Node, dar nevăzute aici, fiindcă importurile nu se urmăresc (noResolve).
const NODE_GLOBALS = /'(?:setImmediate|clearImmediate)'/;

test('scripturile folosesc doar nume definite sau importate', () => {
  const files = spawnSync('git', ['ls-files', '-co', '--exclude-standard', 'scripts/*.mjs', 'acte-server/*.mjs'], { cwd: ROOT, encoding: 'utf8' })
    .stdout.split('\n')
    .filter(Boolean)
    .map((f) => path.join(ROOT, f));
  assert.ok(files.length > 100, `${files.length} scripturi găsite`);
  const program = ts.createProgram(files, {
    allowJs: true,
    checkJs: true,
    noEmit: true,
    noResolve: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    lib: ['lib.esnext.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    types: ['node'],
    typeRoots: [path.join(ROOT, 'node_modules', '@types')],
  });
  const found = [];
  for (const file of files) {
    const source = program.getSourceFile(file);
    for (const d of program.getSemanticDiagnostics(source)) {
      if (!CANNOT_FIND_NAME.has(d.code)) continue;
      const message = ts.flattenDiagnosticMessageText(d.messageText, ' ');
      if (NODE_GLOBALS.test(message)) continue;
      const { line } = source.getLineAndCharacterOfPosition(d.start);
      found.push(`${path.relative(ROOT, file)}:${line + 1} ${message}`);
    }
  }
  assert.deepEqual(found, []);
});
