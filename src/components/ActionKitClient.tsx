'use client';

import React, { useState } from 'react';
import {
  Copy,
  Check,
  FileDown,
  ExternalLink,
  Mail,
  Pencil,
  UserCheck,
} from 'lucide-react';
import { opinionEmail, type KitBill, type KitTarget } from '@/lib/opinie';
import { MODELS, SITE_URL, modelFullName } from '@/lib/site';
import { SENATE_PORTAL } from '@/lib/open-data-stage';
import { copyText } from '@/lib/export';
import { fmt, formatDeadline } from '@/lib/format';
import { trackAttrs } from '@/lib/analytics';
import ReportIssue from '@/components/bills/ReportIssue';
import { useLiveDays } from '@/lib/useLiveBills';

interface ActionKitClientProps {
  bill: KitBill;
  target: KitTarget;
  // Secțiunea „În presă”, randată pe server: stă între kit și auditul AI.
  between?: React.ReactNode;
  // Memoriul gata făcut din public/docs, dacă există și e la zi (src/lib/fresh.ts); altfel îl facem în browser, ca linkul să
  // nu ducă la un 404 sau la memoriul altei analize.
  memoHref?: string | null;
}

type Field = keyof KitBill['analysis']['consensus']['senatForm'];

// Limitele formularului de pe online.senat.ro.
const FIELDS: { id: Field; track: string; label: string; max: number }[] = [
  { id: 'articleRef', track: 'article', label: '1. Nr. articol la care se face referire', max: 50 },
  { id: 'proposalContent', track: 'proposal', label: '2. Conținut propunere', max: 400 },
  { id: 'argumentation', track: 'argument', label: '3. Argumentare', max: 400 },
  { id: 'otherComments', track: 'comments', label: '4. Alte idei, sugestii, comentarii', max: 400 },
];

const linkCls = 'font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink';

/** „Copiază”, apoi „Copiat” două secunde. Când browserul refuză, textul de sub buton (CopyFailed) spune ce e de făcut. */
function CopyBtn({ label = 'Copiază', name, done, onCopy, track }: { label?: string; name?: string; done: boolean; onCopy: () => void; track: Record<string, string> }) {
  const Icon = done ? Check : Copy;
  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={name && !done ? `${label}: ${name}` : undefined}
      {...track}
      className={`touch-target inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-ink transition-colors ${
        done ? 'bg-brand-soft' : 'bg-sunken hover:bg-brand hover:text-on-brand'
      }`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      <span>{done ? 'Copiat' : label}</span>
    </button>
  );
}

function CopyFailed({ show }: { show: boolean }) {
  return show ? (
    <p role="alert" className="text-sm font-semibold leading-6 text-ink">
      Nu s-a copiat: browserul nu a permis. Selectează textul de mai jos și copiază-l de mână.
    </p>
  ) : null;
}

export default function ActionKitClient({ bill, target, between, memoHref = null }: ActionKitClientProps) {
  const c = bill.analysis.consensus;
  // Termenul trece între build-uri (și în weekend, fără build): după hidratare îl verificăm cu ziua de azi. Un proiect
  // închis nu mai invită la opinie și nu mai propune o postare despre o consultare deschisă.
  const closed = useLiveDays(bill.consultationDeadline, bill.daysRemaining) < 0;
  const ended = formatDeadline(bill.consultationDeadline);

  const [activeTab, setActiveTab] = useState<'senat' | 'email' | 'share'>('senat');

  // Un model care n-a răspuns (cotă, autentificare) rămâne cu tabul lui, dar pagina se deschide pe primul care a răspuns.
  const [activeAi, setActiveAi] = useState<'agy' | 'claude' | 'codex'>(
    () => (['agy', 'claude', 'codex'] as const).find((k) => bill.analysis.council[k]?.status === 'ok') ?? 'agy',
  );

  // Cele patru texte, cum le lasă cititorul: de aici le iau butoanele „Copiază”, documentul Word și e-mailul.
  const [form, setForm] = useState(c.senatForm);
  const [editingField, setEditingField] = useState<Field | null>(null);
  const [signer, setSigner] = useState({ name: '', role: 'Cetățean și Contribuabil Român' });
  const edited = FIELDS.some(({ id }) => form[id] !== c.senatForm[id]);
  const [isGeneratingDocx, setIsGeneratingDocx] = useState(false);

  const [copy, setCopy] = useState<{ key: string; ok: boolean } | null>(null);
  const onCopy = async (key: string, value: string) => {
    const ok = await copyText(value);
    setCopy({ key, ok });
    if (ok) setTimeout(() => setCopy((prev) => (prev?.key === key && prev.ok ? null : prev)), 2000);
  };
  const copied = (key: string) => copy?.key === key && copy.ok;
  const failed = (key: string) => copy?.key === key && !copy.ok;

  const atSenate = target.chamber === 'senat';
  const chamber = target.chamber ?? 'senat';
  // Comisia de la Cameră știe proiectul după numărul ei.
  const addressed = !atSenate && target.chamberNumber ? { ...bill, id: `${target.chamberNumber} (la Senat: ${bill.id})` } : bill;

  const downloadDocx = async () => {
    setIsGeneratingDocx(true);
    try {
      // docx e o bibliotecă mare; o încărcăm doar când cineva chiar cere documentul.
      const { downloadMemo } = await import('@/lib/docx-client');
      await downloadMemo(bill.slug, { bill: addressed, analysis: bill.analysis, form, signer, chamber });
    } finally {
      setIsGeneratingDocx(false);
    }
  };

  const committees = target.to.filter((r) => r.committee);
  const email = opinionEmail(addressed, form, signer, chamber);
  const mailto = `mailto:${target.to.map((r) => r.email).join(',')}?subject=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(email.body)}`;
  const emailNote = !atSenate
    ? 'Ajunge la comisia care face raportul la Camera Deputaților, unde e proiectul acum.'
    : committees.length
      ? `Ajunge la ${committees.length > 1 ? 'comisiile sesizate în fond, care fac raportul,' : 'comisia sesizată în fond, care face raportul,'} și la registratura Senatului.`
      : 'Comisia care va face raportul nu apare încă pe fișa Senatului, așa că e-mailul merge la registratura Senatului.';

  // Postarea vine mereu din șablon: pe 29 octombrie 2026 ajunsese pe site o postare scrisă de mână pentru B563
  // („Bă voi sunteți nebuni…”).
  const facts = `Ce spun inițiatorii: ${c.initiatorClaim}\n\nCe face legea în realitate (scor de risc AI: ${fmt(c.riskScore)}/10): ${c.realityCheck}`;
  const socialPost = closed
    ? `Proiectul de lege ${bill.id} a fost în consultare publică la Senat până pe ${ended}.\n\n${facts}\n\nAnaliza și ce urmează pentru proiect: link în primul comentariu.`
    : `${
        c.riskLevel === 'red' ? `Atenție la proiectul de lege ${bill.id}, aflat` : `Proiectul de lege ${bill.id} e`
      } în consultare publică la Senat până pe ${ended}${c.riskLevel === 'red' ? '!' : '.'}\n\n${facts}\n\nTextele pentru formularul Senatului și documentul Word de atașat sunt gata scrise: link în primul comentariu.`;
  const firstComment = [
    `Analiza${closed ? '' : ' și textele pregătite'}: ${SITE_URL}/legi/${bill.slug}`,
    `Fișa oficială pe senat.ro: ${bill.sheetUrl}`,
    ...(closed ? [] : [`Formularul Senatului (cere cont): ${SENATE_PORTAL}`]),
    `Punctele de vedere deja depuse: ${bill.opinionsUrl}`,
  ].join('\n');

  const currentModel = bill.analysis.council[activeAi];
  const answered = currentModel?.status === 'ok';

  const tab = (id: typeof activeTab, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={activeTab === id}
      onClick={() => setActiveTab(id)}
      {...trackAttrs('kit_tab', { bill_id: bill.id, tab: id })}
      className={`touch-target cursor-pointer rounded-lg px-2.5 py-2 transition-colors ${activeTab === id ? 'bg-surface font-semibold text-ink' : 'text-muted hover:text-ink'}`}
    >
      {label}
    </button>
  );
  const sheetLink = (
    <a
      href={bill.sheetUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="touch-target inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-line-strong px-4 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-sunken"
    >
      <span>Vezi fișa pe senat.ro</span>
      <ExternalLink className="h-4 w-4" aria-hidden />
    </a>
  );
  const docxBtnCls =
    'touch-target inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-on-brand transition-opacity hover:opacity-90 sm:text-sm';

  return (
    <div className="space-y-12">
      {/* Trusa: textele pentru formularul Senatului, documentul Word, e-mailul și postarea. */}
      {target.chamber === null ? (
        <section id="kit-actiune" className="scroll-mt-20 rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-2xl font-normal sm:text-3xl">{bill.id} nu mai e în dezbatere</h2>
              <p className="mt-0.5 text-sm text-body">{target.status}. Nu mai e nimic de trimis.</p>
            </div>
            {sheetLink}
          </div>
        </section>
      ) : (
        <section
          id="kit-actiune"
          className="rounded-2xl bg-surface border border-line overflow-hidden scroll-mt-20"
        >
          <div className="p-5 sm:p-6 border-b border-line space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-normal">
                  {closed ? `Consultarea s-a încheiat (${bill.id})` : `Trimite o opinie despre ${bill.id}`}
                </h2>
                <p className="text-sm text-body mt-0.5">
                  {closed
                    ? `Senatul a primit opinii până pe ${ended}. ${
                        target.to.length ? `Poți încă scrie pe e-mail ${committees.length ? 'comisiilor' : 'Senatului'}; textele de mai jos rămân ca model.` : 'Proiectul se dezbate acum la Camera Deputaților.'
                      }`
                    : 'Textele încap în formularul Senatului (50 și 400 de caractere). Ce schimbi aici ajunge și în documentul Word, și în e-mail.'}
                </p>
              </div>

              {closed ? (
                sheetLink
              ) : (
                <a
                  href={SENATE_PORTAL}
                  target="_blank"
                  rel="noopener noreferrer"
                  {...trackAttrs('senat_form_open', { bill_id: bill.id })}
                  className="touch-target inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-on-brand font-semibold text-sm shrink-0 transition-colors"
                >
                  <span>Deschide formularul Senatului</span>
                  <ExternalLink className="w-4 h-4" aria-hidden />
                </a>
              )}
            </div>

            <div
              role="tablist"
              aria-label="Cum trimiți opinia"
              className="grid grid-cols-3 bg-sunken p-1 rounded-xl border border-line text-xs sm:text-sm font-medium"
            >
              {tab('senat', closed ? '1. Textul opiniei' : '1. Formular Senat')}
              {tab('email', '2. E-mail')}
              {tab('share', '3. Distribuie')}
            </div>
          </div>

          {/* 1. Formularul Senatului și documentul Word */}
          {activeTab === 'senat' && (
            <div className="divide-y divide-line">
              {/* Formularul online al Senatului cere cont; mulți se împotmolesc aici (issue #7). */}
              {closed ? (
                <div className="p-4 sm:p-6 text-sm leading-6 text-body">
                  <span className="font-semibold text-ink">Consultarea s-a încheiat pe {ended}.</span> Portalul Senatului nu mai primește
                  opinii pentru {bill.id}. Textele rămân aici ca model pentru {target.to.length ? 'un e-mail (tabul 2) sau pentru ' : ''}un mesaj către parlamentarii tăi.
                </div>
              ) : (
                <div className="p-4 sm:p-6 text-sm leading-6 text-body">
                  <span className="font-semibold text-ink">Ai nevoie de cont pe online.senat.ro.</span> Alegi „Înregistrare”, te autentifici,
                  apoi deschizi{' '}
                  <a href={SENATE_PORTAL} target="_blank" rel="noopener noreferrer" {...trackAttrs('senat_portal_open', { bill_id: bill.id })} className={linkCls}>
                    „Inițiative legislative aflate în consultare publică”
                    <ExternalLink className="ml-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden />
                  </a>{' '}
                  și cauți {bill.id}. Fără cont, poți trimite formularul completat pe e-mail, la{' '}
                  <a href="mailto:infopub@senat.ro" className={linkCls}>
                    infopub@senat.ro
                  </a>
                  .
                </div>
              )}
              <div className="p-4 sm:p-6 bg-sunken/50 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="font-semibold text-sm sm:text-base">Documentul Word (.docx){closed ? '' : ', pentru butonul „Adaugă fișiere”'}</div>
                    <p className="text-xs text-muted">
                      Are argumentele care nu încap în cele 400 de caractere și textele de mai jos, așa cum le lași tu.
                    </p>
                  </div>

                  {memoHref && !edited && !signer.name.trim() ? (
                    <a href={memoHref} download {...trackAttrs('docx_download', { bill_id: bill.id, personalized: 'no', source: 'kit' })} className={docxBtnCls}>
                      <FileDown className="w-4 h-4" aria-hidden />
                      <span>Descarcă documentul</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={downloadDocx}
                      disabled={isGeneratingDocx}
                      {...trackAttrs('docx_download', { bill_id: bill.id, personalized: edited || signer.name.trim() ? 'yes' : 'no', source: 'kit' })}
                      className={docxBtnCls}
                    >
                      <FileDown className="w-4 h-4" aria-hidden />
                      <span>{isGeneratingDocx ? 'Se generează...' : edited ? 'Descarcă documentul cu textele tale' : 'Descarcă documentul'}</span>
                    </button>
                  )}
                </div>

                <details className="group pt-1">
                  <summary className="touch-target text-xs font-semibold text-body hover:text-ink cursor-pointer inline-flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5" aria-hidden />
                    <span>
                      Opțional: pune-ți numele în document și în <span className="whitespace-nowrap">e-mail</span>
                    </span>
                  </summary>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                    <input
                      type="text"
                      aria-label="Numele tău"
                      autoComplete="name"
                      value={signer.name}
                      onChange={(e) => setSigner({ ...signer, name: e.target.value })}
                      placeholder="Numele tău (ex: Popescu Andrei)"
                      className="touch-target px-3 py-2 rounded-xl bg-surface border border-line text-base sm:text-xs"
                    />
                    <input
                      type="text"
                      aria-label="Calitatea în care scrii"
                      value={signer.role}
                      onChange={(e) => setSigner({ ...signer, role: e.target.value })}
                      placeholder="Calitatea (ex: Cetățean / Inginer IT)"
                      className="touch-target px-3 py-2 rounded-xl bg-surface border border-line text-base sm:text-xs"
                    />
                  </div>
                </details>
              </div>

              {FIELDS.map((f) => {
                const value = form[f.id];
                const isEditing = editingField === f.id;
                const inputCls = 'w-full p-3 rounded-xl bg-sunken border border-line text-base sm:text-sm leading-relaxed';
                const set = (v: string) => setForm({ ...form, [f.id]: v });
                return (
                  <div key={f.id} className="p-4 sm:p-6 space-y-2.5">
                    {/* Pe telefon, butoanele au rândul lor: la 360 px, alături de etichetă, „Copiază” ieșea din chenar. */}
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center justify-between gap-2 sm:justify-start">
                        <span className="font-semibold text-sm">{f.label}</span>
                        <span className={`shrink-0 text-xs font-mono tabular-nums px-1.5 py-0.5 rounded ${value.length > f.max ? 'bg-ink text-paper font-semibold' : 'text-muted bg-sunken'}`}>
                          {value.length}/{f.max}
                          <span className="sr-only"> caractere</span>
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center">
                        <button
                          type="button"
                          onClick={() => setEditingField(isEditing ? null : f.id)}
                          aria-label={`${isEditing ? 'Gata' : 'Editează'}: ${f.label}`}
                          className="touch-target inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-line px-2.5 py-1.5 text-xs text-body hover:bg-sunken hover:text-ink sm:border-transparent"
                        >
                          <Pencil className="w-3 h-3" aria-hidden />
                          <span>{isEditing ? 'Gata' : 'Editează'}</span>
                        </button>
                        <CopyBtn
                          name={f.label}
                          done={copied(f.id)}
                          onCopy={() => onCopy(f.id, value)}
                          track={trackAttrs('text_copy', { bill_id: bill.id, field: f.track, edited: value === c.senatForm[f.id] ? 'no' : 'yes' })}
                        />
                      </div>
                    </div>
                    <CopyFailed show={failed(f.id)} />
                    {isEditing ? (
                      f.max > 50 ? (
                        <textarea rows={6} aria-label={f.label} value={value} onChange={(e) => set(e.target.value)} className={inputCls} />
                      ) : (
                        <input type="text" aria-label={f.label} value={value} onChange={(e) => set(e.target.value)} className={inputCls} />
                      )
                    ) : (
                      <p className="text-[15px] text-body prose-measure leading-relaxed select-all">{value}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* 2. E-mailul către comisiile care au proiectul */}
          {activeTab === 'email' &&
            (target.to.length === 0 ? (
              <p className="p-4 text-sm leading-6 text-body sm:p-6">
                <span className="font-semibold text-ink">Proiectul se dezbate acum la Camera Deputaților.</span> Nu știm încă ce comisie face raportul
                acolo, așa că nu avem o adresă sigură.{' '}
                {target.chamberSheet && (
                  <a href={target.chamberSheet} target="_blank" rel="noopener noreferrer" {...trackAttrs('official_source_open', { bill_id: bill.id, source: 'cdep_sheet' })} className={linkCls}>
                    Vezi fișa de pe cdep.ro
                    <ExternalLink className="ml-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden />
                  </a>
                )}
              </p>
            ) : (
              <div className="p-4 sm:p-6 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-2">
                    <h3 className="font-semibold text-base">{atSenate ? 'Către Senat' : 'Către Camera Deputaților'}</h3>
                    <p className="text-sm text-body prose-measure">
                      {emailNote}
                      {/* Senatul cere formularul ca opinia să fie luată în considerare (senat.ro/LegiProiect.aspx); e-mailul o completează. */}
                      {!closed && ' Ca opinia să fie luată în considerare, Senatul cere și formularul de la pasul 1.'}
                    </p>
                    {target.outdated && <p className="text-sm text-body prose-measure">{target.outdated}</p>}
                    <ul className="space-y-1 text-sm text-body">
                      {target.to.map((r) => (
                        <li key={r.email}>
                          {r.name}: <span className="inline-block font-mono text-xs text-muted">{r.email}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center">
                    <a
                      href={mailto}
                      {...trackAttrs('email_open', { bill_id: bill.id, institution: atSenate ? 'senat' : 'camera' })}
                      className="touch-target inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-on-brand font-semibold text-xs transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden />
                      <span>Scrie e-mailul</span>
                    </a>
                    <CopyBtn label="Copiază textul" done={copied('email')} onCopy={() => onCopy('email', email.body)} track={trackAttrs('text_copy', { bill_id: bill.id, field: 'email_body' })} />
                  </div>
                </div>
                <CopyFailed show={failed('email') || failed('subiect')} />

                <details className="group" open={failed('email') || failed('subiect')}>
                  <summary className="touch-target inline-flex cursor-pointer items-center text-xs font-medium text-muted hover:text-ink">Vezi subiectul și textul e-mailului ↓</summary>
                  <div className="mt-1 p-3.5 rounded-xl bg-sunken border border-line space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-line">
                      <span className="font-semibold">
                        Subiect: <span className="select-all">{email.subject}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onCopy('subiect', email.subject)}
                        {...trackAttrs('text_copy', { bill_id: bill.id, field: 'email_subject' })}
                        className="touch-target underline font-semibold shrink-0 cursor-pointer"
                      >
                        {copied('subiect') ? 'Copiat' : 'Copiază subiectul'}
                      </button>
                    </div>
                    <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed max-h-60 overflow-y-auto select-all">{email.body}</pre>
                  </div>
                </details>
              </div>
            ))}

          {/* 3. Postarea și primul comentariu */}
          {activeTab === 'share' && (
            <div className="divide-y divide-line">
              {(
                [
                  { id: 'social-post', field: 'social_post', title: '1. Postarea, fără linkuri', text: socialPost },
                  { id: 'social-comment', field: 'social_comment', title: '2. Primul comentariu, cu linkurile', text: firstComment },
                ] as const
              ).map((s) => (
                <div key={s.id} className="p-4 sm:p-6 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-sm">{s.title}</div>
                    <CopyBtn name={s.title} done={copied(s.id)} onCopy={() => onCopy(s.id, s.text)} track={trackAttrs('text_copy', { bill_id: bill.id, field: s.field })} />
                  </div>
                  <CopyFailed show={failed(s.id)} />
                  <pre className="whitespace-pre-wrap break-words font-sans text-sm text-body prose-measure leading-relaxed bg-sunken p-3.5 rounded-xl select-all">{s.text}</pre>
                </div>
              ))}
            </div>
          )}
          <p role="status" className="sr-only">
            {copy?.ok ? 'Textul a fost copiat.' : ''}
          </p>
        </section>
      )}

      {between}

      {/* 2. 3-AI COUNCIL AUDIT (Clean Segmented Switcher — No 3-screen mobile stack) */}
      <section id="audit-ai" className="scroll-mt-24 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-normal">
              Auditul AI (Gemini + Claude + ChatGPT)
            </h2>
            <p className="text-sm text-body">
              Fiecare model a analizat independent textul legii și expunerea de motive. Selectează un model pentru a-i citi concluziile.
            </p>
          </div>
          <span className="text-xs font-mono text-muted tabular-nums">
            Consens: {fmt(c.riskScore)}/10
          </span>
        </div>

        <div className="rounded-2xl bg-surface border border-line overflow-hidden">
          {/* Model Selector Bar */}
          <div
            role="tablist"
            aria-label="Modele AI"
            className="grid grid-cols-3 border-b border-line bg-sunken/70 text-xs sm:text-sm"
          >
            {(['agy', 'claude', 'codex'] as const).map((key) => {
              const m = bill.analysis.council[key];
              const meta = MODELS.find((x) => x.key === key)!;
              const selected = activeAi === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveAi(key)}
                  {...trackAttrs('ai_model_view', { bill_id: bill.id, model: key })}
                  className={`touch-target p-3 sm:p-4 text-left border-b-2 transition-colors cursor-pointer ${
                    selected
                      ? 'border-brand bg-surface font-semibold'
                      : 'border-transparent text-muted hover:text-ink'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold">{meta.name}</span>
                    <span className="tabular-nums text-xs px-1.5 py-0.5 rounded bg-sunken text-ink">
                      {fmt(m.riskScore)}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted truncate mt-0.5 hidden sm:block">
                    {modelFullName(key, m?.modelId)}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Raportul modelului ales */}
          <div className="p-5 sm:p-6 space-y-5">
            <div className={`flex flex-wrap items-center justify-between gap-2 ${answered ? 'border-b border-line pb-3' : ''}`}>
              <div>
                <div className="font-semibold text-base">
                  {modelFullName(activeAi, currentModel?.modelId)}
                </div>
                <div className="text-xs text-muted">
                  {MODELS.find((x) => x.key === activeAi)!.vendor}
                </div>
              </div>
              {answered && (
                <span className="font-semibold text-sm tabular-nums">
                  Scor risc: {fmt(currentModel.riskScore)} / 10
                </span>
              )}
            </div>

            {!answered ? (
              <p className="text-[15px] leading-7 text-body">
                {MODELS.find((x) => x.key === activeAi)!.name} n-a răspuns încă la acest proiect. Scorul comun e făcut doar din răspunsurile primite.
              </p>
            ) : (
              <>
              <p className="text-base font-semibold leading-snug prose-measure">
                {currentModel.verdictShort}
              </p>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-ink">
                  Ce a găsit în textul oficial
                </h3>
                <ul className="space-y-2 text-[15px] text-body prose-measure">
                  {(currentModel.keyFindings ?? []).map((kf, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-muted" />
                      <span>{kf}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-line text-sm">
                {/* Un model poate lăsa o notă goală (ChatGPT la B576/2026): fără text, fără titlu. */}
                {[
                  ['Capcană ascunsă sesizată', currentModel.blindSpotsCaught],
                  ['Notă de constituționalitate', currentModel.constitutionalityNote],
                  ['Drept UE & proporționalitate', currentModel.euLawNote],
                ]
                  .filter(([, text]) => text?.trim())
                  .map(([title, text]) => (
                    <div key={title} className="space-y-1">
                      <div className="font-semibold text-xs text-ink">{title}</div>
                      <p className="text-body text-xs sm:text-sm leading-relaxed">{text}</p>
                    </div>
                  ))}
              </div>
              </>
            )}
          </div>
        </div>

        <ReportIssue billId={bill.id} target={answered ? activeAi : 'consensus'} />
      </section>
    </div>
  );
}
