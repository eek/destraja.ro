import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Container, linkCls, panel } from '@/components/ui';
import { Bar, BarRow, More, PAINT, SectionTitle, Stat, dateRo, dateShort, nr } from '@/components/uitate/parts';
import TrimiteriExplorer from '@/components/trimiteri/TrimiteriExplorer';
import TrimiteriGraph from '@/components/trimiteri/TrimiteriGraph';
import {
  BILL_CHECK_LABEL,
  BROKEN_CHECK_LABEL,
  CONFLICT_KIND_LABEL,
  formatUnitId,
  getTrimiteriData,
  type FeaturedCycle,
} from '@/lib/trimiteri';

const DESCRIPTION =
  'Legi în vigoare și proiecte din Parlament care trimit la articole abrogate sau inexistente: totaluri găsite automat, cu precizia măsurată, și constatări verificate caz cu caz pe text și pe PDF.';

export const metadata: Metadata = {
  alternates: { canonical: '/trimiteri' },
  title: 'Trimiteri rupte în legislație',
  description: DESCRIPTION,
  openGraph: { title: 'Trimiteri rupte în legislație · destrajă.ro', description: DESCRIPTION },
};

const section = 'py-8 sm:py-12';
const sunkenBand = 'border-y border-line bg-sunken/60';

const AUDIT_BUCKET_LABEL: Record<string, string> = {
  'repealed_act:broken': 'Act abrogat (fără redirecționare)',
  'repealed_act:stale_redirected': 'Act abrogat (cu clauză de redirecționare)',
  'repealed_unit:broken': 'Unitate externă abrogată',
  'missing_unit:broken': 'Unitate externă inexistentă',
  'internal_repealed_unit:broken': 'Unitate internă abrogată',
  'internal_missing_unit:broken': 'Unitate internă inexistentă (zgomot separat)',
};

const pctRo = (v: number) => `${(v * 100).toFixed(1).replace('.', ',')}%`;

/** Evidențiază sintagma exactă în interiorul textului legal (fără HTML crud). */
function HighlightQuote({ text, needle }: { text: string; needle: string }) {
  if (!needle) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(needle.toLowerCase());
  if (idx < 0) return <>{text}</>;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + needle.length);
  const after = text.slice(idx + needle.length);
  return (
    <>
      {before}
      <mark className="rounded bg-risk-amber-soft px-1 py-0.5 font-semibold text-ink">{match}</mark>
      {after}
    </>
  );
}

function SelfRefCard({ c }: { c: FeaturedCycle }) {
  return (
    <article className={`${panel} flex min-w-0 flex-col justify-between p-5`}>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center rounded-full bg-risk-amber-soft px-2.5 py-0.5 font-semibold text-risk-amber-text">
            {c.kind_label}
          </span>
          <span className="font-mono text-[11px] text-muted">{c.id}</span>
        </div>

        <h3 className="mt-3 font-display text-[1.25rem] font-normal leading-snug text-ink">{c.headline}</h3>

        <div className="mt-3 space-y-2.5">
          {c.nodes.map((n, i) => (
            <div key={`${n.slug}-${n.unit_id}-${i}`} className="rounded-xl border border-line bg-sunken/50 p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                <span className="font-semibold text-ink">
                  <a href={`/acte/${n.slug}`} className={linkCls}>
                    {n.cite}
                  </a>{' '}
                  <span className="font-normal text-muted">· {formatUnitId(n.unit_id)}</span>
                </span>
              </div>
              <p className="mt-1.5 text-[13.5px] leading-5 text-body">
                „<HighlightQuote text={n.text} needle={c.highlight} />”
              </p>
              {n.akn && <p className="mt-1.5 truncate font-mono text-[11px] text-muted">{n.akn}</p>}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3 space-y-1 border-t border-line pt-3 text-[13px] leading-5">
        <p className="text-body">{c.note}</p>
        <p className="text-xs text-muted">{c.mo_verification}</p>
      </div>
    </article>
  );
}

export default async function TrimiteriPage() {
  const data = await getTrimiteriData();
  if (!data) {
    return (
      <Container className="py-16">
        <p className="text-sm text-muted">Datele pentru /trimiteri nu au fost generate încă.</p>
      </Container>
    );
  }

  const { kpis, breakdown, audit_rows, bill_audit_rows, featured, verified_rows, formal_pipeline, meta } = data;
  const ag = kpis.active_group;
  const breakMax = Math.max(...breakdown.map((b) => b.count), 1);
  const totalSec = Math.round((meta.scan_runtime_ms + meta.bill_lint_runtime_ms + meta.cycles_runtime_ms) / 1000);
  const totalMin = (totalSec / 60).toFixed(1).replace('.', ',');
  const verifiedConflicts = verified_rows.conflicts ?? [];
  const totalVerifiedPublic =
    verified_rows.broken.length + verified_rows.bills.length + verifiedConflicts.length + verified_rows.cycles.length;

  return (
    <>
      {/* ─── Deschiderea: concluzia cu precizia măsurată, distribuția și 4 cifre cheie ─── */}
      <section aria-labelledby="trimiteri-title" className="border-b border-line">
        <Container className="pt-8 pb-8 sm:pt-12 sm:pb-12">
          <div className="grid gap-7 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:gap-14">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
                Căutare automată · verificare caz cu caz
              </p>
              <h1
                id="trimiteri-title"
                className="mt-2 font-display text-[clamp(2.2rem,5.2vw,3.8rem)] font-normal leading-[1.03] tracking-[-0.03em]"
              >
                Trimiteri rupte în legislație
              </h1>
              <p className="mt-4 font-display text-[clamp(1.25rem,2.4vw,1.8rem)] font-normal leading-[1.24] tracking-[-0.015em]">
                <span className="text-muted">
                  În {nr(ag.acts_total)} de acte neabrogate cu forme consolidate sau modificări recente, scanarea
                  semnalează{' '}
                </span>
                <span className="text-ink">
                  {nr(ag.broken_high_precision)} de trimiteri rupte (precizie {pctRo(ag.audit_precision_weighted)}) și{' '}
                  {nr(kpis.bills.findings_total)} de semnalări în {nr(kpis.bills.distinct_bills)} de proiecte din
                  Parlament (precizie {pctRo(kpis.bills.audit_precision_weighted)} pe PDF-uri).
                </span>
              </p>
              <p className="mt-3 max-w-[64ch] text-[14.5px] leading-6 text-body">
                Publicăm individual <strong className="font-semibold text-ink">doar cele {nr(totalVerifiedPublic)} de
                constatări verificate caz cu caz</strong> pe textul actelor, pe PDF-urile oficiale ale Parlamentului sau în
                Monitorul Oficial; restul semnalărilor automate rămân interne până la verificarea fiecărui caz (date{' '}
                {dateRo(meta.data_date)}, căutarea automată durează ~{totalMin} min.).{' '}
                <a href="#metodologie" className={linkCls}>
                  Metodologie și ambele audituri
                </a>
              </p>

              <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
                <a href="#graf" className="rounded-lg bg-brand px-3 py-1.5 text-on-brand hover:bg-brand-hover">
                  Harta interactivă ({nr(verifiedConflicts.length)} coliziuni)
                </a>
                <a href="#autoreferinte" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-ink hover:border-line-strong">
                  Auto-referințe (MO)
                </a>
                <a href="#proiecte" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-ink hover:border-line-strong">
                  Proiecte în Parlament ({nr(kpis.bills.verified_public_count)} PDF)
                </a>
                {formal_pipeline && (
                  <a href="#formal" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-ink hover:border-line-strong">
                    Akoma Ntoso + Lean 4 ({nr(formal_pipeline.lean4.theorems_count)} teoreme)
                  </a>
                )}
                <a href="#verificate" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-ink hover:border-line-strong">
                  Lista verificată ({nr(totalVerifiedPublic)})
                </a>
              </div>
            </div>

            <section aria-labelledby="distributie-tipuri" className={`${panel} self-start p-4 sm:p-5`}>
              <h2 id="distributie-tipuri" className="text-[15px] font-semibold text-ink">
                Totaluri automate și precizie auditată ({nr(ag.acts_total)} de acte)
              </h2>
              <ul className="mt-3 space-y-2.5">
                {breakdown.map((b) => (
                  <BarRow
                    key={b.key}
                    label={b.label}
                    value={nr(b.count)}
                    note={b.precision != null ? `${Math.round(b.precision * 100)}% audit (${b.sample})` : undefined}
                  >
                    <Bar
                      label={`${b.label}: ${nr(b.count)} semnalări`}
                      parts={[
                        {
                          value: b.count,
                          paint: b.key === 'stale_redirected' ? PAINT.incheiat : PAINT.nemiscat,
                        },
                      ]}
                      scale={breakMax}
                      h={10}
                    />
                  </BarRow>
                ))}
              </ul>
              <More summary="De ce nu spunem «confirmate în vigoare»?" className="mt-2.5">
                Cele {nr(ag.acts_total)} de acte din grupul principal au marcajul intern{' '}
                <code className="rounded bg-sunken px-1 py-0.5 text-[11px]">status = in_vigoare</code> (
                {nr(ag.status_source.portal_form)} din forme ale portalului și {nr(ag.status_source.amendments)} deduse
                din modificări recente), fără nicio abrogare totală cunoscută. Pe paginile{' '}
                <code className="rounded bg-sunken px-1 py-0.5 text-[11px]">/acte</code>, site-ul afișează starea doar
                pentru actele abrogate, suspendate, respinse, încorporate, ratificate sau expirate (pentru restul API-ul
                returnează <code className="rounded bg-sunken px-1 py-0.5 text-[11px]">necunoscut</code>).
              </More>
              <More summary="De ce separăm clauzele de redirecționare?" className="mt-1">
                Multe legi noi conțin o dispoziție de tipul „trimiterile la Legea nr. X se consideră făcute la prezenta
                lege”. Cele {nr(ag.stale_redirected)} de trimiteri acoperite de o astfel de clauză sunt păstrate strict
                separat de cele {nr(ag.broken_high_precision)} rupte efectiv.
              </More>
            </section>
          </div>

          <div className="mt-7 grid grid-cols-2 gap-x-5 gap-y-5 lg:grid-cols-4">
            <Stat value={`${nr(ag.broken_high_precision)}`}>
              semnalări de trimiteri rupte ({nr(ag.broken_distinct_acts)} acte) · precizie{' '}
              {pctRo(ag.audit_precision_weighted)} ponderat ({ag.audit_sample_tp}/{ag.audit_sample_n} audit).
            </Stat>
            <Stat value={`${nr(ag.inserted_after_break)}`}>
              semnalate ca introduse <em>după</em> abrogarea țintei ({ag.enacted_after_break} adoptate direct așa,{' '}
              {ag.amended_after_break} prin modificări ulterioare).
            </Stat>
            <Stat value={`${nr(kpis.bills.findings_total)}`}>
              semnalări în {nr(kpis.bills.distinct_bills)} proiecte active · precizie{' '}
              {pctRo(kpis.bills.audit_precision_weighted)} ({kpis.bills.audit_sample_tp}/{kpis.bills.audit_sample_n}{' '}
              verificate pe PDF; 0 erori OCR).
            </Stat>
            <Stat value={`${nr(totalVerifiedPublic)}`}>
              constatări verificate caz cu caz și publicate individual mai jos ({verified_rows.broken.length} legislație,{' '}
              {verified_rows.bills.length} PDF proiecte, {verifiedConflicts.length} conflicte PDF,{' '}
              {verified_rows.cycles.length} auto-referințe MO).
            </Stat>
          </div>
        </Container>
      </section>

      {/* ─── Secțiunea 0B: Studio interactiv — Grafuri de coliziuni, cronologie și inspector XML ↔ Lean 4 ─── */}
      {verifiedConflicts.length > 0 && (
        <section aria-labelledby="graf" className="border-b border-line">
          <Container className={section}>
            <SectionTitle
              id="graf"
              lead={`Explorează vizual toate cele ${verifiedConflicts.length} de coliziuni parlamentare verificate pe PDF, graful trimiterilor rupte cu cronologia «după abrogare» și demonstrațiile formale compilate din XML Akoma Ntoso 3.0 direct în Lean 4.`}
            >
              Hartă interactivă a coliziunilor și dovezilor formale
            </SectionTitle>
            <div className="mt-6">
              <TrimiteriGraph
                conflicts={verifiedConflicts}
                brokenRows={verified_rows.broken}
                inspectorCases={formal_pipeline?.inspector_cases ?? []}
                leanTheoremsCount={formal_pipeline?.lean4.theorems_count ?? 89}
              />
            </div>
          </Container>
        </section>
      )}

      {/* ─── Secțiunea 1: Auto-referințe confirmate în Monitorul Oficial ─── */}
      <section aria-labelledby="autoreferinte" className={sunkenBand}>
        <Container className={section}>
          <SectionTitle
            id="autoreferinte"
            lead="Două articole care își citează explicit propriul număr. Ambele au fost verificate inclusiv în forma originală publicată în Monitorul Oficial (nu provin din consolidarea portalului). Definițiile lexicale din tratate UE sau formulări uzuale nu sunt incluse ca defecte."
          >
            Articole care se citează pe ele însele
          </SectionTitle>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {featured.cycles.map((c) => (
              <SelfRefCard key={c.id} c={c} />
            ))}
          </div>
        </Container>
      </section>

      {/* ─── Secțiunea 2: Linterul de proiecte aflate ÎNCĂ în Parlament (verificate pe PDF) ─── */}
      <section aria-labelledby="proiecte" className="border-b border-line">
        <Container className={section}>
          <SectionTitle
            id="proiecte"
            lead={`Am rulat verificatorul pe toate cele ${nr(kpis.bills.pending_linted)} de proiecte aflate în dezbatere la Senat (${nr(kpis.bills.senat)}) și Camera Deputaților (${nr(kpis.bills.camera)}), excluzând cele ${nr(kpis.bills.closed_skipped)} promulgate sau respinse. Azi rămân ${nr(kpis.bills.findings_total)} de semnalări în ${nr(kpis.bills.distinct_bills)} de proiecte. Pe 8 decembrie am tras la întâmplare ${kpis.bills.audit_sample_n} din cele ${nr(kpis.bills.audit_pool ?? kpis.bills.findings_total)} de semnalări de atunci și le-am verificat pe PDF-urile oficiale: ${kpis.bills.audit_sample_tp} confirmate (${pctRo(kpis.bills.audit_precision_weighted)} ponderat, 0 erori de OCR). Mai jos sunt ${featured.bills.length} cazuri confirmate pe PDF.`}
          >
            Linter înainte de vot: erori verificate pe PDF-urile din Parlament
          </SectionTitle>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {featured.bills.map((b) => (
              <article key={b.id} className={`${panel} flex min-w-0 flex-col justify-between p-5`}>
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center rounded-full bg-risk-red-soft px-2.5 py-0.5 font-semibold text-risk-red-text">
                      {b.tag}
                    </span>
                    <span className="rounded-md border border-line px-1.5 py-0.5 font-semibold text-body">
                      {b.chamber === 'senat' ? 'Senat' : 'Camera'} · {b.stage}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[15px] leading-6">
                    <Link href={b.bill_path} className={linkCls}>
                      {b.bill_id}
                    </Link>
                    <span className="text-xs text-muted">{formatUnitId(b.bill_unit)}</span>
                    <ArrowRight aria-hidden className="inline h-3.5 w-3.5 shrink-0 self-center text-muted" />
                    <a href={`/acte/${b.target_slug}`} className={linkCls}>
                      {b.target_cite}
                    </a>
                    {b.target_unit && <span className="text-xs text-muted">{formatUnitId(b.target_unit)}</span>}
                  </div>

                  <p className="mt-2 text-[13.5px] leading-5 text-body">{b.note}</p>

                  <blockquote className="mt-3 rounded-xl border border-line bg-sunken/50 p-3 text-[13px] leading-5 text-body">
                    „{b.quote}”
                  </blockquote>

                  {b.existing && (
                    <div className="mt-2 rounded-xl border border-line bg-surface p-3 text-xs leading-5 text-muted">
                      <strong className="font-semibold text-ink">Deja ocupat în lege: </strong>
                      {b.existing}
                    </div>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-xs text-muted">
                  <span>
                    {b.broken_by
                      ? `Abrogat de ${b.broken_by}${b.broken_on ? ` (${dateShort(b.broken_on)})` : ''}`
                      : BILL_CHECK_LABEL[b.check]}
                  </span>
                  <span className="truncate font-mono text-[11px]">{b.pdf_ref}</span>
                </div>
              </article>
            ))}
          </div>
        </Container>
      </section>

      {/* ─── Secțiunea 2B: Conflicte live între proiecte active (verificate pe PDF) ─── */}
      {kpis.conflicts && verifiedConflicts.length > 0 && (
        <section aria-labelledby="conflicte" className={sunkenBand}>
          <Container className={section}>
            <SectionTitle
              id="conflicte"
              lead={`Pe cele ${nr(kpis.conflicts.distinct_initiatives)} de inițiative active distincte (cu perechile Senat–Cameră deduplicate și proiectele retrase excluse), am verificat exhaustiv pe PDF-urile oficiale toate cele ${nr(kpis.conflicts.conflicts_total)} de suprapuneri (45/45 confirmate). Separăm strict cele ${kpis.conflicts.by_kind.concurrent_insert_collision + kpis.conflicts.by_kind.concurrent_repeal_vs_modify} coliziuni tehnice (${kpis.conflicts.by_kind.concurrent_insert_collision} coliziuni de numerotare — proiecte adesea fără legătură pe fond care revendică același ID nou, exact ca un merge conflict în cod — și ${kpis.conflicts.by_kind.concurrent_repeal_vs_modify} cazuri abrogare vs. modificare) de cele ${kpis.conflicts.by_kind.concurrent_unit_modification} proiecte concurente pe același articol (semnal de coordonare pentru comisii, tranșabil prin comasare sau vot).`}
            >
              Coliziuni de numerotare și proiecte concurente în Parlament
            </SectionTitle>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {verifiedConflicts
                .filter((c) => ['BC-0001', 'BC-0002', 'BC-0019', 'BC-0020', 'BC-0025', 'BC-0041'].includes(c.id))
                .map((c) => (
                <article key={c.id} className={`${panel} flex min-w-0 flex-col justify-between p-5`}>
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center rounded-full bg-risk-amber-soft px-2.5 py-0.5 font-semibold text-risk-amber-text">
                        {CONFLICT_KIND_LABEL[c.conflict_kind]}
                      </span>
                      <span className="font-mono text-[11px] text-muted">{c.id} · PDF verificat</span>
                    </div>
                    <h3 className="mt-3 text-[15.5px] font-semibold leading-6 text-ink">
                      <a href={`/acte/${c.target_slug}`} className={linkCls}>
                        {c.target_cite}
                      </a>{' '}
                      <span className="font-normal text-muted">· {formatUnitId(c.target_unit)}</span>
                    </h3>
                    <p className="mt-1.5 text-[13.5px] leading-5 text-body">{c.note}</p>
                    <div className="mt-3 space-y-2">
                      {c.bills.map((b) => (
                        <div key={b.slug} className="rounded-xl border border-line bg-sunken/50 p-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Link href={b.bill_path} className="font-semibold text-link underline underline-offset-4">
                              {b.bill_id}
                            </Link>
                            <span className="text-muted">
                              {b.op} · {b.stage}
                            </span>
                          </div>
                          <p className="mt-1 leading-5 text-body">{b.summary}</p>
                          <p className="mt-1 font-mono text-[11px] text-muted">{b.pdf_ref}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                  {c.target_akn && (
                    <p className="mt-3 truncate border-t border-line pt-2.5 font-mono text-[11px] text-muted">
                      {c.target_akn}
                    </p>
                  )}
                </article>
              ))}
            </div>
          </Container>
        </section>
      )}

      {/* ─── Secțiunea 3: Exemple-vitrină de trimiteri rupte verificate manual pe text ─── */}
      <section aria-labelledby="rupte" className={sunkenBand}>
        <Container className={section}>
          <SectionTitle
            id="rupte"
            lead="Șase trimiteri rupte verificate direct pe textele consolidate și pe actele modificatoare: referințe către legi sau articole abrogate cu ani înainte, indici pierduți la publicare și articole din vechiul Cod de procedură civilă din 1865."
          >
            Exemple verificate din coduri și legi
          </SectionTitle>

          <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {featured.broken.map((f) => (
              <article key={f.id} className={`${panel} flex min-w-0 flex-col justify-between p-5`}>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="inline-flex items-center rounded-full bg-risk-red-soft px-2 py-0.5 font-semibold text-risk-red-text">
                      {BROKEN_CHECK_LABEL[f.check]}
                    </span>
                    {f.inserted_after_break && (
                      <span className="inline-flex items-center rounded-full bg-brand-soft px-2 py-0.5 font-semibold text-ink">
                        După rupere
                      </span>
                    )}
                  </div>

                  <div className="mt-2.5 text-[14.5px] leading-6">
                    <a href={`/acte/${f.source_slug}`} className={linkCls}>
                      {f.source_cite}
                    </a>{' '}
                    <span className="text-xs text-muted">{formatUnitId(f.source_unit)}</span>
                    <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5 text-[13.5px]">
                      <ArrowRight aria-hidden className="inline h-3.5 w-3.5 shrink-0 self-center text-muted" />
                      <a href={`/acte/${f.target_slug}`} className={linkCls}>
                        {f.target_cite}
                      </a>
                      {f.target_unit && <span className="text-xs text-muted">{formatUnitId(f.target_unit)}</span>}
                    </div>
                  </div>

                  <p className="mt-2 text-[13.5px] leading-5 text-body">{f.note}</p>

                  <blockquote className="mt-2.5 rounded-xl border border-line bg-sunken/50 p-3 text-xs leading-5 text-muted">
                    „{f.quote}”
                  </blockquote>
                </div>

                <div className="mt-3 space-y-0.5 border-t border-line pt-2.5 text-xs text-muted">
                  {f.broken_by && (
                    <div>
                      Ruptă de <strong className="font-semibold text-body">{f.broken_by}</strong>
                      {f.broken_on ? ` (${dateShort(f.broken_on)})` : ''}
                    </div>
                  )}
                  {f.inserted_after_break && f.inserted_by && (
                    <div>
                      Introdusă de <strong className="font-semibold text-body">{f.inserted_by}</strong>
                      {f.inserted_on ? ` (${dateShort(f.inserted_on)})` : ''}
                    </div>
                  )}
                  {f.source_akn && <div className="truncate font-mono text-[11px]">{f.source_akn}</div>}
                </div>
              </article>
            ))}
          </div>
        </Container>
      </section>

      {/* ─── Secțiunea 4: Lista verificată manual (0 rânduri neverificate) ─── */}
      <section aria-labelledby="verificate" className="border-b border-line">
        <Container className={section}>
          <SectionTitle
            id="verificate"
            lead={`Aici apar exclusiv cele ${nr(totalVerifiedPublic)} de constatări verificate individual: ${verified_rows.broken.length} din legislație (${ag.verified_public_broken} rupte + ${ag.verified_public_redirected} redirecționate), ${verified_rows.bills.length} din proiectele parlamentare verificate pe PDF și ${verified_rows.cycles.length} auto-referințe confirmate în Monitorul Oficial. La o precizie automată de ~90%, publicarea listei brute ar atribui erori inexistente către ~110 acte — de aceea restul semnalărilor rămân interne până la verificarea fiecărui caz.`}
          >
            Constatări verificate caz cu caz
          </SectionTitle>
          <div className="mt-5">
            <TrimiteriExplorer
              verifiedBroken={verified_rows.broken}
              verifiedBills={verified_rows.bills}
              verifiedConflicts={verifiedConflicts}
              verifiedCycles={verified_rows.cycles}
            />
          </div>
        </Container>
      </section>

      {/* ─── Secțiunea 4B: Pipeline determinist OASIS Akoma Ntoso 3.0 XML → Lean 4 ─── */}
      {formal_pipeline && (
        <section aria-labelledby="formal" className="border-b border-line">
          <Container className={section}>
            <SectionTitle
              id="formal"
              lead="Întâi structurăm determinist actele și proiectele în XML standard OASIS Akoma Ntoso 3.0 (0 tokene LLM, validat cu xmllint), apoi generăm din XML faptele și regulile verificate formal în Lean 4."
            >
              Arhitectura formală: Akoma Ntoso 3.0 XML → Lean 4
            </SectionTitle>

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
                  <code className="rounded bg-sunken px-1 py-0.5 text-[11px]">{formal_pipeline.lean4.toolchain}</code>{' '}
                  în două straturi distincte:{' '}
                  <strong className="font-semibold text-ink">
                    {formal_pipeline.lean4.mechanical_theorems_count ?? 52} verificări mecanice
                  </strong>{' '}
                  extrase direct din XML AKN (0 interpretare juridică) și{' '}
                  <strong className="font-semibold text-ink">
                    {formal_pipeline.lean4.model_theorems_count ?? 37} teoreme pe modele formale
                  </strong>{' '}
                  scrise manual pentru reguli numerice și procedurale punctuale.
                </p>
              </div>
            </div>

            {/* Delimitare epistemică explicită — răspuns la cele 3 obiecții clasice ale juriștilor */}
            <div className={`${panel} mt-5 p-5`}>
              <h3 className="text-sm font-semibold text-ink">Ce dovedește și ce NU dovedește verificarea formală</h3>
              <div className="mt-3 grid gap-4 text-[13px] leading-5 text-body md:grid-cols-3">
                <div>
                  <p className="font-semibold text-ink">1. Nu formalizăm standarde deschise</p>
                  <p className="mt-1">
                    Ambiguitatea din termeni precum „bună-credință”, „termen rezonabil” sau „interes public” este adesea
                    intenționată și aparține instanțelor. Verificăm doar fapte mecanice: referințe către acte/unități
                    abrogate, auto-referințe, coliziuni de numerotare și intervale numerice.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-ink">2. Canoane juridice vs. defecte tehnice</p>
                  <p className="mt-1">
                    Nu tratăm orice suprapunere drept „eroare”: separăm explicit clauzele de redirecționare (195) și
                    proiectele concurente de politică publică (24, tranșabile prin comasare sau <em>lex posterior</em>)
                    de defectele pe care <em>lex posterior</em> nu le curăță (coliziuni de numerotare între teme diferite,
                    contravenții cu țintă abrogată fără normă de corelare).
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-ink">3. Fapte mecanice vs. modele scrise manual</p>
                  <p className="mt-1">
                    Pentru teoremele mecanice (extrase automat din XML AKN), nu există alegeri subiective de lectură.
                    Pentru modelele scrise manual (Cod fiscal, Constituție, logică deontică), Lean 4 garantează doar
                    consecințele <em>în interiorul modelului ales</em>, nu epuizarea tuturor excepțiilor și canoanelor
                    de interpretare aplicate de instanțe.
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
          </Container>
        </section>
      )}

      {/* ─── Secțiunea 5: Metodologie, ambele audituri manuale și regula de stare din /acte ─── */}
      <section aria-labelledby="metodologie" className={sunkenBand}>
        <Container className={section}>
          <SectionTitle
            id="metodologie"
            lead="Transparență integrală asupra preciziei, surselor și limitelor: am măsurat precizia pe două eșantioane aleatorii stratificate — 92 de semnalări din legislația publicată și 35 de semnalări din proiectele parlamentare verificate direct pe PDF-urile oficiale. Verificarea caz cu caz a făcut-o un model AI (Gemini), cu textul legii și PDF-ul oficial în față; fiecare rând dă fișierul și pagina din PDF, ca oricine să o poată reface."
          >
            Metodologie, precizie măsurată și limite
          </SectionTitle>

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
        </Container>
      </section>
    </>
  );
}
