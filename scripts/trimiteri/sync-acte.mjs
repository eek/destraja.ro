#!/usr/bin/env node
// Copia locală a arhivei destraja.ro/acte pentru motorul de trimiteri (meta.sqlite al generației curente și shard-urile de
// blob-uri, ~4 GB), adusă de pe VM-ul de căutare, unde serverul actelor o servește din /srv/acte/data (current -> gen-<n>).
// La fiecare rulare zilnică întreabă VM-ul care e generația curentă și copiază doar când s-a schimbat; altfel nu mută nimic.
// Fără VM: rămâne copia de ieri, dacă există. Cheia e cea a VM-ului de căutare (fără 1Password), prin destraja-jump.
//
//   node scripts/trimiteri/sync-acte.mjs          copiază dacă generația s-a schimbat
//   node scripts/trimiteri/sync-acte.mjs --force  copiază oricum (rsync trimite doar ce diferă)

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ACTE_DIR, hasActeArchive } from './paths.mjs';

const HOST = 'search@192.168.154.10';
const REMOTE = '/srv/acte/data';
const SSH = [
  'ssh',
  '-o', 'BatchMode=yes',
  '-o', 'IdentitiesOnly=yes',
  '-o', 'IdentityAgent=none',
  '-o', 'ConnectTimeout=20',
  '-i', path.join(process.env.HOME ?? '', '.ssh', 'destraja_search_vm'),
  '-J', 'destraja-jump',
];

const readJson = (p) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
};

/** Întoarce { ok, gen, synced, reason? }: ok = există o copie locală folosibilă după pas. */
export function syncActeArchive({ dir = ACTE_DIR, force = false, log = console.log } = {}) {
  const stateFile = path.join(dir, 'synced.json');
  const local = readJson(stateFile);
  const haveLocal = hasActeArchive(dir);

  const probe = spawnSync(SSH[0], [...SSH.slice(1), HOST, `readlink ${REMOTE}/current`], { encoding: 'utf8', timeout: 90_000 });
  const remoteGen = probe.status === 0 ? probe.stdout.trim() : '';
  if (!/^gen-\d+$/.test(remoteGen)) {
    const why = (probe.stderr || probe.error?.message || '').trim().split('\n').pop() ?? '';
    log(`[acte-arhiva] VM-ul de căutare nu spune generația curentă (${why || `ieșire ${probe.status}`}).`);
    return { ok: haveLocal, gen: local?.gen ?? null, synced: false, reason: 'vm_unreachable' };
  }
  if (haveLocal && local?.gen === remoteGen && !force) return { ok: true, gen: remoteGen, synced: false };

  const t0 = Date.now();
  fs.mkdirSync(path.join(dir, 'blobs'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'current'), { recursive: true });
  const rsync = (sources, dest) =>
    spawnSync(
      'rsync',
      ['-a', '--partial', '--bwlimit=40m', '--rsync-path=ionice -c3 nice -n 19 rsync', '-e', SSH.join(' '), ...sources, dest],
      { encoding: 'utf8', timeout: 2_400_000 },
    );
  // Întâi blob-urile, apoi meta.sqlite: indexul nu trebuie să arate niciodată spre un blob încă necopiat.
  // rsync scrie fiecare fișier alături și îl redenumește la final, deci motorul nu citește niciodată un fișier pe jumătate.
  let r = rsync([`${HOST}:${REMOTE}/blobs/`], `${path.join(dir, 'blobs')}/`);
  if (r.status === 0) {
    r = rsync([`${HOST}:${REMOTE}/${remoteGen}/manifest.json`, `${HOST}:${REMOTE}/${remoteGen}/meta.sqlite`], `${path.join(dir, 'current')}/`);
  }
  if (r.status !== 0) {
    log(`[acte-arhiva] Copierea ${remoteGen} a eșuat (rsync ${r.status}): ${(r.stderr || '').trim().slice(-300)}`);
    return { ok: haveLocal && Boolean(local?.gen), gen: local?.gen ?? null, synced: false, reason: 'rsync_failed' };
  }
  fs.writeFileSync(stateFile, JSON.stringify({ gen: remoteGen, at: new Date().toISOString() }) + '\n', 'utf8');
  log(`[acte-arhiva] ${local?.gen ?? 'nimic'} → ${remoteGen} în ${Math.round((Date.now() - t0) / 1000)} s.`);
  return { ok: true, gen: remoteGen, synced: true };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = syncActeArchive({ force: process.argv.includes('--force') });
  console.log(JSON.stringify(res));
  process.exit(res.ok ? 0 : 1);
}
