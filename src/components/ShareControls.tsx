'use client';

import { useEffect, useState } from 'react';
import { Check, Link2, MessageCircle, Share2 } from 'lucide-react';
import { type ShareMessage, whatsappHref } from '@/lib/share';
import { copyText } from '@/lib/export';
import { trackAttrs } from '@/lib/analytics';
import { useAnchoredPopover } from '@/components/useAnchoredPopover';
import { PopoverSheet } from '@/components/PopoverSheet';

// Butoanele cu care trimiți o pagină cuiva: un proiect (ShareBill) sau un caz de pe /trimiteri (ShareCase).
// Pe telefon un singur buton, „Distribuie” (nu „Trimite”, ca să nu pară trimiterea opiniei la Senat), care deschide foaia de partajare a telefonului (navigator.share); fără ea, o foaie
// cu WhatsApp și „Copiază linkul”. Pe ecran lat, direct WhatsApp și „Copiază linkul”. Mesajul vine din src/lib/share.ts.
// Nimic nu se încarcă de la alții: WhatsApp e un link obișnuit, deschis doar la apăsare.

// Padding-ul, distanța și culorile stau separat de `base`: din două clase px-* (sau border-*) pe același buton câștigă
// ordinea din CSS, nu cea din cod.
const base = 'inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-lg border text-sm font-semibold text-ink transition-colors';
const rest = 'border-line-strong bg-surface hover:border-muted hover:bg-sunken';
const btn = `${base} ${rest} gap-2 px-3.5`;

export interface ShareControlsProps {
  msg: ShareMessage;
  /** Titlul dat foii de partajare a telefonului. */
  title: string;
  /** Titlul foii noastre: „Distribuie proiectul”. */
  sheet: string;
  /** Evenimentul din statistici și parametrii lui, fără canal. */
  event: string;
  params: Record<string, string>;
}

/** WhatsApp și „Copiază linkul”; „Copiat” ia locul etichetei fără să schimbe lățimea butonului. */
function Channels({ msg, event, params, copied, copy, full = false }: Pick<ShareControlsProps, 'msg' | 'event' | 'params'> & { copied: boolean; copy: () => void; full?: boolean }) {
  const wide = full ? 'w-full justify-center' : '';
  return (
    <>
      <a href={whatsappHref(msg.full)} target="_blank" rel="noopener noreferrer" {...trackAttrs(event, { ...params, channel: 'whatsapp' })} className={`${btn} ${wide}`}>
        <MessageCircle className="h-4 w-4 text-muted" aria-hidden />
        WhatsApp
        <span className="sr-only">(se deschide într-o filă nouă)</span>
      </a>
      <button type="button" onClick={copy} {...trackAttrs(event, { ...params, channel: 'copy' })} className={`${base} gap-2 px-3.5 ${wide} ${copied ? 'border-brand bg-brand-soft' : rest}`}>
        {copied ? <Check className="h-4 w-4" aria-hidden /> : <Link2 className="h-4 w-4 text-muted" aria-hidden />}
        <span className="grid text-left">
          <span className={`col-start-1 row-start-1 ${copied ? 'invisible' : ''}`}>Copiază linkul</span>
          <span className={`col-start-1 row-start-1 ${copied ? '' : 'invisible'}`} aria-hidden>
            Copiat
          </span>
        </span>
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? 'Linkul a fost copiat.' : ''}
      </span>
    </>
  );
}

export default function ShareControls({ msg, title, sheet, event, params }: ShareControlsProps) {
  const [native, setNative] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => setNative(typeof navigator.share === 'function'), []);
  useEffect(() => setCopied(false), [msg.url]);
  const copy = async () => {
    if (await copyText(msg.url)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };
  const { id, btn: anchor, pop } = useAnchoredPopover();
  const open = async () => {
    if (native) {
      try {
        // Linkul separat: aplicațiile îl pun singure sub text, iar unele (WhatsApp, Telegram) îi arată și imaginea.
        await navigator.share({ title, text: msg.text, url: msg.url });
        return;
      } catch (e) {
        // Închisă de vizitator: nimic de făcut. Altă eroare (de pildă fără permisiune în iframe): foaia noastră.
        if ((e as DOMException)?.name === 'AbortError') return;
      }
    }
    pop.current?.showPopover();
  };
  const channels = { msg, event, params, copied, copy };
  return (
    <>
      {/* Telefon: un singur buton. */}
      <span className="contents sm:hidden">
        <button
          ref={anchor}
          type="button"
          onClick={open}
          aria-haspopup={native ? undefined : 'dialog'}
          {...trackAttrs(event, { ...params, channel: native ? 'native' : 'menu' })}
          className={`${base} ${rest} gap-1.5 px-2.5`}
        >
          <Share2 className="h-4 w-4 text-muted" aria-hidden />
          Distribuie
        </button>
        <PopoverSheet id={id} pop={pop} title={sheet} icon={<Share2 className="h-4 w-4 text-muted" aria-hidden />}>
          <p className="rounded-xl bg-sunken px-4 py-3 text-[15px] leading-6 text-body">
            {msg.text} <span className="text-link [overflow-wrap:anywhere]">{msg.url.replace(/^https:\/\//, '')}</span>
          </p>
          <div className="mt-4 grid gap-2">
            <Channels {...channels} full />
          </div>
        </PopoverSheet>
      </span>
      {/* Ecran lat: direct canalele. */}
      <span className="hidden items-center gap-2 sm:inline-flex">
        <Channels {...channels} />
      </span>
    </>
  );
}
