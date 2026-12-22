import Link from '@/components/site/Link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import DocumentText from '@/components/bills/DocumentText';
import { Container, panel } from '@/components/ui';
import { trackAttrs } from '@/lib/analytics';
import { getAllBills, getBillBySlug, getBillExtractedTexts } from '@/lib/bills';

// Textul integral din PDF-urile oficiale ale unui proiect (forma inițiatorului, expunerea de motive, avizele), citit
// automat. Stătea într-o secțiune închisă la finalul paginii proiectului; la B563/2026 erau peste 2 MB din pagină.

interface PageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export async function generateStaticParams() {
  const bills = await getAllBills();
  const texts = await Promise.all(bills.map(getBillExtractedTexts));
  return bills.filter((_, i) => texts[i].length > 0).map((b) => ({ slug: b.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const bill = await getBillBySlug(slug);
  if (!bill) return { title: 'Proiect negăsit' };
  // Pagina de căutat e a proiectului; aici sunt documentele lui.
  return { title: `Textul documentelor pentru ${bill.id}`, robots: { index: false, follow: true } };
}

export default async function BillTextPage({ params }: PageProps) {
  const { slug } = await params;
  const bill = await getBillBySlug(slug);
  if (!bill) notFound();
  const texts = await getBillExtractedTexts(bill);

  return (
    <Container className="max-w-[920px] py-8 sm:py-12">
      <Link href={`/legi/${slug}`} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-body hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Înapoi la {bill.id}
      </Link>
      <h1 className="font-display mt-2 text-3xl font-normal sm:text-4xl">Textul documentelor pentru {bill.id}</h1>
      <p className="mt-3 text-[15px] leading-7 text-body prose-measure">{bill.officialTitle}</p>
      {texts.length > 1 && (
        <ul className="mt-4 flex flex-wrap gap-x-5 text-sm">
          {texts.map((doc, i) => (
            <li key={doc.url}>
              <a href={`#document-${i + 1}`} className="inline-block py-2.5 font-semibold text-link underline underline-offset-4 first-letter:uppercase hover:decoration-2">
                {doc.label}
              </a>
            </li>
          ))}
        </ul>
      )}
      <h2 className="sr-only">Documentele</h2>
      <div className="mt-6 space-y-6">
        {texts.map((doc, i) => (
          <section key={doc.url} id={`document-${i + 1}`} aria-labelledby={`document-${i + 1}-titlu`} className={`${panel} scroll-mt-20 p-5 sm:p-8`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 id={`document-${i + 1}-titlu`} className="text-lg font-semibold text-ink first-letter:uppercase">
                {doc.label}
              </h3>
              <a
                href={doc.url}
                target="_blank"
                rel="noopener noreferrer"
                {...trackAttrs('official_source_open', { bill_id: bill.id, source: 'pdf_text', doc: doc.label })}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-link underline-offset-4 hover:underline"
              >
                PDF oficial
                <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              </a>
            </div>
            {doc.ocr && <p className="mt-1 text-xs text-muted">Text recunoscut automat din documentul scanat; pot exista mici greșeli. Sursa e PDF-ul oficial.</p>}
            <div className="mt-4 max-w-[48rem] break-words text-[15px] leading-7 text-body">
              {doc.markdown ? (
                <DocumentText markdown={doc.markdown} names={bill.initiators} signatures={doc.signatures} />
              ) : (
                <div className="whitespace-pre-line">{doc.content}</div>
              )}
            </div>
          </section>
        ))}
      </div>
    </Container>
  );
}
