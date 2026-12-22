import type { Metadata } from 'next';
import Link from '@/components/site/Link';
import { Container, linkCls } from '@/components/ui';
import { Bar, BarRow, PAINT, SectionTitle, nr } from '@/components/uitate/parts';
import TrimiteriExplorer from '@/components/trimiteri/TrimiteriExplorer';
import TrimiteriGraph from '@/components/trimiteri/TrimiteriGraph';
import {
  BillFindingCard,
  BrokenFindingCard,
  ConflictCard,
  SelfReferenceCard,
} from '@/components/trimiteri/FindingCards';
import { countWord } from '@/lib/format';
import { SOURCE_URL } from '@/lib/site';
import { BILL_CHECK_LABEL, OVERTAKEN_LABEL, dateLong, getTrimiteriData, type VerifiedConflictRow } from '@/lib/trimiteri';

const DESCRIPTION =
  'Legi în vigoare și proiecte din Parlament care trimit la articole abrogate sau care nu există. Fiecare caz publicat e verificat, cu textul exact și linkul spre lege sau spre PDF-ul oficial.';

export const metadata: Metadata = {
  alternates: { canonical: '/trimiteri' },
  title: 'Legi care trimit la articole care nu mai există',
  description: DESCRIPTION,
  openGraph: { title: 'Legi care trimit la articole care nu mai există · destrajă.ro', description: DESCRIPTION },
};

const section = 'py-12 sm:py-16';
const sunkenBand = 'border-y border-line bg-sunken/60';
const jump =
  'inline-flex min-h-11 items-center rounded-lg border border-line-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:border-muted hover:bg-sunken';

/** Tipurile de trimiteri rupte, spuse simplu (cheile din data/trimiteri.json → breakdown). */
const BREAKDOWN_LABEL: Record<string, string> = {
  repealed_act: 'Trimit la o lege abrogată',
  repealed_unit: 'Trimit la o prevedere abrogată din altă lege',
  internal_repealed_unit: 'Trimit la o prevedere abrogată din aceeași lege',
  missing_unit: 'Trimit la o prevedere care nu există',
  stale_redirected: 'Trimit la o lege înlocuită, dar legea nouă le acoperă',
};

const countRo = (n: number, one: string, many: string) => countWord(n, one, many).replace(/^\d+/, (d) => nr(Number(d)));
const pctRo = (v: number) => `${Math.round(v * 100)}%`;
const sampleRo = (s: string) => s.replace(/^(\d+)\/(\d+)$/, '$1 din $2');

/** Câteva conflicte de tipuri diferite pentru vitrină (id-urile se renumerotează la fiecare rulare, tipurile nu). */
function pickConflicts(all: VerifiedConflictRow[]): VerifiedConflictRow[] {
  const take = (kind: VerifiedConflictRow['conflict_kind'], n: number, pred: (c: VerifiedConflictRow) => boolean = () => true) =>
    all.filter((c) => c.conflict_kind === kind && pred(c)).slice(0, n);
  return [
    ...take('concurrent_insert_collision', 3, (c) => c.divergent_texts),
    ...take('concurrent_repeal_vs_modify', 1),
    ...take('concurrent_unit_modification', 2),
  ];
}

export default async function TrimiteriPage() {
  const data = await getTrimiteriData();
  if (!data) {
    return (
      <Container className="py-16">
        <p className="text-sm text-muted">Datele pentru această pagină nu au fost generate încă.</p>
      </Container>
    );
  }

  const { kpis, breakdown, sample, featured, verified_rows, meta } = data;
  const ag = kpis.active_group;
  const unknown = kpis.unknown_not_repealed;
  const missing = ag.noisy_internal_missing;
  const breakMax = Math.max(...breakdown.map((b) => b.count), 1);
  const totalSec = Math.round((meta.scan_runtime_ms + meta.bill_lint_runtime_ms + meta.cycles_runtime_ms) / 1000);
  const totalMin = Math.max(1, Math.round(totalSec / 60));
  const verifiedConflicts = verified_rows.conflicts ?? [];
  const overtakenCount = kpis.bills.verified_overtaken;
  // Cazurile publicate, pe tipuri; cele depășite de o lege nouă au tipul lor, oricare ar fi verificarea care le-a găsit.
  const billKinds = Object.entries(
    verified_rows.bills.reduce<Record<string, number>>((acc, r) => {
      const label = r.dp ? OVERTAKEN_LABEL : BILL_CHECK_LABEL[r.ch];
      return { ...acc, [label]: (acc[label] ?? 0) + 1 };
    }, {}),
  ).sort((a, b) => b[1] - a[1]);
  const totalVerifiedPublic =
    verified_rows.broken.length + verified_rows.bills.length + verifiedConflicts.length + verified_rows.cycles.length;

  // Vitrina folosește aceleași rânduri ca lista (același id în același fișier de date).
  const brokenById = new Map(verified_rows.broken.map((r) => [r.id, r]));
  const billById = new Map(verified_rows.bills.map((r) => [r.id, r]));
  const showcaseBroken = featured.broken.flatMap((f) => brokenById.get(f.id) ?? []);
  const showcaseBills = featured.bills.flatMap((f) => billById.get(f.id) ?? []);
  const showcaseConflicts = pickConflicts(verifiedConflicts);
  const heroExample = showcaseBroken.find((r) => r.ss === 'cod-amenajarii-2026') ?? showcaseBroken[0];
  const shownBroken = showcaseBroken.filter((r) => r !== heroExample);
  // Grila are două coloane: cu un număr impar de exemple, mai adăugăm unul verificat, ușor de urmărit (alin. care lipsește).
  if (shownBroken.length % 2 === 1) {
    const extra =
      verified_rows.broken.find((r) => r.ss === 'lege-236-2018' && r.ch === 'missing_unit' && !showcaseBroken.includes(r)) ??
      verified_rows.broken.find((r) => r.ch === 'missing_unit' && r.cl !== 'r' && !showcaseBroken.includes(r));
    if (extra) shownBroken.push(extra);
  }

  return (
    <>
      {/* ─── Deschiderea: ce e o trimitere ruptă, cât am găsit și un exemplu cu dovada ─── */}
      <section aria-labelledby="trimiteri-title" className="border-b border-line">
        <Container className="pt-10 pb-12 sm:pt-14 sm:pb-16">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-14">
            <div>
              <h1
                id="trimiteri-title"
                className="font-display text-[clamp(2.2rem,5vw,3.6rem)] font-normal leading-[1.04] tracking-[-0.03em] text-ink [text-wrap:balance]"
              >
                Legi care trimit la articole care nu mai există
              </h1>
              <p className="mt-5 max-w-[34ch] font-display text-[clamp(1.2rem,2.2vw,1.6rem)] font-normal leading-[1.3] tracking-[-0.01em] sm:max-w-[40ch]">
                <span className="text-muted">
                  O lege spune „potrivit art. 7 din Legea X”, dar art. 7 a fost abrogat sau n-a existat niciodată.{' '}
                </span>
                <span className="text-ink">
                  Am verificat {nr(totalVerifiedPublic)} de cazuri: în legi în vigoare și în proiecte aflate acum în
                  Parlament.
                </span>
              </p>
              <p className="mt-5 max-w-[60ch] text-[15px] leading-7 text-body">
                O trimitere ruptă face o regulă greu de aplicat: cine o citește nu mai știe ce se cere. Fiecare caz de aici
                are textul exact și linkul spre lege sau spre PDF-ul oficial, ca să îl poți verifica și tu.
              </p>
              <p className="mt-3 max-w-[60ch] text-[14px] leading-6 text-muted">
                Un program le caută în toate legile și proiectele. A semnalat automat {nr(ag.broken_high_precision)} de cazuri
                în legi, ordonanțe și hotărâri și {nr(kpis.bills.findings_total)} în proiecte, cele mai multe încă
                neverificate. Dintre cele trase la întâmplare s-au confirmat {pctRo(ag.precision)} la legi și{' '}
                {pctRo(kpis.bills.precision)} la proiecte, așa că publicăm doar ce am verificat.
              </p>
              <nav aria-label="Pe această pagină" className="mt-6 flex flex-wrap gap-2">
                <a href="#cum" className={jump}>
                  Cum am lucrat
                </a>
                <a href="#proiecte" className={jump}>
                  Greșeli în proiecte
                </a>
                <a href="#toate" className={jump}>
                  Toate cele {nr(totalVerifiedPublic)} de cazuri
                </a>
              </nav>
            </div>

            {heroExample && (
              <div className="min-w-0 self-start">
                <p className="mb-2 text-sm font-semibold text-muted">Un exemplu, adoptat în august 2026</p>
                <BrokenFindingCard r={heroExample} framed />
              </div>
            )}
          </div>
        </Container>
      </section>

      {/* ─── Cum am lucrat: patru pași, cât de des greșește programul și ce nu facem ─── */}
      <section aria-labelledby="cum" className={sunkenBand}>
        <Container className={section}>
          <span id="metodologie" className="block scroll-mt-24" aria-hidden />
          <SectionTitle id="cum">Cum am lucrat</SectionTitle>
          <ol className="mt-8 grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                t: 'Am luat legile în forma de azi',
                d: `Din arhiva Monitorului Oficial de pe destraja.ro/acte am luat cele ${nr(ag.acts_total)} de legi, coduri, ordonanțe și hotărâri în vigoare care au textul la zi, articol cu articol.`,
              },
              {
                t: 'Am găsit fiecare trimitere',
                d: `Un program, nu un model AI, a citit fiecare frază de tipul „potrivit art. 7 alin. (6) din OUG nr. 93/2012” și a verificat dacă acel text există azi și e în vigoare. Durează cam ${totalMin} minute. Legile le recitește când arhiva primește texte noi, proiectele în fiecare zi.`,
              },
              {
                t: 'Am citit proiectele din Parlament',
                d: `Pentru cele ${nr(kpis.bills.pending_linted)} de proiecte aflate în dezbatere am luat textul din PDF-ul oficial și am verificat ce vor să schimbe: dacă articolul mai există, dacă un număr nou e deja ocupat, dacă alt proiect schimbă același text.`,
              },
              {
                t: 'Am verificat fiecare caz publicat',
                d: 'Un model AI a verificat fiecare caz: la proiecte pe paginile din PDF-ul oficial, la legi pe textul din arhivă. Cazurile noi din proiecte le verifică în fiecare zi. Când arhiva noastră pare să aibă textul legii incomplet, cazul așteaptă să-l verifice un om. Publicăm doar ce a trecut verificarea, cu linkul spre sursă.',
              },
            ].map((s, i) => (
              <li key={s.t} className="border-t border-line-strong pt-4">
                <p className="text-sm font-semibold tabular-nums text-muted">Pasul {i + 1}</p>
                <h3 className="mt-1 text-[1.05rem] font-semibold leading-snug text-ink">{s.t}</h3>
                <p className="mt-2 text-[14.5px] leading-6 text-body">{s.d}</p>
              </li>
            ))}
          </ol>

          <div className="mt-10 grid gap-8 lg:grid-cols-2">
            <div>
              <h3 className="text-[1.05rem] font-semibold text-ink">Cât de des greșește programul</h3>
              <p className="mt-2 max-w-[62ch] text-[14.5px] leading-6 text-body">
                Pe {dateLong(sample.drawn_on)} am tras la întâmplare {ag.sample_n} de semnalări din legi și{' '}
                {kpis.bills.sample_n} din proiecte, iar un model AI ({sample.judged_by}) le-a citit pe rând, cu textul legii
                alături. S-au confirmat cam {pctRo(ag.precision)} la legi și {pctRo(kpis.bills.precision)} la proiecte (aici
                intră și proiectele depășite de o lege nouă).
                Celelalte erau, de exemplu, reguli de trecere care și-au făcut deja efectul, trimiteri vechi făcute
                intenționat sau goluri în textul din arhivă. Semnalările neverificate nu le publicăm.
              </p>
            </div>
            <div>
              <h3 className="text-[1.05rem] font-semibold text-ink">Ce nu facem</h3>
              <p className="mt-2 max-w-[62ch] text-[14.5px] leading-6 text-body">
                Nu spunem dacă o lege e bună sau rea și nu interpretăm formulări ca „termen rezonabil”. Verificăm doar
                lucruri care se pot număra: dacă textul la care se trimite există și e în vigoare, dacă un număr nou e
                liber și dacă două proiecte schimbă același text.
              </p>
            </div>
          </div>
        </Container>
      </section>

      {/* ─── Legile în vigoare: tipurile, câte sunt și exemplele verificate ─── */}
      <section aria-labelledby="legi" className="border-b border-line">
        <Container className={section}>
          <span id="rupte" className="block scroll-mt-24" aria-hidden />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end">
            <SectionTitle
              id="legi"
              lead={`Semnalările automate din cele ${nr(ag.acts_total)} de acte în vigoare, pe tipuri, cele mai multe încă neverificate. În dreapta, câte s-au confirmat din cele trase la întâmplare. Exemplele de mai jos sunt toate verificate.`}
            >
              Ce am găsit în legile în vigoare
            </SectionTitle>
            <ul className="space-y-3">
              {breakdown.map((b) => (
                <BarRow
                  key={b.key}
                  label={BREAKDOWN_LABEL[b.key]}
                  value={nr(b.count)}
                  note={b.sample ? `${sampleRo(b.sample)} confirmate` : undefined}
                >
                  <Bar
                    label={`${BREAKDOWN_LABEL[b.key]}: ${nr(b.count)}`}
                    parts={[{ value: b.count, paint: b.key === 'stale_redirected' ? PAINT.incheiat : PAINT.nemiscat }]}
                    scale={breakMax}
                    h={8}
                  />
                </BarRow>
              ))}
            </ul>
          </div>
          <p className="mt-4 max-w-[68ch] text-sm leading-6 text-muted">
            Ultimul rând nu intră în cele {nr(ag.broken_high_precision)}: multe legi noi spun că „trimiterile la Legea nr. X
            se consideră făcute la prezenta lege”, așa că trimiterea veche încă funcționează.
          </p>

          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {shownBroken.map((r) => (
              <BrokenFindingCard key={r.id} r={r} framed />
            ))}
          </div>

          {verified_rows.cycles.length > 0 && (
            <>
              <h3 id="autoreferinte" className="mt-14 scroll-mt-24 font-display text-[1.4rem] font-normal leading-tight text-ink sm:text-[1.6rem]">
                Articole care trimit la ele însele
              </h3>
              <p className="mt-2 max-w-[68ch] text-[14.5px] leading-6 text-body">
                Două articole își citează propriul număr în loc de cel vecin. Le-am verificat în textul original din
                Monitorul Oficial: greșeala e acolo de la publicare.
              </p>
              <div className="mt-6 grid gap-5 md:grid-cols-2">
                {verified_rows.cycles.map((r) => (
                  <SelfReferenceCard key={r.id} r={r} framed />
                ))}
              </div>
            </>
          )}
        </Container>
      </section>

      {/* ─── Proiectele din Parlament: greșeli în text și proiecte care schimbă același text ─── */}
      <section aria-labelledby="proiecte" className={sunkenBand}>
        <Container className={section}>
          <SectionTitle
            id="proiecte"
            lead={`Proiectele de mai jos sunt încă în dezbatere. O trimitere greșită se poate corecta la comisie, înainte de vot; după vot, rămâne în lege. Fiecare caz are linkul spre PDF-ul oficial, deschis la pagina respectivă. ${nr(overtakenCount)} de cazuri nu sunt greșeli ale autorilor: legea s-a schimbat după ce proiectul a fost depus.`}
          >
            Proiecte de corectat, aflate acum în Parlament
          </SectionTitle>
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-1 text-sm text-body">
            {billKinds.map(([label, n]) => (
              <li key={label}>
                <strong className="font-semibold tabular-nums text-ink">{nr(n)}</strong> {label.toLowerCase()}
              </li>
            ))}
          </ul>
          <div className="mt-8 grid gap-5 md:grid-cols-2">
            {showcaseBills.map((r) => (
              <BillFindingCard key={r.id} r={r} framed />
            ))}
          </div>

          {showcaseConflicts.length > 0 && (
            <>
              <h3 id="conflicte" className="mt-14 scroll-mt-24 font-display text-[1.4rem] font-normal leading-tight text-ink sm:text-[1.6rem]">
                Proiecte care schimbă același text
              </h3>
              <p className="mt-2 max-w-[68ch] text-[14.5px] leading-6 text-body">
                Am găsit {nr(verifiedConflicts.length)} de cazuri în care două sau mai multe proiecte schimbă aceeași
                prevedere. Dacă trec amândouă, legea poate ajunge cu două alineate cu același număr sau unul îl înlocuiește
                pe celălalt. Comisiile le pot discuta împreună.
              </p>
              <div className="mt-6 grid gap-5 md:grid-cols-2">
                {showcaseConflicts.map((c) => (
                  <ConflictCard key={c.id} c={c} framed />
                ))}
              </div>
            </>
          )}
        </Container>
      </section>

      {/* ─── Lista completă a cazurilor verificate ─── */}
      <section aria-labelledby="toate" className="border-b border-line">
        <Container className={section}>
          {/* Adresa veche a listei (linkuri distribuite înainte de 9 decembrie 2026). */}
          <span id="verificate" className="block scroll-mt-24" aria-hidden />
          <SectionTitle
            id="toate"
            lead="Toate cazurile verificate, cu căutare după lege, articol sau numărul proiectului. Semnalările automate pe care nu le-am verificat nu apar aici."
          >
            Toate cele {nr(totalVerifiedPublic)} de cazuri
          </SectionTitle>
          <div className="mt-6">
            <TrimiteriExplorer
              verifiedBroken={verified_rows.broken}
              verifiedBills={verified_rows.bills}
              verifiedConflicts={verifiedConflicts}
              verifiedCycles={verified_rows.cycles}
            />
          </div>
        </Container>
      </section>

      {/* ─── Pentru specialiști: harta proiectelor și ce intră în cifre ─── */}
      <section aria-labelledby="detalii" className={sunkenBand}>
        <Container className={section}>
          <SectionTitle
            id="detalii"
            lead="Pentru juriști, jurnaliști și programatori: harta proiectelor care se suprapun și ce intră în cifrele de mai sus."
          >
            Detalii
          </SectionTitle>

          {verifiedConflicts.length > 0 && (
            <div className="mt-8">
              <h3 id="graf" className="scroll-mt-24 text-[1.05rem] font-semibold text-ink">Harta proiectelor care schimbă același text</h3>
              <div className="mt-4">
                <TrimiteriGraph conflicts={verifiedConflicts} brokenRows={verified_rows.broken} />
              </div>
            </div>
          )}

          {/* Adresa veche a secțiunii despre XML și Lean, scoasă pe 22 decembrie 2026. */}
          <span id="formal" className="block scroll-mt-24" aria-hidden />
          <h3 className="mt-12 text-[1.05rem] font-semibold text-ink">Cum am numărat</h3>
          <p className="mt-2 max-w-[68ch] text-[14.5px] leading-6 text-body">
            La legi, cifrele de mai sus sunt doar din cele {countRo(ag.acts_total, 'act', 'acte')} despre care știm că sunt în
            vigoare. Am lăsat deoparte alte {countRo(unknown.acts_total, 'act', 'acte')} la care arhiva noastră nu spune asta:
            pe 10 decembrie 2026 s-au confirmat doar {unknown.sample_tp} din cele {unknown.sample_n} de semnalări verificate
            acolo. Nu am numărat nici {countRo(missing.count, 'trimitere', 'trimiteri')} la prevederi care par să lipsească din
            aceeași lege: s-au confirmat {missing.sample_tp} din {missing.sample_n}. Verdictul și motivul fiecărei semnalări
            trase la întâmplare sunt publice, în{' '}
            <a
              href={`${SOURCE_URL}/blob/main/scripts/trimiteri/audits/esantion.json`}
              target="_blank"
              rel="noopener noreferrer"
              className={linkCls}
            >
              fișierul cu verificarea
            </a>
            . De unde luăm textele și cum folosim modelele AI scrie în{' '}
            <Link href="/metodologie" className={linkCls}>
              metodologie
            </Link>
            .
          </p>
        </Container>
      </section>
    </>
  );
}
