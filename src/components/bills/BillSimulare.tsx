import { ChevronDown } from 'lucide-react';
import { getSimulare, type ArticleView } from '@/lib/simulare-data';
import { inlineKeys, keyOf } from '@/lib/simulare-split';
import { getBillBySlug } from '@/lib/bills';
import { getCdepBill } from '@/lib/cdep';
import { countWord } from '@/lib/format';
import { panel } from '@/components/ui';
import { Article, delCls, insCls, kindOf, type Source } from './simulare-view';
import SimArticleLazy from './SimArticleLazy';

/**
 * „Cum s-ar modifica legea”: pentru fiecare articol al unei legi în vigoare pe care proiectul îl modifică, textul de acum
 * și cel propus, cu ce se adaugă și ce se scoate (src/lib/simulare-data.ts). E o simulare, nu text oficial: o facem doar
 * unde instrucțiunea se aplică exact; în rest arătăm textul în vigoare și pasajul din proiect, așa cum e scris.
 * Pe telefon, comparația e pe un singur rând (subliniat = adăugat, tăiat = scos); de la lg, pe două coloane.
 */

/**
 * Câte articole se văd deschise; restul stau închise, iar peste LISTED stau sub „Încă N articole”. La proiectele cu mult
 * text, articolele de după primele INLINE_CHARS caractere vin la cerere (src/lib/simulare-split.ts).
 */
const OPEN = 3;
const LISTED = 12;

/** „2026-11-24” sau „24-11-2026” / „24.11.2026” → „24.11.2026”. */
function dotted(d: string | null | undefined): string | null {
  if (!d) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  m = /^(\d{2})[-.](\d{2})[-.](\d{4})$/.exec(d.trim());
  return m ? `${m[1]}.${m[2]}.${m[3]}` : null;
}

/** Forma de pe senat.ro după numărul de la Senat („L123/2026”): FG = a inițiatorului, FS = adoptată de Senat. */
function senatPdf(numarSenat: string | null | undefined, code: 'FG' | 'FS') {
  const m = numarSenat?.match(/\bL(\d+)\/(?:\d{1,2}\.\d{1,2}\.)?(\d{4})/);
  return m ? `https://www.senat.ro/legis/PDF/${m[2]}/${m[2].slice(2)}L${m[1].padStart(3, '0')}${code}.PDF` : null;
}

/** PDF-ul oficial al formei simulate și ziua ei; ziua lipsește când fișa nu o arată fără echivoc. */
async function formSource(slug: string, form: string | null): Promise<{ pdf: string | null; date: string | null }> {
  if (/^b\d/.test(slug)) {
    const bill = await getBillBySlug(slug);
    if (!bill || form !== 'initiator') return { pdf: null, date: null };
    return { pdf: bill.pdfs.find((p) => p.type === 'forma_initiatorului')?.url ?? null, date: dotted(bill.timeline[0]?.date) };
  }
  const sheet = await getCdepBill(slug);
  if (!sheet) return { pdf: null, date: null };
  const docs = sheet.fisa.documente ?? [];
  const doc = (re: RegExp) => docs.find((d) => re.test(d.eticheta))?.url ?? null;
  const only = (re: RegExp) => {
    const hits = sheet.fisa.timeline.filter((t) => re.test(t.actiune));
    return hits.length === 1 ? dotted(hits[0].data) : null;
  };
  const fromSenate = Boolean(doc(/^Forma adoptată de Senat/i));
  if (form === 'initiator')
    return {
      pdf: fromSenate ? senatPdf(sheet.fisa.numarSenat, 'FG') : doc(/^Forma inițiatorului/i),
      date: dotted(sheet.fisa.timeline[0]?.data),
    };
  if (form === 'senat') return { pdf: doc(/^Forma adoptată de Senat/i) ?? senatPdf(sheet.fisa.numarSenat, 'FS'), date: only(/^adoptat[aă] de Senat\b/i) };
  if (form === 'camera') return { pdf: doc(/^Forma adoptată de Cameră/i), date: only(/^adoptat[aă] de Camera Deputa/i) };
  return { pdf: null, date: null };
}


// ─── Secțiunea ──────────────────────────────────────────────────────────────────────────────────────────────────────

export default async function BillSimulare({ slug, className = 'mt-14' }: { slug: string; className?: string }) {
  const view = await getSimulare(slug);
  if (!view) return null;
  const { pdf, date } = await formSource(slug, view.form);
  const inline = inlineKeys(view);
  let shown = 0;
  /** Articolul din pagină sau, dacă nu încape, rândul lui cu textul la cerere. */
  const item = (i: number, a: ArticleView, src: Source, open: boolean) =>
    inline.has(keyOf(i, a.num)) ? (
      <Article key={a.num} a={a} src={src} open={open} />
    ) : (
      <SimArticleLazy
        key={a.num}
        src={`/simulare/${slug}.json`}
        k={keyOf(i, a.num)}
        label={a.label}
        kind={kindOf(a)}
        stub={{ outcome: a.outcome, unchanged: a.unchanged, acteUrl: a.acteUrl }}
        source={src}
      />
    );
  return (
    <section id="simulare" aria-labelledby="simulare-titlu" className={`${className} scroll-mt-20`}>
      <h2 id="simulare-titlu" className="font-display text-2xl font-normal sm:text-3xl">
        Cum s-ar modifica legea
      </h2>
      <p className="mt-2 max-w-[64ch] text-[15px] leading-7 text-muted">
        Pentru fiecare articol din legile în vigoare pe care proiectul le schimbă: textul de acum și cel propus. Punem modificarea în text doar când
        instrucțiunea proiectului se aplică exact; altfel arătăm pasajul din proiect așa cum e scris. Textul oficial rămâne cel publicat în Monitorul
        Oficial.
      </p>
      <p className="mt-3 text-sm text-muted">
        <span className={insCls}>Subliniat</span> = adăugat de proiect · <span className={delCls}>tăiat</span> = scos din textul în vigoare
      </p>
      <div className="mt-5 space-y-6">
        {view.acts.map((act, i) => {
          const src: Source = { form: view.formLabel, pdf, date, readOn: dotted(act.readOn) };
          const head = act.articles.slice(0, LISTED);
          const rest = act.articles.slice(LISTED);
          return (
            <div key={act.reference}>
              <h3 className="text-base font-semibold text-ink">
                {act.reference.replace(/\bnr\.\s*(?=\d)/g, 'nr. ')}
                <span className="font-normal text-muted"> · {countWord(act.articles.length, 'articol', 'articole')}</span>
              </h3>
              <div className={`${panel} mt-3 divide-y divide-line overflow-hidden`}>
                {head.map((a) => item(i, a, src, shown++ < OPEN))}
                {rest.length > 0 && (
                  <details className="group/rest">
                    <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-5 py-3.5 text-base font-semibold text-ink transition-colors hover:bg-sunken/60 [&::-webkit-details-marker]:hidden">
                      Încă {countWord(rest.length, 'articol', 'articole')}
                      <ChevronDown className="chevron h-5 w-5 shrink-0 text-muted" aria-hidden />
                    </summary>
                    <div className="divide-y divide-line border-t border-line">
                      {rest.map((a) => item(i, a, src, false))}
                    </div>
                  </details>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
