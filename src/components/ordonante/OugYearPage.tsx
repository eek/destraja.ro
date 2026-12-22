import { getOugCheck, getOugRows, getOugStates, getOugYears } from '@/lib/ordonante';
import { countWord, formatDateRo } from '@/lib/format';
import { Container } from '@/components/ui';
import OugList, { OugSources, YearNav } from './OugList';

// Pagina unui an din /ordonante: anul cel mai nou la /ordonante, ceilalți la /ordonante/an/<an>. Aceeași listă, cu anii
// deasupra și sursele dedesubt.
export default async function OugYearPage({ year }: { year: number | null }) {
  const [rows, years, states, check] = await Promise.all([getOugRows(), getOugYears(), getOugStates(), getOugCheck()]);
  const latest = years[0]?.year ?? new Date().getFullYear();
  const current = year ?? latest;
  const list = rows.filter((r) => r.year === current);
  const analysed = list.filter((r) => r.risk).length;
  const flagged = list.filter((r) => r.unrelated.length).length;
  const isLatest = current === latest;
  // Cât verificarea zilnică n-a reușit, pot lipsi ordonanțe noi: nu spunem „toate analizate” despre o listă nesigură.
  const unsure = isLatest && check.failed;

  return (
    <>
      <Container className="pt-10 sm:pt-14 lg:pt-[72px]">
        <h1 className="font-display text-[clamp(2.4rem,6vw,4.4rem)] font-normal leading-[1.02] tracking-[-0.03em]">
          {isLatest ? 'Ordonanțele de urgență' : `Ordonanțele de urgență din ${current}`}
        </h1>
        <p className="mt-5 max-w-3xl text-[17px] leading-8 text-body">
          Guvernul poate face legi singur, prin ordonanțe de urgență. Ele intră în vigoare în ziua în care apar în Monitorul Oficial; Parlamentul le aprobă
          sau le respinge abia după aceea, uneori după ani. Gemini, Claude și ChatGPT le citesc pe cele noi în ziua în care apar, iar pe cele vechi treptat.
        </p>
        <p className="mt-3 max-w-3xl text-[15px] leading-7 text-body">
          Unele schimbă și legi fără legătură cu titlul lor: o ordonanță despre sănătate poate modifica impozitele locale. Unde cel puțin două modele găsesc o
          astfel de schimbare, o arătăm direct în listă.
        </p>
        <YearNav years={years} current={current} latest={latest} />
      </Container>

      <Container className="pb-16 pt-8">
        <h2 id="lista" className="text-sm font-semibold text-ink">
          {countWord(list.length, 'ordonanță de urgență', 'ordonanțe de urgență')} în {current}
          <span className="font-normal text-muted">
            {' '}
            · {analysed === list.length && analysed > 0 && !unsure ? 'toate analizate' : `${analysed === 0 ? 'niciuna analizată încă' : `${analysed} analizate`}`}
            {flagged > 0 && ` · ${flagged} schimbă și ce nu ține de titlu`}
          </span>
        </h2>
        {unsure && (
          <p className="mt-2 max-w-2xl text-sm leading-6 text-body">
            Portalul Legislativ n-a răspuns la ultima verificare{check.until ? `: ordonanțele publicate după ${formatDateRo(check.until)} pot lipsi din listă` : ', așa că pot lipsi ordonanțe noi'}.
          </p>
        )}
        <OugList rows={list} labelledBy="lista" />
        <OugSources dataDate={states.dataDate} className="mt-10" />
      </Container>
    </>
  );
}
