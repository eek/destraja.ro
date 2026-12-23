// Rândul de sub antet pe paginile de sub /trimiteri: unde ești și ce mai e. Pagina principală nu îl are. Pe telefon se derulează lateral.

import Link from '@/components/site/Link';
import { Container } from '@/components/ui';
import ScrollToCurrent from '@/components/trimiteri/ScrollToCurrent';

export const TRIMITERI_PAGES = [
  { href: '/trimiteri', label: 'Trimiteri rupte' },
  { href: '/trimiteri/cazuri', label: 'Toate cazurile' },
  { href: '/trimiteri/metoda', label: 'Cum am lucrat' },
  { href: '/trimiteri/legi-ca-date', label: 'Legile ca date' },
] as const;

export default function TrimiteriNav({ current }: { current: (typeof TRIMITERI_PAGES)[number]['href'] }) {
  return (
    <nav aria-label="Trimiteri rupte" className="border-b border-line bg-sunken/40">
      <Container>
        <ul className="-mx-3 flex overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TRIMITERI_PAGES.map((p) => {
            const on = p.href === current;
            return (
              <li key={p.href} className="shrink-0">
                <Link
                  href={p.href}
                  aria-current={on ? 'page' : undefined}
                  className={`flex min-h-12 items-center whitespace-nowrap border-b-2 px-3 text-sm font-semibold transition-colors ${
                    on ? 'border-brand text-ink' : 'border-transparent text-muted hover:text-ink'
                  }`}
                >
                  {p.label}
                </Link>
              </li>
            );
          })}
        </ul>
        <ScrollToCurrent />
      </Container>
    </nav>
  );
}

/** Titlul paginii, cu fraza de sub el. */
export function PageTitle({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <div className="max-w-3xl">
      <h1
        id={id}
        className="font-display text-[clamp(2rem,4.2vw,3rem)] font-normal leading-[1.06] tracking-[-0.025em] text-ink [text-wrap:balance]"
      >
        {title}
      </h1>
      <div className="mt-4 max-w-[66ch] space-y-3 text-[16px] leading-7 text-body">{children}</div>
    </div>
  );
}
