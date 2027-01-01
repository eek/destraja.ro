import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import Link from '@/components/site/Link';
import CaseMark from '@/components/trimiteri/CaseMark';
import CaseProofBody from '@/components/trimiteri/CaseProofBody';
import CaseRows from '@/components/trimiteri/CaseRows';
import ShareCase from '@/components/trimiteri/ShareCase';
import { btnPrimary, Container, linkCls } from '@/components/ui';
import { formatDateRo } from '@/lib/format';
import { CONTACT_EMAIL } from '@/lib/site';
import { getCase, getCaseIds, getNearbyCases } from '@/lib/trimiteri';
import type { ClosedCase } from '@/lib/trimiteri-closed';
import { caseIdIn, caseMessage, casePath, KIND } from '@/lib/trimiteri-list';

// Pagina unui singur caz, de trimis cuiva: fraza, desenul, textul exact și sursa. Același conținut ca în panoul de pe
// /trimiteri. Un caz ieșit de pe listă își păstrează pagina, cu o notă sus (src/lib/trimiteri-closed.ts).

interface PageProps {
  params: Promise<{ caz: string }>;
}

export const dynamicParams = false;

export async function generateStaticParams() {
  return (await getCaseIds()).map((id) => ({ caz: id.toLowerCase() }));
}

const caseOf = async ({ params }: PageProps) => {
  const id = caseIdIn({ pathname: `/trimiteri/${(await params).caz}` });
  const found = id ? await getCase(id) : null;
  return id && found ? { id, ...found } : null;
};

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const c = await caseOf(props);
  if (!c) return { title: 'Caz negăsit' };
  const meta = { alternates: { canonical: casePath(c.id) }, ...(c.closed ? { robots: { index: false, follow: true } } : {}) };
  if (!c.row) return { ...meta, title: `Cazul ${c.id}, scos de pe listă` };
  const { row } = c;
  const description = caseMessage(row);
  return {
    ...meta,
    // Multe suprapuneri au aceeași frază („Două proiecte schimbă același text…”): acolo titlul spune locul din lege.
    title: `${row.name}: ${row.kind === 'loc' ? row.place.replace(' · ', ', ') : `${row.text.charAt(0).toLowerCase()}${row.text.slice(1).replace(/\.$/, '')}`}`,
    description,
    // În previzualizarea din WhatsApp sau Facebook titlul e chiar fraza cazului.
    openGraph: { title: row.text.replace(/\.$/, ''), description: `${KIND[row.kind].one}: ${row.place}. Vezi textul exact și sursa oficială.` },
  };
}

function ClosedNote({ closed, hasProof }: { closed: ClosedCase; hasProof: boolean }) {
  const on = formatDateRo(closed.on);
  return (
    <aside className="mt-5 rounded-xl border border-line-strong bg-sunken px-5 py-4 text-[15.5px] leading-7 text-body">
      <p className="font-semibold text-ink">{closed.why === 'retras' ? `Am scos cazul de pe listă pe ${on}` : `Cazul nu mai e pe listă din ${on}`}</p>
      {closed.why === 'retras' && <p>La o nouă verificare n-am mai fost siguri de el, așa că nu-i mai arătăm dovada.</p>}
      {closed.why === 'incheiat' && (
        <p>Proiectul a fost votat, retras sau corectat, ori legea s-a schimbat din nou.{hasProof && ' Mai jos e cazul așa cum era în ultima zi pe listă.'}</p>
      )}
      {closed.why === 'inlocuit' && closed.next && (
        <p>
          S-a schimbat lista proiectelor care vor același loc din lege.{' '}
          <Link href={casePath(closed.next)} className={linkCls}>
            Vezi cazul de azi
          </Link>
          {hasProof && '. Mai jos e cel vechi'}.
        </p>
      )}
    </aside>
  );
}

export default async function CasePage(props: PageProps) {
  const c = await caseOf(props);
  if (!c) notFound();
  const { id, row, proof, closed } = c;
  const near = closed ? [] : await getNearbyCases(id);
  return (
    <Container className="py-6 sm:py-10">
      <Link href="/trimiteri" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-body hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Toate trimiterile greșite
      </Link>
      <div className={near.length ? 'mt-3 grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_20rem]' : 'mt-3'}>
      <article className="max-w-[860px]">
        {row ? (
          <>
            <p className={`flex items-center gap-2 text-[15px] font-semibold ${row.kind === 'lege' ? 'text-risk-red-text' : 'text-risk-amber-text'}`}>
              <CaseMark kind={row.kind} />
              {KIND[row.kind].one}
            </p>
            <h1 className="mt-3 font-display text-[clamp(2rem,4.6vw,3.1rem)] font-normal leading-[1.06] tracking-[-0.025em] text-ink [text-wrap:balance]">{row.name}</h1>
            <p className="mt-2 text-[15px] font-semibold text-muted">{row.place}</p>
            {closed && <ClosedNote closed={closed} hasProof={Boolean(proof)} />}
            <p className="mt-4 font-display text-[1.3rem] leading-[1.4] text-ink sm:text-[1.55rem] [text-wrap:pretty]">{row.text}</p>
            {!closed && <ShareCase row={row} place="page" className="mt-5" />}
            <div className="mt-7">{proof && <CaseProofBody id={id} kind={row.kind} proof={proof} />}</div>
          </>
        ) : (
          <>
            <h1 className="mt-3 font-display text-[clamp(2rem,4.6vw,3.1rem)] font-normal leading-[1.06] tracking-[-0.025em] text-ink">Cazul {id}</h1>
            {closed && <ClosedNote closed={closed} hasProof={false} />}
            <Link href="/trimiteri" className={`${btnPrimary} mt-6 min-h-12 px-5 text-[15px]`}>
              Vezi cazurile de azi
            </Link>
          </>
        )}
        <p className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-line pt-4 text-sm leading-6 text-muted">
          <span className="tabular-nums">Cazul {id}</span>
          <Link href="/trimiteri/metoda" className={`inline-flex min-h-11 items-center ${linkCls}`}>
            Cum am verificat
          </Link>
          {CONTACT_EMAIL && (
            <a href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Cazul ${id}`)}`} className={`inline-flex min-h-11 items-center ${linkCls}`}>
              Am găsit o greșeală
            </a>
          )}
        </p>
      </article>
      {near.length > 0 && (
        <section aria-labelledby="apropiate" className="lg:pt-1">
          <h2 id="apropiate" className="mb-4 font-display text-[1.6rem] leading-tight text-ink lg:text-[1.3rem]">
            {row && row.kind !== 'lege' ? 'Din aceleași proiecte sau din aceeași lege' : 'Din aceeași lege'}
          </h2>
          <CaseRows rows={near} />
        </section>
      )}
      </div>
    </Container>
  );
}
