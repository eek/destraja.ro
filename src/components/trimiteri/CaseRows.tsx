import { ArrowRight } from 'lucide-react';
import Link from '@/components/site/Link';
import { casePath, type CaseRow } from '@/lib/trimiteri-list';
import CaseMark from './CaseMark';

/** O listă scurtă de cazuri, fiecare cu pagina lui. */
export default function CaseRows({ rows }: { rows: CaseRow[] }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={casePath(r.id)} className="group grid grid-cols-[14px_minmax(0,1fr)_20px] items-center gap-x-4 py-3.5 no-underline transition-colors hover:bg-sunken/60">
            <span className="flex justify-center self-start pt-2">
              <CaseMark kind={r.kind} named />
            </span>
            <span className="min-w-0">
              <span className="block font-display text-[1.14rem] font-semibold leading-6 tracking-[-0.01em] text-ink">{r.name}</span>
              <span className="block text-[13.5px] leading-5 text-muted">{r.place}</span>
              <span className="mt-1 block text-[15px] leading-6 text-body">{r.text}</span>
            </span>
            <ArrowRight aria-hidden className="h-[18px] w-[18px] text-link transition-transform group-hover:translate-x-1" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
