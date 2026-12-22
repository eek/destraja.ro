import type { AnalysisCheck } from '@/lib/types';
import { MODELS } from '@/lib/site';
import Cited from '@/components/cite/Cited';

const nameOf = (key: string) => MODELS.find((m) => m.key === key)?.name ?? key;

/**
 * Pe ce nu sunt de acord modelele: cel mult trei puncte, fiecare cu ce susține fiecare model și cu ce spune textul (scripts/
 * straja-rezumat.mjs). Doar contraziceri, nu diferențe de scor; fără ele, blocul lipsește. Stă în „Ce spun cele trei modele”.
 */
export default function ModelsDisagree({ check, slug }: { check: AnalysisCheck | undefined; slug: string }) {
  if (!check?.disagreements.length) return null;
  return (
    <div className="mt-6 border-t border-line pt-5">
      <h3 className="text-base font-semibold text-ink">Pe ce nu sunt de acord modelele</h3>
      <ul className="mt-1 max-w-[72ch] divide-y divide-line">
        {check.disagreements.map((d) => (
          <li key={d.topic} className="py-4 text-[15px] leading-7 text-body last:pb-0">
            <p className="font-semibold text-ink">{d.topic}</p>
            {d.positions.map((p) => (
              <p key={p.model} className="mt-1">
                <span className="font-semibold text-ink">{nameOf(p.model)}:</span> <Cited slug={slug} text={p.says} />
              </p>
            ))}
            <p className="mt-3">
              <span className="font-semibold text-ink">Ce spune textul:</span> <Cited slug={slug} text={d.text} />
            </p>
            <blockquote className="mt-2 border-l-2 border-line-strong pl-3 text-sm leading-relaxed">
              „{d.quote}”{d.article && <span className="text-muted"> ({d.article})</span>}
            </blockquote>
          </li>
        ))}
      </ul>
    </div>
  );
}
