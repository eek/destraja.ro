'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from '@/components/site/Link';
import { usePathname } from 'next/navigation';
import { CONSENT_EVENT, readConsent, saveConsent } from '@/lib/analytics';

// Întrebarea despre statistici: o bandă bleumarin lipită jos. Pagina se citește, se derulează și se folosește fără răspuns;
// până la un acord nu se încarcă nimic de la Google. Din 19 noiembrie până pe 22 decembrie 2026 a fost o fereastră peste
// toată pagina, fiindcă prima bandă, un card de culoarea hârtiei, nu era observată; de aceea banda de acum are culoarea
// opusă paginii. Cele două butoane sunt la fel. Alegerea se schimbă oricând din /confidentialitate.
//
// `sticky`, nu `fixed`: la capătul paginii banda stă sub footer, deci nu rămâne nimic acoperit. `order-last` o ține jos
// oriunde ar sta în <body>.

const choiceCls = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-on-band px-6 text-[15px] font-semibold text-band transition-colors hover:bg-on-band-muted';

// Pe pagina de confidențialitate alegerea se face din secțiunea „Alegerea ta”, după ce citești detaliile; panoul de
// administrare nu are statistici. Pe paginile deschise din e-mail (confirmarea, preferințele, dezabonarea) ce ai venit să
// faci nu așteaptă după întrebarea despre statistici; ea apare la următoarea pagină.
const hiddenOn = (path: string) => path === '/confidentialitate' || path === '/admin' || path.startsWith('/admin/') || path.startsWith('/abonare/');

export default function CookieNotice() {
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const open = show && !hiddenOn(pathname);

  useEffect(() => {
    const sync = () => setShow(readConsent() === null);
    sync();
    window.addEventListener(CONSENT_EVENT, sync);
    return () => window.removeEventListener(CONSENT_EVENT, sync);
  }, []);

  // Cât spațiu ocupă banda: ce primește focus din tastatură se derulează deasupra ei, iar barele lipite jos ale altor
  // pagini (/camera, „Vezi lista”) se ridică peste ea cu bottom: var(--banda-jos, 0px).
  useEffect(() => {
    const el = bar.current;
    if (!open || !el) return;
    const root = document.documentElement.style;
    const size = new ResizeObserver(() => {
      root.setProperty('--banda-jos', `${el.offsetHeight}px`);
      root.scrollPaddingBottom = `${el.offsetHeight + 16}px`;
    });
    size.observe(el);
    return () => {
      size.disconnect();
      root.removeProperty('--banda-jos');
      root.scrollPaddingBottom = '';
    };
  }, [open]);

  if (!open) return null;

  return (
    <section
      ref={bar}
      aria-label="Statistici și cookie-uri"
      // Inelul de focus al site-ului e bleumarin, ca banda: aici ia culoarea textului.
      style={{ '--focus': 'var(--on-band)' } as CSSProperties}
      className="sticky bottom-0 z-20 order-last border-t border-line-strong bg-band pb-[env(safe-area-inset-bottom)] text-on-band"
    >
      <div className="mx-auto grid w-full max-w-[1240px] gap-3 px-4 py-3.5 sm:px-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-10 md:py-4 lg:px-10">
        <p className="max-w-[96ch] text-sm leading-[1.45] text-on-band-muted md:text-[15px] md:leading-6">
          <strong className="font-semibold text-on-band">Ne lași să numărăm vizitele?</strong> Dacă accepți, Google Analytics pune două cookie-uri și ne
          arată ce pagini se citesc, pe ce fel de dispozitiv și, aproximativ, din ce oraș. Dacă refuzi, nu se încarcă nimic de la Google.{' '}
          <Link href="/confidentialitate" className="font-semibold text-on-band underline decoration-on-band-muted underline-offset-4">
            Detalii și cum te răzgândești
          </Link>
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => saveConsent('denied')} className={choiceCls}>
            Refuz
          </button>
          <button type="button" onClick={() => saveConsent('granted')} className={choiceCls}>
            Accept
          </button>
        </div>
      </div>
    </section>
  );
}
