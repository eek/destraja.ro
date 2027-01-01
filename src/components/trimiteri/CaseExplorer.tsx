'use client';

// „Caută legea care te interesează”: categoriile, domeniile, căutarea și lista sunt un singur lucru. Fiecare caz e un semn
// în stânga, la domeniul lui, și un rând în dreapta. Orice alegi (o categorie, un domeniu, un cuvânt) stinge semnele care
// nu se potrivesc și lasă în listă doar rândurile lor.

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { btnSecondary, Container, inputCls } from '@/components/ui';
import { many } from '@/components/uitate/parts';
import { caseIdIn, casePath, indexWords, KIND, KINDS, matches, queryWords, topicParam, type CaseKind, type CaseProofs, type CaseRow, type Index } from '@/lib/trimiteri-list';
import CaseMark from './CaseMark';
import CasePanel from './CasePanel';

/** Câte rânduri odată; pe telefon mai puține, ca lista să nu împingă restul paginii prea jos. */
const SHORT = 8;
const SHORT_PHONE = 5;
const LONG = 20;

/** Adresele secțiunilor de dinainte de 23 decembrie 2026, când /trimiteri era o pagină lungă. */
const OLD_ANCHORS: Record<string, CaseKind | 'toate' | `#${string}` | `/${string}`> = {
  legi: 'lege',
  rupte: 'lege',
  autoreferinte: 'lege',
  proiecte: 'proiect',
  conflicte: 'loc',
  suprapuneri: 'loc',
  graf: 'loc',
  toate: 'toate',
  verificate: 'toate',
  metodologie: '#cum',
  detalii: '/trimiteri/legi-ca-date',
  formal: '/trimiteri/legi-ca-date',
};

/** Dovezile și cuvintele de căutat, cerute o singură dată, când e nevoie de ele. */
let loading: Promise<CaseProofs | null> | null = null;
const loadProofs = () =>
  (loading ??= fetch('/trimiteri/cazuri.json')
    .then((r) => (r.ok ? (r.json() as Promise<CaseProofs>) : null))
    .catch(() => null)
    .then((d) => {
      if (!d) loading = null;
      return d;
    }));

export default function CaseExplorer({ rows, topics }: { rows: CaseRow[]; topics: string[] }) {
  const [kind, setKind] = useState<CaseKind | null>(null);
  const [topic, setTopic] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [short, setShort] = useState(SHORT);
  const [long, setLong] = useState(false);
  const size = long ? LONG : short;
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [proofs, setProofs] = useState<CaseProofs | null>(null);
  const [failed, setFailed] = useState(false);
  const section = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const words = queryWords(useDeferredValue(query));
  const search = words.join(' ').length > 1 ? words : [];
  const key = search.join(' ');

  const load = useCallback(() => {
    void loadProofs().then((d) => (d ? setProofs(d) : setFailed(true)));
  }, []);

  // ─── Ce se potrivește ─────────────────────────────────────────────────────────────────────────────────────────────
  const index = useMemo(
    () =>
      new Map<string, { all: Index; own: Index }>(
        rows.map((r) => {
          const own = `${r.name} ${r.place} ${r.topic} ${proofs?.[r.id]?.own ?? ''}`;
          return [r.id, { own: indexWords(own), all: indexWords(`${own} ${r.text} ${r.id} ${proofs?.[r.id]?.words ?? ''}`) }];
        }),
      ),
    [rows, proofs],
  );
  /** Rezultatele căutării; cele în care cuvântul e chiar în numele cazului sau al legii vin primele. */
  const found = useMemo(() => {
    const q = key.split(' ').filter(Boolean);
    if (!q.length) return rows;
    const hits = rows.filter((r) => matches(index.get(r.id)!.all, q));
    const own = new Set(hits.filter((r) => matches(index.get(r.id)!.own, q)));
    return [...hits.filter((r) => own.has(r)), ...hits.filter((r) => !own.has(r))];
  }, [rows, index, key]);
  const shown = useMemo(() => found.filter((r) => (!kind || r.kind === kind) && (!topic || r.topic === topic)), [found, kind, topic]);
  const lit = useMemo(() => new Set(found.filter((r) => !kind || r.kind === kind).map((r) => r.id)), [found, kind]);
  const byTopic = useMemo(() => {
    const m = new Map(topics.map((t) => [t, [] as CaseRow[]]));
    for (const k of KINDS) for (const r of rows) if (r.kind === k) m.get(r.topic)?.push(r);
    return [...m];
  }, [rows, topics]);

  const pages = Math.max(1, Math.ceil(shown.length / size));
  const at = Math.min(page, pages - 1);
  const first = at * size;
  const visible = shown.slice(first, first + size);
  const filtered = Boolean(kind || topic || search.length);

  // ─── Adresa: filtrele se scriu în ea fără intrări noi în istoric; doar deschiderea unui caz adaugă una ─────────────
  const pick = useCallback((next: { kind?: CaseKind | null; topic?: string | null }) => {
    if (next.kind !== undefined) setKind(next.kind);
    if (next.topic !== undefined) setTopic(next.topic);
    setPage(0);
    const url = new URL(window.location.href);
    if (next.kind !== undefined) next.kind ? url.searchParams.set('fel', KIND[next.kind].param) : url.searchParams.delete('fel');
    if (next.topic !== undefined) next.topic ? url.searchParams.set('domeniu', topicParam(next.topic)) : url.searchParams.delete('domeniu');
    window.history.replaceState(window.history.state, '', url);
  }, []);
  const toList = useCallback((el: HTMLElement | null = list.current) => el?.scrollIntoView({ block: 'start' }), []);

  useEffect(() => {
    const ids = new Set(rows.map((r) => r.id));
    const clean = (hash = '') => window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + hash);
    const sync = () => {
      const hash = decodeURIComponent(window.location.hash.slice(1));
      const id = caseIdIn(window.location);
      if (id && ids.has(id)) {
        load();
        // Linkurile vechi (/trimiteri#BC-0055) capătă adresa cazului, cea care se poate trimite mai departe.
        if (hash) window.history.replaceState(window.history.state, '', casePath(id));
        return setOpenId(id);
      }
      // Un caz ieșit de pe listă are pagină, cu ce s-a întâmplat; unul necunoscut, 404.
      if (id) return window.location.replace(casePath(id));
      setOpenId(null);
      const old = Object.hasOwn(OLD_ANCHORS, hash) ? OLD_ANCHORS[hash] : undefined;
      if (!old) return;
      if (old.startsWith('/')) return window.location.replace(old);
      if (old.startsWith('#')) {
        clean(old);
        return document.querySelector(old)?.scrollIntoView();
      }
      clean();
      pick({ kind: old === 'toate' ? null : (old as CaseKind), topic: null });
      toList(section.current);
    };
    if (window.matchMedia('(max-width: 639px)').matches) setShort(SHORT_PHONE);
    const params = new URLSearchParams(window.location.search);
    const k = KINDS.find((x) => KIND[x].param === params.get('fel'));
    const t = topics.find((x) => topicParam(x) === params.get('domeniu'));
    if (k) setKind(k);
    if (t) setTopic(t);
    sync();
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, [rows, topics, load, pick, toList]);

  // Legăturile de peste tot din pagină spre un caz, spre o categorie sau spre căutare. Fără JavaScript duc la /trimiteri/cazuri.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const el = (e.target as Element | null)?.closest<HTMLElement>('[data-case],[data-kind],[data-search]');
      if (!el) return;
      e.preventDefault();
      if (el.dataset.case) {
        load();
        window.history.pushState({ case: true }, '', casePath(el.dataset.case));
        setOpenId(el.dataset.case);
      } else if (el.dataset.kind) {
        setQuery('');
        pick({ kind: el.dataset.kind as CaseKind, topic: null });
        toList(section.current);
      } else {
        toList(section.current);
        input.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [load, pick, toList]);

  const close = useCallback(() => {
    // Un caz deschis din pagină are intrarea lui în istoric, deci „închide” și „înapoi” fac același lucru.
    if (window.history.state?.case) return window.history.back();
    window.history.replaceState(window.history.state, '', '/trimiteri');
    setOpenId(null);
  }, []);
  const order = openId && shown.some((r) => r.id === openId) ? shown : rows;
  const step = useCallback(
    (d: 1 | -1) => {
      const i = order.findIndex((r) => r.id === openId);
      const next = order[(i + d + order.length) % order.length];
      window.history.replaceState(window.history.state, '', casePath(next.id));
      setOpenId(next.id);
    },
    [order, openId],
  );

  const turn = (to: number) => {
    setPage(to);
    if (list.current && list.current.getBoundingClientRect().top < 72) toList();
  };
  const reset = () => {
    setQuery('');
    pick({ kind: null, topic: null });
  };

  const open = openId ? rows.find((r) => r.id === openId) : undefined;
  return (
    <section ref={section} id="cazuri" aria-labelledby="cazuri-title">
      <Container className="py-8 sm:py-14">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
          <h2 id="cazuri-title" className="font-display text-[1.8rem] font-normal leading-[1.08] tracking-[-0.025em] text-ink sm:text-[2.4rem]">
            Caută legea care te interesează
          </h2>
          <form
            role="search"
            className="js-only relative w-full sm:w-[25rem]"
            onSubmit={(e) => {
              e.preventDefault();
              toList();
            }}
          >
            <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
            <input
              ref={input}
              type="search"
              value={query}
              onFocus={load}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
              aria-label="Caută o lege, un proiect sau un subiect"
              aria-controls="lista-cazuri"
              placeholder="Codul muncii, trotinete, burse"
              className={`${inputCls} pl-11 pr-11 [&::-webkit-search-cancel-button]:hidden`}
            />
            {query && (
              <button
                type="button"
                aria-label="Șterge căutarea"
                onClick={() => {
                  setQuery('');
                  setPage(0);
                  input.current?.focus();
                }}
                className="absolute right-0.5 top-0.5 inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:text-ink"
              >
                <X aria-hidden className="h-5 w-5" />
              </button>
            )}
          </form>
        </div>

        <div role="group" aria-label="Categorii" className="js-only mt-5 flex flex-wrap gap-x-7 border-b border-line max-sm:gap-x-5 sm:mt-7">
          {([null, ...KINDS] as const).map((k) => {
            const on = kind === k;
            const count = found.filter((r) => (!k || r.kind === k) && (!topic || r.topic === topic)).length;
            return (
              <button
                key={k ?? 'toate'}
                type="button"
                aria-pressed={on}
                onClick={() => pick({ kind: on ? null : k })}
                className={`-mb-px inline-flex min-h-12 items-center gap-2 border-b-2 text-[15px] transition-colors ${
                  on ? 'border-brand font-semibold text-ink' : 'border-transparent text-body hover:border-line-strong hover:text-ink'
                }`}
              >
                {k && <CaseMark kind={k} />}
                {k ? KIND[k].label : 'Toate'}
                <span className="font-normal tabular-nums text-muted">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-6 grid gap-x-14 gap-y-7 lg:grid-cols-[minmax(0,22.5rem)_minmax(0,1fr)]">
          <div role="group" aria-label="Domenii" className="js-only self-start top-20 [@media(min-width:1024px)_and_(min-height:980px)]:sticky max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-4 sm:max-lg:grid-cols-3">
            {byTopic.map(([t, cases]) => {
              const n = cases.filter((r) => lit.has(r.id)).length;
              if (!cases.length) return null;
              const on = topic === t;
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${t}, ${many(n, 'caz', 'cazuri')}`}
                  disabled={!n && !on}
                  onClick={() => {
                    pick({ topic: on ? null : t });
                    if (!on && window.matchMedia('(max-width: 1023px)').matches) toList();
                  }}
                  className={`grid w-full items-center gap-x-3 gap-y-1 rounded-lg px-3 py-1.5 text-left transition-colors max-lg:-mx-1 max-lg:content-start max-lg:px-1 lg:-mx-3 lg:min-h-[2.75rem] lg:grid-cols-[10.9rem_minmax(0,1fr)] ${
                    on ? 'bg-brand-soft' : 'enabled:hover:bg-sunken'
                  }`}
                >
                  <span className={`font-display text-[1.08rem] leading-5 max-lg:min-h-6 ${on ? 'font-semibold text-ink' : n ? 'text-ink' : 'text-muted'}`}>{t}</span>
                  <span className="flex flex-wrap items-center gap-x-[3px] gap-y-1">
                    {cases.map((r) => (
                      <CaseMark key={r.id} kind={r.kind} off={!lit.has(r.id)} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>

          <div ref={list} id="lista-cazuri" className="scroll-mt-3">
            {/* Fără filtre, numărul e deja în „Toate”; atunci rândul rămâne doar pentru cititorul de ecran. */}
            <div className={filtered ? 'flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1' : 'sr-only'}>
              <p role="status" className="text-[15px] leading-6 text-body">
                <strong className="font-semibold text-ink">{many(shown.length, 'caz', 'cazuri')}</strong>
                {topic && <> la {topic}</>}
                {kind && <>. {KIND[kind].note}</>}
              </p>
              {filtered && (
                <button type="button" onClick={reset} className="js-only ml-auto inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-link hover:underline">
                  <X aria-hidden className="h-4 w-4" />
                  Arată tot
                </button>
              )}
            </div>
            {visible.length > 0 ? (
              <ul className={`${filtered ? 'mt-1' : ''} divide-y divide-line border-y border-line`}>
                {visible.map((r) => (
                  <li key={r.id}>
                    <a
                      href={casePath(r.id)}
                      data-case={r.id}
                      onPointerEnter={load}
                      onFocus={load}
                      className="group grid grid-cols-[14px_minmax(0,1fr)_20px] items-baseline gap-x-3 gap-y-1 py-3.5 no-underline transition-colors hover:bg-sunken/60 md:grid-cols-[14px_minmax(0,15rem)_minmax(0,1fr)_20px] md:items-center md:gap-x-4 md:py-[0.95rem]"
                    >
                      <span className="flex justify-center md:justify-start">
                        <CaseMark kind={r.kind} named />
                      </span>
                      <span className="min-w-0">
                        <span className="block font-display text-[1.14rem] font-semibold leading-6 tracking-[-0.01em] text-ink">{r.name}</span>
                        <span className="block text-[13.5px] leading-5 text-muted">{r.place}</span>
                      </span>
                      <span className="col-start-2 text-[15px] leading-6 text-body md:col-start-3">{r.text}</span>
                      <ArrowRight
                        aria-hidden
                        className="col-start-3 row-start-1 h-[18px] w-[18px] self-center text-link transition-transform group-hover:translate-x-1 md:col-start-4"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-1 border-y border-line py-10">
                <p className="font-display text-[1.3rem] leading-7 text-ink">Niciun caz aici{search.length ? ` pentru „${query.trim()}”` : ''}.</p>
                <p className="mt-1 text-[15px] leading-6 text-body">
                  {found.length ? `În toate domeniile și categoriile sunt ${found.length}.` : 'Încearcă numele legii, numărul ei sau un subiect.'}
                </p>
                {found.length > 0 && (
                  <button type="button" onClick={() => pick({ kind: null, topic: null })} className={`${btnSecondary} mt-4 min-h-11 px-4 text-[15px]`}>
                    Caută peste tot
                  </button>
                )}
              </div>
            )}

            {shown.length > short && (
              <nav aria-label="Paginile listei" className="js-only mt-3 flex flex-wrap items-center gap-x-2 gap-y-2">
                <p className="mr-auto text-[15px] tabular-nums text-muted" aria-live="polite">
                  {first + 1}–{Math.min(first + size, shown.length)} din {shown.length}
                </p>
                <button type="button" disabled={at === 0} onClick={() => turn(at - 1)} aria-label="Înapoi" className={`${btnSecondary} min-h-11 text-[15px] max-sm:w-11 sm:px-4`}>
                  <ChevronLeft aria-hidden className="h-5 w-5 sm:hidden" />
                  <span className="max-sm:hidden">Înapoi</span>
                </button>
                <button type="button" disabled={at >= pages - 1} onClick={() => turn(at + 1)} aria-label="Următoarele" className={`${btnSecondary} min-h-11 text-[15px] max-sm:w-11 sm:px-4`}>
                  <ChevronRight aria-hidden className="h-5 w-5 sm:hidden" />
                  <span className="max-sm:hidden">Următoarele</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    // Rămâi la rândul la care erai, oricâte se arată deodată.
                    setLong(!long);
                    turn(Math.floor(first / (long ? short : LONG)));
                  }}
                  className="inline-flex min-h-11 items-center px-3 text-[15px] font-semibold text-link hover:underline"
                >
                  Arată câte {long ? short : LONG}
                </button>
              </nav>
            )}
            <p className="hidden [@media(scripting:none)]:block">
              <a href="/trimiteri/cazuri" className="inline-flex min-h-11 items-center font-semibold text-link underline underline-offset-4">
                Toate cele {rows.length} de cazuri, pe o pagină
              </a>
            </p>
          </div>
        </div>
      </Container>
      <CasePanel row={open} proof={open ? proofs?.[open.id] : undefined} failed={failed} onClose={close} onStep={step} place={open ? [order.indexOf(open) + 1, order.length] : [0, 0]} />
    </section>
  );
}
