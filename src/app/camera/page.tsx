import type { Metadata } from 'next';
import Link from '@/components/site/Link';
import { getCdepIndex, getCdepList, getVersionsStatus } from '@/lib/cdep';
import { split } from '@/lib/camera-list';
import { formatDateRo, todayISO } from '@/lib/format';
import { Container } from '@/components/ui';
import CameraExplorer from '@/components/camera/CameraExplorer';
import { many, nr } from '@/components/uitate/parts';

export const metadata: Metadata = {
  alternates: { canonical: '/camera' },
  title: 'La Camera Deputaților',
  description:
    'Proiectele de lege aflate acum la Camera Deputaților: comisia care face raportul, termenul pentru amendamente și unde a ajuns fiecare. Camera decide la final pentru majoritatea legilor.',
};

export default async function CameraPage() {
  const [items, index, versionsStatus] = await Promise.all([getCdepList(), getCdepIndex(), getVersionsStatus()]);
  const comparePending = versionsStatus?.pending.length ?? 0;
  const builtOn = todayISO();
  const read = items.filter((p) => p.page).length;
  const unrated = items.filter((p) => p.page && !p.risk).length;
  // La început de an lista anului nou e aproape goală: „Toate din …” rămâne pe anul trecut până se strâng 50 de proiecte.
  const current = index?.an ?? Number(builtOn.slice(0, 4));
  const year = items.filter((p) => p.an === current).length >= 50 ? current : current - 1;
  // Cel mai vechi an din care avem proiecte încă în dezbatere (scripts/straja-cdep-vechi.mjs), pentru nota despre surse.
  const oldest = Math.min(year, ...items.map((p) => p.an));

  return (
    <>
      <Container className="pt-10 sm:pt-14 lg:pt-[72px]">
        <h1 className="font-display text-[clamp(2.6rem,6.4vw,4.6rem)] font-normal leading-[1.02] tracking-[-0.03em]">La Camera Deputaților</h1>
      </Container>

      <CameraExplorer {...split(items, { today: builtOn, year })} builtOn={builtOn} year={year} />

      <Container className="pb-16">
        {(read < items.length || comparePending > 0) && versionsStatus && (
          <div role="note" className="max-w-3xl rounded-2xl border border-line bg-sunken px-5 py-4 text-[15px] leading-7 text-ink">
            <p className="font-semibold">Ce mai avem de citit</p>
            {read < items.length && (
              <p className="mt-1 text-body">
                Am citit până acum {nr(read)} din cele {many(items.length, 'fișă', 'fișe')} de pe cdep.ro. Le citim încet, ca să nu încărcăm site-ul Camerei; până
                atunci, proiectele fără fișă citită duc direct la cdep.ro.
              </p>
            )}
            {comparePending > 0 && (
              <p className="mt-1 text-body">
                Comparăm formele prin care trece fiecare proiect (inițiator, Senat, Cameră): am terminat {nr(versionsStatus.compared)} și mai avem cel mult{' '}
                {comparePending === 1 ? 'un proiect' : many(comparePending, 'proiect', 'proiecte')}, pe care le adăugăm în zilele următoare.
              </p>
            )}
          </div>
        )}

        <p className="mt-8 max-w-2xl text-[15px] leading-7 text-body">
          De cât timp așteaptă proiectele aflate aici și ce s-a întâmplat cu cele din anii trecuți:{' '}
          <Link href="/uitate" className="font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2">
            Proiecte uitate
          </Link>
          .
        </p>

        <p className="mt-6 max-w-2xl text-xs leading-5 text-muted">
          Datele vin din lista proiectelor înregistrate la Camera Deputaților în {year}
          {oldest < year && `, din listele anilor ${oldest}–${year - 1} pentru proiectele încă în dezbatere,`} și din fișa fiecărui proiect de pe cdep.ro
          {index ? `, citite pe ${formatDateRo(index.cititLa.slice(0, 10))}` : ''}.
          {unrated > 0 &&
            ` ${unrated === 1 ? 'Un proiect nu are' : `${many(unrated, 'proiect', 'proiecte')} nu au`} analiză: textul ${unrated === 1 ? 'lui' : 'lor'} nu e pe fișă sau nu l-am putut citi.`}
        </p>
      </Container>
    </>
  );
}
