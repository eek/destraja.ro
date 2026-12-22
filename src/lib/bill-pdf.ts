import { getBillBySlug } from '@/lib/bills';
import { getCdepBill } from '@/lib/cdep';

/** Forma de pe senat.ro după numărul de la Senat („L123/2026”): FG = a inițiatorului, FS = adoptată de Senat. */
export function senatPdf(numarSenat: string | null | undefined, code: 'FG' | 'FS'): string | null {
  const m = numarSenat?.match(/\bL(\d+)\/(?:\d{1,2}\.\d{1,2}\.)?(\d{4})/);
  return m ? `https://www.senat.ro/legis/PDF/${m[2]}/${m[2].slice(2)}L${m[1].padStart(3, '0')}${code}.PDF` : null;
}

/**
 * PDF-ul oficial al textului așa cum l-a depus inițiatorul, pentru butonul „Textul depus” din capul paginii. La Senat,
 * forma inițiatorului din lista de PDF-uri; la Cameră, cea de pe senat.ro când Senatul a votat primul (fișa Camerei are
 * atunci doar forma adoptată de Senat), altfel „Forma inițiatorului” de pe fișa Camerei. null când nu o știm sigur: nu
 * punem în locul ei forma adoptată, expunerea de motive sau simularea.
 */
export async function filedTextPdf(slug: string): Promise<string | null> {
  if (/^b\d/.test(slug)) {
    const bill = await getBillBySlug(slug);
    return bill?.pdfs.find((p) => p.type === 'forma_initiatorului')?.url ?? null;
  }
  const sheet = await getCdepBill(slug);
  if (!sheet) return null;
  const docs = sheet.fisa.documente ?? [];
  const doc = (re: RegExp) => docs.find((d) => re.test(d.eticheta))?.url ?? null;
  if (doc(/^Forma adoptată de Senat/i)) return senatPdf(sheet.fisa.numarSenat, 'FG') ?? doc(/^Forma inițiatorului/i);
  return doc(/^Forma inițiatorului/i) ?? senatPdf(sheet.fisa.numarSenat, 'FG');
}
