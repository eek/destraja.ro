import Link from 'next/link';
import { type LinkMaps, splitLinks } from '@/lib/linkify';

/** Cum arată o trimitere în text: subliniată discret, în culoarea textului din jur (ca legăturile din benzile de stadiu). */
export const refLinkCls = 'underline decoration-line-strong underline-offset-4 hover:decoration-current';

/**
 * Un text în care trimiterile la acte („Legea nr. 180/2026”) și la proiecte („Pl-x 530/2026”) devin legături, doar dacă
 * au pagină (`maps`). Pur: merge și în componentele client, cu hărțile alese pentru textele lor (pickMaps). Nu se pune în
 * interiorul altei legături.
 */
export default function LinkedText({ text, maps, self = [] }: { text: string | null | undefined; maps: LinkMaps; self?: readonly string[] }) {
  if (!text) return text ?? null;
  const parts = splitLinks(text, maps, self);
  if (parts.length === 1 && typeof parts[0] === 'string') return text;
  return (
    <>
      {parts.map((p, i) =>
        typeof p === 'string' ? (
          p
        ) : p.type === 'bill' ? (
          <Link key={i} href={p.href} prefetch={false} className={refLinkCls}>
            {p.text}
          </Link>
        ) : (
          <a key={i} href={p.href} className={refLinkCls}>
            {p.text}
          </a>
        ),
      )}
    </>
  );
}
