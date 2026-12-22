import { ChevronDown } from 'lucide-react';
import type { BillAnalysis } from '@/lib/types';
import { MODELS } from '@/lib/site';
import { countWord, fmt } from '@/lib/format';
import Cited from '@/components/cite/Cited';

/**
 * Ce a găsit fiecare model în textul oficial, cu articolele: constatările, capcana, nota de constituționalitate și cea de
 * drept european. Stă în secțiunea verdictelor, închis; deschis când a răspuns un singur model, pentru că atunci
 * proiectul n-are încă „Ce e bine și ce strică”, iar constatările lui sunt singura dovadă de pe pagină.
 */
export default function ModelFindings({ council, slug }: { council: BillAnalysis['council']; slug: string }) {
  const rows = MODELS.flatMap((m) => {
    const v = council[m.key];
    return v?.status === 'ok' && v.keyFindings?.length ? [{ ...v, key: m.key, name: m.name }] : [];
  });
  if (!rows.length) return null;
  return (
    <div className="mt-6 border-t border-line pt-5">
      <h3 className="text-base font-semibold text-ink">Ce a găsit {rows.length === 1 ? rows[0].name : 'fiecare model'} în textul oficial</h3>
      <div className="mt-2 divide-y divide-line">
        {rows.map((v) => (
          <details key={v.key} open={rows.length === 1}>
            <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
              <span>
                {v.name} <span className="font-normal tabular-nums text-muted">· {fmt(v.riskScore)} din 10 · {countWord(v.keyFindings.length, 'constatare', 'constatări')}</span>
              </span>
              <ChevronDown className="chevron h-4 w-4 shrink-0 text-muted" aria-hidden />
            </summary>
            <div className="pb-5">
              <ul className="max-w-[72ch] space-y-2.5 text-[15px] leading-7 text-body">
                {v.keyFindings.map((text, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <span aria-hidden className="mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full bg-muted" />
                    <span>
                      <Cited slug={slug} text={text} />
                    </span>
                  </li>
                ))}
              </ul>
              <dl className="mt-5 grid gap-4 text-sm leading-6 md:grid-cols-3">
                {(
                  [
                    ['Capcană ascunsă', v.blindSpotsCaught],
                    ['Constituționalitate', v.constitutionalityNote],
                    ['Drept european', v.euLawNote],
                  ] as const
                )
                  .filter(([, text]) => text)
                  .map(([label, text]) => (
                    <div key={label}>
                      <dt className="font-semibold text-ink">{label}</dt>
                      <dd className="mt-1 text-body">
                        <Cited slug={slug} text={text} />
                      </dd>
                    </div>
                  ))}
              </dl>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
