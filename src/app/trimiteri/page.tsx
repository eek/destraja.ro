import type { Metadata } from 'next';
import { Container, panel } from '@/components/ui';
import { Bar, BarRow, More, PAINT, SectionTitle, nr } from '@/components/uitate/parts';
import TrimiteriExplorer from '@/components/trimiteri/TrimiteriExplorer';
import TrimiteriGraph from '@/components/trimiteri/TrimiteriGraph';
import {
  BillFindingCard,
  BrokenFindingCard,
  ConflictCard,
  SelfReferenceCard,
} from '@/components/trimiteri/FindingCards';
import { BILL_CHECK_LABEL, getTrimiteriData, type VerifiedConflictRow } from '@/lib/trimiteri';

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

const AUDIT_BUCKET_LABEL: Record<string, string> = {
  'repealed_act:broken': 'Lege abrogată (fără clauză de înlocuire)',
  'repealed_act:stale_redirected': 'Lege abrogată, acoperită de o clauză de înlocuire',
  'repealed_unit:broken': 'Prevedere abrogată din altă lege',
  'missing_unit:broken': 'Prevedere care nu există, din altă lege',
  'internal_repealed_unit:broken': 'Prevedere abrogată din aceeași lege',
  'internal_missing_unit:broken': 'Prevedere care nu există, din aceeași lege (nepublicat)',
};

/** Tipurile de trimiteri rupte, spuse simplu (cheile din data/trimiteri.json → breakdown). */
const BREAKDOWN_LABEL: Record<string, string> = {
  repealed_act: 'Trimit la o lege abrogată',
  repealed_unit: 'Trimit la o prevedere abrogată din altă lege',
  internal_repealed_unit: 'Trimit la o prevedere abrogată din aceeași lege',
  missing_unit: 'Trimit la o prevedere care nu există',
  stale_redirected: 'Trimit la o lege înlocuită, dar legea nouă le acoperă',
};

const pctRo = (v: number) => `${(v * 100).toFixed(1).replace('.', ',')}%`;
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

  const { kpis, breakdown, audit_rows, bill_audit_rows, featured, verified_rows, formal_pipeline, meta } = data;
  const ag = kpis.active_group;
  const breakMax = Math.max(...breakdown.map((b) => b.count), 1);
  const totalSec = Math.round((meta.scan_runtime_ms + meta.bill_lint_runtime_ms + meta.cycles_runtime_ms) / 1000);
  const totalMin = Math.max(1, Math.round(totalSec / 60));
  const verifiedConflicts = verified_rows.conflicts ?? [];
  const redirectedCount = breakdown.find((b) => b.key === 'stale_redirected')?.count ?? 0;
  const policyCount = verifiedConflicts.filter((c) => c.conflict_kind === 'concurrent_unit_modification' && c.divergent_texts).length;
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
                  Am găsit {nr(ag.broken_high_precision)} de astfel de trimiteri în {nr(ag.broken_distinct_acts)} de legi
                  în vigoare și {nr(kpis.bills.findings_total)} de greșeli în {nr(kpis.bills.distinct_bills)} de
                  proiecte aflate acum în Parlament.
                </span>
              </p>
              <p className="mt-5 max-w-[60ch] text-[15px] leading-7 text-body">
                O trimitere ruptă face o regulă greu de aplicat: cine o citește nu mai știe ce se cere. Le-am căutat
                automat, iar programul mai greșește, așa că publicăm unul câte unul doar cele{' '}
                <strong className="font-semibold text-ink">{nr(totalVerifiedPublic)} de cazuri verificate</strong>, fiecare
                cu textul exact și linkul spre lege sau spre PDF-ul oficial, ca să le poți verifica și tu.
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
                d: `Un program, nu un model AI, a citit fiecare frază de tipul „potrivit art. 7 alin. (6) din OUG nr. 93/2012” și a verificat dacă acel text există azi și e în vigoare. Durează cam ${totalMin} minute și se reface la fiecare actualizare a site-ului.`,
              },
              {
                t: 'Am citit proiectele din Parlament',
                d: `Pentru cele ${nr(kpis.bills.pending_linted)} de proiecte aflate în dezbatere am luat textul din PDF-ul oficial și am verificat ce vor să schimbe: dacă articolul mai există, dacă un număr nou e deja ocupat, dacă alt proiect schimbă același text.`,
              },
              {
                t: 'Am verificat fiecare caz publicat',
                d: 'Un model AI (Gemini) a verificat fiecare caz cu textul legii și PDF-ul oficial în față, iar cazurile noi din proiecte le verifică în fiecare zi. Când arhiva noastră pare să aibă textul legii incomplet, cazul așteaptă să-l verifice un om. Publicăm doar ce a trecut verificarea, cu linkul spre sursă.',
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
                Am tras la întâmplare {ag.audit_sample_n} de semnalări din legi și {kpis.bills.audit_sample_n} din proiecte
                și le-am verificat pe rând. S-au confirmat {pctRo(ag.audit_precision_weighted)} la legi și{' '}
                {pctRo(kpis.bills.audit_precision_weighted)} la proiecte. Celelalte veneau, de exemplu, din goluri în forma
                la zi a unei legi sau din trimiteri vechi făcute intenționat. Semnalările neverificate nu le publicăm.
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
              lead={`Câte trimiteri rupte a găsit programul în cele ${nr(ag.acts_total)} de acte în vigoare, pe tipuri, și cât s-a confirmat din fiecare tip la verificarea la întâmplare.`}
            >
              Ce am găsit în legile în vigoare
            </SectionTitle>
            <ul className="space-y-3">
              {breakdown.map((b) => (
                <BarRow
                  key={b.key}
                  label={BREAKDOWN_LABEL[b.key] ?? b.label}
                  value={nr(b.count)}
                  note={b.sample ? `${sampleRo(b.sample)} confirmate` : undefined}
                >
                  <Bar
                    label={`${BREAKDOWN_LABEL[b.key] ?? b.label}: ${nr(b.count)}`}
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
            lead={`Proiectele de mai jos sunt încă în dezbatere. O trimitere greșită se poate corecta la comisie, înainte de vot; după vot, rămâne în lege. Fiecare caz are linkul spre PDF-ul oficial, deschis la pagina cu greșeala.`}
          >
            Greșeli în proiectele aflate acum în Parlament
          </SectionTitle>
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-1 text-sm text-body">
            {Object.entries(kpis.bills.by_check)
              .sort((a, b) => b[1] - a[1])
              .map(([k, n]) => (
                <li key={k}>
                  <strong className="font-semibold tabular-nums text-ink">{nr(n)}</strong>{' '}
                  {(BILL_CHECK_LABEL as Record<string, string>)[k]?.toLowerCase() ?? k}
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

      {/* ─── Pentru specialiști: harta proiectelor, cele două verificări la întâmplare, datele formale ─── */}
      <section aria-labelledby="detalii" className={sunkenBand}>
        <Container className={section}>
          <SectionTitle
            id="detalii"
            lead="Pentru juriști, jurnaliști și programatori: harta proiectelor care se suprapun, tabelele celor două verificări la întâmplare și felul în care transformăm legile în date verificabile."
          >
            Detalii
          </SectionTitle>

          {verifiedConflicts.length > 0 && (
            <div className="mt-8">
              <h3 id="graf" className="scroll-mt-24 text-[1.05rem] font-semibold text-ink">Harta proiectelor care schimbă același text</h3>
              <div className="mt-4">
                <TrimiteriGraph
                  conflicts={verifiedConflicts}
                  brokenRows={verified_rows.broken}
                  inspectorCases={formal_pipeline?.inspector_cases ?? []}
                  leanTheoremsCount={formal_pipeline?.lean4.theorems_count ?? 89}
                />
              </div>
            </div>
          )}

          <h3 className="mt-12 text-[1.05rem] font-semibold text-ink">Cele două verificări la întâmplare</h3>
          <p className="mt-2 max-w-[68ch] text-[14.5px] leading-6 text-body">
            Un model AI (Gemini) a verificat fiecare semnalare din eșantion cu textul legii și PDF-ul oficial în față; în
            fișierele de audit din codul sursă fiecare rând dă fișierul și pagina, ca oricine să o poată reface.
          </p>
          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            {/* Tabel 1: Audit legislație (92 constatări) */}
            <div className={`${panel} overflow-hidden`}>
              <div tabIndex={0} role="region" aria-labelledby="audit-caption" className="max-h-[540px] overflow-auto">
                <table className="w-full border-separate border-spacing-0 text-left text-xs sm:text-[13px]">
                  <caption
                    id="audit-caption"
                    className="border-b border-line bg-surface px-4 py-3 text-left text-sm font-semibold text-ink"
                  >
                    1. Audit pe legislație, caz cu caz (92 constatări, seed 20261210)
                  </caption>
                  <thead className="sticky top-0 z-10 bg-sunken text-[11.5px] font-semibold text-muted">
                    <tr>
                      <th scope="col" className="border-b border-line px-4 py-2.5">
                        Grup și categorie
                      </th>
                      <th scope="col" className="border-b border-line px-3 py-2.5 text-right tabular-nums">
                        Total
                      </th>
                      <th scope="col" className="border-b border-line px-3 py-2.5 text-right tabular-nums">
                        Auditat
                      </th>
                      <th scope="col" className="border-b border-line px-4 py-2.5 text-right tabular-nums">
                        Precizie
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {audit_rows.map((r) => {
                      const isMain = r.group === 'confirmed_in_force';
                      return (
                        <tr key={`${r.group}-${r.check_class}`} className="hover:bg-sunken/30">
                          <th scope="row" className="px-4 py-2.5 font-medium text-ink">
                            <span
                              className={`mr-2 inline-block rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${
                                isMain ? 'bg-brand-soft text-ink' : 'bg-sunken text-muted'
                              }`}
                            >
                              {isMain ? 'Grup principal' : 'Fără istoric'}
                            </span>
                            {AUDIT_BUCKET_LABEL[r.check_class] ?? r.check_class}
                          </th>
                          <td className="px-3 py-2.5 text-right tabular-nums text-body">{nr(r.pool_size)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-muted">
                            {r.tp}/{r.n}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-ink">
                            {pctRo(r.precision)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tabel 2: Audit proiecte parlamentare pe PDF-uri (35 constatări / 50% din total) */}
            <div className="space-y-4">
              <div className={`${panel} overflow-hidden`}>
                <div tabIndex={0} role="region" aria-labelledby="bill-audit-caption" className="overflow-auto">
                  <table className="w-full border-separate border-spacing-0 text-left text-xs sm:text-[13px]">
                    <caption
                      id="bill-audit-caption"
                      className="border-b border-line bg-surface px-4 py-3 text-left text-sm font-semibold text-ink"
                    >
                      2. Audit pe PDF-urile proiectelor parlamentare ({kpis.bills.audit_sample_n}/
                      {kpis.bills.audit_pool ?? kpis.bills.findings_total}, 8 decembrie, seed 20261208)
                    </caption>
                    <thead className="bg-sunken text-[11.5px] font-semibold text-muted">
                      <tr>
                        <th scope="col" className="border-b border-line px-4 py-2.5">
                          Categorie verificată pe PDF
                        </th>
                        <th scope="col" className="border-b border-line px-3 py-2.5 text-right tabular-nums">
                          Total
                        </th>
                        <th scope="col" className="border-b border-line px-3 py-2.5 text-right tabular-nums">
                          PDF TP/N
                        </th>
                        <th scope="col" className="border-b border-line px-4 py-2.5 text-right tabular-nums">
                          Precizie
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {bill_audit_rows.map((r) => (
                        <tr key={r.check} className="hover:bg-sunken/30">
                          <th scope="row" className="px-4 py-2.5 font-medium text-ink">
                            {BILL_CHECK_LABEL[r.check] ?? r.check}
                          </th>
                          <td className="px-3 py-2.5 text-right tabular-nums text-body">{nr(r.pool_size)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-muted">
                            {r.tp}/{r.n}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-ink">
                            {pctRo(r.precision)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-sunken/40 font-semibold text-ink">
                        <th scope="row" className="px-4 py-2.5">
                          Total ponderat ({kpis.bills.audit_sample_tp}/{kpis.bills.audit_sample_n} neponderat · 0 erori OCR)
                        </th>
                        <td className="px-3 py-2.5 text-right tabular-nums">{nr(kpis.bills.audit_pool ?? kpis.bills.findings_total)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">~{Math.round(kpis.bills.audit_estimated_tp)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">
                          {pctRo(kpis.bills.audit_precision_weighted)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="border-t border-line bg-surface px-4 py-2.5 text-xs leading-5 text-muted">
                  Cele 7 fals-pozitive din eșantionul de 35 provin din: 4 goluri sau trunchieri în consolidarea
                  portalului (inclusiv o republicare lipsă din 2008), 2 trimiteri retrospective legitime (contracte
                  anterioare și zonele Decretului-lege nr. 115/1938) și 1 renumerotare explicită la punctul următor din
                  același proiect. Nicio eroare nu a provenit din OCR.
                </p>
              </div>

              <div className={`${panel} p-5`}>
                <h3 className="text-[15px] font-semibold text-ink">Regula de stare a actelor și grupul separat</h3>
                <p className="mt-2 text-[13.5px] leading-6 text-body">
                  Grupul principal reunește <strong className="font-semibold text-ink">{nr(ag.acts_total)}</strong> de
                  acte neabrogate cu marcajul intern <code className="rounded bg-sunken px-1 py-0.5 text-xs">in_vigoare</code>{' '}
                  ({nr(ag.status_source.portal_form)} din forme ale portalului și {nr(ag.status_source.amendments)}{' '}
                  deduse din modificări recente). Pe <code className="rounded bg-sunken px-1 py-0.5 text-xs">/acte</code>,
                  destraja.ro nu afișează eticheta „în vigoare” (starea apare doar pentru acte abrogate, suspendate,
                  respinse, încorporate, ratificate sau expirate, iar API-ul returnează{' '}
                  <code className="rounded bg-sunken px-1 py-0.5 text-xs">necunoscut</code> pentru restul).
                </p>
                <p className="mt-2 text-[13.5px] leading-6 text-body">
                  Separat am scanat toate celelalte{' '}
                  <strong className="font-semibold text-ink">{nr(kpis.unknown_not_repealed.acts_total)}</strong> de
                  acte fără istoric de consolidare și fără abrogare totală cunoscută — inclusiv{' '}
                  {nr(kpis.cod_inventory.unknown_not_repealed)} de coduri din cele {nr(kpis.cod_inventory.total)} din
                  baza de date ({kpis.cod_inventory.active_index} în grupul principal, {kpis.cod_inventory.repealed}{' '}
                  abrogate). Acest grup produce {nr(kpis.unknown_not_repealed.findings_total)} de semnalări brute, dar
                  cu o precizie de numai{' '}
                  <strong className="font-semibold text-ink">
                    50,0% ({kpis.unknown_not_repealed.audit_sample_tp}/{kpis.unknown_not_repealed.audit_sample_n})
                  </strong>{' '}
                  — motiv pentru care nu intră în cifrele de titlu.
                </p>
                <More summary="Ce am exclus deliberat" className="mt-3">
                  Am exclus clauzele de abrogare, modificările în ghilimele, preambulurile, actele europene, deciziile
                  CCR și actele marcate suspect-abrogate (ex. Legea nr. 94/1992). Cele{' '}
                  {nr(ag.noisy_internal_missing)} de potriviri de tip{' '}
                  <code className="rounded bg-sunken px-1 py-0.5 text-[11px]">internal_missing_unit</code> (precizie
                  33,3%), definițiile lexicale uzuale și testul de numerotare duplicată sunt excluse din cifrele de
                  titlu.
                </More>
              </div>
            </div>
          </div>

          {formal_pipeline && (
            <>
              <h3 id="formal" className="mt-12 scroll-mt-24 text-[1.05rem] font-semibold text-ink">Legile ca date: Akoma Ntoso și Lean 4</h3>
              <p className="mt-2 max-w-[68ch] text-[14.5px] leading-6 text-body">
                Transformăm actele și proiectele, fără AI, în XML după standardul internațional Akoma Ntoso 3.0, apoi
                generăm din XML fapte și reguli pentru Lean 4, un program care verifică pas cu pas că o concluzie decurge din
                faptele și regulile date. Lean nu verifică dacă faptele au fost extrase corect din text și nici dacă un model
                scris de noi redă fidel legea.
              </p>
              <div className="mt-6 grid gap-4 md:grid-cols-3">
                <div className={`${panel} p-5`}>
                  <h3 className="text-sm font-semibold text-ink">Diagnostic structural al corpusului</h3>
                  <p className="mt-2 font-display text-2xl tabular-nums text-ink">
                    {nr(formal_pipeline.corpus_health.audited_articles)} articole
                  </p>
                  <p className="mt-2 text-[13.5px] leading-5 text-body">
                    Auditate structural în {nr(formal_pipeline.corpus_health.audited_acts)} acte. Din cele{' '}
                    {nr(formal_pipeline.corpus_health.necunoscut_core_total)} de acte-nucleu cu stare{' '}
                    <code className="rounded bg-sunken px-1 py-0.5 text-[11px]">necunoscut</code>,{' '}
                    {nr(formal_pipeline.corpus_health.likely_one_off_hg)} sunt HG-uri punctuale fără modificări,{' '}
                    {nr(formal_pipeline.corpus_health.cod_necunoscut)} sunt coduri și{' '}
                    {nr(formal_pipeline.corpus_health.stale_republications)} au republicări învechite.
                  </p>
                </div>
  
                <div className={`${panel} p-5`}>
                  <h3 className="text-sm font-semibold text-ink">Export complet OASIS Akoma Ntoso 3.0 XML</h3>
                  <p className="mt-2 font-display text-2xl tabular-nums text-ink">
                    {nr(formal_pipeline.akn_xml.whole_corpus_valid ?? formal_pipeline.akn_xml.validated_ok)}/
                    {nr(formal_pipeline.akn_xml.whole_corpus_acts ?? formal_pipeline.akn_xml.exported_acts)} acte valide
                  </p>
                  <p className="mt-2 text-[13.5px] leading-5 text-body">
                    Întregul corpus activ ({nr(formal_pipeline.akn_xml.whole_corpus_articles ?? formal_pipeline.akn_xml.total_articles_xml)} articole) serializat determinist în XML standard (0 erori), extrăgând{' '}
                    {nr(formal_pipeline.akn_xml.whole_corpus_sanctions ?? 0)} amenzi,{' '}
                    {nr(formal_pipeline.akn_xml.whole_corpus_criminal_penalties ?? 0)} pedepse cu închisoarea,{' '}
                    {nr(formal_pipeline.akn_xml.whole_corpus_deadlines ?? 0)} termene și{' '}
                    {nr(formal_pipeline.akn_xml.whole_corpus_mandates ?? 0)} mandate de norme metodologice.
                  </p>
                </div>
  
                <div className={`${panel} p-5`}>
                  <h3 className="text-sm font-semibold text-ink">Verificare formală în Lean 4</h3>
                  <p className="mt-2 font-display text-2xl tabular-nums text-ink">
                    {formal_pipeline.lean4.theorems_count} teoreme · {formal_pipeline.lean4.sorry_count} sorry
                  </p>
                  <p className="mt-2 text-[13.5px] leading-5 text-body">
                    Compilat fără avertismente cu{' '}
                    <code className="rounded bg-sunken px-1 py-0.5 text-[11px]">{formal_pipeline.lean4.toolchain}</code>:{' '}
                    <strong className="font-semibold text-ink">
                      {formal_pipeline.lean4.mechanical_theorems_count ?? 52} verificări mecanice
                    </strong>
                    , pe fapte extrase automat din XML, și{' '}
                    <strong className="font-semibold text-ink">
                      {formal_pipeline.lean4.model_theorems_count ?? 37} teoreme pe modele scrise de noi
                    </strong>{' '}
                    pentru câteva reguli numerice și de procedură.
                  </p>
                </div>
              </div>
  
              {/* Ce verifică Lean și ce nu: răspunsul la cele trei obiecții obișnuite ale juriștilor */}
              <div className={`${panel} mt-5 p-5`}>
                <h3 className="text-sm font-semibold text-ink">Ce verifică Lean și ce nu</h3>
                <div className="mt-3 grid gap-4 text-[13px] leading-5 text-body md:grid-cols-3">
                  <div>
                    <p className="font-semibold text-ink">1. Nu formalizăm standarde deschise</p>
                    <p className="mt-1">
                      Ambiguitatea din termeni precum „bună-credință”, „termen rezonabil” sau „interes public” este adesea
                      intenționată și aparține instanțelor. Verificăm doar lucruri care se pot număra: trimiteri la acte sau
                      prevederi abrogate, articole care trimit la ele însele, numere noi deja ocupate și intervale de amendă.
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-ink">2. Nu orice suprapunere e o greșeală</p>
                    <p className="mt-1">
                      Ținem separat trimiterile acoperite de o clauză de înlocuire ({nr(redirectedCount)}) și proiectele care
                      propun variante diferite pentru același text ({nr(policyCount)}), între care Parlamentul alege la vot,
                      de greșelile pe care nicio regulă nu le repară singură: același număr nou cu texte diferite sau o
                      amendă care trimite la un articol abrogat.
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-ink">3. Fapte extrase și modele scrise de noi</p>
                    <p className="mt-1">
                      La verificările mecanice, faptele sunt extrase automat din XML, la fel pentru toate actele; dacă
                      extragerea greșește, Lean nu are cum să vadă. La modelele scrise de noi (Codul fiscal, Constituția,
                      opțiunile opuse din proiecte), Lean garantează doar că rezultatul decurge din model, nu că modelul
                      cuprinde toate excepțiile și interpretările instanțelor.
                    </p>
                  </div>
                </div>
              </div>
  
              <div className="mt-5 grid gap-3 md:grid-cols-2">
                {formal_pipeline.lean4.highlights.map((h) => (
                  <div key={h.theorem} className={`${panel} p-4 text-xs`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <code className="min-w-0 font-mono font-semibold text-ink [overflow-wrap:anywhere]">{h.theorem}</code>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${
                            h.tier === 'mechanical'
                              ? 'bg-brand-soft text-ink'
                              : 'bg-sunken text-muted'
                          }`}
                        >
                          {h.tier === 'mechanical' ? 'Mecanic AKN' : 'Model formal'}
                        </span>
                        <span className="rounded bg-sunken px-1.5 py-0.5 font-mono text-[11px] text-muted">
                          {h.module}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1.5 text-[13px] leading-5 text-body">{h.statement}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </Container>
      </section>
    </>
  );
}
