import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AlertTriangle, ChevronDown, ExternalLink } from 'lucide-react';
import { getDataSyncedAt } from '@/lib/bills';
import { getTechFacts, LOCAL_MODELS, OCR_ENGINE, type TechFacts } from '@/lib/tech';
import { ANALYSIS_LIMITS } from '@/lib/tech-limits';
import { ARC_DATE, MODELS, OPOZITIE, PUTERE, SENAT_URL, SOURCE_URL, SPRIJIN } from '@/lib/site';
import { RISK, RISK_LEVELS, RISK_MEANING, RISK_MEANING_MORE } from '@/lib/risk';
import { countWord, formatDateRo } from '@/lib/format';
import { pairwiseFacts } from '@/lib/pairwise';
import { shortInstitution } from '@/lib/guvern-shared';

const fmtInt = (n: number) => n.toLocaleString('ro-RO');
const countRo = (n: number, one: string, many: string) => countWord(n, one, many).replace(/^\d+/, (d) => fmtInt(Number(d)));
import { trackAttrs } from '@/lib/analytics';
import { Container, RiskDot, linkCls, panel } from '@/components/ui';
import MorningLine from '@/components/tech/MorningLine';
import Council from '@/components/tech/Council';
import { LocalModels, PositionChecks, PressGates } from '@/components/tech/PressGates';
import Corrections from '@/components/tech/Corrections';
import Sandbox from '@/components/tech/Sandbox';
import InfraMap from '@/components/tech/InfraMap';

// Metodologia și „Cum funcționează” au fost două pagini până pe 6 noiembrie 2026; /cum-functioneaza duce aici
// (public/_redirects). Ancorele vechi ale ambelor pagini rămân: #modele, #niveluri, #verificare, #infrastructura etc.

const DESCRIPTION =
  'Ce urmărim la Senat, la Cameră și la Guvern, cum citesc Gemini, Claude și ChatGPT proiectele, ce înseamnă culorile, ce verifică codul înainte să publicăm, unde rulează totul și ce limite au analizele.';

export const metadata: Metadata = {
  alternates: { canonical: '/metodologie' },
  title: 'Metodologie: cum funcționează',
  description: DESCRIPTION,
  openGraph: { title: 'Cum funcționează destrajă.ro', description: DESCRIPTION },
};

const TOC = [
  { href: '#ce-urmarim', label: 'Ce urmărim' },
  { href: '#lant', label: 'Lanțul de dimineață' },
  { href: '#modele', label: 'Cele trei lecturi' },
  { href: '#niveluri', label: 'Culorile' },
  { href: '#comparatii', label: 'Comparația pe perechi' },
  { href: '#verificare', label: 'Presa' },
  { href: '#corecturi', label: 'Corecturile' },
  { href: '#siguranta', label: 'Ce au voie modelele' },
  { href: '#infrastructura', label: 'Unde rulează' },
  { href: '#faq', label: 'Întrebări' },
  { href: '#cod', label: 'Codul' },
];

/** „a, b și c”. */
const listRo = (items: string[]) => items.join(', ').replace(/, ([^,]*)$/, ' și $1');

const followed = (f: TechFacts) => [
  {
    t: 'Senatul',
    d: 'Fiecare proiect pus în consultare publică pe senat.ro: textul, expunerea de motive, avizele, inițiatorii și termenul până la care poți trimite o opinie.',
  },
  {
    t: 'Camera Deputaților',
    d: 'Toate proiectele înregistrate la Cameră din 2026 încoace și cele din 2020–2025 aflate încă în dezbatere: stadiul, comisiile, termenul pentru amendamente și documentele.',
  },
  {
    t: 'Ordonanțele de urgență',
    d: `${countRo(f.ordinances.count, 'ordonanță', 'ordonanțe')}, din ${f.ordinances.since} încoace, cu textul din Monitorul Oficial, nota de fundamentare, starea și legea de aprobare. Pe cele noi le analizăm în ziua în care le găsim, pe cele vechi câteva pe zi.`,
  },
  {
    t: 'Proiectele ministerelor',
    d: `Proiectele puse în consultare de ${listRo(f.ministries.names.map(shortInstitution))}, înainte să ajungă la Guvern sau în Parlament, cu termenul până la care poți trimite propuneri${f.ministries.open > 0 ? `. Acum sunt ${countRo(f.ministries.open, 'proiect deschis', 'proiecte deschise')}` : ''}.`,
  },
  {
    t: 'Biblioteca de acte',
    d: 'Circa 258.000 de acte publicate în Monitorul Oficial, după Portalul Legislativ, cu modificările confirmate și cu proiectele din Parlament care le vizează.',
  },
  {
    t: 'Documentele',
    d: `Majoritatea sunt scanate. Le citim cu ${OCR_ENGINE.name} (${OCR_ENGINE.maker}), cu titluri și tabele, și verificăm fiecare pagină cu ${OCR_ENGINE.check}.`,
  },
  {
    t: 'Formele textului',
    d: 'Forma inițiatorului, cea adoptată de Senat și cea adoptată de Cameră, analizate separat. Vezi ce s-a schimbat de la una la alta și dacă proiectul a devenit mai riscant.',
  },
  { t: 'Ce spun instituțiile', d: 'Guvernul, comisia care face raportul, Consiliul Legislativ și Consiliul Fiscal, pe scurt, fiecare cu citatul din document.' },
  { t: 'Voturile', d: 'Votul nominal din plenul Senatului și al Camerei: rezultatul, cum a votat fiecare partid și fiecare parlamentar.' },
  { t: 'Agenda', d: 'Ședințele comisiilor și ale plenului din Senat și din Camera Deputaților, din săptămâna curentă, cu proiectele pe care le urmărim.' },
  { t: 'Presa și organizațiile', d: 'Articolele și pozițiile publice ale ONG-urilor, sindicatelor și patronatelor, verificate pe site-ul lor.' },
  { t: 'Aceeași lege', d: 'Celelalte proiecte care modifică același act, întâi cele aflate încă în dezbatere.' },
  { t: 'Parlamentarii', d: 'Toate proiectele semnate de fiecare deputat și senator, cât de riscante sunt cele analizate și cum a votat.' },
];

const RISK_TEXT = {
  red: 'Proiectul poate restrânge drepturi, crea costuri mari sau intra în conflict cu Constituția ori dreptul UE. Merită citit și, dacă te privește, contestat.',
  yellow: 'Intenția poate fi bună, dar textul are probleme: costuri fără sursă, suprapuneri, formulări vagi. De urmărit.',
  green: 'Măsură punctuală, simbolică sau benefică, fără riscuri importante identificate.',
};

const FAQ = [
  {
    q: 'Ce înseamnă „consultare publică”?',
    a: 'Înainte de dezbatere, fiecare proiect de lege e publicat pe site-ul Senatului, cu un termen până la care oricine (cetățean, firmă sau organizație) poate trimite o opinie. Opiniile primesc număr de înregistrare și apar public lângă proiect.',
  },
  {
    q: 'Ce urmăriți la Camera Deputaților?',
    a: 'Toate proiectele înregistrate la Cameră în anul curent și cele din 2020–2025 aflate încă în dezbatere, din listele și fișele publice de pe cdep.ro: stadiul, comisiile care fac raportul sau dau aviz, termenul pentru amendamente și documentele. Camera nu are o consultare publică pentru fiecare proiect; amendamentele oficiale le depun deputații. Pe pagina proiectului găsești un mesaj gata de trimis comisiei care face raportul, iar un deputat îl poate prelua. Modelele analizează întâi proiectele aflate acum la Cameră (cele programate la vot primele), apoi pe celelalte, de la cele mai noi.',
  },
  {
    q: 'Chiar contează dacă trimit o obiecție?',
    a: 'Da. Opiniile depuse rămân în dosarul oficial al proiectului, sunt vizibile pentru parlamentari și pentru presă și arată că cineva urmărește. Tăcerea e ușor de interpretat drept acord.',
  },
  {
    q: 'Scorul spune dacă legea e bună sau rea?',
    a: `Nu. ${RISK_MEANING} ${RISK_MEANING_MORE}`,
  },
  {
    q: 'Cum sunt calculate scorurile de risc?',
    a: 'Fiecare model care citește un proiect îi dă un scor de la 1 la 10. Scorul comun e media lor; unde a citit un singur model, e scorul lui. De la 6,8 în sus e risc ridicat (roșu), de la 3,8 la 6,7 risc moderat (galben), sub 3,8 risc redus (verde). Publicăm și scorul fiecărui model, ca să vezi unde nu sunt de acord și unde lipsește unul.',
  },
  {
    q: 'Cum urmăriți schimbările din text?',
    a: 'Un proiect trece prin mai multe forme: a inițiatorului, cea adoptată de prima cameră și cea adoptată de a doua. În fiecare zi lucrătoare ne uităm pe fișele de pe cdep.ro: când apare o formă nouă, cele trei modele o analizează separat, Claude o compară cu forma dinainte și spune ce s-a schimbat și dacă proiectul a devenit mai riscant, iar scorul principal trece pe forma nouă. Între două analize ale aceluiași text scorul poate varia cu până la un punct, așa că o diferență mică nu înseamnă neapărat o schimbare.',
  },
  {
    q: 'De unde vine „Ce spun instituțiile”?',
    a: 'Din documentele oficiale de pe fișa proiectului: punctul de vedere al Guvernului, raportul comisiei care face raportul, avizul Consiliului Legislativ și opinia Consiliului Fiscal. ChatGPT (sau Gemini, dacă ChatGPT nu răspunde) le rezumă: verdictul și una până la trei observații. Păstrăm verdictul și fiecare observație doar dacă citatul lor apare cuvânt cu cuvânt în document; altfel scriem „neclar”. Verdictul raportului îl luăm direct din fișă, fără model.',
  },
  {
    q: 'Cum citiți avizele comisiilor Camerei?',
    a: 'În derularea procedurii, fiecare rând „primire aviz de la” are lângă comisie PDF-ul avizului. Îl descărcăm de pe cdep.ro (cel mult o cerere pe minut) și căutăm în cod, fără model, formula comisiei: aviz favorabil, favorabil cu amendamente sau negativ, plus votul, dacă e scris. Lângă verdict arătăm propoziția din document care îl conține. Când nu găsim formula, scriem „necunoscut”; un aviz pe care nu l-am descărcat încă are doar linkul. Avizele sunt consultative: comisia care face raportul ține cont de ele, apoi plenul votează.',
  },
  {
    q: 'Ce e „Ce e bine și ce strică”?',
    a: `Gemini (sau ChatGPT, când Gemini e la limita de utilizare) scoate prevederile bune și problemele din text, fiecare cu articolul și cu un citat verificat cuvânt cu cuvânt, plus schimbarea care ar face proiectul acceptabil, dacă există una. Lista se reface când se schimbă textul proiectului, scorul lui sau legea pe care o modifică. Facem cel mult ${ANALYSIS_LIMITS.balancePerDay} pe zi, de la proiectele cele mai riscante, așa că unele nu o au încă.`,
  },
  {
    id: 'citari',
    q: 'De unde vine textul articolelor din popover?',
    a: 'Pe pagina unui proiect, trimiterile la articolele legii modificate („art. 54 alin. (3)”) se deschid cu textul exact al alineatului sau al literei, iar trimiterile la proiect („art. I pct. 3”) cu textul proiectului, din forma numită acolo. Textul legii e forma consolidată din ziua în care analiza a citit legea, din biblioteca noastră de acte (după Portalul Legislativ al Ministerului Justiției) sau de la Consiliul Legislativ; articolele pe care analiza nu le-a citit le luăm din paginile de acte ale site-ului (destraja.ro/acte), tot pentru acea zi. Dacă legea are între timp o formă mai nouă, o spunem. Formele consolidate sunt informative; textul oficial e cel publicat în Monitorul Oficial. Legăm o trimitere de o lege doar când e limpede care e (o spune textul sau proiectul modifică o singură lege); altfel rămâne text simplu.',
  },
  {
    q: 'Cum găsiți proiectele care modifică aceeași lege?',
    a: 'Din titlul oficial al fiecărui proiect citim actele pe care le modifică: legi, ordonanțe, decrete și coduri. Proiectele care modifică același act apar împreună pe pagina fiecăruia; un proiect trecut prin ambele camere e numărat o singură dată. Fără model: totul se face în cod, la fiecare publicare.',
  },
  {
    q: 'Cum e calculat scorul unui parlamentar?',
    a: 'E media scorurilor proiectelor pe care le-a semnat ca inițiator, dintre cele analizate din 2026 încoace: cele din consultarea publică a Senatului și cele de la Camera Deputaților. Tot doar pe ele sunt numărate proiectele cu risc ridicat, moderat și redus din capul paginii lui. Semnătura arată cine a propus proiectul, nu cum votează. Proiectele Guvernului nu intră, pentru că nu au semnături de parlamentari.',
  },
  {
    id: 'parlamentari',
    q: 'Ce proiecte apar în lista unui parlamentar?',
    a: 'Toate proiectele pe care le-a semnat ca inițiator și pe care le avem, nu doar cele analizate: cele din consultarea Senatului și fișele Camerei Deputaților, adică toate proiectele înregistrate la Cameră din 2026 încoace și, din anii dinainte (de la 2020), cele încă în dezbatere sau pe care le urmăream deja. Proiectele mai vechi deja votate nu sunt încă în listă. Riscul apare doar lângă cele analizate; celelalte sunt marcate „fără analiză”. Pe fișa Camerei, fiecare inițiator are numărul lui din legislatura în care a semnat, așa că o semnătură dintr-o legislatură trecută intră pe pagina unui parlamentar de acum doar când fișa lui de pe cdep.ro listează mandatul acela sau, pentru cei fără o asemenea fișă (senatorii, de exemplu), când numele e identic, nu mai e altcineva cu același nume în acea legislatură și numele are cel puțin trei părți sau partidul e același. Altfel semnătura rămâne nelegată: preferăm să lipsească decât să apară pe pagina altcuiva.',
  },
  {
    q: 'De unde știți cum a votat fiecare parlamentar?',
    a: 'Din voturile nominale pe care Camera Deputaților și Senatul le publică pentru fiecare vot din plen, legate din fișa proiectului: pe cdep.ro lista deputaților prezenți, cu votul fiecăruia, și pe senat.ro lista senatorilor. Le preluăm așa cum sunt, cu totalurile pe grupuri și linkul spre pagina oficială. Camera nu-i listează pe cei absenți, așa că o absență nu apare. La un vot pe raportul de respingere, „pentru” înseamnă pentru respingerea proiectului. În comisii nu se votează nominal; arătăm ce scrie în raportul comisiei, de obicei „cu majoritate” sau „cu unanimitate de voturi”. Scorul parlamentarului nu ține cont de voturi.',
  },
  {
    q: 'Cum sunt numărate partidele?',
    a: `Un proiect e atribuit fiecărui partid care are cel puțin un inițiator pe el, așa că totalurile pe partide nu se adună. Pentru harta coalițiilor folosim împărțirea putere/opoziție de la învestirea guvernului Niculescu (${ARC_DATE}): putere ${[...PUTERE].join(', ')}; opoziție ${[...OPOZITIE].join(', ')}; ${[...SPRIJIN].join(', ')} au votat guvernul fără să intre în el. Multe proiecte au fost semnate înainte, sub coaliția Bolojan (PSD, PNL, USR, UDMR și minoritățile; PSD a ieșit în aprilie 2026). Co-semnarea nu spune cum va vota un partid.`,
  },
  {
    q: 'Am găsit o greșeală într-o analiză. Ce fac?',
    a: 'Folosește „Semnalează o greșeală” de sub auditul AI, pe pagina proiectului. Verificăm la fiecare 10 minute dacă a venit ceva, cât timp calculatorul întreținătorului e pornit; atunci Gemini, Claude și ChatGPT compară raportul cu textul oficial. Dacă toate trei confirmă greșeala, corectăm analiza și scriem pe pagină data corecturii; altfel raportul ajunge la un om.',
  },
  {
    q: 'Pot folosi datele într-un articol sau într-o cercetare?',
    a: 'Da. Analizele, scorurile și datele sunt sub licența CC BY 4.0: le poți prelua și adapta, inclusiv în scop comercial, dacă citezi sursa. Online, pune linkul la pagina proiectului pe destrajă.ro; în tipar, la radio sau la TV, spune „potrivit destrajă.ro”. Din Camera de presă copiezi rezumatul și titluri verificabile sau descarci un CSV. Verifică textul oficial pe senat.ro sau cdep.ro înainte de publicare.',
  },
  {
    q: 'Cine este în spatele proiectului?',
    a: `destrajă.ro este un proiect civic independent. Nu reprezentăm Parlamentul și nu lucrăm pentru niciun partid politic.${
      SOURCE_URL ? ` Codul (AGPL-3.0), prompturile și datele sunt publice: ${SOURCE_URL.replace(/^https:\/\//, '')}.` : ''
    }`,
  },
  {
    q: 'De ce destrajă.ro și nu lastraja.ro?',
    a: 'Până pe 28 octombrie 2026, site-ul s-a numit lastraja.ro. Mulți l-au confundat cu stațiunea Straja, așa că i-am schimbat numele după ce facem: stăm de strajă. Linkurile vechi duc în continuare la pagina potrivită de aici.',
  },
];

/** „Din 2.851 de analize, 1.289 sunt făcute de toate trei modelele, 33 de două și 1.529 deocamdată doar de ChatGPT.” */
function readingsText({ readings: r }: TechFacts) {
  const parts = [`${fmtInt(r.byCount[3])} sunt făcute de toate trei modelele`];
  if (r.byCount[2]) parts.push(`${fmtInt(r.byCount[2])} de două`);
  if (r.byCount[1]) parts.push(`${fmtInt(r.byCount[1])} deocamdată de unul singur (${listRo(r.alone)})`);
  return `Din ${countRo(r.total, 'analiză', 'analize')}, ${listRo(parts)}.`;
}

/** Titlu de secțiune în două rânduri: întrebarea, estompată, și răspunsul, în cerneală. */
function QHead({ id, q, a, lead }: { id: string; q: string; a: string; lead?: ReactNode }) {
  return (
    <div className="max-w-3xl">
      <h2 id={id} className="font-display text-[2rem] font-normal leading-[1.12] sm:text-5xl">
        <span className="block text-muted">{q}</span>
        <span className="block text-ink">{a}</span>
      </h2>
      {lead && <p className="mt-5 max-w-[60ch] text-lg leading-8 text-body">{lead}</p>}
    </div>
  );
}

type Tool = { name: string; version?: string | null; role: string };

function ToolList({ title, tools }: { title: string; tools: Tool[] }) {
  return (
    <div>
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      <dl className="mt-3 divide-y divide-line border-y border-line">
        {tools.map((t) => (
          <div key={t.name} className="flex items-baseline justify-between gap-4 py-3">
            <dt className="min-w-0">
              <span className="font-semibold text-ink">{t.name}</span>
              <span className="block text-sm leading-6 text-muted">{t.role}</span>
            </dt>
            {t.version && <dd className="shrink-0 text-sm font-semibold tabular-nums text-body">{t.version}</dd>}
          </div>
        ))}
      </dl>
    </div>
  );
}

export default async function MethodPage() {
  const [facts, syncedAt] = await Promise.all([getTechFacts(), getDataSyncedAt()]);
  const v = facts.versions;
  const pw = pairwiseFacts();

  const site: Tool[] = [
    { name: 'Next.js', version: v.next, role: 'paginile, exportate static' },
    { name: 'React', version: v.react, role: 'componentele' },
    { name: 'Tailwind CSS', version: v.tailwindcss, role: 'stilurile, cu tema deschisă și cea închisă' },
    { name: 'TypeScript', version: v.typescript, role: 'tot codul site-ului' },
    { name: 'three.js', version: v.three, role: 'satul 3D de pe prima pagină' },
    { name: 'docx', version: v.docx, role: 'memoriul, generat în browser' },
    { name: 'Source Serif 4 și Public Sans', role: 'fonturile, cu licență OFL' },
    { name: 'Google Analytics 4', role: 'doar după ce accepți' },
  ];
  const cloud: Tool[] = [
    { name: 'Workers', role: 'site-ul static, formularele, /acte, copiile documentelor și MCP-ul' },
    { name: 'D1', role: 'rapoartele cititorilor, abonații, jurnalul căutărilor și cel al rulărilor' },
    { name: 'R2', role: 'copiile documentelor parlamentare' },
    { name: 'Turnstile', role: 'verificarea anti-roboți din formulare' },
    { name: 'Resend', role: 'în afara Cloudflare: expediază confirmările și alertele zilnice' },
    { name: 'Wrangler', version: v.wrangler, role: 'migrațiile bazei și publicarea' },
  ];
  const mac: Tool[] = [
    { name: 'launchd', role: 'pornește lanțul luni–vineri la 09:30' },
    { name: 'Node.js', role: 'scripturile din scripts/' },
    { name: 'pdf-parse', version: v['pdf-parse'], role: 'stratul de text al PDF-urilor, dacă OCR-ul nu e disponibil' },
    { name: `${OCR_ENGINE.name} (${OCR_ENGINE.maker})`, role: 'textul PDF-urilor, cu titluri și tabele' },
    { name: `${OCR_ENGINE.via} și ${OCR_ENGINE.check}`, role: `verificarea fiecărei pagini, OCR în ${OCR_ENGINE.language}` },
    ...LOCAL_MODELS.map((m) => ({ name: m.engine, role: `rulează local ${m.name}` })),
    { name: 'trafilatura', role: 'textul curat al articolelor, fără meniuri' },
    { name: 'git', role: 'istoricul datelor, zi de zi' },
  ];
  const server: Tool[] = [
    { name: 'agy, claude, codex', role: 'CLI-urile pentru Gemini, Claude și ChatGPT, fără unelte' },
    { name: 'Cititorul cdep.ro', role: 'fișele Camerei, o cerere pe minut, mereu pornit' },
    { name: 'Agendele Senatului', role: 'ședințele comisiilor și ale plenului' },
    { name: 'Căutarea și /acte', role: 'pe al doilea server: căutarea, indexul de știri și paginile actelor' },
    { name: 'Ubuntu și systemd', role: 'două mașini virtuale, pe un server al nostru' },
  ];

  return (
    <>
      <section aria-labelledby="metoda-title" className="border-b border-line">
        <Container className="pt-10 pb-14 sm:pt-14 sm:pb-20">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] lg:items-start lg:gap-x-14">
            <h1 id="metoda-title" className="font-display text-[clamp(2.4rem,4.6vw,3.75rem)] font-normal leading-[1.05] tracking-[-0.025em]">
              <span className="block text-muted">Cum funcționează?</span>
              <span className="block text-ink">Modelele AI citesc proiectele. Codul verifică citatele și linkurile.</span>
            </h1>
            <div className="lg:row-span-2">
              <p className="max-w-[62ch] text-lg leading-8 text-body">
                Un proiect e citit de cel mult trei modele, fiecare separat, iar tu vezi unde se contrazic și unde a citit doar unul. Mai jos: ce urmărim, ce
                rulează în fiecare zi lucrătoare, ce verifică codul înainte să publicăm și unde greșim.
                {syncedAt && ` Datele de pe senat.ro și cdep.ro au fost preluate ultima dată la ${formatDateRo(syncedAt)}.`}
              </p>
              <nav aria-label="Pe pagina asta" className="mt-5">
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {TOC.map((t) => (
                    <li key={t.href}>
                      <a href={t.href} className="inline-flex min-h-8 items-center font-medium text-link underline decoration-1 underline-offset-4 hover:decoration-2">
                        {t.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
            <dl className="divide-y divide-line self-start border-y border-line text-[15px] leading-7 lg:col-start-1 lg:row-start-2">
              {[
                {
                  t: 'Acum pe site',
                  d: `${countRo(facts.open, 'consultare deschisă', 'consultări deschise')} la Senat (din ${countRo(facts.bills, 'proiect urmărit', 'proiecte urmărite')} acolo), ${countRo(facts.chamber, 'proiect', 'proiecte')} de la Cameră, ${countRo(facts.ordinances.count, 'ordonanță de urgență', 'ordonanțe de urgență')} și ${countRo(facts.ministries.open, 'proiect deschis', 'proiecte deschise')} la ministere.`,
                },
                { t: 'Câte modele au citit', d: readingsText(facts) },
                { t: 'Modelele de acum', d: `${listRo(MODELS.map((m) => m.fullName))}.` },
              ].map((r) => (
                <div key={r.t} className="py-2.5 sm:grid sm:grid-cols-[10.5rem_minmax(0,1fr)] sm:gap-4">
                  <dt className="font-semibold text-ink">{r.t}</dt>
                  <dd className="text-body">{r.d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Container>
      </section>

      <section id="ce-urmarim" aria-labelledby="urmarim-title" className="scroll-mt-20 py-16 sm:py-24">
        <Container className="grid gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
          <div>
            <QHead
              id="urmarim-title"
              q="Ce urmărim?"
              a="Fiecare proiect, de la depunere până la vot."
              lead="Proiectele vin din surse oficiale (senat.ro, cdep.ro, paginile ministerelor, Portalul Legislativ) și se actualizează în fiecare zi lucrătoare. Dacă nu ești de acord cu un proiect, pe pagina lui găsești opinia gata de trimis Senatului sau mesajul pentru comisia Camerei."
            />
          </div>
          <dl className="grid gap-x-10 border-t border-line sm:grid-cols-2 lg:mt-2">
            {followed(facts).map((n) => (
              <div key={n.t} className="border-b border-line py-4">
                <dt className="font-semibold text-ink">{n.t}</dt>
                <dd className="mt-1 text-[15px] leading-7 text-body">{n.d}</dd>
              </div>
            ))}
          </dl>
        </Container>
      </section>

      <section id="lant" aria-labelledby="lant-title" className="deferred scroll-mt-20 border-t border-line py-16 sm:py-24">
        <Container>
          <QHead
            id="lant-title"
            q="Ce se întâmplă în fiecare zi lucrătoare?"
            a="La 9:30, un Mac pornește lanțul."
            lead="De la PDF-ul de pe senat.ro sau cdep.ro până la pagina pe care o citești. Fiecare pas merge și separat: unul care eșuează nu le oprește pe celelalte. Site-ul se actualizează de două ori: în jurul prânzului, cu proiectele noi și analizele lor, și după-amiaza, cu presa, avizele și restul."
          />
          <div className="mt-12">
            <MorningLine facts={facts} />
          </div>
          <p id="documente" className="mt-14 max-w-3xl scroll-mt-24 text-[15px] leading-7 text-body">
            <strong className="font-semibold text-ink">Copiile documentelor.</strong> Păstrăm o copie a fiecărui PDF citit de pe senat.ro
            și cdep.ro, cu linkul „copie destrajă.ro” lângă documentul oficial. O dată pe săptămână descărcăm din nou documentele
            proiectelor aflate încă în dezbatere și le comparăm cu copia. Dacă unul s-a schimbat, originalul rămâne la adresa lui, iar
            versiunea nouă primește alta, cu o notă pe pagina proiectului. Ca să verifici o copie, descarc-o și compară amprenta ei
            (<code className="font-mono text-[13px]">shasum -a 256 fișier.pdf</code>) cu cea din{' '}
            <a href="/documente/amprente.json" className="font-semibold text-link underline underline-offset-4">
              lista amprentelor
            </a>
            .
          </p>
        </Container>
      </section>

      <section id="modele" aria-labelledby="modele-title" className="deferred scroll-mt-20 border-y border-line bg-sunken/60 py-16 sm:py-24">
        <Container className="grid gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
          <div>
            <QHead
              id="modele-title"
              q="Cine citește legile?"
              a="Cel mult trei modele, fiecare separat."
              lead="Gemini, Claude și ChatGPT primesc același text și aceeași cerere. Niciunul nu vede ce au răspuns celelalte. Niciunul nu are o specialitate. Fiecare dă un scor de la 1 la 10, iar scorul comun e media lor."
            />
            <dl className="mt-8 divide-y divide-line border-y border-line">
              {[
                {
                  t: 'Același text',
                  d: `Fișa proiectului, tot textul formei analizate, expunerea de motive (până la ${fmtInt(ANALYSIS_LIMITS.memoChars)} de caractere) și textul în vigoare al articolelor pe care proiectul le modifică, din biblioteca noastră de acte sau de la Consiliul Legislativ.`,
                },
                { t: 'Fără unelte', d: 'Primesc textul în cerere și răspund cu JSON. Nu pot naviga, rula comenzi sau scrie fișiere.' },
                {
                  t: 'Când un model nu răspunde',
                  d: `Scorul comun se face din celelalte. O analiză nouă la care a răspuns un singur model mai așteaptă ${countWord(ANALYSIS_LIMITS.holdDays, 'zi', 'zile')} înainte să apară.`,
                },
                {
                  t: 'Titlul și rezumatul',
                  d: 'Doar scorul e o medie. Titlul pe înțeles și rezumatul comun sunt cele scrise de Claude sau, unde Claude n-a citit proiectul, de primul model care a răspuns. La proiectele noi, Claude le compară apoi încă o dată cu textul și cu ce au spus celelalte modele, corectează ce e greșit și notează unde modelele se contrazic. Cele vechi urmează pe rând.',
                },
                { t: 'Scorurile rămân la vedere', d: 'Pe pagina fiecărui proiect vezi scorul fiecărui model, unde nu sunt de acord și care lipsește.' },
              ].map((n) => (
                <div key={n.t} className="py-4">
                  <dt className="font-semibold text-ink">{n.t}</dt>
                  <dd className="mt-1 text-[15px] leading-7 text-body">{n.d}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="lg:pt-2">
            {facts.example && <Council bill={facts.example} />}
            <p className="mt-4 text-sm leading-6 text-muted">Un proiect real, cu scorurile de azi.</p>
            <ul className="mt-8 divide-y divide-line border-y border-line">
              {MODELS.map((m) => (
                <li key={m.key} className="flex flex-col gap-1 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                  <span className="font-semibold text-ink">
                    {m.fullName} <span className="font-normal text-muted">· {m.vendor}</span>
                  </span>
                  <span className="text-[15px] tabular-nums text-body sm:text-right">
                    a citit {countRo(facts.readings.byModel[m.key], 'text', 'texte')}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-sm leading-6 text-muted">
              {readingsText(facts)} Un scor dat de un singur model e mai puțin sigur; pagina proiectului spune ce modele lipsesc. Gemini 4 Neon a
              înlocuit versiunile Hydrogen și Argon pe 19 noiembrie 2026, iar fiecare analiză arată modelul care a scris-o.
            </p>
          </div>
        </Container>
      </section>

      <section id="niveluri" aria-labelledby="niveluri-title" className="deferred scroll-mt-20 py-16 sm:py-24">
        <Container className="grid gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
          <div>
            <QHead id="niveluri-title" q="Ce înseamnă culorile?" a="Cât de atent merită citit un proiect." />
            <p className="mt-5 max-w-[60ch] text-lg leading-8 text-body">
              <b className="font-semibold text-ink">{RISK_MEANING}</b> {RISK_MEANING_MORE}
            </p>
            <p className="mt-4 max-w-[60ch] text-[15px] leading-7 text-muted">
              Culoarea apare mereu împreună cu eticheta și scorul. Acordul dintre modele: „de acord” sub 1,5 puncte diferență, „acord parțial” până la 3,
              „nu sunt de acord” peste 3.
            </p>
          </div>
          <div className="lg:pt-3">
            <ul className="space-y-3">
              {RISK_LEVELS.map((l) => (
                <li key={l} className={`${panel} flex gap-4 p-5`}>
                  <RiskDot level={l} className="mt-1.5 h-3 w-3" />
                  <div>
                    <p className={`font-semibold ${RISK[l].text}`}>{RISK[l].label}</p>
                    <p className="mt-1 text-[15px] leading-7 text-body">{RISK_TEXT[l]}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-8 flex items-start gap-3 rounded-2xl bg-brand-soft p-5 text-[15px] leading-7 text-ink">
              <AlertTriangle className="mt-1 h-5 w-5 shrink-0 text-ink" aria-hidden />
              <p>
                <strong className="font-semibold">Analizele AI sunt un punct de plecare, nu o consultație juridică.</strong> Modelele pot greși sau pot omite
                context. Înainte să citezi sau să iei o decizie, verifică textul oficial pe{' '}
                <a href={SENAT_URL} target="_blank" rel="noopener noreferrer" className={linkCls}>
                  senat.ro
                </a>{' '}
                sau{' '}
                <a href="https://www.cdep.ro" target="_blank" rel="noopener noreferrer" className={linkCls}>
                  cdep.ro
                </a>
                .
              </p>
            </div>
          </div>
        </Container>
      </section>

      <section id="comparatii" aria-labelledby="comparatii-title" className="deferred scroll-mt-20 border-t border-line py-16 sm:py-24">
        <Container className="grid gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
          <div>
            <QHead id="comparatii-title" q="Ce e comparația pe perechi?" a="Un loc printre celelalte proiecte, făcut cu un model deschis, nu un al patrulea scor." />
            <p className="mt-5 max-w-[60ch] text-lg leading-8 text-body">
              Sub verdictele celor trei modele arătăm unde se așază proiectul printre toate cele analizate. Nu-l notăm de la 1 la 10: îl punem față în față
              cu 12 proiecte de referință și întrebăm, de fiecare dată, care dintre cele două e mai riscant așa cum e scris.
            </p>
            <p className="mt-4 max-w-[60ch] text-[15px] leading-7 text-muted">
              Nu schimbă scorul, culoarea sau ordinea proiectelor. Cele două metode se potrivesc în mare, dar nu la fiecare proiect. Când tot intervalul
              comparației iese din zona în care stau 90% dintre proiectele cu aceeași culoare, pagina proiectului o spune, ca să știi că merită citite
              constatările modelelor.
            </p>
          </div>
          <dl className="divide-y divide-line border-y border-line text-[15px] leading-7 lg:mt-3">
            <div className="py-4">
              <dt className="font-semibold text-ink">Cine compară</dt>
              <dd className="mt-1 text-body">
                mobius-1, un model deschis de 28 de miliarde de parametri (licență Apache-2.0), prin serviciul gratuit System One al vLLM. Până pe 23
                decembrie 2026 compara d3-ultra, modelul dinaintea lui de la același producător; pagina fiecărui proiect spune care a făcut comparația.
                Nu e unul dintre cele trei modele care dau scorul. vLLM păstrează cererile; trimitem doar date publice despre proiecte.
              </dd>
            </div>
            <div className="py-4">
              <dt className="font-semibold text-ink">Ce vede</dt>
              <dd className="mt-1 text-body">
                O fișă fără scoruri, fără culori și fără numele modelelor: titlul pe înțeles, ce spun inițiatorii, constatările celor trei analize amestecate
                și pasaje din articolele citate, ca să le poată verifica.
              </dd>
            </div>
            <div className="py-4">
              <dt className="font-semibold text-ink">Cum se face</dt>
              <dd className="mt-1 text-body">
                Fiecare pereche e întrebată în ambele ordini, pentru că modelul preferă puțin proiectul arătat primul: 24 de întrebări pe proiect. Din
                răspunsuri calculăm o poziție (modelul Bradley–Terry) cu o marjă de eroare, apoi procentul proiectelor de sub ea. Banda de pe pagină arată
                și marja.
              </dd>
            </div>
            <div className="py-4">
              <dt className="font-semibold text-ink">Reperele</dt>
              <dd className="mt-1 text-body">
                12 proiecte la care Gemini, Claude și ChatGPT au dat scoruri la cel mult un punct unul de altul, de la risc foarte mic la foarte mare, mai
                dese lângă pragurile dintre culori. Ordinea lor iese din comparațiile dintre ele.
              </dd>
            </div>
            <div className="py-4">
              <dt className="font-semibold text-ink">Cât de bine merge</dt>
              <dd className="mt-1 text-body">
                Pe un test cu 157 de perechi la care două modele mari, Gemini și GPT, au fost de acord, mobius-1 a dat același răspuns în 90% din cazuri,
                iar d3-ultra în 86%. Cu ordinea inversată, mobius-1 a luat aceeași decizie în 94% din cazuri, d3-ultra în 82%. Sunt modele mici și pot
                greși la un proiect anume, de aceea scorul celor trei modele rămâne cel de referință.
                {pw && (
                  <>
                    {' '}
                    Acum au poziție {countRo(pw.bills, 'proiect', 'proiecte')}: cele din rularea mare din {formatDateRo(pw.run)} și cele analizate de
                    atunci, plasate în fiecare dimineață.
                  </>
                )}
              </dd>
            </div>
          </dl>
        </Container>
      </section>

      <section id="verificare" aria-labelledby="verificare-title" className="deferred scroll-mt-20 border-y border-line bg-sunken/60 py-16 sm:py-24">
        <Container>
          <QHead
            id="verificare-title"
            q="Cum alegem presa?"
            a="Un link ajunge pe site doar dacă trece de cod."
            lead={`Articolele vin din indexul nostru de știri, care citește ${facts.feeds.count} de feed-uri de la ${countWord(facts.feeds.outlets, 'publicație', 'publicații')}, fiecare la 30 de minute până la 3 ore, și, o dată pe săptămână, din căutarea pe web a celor trei modele. Un model poate inventa o adresă sau un citat, așa că nu-l credem pe cuvânt: fiecare link trece prin cinci verificări făcute de noi, în cod.`}
          />
          <div className="mt-12">
            <PressGates facts={facts} />
          </div>
          <div className="mt-16 border-t border-line pt-14">
            <LocalModels />
          </div>
          <div className="mt-16 border-t border-line pt-14">
            <PositionChecks facts={facts} />
          </div>
        </Container>
      </section>

      <section id="corecturi" aria-labelledby="corecturi-title" className="deferred scroll-mt-20 py-16 sm:py-24">
        <Container className="grid gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
          <div>
            <QHead
              id="corecturi-title"
              q="Ce se întâmplă când greșim?"
              a="O corectură cere trei confirmări."
              lead="Oricine poate semnala o greșeală de pe pagina proiectului. Raportul e tratat ca date, niciodată ca instrucțiuni, iar analiza se schimbă singură doar dacă toate trei modelele îi dau dreptate."
            />
            {facts.corrected > 0 && (
              <p className="mt-5 text-[15px] leading-7 text-body">
                Până azi: <strong className="font-semibold text-ink">{countWord(facts.corrected, 'greșeală corectată', 'greșeli corectate')}</strong> așa.
              </p>
            )}
          </div>
          <div className="lg:pt-3">
            <Corrections />
          </div>
        </Container>
      </section>

      <section id="siguranta" aria-labelledby="siguranta-title" className="deferred scroll-mt-20 border-t border-line py-16 sm:py-24">
        <Container>
          <QHead
            id="siguranta-title"
            q="Ce au voie modelele?"
            a="Să citească și să răspundă. Atât."
            lead="Paginile web și rapoartele cititorilor pot ascunde instrucțiuni. De aceea modelele rulează închise: primesc textul, răspund cu JSON și nu pot atinge nimic altceva pe calculator."
          />
          <div className="mt-12">
            <Sandbox />
          </div>
        </Container>
      </section>

      <section id="infrastructura" aria-labelledby="infra-title" className="deferred scroll-mt-20 border-y border-line bg-sunken/60 py-16 sm:py-24">
        <Container>
          <QHead
            id="infra-title"
            q="Unde rulează?"
            a="Pe un Mac, pe două servere virtuale, pe Cloudflare și pe GitHub."
            lead="Lanțul rulează pe calculatorul întreținătorului, iar Gemini, Claude și ChatGPT pe un server virtual al nostru, mereu pornit. Al doilea server ține căutarea, indexul de știri și paginile actelor. Site-ul e static: pagini gata făcute, servite de Cloudflare. Un singur Worker răspunde la formulare, trimite e-mailurile și aduce actele, copiile documentelor și răspunsurile pentru asistenții AI."
          />
          <div className="mt-12">
            <InfraMap />
          </div>
        </Container>
      </section>

      <section id="unelte" aria-labelledby="unelte-title" className="deferred scroll-mt-20 py-16 sm:py-24">
        <Container>
          <QHead
            id="unelte-title"
            q="Cu ce e construit?"
            a="Un site static și un singur Worker."
            lead="Unelte obișnuite, la vedere. Versiunile sunt cele din build-ul de azi."
          />
          <div className="mt-12 grid gap-10 md:grid-cols-2 lg:gap-12 xl:grid-cols-4">
            <ToolList title="Pe site" tools={site} />
            <ToolList title="Pe Cloudflare" tools={cloud} />
            <ToolList title="Pe Mac" tools={mac} />
            <ToolList title="Pe serverele virtuale" tools={server} />
          </div>
        </Container>
      </section>

      <section id="faq" aria-labelledby="faq-title" className="deferred scroll-mt-20 border-t border-line py-16 sm:py-24">
        <Container className="grid gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
          <QHead id="faq-title" q="Mai ai întrebări?" a="Răspunsurile pe scurt." />
          <div className="divide-y divide-line border-y border-line">
            {FAQ.map((it) => (
              <details key={it.q} id={'id' in it ? it.id : undefined} className="group scroll-mt-24 py-2">
                <summary {...trackAttrs('faq_open', { question: it.q })} className="flex min-h-14 cursor-pointer items-center justify-between gap-4 text-lg font-semibold text-ink">
                  {it.q}
                  <ChevronDown className="chevron h-5 w-5 shrink-0 text-muted" aria-hidden />
                </summary>
                <p className="pb-4 text-[15px] leading-7 text-body prose-measure">{it.a}</p>
              </details>
            ))}
          </div>
        </Container>
      </section>

      <section id="cod" aria-labelledby="cod-title" className="-mb-24 scroll-mt-20 bg-band text-on-band">
        <Container className="grid gap-10 py-16 sm:py-20 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-end lg:gap-16">
          <div>
            <h2 id="cod-title" className="font-display text-[2rem] font-normal leading-[1.12] text-on-band sm:text-5xl">
              <span className="block text-on-band-muted">Pot verifica singur?</span>
              <span className="block text-on-band">Da. Totul e public.</span>
            </h2>
            <p className="mt-5 max-w-[60ch] text-lg leading-8 text-on-band">
              Codul, prompturile, răspunsurile modelelor și datele sunt pe GitHub, cu tot istoricul. Codul e sub AGPL-3.0, analizele și datele sub CC BY 4.0.
              Orice schimbare venită din afară trece prin aprobarea întreținătorului, pentru că acest cod rulează zilnic pe calculatorul lui, cu drept de
              publicare.
            </p>
          </div>
          <div className="flex flex-col items-start gap-5">
            {SOURCE_URL && (
              <a
                href={SOURCE_URL}
                target="_blank"
                rel="noopener noreferrer"
                {...trackAttrs('source_open', { link: 'repo' })}
                className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-on-band px-5 text-[15px] font-semibold text-band transition-colors hover:bg-surface"
              >
                Codul pe GitHub
                <ExternalLink className="h-4 w-4" aria-hidden />
              </a>
            )}
            {SOURCE_URL && (
              <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                {[
                  { href: `${SOURCE_URL}/blob/main/CONTRIBUTING.md`, label: 'Cum contribui', link: 'contributing' },
                  { href: `${SOURCE_URL}/blob/main/SECURITY.md`, label: 'Securitate', link: 'security' },
                  { href: `${SOURCE_URL}/blob/main/LICENSE-DATA.md`, label: 'Licența datelor', link: 'license_data' },
                ].map((l) => (
                  <li key={l.href}>
                    <a
                      href={l.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      {...trackAttrs('source_open', { link: l.link })}
                      className="inline-flex min-h-8 items-center font-medium text-on-band underline decoration-1 underline-offset-4 hover:decoration-2"
                    >
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Container>
      </section>
    </>
  );
}
