// Textul documentelor puse în consultare de ministere, cu indicii păstrați: „alin. (1^1)”, nu „alin. (11)”. Folosit la
// citirea proiectelor (scripts/straja-guvern.mjs) și la verificarea trimiterilor din ele (scripts/trimiteri/ministere.mjs).
//
// Până pe 1 ianuarie 2027 pierdeam cifrele ridicate. Proiectul Ministerului Energiei despre OUG nr. 60/2019
// (guv-me-20261216-da1f9f) adăuga „alin. (1^1) și (1^2)” la art. 2, noi citeam „alin. (11) și (12)”, iar verificarea spunea
// că alin. (11) există deja.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { cleanPdfText, readUntrustedPdf } from './pdf-untrusted.mjs';
import { decode } from './web.mjs';

const RUN = /<w:r(?:\s[^>]*)?>(?:(?!<\/w:r>)[\s\S])*<\/w:r>/g;
const SUPERSCRIPT = /<w:vertAlign\s+w:val="superscript"\s*\/>/;
const runText = (run) => [...run.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('');

/** word/document.xml ca text: paragrafele pe rânduri, cifrele ridicate ca „^1”. Textul șters la revizie (w:delText) nu intră. */
export function docxXmlText(xml) {
  const marked = xml
    .replace(/<w:delText(?:\s[^>]*)?>[^<]*<\/w:delText>/g, '')
    .replace(RUN, (run) => {
      const t = runText(run);
      return SUPERSCRIPT.test(run) && /^\s*\d{1,2}\s*$/.test(t) ? `<w:t>^${t.trim()}</w:t>` : run;
    });
  const text = marked.replace(/<w:tab\/>/g, '\t').replace(/<\/w:p>|<w:br\/>/g, '\n').replace(/<[^>]+>/g, '');
  // Două bucăți ridicate la rând („1” și „0”) sunt un singur indice; spațiul dinaintea lui nu e al textului.
  return cleanPdfText(decode(text).replace(/(\^\d)\^(\d)(?!\d)/g, '$1$2').replace(/(?<=[\p{L}\d)]) +(?=\^\d)/gu, ''));
}

/** HTML-ul dat de textutil pentru un .doc vechi, ca text, cu cifrele ridicate ca „^1”. */
export function docHtmlText(html) {
  const body = html.replace(/^[\s\S]*?<body[^>]*>/i, '');
  const text = body
    .replace(/<sup>\s*(?:<[^>]+>)*(\d{1,2})(?:<[^>]+>)*\s*<\/sup>/gi, '^$1')
    .replace(/\n/g, ' ')
    .replace(/<\/p>|<br\s*\/?>|<\/h\d>|<\/li>|<\/tr>/gi, '\n')
    .replace(/<\/td>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  return cleanPdfText(decode(text));
}

// Programele externe primesc doar PATH-ul, fără restul mediului (chei, tokenuri).
const TOOL_ENV = { PATH: process.env.PATH ?? '/usr/bin:/bin' };
const run = (bin, args) => spawnSync(bin, args, { env: TOOL_ENV, timeout: 120_000, maxBuffer: 64 * 1024 * 1024 });

/** Textul unui document descărcat (pdf, docx, doc), cu indicii păstrați; null când nu se poate citi. */
export async function readDocumentText(file, format) {
  if (format === 'pdf') return (await readUntrustedPdf(fs.readFileSync(file), { sup: true })).text || null;
  if (format === 'docx') {
    const r = run('unzip', ['-p', file, 'word/document.xml']);
    return r.status === 0 && r.stdout.length ? docxXmlText(r.stdout.toString('utf8')) : null;
  }
  if (format === 'doc' && process.platform === 'darwin') {
    const r = run('textutil', ['-format', 'doc', '-convert', 'html', '-stdout', file]);
    return r.status === 0 && r.stdout.length ? docHtmlText(r.stdout.toString('utf8')) : null;
  }
  return null;
}
