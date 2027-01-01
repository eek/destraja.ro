// Regulile scrise de mână pentru corecturi.mjs, după citirea legii vechi și a celei noi (1 ianuarie 2027).
//
// ACTE: legea care a înlocuit o lege abrogată. Cu `din`/`in`, o trimitere la legea veche se rescrie singură, și în proiectele
// care vin de acum încolo; `unitati` spune unde a ajuns prevederea citată. O prevedere care nu e în listă nu se ghicește.
// CAZURI: ce nu se poate scoate dintr-o regulă. Fiecare schimbare e [ce scrie, ce ar trebui să scrie], literal; motorul
// verifică apoi că textul vechi e în proiect, că restul frazei rămâne la fel și că trimiterea nouă există în lege.

const AMENDED = ', cu modificările și completările ulterioare';

export const ACTE = {
  'lege-263-2010': {
    nou: 'lege-360-2023',
    din: /(?:nr\. ?)?263(?:\/2010| din 16 decembrie 2010)(?: privind sistemul (?:unitar de pensii publice|public de pensii))?/u,
    in: 'nr. 360/2023 privind sistemul public de pensii',
    unitati: { 'art-2/lit-c': 'art-2/lit-c', 'art-6': 'art-6', 'anexa-5': 'anexa-5' },
  },
  'lege-127-2019': { nou: 'lege-360-2023', din: /nr\. ?127\/2019(?: privind sistemul public de pensii)?/u, in: 'nr. 360/2023 privind sistemul public de pensii', unitati: { 'art-6/alin-2': 'art-6/alin-2', 'anexa-5': 'anexa-5' } },
  'lege-303-2004': { nou: 'lege-303-2022', din: /nr\. ?303\/2004( privind statutul judecătorilor și procurorilor)?(, republicată)?/u, in: 'nr. 303/2022 privind statutul judecătorilor și procurorilor' },
  'lege-304-2004': { nou: 'lege-304-2022', din: /nr\. ?304\/2004( privind organizarea judiciară)?(, republicată)?/u, in: 'nr. 304/2022 privind organizarea judiciară' },
  'lege-46-2008': { nou: 'cod-silvic-2024', din: /nr\. ?46\/2008 [–-] Codul silvic(, republicată)?/u, in: 'nr. 331/2024 privind Codul silvic' },
  'cod-silvic-2008': { nou: 'cod-silvic-2024' },
  'hg-556-2011': { nou: 'hg-1192-2024' },
  'lege-1-2011': { nou: 'lege-199-2023' },
  'lege-50-1991': { nou: 'cod-amenajarii-2026' },
  'lege-350-2001': { nou: 'cod-amenajarii-2026' },
  'lege-62-2011': { nou: 'lege-367-2022' },
  'lege-211-2011': { nou: 'oug-92-2021' },
  'og-15-2002': { nou: 'lege-226-2023' },
  'lege-226-2006': { nou: 'lege-360-2023' },
};

// Regula a fost mutată, cu același înțeles, în altă parte a aceleiași legi.
export const MUTATE = {
  'oug-41-2022|art-13/alin-2': 'art-13^1/alin-2',
  'lege-198-2023|art-108/alin-1': 'art-108^1/alin-1',
  'cod-fiscal-2015|art-456/alin-2/lit-i': 'art-456/alin-2^4',
  'cod-fiscal-2015|art-464/alin-2/lit-h': 'art-464/alin-2^4',
  'cod-fiscal-2015|art-469/alin-2/lit-e': 'art-469/alin-8',
};

const INITIATOR = 'inițiatorul sau comisia care lucrează la proiect';
const PARLAMENT = 'Parlamentul, printr-o lege care schimbă articolul';
const GUVERN = 'Guvernul, printr-o hotărâre care schimbă articolul';

export const CAZURI = {
  // ── Ministere ──
  'PM-0001': {
    schimbari: [['art. 165 lit. b), e) și art. LVIII lit. a) din Legea nr. 141/2025', `art. 165 alin. (1) lit. b), e) din Legea nr. 198/2023${AMENDED}, și art. LVIII lit. a) din Legea nr. 141/2025`]],
    deCe: 'Legea nr. 141/2025 are doar articole cu cifre romane, deci nu are un art. 165. Posturile din învățământul primar sunt la art. 165 alin. (1) lit. b) și e) din Legea nr. 198/2023, pe care o citează și propoziția dinainte.',
    surse: [['lege-198-2023', 'art-165/alin-1/lit-b'], ['lege-198-2023', 'art-165/alin-1/lit-e'], ['lege-141-2025', 'art-lviii/lit-a']],
  },
  'PM-0002': {
    schimbari: [['art. V din Legea nr. 282/2023 pentru modificarea și completarea unor acte normative din domeniul pensiilor de serviciu și a Legii nr. 227/2015 privind Codul fiscal, cu modificările și completările ulterioare', 'art. V alin. (6) din Legea nr. 24/2026 pentru modificarea și completarea unor acte normative din domeniul pensiilor de serviciu, cu modificările ulterioare']],
    deCe: 'Art. V din Legea nr. 282/2023 a fost abrogat pe 2 martie 2026 de Legea nr. 24/2026, iar regula despre actualizarea acestor pensii e acum la art. V alin. (6) din legea nouă. Guvernul a făcut aceeași corectură în ordonanța publicată.',
    surse: [['lege-24-2026', 'art-v/alin-6'], ['oug-54-2026', null]],
  },

  // ── Proiecte: numere deja folosite, pe care antetul nu le spune în forma obișnuită ──
  'BV-0001': { variante: [{ ce: 'Articolul ia numărul ultimului articol din capitolul II, cu indice.' }], deCe: 'Art. 15 există deja în ordonanță, după capitolul II. Un articol introdus între capitole nu poate lua un număr folosit.', cine: INITIATOR, surse: [['oug-41-2016', 'art-15'], ['lege-24-2000', 'art-60/alin-2']] },
  'BL-0008': { schimbari: [['alin. (2) și alin. (3)', 'alin. (3) și alin. (4)']], deCe: 'Art. 1 are deja un alin. (2), cu alt text. Alineatele adăugate la sfârșitul articolului iau numerele următoare.', atentie: 'Numerele se schimbă și în textul propus.', liber: [['lege-26-2024', 'art-1/alin-3'], ['lege-26-2024', 'art-1/alin-4']], surse: [['lege-26-2024', 'art-1/alin-2']] },

  // ── Proiecte: legea sau articolul scris greșit ──
  'BL-0005': { antet: 'Art. I', schimbari: [['135/ 2020', '135/2010']], deCe: 'Codul de procedură penală e Legea nr. 135/2010, cum scrie și în titlul proiectului. Legea nr. 135/2020 stabilește data alegerilor locale.', surse: [['cod-de-procedura-penala-2010', 'art-307'], ['lege-135-2020', null]] },
  'BL-0006': { antet: 'Art. I', schimbari: [['135/ 2020', '135/2010']], deCe: 'Codul de procedură penală e Legea nr. 135/2010, cum scrie și în titlul proiectului. Legea nr. 135/2020 stabilește data alegerilor locale.', surse: [['cod-de-procedura-penala-2010', 'art-309/alin-2'], ['lege-135-2020', null]] },
  'BL-0031': { schimbari: [['nr.54/2002', 'nr. 504/2002']], deCe: 'Legea audiovizualului e nr. 504/2002, cum scrie și în titlul proiectului; din număr a căzut o cifră.', surse: [['lege-504-2002', 'art-82/alin-1']], atentie: 'Aceeași greșeală e și la art. II, iar textul propus începe cu „Art.84”, în loc de „Art.82”.' },
  'BL-0034': { schimbari: [['alineatul (1) litera a)', 'alineatul (2) litera a)']], deCe: 'Alin. (1) nu are litere. Penalitățile pe ziua de întârziere sunt la alin. (2) lit. a), iar proiectul spune la fel la punctele următoare.', surse: [['lege-272-2004', 'art-20/alin-2/lit-a']] },
  'BV-0066': { variante: [{ ce: 'Alineatele se scot: majorarea s-a aplicat deja.' }], deCe: 'Art. I are din august 2022 alin. (4^1) și (4^2), cu aceeași majorare de 1/4 din diferența de salariu. Proiectul a fost depășit.', cine: INITIATOR, surse: [['oug-130-2021', 'art-i/alin-4^1'], ['oug-130-2021', 'art-i/alin-4^2']] },
  'BV-0067': { la: 'BV-0066' },
  'BV-0094': { variante: [{ ce: 'Proiectul modifică alin. (3), ca să cuprindă și deciziile Înaltei Curți.', schimbari: [['după alineatul (2) se introduce un nou alineat, alin. (3), cu următorul cuprins:', 'alineatul (3) se modifică și va avea următorul cuprins:']] }, { ce: 'Punctul se scoate, dacă regula de azi ajunge.' }], deCe: 'Art. 3 are din iulie 2023 un alin. (3) cu aceeași regulă, dar numai pentru deciziile Curții Constituționale. Proiectul adaugă și deciziile Înaltei Curți de Casație și Justiție.', cine: INITIATOR, surse: [['lege-187-2012', 'art-3/alin-3']] },
  'BV-0099': { schimbari: [['literele f), g) și h) se abrogă', 'literele g) și h) se abrogă']], deCe: 'Lit. f) a fost abrogată la 1 ianuarie 2025 de OUG nr. 156/2024. Au rămas de abrogat doar lit. g) și h).', surse: [['cod-fiscal-2015', 'art-47/alin-1/lit-g'], ['cod-fiscal-2015', 'art-47/alin-1/lit-h']] },
  'BV-0106': { fals: 'greșeală de pe portalul legislativ: art. 3 alin. (1) din OG nr. 18/2009 nu a fost abrogat de un ordin' },
  'BV-0032': { schimbari: [['art. 148, alin. (3) lit. g)', 'art. 149, alin. (3) lit. g)']], deCe: 'Art. 148 alin. (3) nu are litere. Subvenția pentru transportul local al studenților, pe care proiectul o înlocuiește la art. 128, e la art. 149 alin. (3) lit. g).', surse: [['lege-199-2023', 'art-149/alin-3/lit-g']], atentie: 'Aceeași greșeală e și în titlul proiectului.' },
  'BL-0046': {
    variante: [{ ce: 'Proiectul schimbă definiția din anexa nr. 1, unde sunt categoriile de permis.' }],
    deCe: 'Art. 24 alin. (2) are o singură frază, fără litere, și vorbește despre forma permisului. Categoriile de permis sunt definite în anexa nr. 1.',
    cine: INITIATOR,
    surse: [['oug-195-2002', 'art-24/alin-2'], ['oug-195-2002', 'anexa-1']],
  },
  'BV-0100': { variante: [{ ce: 'Punctul 13 se scoate: punctul 14 rescrie oricum alineatul despre plafon.' }], deCe: 'Art. 148 alin. (1) din Codul fiscal nu are litere, iar textul propus la punctul 13 începe cu „(2)”.', cine: INITIATOR, surse: [['cod-fiscal-2015', 'art-148/alin-1']] },
  'BV-0101': { variante: [{ ce: 'Schimbarea se mută la art. 174^1 alin. (6), unde e azi regula despre diferența de contribuție.' }, { ce: 'Punctul se scoate.' }], deCe: 'Alin. (6^1) a dispărut din 2024, când Legea nr. 296/2023 a rescris contribuția de sănătate pentru veniturile independente.', cine: INITIATOR, surse: [['cod-fiscal-2015', 'art-174^1/alin-6']] },
  'BV-0102': { variante: [{ ce: 'Punctul se rescrie pe art. 174^1, care reglementează azi aceste venituri.' }, { ce: 'Punctul se scoate.' }], deCe: 'Alin. (7^1) a dispărut din 2024, când Legea nr. 296/2023 a rescris contribuția de sănătate pentru veniturile independente.', cine: INITIATOR, surse: [['cod-fiscal-2015', 'art-174^1']] },
  'BV-0138': { variante: [{ ce: 'Punctul se rescrie pe forma de azi a art. 151, care are doar alineatele (1)-(16).' }, { ce: 'Punctul se scoate.' }], deCe: 'Art. 151 a fost rescris de OUG nr. 128/2024, iar alin. (17) nu mai există din 2025.', cine: INITIATOR, surse: [['cod-fiscal-2015', 'art-151']] },
  'BV-0139': { variante: [{ ce: 'Punctul se rescrie pe forma de azi a art. 151, care are doar alineatele (1)-(16).' }, { ce: 'Punctul se scoate.' }], deCe: 'Art. 151 a fost rescris de OUG nr. 128/2024, iar alin. (19^1) nu mai există din 2025.', cine: INITIATOR, surse: [['cod-fiscal-2015', 'art-151']] },

  // ── Proiecte: prevederi abrogate, mutate în altă lege sau în alt articol ──
  'BV-0068': { variante: [{ ce: 'Punctul se mută la locul de azi al regulii, în legea nouă.', schimbari: [['La articolul 219, alineatul (2), litera b)', 'La articolul 155, litera b)']] }, { ce: 'Punctul se scoate, dacă regula de azi ajunge.' }], deCe: 'Legea nr. 1/2011 nu mai are acest articol din septembrie 2023. Atribuțiile consiliului pentru finanțarea universităților sunt la art. 155 din Legea nr. 199/2023, iar verificarea fondurilor e tot la lit. b).', cine: INITIATOR, atentie: 'Articolul unic al proiectului trebuie să numească Legea învățământului superior nr. 199/2023, iar textul propus se reface după forma de azi.', surse: [['lege-199-2023', 'art-155/lit-b']] },
  'BV-0069': { variante: [{ ce: 'Punctul se mută la locul de azi al regulii, în legea nouă.', schimbari: [['La articolul 223, alineatul (3)', 'La articolul 149, alineatul (11)']] }, { ce: 'Punctul se scoate, dacă regula de azi ajunge.' }], deCe: 'Legea nr. 1/2011 nu mai are acest articol din septembrie 2023. Finanțarea suplimentară e la art. 149 alin. (11) din Legea nr. 199/2023.', cine: INITIATOR, atentie: 'Articolul unic al proiectului trebuie să numească Legea învățământului superior nr. 199/2023, iar textul propus se reface după forma de azi.', surse: [['lege-199-2023', 'art-149/alin-11']] },
  'BV-0070': { variante: [{ ce: 'Punctul se mută la locul de azi al regulii, în legea nouă.', schimbari: [['La articolul 223 alineatul (7), litera c)', 'La articolul 149, alineatul (19)']] }, { ce: 'Punctul se scoate, dacă regula de azi ajunge.' }], deCe: 'Legea nr. 1/2011 nu mai are acest articol din septembrie 2023. Controlul contractelor cu universitățile e la art. 149 alin. (19) din Legea nr. 199/2023.', cine: INITIATOR, atentie: 'Articolul unic al proiectului trebuie să numească Legea învățământului superior nr. 199/2023, iar textul propus se reface după forma de azi.', surse: [['lege-199-2023', 'art-149/alin-19']] },
  'BV-0009': { schimbari: [['articolul 108 din', 'articolul 108^1 din']], deCe: 'Art. 108 a fost abrogat de Legea nr. 141/2025. Dreptul la burse și felul în care se aprobă ele sunt acum la art. 108^1 alin. (1).', surse: [['lege-198-2023', 'art-108^1/alin-1']], atentie: 'Azi cuantumul burselor se aprobă prin hotărâre a Guvernului; textul propus vorbește de ordin al ministrului.' },

  // ── Proiecte: trimiteri la legi abrogate ──
  'BV-0045': { schimbari: [['art. 223, alin. (8) din Legea educației naționale nr.1/2011', 'art. 149 alin. (10) din Legea învățământului superior nr. 199/2023']], deCe: 'Art. 223 din Legea nr. 1/2011 nu mai e în vigoare din septembrie 2023. Din ce se plătește cercetarea în universități scrie acum la art. 149 alin. (10) din Legea nr. 199/2023.', surse: [['lege-199-2023', 'art-149/alin-10']] },
  'BV-0053': { variante: [{ ce: 'Proiectul scrie chiar el ce înseamnă amenajament silvic în vigoare.' }, { ce: 'Definiția se adaugă în Codul silvic nou, iar proiectul trimite acolo.' }], deCe: 'Anexa cu definiții a fost abrogată odată cu Legea nr. 46/2008. Codul silvic nou (Legea nr. 331/2024) folosește amenajamentul silvic la art. 61, dar nu îl definește și nu spune ce se întâmplă cât timp e în lucru.', cine: INITIATOR, surse: [['cod-silvic-2024', 'art-61']] },
  'BV-0074': { variante: [{ ce: 'Articolul dă Guvernului un termen în care să-și schimbe hotărârea despre organizarea Ministerului Muncii, azi HG nr. 29/2025.' }], deCe: 'HG nr. 23/2022 a fost înlocuită de HG nr. 29/2025. În plus, formula „se modifică în mod corespunzător” trebuie evitată, fiindcă nu spune ce text se schimbă.', cine: INITIATOR, surse: [['hg-29-2025', null], ['lege-24-2000', 'art-59/alin-3']] },
  'BV-0077': { schimbari: [['Legea nr.263/2010 privind sistemul unitar de pensii publice, iar în cazul abrogării acestuia, beneficiază de prevederile Legii nr.127/2019 privind sistemul public de pensii', `Legea nr. 360/2023 privind sistemul public de pensii${AMENDED}`]], deCe: 'Nici Legea nr. 263/2010, nici Legea nr. 127/2019 nu mai sunt în vigoare. Pensiile publice sunt acum în Legea nr. 360/2023.', surse: [['lege-360-2023', null]] },
  'BV-0078': { la: 'BV-0077' },
  'BV-0117': { schimbari: [['Legii nr.1/2011 a educației naționale, cu modificările și completările ulterioare, respectiv Legii nr.263/2007 privind înființarea, organizarea și funcționarea creșelor, cu modificările și completările ulterioare', `Legii învățământului preuniversitar nr. 198/2023${AMENDED}`]], deCe: 'Legea creșelor (nr. 263/2007) a fost abrogată, iar creșele și grădinițele sunt amândouă în Legea învățământului preuniversitar nr. 198/2023, art. 30. Nici partea despre școli din Legea nr. 1/2011 nu mai e în vigoare.', surse: [['lege-198-2023', 'art-30/alin-1']] },
  'BV-0124': { variante: [{ ce: 'Lângă ordonanța veche se adaugă și legea nouă.', schimbari: [['Ordonanța Guvernului nr.15/2002 privind aplicarea tarifului de utilizare și a tarifului de trecere pe rețeaua de drumuri naționale din România, aprobată cu modificări și completări prin Legea nr. 424/2002, cu modificările și completările ulterioare,', `Ordonanța Guvernului nr.15/2002 privind aplicarea tarifului de utilizare și a tarifului de trecere pe rețeaua de drumuri naționale din România, aprobată cu modificări și completări prin Legea nr. 424/2002, cu modificările și completările ulterioare, Legea nr. 226/2023 privind aplicarea unor tarife rutiere pe rețeaua de drumuri naționale din România${AMENDED},`]] }], deCe: 'OG nr. 15/2002 a fost înlocuită de Legea nr. 226/2023 la 1 octombrie 2026. Articolul vorbește despre amenzi date până la intrarea în vigoare a proiectului, deci unele pot veni din ordonanța veche, altele din legea nouă.', cine: INITIATOR, surse: [['lege-226-2023', null]] },
  'BV-0107': { variante: [{ ce: 'Punctul se scoate; dacă măsura mai e dorită, se scrie în Legea nr. 360/2023.' }], deCe: 'Proiectul schimbă OUG nr. 163/2020, care a fost ea însăși abrogată de Legea nr. 360/2023 la 1 septembrie 2024.', cine: INITIATOR, surse: [['lege-360-2023', 'art-168/alin-1'], ['oug-163-2020', null]] },
  'BV-0108': { la: 'BV-0107' },
  'BV-0109': { la: 'BV-0107' },
  'BV-0110': { la: 'BV-0107' },
  'BV-0131': { la: 'BV-0107' },
  'BV-0142': { schimbari: [['art. 340 din Legea educației naționale nr. 1/2011', 'art. 194 din Legea învățământului superior nr. 199/2023'], ['nr. 556/2011 privind organizarea, structura și funcționarea Autorității Naționale pentru Calificări, cu modificările și completările ulterioare', 'nr. 1.192/2024 privind organizarea și funcționarea Autorității Naționale pentru Calificări']], deCe: 'Autoritatea Națională pentru Calificări e acum la art. 194 din Legea nr. 199/2023, iar organizarea ei, în HG nr. 1.192/2024. Actele citate de proiect nu mai sunt în vigoare.', surse: [['lege-199-2023', 'art-194'], ['hg-1192-2024', null]] },
  'BV-0143': { la: 'BV-0142' },
  'BL-0022': { schimbari: [['potrivit prevederilor art. 2 alin. (2) din aceeași hotărâre a Guvernului', 'potrivit prevederilor Hotărârii Guvernului nr. 1.176/2024 privind aprobarea Normelor tehnice pentru întocmirea și actualizarea inventarului bunurilor din domeniul public al statului și ale inventarului bunurilor imobile din domeniul privat al statului']], deCe: 'Art. 2 din HG nr. 1.705/2006 a fost abrogat în octombrie 2024. Cum se actualizează inventarul spune acum HG nr. 1.176/2024.', surse: [['hg-1176-2024', null]] },
  'BL-0062': { variante: [{ ce: 'Se scoate trimiterea; expert e oricine primește salariu ca să creeze programe de calculator.', schimbari: [[', conform art. 60 pct. 2 din Legea nr. 227/2015 privind Codul fiscal', '']] }, { ce: 'Proiectul spune chiar el ce activități și ce condiții intră în definiție.' }], deCe: 'Scutirea pentru programatori de la art. 60 pct. 2 a fost abrogată la 1 ianuarie 2025. Articolul trimitea la un ordin cu lista activităților, deci fără el definiția poate fi mai largă.', cine: INITIATOR, surse: [['cod-fiscal-2015', 'art-60']] },

  // ── Legi în vigoare ──
  'F-000065': { variante: [
    { ce: 'Se scoate trimiterea la legea abrogată; rămâne OUG nr. 57/2007, care reglementează ariile protejate.', schimbari: [[', și Legii nr. 95/2016 privind înființarea Agenției Naționale pentru Arii Naturale Protejate și pentru modificarea Ordonanței de urgență a Guvernului nr. 57/2007 privind regimul ariilor naturale protejate, conservarea habitatelor naturale, a florei și faunei sălbatice, cu modificările și completările ulterioare', '']] },
    { ce: 'Se trimite la ordonanța care a mutat atribuțiile agenției.', schimbari: [['Legii nr. 95/2016 privind înființarea Agenției Naționale pentru Arii Naturale Protejate și pentru modificarea Ordonanței de urgență a Guvernului nr. 57/2007 privind regimul ariilor naturale protejate, conservarea habitatelor naturale, a florei și faunei sălbatice, cu modificările și completările ulterioare', `Ordonanței de urgență a Guvernului nr. 103/2024 privind reorganizarea unor instituții publice din domeniul mediului, apelor și pădurilor, precum și pentru modificarea și completarea unor acte normative${AMENDED}`]] },
  ], deCe: 'Legea nr. 95/2016 a fost abrogată de OUG nr. 103/2024, care a trecut ariile protejate la Agenția Națională pentru Mediu și Arii Protejate. Codul a apărut după aceea.', cine: PARLAMENT, surse: [['oug-103-2024', 'art-6']] },
  'F-000054': { schimbari: [['art. 291 alin. (2) și (3), pentru', 'art. 291 alin. (2), pentru']], deCe: 'Alin. (3), cu cota de 5%, a fost abrogat la 1 august 2025. A rămas o singură cotă redusă, cea de la alin. (2).', surse: [['cod-fiscal-2015', 'art-291/alin-2']] },
  'F-000022': { variante: [{ ce: 'Codul spune chiar la art. 68 ce dobândă se acceptă la împrumuturile în valută.' }], deCe: 'Art. 27, care fixa dobânda pentru împrumuturile în valută, a fost abrogat la 1 ianuarie 2018 și nimic nu i-a luat locul.', cine: 'Parlamentul sau Guvernul, la propunerea Ministerului Finanțelor', surse: [['cod-fiscal-2015', 'art-68']] },
  'F-000001': { schimbari: [['art. 3 din Legea nr. 277/2010 privind alocația pentru susținerea familiei, republicată', 'art. 6 alin. (1) lit. d) din Legea nr. 196/2016 privind venitul minim de incluziune']], deCe: 'Legea nr. 277/2010 a fost înlocuită de Legea nr. 196/2016. Cine e „persoană singură” scrie acum la art. 6 alin. (1) lit. d), cu aproape aceleași situații.', surse: [['lege-196-2016', 'art-6/alin-1/lit-d']] },
  'F-000571': { schimbari: [['art. 181 - 185', 'art. 18^1-18^5']], deCe: 'Legea nr. 78/2000 nu are art. 181-185. Infracțiunile contra intereselor financiare ale Uniunii Europene sunt la art. 18^1-18^5; indicii s-au pierdut la scriere.', surse: [['lege-78-2000', 'art-18^1'], ['lege-78-2000', 'art-18^5']] },
  'F-000078': { schimbari: [['art. 16 din Legea nr. 213/1998 privind bunurile proprietate publică', 'art. 333 din Ordonanța de urgență a Guvernului nr. 57/2019 privind Codul administrativ']], deCe: 'Art. 16 a fost abrogat de Codul administrativ, care are acum regulile despre chiria pentru bunurile publice, la art. 333.', surse: [['oug-57-2019', 'art-333']] },
  'F-000081': { schimbari: [['art. 10 din Legea nr. 213/1998 privind bunurile proprietate publică, cu modificările ulterioare', `art. 361 alin. (1) din Ordonanța de urgență a Guvernului nr. 57/2019 privind Codul administrativ${AMENDED}`]], deCe: 'Art. 10 a fost abrogat de Codul administrativ. Trecerea unui bun al statului din domeniul public în cel privat e acum la art. 361 alin. (1).', surse: [['oug-57-2019', 'art-361/alin-1']] },
  'F-001335': { schimbari: [['art. 10 din Legea nr. 213/1998 privind proprietatea publică și regimul juridic al acesteia', `art. 361 alin. (1) și (2) din Ordonanța de urgență a Guvernului nr. 57/2019 privind Codul administrativ${AMENDED}`]], deCe: 'Art. 10 a fost abrogat de Codul administrativ. Trecerea în domeniul privat e acum la art. 361: alin. (1) pentru stat, alin. (2) pentru comune, orașe și județe.', surse: [['oug-57-2019', 'art-361/alin-1'], ['oug-57-2019', 'art-361/alin-2']] },
  'F-000173': { schimbari: [['Legea protecției mediului nr. 137/1995, republicată, cu modificările ulterioare', 'Ordonanța de urgență a Guvernului nr. 195/2005 privind protecția mediului, aprobată cu modificări și completări prin Legea nr. 265/2006, cu modificările și completările ulterioare'], ['prevăzut de această lege', 'prevăzut de această ordonanță de urgență']], deCe: 'Legea nr. 137/1995 a fost înlocuită de OUG nr. 195/2005, care are și autorizația, și bilanțul de mediu.', surse: [['oug-195-2005', 'art-2/pct-14'], ['oug-195-2005', 'art-12/alin-3']] },
  'F-000190': { variante: [{ ce: 'Se abrogă și art. 19 alin. (1), care nu mai are la ce trimite.' }], deCe: 'Art. 10 din aceeași lege a fost abrogat în 2007, dar art. 19 cere în continuare aplicarea lui.', cine: PARLAMENT, surse: [['lege-200-2004', 'art-19/alin-1']] },
  'F-000685': { variante: [{ ce: 'Se trimite la formularul publicat odată cu normele acestei legi.', schimbari: [['anexa nr. 1 la Normele metodologice de aplicare a prevederilor Legii nr. 416/2001 privind venitul minim garantat, aprobate prin Hotărârea Guvernului nr. 50/2011', 'anexa nr. 2 la Hotărârea Guvernului nr. 1.073/2021 pentru aprobarea Normelor metodologice de aplicare a prevederilor Legii nr. 226/2021 privind stabilirea măsurilor de protecție socială pentru consumatorul vulnerabil de energie']] }, { ce: 'Se trimite la formularul pentru venitul minim de incluziune, dacă familiile cer amândouă ajutoarele cu aceeași hârtie.' }], deCe: 'Legea nr. 416/2001 și normele ei (HG nr. 50/2011) nu mai sunt în vigoare din 2024. Același formular e însă publicat și ca anexa nr. 2 la HG nr. 1.073/2021.', cine: 'Parlamentul, la propunerea Ministerului Muncii', surse: [['hg-1073-2021', 'anexa-2']] },
  'F-000637': { fals: 'art. 7 alin. (4)-(6) și (14) e chiar din Legea nr. 236/2018, nu din OUG nr. 93/2012; alin. (14) trimite înapoi la art. 28 alin. (6)' },
  'F-000638': { la: 'F-000637' },
  'F-000535': { variante: [{ ce: 'Legea spune chiar la art. 108 ce sancțiune se aplică.' }, { ce: 'Alin. (3) se abrogă, dacă sancțiunea nu mai e dorită.' }], deCe: 'Legea nr. 26/1990 a fost înlocuită de Legea nr. 265/2022, care nu a păstrat amenda de la art. 44.', cine: PARLAMENT, surse: [['lege-265-2022', null]] },
  'F-000624': { schimbari: [['art. 105-110 din Ordonanța de urgență a Guvernului nr. 113/2009, aprobată cu modificări prin Legea nr. 197/2010', 'art. 130-134 din Legea nr. 209/2019 privind serviciile de plată și pentru modificarea unor acte normative']], deCe: 'OUG nr. 113/2009 a fost înlocuită de Legea nr. 209/2019. Regulile despre încetarea contractului de cont sunt acum la art. 130-134, cu aproape același text.', surse: [['lege-209-2019', 'art-130'], ['lege-209-2019', 'art-134']] },
  'F-000758': { variante: [{ ce: 'Modelul de declarație se abrogă.' }, { ce: 'Modelul se rescrie pe cotele reduse care mai există la art. 291 alin. (2).' }], deCe: 'Lit. n)-q), cu TVA redus pentru panouri solare și pompe de căldură, au dispărut la 1 august 2025. Declarația cere o cotă care nu mai există.', cine: 'Parlamentul sau Guvernul, la propunerea Ministerului Finanțelor', surse: [['cod-fiscal-2015', 'art-291/alin-2']] },
  'F-000708': { variante: [{ ce: 'Se scoate trimiterea la alineatul abrogat.', schimbari: [[', în condițiile art. 211 alin. (2), prin raportare', ', prin raportare']] }, { ce: 'Legea spune din nou cum se socotesc anii lucrați în plus.' }], deCe: 'Alin. (2), care adăuga 1% pentru fiecare an lucrat în plus, a fost abrogat de Legea nr. 282/2023. Nu se mai știe după ce regulă se recalculează pensia.', cine: PARLAMENT, surse: [['lege-303-2022', 'art-211'], ['lege-303-2022', 'art-216/alin-4']] },
  'F-000717': { schimbari: [['nr. 729/2018', 'nr. 828/2024']], deCe: 'HG nr. 729/2018 a fost înlocuită de HG nr. 828/2024, cu același titlu.', surse: [['hg-828-2024', null]] },
  'F-000378': { schimbari: [['art. 3 pct. 2, 4, 23, 24 și 31', 'art. 2 pct. 2, 4, 23, 24 și 31']], deCe: 'Faptele sunt la art. 2 din Legea nr. 61/1991; art. 3 spune doar amenzile. Numerele punctelor se potrivesc cu forma de azi: scandalul e la pct. 24, refuzul de a se legitima, la pct. 31.', surse: [['lege-61-1991', 'art-2']] },
  'F-000338': { schimbari: [['art. 3 alin. (1) lit. e) din Hotărârea Guvernului nr. 344/2014*) privind organizarea și funcționarea Ministerului Muncii, Familiei, Protecției Sociale și Persoanelor Vârstnice, precum și pentru modificarea unor acte normative, cu modificările și completările ulterioare', 'art. 4 alin. (2) lit. g) din Hotărârea Guvernului nr. 29/2025 privind organizarea și funcționarea Ministerului Muncii, Familiei, Tineretului și Solidarității Sociale']], deCe: 'Hotărârea despre organizarea ministerului s-a schimbat de mai multe ori de atunci; azi e HG nr. 29/2025, cu atribuția de control la art. 4 alin. (2) lit. g).', surse: [['hg-29-2025', 'art-4/alin-2/lit-g']], atentie: 'Și numele ministerului din frază e vechi: azi e Ministerul Muncii, Familiei, Tineretului și Solidarității Sociale.' },
  'F-000389': { variante: [{ ce: 'Se trimite la locul unde sunt acum sursele fondului.', schimbari: [['art. 5 alin. (1) și art. 6', `art. 113 alin. (5) din Legea nr. 331/2024 privind Codul silvic${AMENDED}, și ale art. 6`]] }, { ce: 'Rămâne sancționată doar încălcarea art. 6.', schimbari: [['art. 5 alin. (1) și art. 6', 'art. 6']] }], deCe: 'Art. 5 alin. (1) a fost abrogat de Codul silvic nou, care are sursele fondului la art. 113 alin. (5). Amenda a rămas legată de un alineat gol.', cine: PARLAMENT, surse: [['cod-silvic-2024', 'art-113/alin-5'], ['lege-56-2010', 'art-6']] },
  'F-000500': { schimbari: [['art. 203 alin. (1) din Legea nr. 297/2004', `art. 39 alin. (1) din Legea nr. 24/2017 privind emitenții de instrumente financiare și operațiuni de piață, republicată${AMENDED},`]], deCe: 'Pragul de 33% de la care cineva trebuie să facă ofertă publică a trecut din Legea nr. 297/2004 în Legea nr. 24/2017, art. 39 alin. (1).', surse: [['lege-24-2017', 'art-39/alin-1']] },
  'F-000301': { schimbari: [['art. 5 alin. (2) lit. i) din Legea nr. 176/2010', 'art. 5 alin. (1) din Legea nr. 176/2010']], deCe: 'Legea nr. 180/2026 a rescris art. 5. Persoanele care se ocupă de declarațiile de avere în fiecare instituție sunt acum la alin. (1).', surse: [['lege-176-2010', 'art-5/alin-1']] },
  'F-001064': { variante: [{ ce: 'Articolul se abrogă: și legea de la care face excepție, și legea administrației locale pe care o citează au dispărut.' }], deCe: 'Legea nr. 416/2001 a fost abrogată la 1 ianuarie 2024, deci excepția nu mai are de la ce să fie făcută.', cine: 'Guvernul sau Parlamentul', surse: [['oug-41-2015', 'art-xii']] },
  'F-001081': { variante: [{ ce: 'Articolul se abrogă: și ordonanța de la care face excepție, și legea administrației locale pe care o citează au dispărut.' }], deCe: 'OUG nr. 70/2011 a fost înlocuită de Legea nr. 226/2021, deci excepția nu mai are de la ce să fie făcută.', cine: 'Guvernul sau Parlamentul', surse: [['oug-41-2015', 'art-xiv']] },
  'F-001161': { variante: [{ ce: 'Se trimite la criteriile de durabilitate din OUG nr. 163/2022.', schimbari: [['art. 11 alin. (4)-(9)', 'art. 29 alin. (6)-(13) din Ordonanța de urgență a Guvernului nr. 163/2022']] }, { ce: 'Amenda se scoate de aici, dacă OUG nr. 163/2022 are propriile sancțiuni.' }], deCe: 'Alin. (4)-(9) au fost abrogate în noiembrie 2025; criteriile sunt acum în OUG nr. 163/2022, art. 29. Până se leagă din nou, amenda nu are la ce să se aplice.', cine: 'Guvernul sau Parlamentul, la propunerea Ministerului Energiei', surse: [['oug-163-2022', 'art-29/alin-2'], ['oug-163-2022', 'art-29/alin-15']] },
  'F-001346': { variante: [{ ce: 'Se trimite la numerele de azi ale codului.', schimbari: [['art. 236^1 și ale art. 405 din Codul de procedură civilă', 'art. 242 și ale art. 411 din Codul de procedură civilă']] }, { ce: 'Fraza spune în cuvinte ce suspendări nu se aplică: cea din vina reclamantului și cea voluntară.' }], deCe: 'Legea nr. 76/2012 a adus în noul cod art. 236^1, despre suspendarea judecății. La republicare, codul a fost renumerotat, iar articolul e acum 242. Art. 405 pare să fie art. 411 de azi, suspendarea voluntară; forma de dinainte de republicare nu e în biblioteca noastră.', cine: 'Parlamentul sau Guvernul, la propunerea Ministerului Justiției', surse: [['cod-de-procedura-civila-2010', 'art-242'], ['cod-de-procedura-civila-2010', 'art-411']] },
  'F-001556': { schimbari: [['art. 6 alin. (6) lit. a)', 'art. 6 alin. (2) lit. j)']], deCe: 'OUG nr. 91/2024 a rescris art. 6. Promovarea Fondului pentru modernizare e acum la alin. (2) lit. j).', surse: [['oug-60-2022', 'art-6/alin-2/lit-j']] },
  'F-000341': { schimbari: [['cap. IV din Legea nr. 455/2001 privind semnătura electronică, cu modificările ulterioare', 'art. 19 alin. (1) din Legea nr. 214/2024 privind utilizarea semnăturii electronice, a mărcii temporale și prestarea serviciilor de încredere bazate pe acestea']], deCe: 'Legea nr. 455/2001 a fost înlocuită de Legea nr. 214/2024, care numește autoritatea la art. 19 alin. (1).', surse: [['lege-214-2024', 'art-19/alin-1']] },
  'F-000506': { schimbari: [['Legea nr. 503/2004 privind redresarea financiară, falimentul, dizolvarea și lichidarea voluntară în activitatea de asigurări, republicată, cu modificările ulterioare, denumită în continuare Legea nr. 503/2004', `Legea nr. 237/2015 privind autorizarea și supravegherea activității de asigurare și reasigurare${AMENDED}, denumită în continuare Legea nr. 237/2015`]], deCe: 'Legea nr. 503/2004 a fost abrogată de Legea nr. 17/2024, care spune că trimiterile la ea se citesc ca trimiteri la Legea nr. 237/2015.', atentie: 'Prescurtarea „Legea nr. 503/2004” se schimbă și în restul legii.', surse: [['lege-17-2024', 'art-v/alin-3'], ['lege-237-2015', null]] },
  'F-000255': { schimbari: [['Ordonanței Guvernului nr. 92/2003 privind Codul de procedură fiscală, republicată', 'Legii nr. 207/2015 privind Codul de procedură fiscală']], deCe: 'Codul de procedură fiscală din 2003 a fost înlocuit de Legea nr. 207/2015.', surse: [['cod-de-procedura-fiscala-2015', null]] },
  'F-000431': { schimbari: [['art. 40 alin. (1) lit. c) din Legea nr. 46/2008, republicată', 'art. 44 alin. (1) lit. c) din Legea nr. 331/2024 privind Codul silvic'], ['art. 36-39 din Legea nr. 46/2008, republicată', 'art. 38, 40 și 41 din Legea nr. 331/2024']], deCe: 'Codul silvic a fost înlocuit de Legea nr. 331/2024. Cine aprobă suprafețele de peste 10 hectare scrie acum la art. 44 alin. (1) lit. c), iar condițiile sunt la art. 38, 40 și 41, pe care le citează chiar art. 44.', surse: [['cod-silvic-2024', 'art-44/alin-1/lit-c'], ['cod-silvic-2024', 'art-38'], ['cod-silvic-2024', 'art-40'], ['cod-silvic-2024', 'art-41']] },
  'F-000788': { schimbari: [['art. 114 alin. (3) lit. c) din Ordonanța Guvernului nr. 92/2003 privind Codul de procedură fiscală, republicată', 'art. 163 alin. (11) lit. d) din Legea nr. 207/2015 privind Codul de procedură fiscală']], deCe: 'Codul de procedură fiscală din 2003 a fost înlocuit de Legea nr. 207/2015. Momentul plății făcute prin bancă, inclusiv prin contul tranzitoriu, e la art. 163 alin. (11) lit. d).', surse: [['cod-de-procedura-fiscala-2015', 'art-163/alin-11/lit-d']] },
  'F-000787': { variante: [{ ce: 'Se trimite la articolul din Codul de procedură fiscală de azi, dacă regula mai există, sau se scoate trimiterea.' }], deCe: 'Codul de procedură fiscală din 2003 a fost înlocuit de Legea nr. 207/2015, iar în el nu am găsit un articol care să-i corespundă art. 35^1.', cine: 'Parlamentul sau Guvernul, la propunerea Ministerului Finanțelor', surse: [['cod-de-procedura-fiscala-2015', null]] },
  'F-001011': { schimbari: [['art. 42 alin. (1) lit. a)-c) din Legea nr. 46/2008 - Codul silvic, republicată', 'art. 46 alin. (1) lit. a)-c) din Legea nr. 331/2024 privind Codul silvic']], deCe: 'Codul silvic a fost înlocuit de Legea nr. 331/2024. Garanția, chiria și pierderea de creștere sunt acum la art. 46 alin. (1) lit. a)-c), în aceeași ordine.', surse: [['cod-silvic-2024', 'art-46/alin-1/lit-a'], ['cod-silvic-2024', 'art-46/alin-1/lit-c']] },
  'F-000840': { variante: [{ ce: 'Rămân doar articolele care mai sunt în vigoare.', schimbari: [['art. 31, 32, 44 și 45 din Legea nr. 114/1996', 'art. 44 și 45 din Legea nr. 114/1996']] }, { ce: 'Legea spune din nou cum se socotește chiria nominală.' }], deCe: 'Art. 31 și 32 din Legea nr. 114/1996 au fost abrogate în 2011, odată cu noul Cod civil. Ele spuneau ce acoperă chiria și cine îi stabilește nivelul cel mai mare.', cine: 'Parlamentul sau Guvernul, la propunerea ministerului care se ocupă de locuințe', surse: [['lege-114-1996', 'art-44'], ['lege-114-1996', 'art-45']] },
  'F-001516': { schimbari: [['nr. 494/2006 privind echipamentul maritim, cu modificările și completările ulterioare', 'nr. 432/2017 privind echipamentele maritime, cu modificările ulterioare']], deCe: 'HG nr. 494/2006 a fost înlocuită de HG nr. 432/2017, care spune că trimiterile la hotărârea veche se citesc ca trimiteri la ea.', surse: [['hg-432-2017', 'art-38/alin-3']] },
  'F-001458': { variante: [{ ce: 'Se trimite la regulile europene despre etichetare, care se aplică direct.' }], deCe: 'HG nr. 92/2003 a fost înlocuită de HG nr. 937/2010, iar aceasta a fost și ea abrogată în 2016.', cine: `${GUVERN}, la propunerea Ministerului Agriculturii`, surse: [['hg-937-2010', null]] },

  // ── Articole care trimit la ele însele ──
  'CY-0009': { schimbari: [['cele prevăzute la art. 90', 'cele prevăzute la art. 89']], deCe: 'Art. 90 trimite la el însuși. Datele care se înregistrează sunt enumerate la art. 89.', surse: [['lege-265-2022', 'art-89']] },
  'CY-0007': { schimbari: [['Prevederile alin. (12) nu', 'Prevederile alin. (11) nu']], deCe: 'Alineatul trimite la el însuși. Suspendarea plăților, despre care vorbește, e la alin. (11).', surse: [['oug-124-2021', 'art-31/alin-11']] },
  'BV-0037': { variante: [{ ce: 'Proiectul rescrie art. 42^1, cu text refăcut după forma de azi a ordonanței.' }, { ce: 'Punctul se scoate, dacă regula de azi ajunge.' }], deCe: 'Ordonanța are din decembrie 2024 un art. 42^1, tot despre cum se dau licențele de traseu, dar cu altă regulă: le primesc toți operatorii care cer, după ce e gata rețeaua națională de mobilitate. Alt număr ar lăsa în lege două reguli care se bat cap în cap.', cine: INITIATOR, atentie: 'Ordonanța vorbește acum de licență de traseu, iar proiectul, de autorizație de transport național.', surse: [['og-27-2011', 'art-42^1']] },
  'BV-0152': { variante: [{ ce: 'Proiectul rescrie art. 37^1, care are deja aceeași interdicție de un an.', schimbari: [['După articolul 37 se introduce un nou articol, art. 37^1 , cu următorul cuprins:', 'Articolul 37^1 se modifică și va avea următorul cuprins:']] }, { ce: 'Punctul se scoate, dacă regula de azi ajunge.' }], deCe: 'Ordonanța are din decembrie 2024 un art. 37^1 cu aceeași interdicție de un an, pentru licența de traseu. Proiectul o cere pentru autorizația de transport.', cine: INITIATOR, surse: [['og-27-2011', 'art-37^1']] },
  'BV-0089': { variante: [{ ce: 'Alin. (4) și (7) se scot: sunt deja în lege, aproape la fel.' }, { ce: 'Trecerea fără plată, de la alin. (5), (6) și (8) din proiect, se scrie ca excepție de la alin. (2), cu numere libere.' }], deCe: 'Art. 358 are din februarie 2026 alin. (4)-(7). Alin. (4) și (7) din proiect sunt deja acolo, aproape la fel; alin. (5) și (6) cer numere luate pentru alt text; numărul (8) e liber.', cine: INITIATOR, surse: [['oug-57-2019', 'art-358/alin-4'], ['oug-57-2019', 'art-358/alin-5'], ['oug-57-2019', 'art-358/alin-6'], ['oug-57-2019', 'art-358/alin-7']] },
  'BV-0147': { variante: [{ ce: 'Dacă regula trebuie să revină, se scrie ca prevedere nouă, la cotele de azi.' }, { ce: 'Dacă abrogarea a fost voită, punctul se scoate.' }], deCe: 'Lit. c), cu TVA redus pentru locuințe sociale, a fost abrogată la 1 ianuarie 2024, iar la 1 august 2025 a dispărut tot alin. (3).', cine: INITIATOR, surse: [['cod-fiscal-2015', 'art-291/alin-2']] },
  'BV-0058': { variante: [{ ce: 'Proiectul numește amândouă legile, ca să cuprindă și pensiile stabilite după legea veche.', schimbari: [['Legea nr.303/2004 privind statutul judecătorilor și procurorilor, republicată, cu modificările și completările ulterioare', 'Legea nr. 303/2004 privind statutul judecătorilor și procurorilor sau de Legea nr. 303/2022 privind statutul judecătorilor și procurorilor, cu modificările și completările ulterioare']] }, { ce: 'Proiectul numește doar legea de azi, dacă vrea doar pensiile stabilite după ea.', schimbari: [['Legea nr.303/2004 privind statutul judecătorilor și procurorilor, republicată, cu modificările și completările ulterioare', 'Legea nr. 303/2022 privind statutul judecătorilor și procurorilor, cu modificările și completările ulterioare']] }], deCe: 'Legea nr. 303/2004 a fost înlocuită la 16 decembrie 2022 de Legea nr. 303/2022. Pensiile în plată pot veni din amândouă.', cine: INITIATOR, surse: [['lege-303-2022', null]] },
  'BV-0087': { variante: [{ ce: 'Proiectul numește amândouă legile, ca să cuprindă și pensiile stabilite după legea veche.', schimbari: [['Legea nr. 303/2004 privind statutul judecătorilor și procurorilor, republicată, cu modificările și completările ulterioare', 'Legea nr. 303/2004 privind statutul judecătorilor și procurorilor sau de Legea nr. 303/2022 privind statutul judecătorilor și procurorilor, cu modificările și completările ulterioare']] }, { ce: 'Proiectul numește doar legea de azi, dacă vrea doar pensiile stabilite după ea.', schimbari: [['Legea nr. 303/2004 privind statutul judecătorilor și procurorilor, republicată, cu modificările și completările ulterioare', 'Legea nr. 303/2022 privind statutul judecătorilor și procurorilor, cu modificările și completările ulterioare']] }], deCe: 'Legea nr. 303/2004 a fost înlocuită la 16 decembrie 2022 de Legea nr. 303/2022. Pensiile în plată pot veni din amândouă.', cine: INITIATOR, surse: [['lege-303-2022', null]] },
  'BV-0161': { variante: [{ ce: 'Rămân biletele de tratament balnear, singurele din legea de azi a pensiilor.', schimbari: [['bilete de odihnă acordate potrivit Legii nr.263/2010 privind sistemul unitar de pensii publice', 'bilete de tratament balnear acordate potrivit Legii nr. 360/2023 privind sistemul public de pensii']] }, { ce: 'Biletele de odihnă se scot din enumerare.', schimbari: [[', de prima de vacanță și de bilete de odihnă acordate potrivit Legii nr.263/2010 privind sistemul unitar de pensii publice, cu modificările și completările ulterioare', ' și de prima de vacanță']] }], deCe: 'Legea nr. 263/2010 a fost înlocuită de Legea nr. 360/2023, care la art. 109 vorbește doar despre bilete de tratament balnear.', cine: INITIATOR, surse: [['lege-360-2023', 'art-109']] },
  'BV-0040': { variante: [{ ce: 'Proiectul numește articolul din Codul silvic nou care vrea să se aplice acestor lucrări.' }, { ce: 'Articolul se scoate.' }], deCe: 'Codul silvic din 2008 a fost înlocuit la 12 ianuarie 2025 de Legea nr. 331/2024, care nu mai folosește formula „proiecte de importanță națională”. Schimbarea numărului legii nu ajunge.', cine: INITIATOR, surse: [['cod-silvic-2024', null]] },
  'BV-0064': { schimbari: [[', pensie anticipată sau pensie anticipată parțială în sistemul public de pensii conform Legii nr.263 din 16 decembrie 2010 privind sistemul unitar de pensii publice', ' sau pensie anticipată în sistemul public de pensii conform Legii nr. 360/2023 privind sistemul public de pensii']], deCe: 'Legea nr. 263/2010 a fost înlocuită la 1 septembrie 2024 de Legea nr. 360/2023. Pensiile date după legea veche sunt acum pensii după legea nouă, iar cele anticipate parțiale au devenit pensii anticipate (art. 144).', surse: [['lege-360-2023', 'art-144/alin-1'], ['lege-360-2023', 'art-144/alin-4']] },
};

/** Ce mai trebuie spus lângă o corectură făcută automat. */
export const ATENTIE = {
  'BV-0104': 'Art. 18^1 are din 2024 un impozit minim pe cifra de afaceri. Comisia trebuie să spună dacă mai e nevoie și de cel din proiect.',
  'BV-0166': 'Codul are din 2024 și un titlu X^1, cu impozitul special pe bunurile de valoare mare. Comisia trebuie să spună dacă mai e nevoie și de cel din proiect.',
  'BV-0146': 'Alin. (5) are azi și o frază despre bunurile deținute de mai multe persoane, care trebuie păstrată.',
};


/** Schimbări în plus în același antet, pe lângă numărul luat. */
export const INCA = { 'BV-0166': [['Titlul X^1', 'Titlul X^2']] };

/** Unde sunt acum regulile unui articol abrogat cu totul. */
export const MUTAT_IN = {
  'lege-198-2023|art-108': 'Regulile despre burse sunt acum la art. 108^1',
  'lege-31-1990|art-251^6': 'Fuziunea transfrontalieră e acum la art. 251^20 și următoarele',
  'lege-31-1990|art-251^11': 'Fuziunea transfrontalieră e acum la art. 251^20 și următoarele',
  'lege-31-1990|art-251^14': 'Fuziunea transfrontalieră e acum la art. 251^20 și următoarele',
};

/** Ce am verificat de mână acolo unde al doilea model n-a avut destul text ca să se pronunțe. */
export const RASPUNSURI = {
  'BV-0032': 'Titlul proiectului și art. 128 din el vorbesc despre transportul local al studenților, iar subvenția e la art. 149 alin. (3) lit. g).',
  'BV-0040': 'Căutat în toată Legea nr. 331/2024: formula nu apare; „importanță națională” se spune doar despre stațiuni.',
  'BV-0053': 'Căutat în toată Legea nr. 331/2024 și în anexa cu termeni: amenajamentul silvic e folosit, dar nu e definit.',
  'BV-0067': 'Alin. (4^3) din proiect, despre demnitari, e în lege la alin. (4^4), din noiembrie 2022.',
  'BV-0089': 'Citit alineat cu alineat: (4) și (7) se potrivesc aproape cuvânt cu cuvânt cu cele din lege, iar (8) nu e folosit în lege.',
  'BV-0100': 'Punctul 14 al proiectului rescrie alineatul despre plafon.',
  'BV-0157': 'Art. 3 din OG nr. 25/2014 e abrogat cu totul.',
  'BV-0158': 'Art. 13 din OG nr. 25/2014 e abrogat cu totul.',
  'F-001346': 'Textul art. 236^1, adus de Legea nr. 76/2012 (pct. 79), e cel de azi al art. 242. Art. 405 rămâne de verificat în Monitorul Oficial.',
};

/** Texte de comparat la citirea de către al doilea model: [[lege, prevedere, zi?]] după prevederea citată de proiect. */
export const DOVEZI = {
  'lege-198-2023|art-108': [['lege-198-2023', 'art-108^1']],
  'cod-fiscal-2015|art-60': [['cod-fiscal-2015', 'art-60', '2024-12-31']],
  'cod-fiscal-2015|art-148': [['cod-fiscal-2015', 'art-148']],
  'oug-130-2021|art-i': [['oug-130-2021', 'art-i/alin-4^4']],
  'lege-61-1991|art-3': [['lege-61-1991', 'art-2'], ['lege-61-1991', 'art-3']],
  'oug-80-2018|art-11': [['oug-163-2022', 'art-29'], ['oug-80-2018', 'art-11', '2025-10-31']],
};

/**
 * Cheia naturală a fiecărui caz de mai sus. Numerele CY- se dau din nou la fiecare rulare, deci regula se caută după cheie:
 * dacă semnalarea dispare, regula rămâne nefolosită, iar dacă primește alt număr, regula merge cu ea.
 */
export const CHEI = {
  'BL-0005': 'bill_targets_missing_unit|plx-138-2026|lege-135-2020|art-307',
  'BL-0006': 'bill_targets_missing_unit|plx-138-2026|lege-135-2020|art-309/alin-2',
  'BL-0008': 'bill_insert_collision|plx-182-2026|lege-26-2024|art-1/alin-2',
  'BL-0022': 'bill_introduces_broken_ref|plx-311-2026|hg-1705-2006|art-2/alin-2',
  'BL-0031': 'bill_targets_missing_unit|plx-420-2024|lege-54-2002|art-82/alin-1',
  'BL-0034': 'bill_targets_missing_unit|plx-420-2026|lege-272-2004|art-20/alin-1/lit-a',
  'BL-0046': 'bill_targets_missing_unit|plx-521-2025|oug-195-2002|art-24/alin-2/lit-b',
  'BL-0062': 'bill_introduces_broken_ref|plx-657-2024|cod-fiscal-2015|art-60/pct-2',
  'BV-0001': 'bill_insert_collision|b566-2026|oug-41-2016|art-15',
  'BV-0009': 'bill_targets_repealed_unit|plx-321-2024|lege-198-2023|art-108',
  'BV-0032': 'bill_targets_missing_unit|plx-11-2024|lege-199-2023|art-148/alin-3/lit-g',
  'BV-0037': 'bill_insert_collision|plx-12-2023|og-27-2011|art-42^1',
  'BV-0040': 'bill_introduces_broken_ref|plx-13-2023|lege-46-2008|',
  'BV-0045': 'bill_introduces_broken_ref|plx-158-2023|lege-1-2011|art-223/alin-8',
  'BV-0053': 'bill_introduces_broken_ref|plx-176-2020|lege-46-2008|anexa-1',
  'BV-0058': 'bill_introduces_broken_ref|plx-181-2020|lege-303-2004|',
  'BV-0064': 'bill_introduces_broken_ref|plx-208-2020|lege-263-2010|',
  'BV-0066': 'bill_insert_collision|plx-21-2022|oug-130-2021|art-i/alin-4^1',
  'BV-0067': 'bill_insert_collision|plx-21-2022|oug-130-2021|art-i/alin-4^3',
  'BV-0068': 'bill_targets_repealed_unit|plx-212-2022|lege-1-2011|art-219/alin-2/lit-b',
  'BV-0069': 'bill_targets_repealed_unit|plx-212-2022|lege-1-2011|art-223/alin-3',
  'BV-0070': 'bill_targets_repealed_unit|plx-212-2022|lege-1-2011|art-223/alin-7/lit-c',
  'BV-0074': 'bill_introduces_broken_ref|plx-220-2023|hg-23-2022|',
  'BV-0077': 'bill_introduces_broken_ref|plx-228-2020|lege-263-2010|',
  'BV-0078': 'bill_introduces_broken_ref|plx-228-2020|lege-127-2019|',
  'BV-0087': 'bill_introduces_broken_ref|plx-136-2022|lege-303-2004|',
  'BV-0089': 'bill_insert_collision|plx-238-2025|oug-57-2019|art-358/alin-4',
  'BV-0094': 'bill_insert_collision|plx-248-2023|lege-187-2012|art-3/alin-3',
  'BV-0099': 'bill_targets_repealed_unit|plx-259-2023|cod-fiscal-2015|art-47/alin-1/lit-f',
  'BV-0100': 'bill_targets_missing_unit|plx-259-2023|cod-fiscal-2015|art-148/alin-1/lit-b',
  'BV-0101': 'bill_targets_missing_unit|plx-259-2023|cod-fiscal-2015|art-174/alin-6^1',
  'BV-0102': 'bill_targets_missing_unit|plx-259-2023|cod-fiscal-2015|art-174/alin-7^1',
  'BV-0104': 'bill_insert_collision|plx-261-2023|cod-fiscal-2015|art-18^1',
  'BV-0106': 'bill_targets_repealed_unit|plx-222-2020|og-18-2009|art-3/alin-1',
  'BV-0107': 'bill_introduces_broken_ref|plx-264-2023|lege-127-2019|art-6/alin-2',
  'BV-0108': 'bill_introduces_broken_ref|plx-264-2023|lege-263-2010|anexa-5',
  'BV-0109': 'bill_introduces_broken_ref|plx-264-2023|lege-127-2019|anexa-5',
  'BV-0110': 'bill_introduces_broken_ref|plx-264-2023|lege-263-2010|',
  'BV-0117': 'bill_introduces_broken_ref|plx-321-2021|lege-263-2007|',
  'BV-0124': 'bill_introduces_broken_ref|plx-11-2023|og-15-2002|',
  'BV-0131': 'bill_amends_repealed_act|plx-264-2023|oug-163-2020|',
  'BV-0138': 'bill_targets_missing_unit|plx-335-2023|cod-fiscal-2015|art-151/alin-17',
  'BV-0139': 'bill_targets_missing_unit|plx-335-2023|cod-fiscal-2015|art-151/alin-19^1',
  'BV-0142': 'bill_introduces_broken_ref|plx-340-2024|lege-1-2011|art-340',
  'BV-0143': 'bill_introduces_broken_ref|plx-340-2024|hg-556-2011|',
  'BV-0146': 'bill_targets_repealed_unit|plx-351-2024|cod-fiscal-2015|art-120/alin-6^1',
  'BV-0147': 'bill_targets_repealed_unit|plx-358-2023|cod-fiscal-2015|art-291/alin-3/lit-c/pct-3',
  'BV-0152': 'bill_insert_collision|plx-12-2023|og-27-2011|art-37^1',
  'BV-0157': 'bill_targets_repealed_unit|plx-389-2022|og-25-2014|art-3/alin-2/lit-o',
  'BV-0158': 'bill_targets_repealed_unit|plx-389-2022|og-25-2014|art-13/alin-3',
  'BV-0161': 'bill_introduces_broken_ref|plx-404-2023|lege-263-2010|',
  'BV-0166': 'bill_insert_collision|plx-424-2023|cod-fiscal-2015|art-500^1',
  'CY-0007': 'self_reference|oug-124-2021|art-31/alin-12',
  'CY-0009': 'self_reference|lege-265-2022|art-90',
  'F-000001': 'repealed_act|cod-muncii-2003|art-118^1|lege-277-2010|art-3',
  'F-000022': 'internal_repealed_unit|cod-fiscal-2015|art-68|cod-fiscal-2015|art-27/alin-7/lit-b',
  'F-000054': 'internal_repealed_unit|cod-fiscal-2015|art-315^3|cod-fiscal-2015|art-291/alin-3',
  'F-000065': 'repealed_act|cod-amenajarii-2026|art-197|lege-95-2016|',
  'F-000078': 'repealed_unit|lege-152-1998|art-7|lege-213-1998|art-16',
  'F-000081': 'repealed_unit|lege-160-1998|art-34|lege-213-1998|art-10',
  'F-000173': 'repealed_act|lege-161-2003|art-208|lege-137-1995|',
  'F-000190': 'internal_repealed_unit|lege-200-2004|art-19|lege-200-2004|art-10',
  'F-000255': 'repealed_act|lege-218-2005|art-10|og-92-2003|',
  'F-000301': 'missing_unit|lege-95-2006|art-188|lege-176-2010|art-5/alin-2/lit-i',
  'F-000338': 'repealed_act|lege-448-2006|art-100^2|hg-344-2014|art-3/alin-1/lit-e',
  'F-000341': 'repealed_act|lege-135-2007|art-22|lege-455-2001|',
  'F-000378': 'missing_unit|lege-4-2008|art-23|lege-61-1991|art-3/pct-4',
  'F-000389': 'internal_repealed_unit|lege-56-2010|art-8|lege-56-2010|art-5/alin-1',
  'F-000431': 'repealed_act|lege-255-2010|art-14|lege-46-2008|art-36',
  'F-000500': 'repealed_unit|lege-74-2015|art-25|lege-297-2004|art-203/alin-1',
  'F-000506': 'repealed_act|lege-213-2015|art-2^1|lege-503-2004|',
  'F-000535': 'repealed_act|lege-246-2015|art-108|lege-26-1990|art-44',
  'F-000571': 'missing_unit|lege-100-2016|art-79|lege-78-2000|art-181',
  'F-000624': 'repealed_act|lege-258-2017|art-24|oug-113-2009|art-105',
  'F-000637': 'missing_unit|lege-236-2018|art-28|oug-93-2012|art-7/alin-6',
  'F-000638': 'missing_unit|lege-236-2018|art-28|oug-93-2012|art-7/alin-14',
  'F-000685': 'repealed_act|lege-226-2021|art-14|lege-416-2001|',
  'F-000708': 'internal_repealed_unit|lege-303-2022|art-216|lege-303-2022|art-211/alin-2',
  'F-000717': 'repealed_act|lege-361-2022|anexa-2|hg-729-2018|',
  'F-000758': 'missing_unit|lege-296-2023|anexa-1|cod-fiscal-2015|art-291/alin-2/lit-q',
  'F-000787': 'repealed_act|oug-146-2002|art-5|og-92-2003|art-35^1',
  'F-000788': 'repealed_act|oug-146-2002|art-5^1|og-92-2003|art-114/alin-3/lit-c',
  'F-000840': 'repealed_unit|oug-74-2007|art-5|lege-114-1996|art-32',
  'F-001011': 'repealed_act|oug-28-2013|art-7^1|lege-46-2008|art-42/alin-1/lit-a',
  'F-001064': 'repealed_act|oug-41-2015|art-xii|lege-416-2001|art-28^1/alin-1/lit-a',
  'F-001081': 'repealed_act|oug-41-2015|art-xiv|oug-70-2011|art-19/alin-2',
  'F-001161': 'internal_repealed_unit|oug-80-2018|art-13|oug-80-2018|art-11/alin-5',
  'F-001335': 'repealed_unit|og-124-1998|art-14|lege-213-1998|art-10',
  'F-001346': 'missing_unit|og-2-2001|art-34|cod-de-procedura-civila-2010|art-236^1',
  'F-001458': 'repealed_act|hg-1559-2004|art-33|hg-92-2003|',
  'F-001516': 'repealed_act|hg-1102-2014|art-3|hg-494-2006|',
  'F-001556': 'missing_unit|hg-316-2021|art-4|oug-60-2022|art-6/alin-6/lit-a',
  'PM-0001': 'bill_introduces_broken_ref|guv-mec-20261030-fc367a|lege-141-2025|art-165/lit-b,art-165/lit-e',
  'PM-0002': 'bill_introduces_broken_ref|guv-mf-20261215-286cf2|lege-282-2023|art-v',
};
