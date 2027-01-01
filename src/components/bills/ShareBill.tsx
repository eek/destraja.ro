'use client';

import { useEffect, useState } from 'react';
import { type ShareInput, shareMessage } from '@/lib/share';
import { todayISO } from '@/lib/format';
import ShareControls from '@/components/ShareControls';

// Trimite pagina unui proiect (/legi/[slug], /camera/[slug]): sus, lângă „Toate proiectele”, și la finalul analizei.

type Place = 'header' | 'end';

function Controls({ share, billId, builtOn, place }: { share: ShareInput; billId: string; builtOn: string; place: Place }) {
  // Ziua de azi după hidratare: consultarea poate să se fi încheiat între timp; până atunci, linkul e cel de pe server, fără nepotrivire la hidratare.
  const [today, setToday] = useState(builtOn);
  useEffect(() => setToday(todayISO()), []);
  return <ShareControls msg={shareMessage(share, today)} title={share.title} sheet="Distribuie proiectul" event="bill_share" params={{ bill_id: billId, place }} />;
}

/**
 * Sus, doar butoanele. Pe telefon stă pe rândul cu „Toate proiectele” (antetul proiectului e deja plin până la titlu), pe
 * ecran lat în colțul antetului, pe rândul insignei de risc: pagina pune două, fiecare ascunsă pe lățimea celeilalte.
 */
export function ShareBillButtons({ share, billId, builtOn, className = '' }: { share: ShareInput; billId: string; builtOn: string; className?: string }) {
  return (
    <div role="group" aria-label="Distribuie proiectul" className={`items-center gap-2 ${className}`}>
      <Controls share={share} billId={billId} builtOn={builtOn} place="header" />
    </div>
  );
}

/** La finalul analizei: o invitație scurtă, sub o linie subțire. */
export default function ShareBill({ share, billId, builtOn, className = 'mt-12' }: { share: ShareInput; billId: string; builtOn: string; className?: string }) {
  return (
    <aside aria-labelledby="trimite" className={`${className} flex flex-col gap-4 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between`}>
      <div>
        <h2 id="trimite" className="font-semibold text-ink">
          Îl știi pe cineva pe care îl privește?
        </h2>
        <p className="mt-1 text-sm leading-6 text-body">Trimite-i proiectul: mesajul e gata scris, cu linkul la pagina asta.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Controls share={share} billId={billId} builtOn={builtOn} place="end" />
      </div>
    </aside>
  );
}
