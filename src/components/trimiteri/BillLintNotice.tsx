import Link from 'next/link';
import { FileSearch } from 'lucide-react';
import type { BillTrimiteriNotices } from '@/lib/trimiteri';
import { panel } from '@/components/ui';
import { BillFindingCard, ConflictCard } from '@/components/trimiteri/FindingCards';

const many = (n: number, one: string, more: string) => (n === 1 ? one : `${n} ${more}`);

/**
 * Pe pagina unui proiect (`/camera/[slug]` sau `/legi/[slug]`): doar greșelile de trimitere și suprapunerile cu alte
 * proiecte VERIFICATE pe PDF-ul oficial, cu linkul spre PDF deschis la pagina cu greșeala.
 */
export default function BillLintNotice({
  notices,
  currentPath,
}: {
  notices: BillTrimiteriNotices;
  currentPath: string;
}) {
  const nf = notices.findings.length;
  const nc = notices.conflicts.length;
  if (!nf && !nc) return null;
  const heading =
    nf && nc
      ? `${many(nf, 'O greșeală de trimitere', 'greșeli de trimitere')} și ${many(nc, 'un text schimbat și de alt proiect', 'texte schimbate și de alte proiecte')}`
      : nf
        ? many(nf, 'O greșeală de trimitere în acest proiect', 'greșeli de trimitere în acest proiect')
        : many(nc, 'Alt proiect schimbă același text', 'texte pe care le schimbă și alte proiecte');

  return (
    <section aria-labelledby="verificare-trimiteri" className={`${panel} mt-6 p-5 sm:p-6`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <FileSearch className="h-5 w-5 shrink-0 text-muted" aria-hidden />
        <h2 id="verificare-trimiteri" className="text-base font-semibold text-ink">
          {heading}
        </h2>
        <Link href="/trimiteri" className="text-sm text-link underline decoration-1 underline-offset-4 hover:decoration-2 sm:ml-auto">
          Cum am verificat
        </Link>
      </div>
      <ul className="-mx-5 mt-3 divide-y divide-line border-t border-line sm:-mx-6">
        {notices.findings.map((f) => (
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
