import Link from '@/components/site/Link';
import { FileSearch } from 'lucide-react';
import type { BillTrimiteriNotices } from '@/lib/trimiteri';
import { panel } from '@/components/ui';
import { BillFindingCard, ConflictCard } from '@/components/trimiteri/FindingCards';

const many = (n: number, one: string, more: string) => (n === 1 ? one : `${n} ${more}`);

/**
 * Pe pagina unui proiect (`/camera/[slug]` sau `/legi/[slug]`): greșelile de trimitere, locurile în care o lege nouă a
 * depășit proiectul și suprapunerile cu alte proiecte, toate VERIFICATE pe PDF-ul oficial.
 */
export default function BillLintNotice({
  notices,
  currentPath,
}: {
  notices: BillTrimiteriNotices;
  currentPath: string;
}) {
  const nf = notices.findings.length;
  const no = notices.overtaken.length;
  const nc = notices.conflicts.length;
  if (!nf && !no && !nc) return null;
  // Greșelile întâi; „depășit” nu e o greșeală a autorilor, deci are propoziția ei.
  const parts = [
    nf && many(nf, 'o greșeală de trimitere', 'greșeli de trimitere'),
    no && many(no, 'un text schimbat de o lege nouă după depunere', 'texte schimbate de legi noi după depunere'),
    nc && many(nc, 'un text schimbat și de alt proiect', 'texte schimbate și de alte proiecte'),
  ].filter((p): p is string => Boolean(p));
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} și ${parts[parts.length - 1]}` : `${parts[0]} în acest proiect`;
  const heading =
    nf + nc === 0
      ? 'Legea s-a schimbat după ce proiectul a fost depus'
      : nf + no === 0
        ? many(nc, 'Alt proiect schimbă același text', 'texte pe care le schimbă și alte proiecte')
        : list[0].toUpperCase() + list.slice(1);

  return (
    <section aria-labelledby="verificare-trimiteri" className={`${panel} mt-6 p-5 sm:p-6`}>
      <div className="flex items-start gap-3">
        <FileSearch className="mt-0.5 h-5 w-5 shrink-0 text-muted" aria-hidden />
        <div>
          <h2 id="verificare-trimiteri" className="text-base font-semibold text-ink">
            {heading}
          </h2>
          <p className="mt-1 max-w-[68ch] text-sm leading-6 text-body">
            Am verificat fiecare caz pe PDF-ul depus la Parlament, față de forma de azi a legii modificate. Linkul deschide
            PDF-ul la pagina respectivă.{no > 0 && ' Unde legea s-a schimbat după depunere, proiectul era corect când a fost scris.'}{' '}
            <Link href="/trimiteri" className="font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2">
              Cum am lucrat
            </Link>
          </p>
        </div>
      </div>
      <ul className="-mx-5 mt-3 divide-y divide-line border-t border-line sm:-mx-6">
        {[...notices.findings, ...notices.overtaken].map((f) => (
          <li key={f.id}>
            <BillFindingCard r={f} showBill={false} />
          </li>
        ))}
        {notices.conflicts.map((c) => (
          <li key={c.id}>
            <ConflictCard c={c} currentPath={currentPath} />
          </li>
        ))}
      </ul>
    </section>
  );
}
