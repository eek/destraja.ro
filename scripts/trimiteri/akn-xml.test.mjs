import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { buildActIndex } from './resolver.mjs';
import { loadBillMetadata } from './lint-bills.mjs';
import {
  actToAknXml,
  billToAknXml,
  validateAknXml,
  extractSanctionsFromText,
  extractCriminalPenaltiesFromText,
  extractDeadlinesFromText,
  extractMandatesFromText,
  AKN_NS,
} from './akn-xml.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
import { TEST_ACTE_DIR as ACTE_DIR, TEST_DATA_DIR } from './paths.mjs';

describe('Akoma Ntoso 3.0 XML generator & validator', () => {
  it('generates strictly valid AKN 3.0 XML for Codul fiscal, OG 2/2001 and Legea 265/2022', () => {
    const store = openStore(ACTE_DIR);
    try {
      const actIndex = buildActIndex(store.meta);
      for (const slug of ['og-2-2001', 'lege-265-2022', 'cod-muncii-2003']) {
        const res = actToAknXml(store, actIndex, slug);
        const val = validateAknXml(res.xml);
        assert.equal(val.valid, true, `${slug} validation errors: ${val.errors.join('; ')}`);
        assert.ok(res.xml.includes(`xmlns="${AKN_NS}"`));
        if (slug !== 'cod-muncii-2003') assert.ok(val.articleCount > 20, `${slug} should have >20 articles`);
        assert.ok(val.refCount > 0, `${slug} should have inline <ref> tags`);
      }
      // Verificăm explicit marcajul status="repealed" pe art. 27 din Codul fiscal și sancțiunile din Codul muncii
      const cf = actToAknXml(store, actIndex, 'cod-fiscal-2015', { includeRefs: false });
      assert.equal(validateAknXml(cf.xml).valid, true);
      assert.ok(cf.xml.includes('<article eId="art_27" status="repealed">'));
      assert.ok(cf.xml.includes('<article eId="art_7"'), 'art. 7 e recuperat din textul art. 6');
    } finally {
      store.close();
    }
  });

  it('generates valid AKN 3.0 <bill> XML with <activeModifications> for pending bills', () => {
    const store = openStore(ACTE_DIR);
    try {
      const actIndex = buildActIndex(store.meta);
      const billMeta = loadBillMetadata(TEST_DATA_DIR);
      const res = billToAknXml('plx-637-2026', { actIndex, billMeta, dataDir: TEST_DATA_DIR });
      const val = validateAknXml(res.xml);
      assert.equal(val.valid, true, `plx-637-2026 validation errors: ${val.errors.join('; ')}`);
      assert.ok(res.xml.includes('<activeModifications>'));
      assert.ok(res.xml.includes('<textualMod '));
      assert.ok(res.xml.includes('type="insertion"'));
      assert.ok(res.xml.includes('/akn/ro/act/lege/2010/134#art_782__para_1-1'));
    } finally {
      store.close();
    }
  });

  it('rejects malformed XML, duplicate eIds, and missing FRBR elements in validateAknXml', () => {
    assert.equal(validateAknXml('<broken>').valid, false);
    const dupXml =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<akomaNtoso xmlns="${AKN_NS}"><act name="lege"><meta><identification source="#s">` +
      `<FRBRWork><FRBRthis value="/akn/ro/act/lege/2020/1/!main"/></FRBRWork>` +
      `<FRBRExpression><FRBRthis value="/akn/ro/act/lege/2020/1/ron@2020-01-01/!main"/></FRBRExpression>` +
      `<FRBRManifestation><FRBRthis value="/akn/ro/act/lege/2020/1/ron@2020-01-01/!main.xml"/></FRBRManifestation>` +
      `</identification></meta><body eId="body"><article eId="art_1"><num>1</num><content><p>A</p></content></article>` +
      `<article eId="art_1"><num>1</num><content><p>B</p></content></article></body></act></akomaNtoso>`;
    const res = validateAknXml(dupXml);
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('Duplicate eId')));
  });

  it('extracts contravention fine ranges and procedural deadlines cleanly', () => {
    const s = extractSanctionsFromText(
      'încălcarea obligației prevăzute la art. 164 alin. (2) cu amendă de la 5.000 lei la 10.000 lei.',
      'art_260__para_1__point_v',
    );
    assert.equal(s.length, 1);
    assert.equal(s[0].minLei, 5000);
    assert.equal(s[0].maxLei, 10000);
    assert.equal(s[0].obligationRef, 'art-164/alin-2');

    const d = extractDeadlinesFromText('Contravenientul poate achita în termen de cel mult 15 zile de la data comunicării.', 'art_28__para_1');
    assert.equal(d.length, 1);
    assert.equal(d[0].amount, 15);
    assert.equal(d[0].unit, 'zile');
  });

  it('extracts criminal penalties in canonical months and delegated-legislation mandates', () => {
    const c1 = extractCriminalPenaltiesFromText(
      'Fapta se pedepsește cu închisoare de la 6 luni la 3 ani sau cu amendă.',
      'art_4__para_1',
    );
    assert.equal(c1.length, 1);
    assert.equal(c1[0].minMonths, 6);
    assert.equal(c1[0].maxMonths, 36);
    assert.equal(c1[0].hasFineAlternative, true);

    const c2 = extractCriminalPenaltiesFromText(
      'Se pedepsește cu închisoarea de la unu la 5 ani și interzicerea unor drepturi.',
      'art_8',
    );
    assert.equal(c2.length, 1);
    assert.equal(c2[0].minMonths, 12);
    assert.equal(c2[0].maxMonths, 60);
    assert.equal(c2[0].hasFineAlternative, false);

    const m = extractMandatesFromText(
      'În termen de 60 de zile de la intrarea în vigoare a prezentei legi, Guvernul aprobă normele metodologice prin hotărâre.',
      'art_ii',
    );
    assert.equal(m.length, 1);
    assert.equal(m[0].days, 60);
    assert.equal(m[0].authority, 'guvern');
    assert.equal(m[0].instrument, 'norme_metodologice');
  });
});
