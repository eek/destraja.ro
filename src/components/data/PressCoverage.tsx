'use client';

import { useState } from 'react';
import Link from '@/components/site/Link';
import { ChevronDown, Download, ExternalLink } from 'lucide-react';
import type { CoverageItem } from '@/lib/press-coverage';
import { STANCE } from '@/lib/press';
import { SITE_URL } from '@/lib/site';
import { RISK } from '@/lib/risk';
import { countWord, formatDateRo } from '@/lib/format';
import { recentPress } from '@/lib/stats';
import { downloadFile, isoToday, toCsv } from '@/lib/export';
import { trackAttrs } from '@/lib/analytics';
import { useToday } from '@/lib/useLiveBills';
import { RiskDot, btnSecondary } from '@/components/ui';
import { PanelTitle } from './PressPanels';

/** Primele articole și cifrele, în pagină; lista întreagă vine din /presa/articole.json când o cere cineva. */
export type Coverage = {
  first: CoverageItem[];
  total: number;
  bills: number;
  outlets: number;
  /** Zilele articolelor din ultima săptămână, ca browserul să le numere din nou pentru ziua de azi. */
  recent: string[];
};

let request: Promise<CoverageItem[]> | null = null;
function loadAll(): Promise<CoverageItem[]> {
  request ??= fetch('/presa/articole.json')
    .then((r) => {
      if (!r.ok) throw new Error(`articole.json ${r.status}`);
      return r.json() as Promise<CoverageItem[]>;
    })
    .catch((err) => {
      request = null;
      throw err;
    });
  return request;
}

function coverageCsv(items: CoverageItem[]) {
  return toCsv([
    ['Data publicării', 'Publicație', 'Titlul articolului', 'Link', 'Proiect', 'Pe înțeles', 'Nivel de risc', 'Ce relatează (clasificat automat)', 'Analiza destrajă.ro', 'Verificat la'],
    ...items.map((a) => [
      a.publishedAt ?? '',
      a.outlet,
      a.title,
      a.url,
      a.billId,
      a.plainTitle,
      RISK[a.riskLevel].label,
      a.release ? 'Doar comunicat' : a.stance ? STANCE[a.stance].label : '',
      `${SITE_URL}${a.href}`,
      a.checkedAt.slice(0, 10),
    ]),
  ]);
}

/** Toate articolele verificate, de la toate proiectele, în ordinea publicării. */
export default function PressCoverage({ coverage, builtOn }: { coverage: Coverage; builtOn: string }) {
  const [items, setItems] = useState<CoverageItem[] | null>(null);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const recent = recentPress(coverage.recent, useToday(builtOn));
  const list = open && items ? items : coverage.first;
  const withAll = async (then: (all: CoverageItem[]) => void) => {
    setState('loading');
    try {
      const all = await loadAll();
      setItems(all);
      setState('idle');
      then(all);
    } catch {
      setState('error');
    }
  };

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <PanelTitle
          title="Ce scrie presa despre proiecte"
          sub={`${countWord(coverage.total, 'articol', 'articole')} despre ${countWord(coverage.bills, 'proiect', 'proiecte')}, din ${countWord(coverage.outlets, 'publicație', 'publicații')}; ${recent} în ultima săptămână. Cele mai noi sunt primele.`}
        />
        <button
          type="button"
          onClick={() => withAll((all) => downloadFile(`destraja-presa-${isoToday()}.csv`, coverageCsv(all)))}
          {...trackAttrs('csv_download', { scope: 'press' })}
          className={`${btnSecondary} min-h-11 shrink-0 px-4 text-sm`}
        >
          <Download className="h-4 w-4" aria-hidden />
          CSV articole
        </button>
      </div>
      <ol className="mt-4 divide-y divide-line border-y border-line">
        {list.map((a) => (
          <li key={`${a.href}|${a.url}`} className="grid gap-x-8 gap-y-2 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
            <a
              href={a.url}
              target="_blank"
              rel="noopener noreferrer"
              {...trackAttrs('news_open', { bill_id: a.billId, domain: a.domain, source: 'presa' })}
              className="group/article min-w-0"
            >
              <span className="block font-semibold leading-snug text-ink group-hover/article:underline group-hover/article:underline-offset-4">
                {a.title}
                <ExternalLink className="ml-1.5 inline h-3.5 w-3.5 -translate-y-px text-muted" aria-hidden />
              </span>
              <span className="mt-1 block text-sm text-muted">
                {a.outlet} · {a.publishedAt ? formatDateRo(a.publishedAt) : 'dată neprecizată'}
              </span>
              <span className="sr-only">(se deschide într-o filă nouă)</span>
            </a>
            <Link
              href={`${a.href}#presa`}
              {...trackAttrs('bill_open', { bill_id: a.billId, source: 'presa_coverage' })}
              className="group/bill flex min-w-0 items-start gap-2 text-sm text-body"
            >
              <RiskDot level={a.riskLevel} className="mt-[7px] h-2 w-2 shrink-0" />
              <span className="min-w-0">
                <span className="block font-semibold tabular-nums text-ink">
                  {a.billId}
                  <span className="sr-only">, {RISK[a.riskLevel].label}</span>
                </span>
                <span className="line-clamp-2 group-hover/bill:underline group-hover/bill:underline-offset-4">{a.plainTitle}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      {coverage.total > coverage.first.length && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => (open ? setOpen(false) : withAll(() => setOpen(true)))}
          {...(open ? {} : trackAttrs('news_more', { bill_id: 'all' }))}
          className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-link"
        >
          {open ? 'Arată mai puține' : state === 'loading' ? 'Se încarcă…' : `Vezi toate cele ${countWord(coverage.total, 'articol', 'articole')}`}
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      )}
      <p role="status" className="text-sm text-body">
        {state === 'error' && 'Lista întreagă nu s-a putut încărca. Încearcă din nou.'}
      </p>
      <p className="mt-3 text-xs leading-5 text-muted">
        Articolele le găsesc indexul nostru de știri și, la proiectele de la Senat, Gemini, Claude și ChatGPT prin căutare pe web; la fiecare am
        verificat pe site-ul publicației că vorbește despre proiect. Publicațiile pe care nu le urmărim apar doar când articolul e chiar despre
        proiect. Lista nu e toată acoperirea media, iar numărul articolelor nu influențează scorul de risc.
      </p>
    </>
  );
}
