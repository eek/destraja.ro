// „Cum s-ar corecta”: fraza de azi lângă cea îndreptată, de ce, din ce lege se vede și ce mai trebuie schimbat odată cu ea.
// Când sunt mai multe soluții, secțiunea se cheamă „Cum se poate rezolva”, le arată pe toate și spune cine decide.
// Datele: data/trimiteri-corecturi.json. E propunerea noastră, și scriem asta lângă text.

import Link from '@/components/site/Link';
import type { CaseFix as Fix, CaseOption, FixPart } from '@/lib/trimiteri-list';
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

function Texts({ id, texts }: { id: string; texts: CaseOption['texts'] }) {
  return texts.map((t, i) => (
    <div key={t.where} className={i ? 'mt-7' : 'mt-4'}>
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
  ));
}

export default function CaseFix({ id, fix, rule = true }: { id: string; fix: Fix; rule?: boolean }) {
  const many = fix.options.length > 1;
  const List = many ? 'ol' : 'div';
  const Item = many ? 'li' : 'div';
  return (
    <section aria-labelledby={`corectat-${id}`} className={`@container ${rule ? 'border-t border-line pt-6' : 'pt-2'}`}>
      <h2 id={`corectat-${id}`} className="font-display text-[1.45rem] leading-tight tracking-[-0.01em] text-ink">
        {fix.who ? 'Cum se poate rezolva' : 'Cum s-ar corecta'}
      </h2>
      <List className={many ? 'mt-4 space-y-7' : ''}>
        {fix.options.map((o, i) => (
          <Item key={i}>
            <div className={many ? 'grid grid-cols-[1.75rem_minmax(0,1fr)]' : ''}>
              {many && (
                <span aria-hidden className="font-display text-[1.2rem] leading-[1.45] tabular-nums text-muted">
                  {i + 1}.
                </span>
              )}
              <div>
                {(o.title ?? o.what) && <p className={`${many ? '' : 'mt-2 '}font-display text-[1.2rem] leading-[1.45] text-ink`}>{o.title ?? o.what}</p>}
                {o.title && o.what && <p className="mt-1 text-[16px] leading-[1.6] text-body">{o.what}</p>}
              </div>
            </div>
            <Texts id={id} texts={o.texts} />
          </Item>
        ))}
      </List>
      <div className={`${many ? 'mt-7' : 'mt-4'} space-y-2.5 text-[16px] leading-[1.6] text-body`}>
        {fix.who && (
          <p>
            <span className="font-semibold text-ink">Cine decide:</span> {fix.who}.
          </p>
        )}
        {fix.why && <p>{fix.why}</p>}
        {fix.also && (
          <p>
            <span className="font-semibold text-ink">Atenție:</span> {fix.also}
          </p>
        )}
        <p className="text-[15px] leading-6 text-muted">
          {many ? 'Sunt propunerile noastre, nu un text oficial. Le-am verificat în' : 'E propunerea noastră, nu un text oficial. Am verificat-o în'}{' '}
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
