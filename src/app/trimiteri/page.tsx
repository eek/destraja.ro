import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Container, linkCls, panel } from '@/components/ui';
import { Bar, BarRow, More, PAINT, SectionTitle, Stat, dateRo, dateShort, many, nr } from '@/components/uitate/parts';
import TrimiteriExplorer from '@/components/trimiteri/TrimiteriExplorer';
import {
  BILL_CHECK_LABEL,
  BROKEN_CHECK_LABEL,
  formatUnitId,
  getTrimiteriData,
  type FeaturedCycle,
} from '@/lib/trimiteri';

const DESCRIPTION =
  'Audit determinist (0 tokene LLM, identificatori Akoma Ntoso) asupra legislației românești consolidate și proiectelor aflate în Parlament: trimiteri la legi și articole abrogate, definiții circulare și coliziuni de numerotare.';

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

/** Evidențiază sintagma circulară exactă în interiorul textului legal (fără HTML crud). */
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

function CycleCard({ c }: { c: FeaturedCycle }) {
  return (
    <article className={`${panel} flex flex-col justify-between p-5`}>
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

      <p className="mt-3 border-t border-line pt-3 text-[13px] leading-5 text-muted">{c.note}</p>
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

  const { kpis, breakdown, top_sources, top_dead_targets, audit_rows, featured, rows, meta } = data;
  const breakMax = Math.max(...breakdown.map((b) => b.count), 1);
  const srcMax = Math.max(...top_sources.map((s) => s.broken), 1);
  const tgtMax = Math.max(...top_dead_targets.map((t) => t.broken + t.redirected), 1);
  const totalSec = Math.round((meta.scan_runtime_ms + meta.bill_lint_runtime_ms + meta.cycles_runtime_ms) / 1000);
  const totalMin = (totalSec / 60).toFixed(1).replace('.', ',');

  return (
    <>
      {/* ─── Deschiderea: titlul, concluzia principală, bara pe tipuri și 4 cifre cheie ─── */}
      <section aria-labelledby="trimiteri-title" className="border-b border-line">
        <Container className="pt-8 pb-8 sm:pt-12 sm:pb-12">
          <div className="grid gap-7 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:gap-14">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
                Analiză structurală · Akoma Ntoso · 0 tokene LLM
              </p>
              <h1
                id="trimiteri-title"
                className="mt-2 font-display text-[clamp(2.2rem,5.2vw,3.8rem)] font-normal leading-[1.03] tracking-[-0.03em]"
              >
                Trimiteri rupte în legislație
              </h1>
              <p className="mt-4 font-display text-[clamp(1.25rem,2.4vw,1.8rem)] font-normal leading-[1.24] tracking-[-0.015em]">
                <span className="text-muted">
                  În cele {nr(kpis.confirmed.acts_total)} de acte confirmate în vigoare am găsit{' '}
                </span>
                <span className="text-ink">
                  {nr(kpis.confirmed.broken_high_precision)} de trimiteri rupte, definiții circulare și{' '}
                  {kpis.bills.findings_total} de erori în {kpis.bills.distinct_bills} de proiecte aflate încă în Parlament.
                </span>
              </p>
              <p className="mt-3 max-w-[62ch] text-[14.5px] leading-6 text-body">
                Fără modele AI și fără costuri de tokene: parsare deterministă, identificatori standardizați{' '}
                <strong className="font-semibold text-ink">Akoma Ntoso</strong> și verificare pe graful relațiilor din
                Portalul Legislativ (versiunea din {dateRo(meta.data_date)}, rulare completă în ~{totalMin} minute).{' '}
                <a href="#metodologie" className={linkCls}>
                  Metodologie și audit manual
                </a>
              </p>

              <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
                <a href="#circulare" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-ink hover:border-line-strong">
                  Definiții circulare
                </a>
                <a href="#proiecte" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-ink hover:border-line-strong">
                  Linter proiecte ({kpis.bills.findings_total})
                </a>
                <a href="#rupte" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-ink hover:border-line-strong">
                  Exemple din coduri
                </a>
                <a href="#explorator" className="rounded-lg bg-brand px-3 py-1.5 text-on-brand hover:bg-brand-hover">
                  Explorează toate datele
                </a>
              </div>
            </div>

            <section aria-labelledby="distributie-tipuri" className={`${panel} self-start p-4 sm:p-5`}>
              <h2 id="distributie-tipuri" className="text-[15px] font-semibold text-ink">
                Trimiteri în acte confirmate în vigoare ({nr(kpis.confirmed.acts_total)})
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
                      label={`${b.label}: ${nr(b.count)} constatări`}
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
              <More summary="De ce separăm clauzele de redirecționare?" className="mt-2.5">
                Multe legi noi conțin o dispoziție de tipul „trimiterile la Legea nr. X se consideră făcute la prezenta
                lege”. Cele {nr(kpis.confirmed.stale_redirected)} de trimiteri acoperite de o astfel de clauză sunt
                păstrate strict separat de cele {nr(kpis.confirmed.broken_high_precision)} rupte efectiv.
              </More>
            </section>
          </div>

          <div className="mt-7 grid grid-cols-2 gap-x-5 gap-y-5 lg:grid-cols-4">
            <Stat value={`${nr(kpis.confirmed.broken_high_precision)}`}>
              trimiteri rupte în {nr(kpis.confirmed.broken_distinct_acts)} de acte confirmate în vigoare · precizie{' '}
              {(kpis.confirmed.audit_precision_weighted * 100).toFixed(1).replace('.', ',')}% la audit manual.
            </Stat>
            <Stat value={`${nr(kpis.confirmed.inserted_after_break)}`}>
              introduse <em>după</em> ce ținta era deja moartă ({kpis.confirmed.enacted_after_break} adoptate direct așa,{' '}
              {kpis.confirmed.amended_after_break} prin modificări ulterioare).
            </Stat>
            <Stat value={`${nr(kpis.bills.findings_total)}`}>
              erori găsite înainte de vot în {nr(kpis.bills.distinct_bills)} de proiecte aflate în Parlament (din{' '}
              {nr(kpis.bills.pending_linted)} active).
            </Stat>
            <Stat value={`${nr(kpis.cycles.verified_spotlight_count)} / ${nr(kpis.cycles.findings_total)}`}>
              bucle și definiții circulare verificate în prim-plan (din {nr(kpis.cycles.sub_unit_nodes)} de sub-unități
              analizate).
            </Stat>
          </div>
        </Container>
      </section>

      {/* ─── Secțiunea 1: Definiții circulare & auto-referințe (stil „Loan Period 3”) ─── */}
      <section aria-labelledby="circulare" className={sunkenBand}>
        <Container className={section}>
          <SectionTitle
            id="circulare"
            lead="Când un articol se definește prin el însuși sau doi termeni se trimit unul la celălalt în cerc. Verificate manual pe textul consolidat în vigoare, cu adrese Akoma Ntoso exacte."
          >
            Definiții circulare și auto-referințe
          </SectionTitle>
          <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {featured.cycles.map((c) => (
              <CycleCard key={c.id} c={c} />
            ))}
          </div>
        </Container>
      </section>

      {/* ─── Secțiunea 2: Linterul de proiecte aflate ÎNCĂ în Parlament ─── */}
      <section aria-labelledby="proiecte" className="border-b border-line">
        <Container className={section}>
          <SectionTitle
            id="proiecte"
            lead={`Am verificat toate cele ${nr(kpis.bills.pending_linted)} de proiecte aflate încă în dezbatere la Senat (${nr(kpis.bills.senat)}) și Camera Deputaților (${nr(kpis.bills.camera)}), excluzând cele ${nr(kpis.bills.closed_skipped)} deja promulgate sau respinse. Rezultatul: ${nr(kpis.bills.findings_total)} de erori în ${nr(kpis.bills.distinct_bills)} de proiecte — încă reparabile înainte de vot.`}
          >
            Linter înainte de vot: erori în proiectele din Parlament
          </SectionTitle>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {featured.bills.map((b) => (
              <article key={b.id} className={`${panel} flex flex-col justify-between p-5`}>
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
                  {b.target_akn && <span className="truncate font-mono text-[11px]">{b.target_akn}</span>}
                </div>
              </article>
            ))}
          </div>
        </Container>
      </section>

      {/* ─── Secțiunea 3: Exemple-vitrină de trimiteri rupte din coduri și legi în vigoare ─── */}
      <section aria-labelledby="rupte" className={sunkenBand}>
        <Container className={section}>
          <SectionTitle
            id="rupte"
            lead="Câteva dintre cele mai clare trimiteri rupte găsite în coduri și legi recente — inclusiv norme adoptate în 2023–2026 cu trimiteri către articole sau legi abrogate cu ani înainte."
          >
            Trimiteri spre legi moarte, introduse după abrogare
          </SectionTitle>

          <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {featured.broken.map((f) => (
              <article key={f.id} className={`${panel} flex flex-col justify-between p-5`}>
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

      {/* ─── Secțiunea 4: Exploratorul interactiv complet ─── */}
      <section aria-labelledby="explorator" className="border-b border-line">
        <Container className={section}>
          <SectionTitle
            id="explorator"
            lead="Caută după orice lege, cod, articol, proiect parlamentar sau termen definit. Fiecare constatare include citatul exact, actul care a provocat ruperea și identificatorul Akoma Ntoso."
          >
            Explorează toate constatările
          </SectionTitle>
          <div className="mt-5">
            <TrimiteriExplorer
              initialBroken={rows.broken.slice(0, 15)}
              initialBills={rows.bills}
              initialCycles={rows.cycles}
              counts={{
                broken: kpis.confirmed.broken_high_precision,
                redirected: kpis.confirmed.stale_redirected,
                bills: kpis.bills.findings_total,
                cycles: kpis.cycles.findings_total,
              }}
            />
          </div>
        </Container>
      </section>

      {/* ─── Secțiunea 5: Clasamente (top acte sursă & top acte moarte citate) ─── */}
      <section aria-labelledby="clasamente" className={sunkenBand}>
        <Container className={section}>
          <SectionTitle
            id="clasamente"
            lead="Actele confirmate în vigoare care acumulează cele mai multe trimiteri rupte și actele abrogate care continuă să fie citate cel mai des fără clauză de redirecționare."
          >
            Unde se adună cele mai multe trimiteri rupte
          </SectionTitle>

          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <section aria-labelledby="top-surse" className={`${panel} p-5`}>
              <h3 id="top-surse" className="text-[15px] font-semibold text-ink">
                Top acte în vigoare cu trimiteri rupte
              </h3>
              <ul className="mt-3 space-y-2.5">
                {top_sources.map((s) => (
                  <BarRow
                    key={s.slug}
                    label={
                      <a href={`/acte/${s.slug}`} className="hover:underline">
                        {s.cite}
                      </a>
                    }
                    value={nr(s.broken)}
                    note={s.after_break > 0 ? `${s.after_break} după rupere` : s.redirected > 0 ? `+${s.redirected} redir.` : undefined}
                  >
                    <Bar
                      label={`${s.cite}: ${s.broken} trimiteri rupte`}
                      parts={[{ value: s.broken, paint: PAINT.nemiscat }]}
                      scale={srcMax}
                      h={8}
                    />
                  </BarRow>
                ))}
              </ul>
            </section>

            <section aria-labelledby="top-tinte" className={`${panel} p-5`}>
              <h3 id="top-tinte" className="text-[15px] font-semibold text-ink">
                Top acte abrogate încă citate (rupt vs. redirecționat)
              </h3>
              <ul className="mt-3 space-y-2.5">
                {top_dead_targets.map((t) => (
                  <BarRow
                    key={t.slug}
                    label={
                      <a href={`/acte/${t.slug}`} className="hover:underline">
                        {t.cite}
                      </a>
                    }
                    value={nr(t.broken)}
                    note={t.redirected > 0 ? `+${t.redirected} redir.` : t.repealed_on ? `abrog. ${t.repealed_on.slice(0, 4)}` : undefined}
                  >
                    <Bar
                      label={`${t.cite}: ${t.broken} rupte, ${t.redirected} redirecționate`}
                      parts={[
                        { value: t.broken, paint: PAINT.nemiscat },
                        { value: t.redirected, paint: PAINT.incheiat },
                      ]}
                      scale={tgtMax}
                      h={8}
                    />
                  </BarRow>
                ))}
              </ul>
            </section>
          </div>
        </Container>
      </section>

      {/* ─── Secțiunea 6: Metodologie, audit manual pe 92 cazuri și grupul separat cu status necunoscut ─── */}
      <section aria-labelledby="metodologie">
        <Container className={section}>
          <SectionTitle
            id="metodologie"
            lead="Transparență integrală asupra limitelor și preciziei: toate cifrele din titlu provin exclusiv din grupul confirmat în vigoare, auditat manual pe un eșantion aleatoriu stratificat de 92 de constatări."
          >
            Metodologie, precizie și limite
          </SectionTitle>

          <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
            {/* Tabel audit accesibil (`role="region"` + `tabIndex={0}` + `<caption>` + sticky `<thead>`) */}
            <div className={`${panel} overflow-hidden`}>
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="audit-caption"
                className="max-h-[540px] overflow-auto"
              >
                <table className="w-full border-separate border-spacing-0 text-left text-xs sm:text-[13px]">
                  <caption id="audit-caption" className="border-b border-line bg-surface px-4 py-3 text-left text-sm font-semibold text-ink">
                    Audit manual stratificat (92 constatări verificate pe textul brut, seed 20261210)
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
                      const isConfirmed = r.group === 'confirmed_in_force';
                      return (
                        <tr key={`${r.group}-${r.check_class}`} className="hover:bg-sunken/30">
                          <th scope="row" className="px-4 py-2.5 font-medium text-ink">
                            <span
                              className={`mr-2 inline-block rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${
                                isConfirmed ? 'bg-brand-soft text-ink' : 'bg-sunken text-muted'
                              }`}
                            >
                              {isConfirmed ? 'În vigoare' : 'Status necunoscut'}
                            </span>
                            {AUDIT_BUCKET_LABEL[r.check_class] ?? r.check_class}
                          </th>
                          <td className="px-3 py-2.5 text-right tabular-nums text-body">{nr(r.pool_size)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-muted">
                            {r.tp}/{r.n}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-ink">
                            {(r.precision * 100).toFixed(1).replace('.', ',')}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-4">
              <div className={`${panel} p-5`}>
                <h3 className="text-[15px] font-semibold text-ink">Grupul separat: status necunoscut</h3>
                <p className="mt-2 text-[13.5px] leading-6 text-body">
                  Pe lângă cele {nr(kpis.confirmed.acts_total)} de acte confirmate în vigoare, am scanat separat toate
                  celelalte <strong className="font-semibold text-ink">{nr(kpis.unknown_not_repealed.acts_total)}</strong>{' '}
                  de acte (legi, OUG, OG, HG și coduri) cu status{' '}
                  <code className="rounded bg-sunken px-1 py-0.5 text-xs">necunoscut</code> fără o abrogare totală
                  cunoscută — inclusiv {nr(kpis.cod_inventory.unknown_not_repealed)} de coduri din cele{' '}
                  {nr(kpis.cod_inventory.total)} existente în baza de date ({kpis.cod_inventory.confirmed_in_force}{' '}
                  confirmate în vigoare, {kpis.cod_inventory.repealed} abrogate).
                </p>
                <p className="mt-2 text-[13.5px] leading-6 text-body">
                  Acest grup produce {nr(kpis.unknown_not_repealed.findings_total)} de semnalări brute (
                  {nr(kpis.unknown_not_repealed.broken_raw)} rupte + {nr(kpis.unknown_not_repealed.stale_redirected)}{' '}
                  redirecționate), dar auditul manual arată o precizie de numai{' '}
                  <strong className="font-semibold text-ink">
                    50,0% ({kpis.unknown_not_repealed.audit_sample_tp}/{kpis.unknown_not_repealed.audit_sample_n})
                  </strong>{' '}
                  — motiv pentru care nu este inclus în cifrele de titlu.
                </p>
              </div>

              <div className={`${panel} p-5`}>
                <h3 className="text-[15px] font-semibold text-ink">De ce Akoma Ntoso fără LLM?</h3>
                <p className="mt-2 text-[13.5px] leading-6 text-body">
                  Fiecare act și sub-unitate primește un identificator determinist în standardul OASIS Akoma Ntoso 3.0
                  (ex. <code className="rounded bg-sunken px-1 py-0.5 text-xs">/akn/ro/act/lege/2015/227#art_68__para_4-3</code>
                  ). Parsarea deterministă + graful de relații costă <strong className="font-semibold text-ink">0 tokene</strong>,
                  este 100% reproductibilă și poate rula ca verificator automat la fiecare proiect nou depus în Parlament.
                </p>
                <More summary="Ce am exclus deliberat pentru precizie mare" className="mt-3">
                  Am exclus clauzele de abrogare, modificările în ghilimele, preambulurile, actele europene, deciziile
                  CCR și actele marcate suspect-abrogate (ex. Legea nr. 94/1992). Cele{' '}
                  {nr(kpis.confirmed.noisy_internal_missing)} de potriviri de tip{' '}
                  <code className="rounded bg-sunken px-1 py-0.5 text-[11px]">internal_missing_unit</code> (precizie
                  33,3%) și testul de numerotare duplicată (0% duplicate reale) sunt excluse din cifrele de titlu.
                </More>
                <More summary="Cum verificăm proiectele parlamentare" className="mt-1">
                  Linterul citește textul fiecărui proiect activ din Senat și Camera Deputaților, exclude strict
                  proiectele deja promulgate (<code className="rounded bg-sunken px-1 py-0.5 text-[11px]">Lege N/YYYY</code>),
                  respinse sau încetate, aplică un overlay secvențial al punctelor din același proiect și verifică
                  fiecare modificare, abrogare și inserare împotriva formei consolidate la zi.
                </More>
              </div>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}
