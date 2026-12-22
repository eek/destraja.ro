import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { listsOwners, me, mmftss } from './guvern-surse.mjs';
import { deadline } from './guvern-termen.mjs';

// Bucăți neschimbate din paginile reale ale celor două ministere, din 22 decembrie 2026.
const html = (name) => fs.readFileSync(new URL(`./fixtures/guvern-surse/${name}.html`, import.meta.url), 'utf8');
const MM = 'https://mmuncii.gov.ro/proiect/';
const ME = 'https://energie.gov.ro/proiect/';
const labels = (p) => p.documente.map((d) => d.eticheta);

test('Muncii: lista, cu titlul întreg și data, și arhivele lunare', () => {
  const list = mmftss.list(html('mmftss-lista'));
  assert.deepEqual(mmftss.archives(html('mmftss-lista')).slice(2, 4), [
    { url: 'https://mmuncii.gov.ro/arhiva-transparenta-decizionala-10-2026/', luna: '2026-10' },
    { url: 'https://mmuncii.gov.ro/arhiva-transparenta-decizionala-9-2026/', luna: '2026-09' },
  ]);
  assert.equal(list.length, 5);
  assert.deepEqual(list[2], {
    href: 'https://mmuncii.gov.ro/hotarare-pentru-stabilirea-salariului-de-baza-minim-brut-pe-tara-garantat-in-plata/',
    titlu: 'HOTĂRÂRE pentru stabilirea salariului de bază minim brut pe ţară garantat în plată',
    publicat: '2026-12-18',
  });
});

test('Muncii, salariul minim: perioada ruptă în două etichete, documentele și adresa', () => {
  const p = mmftss.page(html('mmftss-salariu'), MM);
  assert.equal(deadline('2026-12-18', p.rule).termen, '2026-12-27');
  assert.match(p.rule.text, /^Propunerile, .* în perioada 18\.12\.2026 – 27\.12\.2026$/);
  assert.equal(p.email, 'dezbateri@mmuncii.gov.ro');
  assert.deepEqual(p.documente, [
    { eticheta: 'Hotărâre', url: 'https://mmuncii.gov.ro/wp-content/uploads/2026/12/HG-Sal-minim-2027.pdf' },
    { eticheta: 'Notă de fundamentare', url: 'https://mmuncii.gov.ro/wp-content/uploads/2026/12/NF-HG-salariul-minim-2027.pdf' },
  ]);
});

test('Muncii: „10 zile (18.12.2026 – 27.12.2026)” se închide pe 27, nu pe 28 decembrie', () => {
  const p = mmftss.page(html('mmftss-ocupatii'), MM);
  assert.equal(deadline('2026-12-18', p.rule).termen, '2026-12-27');
  assert.deepEqual(labels(p), ['Ordin', 'Anexa', 'Referat']);
});

test('Muncii: forma refăcută, adăugată sub cea veche, e prima; termenul rămâne cel scris', () => {
  const p = mmftss.page(html('mmftss-platforme'), MM);
  assert.deepEqual(labels(p), ['Ordonanță de urgență (formă refăcută)', 'Notă de fundamentare (formă refăcută)', 'Ordonanță de urgență', 'Notă de fundamentare']);
  assert.match(p.documente[0].url, /15-12\.pdf$/);
  assert.equal(p.rule.date, '2026-12-04');
});

test('Muncii, pensii: fără termen și fără adresă pe pagină, oricâte proiecte ar fi în coloana din dreapta', () => {
  const p = mmftss.page(html('mmftss-pensii'), MM);
  assert.equal(p.rule, null);
  assert.equal(p.email, null);
  assert.deepEqual(labels(p), ['Ordonanţă de urgenţă', 'Notă de fundamentare']);
  assert.equal(deadline('2026-12-14', p.rule).termenEstimat, true);
});

test('Energie: lista, fără invitația la masa rotundă', () => {
  const list = me.list(html('me-lista'));
  assert.equal(list.length, 9);
  assert.equal(list[0].publicat, '2026-12-16');
  assert.match(list[0].titlu, /^ORDONANȚĂ DE URGENȚĂ pentru modificarea și completarea Ordonanței de urgență a Guvernului nr\. 60\/2019/);
  assert.ok(!list.some((it) => /MASA ROTUND/.test(it.titlu)));
});

test('Energie: termenul din anunț, cu fraza oprită la dată, și eticheta documentului, nu „Vezi documentul”', () => {
  const p = me.page(html('me-cerna'), ME);
  assert.equal(p.rule.date, '2027-01-04');
  assert.match(p.rule.text, /^Persoanele interesate pot trimite .*, până la data de 04\.01\.2027 inclusiv$/);
  assert.equal(p.email, 'office.dge@energie.gov.ro');
  assert.deepEqual(labels(p), ['Proiectul de Hotărâre', 'Nota de fundamentare', 'Anexa 2']);
  assert.equal(p.documente[2].url, 'https://energie.gov.ro/wp-content/uploads/2026/12/Anexa_2_Cerna-Belareca__04.12.2026.docx');
});

test('Energie: fără anunț, nici termen, nici adresă', () => {
  const p = me.page(html('me-oug60'), ME);
  assert.deepEqual([p.rule, p.email], [null, null]);
  assert.deepEqual(labels(p), ['Proiect de ordonanta de urgenta', 'Nota de fundamentare']);
});

test('o pagină cu altă structură e o eroare, nu un proiect fără documente și termen', () => {
  assert.throws(() => mmftss.page('<html><body><p>Mentenanță</p></body></html>', MM), /structura știută/);
  assert.throws(() => me.page('<html><body><p>Mentenanță</p></body></html>', ME), /structura știută/);
});

test('lista proprietarilor expropriați nu se copiază; un act care doar vorbește despre proprietari, da', () => {
  // Capul de tabel din anexele proiectelor Energiei din 2 și 4 decembrie 2026 (Roșia de Jiu, Cerna – Belareca).
  assert.equal(listsOwners('UAT\nNumărul parcelei pe planul de situație\nNumele si prenumele proprietarului/deținătorului terenului\nNumăr topografic'), true);
  assert.equal(listsOwners('Numele și prenumele proprietarului/ detinator teren'), true);
  assert.equal(listsOwners('proprietarii imobilelor situate pe amplasamentul lucrării primesc o justă despăgubire'), false);
});
