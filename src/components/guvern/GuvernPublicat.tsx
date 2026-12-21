import Link from '@/components/site/Link';
import type { GuvernProject } from '@/lib/guvern';
import { actName, gazette } from '@/lib/guvern-shared';
import { formatDateRo } from '@/lib/format';
import { trackAttrs } from '@/lib/analytics';
import { btnPrimary, linkCls } from '@/components/ui';

/**
 * Sus, pe pagina unui proiect care a apărut în Monitorul Oficial: ce act a devenit, unde e publicat și că nu se mai pot
 * trimite propuneri. `ougPage`: ordonanța are pagina și analiza ei la /ordonante.
 */
export default function GuvernPublicat({ p, analysed, ougPage }: { p: GuvernProject; analysed: boolean; ougPage: boolean }) {
  const act = p.publicatCa!;
  const oug = act.slug.startsWith('oug-');
  // Un termen estimat de noi nu e al ministerului: nu spunem că actul a apărut „înainte” de el.
  const early = !p.termenEstimat && act.mo.data <= p.termen;
  return (
    <section aria-labelledby="publicat" className="mt-4 rounded-xl bg-sunken p-4 sm:p-5">
      <h2 id="publicat" className="text-[15px] font-semibold text-ink">
        Publicat în Monitorul Oficial: {actName(act)}
      </h2>
      <p className="mt-1.5 text-[15px] leading-7 text-body">
        Proiectul a apărut în {gazette(act)}
        {early && `, înainte de termenul pentru propuneri (${formatDateRo(p.termen)})`}. Nu se mai pot trimite propuneri.
        {oug && ' Ordonanța ajunge la Parlament, care o poate aproba, modifica sau respinge prin lege.'}
        {analysed && ' Analiza de mai jos a citit proiectul din consultare; actul publicat poate fi diferit.'}
      </p>
      <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px]">
        <a href={`/acte/${act.slug}`} {...trackAttrs('official_source_open', { bill_id: p.slug, source: 'published_act' })} className={`${btnPrimary} min-h-11 w-full px-4 text-sm sm:w-auto`}>
          Citește actul publicat
        </a>
        {ougPage && (
          <Link href={`/ordonante/${act.slug}`} className={linkCls}>
            Analiza ordonanței publicate
          </Link>
        )}
      </p>
    </section>
  );
}
