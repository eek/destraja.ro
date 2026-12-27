import Link from '@/components/site/Link';
import { Info } from 'lucide-react';
import type { RiskLevel } from '@/lib/types';
import { RISK } from '@/lib/risk';
import type { PairwiseAnchor, PairwiseView } from '@/lib/pairwise';

const linkCls = 'font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2';
const thousands = (n: number) => n.toLocaleString('ro-RO');

function AnchorLink({ a }: { a: PairwiseAnchor }) {
  return a.href ? (
    <Link href={a.href} title={a.title} className={`${linkCls} whitespace-nowrap tabular-nums`}>
      {a.id}
    </Link>
  ) : (
    <span title={a.title} className="whitespace-nowrap font-semibold tabular-nums text-ink">
      {a.id}
    </span>
  );
}

/** Banda 0–100%: intervalul (o eroare standard), punctul proiectului și semnele mici ale celor 12 repere. */
function Strip({ v }: { v: PairwiseView }) {
  return (
    <div className="relative mt-4 h-5" aria-hidden>
      <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-sunken" />
      {v.ticks.map((t, i) => (
        <span key={i} className="absolute top-1/2 h-2.5 w-px -translate-y-1/2 bg-line-strong" style={{ left: `${t}%` }} />
      ))}
      <span className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-muted/45" style={{ left: `${v.lo}%`, width: `${Math.max(1, v.hi - v.lo)}%` }} />
      <span
        className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink shadow-[0_0_0_1px_var(--ink)]"
        style={{ left: `${v.pct}%` }}
      />
    </div>
  );
}

/**
 * Comparația pe perechi, la finalul secțiunii celor trei modele: locul proiectului printre toate cele analizate, din comparații cu
 * 12 proiecte de referință făcute de un model deschis.
 * Neutră ca formă și culoare (cerneală, nu culorile riscului): nu înlocuiește și nu recolorează scorul de deasupra.
 */
export default function PairwiseComparison({ view: v, level }: { view: PairwiseView; level: RiskLevel }) {
  const by = v.model.split('/').at(-1); // „vllm-sr/mobius-1” → „mobius-1”
  const riskier = v.pct >= 50;
  const share = riskier ? v.pct : 100 - v.pct;
  const [from, to] = riskier ? [v.lo, v.hi] : [100 - v.hi, 100 - v.lo];
  return (
    <section aria-labelledby="comparatie-perechi" className="mt-6 border-t border-line pt-5">
      <h3 id="comparatie-perechi" className="text-sm font-semibold text-muted">
        Comparație pe perechi, făcută cu {by}
      </h3>
      <p className="mt-1.5 text-base leading-relaxed text-ink">
        {riskier ? 'Mai riscant' : 'Mai puțin riscant'} decât <strong className="font-semibold tabular-nums">{share}%</strong> dintre cele{' '}
        <span className="tabular-nums">{thousands(v.total)}</span> de proiecte analizate
        <span className="text-muted">
          {' '}
          (între <span className="tabular-nums">{from}</span> și <span className="tabular-nums">{to}%</span>)
        </span>
        .
      </p>
      <div className="max-w-xl">
        <Strip v={v} />
        <div className="mt-1 flex justify-between text-[11px] text-muted">
          <span>mai puțin riscant</span>
          <span>mai riscant</span>
        </div>
      </div>
      <p className="mt-3 text-sm leading-6 text-body">
        {v.isAnchor ? (
          <>Este unul dintre cele 12 proiecte de referință ale comparației.</>
        ) : v.below && v.above ? (
          <>
            Se așază între <AnchorLink a={v.below} /> și <AnchorLink a={v.above} />, două dintre cele 12 proiecte de referință.
          </>
        ) : v.above ? (
          <>
            Sub toate cele 12 proiecte de referință; cel mai apropiat este <AnchorLink a={v.above} />.
          </>
        ) : v.below ? (
          <>
            Peste toate cele 12 proiecte de referință; cel mai apropiat este <AnchorLink a={v.below} />.
          </>
        ) : null}
      </p>
      {v.disagreement && v.band && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-brand-soft px-3 py-2.5 text-sm leading-6 text-ink">
          <Info className="mt-1 h-4 w-4 shrink-0" aria-hidden />
          <span>
            Aici cele două metode nu se potrivesc. Cele trei modele îl văd ca {RISK[level].label.toLowerCase()}, iar comparația îl pune{' '}
            {v.disagreement === 'higher' ? 'mai sus' : 'mai jos'} decât aproape toate proiectele cu același nivel, care stau de obicei între{' '}
            <span className="tabular-nums">{v.band[0]}</span> și <span className="tabular-nums">{v.band[1]}%</span>. Scorul de deasupra rămâne cel de
            referință; merită citite constatările modelelor.
          </span>
        </p>
      )}
      <p className="mt-3 text-sm leading-6 text-muted">
        {by}, un model deschis, a pus proiectul față în față cu fiecare proiect de referință, în ambele ordini, fără să vadă scorurile.{' '}
        <Link href="/metodologie#comparatii" className="underline decoration-1 underline-offset-4 hover:text-ink">
          Cum funcționează
        </Link>
      </p>
    </section>
  );
}
