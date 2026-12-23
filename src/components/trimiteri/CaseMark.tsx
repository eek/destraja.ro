import { KIND, type CaseKind } from '@/lib/trimiteri-list';
import css from './cases.module.css';

/** Semnul unui caz: același în legendă, la domenii, în listă și în panou. `named` îi spune categoria și unui cititor de ecran. */
export default function CaseMark({ kind, off = false, named = false, className = '' }: { kind: CaseKind; off?: boolean; named?: boolean; className?: string }) {
  return (
    <>
      <i aria-hidden className={`${css.mark} ${css[kind]} ${off ? css.off : ''} ${className}`} />
      {named && <span className="sr-only">{KIND[kind].one}: </span>}
    </>
  );
}
