import Link from '@/components/site/Link';
import { ExternalLink } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { ALERTS_LIVE, CONTACT_EMAIL, CONTENT_LICENSE, MODELS, SENAT_URL, SOURCE_URL } from '@/lib/site';
import { todayISO } from '@/lib/format';
import { ThemeSelect } from './ThemeControls';
import SyncedAt from './SyncedAt';

const linkCls = 'text-body transition-colors hover:text-ink hover:underline';

export default function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line bg-surface">
      <div className="mx-auto grid w-full max-w-[1240px] gap-10 px-4 py-12 sm:px-8 lg:grid-cols-12 lg:px-10">
        <div className="lg:col-span-5">
          <Link href="/" aria-label="destrajă.ro, pagina principală" className="inline-flex text-ink">
            <Logo className="h-11 w-auto" />
          </Link>
          <p className="mt-4 max-w-sm text-sm leading-6 text-muted">
            destrajă.ro: radarul cetățenesc al proiectelor de lege din Parlament: cele în consultare publică la Senat și cele în dezbatere la
            Camera Deputaților. Proiect civic independent; nu reprezentăm Parlamentul și nu lucrăm pentru niciun partid.
          </p>
          {/* Cine face site-ul: unii cititori credeau că e anonim. */}
          <p className="mt-3 max-w-sm text-sm leading-6 text-muted">
            Făcut și întreținut de <strong className="font-semibold text-body">Radu-Sebastian Amarie</strong>, ca proiect civic, cu ajutorul{' '}
            <Link href="/contributori" className="font-semibold text-body underline underline-offset-4 hover:text-ink">
              celor care au contribuit
            </Link>
            . Pentru un mesaj, îi poți scrie la{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-body underline underline-offset-4 hover:text-ink">
              {CONTACT_EMAIL}
            </a>{' '}
            sau{' '}
            <a href="https://www.facebook.com/raduamarie" target="_blank" rel="noopener" className="font-semibold text-body underline underline-offset-4 hover:text-ink">
              pe Facebook
            </a>
            .
          </p>
          <SyncedAt />
          {/* Alt proiect open source al autorului. Fără noreferrer, ca acolo să se vadă că vizitatorii vin de aici. */}
          <p className="mt-6 max-w-sm text-sm leading-6 text-muted">
            Alt proiect open source al autorului:{' '}
            <a href="https://droneincidents.eu/" target="_blank" rel="noopener" className="font-semibold text-body underline underline-offset-4 hover:text-ink">
              droneincidents.eu
            </a>
            , registrul dronelor venite din afara Uniunii care au ajuns în țările UE în 2026: incursiuni, doborâri și epave, cu hartă și cronologie.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-8 text-sm sm:grid-cols-3 lg:col-span-7">
          <div>
            <h2 className="text-sm font-semibold text-ink">Site</h2>
            <ul className="mt-3 space-y-2">
              <li><Link href="/termene" className={linkCls}>Unde poți interveni</Link></li>
              <li><Link href="/senat" className={linkCls}>Senat</Link></li>
              <li><Link href="/camera" className={linkCls}>Camera Deputaților</Link></li>
              <li><Link href="/guvern" className={linkCls}>Proiecte la ministere</Link></li>
              <li><Link href="/ordonante" className={linkCls}>Ordonanțe de urgență</Link></li>
              <li><Link href="/agenda" className={linkCls}>Agenda Parlamentului</Link></li>
              <li><Link href="/parlamentari" className={linkCls}>Parlamentari</Link></li>
              <li><Link href="/uitate" className={linkCls}>Proiecte uitate</Link></li>
              <li><a href="/acte" className={linkCls}>Caută o lege</a></li>
              <li><Link href="/monitorul-oficial" className={linkCls}>Monitorul Oficial, în cifre</Link></li>
              <li><Link href="/trimiteri" className={linkCls}>Trimiteri rupte</Link></li>
              <li><Link href="/presa" className={linkCls}>Presă și date</Link></li>
              <li><Link href="/mcp" className={linkCls}>Conectează-ți AI-ul (MCP)</Link></li>
              <li><Link href="/metodologie" className={linkCls}>Metodologie</Link></li>
              <li><Link href="/noutati" className={linkCls}>Ce e nou</Link></li>
              <li><Link href="/urmarite" className={linkCls}>Proiecte urmărite</Link></li>
              {ALERTS_LIVE && <li><Link href="/abonare" className={linkCls}>Alerte pe e-mail</Link></li>}
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-ink">Surse oficiale</h2>
            <ul className="mt-3 space-y-2">
              <li>
                <a href={SENAT_URL} target="_blank" rel="noopener noreferrer" className={`${linkCls} inline-flex items-center gap-1`}>
                  Proiecte pe senat.ro <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </li>
              <li>
                <a href={`https://www.cdep.ro/ords/pls/proiecte/upl_pck2015.lista?cam=2&anp=${todayISO().slice(0, 4)}`} target="_blank" rel="noopener noreferrer" className={`${linkCls} inline-flex items-center gap-1`}>
                  Proiecte pe cdep.ro <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </li>
              <li>
                <a href="https://www.ces.ro" target="_blank" rel="noopener noreferrer" className={`${linkCls} inline-flex items-center gap-1`}>
                  Consiliul Economic și Social <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </li>
            </ul>
            <h2 className="mt-6 text-sm font-semibold text-ink">Analiză</h2>
            <p className="mt-2 text-muted">{MODELS.map((m) => m.name).join(' · ')}</p>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <h2 className="text-sm font-semibold text-ink">Confidențialitate</h2>
            <ul className="mt-3 space-y-2">
              <li><Link href="/confidentialitate" className={linkCls}>Politica de confidențialitate</Link></li>
              <li><Link href="/confidentialitate#alegerea-ta" className={linkCls}>Setări statistici</Link></li>
            </ul>
            <h2 className="mt-6 text-sm font-semibold text-ink">Tema</h2>
            <div className="mt-2">
              <ThemeSelect />
            </div>
          </div>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto w-full max-w-[1240px] space-y-1 px-4 py-5 text-xs leading-5 text-muted sm:px-8 lg:px-10">
          <p>Analizele sunt generate cu AI și pot conține erori. Nu sunt consultanță juridică; verifică întotdeauna textul oficial pe senat.ro sau cdep.ro.</p>
          <p>
            Analizele și datele sunt sub licența{' '}
            <a href={CONTENT_LICENSE.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink">
              {CONTENT_LICENSE.name}
            </a>
            : preia-le liber, cu sursa și linkul la destrajă.ro.{' '}
            <Link href="/presa#citare" className="underline underline-offset-2 hover:text-ink">
              Cum ne citezi
            </Link>
            {SOURCE_URL && (
              <>
                {' · '}
                <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink">
                  Codul sursă
                </a>
              </>
            )}
          </p>
        </div>
      </div>
    </footer>
  );
}
