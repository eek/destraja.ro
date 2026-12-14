'use client';

import type { ReactNode } from 'react';
import { useLiveDays } from '@/lib/useLiveBills';

/**
 * Alege, în browser, între varianta deschisă și cea încheiată a unei consultări: pagina e statică, iar între build-uri (și
 * în weekend, fără build) termenul poate trece. HTML-ul static arată ce era adevărat la build; după hidratare, azi.
 * `deadline`: „ZZ-LL-AAAA”, ca la daysUntil.
 */
export default function OpenUntil({ deadline, days, open, closed }: { deadline: string; days: number; open: ReactNode; closed: ReactNode }) {
  return <>{useLiveDays(deadline, days) < 0 ? closed : open}</>;
}
