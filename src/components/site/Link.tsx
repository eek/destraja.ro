import NextLink from 'next/link';
import type { ComponentProps } from 'react';

/**
 * next/link fără preîncărcare. Next descarcă singur datele fiecărei pagini legate de pe ecran, și pe cele din meniurile
 * ascunse: ~2 MB la fiecare pagină deschisă pe desktop, ~3 MB la o derulare a primei pagini pe telefon (21 decembrie
 * 2026; /camera are singură 636 kB). Navigarea rămâne în pagină; datele se cer la click.
 */
export default function Link(props: Omit<ComponentProps<typeof NextLink>, 'prefetch'>) {
  return <NextLink {...props} prefetch={false} />;
}
