import type { Metadata } from 'next';
import { getGuvernIndex, getGuvernRows } from '@/lib/guvern';
import { countWord, formatDateRo, todayISO } from '@/lib/format';
import { Container, linkCls } from '@/components/ui';
import { GuvernClosedList, GuvernOpenList } from '@/components/guvern/GuvernList';

const DESCRIPTION =
  'Proiectele de ordonanțe, hotărâri și ordine puse în consultare publică de ministere, înainte să ajungă la Guvern: până când poți trimite propuneri, unde și ce schimbă fiecare.';

export const metadata: Metadata = {
  alternates: { canonical: '/guvern' },
  title: 'Proiecte în consultare la ministere',
  description: DESCRIPTION,
  openGraph: { title: 'Proiecte în consultare la ministere · destrajă.ro', description: DESCRIPTION },
};

export default async function GuvernPage() {
  const builtOn = todayISO();
  const [rows, index] = await Promise.all([getGuvernRows(builtOn), getGuvernIndex()]);
  const open = rows.filter((r) => r.deschis);
  const closed = rows.filter((r) => !r.deschis);
  const sources = Object.values(index.surse);
  const checked = sources.map((s) => s.verificat).sort()[0];

  return (
    <>
      <Container className="pt-10 sm:pt-14 lg:pt-[72px]">
        <h1 className="font-display text-[clamp(2.4rem,6vw,4.4rem)] font-normal leading-[1.02] tracking-[-0.03em]">Proiecte în consultare la ministere</h1>
        <p className="mt-5 max-w-3xl text-[17px] leading-8 text-body">
          Înainte să ajungă la Guvern, ordonanțele și hotărârile sunt puse în consultare publică de ministerul care le scrie, de obicei 10 zile. Cât e
          deschisă, oricine poate trimite propuneri pe e-mail.
        </p>
      </Container>

      <Container className="pb-16 pt-8">
        <h2 id="deschise" className="text-sm font-semibold text-ink">
          {countWord(open.length, 'proiect în consultare acum', 'proiecte în consultare acum')}
          <span className="font-normal text-muted"> · de la termenul cel mai apropiat</span>
        </h2>
        <GuvernOpenList rows={open} builtOn={builtOn} labelledBy="deschise" />

        {closed.length > 0 && (
          <section aria-labelledby="incheiate" className="mt-12">
            <h2 id="incheiate" className="text-sm font-semibold text-ink">
              Consultări încheiate
            </h2>
            <GuvernClosedList rows={closed} labelledBy="incheiate" />
          </section>
        )}

        {sources.length > 0 && (
          <p className="mt-10 max-w-2xl text-xs leading-5 text-muted">
            Citim paginile de transparență decizională ale{' '}
            {sources.map((s, i) => (
              <span key={s.url}>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className={linkCls}>
                  {s.institutie.replace(/^Ministerul/, 'Ministerului')}
                </a>
                {i < sources.length - 2 ? ', ' : i === sources.length - 2 ? ' și ' : ''}
              </span>
            ))}
            {checked ? `, ultima dată pe ${formatDateRo(checked)}` : ''}. Celelalte ministere publică pe e-consultare.gov.ro sau pe site-uri pe care nu le putem
            citi încă automat. Termenul îl socotim din data publicării și regula de pe pagina ministerului.
          </p>
        )}
      </Container>
    </>
  );
}
