// „Cum s-ar corecta”: fraza de azi lângă cea îndreptată, de ce, din ce lege se vede și ce mai trebuie schimbat odată cu ea.
// Apare doar la corecturile sigure (data/trimiteri-corecturi.json). E propunerea noastră, și scriem asta lângă text.

import Link from '@/components/site/Link';
import type { CaseFix as Fix, FixPart } from '@/lib/trimiteri-list';
import CopyFix from './CopyFix';
import css from './cases.module.css';

const box = 'mt-2 rounded-xl border px-5 py-4 font-display text-[1.1rem] leading-[1.6] text-ink [overflow-wrap:anywhere]';

function Parts({ parts, fixed = false }: { parts: FixPart[]; fixed?: boolean }) {
  return (
    <>
      {parts.map((p, i) =>
        p.c ? (
          <mark key={i} className={fixed ? css.right : css.wrong}>
            {p.t}
          </mark>
        ) : (
          p.t
        ),
      )}
    </>
  );
}

export default function CaseFix({ id, fix }: { id: string; fix: Fix }) {
  return (
    <section aria-labelledby={`corectat-${id}`} className="@container border-t border-line pt-6">
      <h2 id={`corectat-${id}`} className="font-display text-[1.45rem] leading-tight tracking-[-0.01em] text-ink">
        Cum s-ar corecta
      </h2>
      {fix.what && <p className="mt-2 font-display text-[1.2rem] leading-[1.45] text-ink">{fix.what}</p>}
      {fix.texts.map((t) => (
        <div key={t.where} className="mt-4">
          <p className="text-sm font-semibold text-muted">{t.where}</p>
          <div className="mt-3 grid gap-x-4 gap-y-5 @2xl:grid-cols-2">
            <figure>
              <figcaption className="flex min-h-11 items-center text-[15px] font-semibold text-body">Cum scrie azi</figcaption>
              <blockquote className={`${box} border-line bg-paper`}>
                <Parts parts={t.before} />
              </blockquote>
            </figure>
            <figure>
              <figcaption className="flex min-h-11 items-center justify-between gap-4 text-[15px] font-semibold text-risk-green-text">
                Corectat
                <CopyFix id={id} text={t.after.map((p) => p.t).join('').replace(/^…\s*|\s*…$/g, '')} />
              </figcaption>
              <blockquote className={`${box} border-risk-green/50 bg-surface`}>
                <Parts parts={t.after} fixed />
              </blockquote>
            </figure>
          </div>
        </div>
      ))}
      <div className="mt-4 space-y-2.5 text-[16px] leading-[1.6] text-body">
        <p>{fix.why}</p>
        {fix.also && (
          <p>
            <span className="font-semibold text-ink">Atenție:</span> {fix.also}
          </p>
        )}
        <p className="text-[15px] leading-6 text-muted">
          E propunerea noastră, nu un text oficial. Am verificat-o în{' '}
          {fix.sources.map((s, i) => (
            <span key={s.href}>
              {i > 0 && (i === fix.sources.length - 1 ? ' și ' : ', ')}
              <Link href={s.href} className="font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2">
                {s.label}
              </Link>
            </span>
          ))}
          .
        </p>
      </div>
    </section>
  );
}
