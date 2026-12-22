import type { Metadata } from 'next';
import Link from '@/components/site/Link';
import { CalendarClock, FilePlus2, Newspaper, PenLine } from 'lucide-react';
import { Container, linkCls, panel } from '@/components/ui';
import SubscribeForm from '@/components/alerts/SubscribeForm';

export const metadata: Metadata = {
  alternates: { canonical: '/abonare' },
  title: 'Alerte pe e-mail',
  description:
    'Primește un e-mail în zilele lucrătoare în care un proiect de lege nou intră în consultare la Senat, cu termenele care se apropie. Alegi tu nivelul de risc.',
};

const TRIGGERS = [
  { icon: FilePlus2, title: 'Un proiect nou intră în consultare la Senat', text: 'Cu explicația pe înțeles, scorul de risc și termenul până la care poți trimite un punct de vedere.' },
  { icon: PenLine, title: 'Corectăm concluzia unui proiect încă în consultare', text: 'Ce era greșit și ce am schimbat scrie pe pagina proiectului.' },
];

// Însoțesc un e-mail care pleacă oricum; singure nu pornesc unul (scripts/straja-digest.mjs).
const EXTRAS = [
  { icon: CalendarClock, title: 'Consultările care se închid în cel mult 3 zile', text: 'O singură dată pe proiect, cât mai e timp să trimiți o obiecție.' },
  { icon: Newspaper, title: 'Ce scrie presa despre proiectele din e-mail', text: 'Doar articole verificate, din publicațiile pe care le urmărim.' },
];

function Reasons({ items }: { items: typeof TRIGGERS }) {
  return (
    <ul className="mt-4 divide-y divide-line border-y border-line">
      {items.map(({ icon: Icon, title, text }) => (
        <li key={title} className="flex items-start gap-4 py-4">
          <Icon className="mt-1 h-5 w-5 shrink-0 text-link" aria-hidden />
          <span>
            <span className="block font-semibold text-ink">{title}</span>
            <span className="mt-0.5 block text-[15px] leading-7 text-body">{text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function AlertsPage() {
  return (
    <Container className="py-12 sm:py-16">
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-x-14 lg:gap-y-0">
        <div className="lg:col-span-6">
          <h1 className="font-display text-[clamp(2.4rem,5vw,4rem)] font-normal leading-[1.05]">Alerte pe e-mail</h1>
          <p className="mt-4 max-w-[44ch] text-lg leading-8 text-muted">
            Un e-mail în zilele lucrătoare în care apare ceva nou la Senat pe nivelul ales, de obicei în jurul prânzului. În celelalte zile, nimic.
          </p>
        </div>
        {/* Pe telefon formularul vine imediat după titlu; pe ecran lat stă în dreapta, lângă listă. */}
        <div className="lg:col-span-6 lg:col-start-7 lg:row-span-2 lg:row-start-1">
          <div className={`${panel} p-5 sm:p-8`}>
            <SubscribeForm />
          </div>
          <p className="mt-4 text-sm leading-6 text-muted">
            Te-ai abonat deja? Linkul „Schimbă nivelul” din orice e-mail te duce la preferințe. Ce păstrăm și cât timp:{' '}
            <Link href="/confidentialitate#alerte" className={linkCls}>
              politica de confidențialitate
            </Link>
            .
          </p>
        </div>
        <div className="lg:col-span-6 lg:col-start-1">
          <h2 className="text-lg font-semibold text-ink lg:mt-10">Îți scriem când</h2>
          <Reasons items={TRIGGERS} />
          <h2 className="mt-8 text-lg font-semibold text-ink">În același e-mail găsești și</h2>
          <Reasons items={EXTRAS} />
          <p className="mt-6 max-w-[60ch] text-[15px] leading-7 text-body">
            Alertele cuprind doar consultările de la Senat. Un proiect de la Camera Deputaților îl urmărești cu butonul „Urmărește” de pe pagina
            lui: vezi ce s-a schimbat în{' '}
            <Link href="/urmarite" className={linkCls}>
              lista ta
            </Link>
            .
          </p>
          <p className="mt-6 max-w-[60ch] text-sm leading-6 text-muted">
            Fără reclame și fără pixeli de urmărire în e-mail. Adresa o primește doar serviciul care trimite e-mailurile. Analizele sunt făcute de trei modele AI și pot greși;{' '}
            <Link href="/metodologie" className={linkCls}>
              cum lucrăm
            </Link>
            .
          </p>
        </div>
      </div>
    </Container>
  );
}
