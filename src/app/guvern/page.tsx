import type { Metadata } from 'next';
import { getGuvernIndex, getGuvernRows } from '@/lib/guvern';
import { formatDateRo, todayISO } from '@/lib/format';
import { Container, linkCls } from '@/components/ui';
import GuvernList from '@/components/guvern/GuvernList';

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
  const sources = Object.values(index.surse);
  const checked = sources.map((s) => s.verificat).sort()[0];

  return (
    <>
      <Container className="pt-10 sm:pt-14 lg:pt-[72px]">
        <h1 className="font-display text-[clamp(2.4rem,6vw,4.4rem)] font-normal leading-[1.02] tracking-[-0.03em]">Proiecte în consultare la ministere</h1>
        <p className="mt-5 max-w-3xl text-[17px] leading-8 text-body">
          Înainte să ajungă la Guvern, ordonanțele și hotărârile sunt puse în consultare publică de ministerul care le scrie, de obicei 10 zile. Cât e
          deschisă, oricine poate trimite propuneri pe e-mail. Unele apar în Monitorul Oficial înainte de termen, așa că merită trimise din primele zile.
        </p>
      </Container>

      <Container className="pb-16 pt-8">
        <GuvernList rows={rows} builtOn={builtOn} />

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
            citi încă automat. Termenul îl socotim din data publicării și regula de pe pagina ministerului. Actul ieșit dintr-un proiect îl recunoaștem după emitent, dată
            și text, în biblioteca noastră de acte, la câteva zile după publicare; unde nu suntem siguri, proiectul rămâne la „Consultări încheiate”.
          </p>
        )}
      </Container>
    </>
  );
}
