import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { ChevronDown, Download } from 'lucide-react';
import { Container, linkCls, panel } from '@/components/ui';
import { SectionTitle, nr } from '@/components/uitate/parts';
import TrimiteriNav, { PageTitle } from '@/components/trimiteri/TrimiteriNav';
import { getLawsAsData, type LawXmlFile, type SampleRow } from '@/lib/legi-ca-date';
import { CONTACT_EMAIL, SOURCE_URL } from '@/lib/site';
import { BILL_CHECK_LABEL, dateLong } from '@/lib/trimiteri';

const DESCRIPTION =
  'Cum arată o lege scrisă ca să o poată citi un program: textul din lege lângă XML-ul Akoma Ntoso și ce a verificat un program de demonstrații, Lean 4.';

export const metadata: Metadata = {
  alternates: { canonical: '/trimiteri/legi-ca-date' },
  title: 'Legile ca date: textul, XML-ul și demonstrațiile',
  description: DESCRIPTION,
  openGraph: { title: 'Legile ca date · destrajă.ro', description: DESCRIPTION },
};

/** Ce spune fiecare exemplu; fragmentele vin din data/legi-ca-date.json, tăiate din fișierele XML. */
const EXAMPLE: Record<string, { title: string; text: string }> = {
  insusi: {
    title: 'Un articol care trimite la el însuși',
    text: 'Fiecare articol primește o adresă, iar trimiterea din text devine o legătură spre o adresă. Aici sunt una și aceeași: art_90. Greșeala e în lege de la publicare.',
  },
  abrogata: {
    title: 'O trimitere spre o lege abrogată',
    text: 'Adresa unei legi e făcută din felul, anul și numărul ei. Programul caută /lege/2016/95 și vede că Legea nr. 95/2016 a fost abrogată în 2024, cu aproape doi ani înainte de acest cod.',
  },
  'acelasi-numar': {
    title: 'Două proiecte, același loc',
    text: 'Din fiecare proiect, programul scoate ce schimbă și unde. Cele două au aceeași adresă: fiecare adaugă o literă v) la art. 260 alin. (1) din Codul muncii, cu alt text.',
  },
  termen: {
    title: 'Un termen prins și unul ratat',
    text: 'Programul scoate și termenele. Aici a prins de două ori „în termen de 10 zile”, dar nu și „în cel mult 30 de zile”. De aceea datele scoase din text nu țin loc de lege.',
  },
};

const LEAN: Record<string, { title: string; text: string }> = {
  ordine: {
    title: 'Ordinea în care trec proiectele schimbă legea',
    text: 'Când două proiecte pun texte diferite la aceeași adresă, legea finală depinde de cel care se aplică al doilea. Demonstrația e pentru orice pereche de proiecte, nu doar pentru cea de mai sus.',
  },
  amenzi: {
    title: 'Nicio amendă cu minimul peste maxim',
    text: 'Am scos din legi {fines} de intervale de amendă și {prison} de pedepse cu închisoarea. La toate, minimul e mai mare ca zero și nu trece de maxim. Un număr citit greșit din text nu s-ar vedea aici.',
  },
  plafon: {
    title: 'Un plafon care nu mai are valoare',
    text: 'Pentru împrumuturile în valută ale unui PFA, Codul fiscal limitează dobânda deductibilă printr-o trimitere la art. 27, abrogat din 2018. În model, plafonul nu mai are nicio valoare. Cum se aplică regula în practică e altă întrebare.',
  },
  transe: {
    title: '15.000,50 lei, între două tranșe',
    text: 'Pl-x 571/2026 pune un plafon la creditele de până la 15.000 de lei și altul la cele de la 15.001 lei. Un credit de 15.000,50 lei nu intră în nicio tranșă. Pe 22 decembrie 2026, proiectul era la comisii, unde se poate îndrepta.',
  },
  'part-time': {
    title: 'Contribuții mai mari decât salariul',
    text: 'La un contract part-time cu salariul sub 35% din cel minim, contribuțiile calculate la salariul minim trec de salariul brut. Modelul nu cuprinde excepțiile (studenți, pensionari și altele), iar diferența o plătește angajatorul.',
  },
  reexaminare: {
    title: 'O singură cerere de reexaminare',
    text: 'Constituția îi dă președintelui dreptul să ceară reexaminarea unei legi o singură dată. În model, a doua cerere nu e posibilă.',
  },
};
const KIND = { regula: 'Regulă generală', fapte: 'Numere scoase din legi', model: 'Model scris de noi' } as const;

const LAW_CHECK: Record<string, string> = {
  repealed_act: 'Trimite la o lege abrogată',
  repealed_unit: 'Trimite la o prevedere abrogată din altă lege',
  internal_repealed_unit: 'Trimite la o prevedere abrogată din aceeași lege',
  missing_unit: 'Trimite la o prevedere care nu există',
  stale_redirected: 'Trimite la o lege înlocuită, acoperită de cea nouă',
};

const mb = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000)).toLocaleString('ro-RO')} kB` : `${(bytes / 1e6).toLocaleString('ro-RO', { maximumFractionDigits: 1 })} MB`);

/** XML-ul cu marcajele estompate, ca textul legii să se citească printre ele; bucățile importante, subliniate. */
function Xml({ code, mark }: { code: string; mark: string[] }) {
  const withMarks = (s: string): ReactNode[] => {
    const at = mark.map((m) => ({ m, i: s.indexOf(m) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i)[0];
    if (!at) return [s];
    return [
      s.slice(0, at.i),
      <mark key={at.i} className="rounded-sm bg-brand-soft px-0.5 font-semibold text-ink">
        {at.m}
      </mark>,
      ...withMarks(s.slice(at.i + at.m.length)),
    ];
  };
  return (
    <pre className="whitespace-pre-wrap font-mono text-[12.5px] leading-[1.65] text-ink [overflow-wrap:anywhere]">
      <code>
        {code.split(/(<[^>]+>)/).map((s, i) => (
          <span key={i} className={s.startsWith('<') ? 'text-muted' : undefined}>
            {withMarks(s)}
          </span>
        ))}
      </code>
    </pre>
  );
}

function SampleTable({ caption, rows, label }: { caption: string; rows: SampleRow[]; label: Record<string, string> }) {
  const cell = 'border-t border-line py-2.5 text-right tabular-nums';
  return (
    <table className="w-full text-left text-sm">
      <caption className="pb-3 text-left font-semibold text-ink">{caption}</caption>
      <thead className="text-xs text-muted">
        <tr>
          <th scope="col" className="pb-2 font-semibold">
            Ce semnalează
          </th>
          <th scope="col" className="pb-2 pl-3 text-right font-semibold">
            Semnalate
          </th>
          <th scope="col" className="pb-2 pl-3 text-right font-semibold">
            Confirmate
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.check}>
            <th scope="row" className="border-t border-line py-2.5 pr-3 font-normal leading-5 text-body">
              {label[r.check] ?? r.check}
            </th>
            <td className={`${cell} pl-3 text-body`}>{nr(r.pool_size)}</td>
            <td className={`${cell} whitespace-nowrap pl-3 font-semibold text-ink`}>
              {r.tp} din {r.n}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Files({ title, files }: { title: string; files: LawXmlFile[] }) {
  return (
    <div>
      <h3 className="text-[1.05rem] font-semibold text-ink">{title}</h3>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {files.map((f) => (
          <li key={f.slug}>
            <a href={f.file} download className="group flex min-h-14 items-center gap-4 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold leading-6 text-link decoration-1 underline-offset-4 group-hover:underline">{f.name}</span>
                {f.kind === 'bill' && <span className="line-clamp-1 text-[13px] leading-5 text-body">{f.title}</span>}
                <span className="block text-[13px] leading-5 text-muted">
                  {f.form ? `${f.kind === 'act' ? 'Forma din' : 'Textul din'} ${dateLong(f.form)} · ` : ''}
                  {mb(f.bytes)}
                </span>
              </span>
              <Download aria-hidden className="h-4 w-4 shrink-0 text-muted group-hover:text-ink" />
              <span className="sr-only">Descarcă XML</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function LegiCaDatePage() {
  const d = await getLawsAsData();
  if (!d) notFound();
  const acts = d.files.filter((f) => f.kind === 'act');
  const bills = d.files.filter((f) => f.kind === 'bill');
  // Fișierele se oferă doar după ce trec prin schema oficială; până atunci `files` e gol și pagina nu are descărcări.
  const offered = new Set(d.files.map((f) => f.file));
  const read = [...d.sample.laws, ...d.sample.bills].reduce((s, r) => s + r.n, 0);
  const subtle = 'text-[13px] font-semibold text-muted';

  return (
    <>
      <TrimiteriNav current="/trimiteri/legi-ca-date" />
      <section aria-labelledby="date-title">
        <Container className="py-10 sm:py-14">
          <PageTitle id="date-title" title="Legile ca date">
            <p>
              O lege e un text pentru oameni. Ca să o poată urmări un program, am trecut {nr(d.whole.acts)} de legi, ordonanțe și hotărâri
              în vigoare în XML, după standardul internațional Akoma Ntoso 3.0, fără AI. Fiecare dintre cele {nr(d.whole.articles)} de
              articole are o adresă, iar trimiterile duc la adrese.
            </p>
            <p className="text-[15px] leading-6 text-muted">
              Făcute pe {dateLong(d.run_on)}, din legile aflate în arhiva noastră pe {dateLong(d.data_date)}. Nu se actualizează zilnic.
            </p>
          </PageTitle>
          <nav aria-label="Pe această pagină" className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
            {[
              ['#exemple', 'Text și XML'],
              ...(offered.size ? [['#fisiere', 'Fișiere de descărcat']] : []),
              ['#lean', 'Ce a verificat Lean'],
              ['#proba', 'Proba la întâmplare'],
            ].map(([href, label]) => (
              <a key={href} href={href} className={`inline-flex min-h-9 items-center ${linkCls}`}>
                {label}
              </a>
            ))}
          </nav>
        </Container>
      </section>

      <section aria-labelledby="exemple" className="border-t border-line bg-sunken/60">
        <Container className="py-10 sm:py-14">
          <SectionTitle id="exemple">Textul din lege și același text în XML</SectionTitle>
          <div className="mt-8 space-y-12">
            {d.examples.map((ex) => (
              <article key={ex.id}>
                <h3 className="font-display text-[1.3rem] leading-tight text-ink">{EXAMPLE[ex.id]?.title}</h3>
                <p className="mt-2 max-w-[72ch] text-[15px] leading-6 text-body">{EXAMPLE[ex.id]?.text}</p>
                <div className={`${panel} mt-4 divide-y divide-line overflow-hidden`}>
                  {ex.parts.map((p) => (
                    <div key={p.slug} className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
                      <div className="min-w-0 p-4 sm:p-5">
                        <p className={subtle}>{p.name}</p>
                        <div className="mt-2 space-y-2 font-display text-[1.02rem] leading-[1.55] text-ink">
                          {p.text.map((t) => (
                            <p key={t.slice(0, 60)}>{t}</p>
                          ))}
                        </div>
                      </div>
                      <div className="min-w-0 border-t border-line bg-sunken/40 p-4 sm:p-5 lg:border-l lg:border-t-0">
                        <p className={`mb-2 ${subtle}`}>
                          În XML
                          {offered.has(p.file) && (
                            <>
                              {' '}
                              ·{' '}
                              <a href={p.file} download className="text-link underline decoration-1 underline-offset-4 hover:decoration-2">
                                tot fișierul
                              </a>
                            </>
                          )}
                        </p>
                        <Xml code={p.code} mark={p.mark} />
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>

          <div className="mt-12 grid gap-x-12 gap-y-6 md:grid-cols-2">
            <div>
              <h3 className="text-[1.05rem] font-semibold text-ink">Ce se vede în XML</h3>
              <p className="mt-2 max-w-[62ch] text-[15px] leading-6 text-body">
                Cum e împărțită legea în articole, alineate și litere, unde duce fiecare trimitere, ce articole sunt abrogate și din ce zi e
                forma ei. La proiecte, ce articol din ce lege vor să schimbe.
              </p>
            </div>
            <div>
              <h3 className="text-[1.05rem] font-semibold text-ink">Ce nu se vede</h3>
              <p className="mt-2 max-w-[62ch] text-[15px] leading-6 text-body">
                Dacă textul din arhivă e complet și dacă regula e bună. XML-ul nu e oficial, iar fișierele întregi nu
                sunt publicate încă: le trecem întâi prin schema oficială a standardului. Textul proiectelor vine din PDF-uri, așa
                că poate avea litere citite greșit.
              </p>
            </div>
          </div>
        </Container>
      </section>

      {offered.size > 0 && (
      <section aria-labelledby="fisiere" className="border-t border-line">
        <Container className="py-10 sm:py-14">
          <SectionTitle id="fisiere" lead={`${d.files.length} de fișiere pe care le poți descărca și folosi cum vrei. Textele legilor nu au drepturi de autor.`}>
            Fișiere de descărcat
          </SectionTitle>
          <div className="mt-8 grid gap-x-12 gap-y-10 md:grid-cols-2">
            <Files title={`${acts.length} legi și ordonanțe`} files={acts} />
            <div className="space-y-8">
              <Files title={`${bills.length} proiecte`} files={bills} />
              <p className="max-w-[62ch] text-[15px] leading-6 text-body">
                Toate cele {nr(d.whole.acts)} de acte au împreună {mb(d.whole.bytes)} și nu sunt publicate încă.
                {CONTACT_EMAIL && (
                  <>
                    {' '}
                    Dacă ți-ar folosi, scrie-ne la{' '}
                    <a href={`mailto:${CONTACT_EMAIL}`} className={linkCls}>
                      {CONTACT_EMAIL}
                    </a>{' '}
                    și spune-ne la ce.
                  </>
                )}
              </p>
            </div>
          </div>
        </Container>
      </section>
      )}

      <section aria-labelledby="lean" className="border-t border-line bg-sunken/60">
        <Container className="py-10 sm:py-14">
          <SectionTitle id="lean">Ce a verificat Lean</SectionTitle>
          <div className="mt-4 grid gap-x-12 gap-y-4 text-[15px] leading-6 text-body md:grid-cols-2">
            <p className="max-w-[62ch]">
              Lean 4 e un program care verifică demonstrații. Îi dai fapte și reguli, iar el acceptă o concluzie doar dacă decurge din ele,
              pas cu pas. A verificat {d.lean.theorems} de teoreme: {d.lean.on_facts} pornesc de la fapte scoase automat din XML,{' '}
              {d.lean.on_models} de la reguli pe care le-am scris noi după textul legii.
            </p>
            <p className="max-w-[62ch]">
              Lean nu vede dacă un fapt a fost citit greșit din text și nici dacă regula scrisă de noi spune chiar ce spune legea. N-a găsit
              nicio greșeală pe care programul obișnuit să n-o fi găsit deja, așa că nu mai rulează zilnic.
            </p>
          </div>
          <ul className={`${panel} mt-8 divide-y divide-line overflow-hidden`}>
            {d.lean.examples.map((l) => (
              <li key={l.id}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-start gap-3 p-4 transition-colors hover:bg-sunken/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus sm:px-6 sm:py-5 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs text-muted">{KIND[l.kind]}</span>
                      <span className="mt-1 block font-display text-[1.15rem] leading-[1.35] text-ink">{LEAN[l.id]?.title}</span>
                      <span className="mt-1 block max-w-[80ch] text-[15px] leading-6 text-body">
                        {LEAN[l.id]?.text.replace('{fines}', nr(d.whole.fines)).replace('{prison}', nr(d.whole.prison_terms))}
                      </span>
                    </span>
                    <span className="mt-1 inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-link">
                      <span className="max-sm:sr-only">Codul</span>
                      <ChevronDown aria-hidden className="h-5 w-5 transition-transform group-open:rotate-180" />
                    </span>
                  </summary>
                  <div className="border-t border-line bg-sunken/40 p-4 sm:px-6">
                    <pre className="overflow-x-auto font-mono text-[12.5px] leading-[1.65] text-ink">
                      <code>{l.code}</code>
                    </pre>
                    {SOURCE_URL && (
                      <a href={`${SOURCE_URL}/blob/${d.commit}/${l.file}`} target="_blank" rel="noopener noreferrer" className={`mt-3 inline-flex min-h-11 items-center text-sm ${linkCls}`}>
                        Tot fișierul, pe GitHub
                      </a>
                    )}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <section aria-labelledby="proba" className="border-t border-line">
        <Container className="py-10 sm:py-14">
          <SectionTitle
            id="proba"
            lead={`Programul care caută trimiteri rupte greșește uneori. Pe ${dateLong(d.sample.drawn_on)} am tras la întâmplare ${read} de semnalări, iar un model AI (${d.sample.judged_by}) le-a citit una câte una, cu legea alături. „Confirmat” înseamnă că trimiterea se folosește și azi, iar textul la care duce chiar lipsește sau e abrogat.`}
          >
            Proba la întâmplare
          </SectionTitle>
          <div className="mt-8 grid gap-x-14 gap-y-10 md:grid-cols-2">
            <SampleTable caption="În legile în vigoare" rows={d.sample.laws} label={LAW_CHECK} />
            <SampleTable caption="În proiectele din Parlament" rows={d.sample.bills} label={BILL_CHECK_LABEL} />
          </div>
          {SOURCE_URL && (
            <p className="mt-6 text-[15px] leading-6 text-body">
              <a href={`${SOURCE_URL}/blob/main/scripts/trimiteri/audits/esantion.json`} target="_blank" rel="noopener noreferrer" className={linkCls}>
                Verdictul fiecărei semnalări, cu motivul
              </a>
            </p>
          )}
        </Container>
      </section>
    </>
  );
}
