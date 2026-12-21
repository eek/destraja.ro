'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, ExternalLink, ScrollText, Scale, UserRound } from 'lucide-react';
import { PartyTag, RiskChip, btnSecondary, linkCls, segCls } from '@/components/ui';
import { countWord, formatDateRo, initialRows, normalize, todayISO } from '@/lib/format';
import {
  ACT_STATUS,
  MAX_BILLS,
  actForLabel,
  actSearchHref,
  highlightWords,
  loadLinkMaps,
  loadPeople,
  loadPressIndex,
  loadSiteIndex,
  logSearch,
  matchOrdinances,
  matchPeople,
  mergePress,
  pressAbout,
  pressKey,
  searchActs,
  searchHref,
  searchSite,
  stageOf,
  type ActHit,
  type BillHit,
  type Found,
  type Ordinance,
  type Person,
  type PressHit,
  type PressIndex,
  type SiteIndex,
} from '@/lib/search';
import SearchBox from './SearchBox';
import LinkedText, { refLinkCls } from '@/components/links/LinkedText';
import { EMPTY_MAPS, findCites, splitLinks, type LinkMaps } from '@/lib/linkify';

const EXAMPLES = ['chirii pentru tineri', 'B598/2026', 'Codul fiscal', 'pensii speciale'];
const SOURCE = { senat: 'Senat', camera: 'Camera Deputaților' } as const;

type Bills = { state: 'idle' } | { state: 'loading' } | ({ state: 'done' } & Found) | { state: 'error' };
const PRESS_SHOWN = 6;
const BILLS_SHOWN = 8;
const ROW_START = ['lg:row-start-1', 'lg:row-start-2', 'lg:row-start-3', 'lg:row-start-4'];
type Filter = 'toate' | 'opinii' | 'dezbatere';
type Stage = ReturnType<typeof stageOf>;
const groupTitle = 'border-b border-line pb-3 text-lg font-semibold text-ink';

// Pasajele vin din textele recunoscute automat, cu marcaje Markdown („# PARLAMENTUL ROMÂNIEI”) și linii de tabel
// („-----”, „=====”): le scoatem. Un pasaj cu prea puține litere (doar chenarul unui tabel) nu se mai arată.
const cleanPassage = (text: string) =>
  text
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_|>`\\]+/g, ' ')
    .replace(/[-=.~]{3,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const readable = (text: string) => (cleanPassage(text).match(/\p{L}/gu)?.length ?? 0) >= 40;

/** Pasajul cu cuvintele căutate evidențiate: cele pe care API-ul le-a găsit potrivite (`terms`, fără diacritice), ca
 *  „comunism” să nu mai marcheze „comunicările”; la API-ul vechi, cuvintele care încep ca cele căutate. Actele și
 *  proiectele pomenite care au pagină devin legături (`maps`, din /cauta/legaturi.json). */
function Passage({ text, q, terms, maps, self }: { text: string; q: string; terms?: string[]; maps: LinkMaps; self: string[] }) {
  const wanted = highlightWords(q);
  const exact = terms ? new Set(terms) : null;
  const mark = (s: string) =>
    s.split(/([\p{L}\p{N}]+)/u).map((part, i) => {
      const n = normalize(part);
      const hit = exact ? exact.has(n) : n.length >= 3 && wanted.some((w) => n.startsWith(w.slice(0, Math.max(3, w.length - 2))));
      return hit ? (
        <mark key={i} className="rounded-sm bg-brand-soft text-ink">
          {part}
        </mark>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      );
    });
  return (
    <>
      {splitLinks(cleanPassage(text), maps, self).map((p, i) =>
        typeof p === 'string' ? (
          <Fragment key={i}>{mark(p)}</Fragment>
        ) : (
          <a key={i} href={p.href} className={refLinkCls}>
            {mark(p.text)}
          </a>
        ),
      )}
    </>
  );
}

function PersonRow({ p, onOpen }: { p: Person; onOpen: () => void }) {
  return (
    <li>
      <Link href={`/parlamentari/${p.s}`} prefetch={false} onClick={onOpen} className="group flex min-h-14 items-center gap-3.5 py-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sunken text-muted">
          <UserRound className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink group-hover:underline group-hover:underline-offset-4">{p.n}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            {p.r && <span className="capitalize">{p.r}</span>}
            {p.p && <PartyTag party={p.p} />}
            <span className="tabular-nums">
              {p.b} {p.b === 1 ? 'proiect inițiat' : 'proiecte inițiate'}
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
}

/** O lege din arhivă: citarea, titlul și, dacă e cazul, că nu mai e în vigoare; duce la textul ei pe destrajă.ro (o
 *  navigare întreagă: paginile /acte nu sunt în build, iar un <Link> le-ar cere degeaba dinainte). */
function ActRow({ a, onOpen }: { a: ActHit; onOpen: () => void }) {
  const status = ACT_STATUS[a.status];
  return (
    <li>
      <a href={a.path} onClick={onOpen} className="group flex min-h-14 items-center gap-3.5 py-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sunken text-muted">
          <Scale className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink group-hover:underline group-hover:underline-offset-4">{a.cite}</span>
          {a.title && <span className="mt-0.5 line-clamp-2 block text-sm leading-5 text-muted first-letter:uppercase">{a.title}</span>}
          {status && <span className="mt-1 block text-sm font-semibold text-risk-red-text">{status}</span>}
        </span>
      </a>
    </li>
  );
}

/** O ordonanță de urgență analizată de noi: duce la analiză, nu la textul ei (acela e la legi). */
function OrdinanceRow({ o, onOpen }: { o: Ordinance; onOpen: () => void }) {
  return (
    <li>
      <Link href={o.url} prefetch={false} onClick={onOpen} className="group flex min-h-14 items-start gap-3.5 py-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sunken text-muted">
          <ScrollText className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
            <span className="font-semibold tabular-nums text-ink">{o.id}</span>
            <RiskChip level={o.risk} score={o.score} />
            {o.stage && <span className="text-muted">{o.stage}</span>}
          </span>
          <span className="mt-1 block font-semibold leading-snug text-ink group-hover:underline group-hover:underline-offset-4">{o.title}</span>
        </span>
      </Link>
    </li>
  );
}

/** Un articol: publicația, data, titlul (spre site-ul publicației) și, dacă l-am verificat la un proiect, proiectul. */
function PressRow({ a, outlets, about: aboutAll, onOpen }: { a: PressHit; outlets: Record<string, string>; about: Record<string, [string, string][]>; onOpen: () => void }) {
  const outlet = outlets[a.domain] ?? a.outlet ?? a.domain;
  const about = aboutAll[pressKey(a.url)] ?? [];
  return (
    <li className="py-3.5">
      <p className="text-sm text-muted">
        {outlet}
        {a.published && ` · ${formatDateRo(a.published)}`}
      </p>
      <a href={a.url} target="_blank" rel="noopener noreferrer" onClick={onOpen} className="group mt-1 block font-semibold leading-snug text-ink">
        <span className="group-hover:underline group-hover:underline-offset-4">{a.title}</span>
        <ExternalLink className="ml-1.5 inline h-3.5 w-3.5 align-[-1px] text-faint" aria-hidden />
        <span className="sr-only"> (pe site-ul publicației, într-o filă nouă)</span>
      </a>
      {about.length > 0 && (
        <p className="mt-1.5 text-sm text-muted">
          Despre{' '}
          {about.map(([id, href], i) => (
            <Fragment key={href}>
              {i > 0 && ', '}
              <Link href={href} prefetch={false} className={linkCls}>
                {id}
              </Link>
            </Fragment>
          ))}
        </p>
      )}
    </li>
  );
}

const chip = 'rounded-md bg-brand-soft px-2 py-0.5 text-xs font-semibold text-ink';

function BillRow({ b, q, stage, lawHref, maps, onOpen }: { b: BillHit; q: string; stage: Stage; lawHref?: string; maps: LinkMaps; onOpen: () => void }) {
  return (
    <li className="py-6 first:pt-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        {b.risk && <RiskChip level={b.risk} score={b.score ?? undefined} />}
        <span className="font-semibold text-ink tabular-nums">{b.id}</span>
        {b.numbers && b.numbers.length > 0 && <span className="text-muted tabular-nums">{b.numbers.join(' · ')}</span>}
        <span className="text-muted">{SOURCE[b.source]}</span>
        {b.exact ? (
          <span className={chip}>{b.via ? `Adresa de pe ${b.via} se potrivește` : 'Numărul se potrivește'}</span>
        ) : b.why?.kind === 'law' && lawHref ? (
          // Legea la care se referă proiectul: eticheta duce la textul ei.
          <a href={lawHref} className={`${chip} inline-flex min-h-6 items-center underline decoration-1 underline-offset-2 hover:decoration-2`}>
            Se referă la {b.why.label}
          </a>
        ) : (
          b.why && <span className={chip}>{b.why.kind === 'person' ? `Inițiat de ${b.why.label}` : `Se referă la ${b.why.label}`}</span>
        )}
      </div>
      <h3 className="mt-2.5 font-display text-[1.3rem] leading-[1.25] text-ink">
        <Link href={b.url} prefetch={false} onClick={onOpen} className="hover:underline hover:decoration-1 hover:underline-offset-4">
          {b.title}
        </Link>
      </h3>
      {b.official && b.official !== b.title && (
        <p className="mt-1.5 line-clamp-2 max-w-[68ch] text-sm leading-6 text-muted">
          <LinkedText text={b.official} maps={maps} self={[b.url]} />
        </p>
      )}
      {b.match && !b.exact && readable(b.match.text) && (
        <div className="mt-3.5 max-w-[68ch] rounded-xl bg-sunken px-4 py-3">
          <p className="text-xs font-semibold text-muted">Din {b.match.where.charAt(0).toLowerCase() + b.match.where.slice(1)}</p>
          <p className="mt-1 line-clamp-4 text-[15px] leading-relaxed text-body">
            <Passage text={b.match.text} q={q} terms={b.match.terms} maps={maps} self={[b.url]} />
          </p>
        </div>
      )}
      {stage && <p className={`mt-3 text-sm ${stage.open ? 'font-semibold text-ink' : 'text-muted'}`}>{stage.text}</p>}
    </li>
  );
}

export default function SearchResults() {
  const router = useRouter();
  const params = useSearchParams();
  const q = (params.get('q') ?? '').trim().slice(0, 200);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [bills, setBills] = useState<Bills>({ state: 'idle' });
  const [filter, setFilter] = useState<Filter>('toate');
  const [all, setAll] = useState(false);
  const [siteIndex, setSiteIndex] = useState<SiteIndex | null>(null);
  const [pressIndex, setPressIndex] = useState<PressIndex | null>(null);
  const [acts, setActs] = useState<{ q: string; hits: ActHit[] }>({ q: '', hits: [] });
  const [lawHrefs, setLawHrefs] = useState<Record<string, string>>({});
  const [linkMaps, setLinkMaps] = useState<LinkMaps>(EMPTY_MAPS);
  const logged = useRef('');

  useEffect(() => {
    loadPeople().then(setPeople);
    loadPressIndex().then(setPressIndex);
    loadSiteIndex().then(setSiteIndex);
  }, []);

  useEffect(() => {
    setFilter('toate');
    setAll(false);
    if (q.length < 2) {
      setBills({ state: 'idle' });
      return;
    }
    const ctrl = new AbortController();
    setBills({ state: 'loading' });
    searchSite(q, ctrl.signal)
      .then((found) => setBills({ state: 'done', ...found }))
      .catch(() => {
        if (!ctrl.signal.aborted) setBills({ state: 'error' });
      });
    return () => ctrl.abort();
  }, [q]);

  // Legile: căutarea actelor merge în paralel cu a proiectelor; un răspuns întârziat la o căutare veche nu se arată.
  useEffect(() => {
    let live = true;
    if (q.length >= 2) searchActs(q).then((hits) => live && setActs({ q, hits }));
    return () => {
      live = false;
    };
  }, [q]);

  // Eticheta „Se referă la Legea 101/2006” devine legătură spre lege, când legea e în arhivă.
  const hits = bills.state === 'done' ? bills.bills : [];
  const lawLabels = [...new Set(hits.flatMap((h) => (h.why?.kind === 'law' ? [h.why.label] : [])))];
  const labelsKey = lawLabels.join('|');
  useEffect(() => {
    if (!labelsKey) return;
    let live = true;
    Promise.all(labelsKey.split('|').map(async (label) => [label, (await actForLabel(label))?.path] as const)).then((pairs) => {
      if (live) setLawHrefs((prev) => ({ ...prev, ...Object.fromEntries(pairs.filter((p): p is readonly [string, string] => Boolean(p[1]))) }));
    });
    return () => {
      live = false;
    };
  }, [labelsKey]);
  // „L180/2026” e numărul unui proiect, nu Legea 180/2026: când îl avem, nu arătăm și legea.
  const billNumber = bills.state === 'done' && bills.number === 'found' && !/^(nr\.?\s*)?\d/i.test(q);
  const laws = acts.q === q && !billNumber ? acts.hits : [];
  const lawsFirst = laws.some((a) => a.exact) && !(bills.state === 'done' && bills.number === 'found');
  const ordinances = useMemo(() => (siteIndex && q.length >= 2 ? matchOrdinances(siteIndex.ordinances, q) : { hits: [], exact: false }), [siteIndex, q]);

  // Legăturile din pasaje și din titlurile oficiale: harta se încarcă doar când unul dintre ele pomenește un act sau un proiect.
  const cites = hits.some((h) => findCites(h.official ?? '').length > 0 || (h.match ? findCites(h.match.text).length > 0 : false));
  useEffect(() => {
    if (!cites) return;
    let live = true;
    loadLinkMaps().then((m) => live && setLinkMaps(m));
    return () => {
      live = false;
    };
  }, [cites]);

  const found = people ? matchPeople(people, q, 8) : [];
  const about = useMemo(() => (pressIndex ? pressAbout(pressIndex) : {}), [pressIndex]);
  const press =
    bills.state === 'done'
      ? mergePress(
          bills.press,
          hits.filter((h) => h.exact).map((h) => h.slug),
          pressIndex,
        ).slice(0, PRESS_SHOWN)
      : [];
  const done = bills.state === 'done' || bills.state === 'error';

  // Rezultatele vin după încărcare, în browser: data de azi e a cititorului, nu a build-ului.
  const today = todayISO();
  const rows = hits.map((b, i) => ({ b, rank: i + 1, stage: stageOf(siteIndex, b.slug, today) }));
  const counts = { opinii: rows.filter((r) => r.stage?.open).length, dezbatere: rows.filter((r) => r.stage?.debate).length };
  const choices: [Filter, string, number][] = [
    ['toate', 'Toate', rows.length],
    ['opinii', 'Se pot trimite opinii', counts.opinii],
    ['dezbatere', 'În dezbatere', counts.dezbatere],
  ];
  // Un filtru care ar lăsa totul sau nimic nu ajută pe nimeni.
  const filters = rows.length > BILLS_SHOWN ? choices.filter(([f, , n]) => f === 'toate' || (n > 0 && n < rows.length)) : [];
  const matching = rows.filter((r) => filter === 'toate' || (filter === 'opinii' ? r.stage?.open : r.stage?.debate));
  const shown = all ? matching : matching.slice(0, initialRows(matching.length, BILLS_SHOWN));

  // Coloana din dreapta, pe ecran lat: legea, ordonanța, parlamentarii, presa, în ordinea asta, fiecare pe rândul ei.
  const side = [laws.length && 'laws', ordinances.hits.length && 'ordinances', found.length && 'people', press.length && 'press'].filter(Boolean) as string[];
  const sideCls = (name: string) => `min-w-0 scroll-mt-24 lg:col-start-2 ${ROW_START[side.indexOf(name)]}`;

  // O intrare în jurnal pentru fiecare căutare, după ce știm câte rezultate au ieșit; nu și când serverul n-a răspuns.
  useEffect(() => {
    if (bills.state !== 'done' || bills.partial || !people || logged.current === q) return;
    logged.current = q;
    logSearch({ kind: 'search', q, people: found.length, bills: hits.length, press: press.length, exact: hits.some((h) => h.exact) });
  }, [people, q, bills, hits, found.length, press.length]);

  const open = (target: string, rank: number) => () => logSearch({ kind: 'open', q, target, rank });
  const go = (text: string) => router.push(searchHref(text));

  // În ordinea de pe pagină.
  const toLaws = { id: 'rez-legi', label: 'Legi', n: laws.length };
  const toOrdinances = { id: 'rez-ordonante', label: 'Ordonanțe', n: ordinances.hits.length };
  const groups = [
    ...(lawsFirst ? [toLaws] : []),
    ...(ordinances.exact ? [toOrdinances] : []),
    { id: 'rez-oameni', label: 'Parlamentari', n: found.length },
    { id: 'rez-proiecte', label: 'Proiecte', n: hits.length },
    ...(lawsFirst ? [] : [toLaws]),
    ...(ordinances.exact ? [] : [toOrdinances]),
    { id: 'rez-presa', label: 'Presă', n: press.length },
  ].filter((g) => g.n > 0);

  const lawsGroup = laws.length > 0 && (
    <section key="laws" id="rez-legi" aria-labelledby="rez-legi-titlu" className={sideCls('laws')}>
      <h2 id="rez-legi-titlu" className={groupTitle}>
        {laws.length === 1 ? 'Lege' : 'Legi'}
        {laws.length > 1 && <span className="ml-2 font-normal text-muted tabular-nums">{laws.length}</span>}
      </h2>
      <ul className="divide-y divide-line">
        {laws.map((a, i) => (
          <ActRow key={a.slug} a={a} onOpen={open(a.path, i + 1)} />
        ))}
      </ul>
      <p className="mt-2 text-xs leading-5 text-muted">Textul legii și istoricul modificărilor, după Portalul Legislativ.</p>
      {/* Aici apar cel mult trei; toate actele găsite, pe pagina de căutare a arhivei (o navigare întreagă: nu e în build). */}
      <a href={actSearchHref(q)} className={`${linkCls} mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm`}>
        Toate actele pentru „{q}”
        <ArrowRight className="h-4 w-4" aria-hidden />
      </a>
    </section>
  );
  const ordinancesGroup = ordinances.hits.length > 0 && (
    <section key="ordinances" id="rez-ordonante" aria-labelledby="rez-ordonante-titlu" className={sideCls('ordinances')}>
      <h2 id="rez-ordonante-titlu" className={groupTitle}>
        {ordinances.hits.length === 1 ? 'Ordonanță analizată de noi' : 'Ordonanțe analizate de noi'}
      </h2>
      <ul className="divide-y divide-line">
        {ordinances.hits.map((o, i) => (
          <OrdinanceRow key={o.url} o={o} onOpen={open(o.url, i + 1)} />
        ))}
      </ul>
    </section>
  );

  return (
    <div className="grid gap-10">
      <div className="min-w-0 max-w-3xl">
        <SearchBox variant="page" initial={q} onSearch={go} />
        {!q && (
          <div className="mt-6 text-[15px] leading-7 text-body">
            <p>Scrie numărul unui proiect, numele unui senator sau deputat ori, cu vorbele tale, ce te interesează. Căutăm în proiectele de la Senat și de la Camera Deputaților, în analize și în textele lor.</p>
            <p className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-muted">De exemplu:</span>
              {EXAMPLES.map((e) => (
                <Link key={e} href={searchHref(e)} className="inline-flex min-h-10 items-center rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink transition-colors hover:border-line-strong hover:bg-sunken">
                  {e}
                </Link>
              ))}
            </p>
          </div>
        )}
        {/* Pentru cititoarele de ecran: ce s-a găsit, după fiecare căutare. */}
        <p role="status" className="sr-only">
          {q && bills.state === 'loading' && 'Se caută.'}
          {q && done && (groups.length ? `Rezultate: ${groups.map((g) => `${g.label.toLowerCase()} ${g.n}`).join(', ')}.` : 'Niciun rezultat.')}
        </p>
        {q && groups.length > 1 && (
          <nav aria-label="Rezultatele, pe grupuri" className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 no-scrollbar lg:hidden">
            {groups.map((g) => (
              <a key={g.id} href={`#${g.id}`} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-ink">
                {g.label} <span className="font-normal text-muted tabular-nums">{g.n}</span>
              </a>
            ))}
          </nav>
        )}
      </div>

      {q && (
        <div className={`grid gap-12 lg:gap-x-16 ${side.length ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:grid-rows-[auto_auto_auto_1fr]' : ''}`}>
          {/* Pe telefon: întâi legea sau ordonanța căutată după număr ori nume („Legea 101/2006”, „Codul fiscal”), apoi parlamentarii
              (cine scrie un nume caută un om), proiectele, actele potrivite doar după titlu și presa. Pe ecran lat, proiectele
              în stânga, restul în dreapta, unul sub altul. */}
          {lawsFirst && lawsGroup}
          {ordinances.exact && ordinancesGroup}
          {found.length > 0 && (
            <section id="rez-oameni" aria-labelledby="rez-oameni-titlu" className={sideCls('people')}>
              <h2 id="rez-oameni-titlu" className={groupTitle}>
                Parlamentari
                <span className="ml-2 font-normal text-muted tabular-nums">{found.length}</span>
              </h2>
              <ul className="divide-y divide-line">
                {found.map((p, i) => (
                  <PersonRow key={p.s} p={p} onOpen={open(`/parlamentari/${p.s}`, i + 1)} />
                ))}
              </ul>
            </section>
          )}
          <section id="rez-proiecte" aria-labelledby="rez-proiecte-titlu" className="min-w-0 scroll-mt-24 lg:col-start-1 lg:row-span-4 lg:row-start-1">
            <h2 id="rez-proiecte-titlu" className={groupTitle}>
              Proiecte
              {hits.length > 0 && <span className="ml-2 font-normal text-muted tabular-nums">{hits.length < MAX_BILLS ? hits.length : `primele ${MAX_BILLS}`}</span>}
            </h2>
            {bills.state === 'loading' && (
              <ul aria-hidden className="divide-y divide-line">
                {[0, 1, 2].map((i) => (
                  <li key={i} className="py-6">
                    <div className="h-5 w-40 animate-pulse rounded-full bg-sunken motion-reduce:animate-none" />
                    <div className="mt-3 h-6 w-4/5 animate-pulse rounded bg-sunken motion-reduce:animate-none" />
                    <div className="mt-3 h-16 w-full animate-pulse rounded-xl bg-sunken motion-reduce:animate-none" />
                  </li>
                ))}
              </ul>
            )}
            {bills.state === 'error' && (
              <p className="py-6 text-[15px] leading-7 text-body">
                Căutarea nu răspunde acum. Încearcă din nou în câteva minute. Între timp găsești proiectele pe{' '}
                <Link href="/senat" prefetch={false} className={linkCls}>
                  Senat
                </Link>{' '}
                și pe{' '}
                <Link href="/camera" prefetch={false} className={linkCls}>
                  Camera
                </Link>
                .
              </p>
            )}
            {bills.state === 'done' && bills.partial && (
              <p className="pt-6 text-[15px] leading-7 text-body">
                Căutarea în textele proiectelor nu răspunde acum. Am căutat doar în titluri, deci pot lipsi rezultate.
              </p>
            )}
            {bills.state === 'done' && hits.length === 0 && (
              <p className="py-6 text-[15px] leading-7 text-body">
                {bills.link ? (
                  <>
                    Adresa{bills.link.host && ` de pe ${bills.link.host}`} nu duce la niciun proiect pe care îl urmărim. Merg fișele proiectelor de pe
                    senat.ro și cdep.ro și paginile de pe destrajă.ro. Poți căuta și după numărul proiectului, de exemplu B533/2026.
                  </>
                ) : bills.number === 'missing' ? (
                  <>
                    Niciun proiect pe care îl urmărim nu are numărul <span className="font-semibold text-ink">„{q}”</span>. Avem proiectele din consultarea
                    publică a Senatului și pe cele de la Camera Deputaților. Verifică numărul și anul sau caută cu cuvinte din titlu.
                  </>
                ) : (
                  <>
                    N-am găsit niciun proiect pentru <span className="font-semibold text-ink">„{q}”</span>. Încearcă alte cuvinte, de exemplu ce s-ar schimba
                    pentru tine, sau numărul proiectului.
                  </>
                )}
              </p>
            )}
            {filters.length > 1 && (
              <div role="group" aria-label="Ce proiecte arătăm" className="-mx-4 mt-4 flex overflow-x-auto px-4 no-scrollbar sm:mx-0 sm:px-0">
                <div className="flex rounded-lg bg-sunken p-1">
                  {filters.map(([f, label, n]) => (
                    <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`${segCls(filter === f)} min-h-9`}>
                      {label} <span className="tabular-nums">{n}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {shown.length > 0 && (
              <ol className="divide-y divide-line">
                {shown.map(({ b, rank, stage }) => (
                  <BillRow key={b.slug} b={b} q={q} stage={stage} lawHref={b.why?.kind === 'law' ? lawHrefs[b.why.label] : undefined} maps={linkMaps} onOpen={open(b.url, rank)} />
                ))}
              </ol>
            )}
            {matching.length > shown.length && (
              <button type="button" onClick={() => setAll(true)} className={`${btnSecondary} mt-2 min-h-11 px-4 text-sm`}>
                Arată încă {countWord(matching.length - shown.length, 'proiect', 'proiecte')}
              </button>
            )}
            {bills.state === 'done' && bills.number === 'found' && hits.length === 1 && (
              <Link href={searchHref(hits[0].title)} prefetch={false} className={`${linkCls} inline-flex min-h-11 items-center gap-1.5 text-sm`}>
                Vezi și proiecte asemănătoare
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            )}
          </section>
          {!lawsFirst && lawsGroup}
          {!ordinances.exact && ordinancesGroup}
          {press.length > 0 && (
            <section id="rez-presa" aria-labelledby="rez-presa-titlu" className={`${sideCls('press')} self-start`}>
              <h2 id="rez-presa-titlu" className={groupTitle}>
                Presă
                <span className="ml-2 font-normal text-muted tabular-nums">{press.length}</span>
              </h2>
              <ul className="divide-y divide-line">
                {press.map((a, i) => (
                  <PressRow key={a.url} a={a} outlets={pressIndex?.outlets ?? {}} about={about} onOpen={open(`presa:${a.domain}`, i + 1)} />
                ))}
              </ul>
              <p className="mt-3 text-xs leading-5 text-muted">Din indexul nostru de știri, cu titlul și linkul spre publicație.</p>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
