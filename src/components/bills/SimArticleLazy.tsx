'use client';

import type { ArticleView } from '@/lib/simulare-data';
import type { SimulareFile } from '@/lib/simulare-split';
import { useLazyList } from '@/lib/useLazyList';
import { ArticleBody, ArticleSummary, Provenance, bodyCls, summaryCls, type Source } from './simulare-view';

/**
 * Un articol din „Cum s-ar modifica legea” care nu încape în pagină (src/lib/simulare-split.ts): rândul lui e în HTML,
 * iar textul vine din /simulare/<slug>.json când cititorul îl deschide (cerut din timp la hover sau focus). Arată la fel
 * ca articolele din pagină. Fără JavaScript sau dacă fișierul nu vine, rămân legăturile spre articolul din biblioteca
 * de acte și spre PDF-ul proiectului.
 */
export default function SimArticleLazy({
  src,
  k,
  label,
  kind,
  stub,
  source,
}: {
  src: string;
  /** Cheia articolului în fișier (keyOf). */
  k: string;
  label: string;
  kind: string;
  stub: Pick<ArticleView, 'outcome' | 'unchanged' | 'acteUrl'>;
  source: Source;
}) {
  const file = useLazyList<SimulareFile>(src);
  const a = file.data?.a[k];
  return (
    <details className="group" onToggle={(e) => e.currentTarget.open && file.load()}>
      <summary className={summaryCls} onPointerEnter={(e) => e.pointerType === 'mouse' && file.warm()} onFocus={file.warm}>
        <ArticleSummary label={label} kind={kind} />
      </summary>
      <div className={bodyCls}>
        {a ? (
          <ArticleBody a={a} src={source} />
        ) : (
          <>
            <p role="status" className="js-only text-[15px] leading-7 text-body">
              {file.status === 'error' ? (
                <>
                  Textul articolului nu s-a încărcat.{' '}
                  <button
                    type="button"
                    onClick={file.load}
                    className="cursor-pointer font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
                  >
                    Încearcă din nou
                  </button>
                </>
              ) : (
                <span className="list-wait inline-block text-muted">Se încarcă textul articolului…</span>
              )}
            </p>
            <noscript>
              <p className="text-[15px] leading-7 text-body">Textul acestui articol se vede cu JavaScript pornit.</p>
            </noscript>
            <Provenance a={stub} src={source} />
          </>
        )}
      </div>
    </details>
  );
}
