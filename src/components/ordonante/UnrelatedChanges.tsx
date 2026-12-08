import { Shuffle } from 'lucide-react';
import type { Unrelated, UnrelatedItem } from '@/lib/ordonante';
import { MODELS } from '@/lib/site';
import { linkCls, panel } from '@/components/ui';

const modelNames = (keys: string[]) => keys.map((k) => MODELS.find((m) => m.key === k)?.name ?? k).join(', ');

function Act({ it }: { it: UnrelatedItem }) {
  return it.actSlug ? (
    <a href={`/acte/${it.actSlug}`} className={linkCls}>
      {it.act}
    </a>
  ) : (
    <>{it.act}</>
  );
}

/**
 * Ce schimbă ordonanța fără legătură cu subiectul ei (Codul fiscal într-o ordonanță despre sănătate): actele numite de
 * cel puțin două modele, cu ce schimbă, unde și citatul verificat din text; cele numite de un singur model, separat.
 */
export default function UnrelatedChanges({ data }: { data: Unrelated | null | undefined }) {
  if (!data) return null;
  const found = data.items.length > 0;
  return (
    <section
      id="fara-legatura"
      aria-labelledby="fara-legatura-titlu"
      className={`mt-6 scroll-mt-20 p-6 sm:p-8 ${found ? 'rounded-2xl border-2 border-risk-amber bg-surface' : panel}`}
    >
      <h2 id="fara-legatura-titlu" className="flex items-start gap-2 text-lg font-semibold text-ink">
        <Shuffle className={`mt-1 h-4.5 w-4.5 shrink-0 ${found ? 'text-risk-amber-text' : 'text-muted'}`} aria-hidden />
        {found ? 'Schimbă și lucruri fără legătură cu titlul' : 'Schimbări fără legătură cu titlul'}
      </h2>
      {data.mainSubject && (
        <p className="mt-2 text-[15px] leading-7 text-body">
          Subiectul ordonanței, după modele: <strong className="font-semibold text-ink">{data.mainSubject}</strong>.
        </p>
      )}
      {found ? (
        <ul className="mt-4 space-y-4">
          {data.items.map((it) => (
            <li key={it.key} className="rounded-xl bg-risk-amber-soft p-4 sm:p-5">
              <p className="text-[15px] font-semibold leading-6 text-ink">
                <Act it={it} />
                {it.article && <span className="font-normal text-body"> · {it.article} din ordonanță</span>}
              </p>
              <p className="mt-1.5 text-[15px] leading-7 text-ink">{it.what}</p>
              {it.why && <p className="mt-1 text-sm leading-6 text-body">{it.why}</p>}
              {it.quote && (
                <blockquote className="mt-3 border-l-2 border-risk-amber pl-3 text-sm italic leading-6 text-body">„{it.quote.replace(/^[„"]|[”"]$/g, '')}”</blockquote>
              )}
              <p className="mt-2 text-xs leading-5 text-muted">
                {it.inTitle === true ? 'Titlul ordonanței numește actul, dar schimbarea nu ține de subiectul ei. ' : it.inTitle === false ? 'Titlul ordonanței nu numește actul. ' : ''}
                Găsit de {modelNames(it.models)}.
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[15px] leading-7 text-body">
          {data.answered.length > 1
            ? 'Cel puțin două modele n-au găsit în text schimbări care să nu țină de subiectul ordonanței.'
            : 'Modelul care a răspuns n-a găsit în text schimbări care să nu țină de subiectul ordonanței.'}
        </p>
      )}
      {data.mentions.length > 0 && (
        <div className="mt-5 border-t border-line pt-4">
          <p className="text-sm font-semibold text-ink">Numite de un singur model</p>
          <ul className="mt-2 space-y-2 text-sm leading-6 text-body">
            {data.mentions.map((it) => (
              <li key={it.key}>
                <Act it={it} />: {it.what} <span className="text-muted">({modelNames(it.models)})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-5 text-xs leading-5 text-muted">
        Fiecare model a citit tot textul ordonanței și a spus ce acte modifică fără legătură cu subiectul ei. Un act apare sus doar dacă l-au numit cel puțin
        două modele; citatele sunt verificate cuvânt cu cuvânt în textul publicat.
      </p>
    </section>
  );
}
