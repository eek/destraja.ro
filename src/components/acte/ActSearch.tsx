'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, CornerDownLeft, Search, Scale } from 'lucide-react';
import { btnPrimary } from '@/components/ui';
import { track } from '@/lib/analytics';
import { formatDateRo } from '@/lib/format';
import { ACT_STATUS, actSearchHref, searchHref } from '@/lib/search';

/** Un act din răspunsul /acte/api/cauta (contractul §10.1), doar câmpurile pe care le arătăm. */
type Hit = {
  act_id: string;
  cite: string;
  title: string | null;
  status: string;
  url: string;
  mo: { number: number | null; bis: boolean; date: string | null } | null;
};
type Option = { kind: 'act'; hit: Hit } | { kind: 'all' } | { kind: 'bills' };

const SUGGESTIONS = 6;
// Arhiva actelor primește 60 de cereri pe minut de la un vizitator: sugestiile pleacă doar după o scurtă pauză în scris.
const PAUSE_MS = 220;
const answers = new Map<string, Hit[]>();

const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+/, '');

/** „Monitorul Oficial nr. 393 din 8 mai 2006”, cât se știe din el. */
function moLine(mo: Hit['mo']) {
  if (!mo?.date) return null;
  return mo.number ? `Monitorul Oficial nr. ${mo.number}${mo.bis ? ' bis' : ''} din ${formatDateRo(mo.date)}` : `Monitorul Oficial din ${formatDateRo(mo.date)}`;
}

/**
 * Căutarea în actele din Monitorul Oficial (destrajă.ro/acte): un formular GET spre /acte/cauta, care merge și fără
 * JavaScript. Cât scrii, primele acte găsite după număr sau titlu apar dedesubt (același API ca pagina de rezultate);
 * Enter fără o sugestie aleasă deschide toate rezultatele. Tiparul e combobox-ul ARIA, ca la căutarea proiectelor.
 * Paginile actelor vin de la serverul actelor, nu din build-ul site-ului, deci le deschidem cu o navigare întreagă.
 */
export default function ActSearch({ from }: { from: 'mo' | 'acasa' }) {
  const id = useId();
  const listId = `${id}-lista`;
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ q: string; hits: Hit[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const text = q.trim();
  useEffect(() => {
    if (text.length < 2) return;
    const cached = answers.get(text);
    if (cached) {
      setFound({ q: text, hits: cached });
      return;
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/acte/api/cauta?${new URLSearchParams({ q: text.slice(0, 200), limit: String(SUGGESTIONS) })}`, { signal: ctl.signal })
        .then((r) => (r.ok ? (r.json() as Promise<{ results: Hit[] }>) : Promise.reject(new Error(`acte ${r.status}`))))
        .then(({ results }) => {
          answers.set(text, results);
          setFound({ q: text, hits: results });
        })
        // Fără răspuns (arhiva oprită, prea multe cereri): rămâne rândul „Toate rezultatele”, care merge oricum.
        .catch(() => {});
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [text]);

  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!form.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, []);

  // Sugestiile de la căutarea de dinainte rămân cât sosește răspunsul nou, ca lista să nu clipească la fiecare literă.
  const hits = text.length >= 2 && found ? found.hits : [];
  const none = found?.q === text && hits.length === 0;
  const options: Option[] =
    text.length < 2 ? [] : none ? [{ kind: 'bills' }] : [...hits.map((hit) => ({ kind: 'act' as const, hit })), { kind: 'all' as const }];
  const expanded = open && options.length > 0;

  const go = (o: Option) => {
    setOpen(false);
    setActive(-1);
    if (o.kind === 'act') {
      track('act_search_open', { act_id: o.hit.act_id, from, rank: hits.indexOf(o.hit) + 1 });
      window.location.assign(pathOf(o.hit.url));
    } else if (o.kind === 'bills') {
      window.location.assign(searchHref(text));
    } else {
      track('act_search', { from });
      window.location.assign(actSearchHref(text));
    }
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && options.length) {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === 'ArrowUp' && options.length) {
      e.preventDefault();
      setActive((i) => Math.max(-1, i - 1));
    } else if (e.key === 'Escape' && expanded) {
      e.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <form
      ref={form}
      role="search"
      action="/acte/cauta"
      method="get"
      className="relative"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text) {
          input.current?.focus();
          return;
        }
        go(active >= 0 ? options[active] : { kind: 'all' });
      }}
    >
      <div className="flex h-16 items-center gap-2.5 rounded-xl border border-line-strong bg-surface pr-1.5 pl-4 transition-[border-color,box-shadow] focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/15 sm:h-[76px] sm:gap-3 sm:pr-2 sm:pl-6">
        <Search className="h-[22px] w-[22px] shrink-0 text-muted sm:h-6 sm:w-6" aria-hidden />
        <label htmlFor={`${id}-q`} className="sr-only">
          Caută o lege, o ordonanță sau o hotărâre după număr sau titlu
        </label>
        <input
          ref={input}
          id={`${id}-q`}
          name="q"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && active >= 0 ? `${id}-o${active}` : undefined}
          value={q}
          placeholder="Codul muncii, Legea 101/2006"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={onKey}
          maxLength={200}
          className="search-field h-full min-w-0 flex-1 bg-transparent text-lg text-ink outline-none placeholder:text-muted sm:text-xl [&::-webkit-search-cancel-button]:hidden"
        />
        <button type="submit" className={`${btnPrimary} h-[52px] w-[52px] shrink-0 text-base sm:h-[60px] sm:w-auto sm:px-7`}>
          <span className="sr-only sm:not-sr-only">Caută</span>
          <ArrowRight className="h-5 w-5 sm:h-[18px] sm:w-[18px]" aria-hidden />
        </button>
      </div>

      <ul
        id={listId}
        role="listbox"
        aria-label="Acte găsite"
        hidden={!expanded}
        className="absolute inset-x-0 top-full z-30 mt-2 max-h-[min(34rem,70dvh)] overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface py-1.5 shadow-[var(--shadow-lift)]"
      >
        {options.map((o, i) => (
          <li
            key={o.kind === 'act' ? o.hit.act_id : o.kind}
            id={`${id}-o${i}`}
            role="option"
            aria-selected={i === active}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => go(o)}
            onPointerMove={() => setActive(i)}
            className={`flex cursor-pointer gap-3 px-4 py-2.5 sm:px-5 ${i === active ? 'bg-sunken' : ''} ${
              o.kind === 'act' ? 'items-start' : `min-h-12 items-center ${hits.length ? 'mt-1.5 border-t border-line pt-3' : ''}`
            }`}
          >
            {o.kind === 'act' ? (
              <>
                <Scale className="mt-0.5 h-[18px] w-[18px] shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 flex-1">
                  {/* Titlul din arhivă continuă citarea („Legea nr. 101/2006 serviciului de salubrizare…”), ca pe /acte/cauta. */}
                  <span className="line-clamp-3 block text-[15px] leading-6 text-body">
                    <span className="font-semibold text-ink">{o.hit.cite}</span>
                    {o.hit.title && ` ${o.hit.title}`}
                  </span>
                  <span className="mt-0.5 block text-xs leading-5 text-muted tabular-nums">
                    {[moLine(o.hit.mo), ACT_STATUS[o.hit.status]].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </>
            ) : o.kind === 'all' ? (
              <>
                <Search className="h-[18px] w-[18px] shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-ink">
                  Toate actele pentru <span className="font-semibold">„{text}”</span>
                </span>
                <CornerDownLeft className="hidden h-4 w-4 shrink-0 text-faint sm:block" aria-hidden />
              </>
            ) : (
              <>
                <Search className="h-[18px] w-[18px] shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 flex-1 text-ink">
                  Niciun act cu „{text}” în număr sau titlu.{' '}
                  <span className="font-semibold text-link underline decoration-1 underline-offset-4">Caută în proiecte</span>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
    </form>
  );
}
