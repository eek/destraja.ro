import Link from '@/components/site/Link';
import { btnSecondary } from '@/components/ui';

/** „Cum intervii”: cele patru feluri de termen din lista de pe /termene, pe scurt, cu legăturile spre listele întregi. */
export default function HowToAct({ className = '' }: { className?: string }) {
  return (
    <aside aria-labelledby="cum-intervii" className={`grid gap-5 rounded-[18px] bg-sunken p-6 ${className}`}>
      <h2 id="cum-intervii" className="font-display text-[1.35rem] font-semibold text-ink">
        Cum intervii
      </h2>
      <div>
        <h3 className="text-[15.5px] font-bold text-ink">La Senat: consultarea publică</h3>
        <p className="mt-1 text-[15px] leading-relaxed text-body">
          Oricine poate trimite o opinie cât timp consultarea e deschisă. Pe pagina proiectului găsești textul gata făcut pentru formularul Senatului și un memoriu .docx.
        </p>
      </div>
      <div>
        <h3 className="text-[15.5px] font-bold text-ink">La Cameră: consultarea publică</h3>
        <p className="mt-1 text-[15px] leading-relaxed text-body">
          Când Camera e prima care dezbate un proiect, oricine poate trimite o propunere până la termen, printr-un formular de pe cdep.ro. Butonul e pe pagina proiectului.
        </p>
      </div>
      <div>
        <h3 className="text-[15.5px] font-bold text-ink">La Cameră: amendamentele</h3>
        <p className="mt-1 text-[15px] leading-relaxed text-body">
          Amendamentele le depun deputații, în comisia care face raportul. Pe pagina proiectului vezi comisia și le poți scrie deputaților din ea.
        </p>
      </div>
      <div>
        <h3 className="text-[15.5px] font-bold text-ink">La ministere: consultarea publică</h3>
        <p className="mt-1 text-[15px] leading-relaxed text-body">
          Înainte să ajungă la Guvern, ministerele pun proiectele în consultare, de obicei 10 zile. Propunerile se trimit pe e-mail, la adresa de pe pagina proiectului.
        </p>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Link href="/senat#legi" className={`${btnSecondary} min-h-11 px-4 text-[15px]`}>
          Consultările Senatului
        </Link>
        <Link href="/camera?termen=deschis" className={`${btnSecondary} min-h-11 px-4 text-[15px]`}>
          Termenele Camerei
        </Link>
        <Link href="/guvern" className={`${btnSecondary} min-h-11 px-4 text-[15px]`}>
          Proiectele de la ministere
        </Link>
      </div>
    </aside>
  );
}
