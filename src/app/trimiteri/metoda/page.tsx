import type { Metadata } from 'next';
import Link from '@/components/site/Link';
import { notFound } from 'next/navigation';
import { Container, linkCls } from '@/components/ui';
import { nr } from '@/components/uitate/parts';
import TrimiteriNav, { PageTitle } from '@/components/trimiteri/TrimiteriNav';
import { countWord } from '@/lib/format';
import { SOURCE_URL } from '@/lib/site';
import { dateLong, getTrimiteriData } from '@/lib/trimiteri';

const DESCRIPTION =
  'De unde luăm legile și proiectele, cum caută programul trimiterile rupte, cine verifică fiecare caz publicat și cât de des greșește programul.';

export const metadata: Metadata = {
  alternates: { canonical: '/trimiteri/metoda' },
  title: 'Cum căutăm trimiterile rupte din legi',
  description: DESCRIPTION,
  openGraph: { title: 'Cum căutăm trimiterile rupte din legi · destrajă.ro', description: DESCRIPTION },
};

const countRo = (n: number, one: string, many: string) => countWord(n, one, many).replace(/^\d+/, (d) => nr(Number(d)));
const pctRo = (v: number) => `${Math.round(v * 100)}%`;

export default async function MetodaPage() {
  const data = await getTrimiteriData();
  if (!data) notFound();
  const { kpis, sample, meta } = data;
  const ag = kpis.active_group;
  const unknown = kpis.unknown_not_repealed;
  const missing = ag.noisy_internal_missing;
  const minutes = Math.max(1, Math.round((meta.scan_runtime_ms + meta.bill_lint_runtime_ms + meta.cycles_runtime_ms) / 60_000));

  const steps = [
    {
      t: 'Luăm legile în forma de azi',
      d: `Din arhiva de pe destraja.ro/acte am luat cele ${nr(ag.acts_total)} de legi, coduri, ordonanțe și hotărâri în vigoare care au textul la zi, articol cu articol.`,
    },
    {
      t: 'Găsim fiecare trimitere',
      d: `Un program, nu un model AI, citește fiecare frază de tipul „potrivit art. 291 alin. (3) din Codul fiscal” și verifică dacă acel text există azi și e în vigoare. Durează cam ${minutes} minute. Legile le recitește când arhiva primește texte noi, proiectele în fiecare zi.`,
    },
    {
      t: 'Citim proiectele din Parlament',
      d: `Pentru cele ${nr(kpis.bills.pending_linted)} de proiecte aflate în dezbatere, programul ia textul din PDF-ul oficial și verifică ce vor să schimbe: dacă articolul mai există, dacă un număr nou e deja ocupat, dacă alt proiect schimbă același text.`,
    },
    {
      t: 'Verificăm fiecare caz publicat',
      d: 'Un model AI verifică fiecare caz: la proiecte pe paginile din PDF-ul oficial, la legi pe textul din arhivă. Când arhiva noastră pare să aibă textul legii incomplet, cazul așteaptă să-l verifice un om. Publicăm doar ce a trecut verificarea, cu linkul spre sursă.',
    },
  ];

  return (
    <>
      <TrimiteriNav current="/trimiteri/metoda" />
      <section aria-labelledby="metoda-title">
        <Container className="py-10 sm:py-14">
          <PageTitle id="metoda-title" title="Cum am lucrat">
            <p>
              Un program găsește trimiterile care par rupte, apoi fiecare caz e verificat separat. Programul greșește uneori, așa că pe
              site ajunge doar ce s-a confirmat.
            </p>
          </PageTitle>

          <ol className="mt-10 grid gap-x-12 gap-y-8 md:grid-cols-2">
            {steps.map((s, i) => (
              <li key={s.t} className="border-t border-line-strong pt-4">
                <h2 className="text-[1.05rem] font-semibold leading-snug text-ink">
                  {i + 1}. {s.t}
                </h2>
                <p className="mt-2 max-w-[64ch] text-[15px] leading-6 text-body">{s.d}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      <section className="border-t border-line bg-sunken/60">
        <Container className="grid gap-x-12 gap-y-10 py-10 sm:py-14 md:grid-cols-2">
          <div>
            <h2 id="greseli" className="scroll-mt-24 font-display text-[1.4rem] font-normal leading-tight text-ink sm:text-[1.6rem]">
              Cât de des greșește programul
            </h2>
            <p className="mt-3 max-w-[64ch] text-[15px] leading-6 text-body">
              Pe {dateLong(sample.drawn_on)} am tras la întâmplare {ag.sample_n} de semnalări din legi și {kpis.bills.sample_n} din
              proiecte, iar un model AI ({sample.judged_by}) le-a citit pe rând, cu textul legii alături. S-au confirmat cam{' '}
              {pctRo(ag.precision)} la legi și {pctRo(kpis.bills.precision)} la proiecte. Celelalte erau, de exemplu, reguli de trecere
              care și-au făcut deja efectul, trimiteri vechi lăsate intenționat sau goluri în textul din arhivă.
            </p>
            <p className="mt-3 text-[15px] leading-6 text-body">
              <Link href="/trimiteri/legi-ca-date#proba" className={linkCls}>
                Tabelele, pe tipuri
              </Link>
              {SOURCE_URL && (
                <>
                  {' '}
                  și{' '}
                  <a href={`${SOURCE_URL}/blob/main/scripts/trimiteri/audits/esantion.json`} target="_blank" rel="noopener noreferrer" className={linkCls}>
                    verdictul fiecărei semnalări, cu motivul
                  </a>
                </>
              )}
            </p>
          </div>
          <div>
            <h2 className="font-display text-[1.4rem] font-normal leading-tight text-ink sm:text-[1.6rem]">Ce nu facem</h2>
            <p className="mt-3 max-w-[64ch] text-[15px] leading-6 text-body">
              Nu spunem dacă o lege e bună sau rea și nu interpretăm formulări ca „termen rezonabil”. Verificăm doar lucruri care se pot
              număra: dacă textul la care se trimite există și e în vigoare, dacă un număr nou e liber și dacă două proiecte schimbă
              același text.
            </p>
          </div>
          <div className="md:col-span-2">
            <h2 id="corectat" className="scroll-mt-24 font-display text-[1.4rem] font-normal leading-tight text-ink sm:text-[1.6rem]">
              Cum scriem textul corectat
            </h2>
            <p className="mt-3 max-w-[72ch] text-[15px] leading-6 text-body">
              La unele cazuri arătăm și cum s-ar corecta fraza. Un program verifică dacă fraza veche e chiar în document, dacă restul ei
              a rămas la fel și dacă locul spre care trimite acum există în lege. Apoi un model AI citește propunerea lângă textul legii.
              Unde se poate corecta în mai multe feluri, arătăm fiecare soluție și cine decide. E propunerea noastră, nu un text oficial.
            </p>
            <p className="mt-3 max-w-[72ch] text-[15px] leading-6 text-body">
              Când mai multe proiecte cer același număr, pornim de la cel depus primul la Parlament. Celelalte primesc un număr liber, de
              obicei al prevederii de dinainte, cu un indice, cum cere{' '}
              <Link href="/acte/lege-24-2000#art-60" className={linkCls}>
                Legea nr. 24/2000
              </Link>
              .
            </p>
          </div>
          <div className="md:col-span-2">
            <h2 id="numarat" className="scroll-mt-24 font-display text-[1.4rem] font-normal leading-tight text-ink sm:text-[1.6rem]">
              Ce intră în cifre
            </h2>
            <p className="mt-3 max-w-[72ch] text-[15px] leading-6 text-body">
              La legi, cifrele sunt doar din cele {countRo(ag.acts_total, 'act', 'acte')} despre care știm că sunt în vigoare. Am lăsat
              deoparte alte {countRo(unknown.acts_total, 'act', 'acte')} la care arhiva noastră nu spune asta: pe 10 decembrie 2026 s-au
              confirmat doar {unknown.sample_tp} din cele {unknown.sample_n} de semnalări verificate acolo. Nu am numărat nici{' '}
              {countRo(missing.count, 'trimitere', 'trimiteri')} la prevederi care par să lipsească din aceeași lege: s-au confirmat{' '}
              {missing.sample_tp} din {missing.sample_n}. De unde luăm textele și cum folosim modelele AI scrie în{' '}
              <Link href="/metodologie" className={linkCls}>
                metodologie
              </Link>
              .
            </p>
          </div>
        </Container>
      </section>
    </>
  );
}
