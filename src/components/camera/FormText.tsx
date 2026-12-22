import { ChevronDown, ExternalLink } from 'lucide-react';
import type { CdepSheet } from '@/lib/cdep';
import { getBillExtractedTexts, type BillText } from '@/lib/bills';
import type { BillPdf } from '@/lib/types';
import { trackAttrs } from '@/lib/analytics';
import { panel } from '@/components/ui';
import DocumentText from '@/components/bills/DocumentText';

// Formele proiectului de pe fișa Camerei, de la cea mai nouă, și fișierul fiecăreia din data/texts/<slug>.
const FORMS = [
  ['forma_camera', /^Forma adoptată de Cameră/i],
  ['forma_senat', /^Forma adoptată de Senat/i],
  ['forma_initiatorului', /^Forma inițiatorului/i],
] as const;
/** Peste atât (vreo 20 de proiecte, cu anexe de sute de pagini), textul nu intră în pagină; rămâne PDF-ul din „Documente oficiale”. */
const MAX = 100_000;

/** Cea mai nouă formă a proiectului pentru care avem textul; null când niciuna n-a putut fi citită. */
export async function latestForm(slug: string, docs: CdepSheet['documente']): Promise<BillText | null> {
  for (const [type, label] of FORMS) {
    const doc = docs?.find((d) => label.test(d.eticheta));
    if (!doc) continue;
    // Tipurile Senatului n-au formele adoptate; fișierul se caută însă după același nume.
    const [text] = await getBillExtractedTexts({ slug, pdfs: [{ type: type as BillPdf['type'], label: doc.eticheta, url: doc.url }] });
    if (text) return text;
  }
  return null;
}

/** Textul întreg al proiectului, închis, ca la Senat. */
export default function FormText({ form, billId }: { form: BillText; billId: string }) {
  if (form.content.length > MAX) return null;
  const box = 'mt-2 max-h-[32rem] overflow-y-auto break-words rounded-xl bg-sunken p-4 text-[13px] leading-relaxed text-body';
  return (
    <details id="text" className={`${panel} mt-6 scroll-mt-20 overflow-hidden`}>
      <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-5 py-4 text-base font-semibold text-ink transition-colors hover:bg-sunken/60 [&::-webkit-details-marker]:hidden">
        <span>
          Textul integral <span className="font-normal text-muted">· {form.label[0].toLowerCase() + form.label.slice(1)}</span>
        </span>
        <ChevronDown className="chevron h-5 w-5 shrink-0 text-muted" aria-hidden />
      </summary>
      <div className="border-t border-line px-5 pb-5 pt-3">
        <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs text-muted">
          {form.ocr ? 'Text recunoscut automat din documentul scanat; pot exista mici greșeli. Sursa e PDF-ul oficial.' : 'Text luat din PDF-ul oficial.'}
          <a
            href={form.url}
            target="_blank"
            rel="noopener noreferrer"
            {...trackAttrs('official_source_open', { bill_id: billId, source: 'pdf_text', doc: form.label })}
            className="inline-flex items-center gap-1 font-semibold text-link underline-offset-4 hover:underline"
          >
            PDF oficial
            <ExternalLink className="h-3 w-3" aria-hidden />
            <span className="sr-only">(se deschide într-o filă nouă)</span>
          </a>
        </p>
        <div className={form.markdown ? box : `${box} whitespace-pre-line`}>{form.markdown ? <DocumentText markdown={form.markdown} /> : form.content}</div>
      </div>
    </details>
  );
}
