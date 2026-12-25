<p align="center">
  <a href="https://destraja.ro">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/readme/logo-dark.svg">
      <img src="public/destraja-logo.svg" alt="destrajă.ro" width="260">
    </picture>
  </a>
</p>

<p align="center">
  <b>Stăm de strajă. Să știi ce se pregătește.</b><br>
  Proiectele de lege de la Senat și Camera Deputaților, ordonanțele de urgență și legislația în vigoare, pe înțelesul tuturor.
</p>

<p align="center">
  <a href="https://destraja.ro"><b>destrajă.ro</b></a> ·
  <a href="https://destraja.ro/metodologie">Metodologie</a> ·
  <a href="https://destraja.ro/presa">Camera de presă</a> ·
  <a href="#licență">Licență</a> ·
  <a href="#in-english">English</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/home-dark.webp">
  <img src=".github/readme/home-light.webp" alt="Prima pagină destrajă.ro">
</picture>

## De ce am făcut site-ul

Când se pregătește o lege care te afectează, de obicei afli abia după ce a trecut. Textele stau în PDF-uri scanate pe site-urile Parlamentului, scrise în limbaj juridic, fără să-ți spună ce articol modifică de fapt din legea de azi.

Am făcut **destrajă.ro** (până pe 28 octombrie 2026, lastraja.ro) ca să poți urmări din timp ce se schimbă: proiectele de lege de la Senat și Camera Deputaților, ordonanțele de urgență ale Guvernului (inclusiv unde a ajuns legea lor de aprobare și când expiră termenul de adoptare tacită) și legislația în vigoare, la [destrajă.ro/acte](https://destraja.ro/acte).

Fiecare proiect nou e citit separat de trei modele AI (Gemini, Claude și ChatGPT), cu textul oficial și legea pe care o modifică. Multe proiecte mai vechi de la Cameră au deocamdată doar analiza ChatGPT, iar pagina lor o spune. Fiecare model dă un scor de risc de la 1 la 10, explică pe românește ce schimbă în viața de zi cu zi și unde sunt problemele. La Senat, unde consultarea e deschisă, site-ul îți pregătește textele pentru formular și un memoriu `.docx` completat direct în browser.

Un exemplu concret: la **OUG nr. 47/2026**, despre gazul pentru termoficare (scor 5,7), modelele au semnalat două schimbări strecurate fără legătură cu titlul, anume devansarea bonusurilor de performanță pentru ANAF și vamă pe 1 decembrie 2026 și măriri de salarii la firmele de stat fără memorandum al Guvernului. La **B660/2026**, proiect de la Senat despre accesul la informațiile publice (risc ridicat, 7,7), analiza arată cum criteriile vagi de refuz și tarifele neplafonate pot bloca cererile pe Legea 544.

La 21 decembrie 2026, site-ul urmărește 173 de proiecte de la Senat, dintre care 68 cu consultarea deschisă, 820 de proiecte înregistrate la Camera Deputaților în 2026 (plus 1.773 rămase din 2020–2025), 1.763 de ordonanțe de urgență din 2012 încoace, proiectele puse în consultare de șase ministere și circa 258.000 de acte din Monitorul Oficial pe `/acte`. Are 2.851 de analize, 1.289 dintre ele făcute de toate trei modelele. Cifrele la zi sunt pe [destrajă.ro/metodologie](https://destraja.ro/metodologie).

E un proiect civic independent, pe care îl fac și îl întrețin în timpul meu. Nu reprezint Parlamentul, Guvernul sau vreun partid.

## Ce găsești pe site

- **Senat și Camera Deputaților** (`/senat`, `/camera`, `/uitate`): proiectele din consultarea Senatului, toate proiectele de la Cameră din 2026 și cele din 2020–2025 încă în dezbatere, inclusiv proiectele blocate de luni sau ani fără niciun pas procedural.
- **Ordonanțe de urgență** (`/ordonante`): lista ordonanțelor pe ani, starea fiecăreia (în vigoare, abrogată, încorporată), unde e legea de aprobare, termenul de adoptare tacită cât e la Senat și marcaj când cel puțin două modele găsesc schimbări fără legătură cu titlul.
- **Proiectele ministerelor** (`/guvern`): ordonanțele, hotărârile și proiectele de lege puse în consultare publică înainte să ajungă la Guvern, cu termenul și adresa pentru propuneri.
- **Termene și proiecte urmărite** (`/termene`, `/urmarite`): toate termenele deschise, de la cel mai apropiat, și lista ta de proiecte, ținută doar în browser.
- **Legislația în vigoare și Monitorul Oficial** (`/acte`, `/monitorul-oficial`): biblioteca actelor din Monitorul Oficial, cu relații între acte și forme consolidate, plus statistici pe zile și ani din 1990 încoace și actele păstrate de dinainte de 1990.
- **Pagina fiecărui proiect** (`/legi/...`, `/camera/...`): scorul fiecărui model și unde nu sunt de acord, comparația pe perechi, lista „Ce e bine și ce strică”, ce s-a schimbat între forme, amendamentele din comisii, textul exact al articolelor modificate (la click pe referință) și kitul pentru trimiterea unei opinii oficiale.
- **Căutare** (`/cauta`): după număr de proiect, cuvinte obișnuite, numele unui parlamentar sau legea modificată.
- **Voturi nominale și parlamentari** (`/parlamentari`): cum a votat fiecare senator și deputat în plen, proiectele semnate ca inițiator și datele oficiale de contact de pe `senat.ro` și `cdep.ro`.
- **Avize și agendă** (`/agenda`): avizele CES (cu motivele citate), punctul de vedere al Guvernului, Consiliul Legislativ, Consiliul Fiscal, avizele comisiilor Camerei și calendarul ședințelor din ambele camere.
- **Presă, organizații și date pentru jurnaliști** (`/presa`): articole verificate cu poziția lor față de proiect, scrisorile și petițiile ONG-urilor și sindicatelor (cu semnatarii numărați din document), harta coalițiilor și export CSV.
- **Alerte pe e-mail** (`/abonare`): în zilele lucrătoare, doar când apare ceva nou la Senat, pe trei niveluri (toate proiectele, risc moderat și ridicat, doar risc ridicat).
- **MCP public și date deschise** (`/mcp`, `/date`): server MCP gratuit, fără cont și doar citire la `https://destraja.ro/api/mcp`, cu nouă unelte (`search`, patru pentru proiecte și patru pentru actele din bibliotecă), ca să poți întreba Claude, ChatGPT sau alt asistent direct despre proiecte și despre legile în vigoare.
- **Raportare de greșeli și noutăți** (`/noutati`): buton „Semnalează o greșeală” sub fiecare analiză și jurnalul tuturor schimbărilor făcute pe site.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/bill-dark.webp">
  <img src=".github/readme/bill-light.webp" alt="Pagina unui proiect pe destrajă.ro">
</picture>

### Punctul de vedere scris cu Claude Code

Skill-ul [`punct-de-vedere`](.claude/skills/punct-de-vedere/SKILL.md) scrie cu tine punctul de vedere: citește analiza
proiectului, te întreabă cine ești și cum te atinge legea, apoi pune e-mailul ca ciornă, cu memoriul .docx atașat, ca
să-l trimiți tu. Dă și textele pentru formularul Senatului, numărate la limitele lui. Pornește `claude` în clona
repo-ului și scrie `/punct-de-vedere https://destraja.ro/legi/b563-2026`. Ca să-l folosești din orice folder, copiază
`.claude/skills/punct-de-vedere/` în `~/.claude/skills/`.

Întrebările vin din skill-ul [`grilling`](https://github.com/mattpocock/skills/tree/main/skills/productivity/grilling) al lui Matt Pocock: câte o rundă, cu un
răspuns propus la fiecare întrebare. Un punct de vedere cântărește când arată un caz real, pe care inițiatorii nu l-au
văzut, iar întrebările scot acel caz la iveală. Instalează-l cu `claude plugins install mattpocock-skills`; fără el,
skill-ul folosește o copie (licență MIT) din `references/`.

## Cum funcționează

În fiecare zi lucrătoare la 09:30 rulează pe Mac-ul meu lanțul zilnic (`npm run straja:daily`), ajutat de două mașini virtuale pe NAS-ul meu: una citește listele și agendele Parlamentului pe parcursul zilei, cealaltă servește paginile de la `/acte` și căutarea.

1. **Sursele oficiale:** citim proiectele și documentele de pe `senat.ro` și `cdep.ro`, textul în vigoare al articolelor modificate și indexul de pe `legislatie.just.ro`, prima pagină a Monitorului Oficial și notele de fundamentare de pe `gov.ro`. PDF-urile scanate sunt citite local cu [MinerU](https://github.com/opendatalab/MinerU) și verificate pagină cu pagină cu Tesseract.
2. **Consiliul celor trei modele:** fiecare text nou e citit separat de Gemini (Gemini 4 Neon prin `agy`), Claude și ChatGPT (GPT 6.1 Sol prin `codex`), împreună cu textul în vigoare al articolelor pe care le modifică. Separat, un model deschis (`d3-ultra`) compară proiectele pe perechi, iar poziția articolelor de presă o clasifică `GLiDE`, `d3-ultra` și `GPT-6 Luna`.
3. **Verificări deterministe în cod:** dincolo de modele, codul verifică citatele față de documentele oficiale, numără semnatarii petițiilor, citește voturile și avizele comisiilor, verifică prospețimea datelor și publică site-ul static pe Cloudflare.

Toate detaliile pentru cititori sunt pe [destrajă.ro/metodologie](https://destraja.ro/metodologie). Partea tehnică de operare e în [docs/intretinere.md](docs/intretinere.md).

## De ce poți avea încredere

- **Modelele nu au unelte când citesc proiectele și rapoartele.** Primesc textul în prompt, într-un folder gol, fără terminal, fără fișiere și fără chei de acces, și răspund cu JSON. Doar căutarea în presă și cea a pozițiilor organizațiilor au acces la căutare web, tot fără terminal și fără fișiere.
- **Citatele și documentele sunt verificate în cod.** Un motiv dintr-un aviz, un punct din „Ce e bine și ce strică”, un articol de presă sau o poziție a unei organizații apare pe site doar dacă documentul există și citatul se găsește literal în text. Păstrăm copii ale PDF-urilor oficiale, cu amprente publice la `/documente/amprente.json`, și le verificăm săptămânal față de sursă.
- **Tot istoricul e în git.** Codul, prompturile, datele și răspunsurile modelelor sunt publice. Fiecare pagină de proiect spune când a fost făcută analiza și marchează deschis dacă o secțiune e în curs de actualizare.
- **Corecturile au reguli clare.** Când cineva semnalează o greșeală, toate cele trei modele o verifică față de textul oficial. Analiza se corectează automat doar dacă toate trei confirmă eroarea cu citate verificate; altfel, raportul ajunge la mine, iar cine și-a lăsat e-mailul primește răspuns. Corecturile rămân vizibile pe pagina proiectului.
- **Fără conturi și fără reclame.** Statisticile (Google Analytics) pornesc doar după ce accepți.

## Pornește site-ul local

Pentru site ajunge Node.js 20; testele și scripturile au nevoie de Node.js 24. Datele sunt deja în `data/`, deci nu-ți trebuie chei AI ca să rulezi site-ul.

```bash
git clone https://github.com/eek/destraja.ro.git
cd destraja.ro
npm install
npm run dev       # http://localhost:3000
```

| Comandă | Ce face |
|---|---|
| `npm run dev` | pornește site-ul în modul de dezvoltare |
| `npm run build` | face exportul static în `out/` |
| `npm run preview` | build plus Worker-ul și D1 local (`wrangler dev`) |
| `npm test` | rulează testele scripturilor din `scripts/lib/` |
| `npm run deploy` | migrațiile D1, build și publicarea pe destraja.ro (pentru întreținere) |

Pentru lanțul zilnic, structura folderelor, datele din `data/`, alerte și rularea locală cu Worker, vezi [docs/intretinere.md](docs/intretinere.md).

## Contribuie

Dacă găsești un bug, o problemă de afișare sau ai o idee bună, deschide un issue sau un pull request. Pașii sunt în [CONTRIBUTING.md](CONTRIBUTING.md). Dacă vezi o greșeală într-o analiză de proiect, trimite-o direct din butonul „Semnalează o greșeală” de pe pagina proiectului, nu prin PR. Problemele de securitate se trimit privat; vezi [SECURITY.md](SECURITY.md).

Site-ul e mai bun datorită celor care au pus umărul (lista completă e pe [destrajă.ro/contributori](https://destraja.ro/contributori)):

- [@rboarescu](https://github.com/rboarescu), pentru codul care aduce textul în vigoare al articolelor modificate de pe `legislatie.just.ro` ([PR #5](https://github.com/eek/destraja.ro/pull/5)) și ideea verificării capcanelor pe articole cu citate exacte;
- [Gabi Udrescu](https://github.com/gabiudrescu), pentru skill-ul Claude Code care te ajută să scrii un punct de vedere pas cu pas ([PR #4](https://github.com/eek/destraja.ro/pull/4));
- [@pdumitri](https://github.com/pdumitri), pentru observațiile despre site și descărcarea punctelor de vedere ([issues #2](https://github.com/eek/destraja.ro/issues/2) și [#7](https://github.com/eek/destraja.ro/issues/7));
- și toți cititorii care semnalează greșeli în analize.

## Licență

- **Codul:** [AGPL-3.0](LICENSE). Dacă rulezi o versiune modificată pe un site, publică și tu modificările.
- **Analizele și datele:** [CC BY 4.0](LICENSE-DATA.md). Le poți prelua și adapta, inclusiv în scop comercial, dacă citezi sursa: online, cu link la pagina proiectului pe destrajă.ro; în tipar, la radio sau la TV, „potrivit destrajă.ro”. Textele oficiale, citatele de presă, datele de contact ale parlamentarilor și logoul nu intră în licență; detalii în [LICENSE-DATA.md](LICENSE-DATA.md).
- **OCR:** textul documentelor scanate e recunoscut cu [MinerU](https://github.com/opendatalab/MinerU) (OpenDataLab, MinerU Open Source License, bazată pe Apache-2.0; modelul MinerU2.5-Pro, Apache-2.0) și verificat cu [Tesseract](https://github.com/tesseract-ocr/tesseract) (Apache-2.0).

## In English

I built **destrajă.ro** ("on guard", from *a sta de strajă*) so people in Romania can see what laws are being prepared before they quietly pass. It tracks bills in both chambers of Parliament (the Senate and the Chamber of Deputies), drafts put up for consultation by ministries, Government emergency ordinances (with their approval bill, tacit-adoption deadline, and riders unrelated to the title), and the law in force at [destrajă.ro/acte](https://destraja.ro/acte). It is an independent civic project, not affiliated with any party or institution.

Every weekday at 09:30, a pipeline on my Mac pulls new bills, ordinances and documents from `senat.ro`, `cdep.ro`, `legislatie.just.ro`, Monitorul Oficial and `gov.ro`. Scanned PDFs are read locally with MinerU (OpenDataLab) and checked page by page with Tesseract. Three AI models (Gemini 4 Neon, Claude, and GPT 6.1 Sol) read each new text separately, along with the current law it amends (many older Chamber bills have only been read by ChatGPT so far), and each produces a 1–10 risk score and plain-Romanian findings.

You get search, nominal plenary votes, MP profiles with official contacts, committee and institution opinions, verified press coverage, organisations' letters and petitions, weekday e-mail alerts, and a free read-only public MCP server at `https://destraja.ro/api/mcp` with nine tools, for bills and for the law in force.

The models run without tools when reading bills or error reports, quotes and signatories are verified in code against the source documents, copies of official PDFs are archived with public hashes, and all data history lives in git. Reader-reported errors are re-checked by all three models against the official text and only auto-corrected when all three agree with verified quotes.

Built with Next.js (static export) on Cloudflare, with two VMs on my NAS feeding `/acte`, search and the parliamentary agendas. Code is [AGPL-3.0](LICENSE); analyses and structured data are [CC BY 4.0](LICENSE-DATA.md) (credit "destrajă.ro" with a link to the page).
