'use client';

import { useState } from 'react';
import Link from '@/components/site/Link';
import { Bookmark, BookmarkCheck, CircleAlert } from 'lucide-react';
import { addFollow, markSeen, removeFollow, snapshotOf } from '@/lib/follow';
import { loadFollowState, updateList, useFollowed } from '@/lib/useFollowed';
import { todayISO } from '@/lib/format';
import { track } from '@/lib/analytics';
import { useAnchoredPopover } from '@/components/useAnchoredPopover';
import { PopoverSheet } from '@/components/PopoverSheet';
import { btnSecondary } from '@/components/ui';

// „Urmărește” din antetul unui proiect (/legi/[slug], /camera/[slug]), lângă „Trimite”: pune proiectul în lista din
// acest browser (src/lib/useFollowed.ts), apoi îi adaugă instantaneul din /urmarite/stare.json (stadiul, termenele, pașii
// oficiali de azi), ca /urmarite să spună ce s-a schimbat de atunci. Dacă starea nu se încarcă, proiectul rămâne în listă
// fără instantaneu și /urmarite pornește de la starea din ziua primei vizite. Nu e rezumatul pe e-mail (FollowLine, la
// finalul analizei): aici nu pleacă nimic spre server.

// Aceleași clase ca butoanele lui ShareBill, ca rândul să arate unitar.
const base = 'inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-3.5 text-sm font-semibold text-ink transition-colors';
const rest = 'border-line-strong bg-surface hover:border-muted hover:bg-sunken';
const on = 'border-brand bg-brand-soft';

type Result = 'saved' | 'failed' | 'removed' | 'remove_failed' | null;

export default function FollowBill({ slug, billId, className = '' }: { slug: string; billId: string; className?: string }) {
  const { list } = useFollowed();
  const following = list.items.some((i) => i.slug === slug);
  const [result, setResult] = useState<Result>(null);
  const { id, btn, pop } = useAnchoredPopover();

  const toggle = () => {
    if (following) {
      const ok = updateList((l) => removeFollow(l, slug));
      setResult(ok ? 'removed' : 'remove_failed');
      // Evenimentul pleacă doar după ce lista chiar s-a schimbat; parametrul e doar numărul proiectului, niciodată lista.
      if (ok) track('bill_unfollow', { bill_id: billId });
      else pop.current?.showPopover();
      return;
    }
    const at = todayISO();
    const ok = updateList((l) => addFollow(l, slug, at, null));
    setResult(ok ? 'saved' : 'failed');
    pop.current?.showPopover();
    if (!ok) return;
    track('bill_follow', { bill_id: billId });
    loadFollowState()
      .then((state) => {
        const entry = state.bills[slug];
        if (!entry) return;
        // Doar dacă proiectul e tot în listă și încă fără instantaneu (între timp putea fi scos sau văzut pe /urmarite).
        updateList((l) => (l.items.some((i) => i.slug === slug && !i.seen) ? markSeen(l, { [slug]: snapshotOf(entry, at) }) : l));
      })
      .catch(() => {
        // Rămâne fără instantaneu; vezi mai sus.
      });
  };

  const failed = result === 'failed' || result === 'remove_failed';
  return (
    <>
      <button ref={btn} type="button" onClick={toggle} aria-haspopup="dialog" className={`${base} ${following ? on : rest} ${className}`}>
        {following ? <BookmarkCheck className="h-4 w-4" aria-hidden /> : <Bookmark className="h-4 w-4 text-muted" aria-hidden />}
        {/* Cele două etichete ocupă același loc, ca butonul să nu-și schimbe lățimea. */}
        <span className="grid text-left">
          <span className={`col-start-1 row-start-1 ${following ? 'invisible' : ''}`} aria-hidden={following}>
            Urmărește
          </span>
          <span className={`col-start-1 row-start-1 ${following ? '' : 'invisible'}`} aria-hidden={!following}>
            Urmărit<span className="sr-only">: apasă ca să-l scoți din lista ta</span>
          </span>
        </span>
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {result === 'removed' ? 'Proiectul a fost scos din lista ta.' : ''}
      </span>
      <PopoverSheet
        id={id}
        pop={pop}
        title={failed ? 'Lista nu s-a putut salva' : 'Proiect urmărit'}
        icon={failed ? <CircleAlert className="h-4 w-4 text-muted" aria-hidden /> : <BookmarkCheck className="h-4 w-4 text-link" aria-hidden />}
      >
        {failed ? (
          <p className="text-[15px] leading-6 text-body">
            Browserul nu ne lasă să păstrăm lista pe acest dispozitiv: stocarea locală e blocată sau plină (se întâmplă în unele ferestre private).{' '}
            {result === 'failed' ? 'Proiectul nu a fost adăugat.' : 'Proiectul a rămas în listă.'}
          </p>
        ) : (
          <>
            <p className="text-[15px] leading-6 text-ink">Proiect salvat în lista ta. Lista rămâne doar în acest browser, fără cont.</p>
            <p className="mt-2 leading-6 text-body">
              Nu primești notificări: intră pe pagina „Proiecte urmărite” ca să vezi ce s-a schimbat de la ultima ta verificare: stadiul, pașii oficiali noi și
              termenele.
            </p>
            <Link href="/urmarite" className={`${btnSecondary} mt-4 min-h-11 w-full px-4 text-sm`}>
              Vezi lista ta
            </Link>
          </>
        )}
      </PopoverSheet>
    </>
  );
}
