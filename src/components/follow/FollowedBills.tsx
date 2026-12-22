'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from '@/components/site/Link';
import { BookmarkPlus, CalendarPlus, Check, Link2 } from 'lucide-react';
import {
  type Changes,
  type FollowDeadline,
  type FollowEntry,
  type FollowManifest,
  type FollowedItem,
  type Snapshot,
  deadlineIcs,
  deadlineText,
  detectChanges,
  listHash,
  markSeen,
  mergeSlugs,
  parseHash,
  removeFollow,
  snapshotOf,
  upcoming,
} from '@/lib/follow';
import { loadFollowState, storageWorks, updateList, useFollowed } from '@/lib/useFollowed';
import { countWord, formatDateRo, todayISO } from '@/lib/format';
import { copyText } from '@/lib/export';
import { track } from '@/lib/analytics';
import { SITE_URL } from '@/lib/site';
import { EmptyState, RiskChip, btnPrimary, linkCls, panel } from '@/components/ui';

// Lista de pe /urmarite: proiectele din localStorage (src/lib/useFollowed.ts) și starea lor din /urmarite/stare.json,
// cu ce s-a schimbat de la ultima verificare (src/lib/follow.ts). Instantaneul înaintează doar când cititorul apasă
// „Marchează ca văzut”; deschiderea paginii nu schimbă nimic, în afară de proiectele încă nevăzute în acest browser
// (adăugate din linkul listei), care pornesc de la starea de azi.

// Lista din linkul de rezervă (#p=…) se citește când se încarcă modulul, înainte de statistici, și se scoate imediat din
// adresă: altfel ar ajunge în adresa paginii trimisă la Google Analytics. O navigare din site o prinde efectul de mai jos.
let fromLink: string[] | null = null;
if (typeof window !== 'undefined') {
  fromLink = parseHash(window.location.hash);
  if (fromLink) clearHash();
}

function clearHash() {
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
}

// Ca la ShareBill: culorile stau separat de rest, ca starea „Copiat” să nu se bată în CSS cu cea obișnuită.
const btnBase = 'inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3.5 text-sm font-semibold text-ink transition-colors';
const btnRest = 'border-line-strong bg-surface hover:border-muted hover:bg-sunken';
const smallBtn = `${btnBase} ${btnRest}`;

/** „azi”, „mâine”, „peste 5 zile”. */
function inDays(date: string, today: string) {
  const n = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5);
  return n <= 0 ? 'azi' : n === 1 ? 'mâine' : `peste ${countWord(n, 'zi', 'zile')}`;
}

function downloadIcs(slug: string, entry: FollowEntry, deadline: FollowDeadline) {
  const { filename, text } = deadlineIcs({ slug, billId: entry.id, title: entry.title, url: `${SITE_URL}${entry.url}`, deadline, stamp: new Date() });
  const href = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

type Load = 'idle' | 'loading' | 'ok' | 'error';
type Notice = { text: string; undo?: { item: FollowedItem; index: number } } | null;

export default function FollowedBills() {
  const { list, ready } = useFollowed();
  const [manifest, setManifest] = useState<FollowManifest | null>(null);
  const [load, setLoad] = useState<Load>('idle');
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<string[] | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [blocked, setBlocked] = useState(false);
  const today = useMemo(() => (ready ? todayISO() : ''), [ready]);

  useEffect(() => {
    const slugs = fromLink ?? parseHash(window.location.hash);
    fromLink = null;
    if (slugs) {
      clearHash();
      setPending(slugs);
    }
    setBlocked(!storageWorks());
  }, []);

  // Starea se cere doar când e ceva de arătat.
  const need = list.items.length > 0 || pending !== null;
  useEffect(() => {
    if (!need || manifest) return;
    let gone = false;
    setLoad('loading');
    loadFollowState()
      .then((m) => {
        if (gone) return;
        setManifest(m);
        setLoad('ok');
      })
      .catch(() => !gone && setLoad('error'));
    return () => {
      gone = true;
    };
  }, [need, manifest, attempt]);

  // Proiectele fără instantaneu (venite din link) pornesc de la starea de azi: nimic „nou” la prima vedere în acest browser.
  useEffect(() => {
    if (!manifest || !today) return;
    const start: Record<string, Snapshot> = {};
    for (const i of list.items) if (!i.seen && manifest.bills[i.slug]) start[i.slug] = snapshotOf(manifest.bills[i.slug], today);
    if (Object.keys(start).length) updateList((l) => markSeen(l, start));
  }, [manifest, list, today]);

  const rows = useMemo(
    () =>
      list.items
        .map((item, index) => {
          const entry = manifest?.bills[item.slug] ?? null;
          const changes = entry && item.seen && today ? detectChanges(item.seen, entry, today) : null;
          return { item, index, entry, changes };
        })
        // Întâi cele cu noutăți; altfel ordinea listei (cele urmărite mai de curând sus).
        .sort((a, b) => Number(Boolean(b.changes?.any)) - Number(Boolean(a.changes?.any)) || a.index - b.index),
    [list, manifest, today],
  );
  const withChanges = rows.filter((r) => r.changes?.any);

  const failed = () => setNotice({ text: 'Lista nu s-a putut salva în acest browser: stocarea locală e blocată sau plină.' });

  const seeAll = (slugs: string[]) => {
    const snaps: Record<string, Snapshot> = {};
    for (const s of slugs) if (manifest?.bills[s]) snaps[s] = snapshotOf(manifest.bills[s], today);
    if (!updateList((l) => markSeen(l, snaps))) failed();
    else setNotice(null);
  };

  const remove = (item: FollowedItem, index: number, billId: string) => {
    if (!updateList((l) => removeFollow(l, item.slug))) return failed();
    track('bill_unfollow', { bill_id: billId });
    setNotice({ text: `Ai scos ${billId} din listă.`, undo: { item, index } });
  };

  const undo = (u: NonNullable<Notice>['undo']) => {
    if (!u) return;
    const ok = updateList((l) => {
      if (l.items.some((i) => i.slug === u.item.slug)) return l;
      const items = [...l.items];
      items.splice(Math.min(u.index, items.length), 0, u.item);
      return { v: 1, items };
    });
    if (!ok) return failed();
    setNotice(null);
  };

  if (!ready) return <div className="h-40 rounded-2xl border border-dashed border-line-strong" aria-hidden />;

  return (
    <div>
      {blocked && (
        <p className="mb-6 rounded-xl bg-sunken px-4 py-3 text-[15px] leading-6 text-body">
          Browserul tău nu ne lasă să păstrăm date pe acest dispozitiv (se întâmplă în unele ferestre private), așa că lista nu se poate salva aici.
        </p>
      )}

      {pending && load !== 'loading' && load !== 'idle' && (
        <ImportPanel
          pending={pending}
          manifest={manifest}
          have={new Set(list.items.map((i) => i.slug))}
          onAdd={(slugs) => {
            const ok = updateList((l) => mergeSlugs(l, slugs, today).list);
            setPending(null);
            if (!ok) return failed();
            setNotice({ text: `Am adăugat ${countWord(slugs.length, 'proiect', 'proiecte')} în lista ta.` });
          }}
          onClose={() => setPending(null)}
        />
      )}

      <p role="status" aria-live="polite" className={notice ? 'mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-sunken px-4 py-3 text-[15px] leading-6 text-body' : 'sr-only'}>
        {notice?.text}
        {notice?.undo && (
          <button type="button" onClick={() => undo(notice.undo)} className={`${linkCls} min-h-11 cursor-pointer`}>
            Anulează
          </button>
        )}
      </p>

      {list.items.length === 0 ? (
        <EmptyState
          title="Nu urmărești încă niciun proiect"
          text="Pe pagina unui proiect de lege, apasă „Urmărește”, sus, lângă „Trimite”. Proiectul apare aici, cu ce s-a schimbat de la ultima ta verificare: stadiul, pașii oficiali noi și termenele."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/senat#legi" className={smallBtn}>
                Proiectele de la Senat
              </Link>
              <Link href="/camera" className={smallBtn}>
                Proiectele de la Cameră
              </Link>
            </div>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <p className="text-[15px] text-body">
              <span className="font-semibold tabular-nums text-ink">{countWord(list.items.length, 'proiect urmărit', 'proiecte urmărite')}</span>
              {load === 'ok' && (withChanges.length ? `, ${withChanges.length} cu noutăți` : ', nimic nou de la ultima verificare')}
            </p>
            {withChanges.length > 1 && (
              <button type="button" onClick={() => seeAll(withChanges.map((r) => r.item.slug))} className={smallBtn}>
                <Check className="h-4 w-4" aria-hidden />
                Marchează tot ca văzut
              </button>
            )}
          </div>

          {load === 'error' && (
            <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl bg-sunken px-4 py-3 text-[15px] leading-6 text-body">
              Nu am putut încărca starea proiectelor. Verifică legătura la internet.
              <button
                type="button"
                onClick={() => {
                  setLoad('idle');
                  setAttempt((n) => n + 1);
                }}
                className={smallBtn}
              >
                Încearcă din nou
              </button>
            </div>
          )}

          <ul className="mt-6 space-y-4">
            {rows.map(({ item, index, entry, changes }) => (
              <li key={item.slug}>
                <BillRow
                  item={item}
                  entry={entry}
                  changes={changes}
                  loading={load === 'loading' || load === 'idle'}
                  today={today}
                  onSeen={() => seeAll([item.slug])}
                  onRemove={() => remove(item, index, entry?.id ?? item.slug)}
                />
              </li>
            ))}
          </ul>

          <Backup slugs={list.items.map((i) => i.slug)} />
        </>
      )}
    </div>
  );
}

function BillRow({
  item,
  entry,
  changes,
  loading,
  today,
  onSeen,
  onRemove,
}: {
  item: FollowedItem;
  entry: FollowEntry | null;
  changes: Changes | null;
  loading: boolean;
  today: string;
  onSeen: () => void;
  onRemove: () => void;
}) {
  const next = entry ? upcoming(entry.deadlines, today) : [];
  return (
    <article className={`${panel} p-5 sm:p-6`} aria-labelledby={`u-${item.slug}`}>
      {entry ? (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            {entry.risk && <RiskChip level={entry.risk} />}
            <span className="tabular-nums text-muted">{entry.id}</span>
          </div>
          <h2 id={`u-${item.slug}`} className="font-display mt-2 text-[1.3rem] font-normal leading-[1.25] tracking-[-0.015em]">
            <Link href={entry.url} className="text-ink decoration-1 underline-offset-4 hover:underline">
              {entry.title}
            </Link>
          </h2>
          <p className="mt-2 text-sm leading-6 text-body">
            <span className="text-muted">Stadiul:</span> {entry.status}
            {entry.last && <span className="text-muted"> · ultimul pas oficial pe {formatDateRo(entry.last)}</span>}
          </p>

          {changes?.any && item.seen ? (
            <ChangesBlock changes={changes} seenAt={item.seen.at} url={entry.url} onSeen={onSeen} />
          ) : (
            item.seen && <p className="mt-3 text-sm text-muted">Nimic nou de la ultima verificare, din {formatDateRo(item.seen.at)}.</p>
          )}

          {next.length > 0 && (
            <ul className="mt-4 divide-y divide-line border-t border-line" aria-label="Termene">
              {next.map((d) => {
                const t = deadlineText(d);
                return (
                  <li key={`${d.type}-${d.chamber}`} className="flex flex-col gap-2 py-3 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <div className="text-sm leading-6">
                      <p className="font-semibold tabular-nums text-ink">
                        {formatDateRo(d.date)} <span className="font-normal text-muted">· {inDays(d.date, today)}</span>
                      </p>
                      <p className="text-body">
                        {t.title}. <span className="text-muted">{t.note}</span>
                      </p>
                    </div>
                    <button type="button" onClick={() => downloadIcs(item.slug, entry, d)} className={`${smallBtn} self-start sm:self-auto`}>
                      <CalendarPlus className="h-4 w-4 text-muted" aria-hidden />
                      Adaugă în calendar
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : (
        <>
          <h2 id={`u-${item.slug}`} className="font-semibold tabular-nums text-ink">
            {item.slug}
          </h2>
          <p className="mt-1 text-sm leading-6 text-muted">{loading ? 'Se încarcă starea proiectului…' : 'Nu găsim acest proiect în datele de azi.'}</p>
        </>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line pt-3 text-sm text-muted">
        <span>Urmărit din {formatDateRo(item.followedAt)}</span>
        <button type="button" onClick={onRemove} className="inline-flex min-h-11 cursor-pointer items-center underline-offset-4 hover:text-ink hover:underline">
          Nu mai urmări<span className="sr-only"> {entry?.id ?? item.slug}</span>
        </button>
      </div>
    </article>
  );
}

function ChangesBlock({ changes, seenAt, url, onSeen }: { changes: Changes; seenAt: string; url: string; onSeen: () => void }) {
  const total = changes.events.length + changes.more;
  return (
    <div className="mt-4 rounded-xl bg-brand-soft p-4">
      <p className="text-sm font-semibold text-ink">Nou de la ultima verificare, din {formatDateRo(seenAt)}</p>
      <ul className="mt-2 space-y-2 text-sm leading-6 text-body">
        {changes.stage && (
          <li>
            <span className="font-semibold text-ink">Stadiul:</span> {changes.stage.from} <span aria-hidden>→</span>
            <span className="sr-only">acum:</span> <span className="text-ink">{changes.stage.to}</span>
          </li>
        )}
        {total > 0 && (
          <li>
            <span className="font-semibold text-ink">{countWord(total, 'pas oficial nou', 'pași oficiali noi')}</span>
            {changes.events.length > 0 && (
              <ul className="mt-1 space-y-1">
                {changes.events.map((e) => (
                  <li key={e.id} className="flex flex-col sm:flex-row sm:gap-3">
                    <span className="shrink-0 text-xs leading-6 tabular-nums text-muted">{formatDateRo(e.date)}</span>
                    <span>{e.text}</span>
                  </li>
                ))}
              </ul>
            )}
            {changes.more > 0 && (
              <p className="mt-1">
                {changes.events.length ? `Și încă ${countWord(changes.more, 'pas mai vechi', 'pași mai vechi')}, ` : 'Toți '}
                <Link href={url} className={linkCls}>
                  pe pagina proiectului
                </Link>
                .
              </p>
            )}
          </li>
        )}
        {changes.deadlines.map((c) => {
          const t = deadlineText(c.deadline);
          return (
            <li key={`${c.deadline.type}-${c.deadline.chamber}`}>
              <span className="font-semibold text-ink">{c.kind === 'new' ? 'Termen nou:' : 'Termen mutat:'}</span> {t.title},{' '}
              {c.from ? (
                <>
                  de pe {formatDateRo(c.from)} pe <span className="tabular-nums text-ink">{formatDateRo(c.deadline.date)}</span>
                </>
              ) : (
                <span className="tabular-nums text-ink">{formatDateRo(c.deadline.date)}</span>
              )}
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={onSeen} className={`${smallBtn} mt-3`}>
        <Check className="h-4 w-4" aria-hidden />
        Marchează ca văzut
      </button>
    </div>
  );
}

function ImportPanel({
  pending,
  manifest,
  have,
  onAdd,
  onClose,
}: {
  pending: string[];
  manifest: FollowManifest | null;
  have: Set<string>;
  onAdd: (slugs: string[]) => void;
  onClose: () => void;
}) {
  // Cu starea încărcată, doar proiectele pe care le avem; fără ea, tot ce arată a număr de proiect.
  const known = manifest ? pending.filter((s) => manifest.bills[s]) : pending;
  const unknown = pending.length - known.length;
  const add = known.filter((s) => !have.has(s));
  const ids = add.map((s) => manifest?.bills[s]?.id ?? s);
  return (
    <section aria-labelledby="din-link" className={`${panel} mb-6 p-5 sm:p-6`}>
      <h2 id="din-link" className="flex items-center gap-2 font-semibold text-ink">
        <BookmarkPlus className="h-5 w-5 text-link" aria-hidden />
        Lista din linkul deschis
      </h2>
      {add.length === 0 ? (
        <p className="mt-2 text-[15px] leading-6 text-body">
          {known.length ? 'Toate proiectele din link sunt deja în lista ta.' : 'Linkul nu conține niciun proiect pe care să-l avem.'}
        </p>
      ) : (
        <>
          <p className="mt-2 text-[15px] leading-6 text-body">
            Linkul conține {countWord(pending.length, 'proiect', 'proiecte')}.{' '}
            {add.length === pending.length ? 'Niciunul nu e' : `${countWord(add.length, 'proiect nu e', 'proiecte nu sunt')}`} încă în lista ta din acest
            browser: <span className="tabular-nums text-ink">{ids.slice(0, 8).join(', ')}</span>
            {ids.length > 8 && ` și încă ${ids.length - 8}`}.
          </p>
          <p className="mt-2 text-sm leading-6 text-muted">
            Le adăugăm la lista de aici; proiectele pe care le urmărești deja rămân cum sunt, cu ce ai văzut ultima dată.
            {unknown > 0 && ` ${countWord(unknown, 'număr nu mai apare', 'numere nu mai apar')} în datele noastre și nu se adaugă.`}
          </p>
        </>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {add.length > 0 && (
          <button type="button" onClick={() => onAdd(add)} className={`${btnPrimary} min-h-11 px-4 text-sm`}>
            Adaugă-le în listă
          </button>
        )}
        <button type="button" onClick={onClose} className={smallBtn}>
          {add.length > 0 ? 'Nu acum' : 'Bine'}
        </button>
      </div>
    </section>
  );
}

function Backup({ slugs }: { slugs: string[] }) {
  const [url, setUrl] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => setUrl(`${window.location.origin}/urmarite${listHash(slugs)}`), [slugs]);
  const copy = async () => {
    if (await copyText(url)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };
  return (
    <section aria-labelledby="rezerva" className="mt-12 border-t border-line pt-6">
      <h2 id="rezerva" className="font-semibold text-ink">
        Păstrează lista și în altă parte
      </h2>
      <p className="mt-1 max-w-[68ch] text-sm leading-6 text-body">
        Linkul listei conține doar numerele proiectelor urmărite. Deschis pe alt dispozitiv sau după ce browserul a șters datele site-ului (Safari pe
        iPhone le poate șterge după 7 zile fără vizite), îți propune să le adaugi la loc. Pune-l în notițe sau trimite-l ție pe e-mail.
      </p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <button type="button" onClick={copy} className={`${btnBase} ${copied ? 'border-brand bg-brand-soft' : btnRest}`}>
          {copied ? <Check className="h-4 w-4" aria-hidden /> : <Link2 className="h-4 w-4 text-muted" aria-hidden />}
          <span className="grid text-left">
            <span className={`col-start-1 row-start-1 ${copied ? 'invisible' : ''}`}>Copiază linkul listei</span>
            <span className={`col-start-1 row-start-1 ${copied ? '' : 'invisible'}`} aria-hidden>
              Copiat
            </span>
          </span>
        </button>
        <code className="min-w-0 rounded-lg bg-sunken px-3 py-2 font-mono text-xs leading-5 text-body [overflow-wrap:anywhere]">{url}</code>
      </div>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? 'Linkul listei a fost copiat.' : ''}
      </span>
      <p className="mt-6 max-w-[68ch] text-sm leading-6 text-muted">
        „Adaugă în calendar” descarcă un singur eveniment, cu data de acum. Dacă termenul se mută, evenimentul din calendar nu se actualizează singur;
        aici vezi mereu data nouă.
      </p>
    </section>
  );
}
