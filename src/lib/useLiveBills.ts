'use client';

import { useMemo, useSyncExternalStore } from 'react';
import type { PressSummary } from './types';
import { daysUntil, todayISO } from './format';
import { recentPress } from './stats';

/**
 * Site-ul e static, deci zilele rămase și presa „nouă” au fost calculate la build. După hidratare le recalculăm pentru
 * ziua de azi, ora României, și din nou când se schimbă ziua: o filă lăsată deschisă peste noapte arăta dimineața
 * termenele de ieri ca deschise. Ziua se recitește la miezul nopții, când fila revine pe ecran (un laptop adormit nu
 * numără orele) și când pagina se întoarce din istoricul browserului. Un singur ascultător pentru toată pagina.
 */
let day: string | null = null;
let midnight: ReturnType<typeof setTimeout> | undefined;
const readers = new Set<() => void>();

const CLOCK = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

function msToMidnight() {
  const [h, m, s] = CLOCK.format(new Date()).split(':').map(Number);
  return (86_400 - (h * 3600 + m * 60 + s)) * 1000;
}

function refresh() {
  clearTimeout(midnight);
  midnight = setTimeout(refresh, msToMidnight());
  const now = todayISO();
  if (now === day) return;
  day = now;
  for (const r of readers) r();
}

/** Exportate pentru test (scripts/lib/live-day.test.mjs); în componente, folosește useToday. */
export function subscribeDay(onChange: () => void) {
  if (!readers.size) {
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    refresh();
  }
  readers.add(onChange);
  return () => {
    readers.delete(onChange);
    if (readers.size) return;
    clearTimeout(midnight);
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('pageshow', refresh);
  };
}
export const readDay = () => (day ??= todayISO());

/** Ziua de azi; `atBuild` în HTML-ul static și la hidratare, ca pagina să se potrivească cu el. */
const useDay = <T extends string | null>(atBuild: T): string | T => useSyncExternalStore<string | T>(subscribeDay, readDay, () => atBuild);

export function useLiveBills<T extends { consultationDeadline: string; daysRemaining: number; press: PressSummary }>(bills: T[]): T[] {
  const today = useDay(null);
  return useMemo(
    () =>
      today
        ? bills.map((b) => ({
            ...b,
            daysRemaining: daysUntil(b.consultationDeadline, today),
            press: { ...b.press, recent: recentPress(b.press.dates, today) },
          }))
        : bills,
    [bills, today],
  );
}

/** Ziua de azi după hidratare; până atunci, ziua build-ului, ca HTML-ul static să se potrivească. */
export const useToday = (builtOn: string): string => useDay(builtOn);

export function useLiveDays(deadline: string, buildDays: number) {
  const today = useDay(null);
  return today ? daysUntil(deadline, today) : buildDays;
}
