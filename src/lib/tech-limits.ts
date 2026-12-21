// Limitele din scripturi pe care le spune /metodologie. Fără importuri, ca scripts/lib/site.test.mjs să le poată compara
// cu scripturile: dacă una se schimbă acolo, testul cere schimbarea și aici.
export const ANALYSIS_LIMITS = {
  /** Cât din expunerea de motive primesc modelele (EXPUNERE_MAX, straja-council.mjs). */
  memoChars: 60_000,
  /** Cât așteaptă o analiză nouă la care a răspuns un singur model (HOLD_DAYS, straja-council.mjs). */
  holdDays: 2,
  /** Pauza dintre două cereri la cdep.ro (lib/cdep.mjs). */
  cdepPauseSeconds: 60,
  /** Câte proiecte de la Cameră se analizează într-o zi (straja-daily.mjs). */
  chamberPerDay: 8,
  /** Câte liste „ce e bine și ce strică” se fac sau se refac într-o zi (straja-daily.mjs). */
  balancePerDay: 30,
} as const;
