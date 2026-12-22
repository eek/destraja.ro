import type { Metadata, Viewport } from 'next';
import { Public_Sans, Source_Serif_4 } from 'next/font/google';
import SiteHeader from '@/components/site/SiteHeader';
import SiteFooter from '@/components/site/SiteFooter';
import CookieNotice from '@/components/site/CookieNotice';
import AnalyticsBoot from '@/components/site/AnalyticsBoot';
import { CONTENT_LICENSE, SITE_URL } from '@/lib/site';
import { THEME_BOOT_SCRIPT, THEME_COLOR } from '@/lib/theme';
import './globals.css';

const serif = Source_Serif_4({
  subsets: ['latin', 'latin-ext'],
  axes: ['opsz'],
  variable: '--font-serif',
  display: 'swap',
});

const sans = Public_Sans({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-public',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'destrajă.ro · Stăm de strajă. Să știi ce se pregătește.',
    template: '%s · destrajă.ro',
  },
  description:
    'Proiectele de lege din consultarea publică a Senatului și din dezbaterea Camerei Deputaților, explicate într-o propoziție și evaluate de modele AI, cu textele gata pregătite pentru cine vrea să trimită o opinie.',
  openGraph: {
    type: 'website',
    locale: 'ro_RO',
    siteName: 'destrajă.ro',
    title: 'destrajă.ro · Stăm de strajă. Să știi ce se pregătește.',
    description: 'Proiectele de lege de la Senat și de la Camera Deputaților, ce înseamnă pentru tine și cum îți spui părerea oficial.',
  },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME_COLOR.light },
    { media: '(prefers-color-scheme: dark)', color: THEME_COLOR.dark },
  ],
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ro" className={`${serif.variable} ${sans.variable}`} suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <link rel="license" href={CONTENT_LICENSE.url} />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="flex min-h-screen flex-col">
        <a
          href="#continut"
          className="sr-only z-[60] rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-on-brand focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Sari la conținut
        </a>
        {/* Se vede jos (order-last), dar stă aici ca să fie primul lucru după „Sari la conținut” la tastatură. */}
        <CookieNotice />
        <SiteHeader />
        <main id="continut" className="flex-1">
          {children}
        </main>
        <SiteFooter />
        <AnalyticsBoot />
      </body>
    </html>
  );
}
