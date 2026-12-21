// Scrieri întregi sau deloc: conținutul ajunge într-un fișier temporar din același folder, apoi ia locul celui vechi
// printr-o redenumire. Un proces oprit la mijloc (limita de timp a pasului, somnul Mac-ului) lasă fișierul vechi întreg.
// Citirea unui istoric care se tot completează, la fel: întreg sau deloc.
import fs from 'node:fs';
import path from 'node:path';

/** Scrie `content` (text sau Buffer) în `file`. Formatul rămâne al apelantului: primește textul gata serializat. */
export function writeFileAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, content);
    fs.renameSync(tmp, file);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

/**
 * JSON-ul din `file`, sau `def` dacă fișierul nu există. Un fișier stricat aruncă: luat drept gol, următoarea scriere ar
 * șterge tot ce era în el.
 */
export function readJsonWhole(file, def) {
  if (!fs.existsSync(file)) return def;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`${file} e stricat (${err.message}); nu îl iau drept gol`);
  }
}
