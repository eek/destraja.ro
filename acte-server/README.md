# acte-server

Serverul paginilor de acte de pe `https://destraja.ro/acte` (design: `destraja-eval/mo-features/design.md` v3;
contractul datelor: `monitorul-oficial/docs/acte/contract.md`). Rulează pe VM-ul `destraja-search` (192.168.154.10),
lângă API-ul de căutare. Vizitatorii nu ajung direct la el: Worker-ul site-ului (`worker/acte.ts`) răspunde la `/acte` și
`/acte/*`, ține paginile în cache-ul Cloudflare și le cere, la nevoie, de la `https://acte-origin.destraja.ro` (tunelul
`destraja-search`), cu cheia din `X-Acte-Key`. Fără cheie, originea răspunde 404 oricui.

Din 26 decembrie 2026, cererile directe către origine sunt oprite de Cloudflare cu 403, înainte de tunel, chiar și cu cheia:
regula „Acte: originea doar pentru Worker-ul site-ului” (zona destraja.ro, Security rules) lasă doar cererile venite din
Worker (`cf.worker.upstream_zone`: destraja.ro, lastraja.ro, destraja.md, destrajă.ro). Tokenul din `.env` nu poate schimba
regula; se face din panoul Cloudflare. Un domeniu nou al site-ului trebuie adăugat în ea, altfel nu vede actele.

## Adrese

- Paginile: `/acte` (start), `/acte/<slug>`, `/acte/<slug>/modificari`, `/acte/cauta`, `/acte/p/<id portal>`; imaginile `/acte/<slug>/imagine.png`, `/acte/imagine.png`; fișierele versiunii `/acte/_static/…` (nu se ating de `/_next`
  al site-ului); exportul `/acte/date/site-export.ndjson.gz`.
- Textul unui act (`Generation.currentText()` alege, aceeași alegere în API și în MCP): `/acte/<slug>` arată textul de azi
  (ultima formă consolidată, dacă o avem întreagă; altfel ultima republicare sau textul publicat, cu ce l-a schimbat
  între timp). Un text lung continuă la `/acte/<slug>/text?pagina=2…`; `/text` și `?pagina=1` duc la act, iar
  `/text?articol=15` la articol, pe pagina lui. Textele vechi sunt la `/publicat` și `/republicat-<era>`, formele la
  `/forma/<data>`: toate `noindex`, ca Google să trimită la textul de azi. O lege al cărei text e un cod are pagina
  canonică a codului și nu intră în sitemap.
- API-ul JSON: `/acte/api/cauta`, `/acte/api/acte/<slug>`, `/acte/api/acte/<slug>/text`, `/acte/api/acte/<slug>/relatii`,
  `/acte/api/sanatate`. Câmpurile sunt în contract, §10. În plus față de el, în `act` și în răspunsul de la `/text`:
  - `articles_left`: `null` sau `{ total, repealed, left: [{ id, label }], since, note }`, când din act au rămas cel mult două
    articole (sau 5% din ele) ori niciunul: câte articole are forma consolidată din `since`, câte sunt abrogate, care au
    rămas și aceeași propoziție ca pe pagină (`Generation.articlesLeft()`; Legea nr. 213/1998: doar art. 6). `null` și când
    actul e abrogat, respins sau expirat, ori când forma nu are toate articolele legii.
  - `status.from`: `null` la un act abrogat înseamnă că nu știm ziua (`status.by` rămâne); pagina spune asta.
  - `status.incorporated_into`: la `incorporat`, și la o lege care urmează o ordonanță încorporată, actul în care a intrat
    modificarea (`null` când nu știm care). `status.by` e, la `incorporat`, același act: se spune „încorporată în”, nu „prin”.
  - `status.repealed_from`: `{ by, from }`, la un act a cărui abrogare e publicată, dar are efect de la o zi de după `data_date`.
    `status.note`: propoziția despre o astfel de abrogare sau despre una care a căzut (ordonanța care abroga a fost respinsă ori
    declarată neconstituțională); relația de abrogare rămâne confirmată, deci fără notă ar părea abrogat (`lib/abrogari.mjs`).
    La un regulament `abrogat` odată cu ordinul care l-a aprobat (`source: approving_act`), `with` e ordinul (`null` când nu e la
    noi), iar `note`, propoziția de pe pagină: `by` a abrogat ordinul, nu numește regulamentul.
    La o ordonanță `abrogat` pe care altă lege a respins-o, nota spune și respingerea: „Parlamentul a și respins ordonanța, prin …”.
  - `note` pe o relație (`/relatii`): la o abrogare totală și confirmată care nu are efect, încă sau deloc, de ce; altfel lipsește.
  - Deciziile instanțelor (Curtea Constituțională, Înalta Curte) sunt împărțite în `preambul` (motivarea), `dispozitiv` (ce a
    hotărât Curtea), `formula` (semnăturile) și `opinie-1`, `opinie-2` … (opiniile judecătorilor, cu numele lor în `label`).
    `/text?unitati=dispozitiv` dă doar hotărârea; `opinie-separata` și `opinie-concurenta` duc la prima opinie cu numele acesta.
    La deciziile neîmpărțite încă, `dispozitiv` e în `missing`. O adresă veche spre un articol (`#art-5`) duce la decizie.
  - `partea-<n>`: un titlu care își numerotează articolele din nou de la 1 (Titlul VI din Legea nr. 99/1999), ca o singură unitate.
    Un articol care e numai acolo e în `missing`, iar `elsewhere` spune partea; nu trimitem singuri la ea.
  - Un bloc `pre` (organigramă sau formular desenat cu │ ─ ┼) vine în `text` rând cu rând, cu spațiile lui; pe pagină are litere de
    aceeași lățime și derulează în caseta lui.
  - `missed_form` (în `current_text` și la `/text?forma=ultima`): `{ form_id, valid_from, url, text_url }`, forma consolidată
    mai nouă decât textul arătat, pe care copia noastră nu o are întreagă; `null` când textul e cel mai nou. `url` e pe portal;
    `text_url`, pagina formei la noi, apare doar când îi avem articolele.
  - `numbers` (la `/api/acte/<slug>` și la rezultatele căutării): `[{ number, year, issuer }]`, toate numerele unui act semnat
    de mai multe instituții, primul fiind cel din `cite`; `null` (la căutare, lipsă) la actele cu un singur număr. Căutarea
    găsește actul după oricare dintre ele.
  - `completeness` (la `/text`) e cel din date, cu adevărul despre anexe: `annexes` e `partial` când o anexă a actului chiar
    lipsește din copia noastră, `missing` când toate cele fără text sunt acte separate din arhivă, altfel `ok`; `notes` spune
    care și unde se citesc. În date, `partial` înseamnă doar că textul are cuvântul „anexă” (`lib/anexe.mjs`).
  - `annexes_elsewhere` (la `/text`): `[{ id, label, act }]`, anexele care în text sunt doar legătura portalului sau doar
    titlul, cu actul care le are textul, ori `act: null`.
  - `elsewhere` (doar la `/text?unitati=`): articolele cerute pe care actul nu le are, dar care sunt scrise în alt loc al lui
    (citate din legea pe care o modifică), cu unitatea în care sunt.
- Adrese vechi: `#anexa` duce la prima anexă și când anexele au numere (ancoră goală pe pagină, `currentId()`); un articol
  care nu mai e al actului (`#art-12` citat din altă lege) trece prin `/text?articol=art-12`, care duce la articolul din
  anexă, dacă e unul singur, sau spune unde e scris (`articleMissing()`), fără să-l dea drept articol al actului.
- Serverul primește aceleași rute și fără `/acte` (pe 127.0.0.1, pentru operator și probele versiunii); toate legăturile,
  adresele canonice, imaginile și sitemap-urile pe care le scrie sunt `https://destraja.ro/acte/…` (`lib/render.mjs`: `BASE`).
- Cine poate cere (`lib/server.mjs`, `checkAccess`): pe 127.0.0.1 oricine; prin Cloudflare doar cu una din cheile din
  `ACTE_ORIGIN_KEY` (`/etc/acte/origin.env` pe VM, secretul cu același nume în Worker), în afară de gazdele din
  `ACTE_OPEN_HOSTS`. Refuzul e 404 cu `X-Acte-Denied: 1`, pe care Worker-ul îl tratează drept cădere a originii.
- Cache-ul Worker-ului: cât spune `Cache-Control` (paginile 5 minute, API-ul un minut, 404 un minut, imaginile cu `?v=` o
  săptămână, `/_static` un an), apoi cerere condiționată (ETag-ul e amprenta conținutului, deci o pagină neschimbată nu se
  mai descarcă); când originea nu răspunde, copia până la 7 zile, altfel `/acte-indisponibil` cu 503.
  `no-store` (sănătatea, 302, 429, 5xx) și exportul nu intră în cache. Când copia a expirat și originea nu răspunde
  într-o secundă, vizitatorul primește copia, iar cea nouă intră în cache după aceea.

## Ce e aici

| Cale | Ce face |
|---|---|
| `server.mjs`, `lib/server.mjs` | HTTP pe 127.0.0.1:8090; schimbă generația de date din mers, iese la o versiune nouă (systemd îl repornește) |
| `lib/data.mjs` | o generație: `meta.sqlite` și fragmentele de texte, deschise `readOnly` + `immutable=1` |
| `lib/render.mjs` | paginile HTML din `template.html` (șablonul site-ului); reguli de afișare fail-closed (contract §3.4) |
| `lib/textul.mjs` | textul ca pagini: curățarea urmelor portalului, titlurile cu id, împărțirea în pagini, articolul cerut |
| `lib/legaturi.mjs` | trimiterile din text ca legături, cu recunoașterea din `scripts/trimiteri/resolver.mjs` |
| `lib/anexe.mjs` | anexele care nu sunt în text: cele publicate pe portal ca documente separate, cu actul lor din arhivă, și cele care lipsesc |
| `lib/api.mjs`, `lib/cite.mjs`, `lib/norm.mjs` | căutarea și API-ul JSON (contract §10) |
| `lib/og.mjs`, `lib/og-font.mjs` | imaginile de previzualizare (`/<act>/imagine.png`, `/imagine.png`): SVG cu rândurile rupte după lățimile fonturilor site-ului, desenat de `bin/resvg` (în versiune), cache pe disc în `$STATE_DIRECTORY/og-cache`; fără binar, paginile trimit spre imaginea de rezervă de pe destraja.ro |
| `lib/golden.mjs` | cazurile golden rulate la activarea datelor (contract §7.1) |
| `lib/status.mjs` | stările permise (contract §3.3, v1.6: `urmeaza_ordonanta`, `incorporat`, `ratificat`, `expirat`; v1.10: `respins`) și verificarea lor la activare și în regula golden `status_values`; ce afișează pagina pentru fiecare: `Generation.statusView()` din `lib/data.mjs` |
| `tools/build-fixture.mjs` | o generație de test din eșantioanele NAS-ului (`test/samples`) |
| `tools/template.mjs` | `out/acte-shell.html` (pagina Next `src/app/acte-shell`) → `template.html` + CSS și fonturi |
| `tools/release.mjs`, `tools/release-options.mjs`, `tools/bundle.mjs`, `tools/smoke.mjs` | pachetul versiunii; cu `--publish`, urcat și activat pe VM |
| `vm/` | instalarea pe VM, comenzile forțate `acte-sync` (date de la NAS) și `acte-release` (versiuni de la Mac), activările, unitatea systemd, tunelul |
| `public/acte-articole.js` | proiectele din Parlament sub articolele textului de azi, săritul la articol, copierea legăturii |
| `public/acte-report.js` | formularul „Raportează o greșeală” (servit ca `/acte/_static/acte-report.js?v=<versiune>`) |

## Comenzi

```sh
node --test acte-server/test/*.test.mjs                       # testele
node acte-server/tools/build-fixture.mjs                      # date de test în acte-server/.fixture
node acte-server/server.mjs --port 8091                       # local, pe datele de test (șablon de rezervă)
node acte-server/tools/release.mjs                            # doar pachetul (după next build); nu urcă nimic
node acte-server/tools/release.mjs --publish --launch --reports  # pachet + urcare + probă + comutare
node acte-server/tools/release.mjs --status | --rollback      # starea versiunii de pe VM / înapoi la cea anterioară
acte-server/vm/setup-vm.sh                                    # (re)instalează scripturile VM-ului (sudo pe VM, nu pe NAS)
acte-server/vm/tunnel.sh                                      # acte-origin.destraja.ro în tunel și DNS-ul (tokenul din .env)
acte-server/vm/origin-key.sh                                  # cheie nouă pe VM și în Worker (ACTE_ORIGIN_KEY), verifică originea
```

## Mutarea de pe acte.destraja.ro (26 noiembrie 2026)

Ordinea, ca nicio clipă să nu rămână fără pagini:
1. Serverul nou pe VM (prefix opțional, cheia), unitatea cu `EnvironmentFile`, cheia (`origin-key.sh`, cu
   `ACTE_OPEN_HOSTS=acte.destraja.ro`: adresa veche merge mai departe), originea în tunel (`tunnel.sh`). Făcut.
2. Site-ul publicat cu `/acte` (`npm run deploy`) și, imediat după, `node scripts/setup-redirects.mjs --apply --no-acte-host`
   (scoate regula veche destraja.ro/acte → acte.destraja.ro, care altfel răspunde înaintea Worker-ului).
3. Redirecționarea acte.destraja.ro → destraja.ro/acte: `node scripts/setup-redirects.mjs --apply`, apoi
   `acte-server/vm/tunnel.sh --drop-old-host` și `acte-server/vm/origin-key.sh --close-old-host`.

Opțiunile versiunii sunt în `tools/release-options.mjs` (`--help` le arată). `--publish` cere `--launch` (paginile se
indexează, starea de azi) sau `--unlaunch` (`noindex` pe toate și sitemap gol); o opțiune necunoscută oprește scriptul.
Rularea zilnică (`scripts/straja-daily.mjs`) face pasul doar dacă există `.cache/acte-release`,
cu opțiunile din el.

## Pe VM

```
/srv/acte/incoming/       acte-sync scrie (rrsync -wo -no-del)    gen-<n>/, blobs/<seq>.sqlite
/srv/acte/data/           acte-sync; gen-<n>/ (0444), blobs/, current → gen-<n>, status.json
/srv/acte/release-incoming/  acte-release scrie
/srv/acte/release/        acte-release; rel-<id>/, current → rel-<id>, status.json (versiuni păstrate 30 de zile)
/usr/local/lib/acte/      root: acte-sync-cmd, acte-release-cmd, vm/activate-*.mjs, lib/*.mjs
/etc/ssh/acte/<cont>.keys root: cheile, cu restrict, from="192.168.154.1", command=…
acte-server.service       user acte, MemoryMax=1G, CPUQuota=150%, OOMScoreAdjust=300 (pleacă primul, nu căutarea)
```

Operatorul (contul `search`, cu sudo pe VM):

```sh
sudo -u acte-sync env SSH_ORIGINAL_COMMAND=status   /usr/local/lib/acte/acte-sync-cmd   # generația activă
sudo -u acte-sync env SSH_ORIGINAL_COMMAND=rollback /usr/local/lib/acte/acte-sync-cmd   # înapoi la generația anterioară
sudo journalctl -u acte-server -n 50
curl -s http://127.0.0.1:8090/api/sanatate
```

Repetițiile de avarie (pasul 0.8) și rezultatele lor: `docs/rehearsals.md`.
