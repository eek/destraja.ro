import type { Metadata } from 'next';
import Link from '@/components/site/Link';
import { TowerIcon } from '@/components/Logo';
import { Container, linkCls } from '@/components/ui';
import SearchBox from '@/components/search/SearchBox';

// Fără titlul primei pagini: /404 răspunde și cu 200 (fișierul 404.html), iar Google l-ar lua drept un duplicat al ei.
// noindex îl pune Next singur pe pagina asta.
export const metadata: Metadata = {
  title: 'Pagina nu există',
  description: 'Adresa nu mai duce la o pagină de pe destrajă.ro.',
};

export default function NotFound() {
  return (
    <Container className="flex flex-col items-start py-24">
      <TowerIcon className="h-16 w-auto text-ink" />
      <h1 className="font-display mt-8 text-5xl font-normal">Pagina nu există</h1>
      <p className="mt-4 max-w-lg text-lg leading-8 text-body">
        Adresa e greșită sau s-a schimbat. Caută proiectul după număr, de exemplu „B563/2026”, sau după subiect.
      </p>
      <div className="mt-8 w-full max-w-xl">
        <SearchBox variant="page" />
      </div>
      <ul className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-1">
        {[
          { href: '/senat', label: 'Proiecte la Senat' },
          { href: '/camera', label: 'Proiecte la Camera Deputaților' },
          { href: '/parlamentari', label: 'Parlamentari' },
        ].map((l) => (
          <li key={l.href}>
            <Link href={l.href} className={`${linkCls} inline-flex min-h-11 items-center`}>
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </Container>
  );
}
