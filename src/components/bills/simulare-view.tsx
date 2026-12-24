import { ChevronDown, ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ArticleView, ViewRow } from '@/lib/simulare-data';
import type { Seg, SimReason } from '@/lib/simulare';
import { lastText } from '@/lib/act-abrogat-text';
import { linkCls } from '@/components/ui';

/**
 * Cum arată un articol din „Cum s-ar modifica legea” (src/components/bills/BillSimulare.tsx): comparația, pasajele din
 * proiect, textul în vigoare și proveniența. Fără nimic de server: îl folosesc și pagina (articolele din HTML), și
 * SimArticleLazy (articolele încărcate la cerere din /simulare/<slug>.json, la proiectele cu mult text).
 */

/** Peste atâtea caractere, textul în vigoare al unui articol nesimulat stă închis. */
const LONG = 1500;
/** Titlul textului unui act abrogat, în locul lui „Textul în vigoare”. */
const LAST_TEXT = 'Ultimul text, înainte de abrogare';

export const REASON: Record<SimReason, string> = {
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

// ─── Textul ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** „5^1” → 5<sup>1</sup>, ca pe portal. */
export function Sup({ text }: { text: string }) {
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

export const insCls = 'rounded-sm bg-brand-soft px-0.5 text-ink underline decoration-brand decoration-[1.5px] underline-offset-[3px]';
export const delCls = 'text-muted line-through decoration-1';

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
function Diff({ rows, repealed }: { rows: ViewRow[]; repealed?: boolean }) {
  return (
    <div className="grid gap-y-2.5 text-[15px] leading-7 lg:grid-cols-2 lg:gap-x-8">
      <p className="hidden text-xs font-semibold uppercase tracking-wide text-muted lg:block">{repealed ? 'Înainte de abrogare' : 'În vigoare'}</p>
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
      <h4 className="text-sm font-semibold text-ink">{title}</h4>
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
        <h4 className="text-sm font-semibold text-ink">{title}</h4>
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

export interface Source {
  form: string;
  pdf: string | null;
  date: string | null;
  readOn: string | null;
  /** Actul e abrogat: textul lui e ultimul de dinainte, nu cel în vigoare. */
  repealed?: boolean;
}

/** `a`: doar ce trebuie pentru propoziție și legături, ca să meargă și înainte de încărcarea articolului. */
export function Provenance({ a, src }: { a: Pick<ArticleView, 'outcome' | 'unchanged' | 'acteUrl'>; src: Source }) {
  const form = `${src.form}${src.date ? ` din ${src.date}` : ''}`;
  const law = src.repealed ? 'ultimul text al actului, dinainte de abrogare' : 'textul în vigoare';
  const read = src.readOn ? `${law}, citit pe ${src.readOn}` : law;
  return (
    <p className="text-sm leading-6 text-muted">
      {a.outcome === 'merged' && !a.unchanged
        ? `Schimbările sunt cele din ${form}, exact cum sunt scrise acolo; le-am pus în ${read}.`
        : `Pasajul din ${form}; ${read}.`}{' '}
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

export function ArticleBody({ a, src }: { a: ArticleView; src: Source }) {
  const now = (s: string) => (src.repealed ? lastText(s) : s);
  if (a.outcome === 'merged' && a.rows && !a.unchanged)
    return (
      <>
        <p className="text-sm leading-6 text-muted">
          <span className="mr-2 inline-block rounded-md bg-sunken px-2 text-xs font-semibold leading-6 text-body">Simulare, nu este textul oficial</span>
          <span className={insCls}>Subliniat</span> = adăugat de proiect · <span className={delCls}>tăiat</span> = {src.repealed ? 'scos din textul dinainte de abrogare' : 'scos din legea în vigoare'}
        </p>
        <ul className="space-y-1 text-sm leading-6 text-muted">
          {a.steps.map((st, i) => (
            <li key={i}>
              <span className="font-semibold text-body">{st.where}:</span> <Sup text={st.text} />
            </li>
          ))}
        </ul>
        <Diff rows={a.rows} repealed={src.repealed} />
        <Provenance a={a} src={src} />
      </>
    );
  if (a.outcome === 'merged')
    return (
      <>
        <p className="text-[15px] leading-7 text-body">
          {src.repealed
            ? 'Textul propus e identic cu ultimul text al actului, dinainte de abrogare: modificarea fusese deja făcută.'
            : 'Textul propus e identic cu cel în vigoare: modificarea pare deja făcută, de regulă printr-o lege adoptată între timp.'}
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
        {a.current && <Current text={a.current} title={src.repealed ? LAST_TEXT : 'Textul în vigoare, care ar fi abrogat'} />}
        <Provenance a={a} src={src} />
      </>
    );
  const isNew = a.reason === 'articol_nou';
  return (
    <>
      <p className="text-[15px] leading-7 text-body">
        {isNew ? (
          now('Proiectul introduce un articol nou; nu există în textul în vigoare.')
        ) : (
          <>
            <span className="font-semibold text-ink">Nu am generat o simulare pentru această modificare</span>
            {a.reason ? `: ${now(REASON[a.reason])}` : '.'} {now('Mai jos, pasajul din proiect, întocmai, și textul în vigoare.')}
          </>
        )}
      </p>
      <Passages steps={a.steps} title="Pasajul din proiect" />
      {a.current && <Current text={a.current} title={src.repealed ? LAST_TEXT : 'Textul în vigoare'} />}
      <Provenance a={a} src={src} />
    </>
  );
}

/**
 * Ce face proiectul cu articolul, pe rândul lui: „alineat modificat”, „abrogat”. Unde n-am putut pune schimbarea în text,
 * trimitem la pasaj, fără „modificat”: la B606/2026, lângă art. 96^1 intră de fapt un articol nou, 96^2.
 */
export const kindOf = (a: Pick<ArticleView, 'outcome' | 'unchanged' | 'summary' | 'reason'>, repealed = false) => {
  if (a.outcome === 'merged') return a.unchanged ? (repealed ? 'la fel ca ultimul text' : 'deja în vigoare') : a.summary;
  if (a.outcome === 'repeal') return 'abrogat';
  return a.reason === 'articol_nou' || a.reason === 'articol_nou_exista' ? 'articol nou' : 'vezi ce scrie în proiect';
};

export const summaryCls =
  'flex min-h-14 cursor-pointer items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-sunken/60 [&::-webkit-details-marker]:hidden';
export const bodyCls = 'space-y-4 border-t border-line px-5 pb-6 pt-4';

/** Rândul închis al unui articol: numărul și ce face proiectul cu el. */
export function ArticleSummary({ label, kind }: { label: string; kind: string }) {
  return (
    <>
      <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className="text-base font-semibold text-ink">
          <Sup text={label} />
        </span>
        <span className="text-sm text-muted">{kind}</span>
      </span>
      <ChevronDown className="chevron h-5 w-5 shrink-0 text-muted" aria-hidden />
    </>
  );
}

export function Article({ a, src, open }: { a: ArticleView; src: Source; open: boolean }) {
  return (
    <details open={open} className="group">
      <summary className={summaryCls}>
        <ArticleSummary label={a.label} kind={kindOf(a, src.repealed)} />
      </summary>
      <div className={bodyCls}>
        <ArticleBody a={a} src={src} />
      </div>
    </details>
  );
}
