'use client';

import { useSyncExternalStore } from 'react';
import { EMPTY_LIST, FOLLOW_KEY, parseList, unpackManifest, type FollowFile, type FollowList, type FollowManifest } from './follow';

/**
 * Lista „Proiecte urmărite” din localStorage, aceeași în butonul de pe pagina proiectului, în antet și pe /urmarite.
 * Până la hidratare lista e goală (HTML-ul static nu știe nimic despre cititor); o schimbare făcută într-o filă se vede
 * și în celelalte (evenimentul `storage`).
 */

const CHANGED = 'lastraja-urmarite';
let lastRaw: string | null | undefined;
let lastList: FollowList = EMPTY_LIST;

function read(): FollowList {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(FOLLOW_KEY);
  } catch {
    // Stocarea locală blocată: lista e goală, iar salvarea spune că n-a mers (saveList).
  }
  if (raw !== lastRaw) {
    lastRaw = raw;
    lastList = parseList(raw);
  }
  return lastList;
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === FOLLOW_KEY) onChange();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(CHANGED, onChange);
  };
}

const noop = () => () => {};

/**
 * Scrie lista și o citește înapoi: în unele ferestre private sau cu spațiul plin, scrierea aruncă o eroare ori nu se
 * păstrează. false înseamnă că lista din browser a rămas cea de dinainte, iar butonul nu trebuie să pară reușit.
 */
export function saveList(list: FollowList): boolean {
  const text = JSON.stringify(list);
  let ok = false;
  try {
    if (list.items.length) localStorage.setItem(FOLLOW_KEY, text);
    else localStorage.removeItem(FOLLOW_KEY);
    ok = localStorage.getItem(FOLLOW_KEY) === (list.items.length ? text : null);
  } catch {
    ok = false;
  }
  window.dispatchEvent(new Event(CHANGED));
  return ok;
}

/** Schimbă lista pornind de la ce e salvat acum (nu de la o copie veche din pagină). */
export const updateList = (change: (list: FollowList) => FollowList) => saveList(change(read()));

/** Browserul lasă pagina să păstreze date (proba se șterge imediat). */
export function storageWorks(): boolean {
  try {
    const probe = `${FOLLOW_KEY}-proba`;
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

let stateFile: Promise<FollowManifest> | null = null;
let stateAt = 0;
const STATE_FRESH_MS = 5 * 60_000;

/**
 * Starea proiectelor (/urmarite/stare.json, ~130 kB comprimat), cerută de „Urmărește”, pentru instantaneu, și de
 * /urmarite; ținută cinci minute, ca navigarea prin site să n-o ceară din nou. `no-cache` o verifică la server, ca după o
 * publicare să vină cea nouă. O eroare nu rămâne ținută minte: următoarea cerere încearcă din nou.
 */
export function loadFollowState(): Promise<FollowManifest> {
  if (stateFile && Date.now() - stateAt < STATE_FRESH_MS) return stateFile;
  stateAt = Date.now();
  stateFile = fetch('/urmarite/stare.json', { cache: 'no-cache' })
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<FollowFile>;
    })
    .then(unpackManifest);
  stateFile.catch(() => {
    stateFile = null;
  });
  return stateFile;
}

export function useFollowed() {
  const list = useSyncExternalStore(subscribe, read, () => EMPTY_LIST);
  // false în HTML-ul static și la hidratare, true după: până atunci nu știm ce urmărește cititorul.
  const ready = useSyncExternalStore(noop, () => true, () => false);
  return { list, ready };
}
