// Filtrele listei de pe /senat și adresa lor (/senat?risc=ridicat&partide=PSD,USR), ca la Cameră (src/lib/camera-list.ts).
import type { RiskLevel } from './types';
import { RISK_PARAM, find } from './camera-list';

export type SenatSort = 'risc' | 'termen' | 'noi';
export const SENAT_SORTS: { key: SenatSort; label: string }[] = [
  { key: 'risc', label: 'Riscul cel mai mare' },
  { key: 'termen', label: 'Termenul cel mai apropiat' },
  { key: 'noi', label: 'Cele mai noi proiecte' },
];

export interface SenatFilters {
  q: string;
  risk: RiskLevel | null;
  /** Pe cine afectează. */
  group: string | null;
  /** Se închid în 7 zile. */
  soon: boolean;
  /** În presă în ultima săptămână. */
  press: boolean;
  /** Doar proiectele la care o schimbare punctuală ar face legea acceptabilă (scripts/straja-balance.mjs). */
  fixable: boolean;
  /** Semnate de toate aceste partide. */
  parties: string[];
  sort: SenatSort;
}

export const EMPTY: SenatFilters = { q: '', risk: null, group: null, soon: false, press: false, fixable: false, parties: [], sort: 'risc' };

export const fromQuery = (q: URLSearchParams): SenatFilters => ({
  q: q.get('q') ?? '',
  risk: find(RISK_PARAM, q.get('risc')),
  group: q.get('pentru') || null,
  soon: q.get('termen') === '7-zile',
  press: q.get('presa') === 'saptamana',
  fixable: q.get('reparabile') === 'da',
  parties: (q.get('partide') ?? '').split(',').filter(Boolean),
  sort: SENAT_SORTS.find((s) => s.key === q.get('ordine'))?.key ?? 'risc',
});

export function toQuery(f: SenatFilters): URLSearchParams {
  const q = new URLSearchParams();
  if (f.risk) q.set('risc', RISK_PARAM[f.risk]);
  if (f.group) q.set('pentru', f.group);
  if (f.soon) q.set('termen', '7-zile');
  if (f.press) q.set('presa', 'saptamana');
  if (f.fixable) q.set('reparabile', 'da');
  if (f.parties.length) q.set('partide', f.parties.join(','));
  if (f.sort !== 'risc') q.set('ordine', f.sort);
  if (f.q.trim()) q.set('q', f.q.trim());
  return q;
}
