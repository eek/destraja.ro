import { ExternalLink, Info } from 'lucide-react';
import { ougRemark } from '@/lib/oug-remarks';
import { todayISO } from '@/lib/format';
import { linkCls, panel } from '@/components/ui';

/** O observație a noastră despre ordonanță, cu surse (src/lib/oug-remarks.ts); nimic la ordonanțele fără una. */
export default function OugRemark({ slug }: { slug: string }) {
  const r = ougRemark(slug, todayISO());
  if (!r) return null;
  return (
    <section id={r.id} aria-labelledby={`${r.id}-titlu`} className={`${panel} mt-6 scroll-mt-20 p-6 sm:p-8`}>
      <h2 id={`${r.id}-titlu`} className="flex items-start gap-2 text-lg font-semibold text-ink">
        <Info className="mt-1 h-4.5 w-4.5 shrink-0 text-muted" aria-hidden />
        {r.title}
      </h2>
      <div className="mt-2 space-y-3 text-[15px] leading-7 text-body">
        {r.body.map((p) => (
          <p key={p.text}>
            {p.lead && <strong className="font-semibold text-ink">{p.lead} </strong>}
            {p.text}
          </p>
        ))}
      </div>
      <h3 className="mt-5 border-t border-line pt-4 text-sm font-semibold text-ink">Surse</h3>
      <ul className="mt-2 space-y-2 text-sm leading-6 text-body">
        {r.sources.map((s) => {
          const external = !s.href.startsWith('/');
          return (
            <li key={s.href}>
              <a href={s.href} {...(external && { target: '_blank', rel: 'noopener noreferrer' })} className={linkCls}>
                {s.label}
                {external && (
                  <>
                    <ExternalLink className="ml-1 inline h-3.5 w-3.5" aria-hidden />
                    <span className="sr-only"> (se deschide într-o filă nouă)</span>
                  </>
                )}
              </a>
              : {s.says}
            </li>
          );
        })}
      </ul>
      <p className={`mt-4 text-xs leading-5 ${r.outdated ? 'font-semibold text-ink' : 'text-muted'}`}>{r.status}</p>
    </section>
  );
}
