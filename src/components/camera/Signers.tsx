import Link from '@/components/site/Link';
import type { CdepSheet } from '@/lib/cdep';
import { cdepParty } from '@/lib/cdep';
import { countWord, slugify } from '@/lib/format';
import { PartyTag } from '@/components/ui';

/** Până la câți semnatari le scriem numele direct; mai mulți stau sub numărul pe partide. */
const INLINE = 4;

/** Cine a semnat proiectul, după fișa Camerei: numele duc la pagina fiecăruia, când are una (`pages`: slug-urile lor). */
export default function Signers({ signers, pages }: { signers: CdepSheet['initiatori']; pages: Set<string> }) {
  if (!signers.length) return null;
  const byParty: Record<string, typeof signers> = {};
  for (const s of signers) (byParty[cdepParty(s.partid) || 'Neafiliați'] ??= []).push(s);
  const parties = Object.entries(byParty).sort((a, b) => b[1].length - a[1].length);
  const name = (s: (typeof signers)[number]) => {
    const slug = slugify(s.nume);
    return pages.has(slug) ? (
      <Link href={`/parlamentari/${slug}`} className="font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2">
        {s.nume}
      </Link>
    ) : (
      <span className="font-semibold text-ink">{s.nume}</span>
    );
  };
  return (
    <div className="mt-5 border-t border-line pt-5 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-muted">Semnat de {signers.length === 1 ? '' : `${countWord(signers.length, 'parlamentar', 'parlamentari')}:`}</span>
        {signers.length <= INLINE
          ? parties.flatMap(([party, list]) =>
              list.map((s) => (
                <span key={`${s.idm}-${s.nume}`} className="inline-flex items-center gap-1.5">
                  {name(s)}
                  <PartyTag party={party} />
                </span>
              )),
            )
          : parties.map(([party, list]) => (
              <span key={party} className="inline-flex items-center gap-1">
                <PartyTag party={party} />
                <span className="text-xs tabular-nums text-muted">{list.length}</span>
              </span>
            ))}
      </div>
      {signers.length > INLINE && (
        <details className="mt-1">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-link underline underline-offset-4">Vezi numele</summary>
          <dl className="space-y-3 pb-1">
            {parties.map(([party, list]) => (
              <div key={party}>
                <dt className="text-xs font-semibold text-muted">{party}</dt>
                <dd className="mt-1 flex flex-wrap gap-x-4 gap-y-1.5 leading-6">
                  {list.map((s) => (
                    <span key={`${s.idm}-${s.nume}`}>{name(s)}</span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </div>
  );
}
