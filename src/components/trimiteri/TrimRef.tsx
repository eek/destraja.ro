'use client';

import { Fragment, type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from '@/components/site/Link';
import { ExternalLink, X } from 'lucide-react';
import { useAnchoredPopover } from '@/components/useAnchoredPopover';
import { LawText } from '@/components/cite/CiteRef';
import { plainNote, supText, type RefPart } from '@/lib/trimiteri-shared';

/** Fișa unei trimiteri (scripts/trimiteri/text-refs.mjs): ce e, ce i s-a întâmplat, ce scria, unde duce. */
interface RefCard {
  /** Titlul („Art. 68 alin. (2^1) din Codul silvic (Legea nr. 46/2008)”) și, pentru o lege, despre ce e. */
  t: string;
  n?: string | null;
  /** Ce i s-a întâmplat („… a fost abrogat la 9 ianuarie 2025 prin …”). */
  s?: string;
  /** Textul (ce scria înainte sau ce scrie acum), cu eticheta lui. */
  l?: string | null;
  x?: string | null;
  more?: boolean;
  /** Prevederea care a abrogat-o: titlu, text, legătură. */
  rt?: string;
  rx?: string;
  rh?: string;
  note?: string;
  /** Unde duce clicul; e=1 pentru o legătură în afara site-ului. */
  h: string;
  hl: string;
  e?: 1;
}
type Cards = Record<string, RefCard>;

// Fișele se încarcă o dată pe pagină: la primul hover, atingere sau focus, ori după ce pagina s-a liniștit (ca legăturile
// să ducă de la început la articol, nu doar la pagina actului).
let cards: Cards | null = null;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();
function loadCards() {
  if (cards || pending) return;
  pending = fetch('/trimiteri/refs.json')
    .then((r) => (r.ok ? (r.json() as Promise<Cards>) : null))
    .catch(() => null)
    .then((data) => {
      pending = null;
      if (!data) return;
      cards = data;
      listeners.forEach((l) => l());
    });
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const useCards = () => useSyncExternalStore(subscribe, () => cards, () => null);
function useLoadSoon() {
  useEffect(() => {
    if (cards) return;
    const t = setTimeout(loadCards, 1500);
    return () => clearTimeout(t);
  }, []);
}

/** „act|art-68/alin-2^1” → /acte/act: adresa de rezervă, până se încarcă fișele. */
const fallbackHref = (k: string) => `/acte/${k.split('|')[0]}`;

const OPEN_DELAY = 280;
const CLOSE_DELAY = 220;
const linkCls = 'inline-flex items-center gap-1 font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2';

/**
 * O trimitere dintr-o frază („art. 68 alin. (2¹) din Legea nr. 46/2008”): o legătură care arată ca textul din jur, cu o
 * subliniere punctată discretă. Clicul duce la text (la forma de dinaintea abrogării, dacă a fost abrogat). Cu mouse-ul,
 * hover-ul arată fișa: ce scria, când și prin ce a fost abrogat, prevederea care l-a abrogat. Pe telefon, prima atingere
 * deschide fișa (o foaie jos), cu legătura în ea; la tastatură, fișa apare la focus.
 */
export default function TrimRef({ k, children }: { k: string; children: ReactNode }) {
  const all = useCards();
  useLoadSoon();
  const card = all?.[k] ?? null;
  const { id, btn, pop } = useAnchoredPopover<HTMLSpanElement, HTMLAnchorElement>();
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPointer = useRef<string>('mouse');

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const show = useCallback(() => {
    loadCards();
    const p = pop.current;
    if (p && !p.matches(':popover-open')) p.showPopover();
  }, [pop]);
  const hide = useCallback(() => {
    const p = pop.current;
    if (p?.matches(':popover-open')) p.hidePopover();
  }, [pop]);

  useEffect(() => {
    const p = pop.current;
    if (!p) return;
    const onToggle = (e: Event) => setOpen((e as ToggleEvent).newState === 'open');
    p.addEventListener('toggle', onToggle);
    return () => p.removeEventListener('toggle', onToggle);
  }, [pop]);
  useEffect(() => clear, []);

  const enter = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    loadCards();
    clear();
    if (!open) timer.current = setTimeout(show, OPEN_DELAY);
  };
  const leave = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    clear();
    timer.current = setTimeout(hide, CLOSE_DELAY);
  };
  // Pe ecranele tactile nu există hover: prima atingere deschide fișa, legătura e în ea.
  const onClick = (e: React.MouseEvent) => {
    if (lastPointer.current === 'mouse' || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (open) hide();
    else show();
  };

  const href = card?.h ?? fallbackHref(k);
  const external = card?.e === 1;

  return (
    <>
      <a
        ref={btn}
        href={href}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        aria-describedby={open ? id : undefined}
        onPointerDown={(e) => {
          lastPointer.current = e.pointerType;
          loadCards();
        }}
        onPointerEnter={enter}
        onPointerLeave={leave}
        onClick={onClick}
        onFocus={(e) => {
          loadCards();
          if (e.currentTarget.matches(':focus-visible')) {
            clear();
            timer.current = setTimeout(show, OPEN_DELAY);
          }
        }}
        onBlur={(e) => {
          // Fișa se închide doar când focusul pleacă în altă parte a paginii (Tab mai departe). Cu Tab în fișă (butonul de
          // închidere, legăturile ei) sau la o atingere pe textul ei (focusul nu merge nicăieri), rămâne deschisă.
          const to = e.relatedTarget as Node | null;
          if (!to || pop.current?.contains(to)) return;
          clear();
          timer.current = setTimeout(hide, CLOSE_DELAY);
        }}
        className={`rounded-[3px] underline decoration-dotted decoration-[1.5px] underline-offset-[3px] transition-[text-decoration-color,background-color] duration-150 ${
          open ? 'bg-brand-soft decoration-link shadow-[0_0_0_2px_var(--brand-soft)]' : 'decoration-faint hover:decoration-link'
        }`}
      >
        {children}
      </a>
      <span
        ref={pop}
        id={id}
        popover="auto"
        role="dialog"
        aria-labelledby={`${id}-t`}
        onPointerEnter={(e) => e.pointerType === 'mouse' && clear()}
        onPointerLeave={leave}
        onBlur={(e) => {
          const to = e.relatedTarget as Node | null;
          if (!to || pop.current?.contains(to) || btn.current === to) return;
          clear();
          timer.current = setTimeout(hide, CLOSE_DELAY);
        }}
        className="fixed inset-auto m-0 max-h-[min(46rem,calc(100dvh-2rem))] w-[28rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-line bg-surface text-left font-sans text-sm font-normal leading-6 tracking-normal text-body shadow-[var(--shadow-lift)] [&:popover-open]:flex max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[85dvh] max-sm:w-auto max-sm:max-w-none max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[env(safe-area-inset-bottom)] max-sm:backdrop:bg-black/50"
      >
        <span className="flex shrink-0 items-start justify-between gap-3 px-5 pb-2 pt-4 max-sm:mb-1 max-sm:min-h-14 max-sm:items-center max-sm:border-b max-sm:border-line max-sm:py-1.5 max-sm:pr-2">
          <span id={`${id}-t`} className="block text-[15px] font-semibold leading-6 text-ink max-sm:text-base">
            {supText(card?.t ?? (typeof children === 'string' ? children : 'Trimitere'))}
          </span>
          <button
            type="button"
            onClick={hide}
            aria-label="Închide"
            className="-mr-2 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink max-sm:m-0 max-sm:h-11 max-sm:w-11"
          >
            <X className="h-4 w-4 max-sm:h-5 max-sm:w-5" aria-hidden />
          </button>
        </span>
        {open && <Body card={card} loading={!all} href={href} external={external} />}
      </span>
    </>
  );
}

function Body({ card, loading, href, external }: { card: RefCard | null; loading: boolean; href: string; external: boolean }) {
  if (!card)
    return (
      <span className="block px-5 pb-5 text-muted">
        {loading ? 'Se încarcă…' : 'Nu am putut încărca fișa acum.'}{' '}
        <a href={href} className={linkCls}>
          Deschide legea
        </a>
      </span>
    );
  return (
    <>
      <span className="block overflow-y-auto overscroll-contain px-5 pb-3">
        {card.n && <span className="block text-[13px] leading-5 text-muted">{card.n}</span>}
        {card.s && <span className="mt-1 block text-[14px] leading-6 text-ink">{supText(card.s)}</span>}
        {/* Unde e scrisă abrogarea, sus, ca să se vadă și când fișa nu încape întreagă pe ecran. */}
        {card.rt && (
          <span className="mt-1.5 block text-[13px] leading-5 text-body">
            Unde scrie abrogarea:{' '}
            {card.rh ? (
              <a href={card.rh} className="font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2">
                {supText(card.rt)}
              </a>
            ) : (
              supText(card.rt)
            )}
          </span>
        )}
        {card.x && (
          <span className="mt-3 block">
            {card.l && <span className="mb-1.5 block text-[13px] font-semibold leading-5 text-muted">{supText(card.l)}</span>}
            <LawText text={card.x} />
            {card.more && <span className="mt-1 block text-[13px] text-muted">Textul continuă în lege.</span>}
          </span>
        )}
        {card.rx && (
          <span className="mt-4 block border-t border-line pt-3">
            <span className="block text-[13px] font-semibold leading-5 text-muted">
              Ce scrie {card.rt ? `la ${supText(card.rt.replace(/^Art\./, 'art.'))}` : 'în prevederea care abrogă'}
            </span>
            <span className="mt-1.5 block">
              <LawText text={card.rx} />
            </span>
          </span>
        )}
        {card.note && <span className="mt-3 block text-[13px] leading-5 text-muted">{card.note}</span>}
      </span>
      <span className="block border-t border-line px-5 pb-4 pt-3">
        <a href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className={linkCls}>
          {card.hl}
          {external && (
            <>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              <span className="sr-only">(se deschide într-o filă nouă)</span>
            </>
          )}
        </a>
        <span className="mt-2 block text-xs leading-5 text-muted">
          Formele consolidate sunt informative; textul oficial e cel publicat în Monitorul Oficial.
        </span>
      </span>
    </>
  );
}

/**
 * O frază cu trimiterile ei legate. `note`: și datele ISO scrise în română (notele de verificare); altfel doar indicii
 * articolelor (118¹). Trimiterile la proiecte („@/camera/…”) sunt legături simple.
 */
export function RefParts({ parts, note = false }: { parts: RefPart[]; note?: boolean }) {
  const fmt = note ? plainNote : supText;
  return (
    <>
      {parts.map((p, i) => {
        if (typeof p === 'string') return <Fragment key={i}>{fmt(p)}</Fragment>;
        if (p.k.startsWith('@'))
          return (
            <Link key={i} href={p.k.slice(1)} className="underline decoration-1 underline-offset-[3px] hover:decoration-2">
              {fmt(p.t)}
            </Link>
          );
        return (
          <TrimRef key={i} k={p.k}>
            {fmt(p.t)}
          </TrimRef>
        );
      })}
    </>
  );
}

/** O legătură de dovadă („Vezi Legea nr. 95/2016”) care duce unde duce fișa: la articol, în forma potrivită. */
export function RefLink({ k, fallback, className, children }: { k?: string; fallback: string; className: string; children: ReactNode }) {
  const all = useCards();
  useLoadSoon();
  const card = k ? all?.[k] : null;
  const external = card?.e === 1;
  return (
    <a href={card?.h ?? fallback} className={className} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      {children}
      {external && (
        <>
          <ExternalLink aria-hidden className="h-3.5 w-3.5" />
          <span className="sr-only"> (se deschide într-o filă nouă)</span>
        </>
      )}
    </a>
  );
}
