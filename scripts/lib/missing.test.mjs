// Adresele fără fișier care primesc 301 (worker/missing.ts), mai ales proiectele Camerei mutate pe pagina de la Senat.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./ts-resolve.mjs', import.meta.url);
const { candidates, redirectMissing } = await import('../../worker/missing.ts');

const INDEX = { ids: { plx7472026: 'b518-2026', plx222026: 'plx-22-2026', plx92026: 'b999-2026' }, ambiguous: { plx1442026: ['plx-144-2026', 'plx-763-2026'] } };
const FILES = new Set(['/legi/b518-2026', '/camera/plx-122-2026']);
const env = {
  ASSETS: {
    fetch: async (req) => {
      const { pathname } = new URL(req.url);
      if (pathname === '/date/index-id.json') return Response.json(INDEX);
      return new Response(null, { status: FILES.has(pathname) ? 200 : 404 });
    },
  },
};
const go = async (path) => {
  const url = new URL(path, 'https://destraja.ro');
  const res = await redirectMissing(new Request(url), env, url, new Response(null, { status: 404 }));
  return [res.status, res.headers.get('location')];
};

test('Pl-x 747/2026, legat de B518/2026: adresa de la Cameră duce la pagina proiectului', async () => {
  assert.deepEqual(await go('/camera/plx-747-2026'), [301, 'https://destraja.ro/legi/b518-2026']);
  assert.deepEqual(await go('/camera/PLX-747-2026?utm_source=share'), [301, 'https://destraja.ro/legi/b518-2026?utm_source=share']);
});

test('fără o țintă sigură rămâne 404: număr necunoscut, ambiguu, fără pagină sau chiar adresa cerută', async () => {
  for (const p of ['/camera/plx-9999-2026', '/camera/plx-144-2026', '/camera/plx-9-2026', '/camera/plx-22-2026', '/camera/constructor', '/altceva/plx-747-2026']) assert.deepEqual(await go(p), [404, null], p);
});

test('adresele greșite știute merg mai departe', async () => {
  assert.deepEqual(await go('/camera/plx-122-2026-0'), [301, 'https://destraja.ro/camera/plx-122-2026']);
  assert.deepEqual(await go('/legi/B518-2026'), [301, 'https://destraja.ro/legi/b518-2026']);
});

test('candidates: cheile React lipite de adresă și majusculele', () => {
  assert.deepEqual(candidates('/camera/plx-122-2026-0'), ['/camera/plx-122-2026']);
  assert.deepEqual(candidates('/legi/b636-2026-1'), ['/legi/b636-2026']);
  assert.deepEqual(candidates('/legi/B517-2026'), ['/legi/b517-2026']);
  assert.deepEqual(candidates('/camera/PLX-1-2026-2'), ['/camera/plx-1-2026-2', '/camera/plx-1-2026']);
  assert.deepEqual(candidates('/trimiteri/BC-0055'), ['/trimiteri/bc-0055']);
  assert.deepEqual(candidates('/metodologie'), []);
  assert.deepEqual(candidates('/Agenda'), []);
  // /acte și /documente le servește Worker-ul înaintea fallback-ului; oricum nu le atinge.
  assert.deepEqual(candidates('/acte/lege-1-2026-2'), []);
  assert.deepEqual(candidates('/Documente/x-1'), []);
});
