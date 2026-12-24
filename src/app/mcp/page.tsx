import type { Metadata } from 'next';
import Link from '@/components/site/Link';
import { ArrowUpRight, ExternalLink } from 'lucide-react';
import { Container, btnSecondary, linkCls, panel } from '@/components/ui';
import CopyLine from '@/components/mcp/CopyLine';
import { CONTENT_LICENSE, SITE_URL, SOURCE_URL } from '@/lib/site';

// „Conectează-ți AI-ul”: pagina pentru cititori a MCP-ului public (worker/mcp.ts): adresa, cum îl adaugi în fiecare client
// (pașii verificați pe documentația oficială la 25 noiembrie 2026; sursele sunt în comentariile din CLIENTS), ce poți
// întreba, ce date primește asistentul și unde se opresc, costul și licența. Numele uneltelor și limitele trebuie să rămână
// la fel ca în worker/mcp-tools.ts, worker/mcp-acts.ts și wrangler.jsonc (MCP_LIMIT, MCP_SEARCH_LIMIT).

const MCP_URL = `${SITE_URL}/api/mcp`;
const DESCRIPTION =
  'Adaugi o adresă în Claude, ChatGPT sau alt asistent AI și îl poți întreba despre legile în vigoare și despre proiectele din Parlament, cu sursa fiecărui răspuns. Gratuit, fără cont, date deschise.';

export const metadata: Metadata = {
  title: 'Conectează-ți AI-ul la legislația României',
  description: DESCRIPTION,
  alternates: { canonical: '/mcp' },
  openGraph: { title: 'Conectează-ți AI-ul la legislația României · destrajă.ro', description: DESCRIPTION },
};

const h2 = 'font-display text-[clamp(1.95rem,4.2vw,3rem)] font-medium leading-[1.06] tracking-[-0.022em] text-ink';
const p = 'mt-3 text-[15px] leading-7 text-body';

const EXAMPLES = [
  {
    ask: 'Am contract de muncă pe perioadă determinată. Cât poate dura, după Codul muncii? Citează articolul.',
    does: 'Găsește Codul muncii, citește articolul din forma de azi și îți dă legătura.',
  },
  {
    ask: 'Ce proiecte de lege din Parlament schimbă Codul muncii și cât de riscante sunt?',
    does: 'Caută proiectele, citește dosarul fiecăruia și scorul celor trei modele.',
  },
  {
    ask: 'Ce a schimbat OUG 44/2026?',
    does: 'Citește actele pe care le modifică ordonanța și spune ce e confirmat și ce nu.',
  },
];

const TOOL_GROUPS = [
  {
    title: 'Legea de azi',
    tools: [
      ['search_acts', 'Caută un act după citare („Legea 95/2006”, „OUG 57/2019”, „codul fiscal”) sau după cuvinte din titlu.'],
      ['get_act', 'Fișa actului: publicarea în Monitorul Oficial, republicările, formele consolidate, de câte ori a fost modificat și de cine, iar la o lege aproape golită de abrogări, ce articole au mai rămas.'],
      ['get_act_text', 'Textul: un articol („art. 5^1”), cuprinsul sau tot actul pe pagini, în forma de azi, în cea publicată sau la o dată.'],
      ['get_act_relations', 'Toate modificările unui act sau tot ce schimbă el în alte acte, fiecare cu sursa și cu gradul de încredere.'],
    ],
  },
  {
    title: 'Ce se schimbă în Parlament',
    tools: [
      ['search_bills', 'Caută proiecte după număr, după inițiator sau după o întrebare obișnuită, cu pasajul din text care se potrivește.'],
      ['list_bills', 'Proiectele în dezbatere, cu termenul cel mai apropiat întâi; doar o cameră, un nivel de risc sau consultările deschise.'],
      ['get_bill', 'Dosarul unui proiect: unde e acum, termenele, ce au găsit cele trei modele și ce legi în vigoare modifică.'],
      ['get_submission_context', 'Tot ce trebuie pentru un punct de vedere: consultarea, comisia căreia îi scrii, câmpurile pregătite și memoriul.'],
    ],
  },
  {
    title: 'Amândouă deodată',
    tools: [['search', 'O singură căutare în acte și în proiecte, pentru întrebări ca „ce spune legea despre X și ce se schimbă”.']],
  },
] as const;

// Pașii fiecărui client, verificați pe 25 noiembrie 2026:
// Claude: support.claude.com/en/articles/11175166 (Customize → Connectors, „No sign in”, planul gratuit: un conector).
// ChatGPT: help.openai.com/en/articles/12584461 și developers.openai.com/apps-sdk/deploy/connect-chatgpt (Plugins → „Add custom MCP server”).
// Claude Code: code.claude.com/docs/en/mcp. Cursor: cursor.com/docs/context/mcp și /mcp/install-links (legătura cursor://…).
// VS Code: code.visualstudio.com/docs/agents/reference/mcp-configuration. Gemini CLI: geminicli.com/docs/tools/mcp-server.
// Antigravity CLI: `agy mcp add --help` (adresele http sunt recunoscute singure). Codex: `codex mcp add --help` (--url).
const CURSOR_LINK = `cursor://anysphere.cursor-deeplink/mcp/install?name=destraja&config=${encodeURIComponent(Buffer.from(JSON.stringify({ url: MCP_URL })).toString('base64'))}`;

type Client = { id: string; name: string; steps: string[]; copy?: { text: string; item: string; what: string }; link?: { href: string; label: string }; note?: string };
const CLIENTS: Client[] = [
  {
    id: 'claude',
    name: 'Claude: claude.ai și aplicațiile Claude',
    steps: [
      'Deschide Customize → Connectors și apasă „+ Add”, apoi „Add custom connector”.',
      'La nume scrie destrajă.ro, la adresă lipește adresa de mai sus și apasă „Continue”.',
      'La Authentication alege „No sign in”, apoi „Add”.',
      'Într-o conversație, apasă „+” → „Connectors” și pornește destrajă.ro.',
    ],
    note: 'Merge și pe planul gratuit, unde poți avea un singur conector personalizat. În Team și Enterprise îl adaugă administratorul, în Organization settings → Connectors.',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    steps: [
      'Pe chatgpt.com/plugins apasă „+”, apoi „Add custom MCP server”.',
      'Scrie numele destrajă.ro și, la Connection, adresa de mai sus. Serverul nu cere cont, deci nu configurezi autentificare.',
      'Bifează „I understand and want to continue” și alege „Create as a plugin”.',
      'Instalează pluginul, apoi, într-o conversație nouă, scrie @ și alege destrajă.ro.',
    ],
    note: 'Doar pe web și doar pe abonamentele care permit servere MCP proprii (Business, Enterprise și Edu; pe Pro, doar unelte de citire, cum sunt toate acestea). Dacă nu vezi „Add custom MCP server”, abonamentul sau administratorul nu permite încă.',
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    steps: ['În terminal:'],
    copy: { text: `claude mcp add --transport http destraja ${MCP_URL}`, item: 'claude-code', what: 'comanda pentru Claude Code' },
    note: 'Cu --scope user, serverul e disponibil în toate proiectele tale.',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    steps: ['Apasă legătura de mai jos, sau pune serverul în ~/.cursor/mcp.json (pentru toate proiectele) ori în .cursor/mcp.json (doar pentru unul):'],
    copy: { text: `{ "mcpServers": { "destraja": { "url": "${MCP_URL}" } } }`, item: 'cursor', what: 'configurația pentru Cursor' },
    link: { href: CURSOR_LINK, label: 'Adaugă în Cursor' },
  },
  {
    id: 'vscode',
    name: 'VS Code',
    steps: ['Din Command Palette rulează „MCP: Add Server”, alege HTTP și lipește adresa. Sau pune serverul în .vscode/mcp.json:'],
    copy: { text: `{ "servers": { "destraja": { "type": "http", "url": "${MCP_URL}" } } }`, item: 'vscode', what: 'configurația pentru VS Code' },
  },
  {
    id: 'antigravity',
    name: 'Antigravity CLI și Gemini CLI',
    steps: ['În terminal, pentru Antigravity CLI:'],
    copy: { text: `agy mcp add destraja ${MCP_URL}`, item: 'antigravity', what: 'comanda pentru Antigravity CLI' },
    note: `În Gemini CLI, care a fost înlocuit de Antigravity CLI: gemini mcp add --transport http destraja ${MCP_URL}`,
  },
  {
    id: 'codex',
    name: 'Codex',
    steps: ['În terminal:'],
    copy: { text: `codex mcp add destraja --url ${MCP_URL}`, item: 'codex', what: 'comanda pentru Codex' },
  },
];

const CURL = `curl -s ${MCP_URL} -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -H 'mcp-protocol-version: 2025-06-18' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`;

export default function McpPage() {
  return (
    <>
      <section aria-labelledby="mcp-title" className="border-b border-line">
        <Container className="grid gap-10 pt-10 pb-12 sm:pt-14 sm:pb-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-16">
          <div>
            <h1 id="mcp-title" className="font-display text-[clamp(2.4rem,5.4vw,4rem)] font-normal leading-[1.03] tracking-[-0.03em] text-balance">
              <span className="block text-muted">Conectează-ți AI-ul</span>
              <span className="block font-medium text-ink">la legislația României.</span>
            </h1>
            <p className="mt-5 max-w-[56ch] text-lg leading-8 text-body">
              Asistentul pe care îl folosești deja, Claude, ChatGPT sau altul, poate căuta direct în legile în vigoare și în proiectele din
              Parlament. Îți răspunde cu articolul citat și cu legătura la sursă, ca să poți verifica.
            </p>
            <div className="mt-8 max-w-[62ch]">
              <p className="mb-2 text-sm font-semibold text-ink">Adresa pe care o adaugi în asistent</p>
              <CopyLine text={MCP_URL} item="url" what="adresa serverului MCP" />
              <p className="mt-3 text-[15px] leading-7 text-body">
                <b className="font-semibold text-ink">Gratuit, fără cont și fără cheie.</b> Doar citire: asistentul nu poate trimite nimic în numele
                tău. <a href="#adauga" className={linkCls}>Pașii pentru fiecare asistent</a>
              </p>
            </div>
          </div>

          <div className={`${panel} p-5 sm:p-7`}>
            <h2 className="text-base font-semibold text-ink">Întreabă-l, de exemplu</h2>
            <ul className="mt-2">
              {EXAMPLES.map((e) => (
                <li key={e.ask} className="border-b border-line py-4 last:border-0 last:pb-0">
                  <p className="font-display text-[1.2rem] leading-snug text-ink">„{e.ask}”</p>
                  <p className="mt-1.5 text-sm leading-6 text-muted">{e.does}</p>
                </li>
              ))}
            </ul>
          </div>
        </Container>
      </section>

      <Container className="py-12 sm:py-16">
        <section aria-labelledby="adauga" className="grid gap-10 lg:grid-cols-[minmax(0,78ch)_minmax(0,1fr)] lg:gap-14">
          <div className="min-w-0">
            <h2 id="adauga" className={`${h2} scroll-mt-24`}>
              Cum îl adaugi
            </h2>
            <p className={p}>Peste tot ai nevoie doar de adresa de mai sus. Pașii sunt verificați pe documentația fiecărui asistent.</p>
            <ul className={`${panel} mt-6 divide-y divide-line`}>
              {CLIENTS.map((c) => (
                <li key={c.id} id={c.id} className="scroll-mt-24 p-5 sm:p-6">
                  <h3 className="text-[17px] font-semibold text-ink">{c.name}</h3>
                  {c.steps.length > 1 ? (
                    <ol className="mt-2 list-decimal space-y-1 pl-5 text-[15px] leading-7 text-body marker:text-muted marker:tabular-nums">
                      {c.steps.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ol>
                  ) : (
                    <p className="mt-1.5 text-[15px] leading-7 text-body">{c.steps[0]}</p>
                  )}
                  {c.copy && (
                    <div className="mt-3">
                      <CopyLine text={c.copy.text} item={c.copy.item} what={c.copy.what} />
                    </div>
                  )}
                  {c.link && (
                    <a href={c.link.href} className={`${btnSecondary} mt-3 min-h-11 px-4 text-sm`}>
                      {c.link.label}
                      <ArrowUpRight className="h-4 w-4" aria-hidden />
                    </a>
                  )}
                  {c.note && <p className="mt-2.5 text-sm leading-6 text-muted [overflow-wrap:anywhere]">{c.note}</p>}
                </li>
              ))}
            </ul>
          </div>
          <aside aria-label="Adresa și asistenții" className="hidden lg:block">
            <div className="sticky top-28 mt-[7.25rem]">
              <p className="mb-2 text-sm font-semibold text-ink">Adresa</p>
              <CopyLine text={MCP_URL} item="url-side" what="adresa serverului MCP" />
              <p className="mt-6 text-sm font-semibold text-ink">Sari la</p>
              <ul className="mt-1 border-t border-line text-[15px]">
                {CLIENTS.map((c) => (
                  <li key={c.id} className="border-b border-line">
                    <a href={`#${c.id}`} className="flex min-h-11 items-center text-body hover:text-ink hover:underline">
                      {c.name.split(':')[0]}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </section>

        <section aria-labelledby="unelte" className="mt-16 sm:mt-20">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-end lg:gap-14">
            <h2 id="unelte" className={h2}>
              Ce face cu întrebarea ta
            </h2>
            <p className="max-w-[58ch] text-[17px] leading-relaxed text-body">
              Asistentul alege singur unealta potrivită și poate folosi mai multe la aceeași întrebare: găsește legea, citește articolul, apoi caută
              proiectele care o schimbă.
            </p>
          </div>
          <div className="mt-8 grid gap-x-12 gap-y-8 lg:grid-cols-2">
            {TOOL_GROUPS.map((g) => (
              <div key={g.title} className={g.tools.length === 1 ? 'lg:col-span-2' : ''}>
                <h3 className="border-b border-line-strong pb-2 text-base font-semibold text-ink">{g.title}</h3>
                <dl>
                  {g.tools.map(([name, what]) => (
                    <div key={name} className="grid gap-1 border-b border-line py-3.5 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:gap-4">
                      <dt className="font-mono text-[13px] leading-7 font-semibold text-ink">{name}</dt>
                      <dd className="text-[15px] leading-7 text-body">{what}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </section>

        <div className="mt-16 grid gap-12 sm:mt-20 lg:grid-cols-2">
          <section aria-labelledby="date">
            <h2 id="date" className={h2}>
              Ce date are și unde se opresc
            </h2>
            <h3 className="mt-6 text-base font-semibold text-ink">Legile și celelalte acte</h3>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-[15px] leading-7 text-body marker:text-muted">
              <li>
                Aproape 250.000 de acte publicate în Monitorul Oficial: legi, ordonanțe, hotărâri ale Guvernului, coduri, decrete (și cele de dinainte de
                1990), decizii ale Curții Constituționale, ordine. Textele și formele consolidate vin de la Portalul Legislativ al Ministerului
                Justiției.
              </li>
              <li>
                <b className="font-semibold text-ink">Textul oficial e cel publicat în Monitorul Oficial.</b> Formele consolidate sunt informative și
                pot rămâne în urmă: asistentul primește data formei și modificările publicate după ea.
              </li>
              <li>
                Legăturile dintre acte (cine modifică, cine abrogă) sunt încă în verificare. Numărăm doar legăturile confirmate din două surse
                sau citite direct în textul legii; celelalte ajung la asistent marcate „neconfirmat”. Un act apare abrogat doar cu o abrogare confirmată, iar „în
                vigoare” nu e presupus niciodată.
              </li>
              <li>
                Căutarea actelor se uită în titluri și în citări, nu în tot textul. Unele acte nu au text la noi (prea mari sau cu date personale);
                atunci asistentul primește legătura la Portalul Legislativ.
              </li>
            </ul>
            <h3 className="mt-6 text-base font-semibold text-ink">Proiectele din Parlament</h3>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-[15px] leading-7 text-body marker:text-muted">
              <li>
                Proiectele din consultarea publică a Senatului și cele în dezbatere la Camera Deputaților, cu stadiul din fișele oficiale, citite în
                fiecare zi lucrătoare.
              </li>
              <li>
                Rezumatul și scorul de risc vin de la modelele AI care au citit proiectul: Gemini, Claude și ChatGPT sau, la multe proiecte mai vechi
                de la Cameră, deocamdată doar ChatGPT. Pot greși și nu sunt consultanță juridică; fiecare răspuns are legătura la textul oficial.
              </li>
              <li>
                Termenele spun pentru cine sunt: consultarea publică e separată de pașii Parlamentului. Un termen lipsă înseamnă că nu-l știm, nu că e
                deschis.
              </li>
            </ul>
          </section>

          <section aria-labelledby="cost">
            <h2 id="cost" className={h2}>
              Cât costă
            </h2>
            <p className="mt-6 font-display text-[1.45rem] leading-snug text-ink">Nimic. Fără cont, fără cheie, fără abonament.</p>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-7 text-body marker:text-muted">
              <li>
                Datele sunt deschise, sub licența{' '}
                <a href={CONTENT_LICENSE.url} target="_blank" rel="noopener noreferrer" className={linkCls}>
                  {CONTENT_LICENSE.name}
                </a>
                : le poți folosi oricum, cu sursa „destrajă.ro” și legătura.{' '}
                <Link href="/presa#citare" className={linkCls}>
                  Cum ne citezi
                </Link>
                .
              </li>
              <li>
                Cel mult 180 de cereri pe minut de la aceeași adresă; o conversație folosește de obicei între 4 și 10. Căutarea după sens în proiecte
                are 30 pe minut, după care asistentul caută în titluri și i se spune asta.
              </li>
              <li>
                Nu păstrăm ce întrebi. Textul unei căutări ajunge doar la serverele noastre de căutare și de acte, ca să găsească rezultatele.{' '}
                <Link href="/confidentialitate#mcp" className={linkCls}>
                  Detalii în politica de confidențialitate
                </Link>
                . Conversația cu asistentul rămâne la firma care îl face.
              </li>
              <li>
                Dacă vezi o greșeală, folosește „Semnalează o greșeală” pe pagina proiectului
                {SOURCE_URL && (
                  <>
                    {' '}ori scrie-ne pe{' '}
                    <a href={`${SOURCE_URL}/issues`} target="_blank" rel="noopener noreferrer" className={linkCls}>
                      GitHub
                    </a>
                  </>
                )}
                .
              </li>
            </ul>
          </section>
        </div>

        <section aria-labelledby="tehnic" className={`${panel} mt-16 p-5 sm:mt-20 sm:p-7`}>
          <h2 id="tehnic" className="text-lg font-semibold text-ink">
            Pentru programatori
          </h2>
          <ul className="mt-3 space-y-2 text-[15px] leading-7 text-body">
            <li>
              Protocolul MCP 2025-06-18 (acceptă și 2025-03-26), transport Streamable HTTP fără sesiuni: fiecare POST are un singur mesaj
              JSON-RPC, iar răspunsul e JSON, fără SSE. Clientul trimite antetul <code className="font-mono text-[13px]">Accept: application/json, text/event-stream</code>;
              un GET primește 405.
            </li>
            <li>
              Toate cele nouă unelte sunt doar citire. Răspunsurile au atât text, cât și structuredContent, cu data datelor, licența și sursele.
              Uneltele pentru acte citesc API-ul JSON de la{' '}
              <a href="https://destraja.ro/acte/api/sanatate" className={`${linkCls} break-all`}>
                destraja.ro/acte/api
              </a>
              .
            </li>
            <li>
              Pentru analize pe toate proiectele, ia direct fișierele JSON: lista lor e în{' '}
              <a href={`${SITE_URL}/date/manifest.json`} className={`${linkCls} break-all`}>
                /date/manifest.json
              </a>
              .
            </li>
          </ul>
          <p className="mt-4 text-sm font-semibold text-ink">Probă rapidă a transportului</p>
          <p className="mt-1 text-sm leading-6 text-muted">
            Un client MCP adevărat trimite întâi initialize și notifications/initialized; serverul n-are sesiuni, deci și o cerere directă
            primește răspuns.
          </p>
          <div className="mt-2">
            <CopyLine text={CURL} item="curl" what="comanda de probă" />
          </div>
          {SOURCE_URL && (
            <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className={`${linkCls} mt-4 inline-flex items-center gap-1 text-sm`}>
              Codul sursă (AGPL-3.0)
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          )}
        </section>
      </Container>
    </>
  );
}
