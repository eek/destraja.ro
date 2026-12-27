# Întreținere destrajă.ro

Note tehnice pentru rularea zilnică, structura repo-ului, date, alerte, rapoarte și dezvoltare locală. Pentru prezentarea proiectului, vezi [README.md](../README.md).

## Structura

| Folder | Ce e |
|---|---|
| `src/app/` | paginile site-ului (Next.js, export static): `/senat`, `/camera`, `/legi`, `/guvern`, `/ordonante`, `/termene`, `/agenda`, `/urmarite`, `/cauta`, `/parlamentari`, `/uitate`, `/trimiteri`, `/monitorul-oficial`, `/presa`, `/noutati` (luna curentă; celelalte la `/noutati/AAAA-LL`, jurnalul la `/noutati/jurnal`), `/metodologie`, `/confidentialitate`, `/abonare`, `/contributori`, `/mcp`, `/admin` |
| `src/components/` | componentele UI; satul 3D (three.js) e în `home/sat/` |
| `src/lib/` | citirea datelor, calculele pentru grafice, exportul, prospețimea analizelor, Google Analytics |
| `worker/` | Worker-ul Cloudflare: proxy cu cache pentru `/acte*`, copii PDF din R2 la `/documente/*`, `/api/mcp`, rapoarte (`/api/report`, `/api/report/act`), abonări și alerte (`/api/subscribe`, `/api/digest`, `/api/mail/events`), jurnal de căutări (`/api/cauta`), supraveghere (`/api/run`), `/admin*` (după Cloudflare Access); cronul de 15 minute trimite confirmările rămase la coadă și șterge la termen cererile neconfirmate, rapoartele închise despre acte și căutările vechi (`worker/cleanup.ts`) |
| `acte-server/` | serverul pentru `/acte` de pe VM-ul `destraja-search` și uneltele lui de release |
| `migrations/` | schema bazei D1 |
| `scripts/` | lanțul zilnic: Senat, Cameră, ordonanțe, OCR, modele, presă, poziții, parlamentari, voturi, avize, citări, Monitorul Oficial, documente, alerte |
| `.agents/` | agenții Gemini (`lastraja-offline` fără unelte, `lastraja-web` doar cu căutare web) |
| `email/` | șablonul și anunțurile pentru e-mailuri |
| `data/` | datele publicate și istoricul lor în git |
| `public/docs/` | memoriile `.docx` |

## Lanțul zilnic

`npm run straja:daily` (`scripts/straja-daily.mjs`) rulează luni–vineri la 09:30 prin launchd (`scripts/launchd/`, `scripts/install-daily.sh`, care instalează și jobul rapoartelor, la 10 minute; `--remove` le oprește pe amândouă). Un VM de pe NAS (`destraja`) citește lista Senatului la 07:30 și 12:30, ordinile de zi ale Senatului la 2 ore și ale Camerei la 3 ore, plus fișele Camerei (configurat prin `.cache/agenda-vm`).

De ce are nevoie rularea:
- CLI-urile `agy` (Gemini 4 Neon, `gemini-4-neon-high`), `claude` și `codex` (GPT 6.1 Sol, `gpt-6.1-sol`), autentificate (implicit în `~/.local/bin`, sau căile din `AGY_BIN`, `CLAUDE_BIN`, `CODEX_BIN`). Cu `.cache/ai-vm`, apelurile pot rula prin SSH pe VM (`scripts/vm/ai-run.mjs`, cu fallback local; `AI_LOCAL=1` forțează rularea pe Mac).
- OCR-ul: `brew install uv tesseract ocrmypdf`, apoi `sh scripts/install-ocr.sh`. Pune MinerU 4 într-un venv Python 3.12 în `~/.local/share/lastraja-ocr` (cu modelele, ~3 GB pe disc; o rulare ține 4–9 GB de RAM) și copiază acolo limbile Tesseract `ron`, `eng` și `osd`, ca un `brew upgrade` să nu strice româna. Fără MinerU textele se citesc doar cu Tesseract, iar fără `ocrmypdf` rămâne stratul de text al PDF-ului.
- Modelul local pentru poziția articolelor de presă (`GLiDE`, plus `trafilatura`; `mobius-1` vine prin System One, cu `VLLM_API_KEY` din `.env`): vezi [scripts/local-models/README.md](../scripts/local-models/README.md).
- Tokenurile din `.env` (`CLOUDFLARE_API_TOKEN`, `DIGEST_TOKEN` etc.).

Rularea publică de două ori. Partea întâi (pașii 1–5) aduce sursele și face analizele proiectelor noi; după ea vin prima publicare, pe la prânz, și alertele. Partea a doua (pașii 7–10) e întreținerea care ține ore; după ea vine a doua publicare, doar dacă s-a schimbat ceva din ce intră în build.

1. **Senat și ordonanțe:** `straja-sync.mjs` (ia lista de pe VM dacă e de azi, altfel citește direct `senat.ro`), apoi `straja-oug.mjs --detect` și `--senat` (ordonanțele noi de pe Portalul Legislativ, prima pagină a Monitorului Oficial și notele de fundamentare de pe `gov.ro`, plus legea lor de aprobare la Senat) și `straja-tabel-semnaturi.mjs`.
2. **Textul în vigoare:** `straja-baseline.mjs` ia textul de acum al articolelor modificate, în ordine: din copia locală a bibliotecii de acte (`--sync` o aduce întâi), de la Consiliul Legislativ (cel mult 60 de cereri la prima citire a zilei și câte 20 la celelalte, una la 5 secunde; primul refuz le oprește până a doua zi) și, dacă răspunde, de pe `legislatie.just.ro`. După 25 min nu mai începe alte proiecte; un pas căzut se încearcă iar înaintea analizelor Camerei, înaintea primei publicări și după ea.
3. **Analizele Senatului și ale ordonanțelor noi:** `straja-council.mjs` analizează proiectele noi de la Senat, analizele făcute fără legea în vigoare (`scripts/lib/redo.mjs`) și ordonanțele noi (`--oug --new`).
4. **Ministerele și Camera Deputaților:** `straja-guvern.mjs` (proiectele în consultare de pe paginile a șase ministere) și analizele lor (`straja-council.mjs --guvern --max=5`), apoi `straja-camera.mjs`, ordinile de zi (`straja-cdep-agenda.mjs`), rezultatele ședințelor (`straja-cdep-plen.mjs`), anii 2020–2025 (`straja-cdep-vechi.mjs`), fișele noi/schimbate (`straja-cdep.mjs`), analizele (`straja-council.mjs --camera`) și voturile nominale din plen (`straja-votes.mjs`).
5. **Listele proiectelor noi și ce mai cere publicarea:** rapoartele cititorilor (`straja-reports.mjs --defer-notify`), „Ce e bine și ce strică” (`straja-balance.mjs`) și textele articolelor din popover (`straja-citari.mjs`) pentru proiectele în consultare și cele analizate azi, memoriile (`straja-docx.mjs`), agendele de pe VM, copiile PDF-urilor (`straja-documente.mjs --arhiva`), exportul bibliotecii de acte (`acte-links.mjs`) și, din el, cifrele din Monitorul Oficial (`straja-mo.mjs`, fără rețea; iese cu eroare când biblioteca e în urmă cu peste 3 zile lucrătoare). Titlul și rezumatul analizelor noi sunt comparate cu textul (`straja-rezumat.mjs --noi`); cele vechi, câte 15 pe zi, în partea a doua.
6. **Publicarea** (aceeași de fiecare dată): ia lacătul `ops/build.lock`, verifică fiecare fișier de date (`scripts/lib/publish-gate.mjs`; unul stricat ia varianta publicată ultima oară), aplică migrațiile D1, face `next build`, rulează `check-seo.mjs`, publică pe Cloudflare (`wrangler deploy`), scrie lista legăturilor contestate de cititori (`acte-contested.mjs`) și actualizează serverul `/acte` dacă există `.cache/acte-release`. Apoi trimite rezultatele rapoartelor (`straja-reports.mjs --notify`) și ediția zilnică de alerte (`straja-digest.mjs --send`), cel mult una pe zi, și face commit cu datele. Dacă prima publicare nu merge, a doua publică tot și trimite alertele.
7. **Învechite, comparații, avize:** textele documentelor noi ale proiectelor recitite (`straja-sync.mjs --texte --minute=45`) și legea lor, cozile de rezultate învechite (`check-fresh.mjs`), analizele învechite (`--stale`, 3 pe zi cu cele de la pasul 3), comparațiile formelor (`--versions`, `--versions --refresh`), amendamentele (`straja-amendments.mjs`), avizele (`straja-ces.mjs`, `straja-avize.mjs`, instituții și `--comisii`), restul listelor „Ce e bine și ce strică” (30 pe zi cu cele de la pasul 5) și, dacă există `.cache/pairwise-on`, comparația pe perechi cu `d3-ultra` (`straja-pairwise.mjs`).
8. **Presă, poziții, istoric, parlamentari:** `straja-news.mjs --index` (articolele din indexul de știri), `straja-positions.mjs --due`, `straja-stance.mjs` (`GLiDE`, `mobius-1` și `GPT-6 Luna`), `straja-istoric.mjs` și `straja-mps.mjs`. Lunea rulează și căutarea pe web cu cele trei modele (`straja-news.mjs --max-age=20`). Tot aici se recuperează ordonanțele vechi (`straja-oug.mjs`, `straja-council.mjs --oug --backfill`, câte 5 pe zi).
9. **Citări, trimiteri, jurnal, documente:** `straja-citari.mjs` (toate proiectele), `straja-trimiteri-daily.mjs` (trimiteri rupte și conflicte între proiecte), cu semnalările noi verificate pe PDF (`scripts/trimiteri/verify-conflicts.mjs`, `verify-bill-findings.mjs`) (numele de zi cu zi și domeniile cazurilor de pe `/trimiteri` sunt scrise de mână în `src/lib/trimiteri-topics.ts`; o lege nouă primește până atunci titlul ei oficial, iar `node --test scripts/lib/trimiteri-cases.test.mjs` spune ce lipsește; ziua din care se aplică o abrogare e în `scripts/trimiteri/audits/date-legi.json`, citită de om în lege, sau vine din textul legii, iar unde nu e sigură nu se arată și apare în jurnalul rulării, ca s-o treci în registru; ziua depunerii la Senat e în `audits/depuneri.json`), `straja-jurnal.mjs`, fișele Camerei citite între timp de VM, sursele PDF-urilor verificate și arhivate în R2 și pe NAS (`straja-documente.mjs`).
10. **A doua publicare și git:** aceeași ca la pasul 6. La final face commit doar cu datele zilei (`data/`, `public/docs`, `public/email`), doar de pe `main`, nesemnat (`-c commit.gpgsign=false`, ca să nu se blocheze în 1Password; commit-urile de cod rămân semnate), apoi `git pull --rebase=merges` și `git push`.

Ce face rularea când ceva nu merge:
- un fișier sau un rând de date stricat nu oprește publicarea: pentru ziua aceea se folosește ultima variantă bună din git, iar e-mailul spune care și de ce (varianta respinsă rămâne în `.cache/date-respinse/<zi>/`); dacă build-ul cade pe pagina unui proiect, fișierele lui se întorc la ce era publicat și build-ul se reia;
- pe altă ramură decât `main` sau cu fișiere de cod necomise nu publică nimic, nici rularea, nici jobul rapoartelor;
- un pas care avea o coadă și n-a făcut nimic apare cu `⚠` în jurnal și la „Ce n-a mers” în e-mail;
- fără rețea la pornire așteaptă cel mult 15 minute (numărate pe timpul treaz al Mac-ului, `scripts/lib/awake-clock.mjs`), iar pasul Senatului se reia o dată dacă a căzut din lipsă de rețea;
- `caffeinate` ține Mac-ul treaz cât rulează; dacă totuși adoarme (capacul închis), limitele de timp se numără pe timpul treaz;
- un pas care își depășește limita de timp e oprit cu tot ce a pornit (modele, OCR, ssh);
- dacă push-ul pe GitHub cere 1Password deblocat (fără cheia `~/.ssh/destraja_github`), apare o notificare și mai încearcă de trei ori, din zece în zece minute; datele rămase necomise sunt marcate în `.cache/commit-pending` și intră în git la rularea următoare;
- oprită și repornită de mână, o ia de la capăt: cozile continuă de unde au rămas, iar alertele deja plecate azi nu mai pleacă o dată;
- `.cache/publish-paused` oprește migrațiile, publicarea, e-mailurile și commit-ul (pașii de colectare rulează normal);
- o ediție de e-mail oprită pe drum (`data/digests/pending.json`) se reia înaintea celei de azi.

Supravegherea: rularea anunță site-ul când pornește, la fiecare pas și când termină (`POST /api/run`, `worker/watch.ts`), cu faptele ei (`scripts/lib/run-facts.mjs`, coloana `facts` din `runs`). Dacă într-o zi lucrătoare n-a pornit până la 11:30, n-a terminat până la 18:00 sau a terminat cu pași eșuați, site-ul scrie la `contact@destraja.ro`, o singură dată pe tip de problemă (după trei zile la rând fără rulare se oprește până la următoarea). E-mailul (`email/run-report.mjs`) arată sus dacă s-a publicat și cifrele zilei, apoi ce e de făcut de mână, fiecare cu locul unde se face (rapoartele de decis duc la `/admin/rapoarte`, un document schimbat la sursă la pagina proiectului, semnalările de verificat de mână sunt înșirate pe rânduri), ce n-a mers și ce urmează, bara zilei (pașii pe culoare, pe ore, cu somnul Mac-ului hașurat) și, mărunt, restul; la „nu s-a terminat”, pasul la care a rămas. `node scripts/straja-run-mail.mjs --day=AAAA-LL-ZZ` îl scrie dintr-un jurnal într-un fișier HTML, fără să trimită ceva (`--la=HH:MM` pentru „nu s-a terminat”). `node scripts/straja-daily.mjs --test-alert` cere un mesaj de probă. Cu `--no-deploy` rularea nu anunță nimic.

Jurnalul e în `ops/logs/AAAA-LL-ZZ.log`, iar la final apare o notificare macOS.

Comenzi individuale și flag-uri utile:
- pași separați: `npm run straja:sync`, `straja:council <slug>`, `straja:baseline`, `straja:citari`, `straja:news`, `straja:stance`, `straja:positions`, `straja:mps`, `straja:votes`, `straja:reports`, `straja:docx`, `straja:digest`, `ai:watch`, `seo:check`;
- flag-uri la `straja:daily`: `--no-deploy`, `--test-alert`, `--skip-news`, `--skip-positions`, `--skip-mps`, `--skip-pairwise`, `--skip-oug-backfill`;
- refacerea textelor PDF: `node scripts/straja-texts.mjs --force [slug]` (din `.cache/ocr` durează secunde; `--fresh` reface tot OCR-ul în 1,5–2 ore).

## Date

- `data/senat-bills.json` și `data/senat-sursa.json`: proiectele de pe `senat.ro` și sursa ultimei citiri (VM sau Mac).
- `data/cdep/`: lista Camerei din anul curent (`index.json`), proiectele din 2020–2025 (`ani/`), fișele, comisiile, amendamentele, stenogramele și starea comparațiilor de forme.
- `data/ordonante/`: catalogul și indexul ordonanțelor de urgență (`index.json`, `catalog.json`), legile de aprobare de la Senat (`senat.json`), starea din biblioteca actelor (`stari.json`) și jurnalul de detectare (`detectare.json`).
- `data/guvern/index.json`: proiectele puse în consultare de ministere (`straja-guvern.mjs`), cu termenul și documentele lor; cele închise rămân în listă.
- `data/analyses/*.json`: analizele celor trei modele (Senat, Cameră, OUG, proiecte de la Guvern), cu consensul și istoricul scorului.
- `data/texts/<slug>/`: textul fiecărui PDF în Markdown (`.md`, pentru site) și text simplu (`.txt`, pentru modele și verificarea citatelor). `_meta.json` spune metoda: `mineru`, `mineru+ocr`, `ocr` sau `text`.
- `data/baseline/<slug>.json`: textul în vigoare al articolelor modificate de proiect (`scripts/straja-baseline.mjs`, `scripts/lib/baseline.mjs`, `scripts/lib/lege-surse.mjs`), cu linkul oficial și momentul preluării. `source` și `form` spun de unde vine și ce formă e; `later`, ce schimbări au apărut după ea; `changedBy`, că articolul are deja alt text, pe care nu-l avem. Ce nu se găsește apare ca `not-found`, articolele noi ca `new`, instrucțiunile fără articol în `unresolved`, iar un act abrogat integral are `repealed: true`. `data/baseline/_acts.json` ține actele citite, cu sursa și forma lor; răspunsurile Consiliului stau în `.cache/consiliu`. Intră implicit în promptul consiliului din 19 noiembrie 2026 (`COUNCIL_BASELINE=0` îl oprește).
- `data/citari/`: textele articolelor afișate în popover la referințele de pe paginile proiectelor (`straja-citari.mjs`).
- `data/ces/`, `data/avize/`, `data/news/`, `data/mp-contacts.json`: avizele CES, avizele instituțiilor și ale comisiilor Camerei, presa verificată și datele de contact ale parlamentarilor.
- `data/votes/<slug>.json`: voturile nominale din plen (Cameră și Senat), cu totaluri, grupuri, votul fiecărui parlamentar și pagina oficială, plus formula majorității din raportul comisiei. `node scripts/straja-votes.mjs --offline` le reface din cache fără cereri.
- `data/positions/<slug>.json`: pozițiile organizațiilor. `positions` sunt cele verificate (publicate pe site); `pending` sunt cele care au picat o verificare, cu motivul. O poziție manuală se adaugă cu `npm run straja:positions -- <slug> --add --issuer=… --stance=… --quote=… --page=… --doc=…`; `--recheck` le reverifică fără modele.
- `data/pairwise.json` și `data/pairwise/`: comparațiile pe perechi, făcute cu `d3-ultra` până pe 23 decembrie 2026, de atunci cu `mobius-1` (câmpul `model` al fiecărui proiect).
- `data/mo/`: cifrele și legile din Monitorul Oficial (1990–2026 și înainte de 1990), făcute zilnic de `straja-mo.mjs` din exportul bibliotecii de acte.
- `data/documente/`: manifestul copiilor oficiale arhivate în R2 și pe NAS.
- `src/lib/site.ts`: proiectul pus în față, împărțirea putere/opoziție (de actualizat când se schimbă guvernul), datele operatorului și cheile publice.

## Rapoarte de erori

`worker/index.ts` primește rapoartele de pe paginile proiectelor la `POST /api/report`, le verifică cu Turnstile (`TURNSTILE_SECRET`) și le salvează în D1, fără IP. Rapoartele despre paginile `/acte` vin pe `/api/report/act`.

`npm run straja:reports` (rulat și din 10 în 10 minute prin `scripts/straja-reports-job.mjs`, și în lanțul zilnic) le verifică cu cele trei modele, fără unelte, față de textul oficial. Analiza se corectează automat doar dacă toate trei confirmă greșeala cu citate găsite literal în analiză și în textul oficial, iar corectura propusă de Claude e aprobată de celelalte două. Textul raportului nu ajunge la modelul care scrie corectura. Restul ajunge în `ops/digest/AAAA-LL-ZZ.md` și în panoul `/admin/rapoarte` (protejat prin Cloudflare Access; detalii în [ADMIN-SETUP.md](../ADMIN-SETUP.md)). Decizia luată acolo pleacă pe e-mail la cititorul care și-a lăsat adresa (`worker/admin.ts`, `decisionEmail` din `email/report-result.mjs`); pe pagina proiectului nu se publică nimic.

## Alerte pe e-mail

Vizitatorii aleg un nivel (`all`, `yellow`, `red`) și confirmă adresa din e-mail. `worker/subscribe.ts` ține abonații în D1. E-mailurile pleacă prin Resend (`worker/mail.ts`, de la `alerte@destraja.ro`, cu `RESEND_API_KEY`); adresele care resping mesajele sau le marchează ca spam ies din listă prin webhook (`POST /api/mail/events`, cu `RESEND_WEBHOOK_SECRET`). Linkurile de preferințe și dezabonare sunt semnate cu `SUBSCRIBE_KEY`; dezabonarea dintr-un click (`List-Unsubscribe`) șterge adresa.

`npm run straja:digest` scrie previzualizarea în `ops/digest/`. Cu `--send` o trimite prin Worker (`POST /api/digest`, cu `DIGEST_TOKEN`) și actualizează `data/digests/state.json`. Adresele nu ajung pe calculatorul care rulează scriptul.

Fiecare proiect apare într-un card (`email/alert-bill.mjs`, datele din `scripts/lib/alert-facts.mjs`): scorul și bara cu cele trei modele, pe cine atinge, „ce e bine și ce strică” (doar dacă lista e la zi), avizele negative din cronologia Senatului, greșelile din text confirmate pe PDF (`data/trimiteri.json`), urgența, presa, legătura spre „Cum s-ar modifica legea”, zilele rămase și butoanele „Trimite o obiecție” / „Vezi proiectul”. Card întreg primește orice proiect cu risc ridicat; dintre cele cu risc moderat, termenele care se închid și primele proiecte noi. Restul stau pe câte un rând (`rowsFor`). O ediție pornește doar dintr-un proiect nou sau din concluzia comună corectată a unui proiect încă deschis; un termen care se închide însoțește o ediție, nu pornește una. Ce termene au fost amintite se ține pe fiecare nivel: `reminded` în `state.json` pentru „tot”, `remindedLevels` pentru celelalte două. Un termen care se închide spune din ce ediție știi de proiect (câmpul `sent` din `state.json`; pentru evidențele mai vechi, din stările salvate în git).

- `--stare=<fișier>` reface o ediție trecută, doar ca previzualizare: `git show <commit>:data/digests/state.json > stare.json`, apoi `node scripts/straja-digest.mjs --day=<ziua> --stare=stare.json`.

- `.cache/email-paused-until` cu o dată `AAAA-LL-ZZ` oprește trimiterea până în ziua aceea inclusiv.
- După mai mult de 7 zile fără nicio ediție, `--send` cere `--anunt=<nume>` (anunț în `email/anunturi/<nume>.md`), `--tot` sau `--de-azi`. În rularea zilnică anunțul se alege scriind numele lui în `.cache/digest-anunt`.
- O ediție oprită pe drum rămâne în `data/digests/pending.json` și se reia la rularea următoare, doar către abonații care n-au primit-o.

## Statistici

Google Analytics pornește doar după acordul vizitatorului și primește doar evenimentele noastre: `src/lib/analytics.ts` blochează măsurătorile automate (căutarea din site, derularea, clicurile în afară, formularele) și trimite adresa paginii fără ce e după „?”. O pagină deschisă din site se numără din `trackPage()`. Evenimentele noi se măsoară cu `{...trackAttrs('nume_eveniment', { bill_id })}` (lista e în `src/lib/analytics.ts`); nu trimitem niciodată texte scrise de vizitator. Căutările de pe `/cauta` merg anonim în `/api/cauta`, fără date de identificare; cele fără niciun rezultat se văd în `/admin/rapoarte`.

Jurnalul fiecărei cereri (invocation logs) e oprit în `wrangler.jsonc`: ar ține adresa cu ce s-a căutat, IP-ul și browserul. Rămân erorile scrise de Worker.

## Local, cu Worker

`npm run preview` pornește build-ul static împreună cu Worker-ul și o bază D1 locală (`npx wrangler d1 migrations apply lastraja --local`), folosind secretele din `.dev.vars` (ignorat de git) și cheile de test Turnstile.

Cu `RESEND_API_KEY=local` în `.dev.vars`, e-mailurile nu pleacă: Worker-ul le scrie în consola lui `wrangler dev`. Cu cheia reală pleacă efectiv, deci folosește doar adresele de probă ale Resend (`delivered@resend.dev`).
