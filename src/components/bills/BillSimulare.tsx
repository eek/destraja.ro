import { ChevronDown, ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { getSimulare, type ArticleView, type ViewRow } from '@/lib/simulare-data';
import type { Seg, SimReason } from '@/lib/simulare';
import { getBillBySlug } from '@/lib/bills';
import { getCdepBill } from '@/lib/cdep';
import { countWord } from '@/lib/format';
import { linkCls, panel } from '@/components/ui';

/**
 * „Cum s-ar modifica legea”: pentru fiecare articol al unei legi în vigoare pe care proiectul îl modifică, textul de acum
 * și cel propus, cu ce se adaugă și ce se scoate (src/lib/simulare-data.ts). E o simulare, nu text oficial: o facem doar
 * unde instrucțiunea se aplică exact; în rest arătăm textul în vigoare și pasajul din proiect, așa cum e scris.
 * Pe telefon, comparația e pe un singur rând (subliniat = adăugat, tăiat = scos); de la lg, pe două coloane.
 */

/** Câte articole se văd deschise; restul stau închise, iar peste LISTED stau sub „Încă N articole”. */
const OPEN = 3;
const LISTED = 12;
/** Peste atâtea caractere, textul în vigoare al unui articol nesimulat stă închis. */
const LONG = 1500;

const REASON: Record<SimReason, string> = {
  articol_nou: 'proiectul introduce un articol nou.',
  articol_nou_exista: 'proiectul introduce un articol cu un număr care există deja în textul în vigoare.',
  act_de_modificare: 'instrucțiunea privește un articol al unei legi de modificare, nu textul în vigoare.',
  articol_duplicat: 'în textul în vigoare apar mai multe articole cu acest număr.',
  fara_text_in_vigoare: 'nu avem textul în vigoare al articolului.',
  note_in_text: 'textul în vigoare are note ale Portalului Legislativ pe care nu le putem separa sigur de text.',
  instructiune_negasita: 'n-am găsit instrucțiunea întocmai în textul proiectului.',
  instructiuni_diferite: 'cele două citiri ale proiectului nu dau aceleași instrucțiuni pentru acest articol.',
  sintagma: 'proiectul schimbă cuvinte în interiorul textului, nu un alineat sau o literă întreagă.',
  anexa: 'modificarea privește o anexă.',
  punct: 'modificarea privește un punct dintr-o enumerare numerotată.',
  teza: 'modificarea privește doar o frază (teză) din alineat.',
  parte_din_unitate: 'modificarea privește doar o parte a alineatului.',
  renumerotare: 'proiectul renumerotează părți ale articolului.',
  titlu: 'modificarea privește o denumire sau un titlu.',
  mai_multe_articole: 'instrucțiunea atinge mai multe articole deodată.',
  instructiune_nerecunoscuta: 'formularea instrucțiunii nu e una pe care o putem aplica exact.',
  ghilimele: 'nu am putut delimita sigur, în proiect, unde începe și unde se termină textul nou.',
  text_dupa_citat: 'după textul nou, proiectul continuă cu alt text pe care nu-l putem încadra sigur.',
  fara_text_nou: 'n-am găsit textul nou în proiect.',
  ocr: 'textul proiectului e recunoscut dintr-o scanare și poate avea litere citite greșit.',
  eticheta_articol: 'textul nou poartă alt număr de articol decât cel din instrucțiune.',
  ancora_negasita: 'n-am găsit în textul în vigoare locul în care s-ar face modificarea.',
  ancora_multipla: 'locul modificării apare de mai multe ori în textul în vigoare.',
  numar_existent: 'numărul alineatului sau al literei noi există deja în textul în vigoare, cu alt cuprins.',
  numere_diferite: 'numerele din textul nou nu se potrivesc cu cele din instrucțiune.',
  ordine: 'numerotarea din textul în vigoare sau din rezultat nu e în ordine.',
  enumerare_lipsa: 'textul nou pare să fie doar începutul unei enumerări.',
  continuare_ambigua: 'nu e clar unde se termină, în textul în vigoare, litera modificată.',
  abrogare_combinata: 'proiectul abrogă articolul și îl și modifică.',
  operatie_oprita: 'acest fel de modificare nu îl simulăm deocamdată.',
};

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

// ─── Textul ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** „5^1” → 5<sup>1</sup>, ca pe portal. */
function Sup({ text }: { text: string }) {
  const parts = text.split(/\^(\d+)/);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <sup key={i} className="text-[0.7em]">
            {p}
          </sup>
        ) : (
          p
        ),
      )}
    </>
  );
}

const insCls = 'rounded-sm bg-brand-soft px-0.5 text-ink underline decoration-brand decoration-[1.5px] underline-offset-[3px]';
const delCls = 'text-muted line-through decoration-1';

function Ins({ children }: { children: ReactNode }) {
  return (
    <ins className={insCls}>
      <span className="sr-only">[adăugat: </span>
      {children}
      <span className="sr-only">]</span>
    </ins>
  );
}
function Del({ children }: { children: ReactNode }) {
  return (
    <del className={delCls}>
      <span className="sr-only">[scos: </span>
      {children}
      <span className="sr-only">]</span>
    </del>
  );
}

/** Un rând schimbat: pe un singur rând (side = 'both'), sau doar partea de acum / cea propusă. */
function Segs({ segs, side }: { segs: Seg[]; side: 'both' | 'a' | 'b' }) {
  return (
    <>
      {segs.map((s, i) =>
        s.t === 'eq' ? (
          <Sup key={i} text={side === 'a' ? s.a : s.b} />
        ) : s.t === 'del' ? (
          side !== 'b' && (
            <Del key={i}>
              <Sup text={s.s} />
            </Del>
          )
        ) : (
          side !== 'a' && (
            <Ins key={i}>
              <Sup text={s.s} />
            </Ins>
          )
        ),
      )}
    </>
  );
}

const rowText = (segs: Seg[]) => segs.map((s) => (s.t === 'eq' ? s.b : s.s)).join('');
const tag = 'mr-1.5 inline-block rounded bg-sunken px-1.5 py-px align-[1px] text-[11px] font-semibold uppercase tracking-wide text-body';

/** Comparația: rândurile neschimbate pe toată lățimea, cele schimbate pe două coloane de la lg. */
function Diff({ rows }: { rows: ViewRow[] }) {
  return (
    <div className="grid gap-y-2.5 text-[15px] leading-7 lg:grid-cols-2 lg:gap-x-8">
      <p className="hidden text-xs font-semibold uppercase tracking-wide text-muted lg:block">În vigoare</p>
      <p className="hidden text-xs font-semibold uppercase tracking-wide text-muted lg:block">Propus de proiect</p>
      {rows.map((r, i) => {
        if (r.kind === 'skip')
          return (
            <p key={i} className="text-sm italic text-faint lg:col-span-2">
              {r.label}
            </p>
          );
        if (r.kind === 'same')
          return (
            <p key={i} className="text-body lg:col-span-2">
              <Sup text={rowText(r.segs)} />
            </p>
          );
        if (r.kind === 'added')
          return (
            <p key={i} className="text-ink lg:col-start-2">
              <span className={tag}>nou</span>
              <Ins>
                <Sup text={rowText(r.segs)} />
              </Ins>
            </p>
          );
        if (r.kind === 'removed')
          return (
            <p key={i} className="lg:col-start-1">
              <span className={tag}>scos</span>
              <Del>
                <Sup text={rowText(r.segs)} />
              </Del>
            </p>
          );
        return [
          <p key={`${i}u`} className="text-ink lg:hidden">
            <Segs segs={r.segs} side="both" />
          </p>,
          <p key={`${i}a`} className="hidden text-body lg:col-start-1 lg:block">
            <Segs segs={r.segs} side="a" />
          </p>,
          <p key={`${i}b`} className="hidden text-ink lg:col-start-2 lg:block">
            <Segs segs={r.segs} side="b" />
          </p>,
        ];
      })}
    </div>
  );
}

function Plain({ text, className = '' }: { text: string; className?: string }) {
  return (
    <div className={`space-y-1.5 text-[15px] leading-7 text-body ${className}`}>
      {text.split('\n').map((l, i) => (
        <p key={i}>
          <Sup text={l} />
        </p>
      ))}
    </div>
  );
}

/** Pasajul din proiect, întocmai (instrucțiunea și textul nou), cu locul lui. */
function Passages({ steps, title }: { steps: ArticleView['steps']; title: string }) {
  return (
    <div>
      <h5 className="text-sm font-semibold text-ink">{title}</h5>
      <div className="mt-2 space-y-3">
        {steps.map((st, i) => (
          <blockquote key={i} className="border-l-2 border-line-strong pl-4">
            <p className="text-xs font-semibold text-muted">{st.where}</p>
            <Plain text={st.text} className="mt-1" />
          </blockquote>
        ))}
      </div>
    </div>
  );
}

function Current({ text, title }: { text: string; title: string }) {
  if (text.length <= LONG)
    return (
      <div>
        <h5 className="text-sm font-semibold text-ink">{title}</h5>
        <Plain text={text} className="mt-2" />
      </div>
    );
  return (
    <details className="group/cur">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="chevron h-4 w-4 text-muted" aria-hidden />
      </summary>
      <Plain text={text} className="mt-2" />
    </details>
  );
}

// ─── Articolul ──────────────────────────────────────────────────────────────────────────────────────────────────────

interface Source {
  form: string;
  pdf: string | null;
  date: string | null;
  readOn: string | null;
}

function Provenance({ a, src }: { a: ArticleView; src: Source }) {
  const form = `${src.form}${src.date ? ` din ${src.date}` : ''}`;
  const read = src.readOn ? `textul în vigoare citit pe ${src.readOn}` : 'textul în vigoare din Portalul Legislativ';
  return (
    <p className="text-sm leading-6 text-muted">
      {a.outcome === 'merged' && !a.unchanged ? `Simulare după ${form} și ${read}.` : `Pasajul din ${form}; ${read}.`}{' '}
      {a.acteUrl && (
        <a href={a.acteUrl} className={linkCls}>
          Articolul în biblioteca de acte
        </a>
      )}
      {a.acteUrl && src.pdf && ' · '}
      {src.pdf && (
        <a href={src.pdf} target="_blank" rel="noopener noreferrer" className={`${linkCls} inline-flex items-center gap-1`}>
          Proiectul (PDF)
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          <span className="sr-only">(se deschide într-o filă nouă)</span>
        </a>
      )}
    </p>
  );
}

function ArticleBody({ a, src }: { a: ArticleView; src: Source }) {
  if (a.outcome === 'merged' && a.rows && !a.unchanged)
    return (
      <>
        <p className="inline-block rounded-md bg-sunken px-2 py-0.5 text-xs font-semibold text-body">Simulare — nu este textul oficial</p>
        <ul className="space-y-1 text-sm leading-6 text-muted">
          {a.steps.map((st, i) => (
            <li key={i}>
              <span className="font-semibold text-body">{st.where}:</span> <Sup text={st.text} />
            </li>
          ))}
        </ul>
        <Diff rows={a.rows} />
        <Provenance a={a} src={src} />
      </>
    );
  if (a.outcome === 'merged')
    return (
      <>
        <p className="text-[15px] leading-7 text-body">
          Textul propus e identic cu cel în vigoare: modificarea pare deja făcută, de regulă printr-o lege adoptată între timp.
        </p>
        <ul className="space-y-1 text-sm leading-6 text-muted">
          {a.steps.map((st, i) => (
            <li key={i}>
              <span className="font-semibold text-body">{st.where}:</span> <Sup text={st.text} />
            </li>
          ))}
        </ul>
        <Provenance a={a} src={src} />
      </>
    );
  if (a.outcome === 'repeal')
    return (
      <>
        <p className="text-[15px] font-semibold leading-7 text-ink">Proiectul propune abrogarea articolului.</p>
        <Passages steps={a.steps} title="Pasajul din proiect" />
        {a.current && <Current text={a.current} title="Textul în vigoare, care ar fi abrogat" />}
        <Provenance a={a} src={src} />
      </>
    );
  const isNew = a.reason === 'articol_nou';
  return (
    <>
      <p className="text-[15px] leading-7 text-body">
        {isNew ? (
          'Proiectul introduce un articol nou; nu există în textul în vigoare.'
        ) : (
          <>
            <span className="font-semibold text-ink">Nu am generat o simulare pentru această modificare</span>
            {a.reason ? `: ${REASON[a.reason]}` : '.'} Mai jos, pasajul din proiect, întocmai, și textul în vigoare.
          </>
        )}
      </p>
      <Passages steps={a.steps} title="Pasajul din proiect" />
      {a.current && <Current text={a.current} title="Textul în vigoare" />}
      <Provenance a={a} src={src} />
    </>
  );
}

function Article({ a, src, open }: { a: ArticleView; src: Source; open: boolean }) {
  const kind = a.outcome === 'merged' ? (a.unchanged ? 'deja în vigoare' : a.summary) : a.outcome === 'repeal' ? 'abrogat' : a.reason === 'articol_nou' ? 'articol nou' : 'fără simulare';
  return (
    <details open={open} className="group">
      <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-sunken/60 [&::-webkit-details-marker]:hidden">
        <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className="text-base font-semibold text-ink">
            <Sup text={a.label} />
          </span>
          <span className="text-sm text-muted">{kind}</span>
        </span>
        <ChevronDown className="chevron h-5 w-5 shrink-0 text-muted" aria-hidden />
      </summary>
      <div className="space-y-4 border-t border-line px-5 pb-6 pt-4">
        <ArticleBody a={a} src={src} />
      </div>
    </details>
  );
}

// ─── Secțiunea ──────────────────────────────────────────────────────────────────────────────────────────────────────

export default async function BillSimulare({ slug, className = 'mt-14' }: { slug: string; className?: string }) {
  const view = await getSimulare(slug);
  if (!view) return null;
  const { pdf, date } = await formSource(slug, view.form);
  let shown = 0;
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
        {view.acts.map((act) => {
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
                {head.map((a) => (
                  <Article key={a.num} a={a} src={src} open={shown++ < OPEN} />
                ))}
                {rest.length > 0 && (
                  <details className="group/rest">
                    <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-5 py-3.5 text-base font-semibold text-ink transition-colors hover:bg-sunken/60 [&::-webkit-details-marker]:hidden">
                      Încă {countWord(rest.length, 'articol', 'articole')}
                      <ChevronDown className="chevron h-5 w-5 shrink-0 text-muted" aria-hidden />
                    </summary>
                    <div className="divide-y divide-line border-t border-line">
                      {rest.map((a) => (
                        <Article key={a.num} a={a} src={src} open={false} />
                      ))}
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
