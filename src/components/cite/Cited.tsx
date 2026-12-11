import type { ReactNode } from 'react';
import { type CiteWhere, citeSpans } from '@/lib/citari-data';
import { getLinkMaps } from '@/lib/link-maps';
import { selfHrefs } from '@/lib/linkify';
import LinkedText from '@/components/links/LinkedText';
import CiteRef from './CiteRef';

/**
 * Un text de pe pagina unui proiect (o analiză, o problemă, o observație dintr-un aviz, un citat din proiect) în care
 * trimiterile la articole devin butoane cu textul exact al unității. Trimiterile pe care nu le putem lega sigur de un
 * act rămân text simplu. Între ele, actele și proiectele pomenite („Legea nr. 180/2026”, „Pl-x 530/2026”) duc la
 * pagina lor, dacă o au (LinkedText). Fără fișierul data/citari/<slug>.json, doar acestea din urmă.
 */
export default async function Cited({ slug, text, ...where }: { slug: string; text: string | null | undefined } & CiteWhere): Promise<ReactNode> {
  if (!text) return text ?? null;
  const [spans, maps] = await Promise.all([citeSpans(slug, text, where), getLinkMaps()]);
  const self = selfHrefs(slug);
  if (!spans.length) return <LinkedText text={text} maps={maps} self={self} />;
  const out: ReactNode[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.start > at) out.push(<LinkedText key={`t${at}`} text={text.slice(at, s.start)} maps={maps} self={self} />);
    const shown = text.slice(s.start, s.end);
    out.push(
      <CiteRef key={s.start} src={`/citari/${slug}.json`} target={s.target} label={shown.replace(/\s+/g, ' ')}>
        {shown}
      </CiteRef>,
    );
    at = s.end;
  }
  if (at < text.length) out.push(<LinkedText key={`t${at}`} text={text.slice(at)} maps={maps} self={self} />);
  return out;
}
