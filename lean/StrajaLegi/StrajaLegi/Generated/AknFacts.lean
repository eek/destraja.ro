import StrajaLegi.Core

/-!
# StrajaLegi.Generated.AknFacts

Fișier generat determinist de `scripts/trimiteri/gen-lean.mjs` din documentele
OASIS Akoma Ntoso 3.0 XML (`.cache/trimiteri/akn/acts/*.akn.xml` și `.cache/trimiteri/akn/bills/*.akn.xml`)
și din constatările verificate manual pe Monitorul Oficial / PDF-urile oficiale ale Parlamentului.

Toate teoremele de mai jos sunt verificate automat de kernelul Lean 4 (0 `sorry`).
-/

namespace StrajaLegi.Generated

open StrajaLegi

/-! ### 1. Acte normative (FRBRWork) extrase din corpusul Akoma Ntoso 3.0 (`gen-40`) -/

def verifiedWorks : List AknWork := [
  { slug := "cod-fiscal-2015", workUri := "/akn/ro/act/lege/2015/227", status := ActStatus.inVigoare, enactedOn := { year := 2015, month := 9, day := 8 } },
  { slug := "cod-muncii-2003", workUri := "/akn/ro/act/lege/2003/53", status := ActStatus.inVigoare, enactedOn := { year := 2003, month := 2, day := 5 } },
  { slug := "cod-de-procedura-civila-2010", workUri := "/akn/ro/act/lege/2010/134", status := ActStatus.inVigoare, enactedOn := { year := 2010, month := 7, day := 1 } },
  { slug := "cod-amenajarii-2026", workUri := "/akn/ro/act/lege/2026/169", status := ActStatus.inVigoare, enactedOn := { year := 2026, month := 8, day := 5 } },
  { slug := "og-2-2001", workUri := "/akn/ro/act/og/2001/2", status := ActStatus.inVigoare, enactedOn := { year := 2001, month := 7, day := 12 } },
  { slug := "lege-265-2022", workUri := "/akn/ro/act/lege/2022/265", status := ActStatus.inVigoare, enactedOn := { year := 2022, month := 7, day := 22 } },
  { slug := "oug-124-2021", workUri := "/akn/ro/act/oug/2021/124", status := ActStatus.inVigoare, enactedOn := { year := 2021, month := 12, day := 13 } },
  -- Acte abrogate verificate în relațiile confirmate din gen-40:
  { slug := "lege-277-2010", workUri := "/akn/ro/act/lege/2010/277", status := ActStatus.abrogat, enactedOn := { year := 2010, month := 12, day := 24 }, repealedOn := some { year := 2023, month := 3, day := 16 } },
  { slug := "lege-95-2016", workUri := "/akn/ro/act/lege/2016/95", status := ActStatus.abrogat, enactedOn := { year := 2016, month := 5, day := 12 }, repealedOn := some { year := 2024, month := 8, day := 29 } },
  { slug := "cod-silvic-2008", workUri := "/akn/ro/act/lege/2008/46", status := ActStatus.abrogat, enactedOn := { year := 2008, month := 3, day := 19 }, repealedOn := some { year := 2025, month := 1, day := 9 } }
]

/-! ### 2. Unități structurale verificate direct în XML-urile Akoma Ntoso 3.0 -/

def codFiscalArt27 : AknUnit := {
  workUri := "/akn/ro/act/lege/2015/227",
  eId := "art_27",
  status := UnitStatus.repealed,
  repealedOn := some { year := 2018, month := 1, day := 1 }
}

def cpcArt236_1 : AknUnit := {
  workUri := "/akn/ro/act/lege/2010/134",
  eId := "art_236-1",
  status := UnitStatus.missing
}

def verifiedUnits : List AknUnit := [
  codFiscalArt27,
  cpcArt236_1,
  { workUri := "/akn/ro/act/lege/2015/227", eId := "art_68__para_5__point_n", status := UnitStatus.active },
  { workUri := "/akn/ro/act/lege/2015/227", eId := "art_291__para_1", status := UnitStatus.active },
  { workUri := "/akn/ro/act/lege/2015/227", eId := "art_291__para_2", status := UnitStatus.active },
  { workUri := "/akn/ro/act/og/2001/2", eId := "art_34__para_1", status := UnitStatus.active }
]

/-! ### 3. Trimiteri rupte și auto-referințe verificate manual pe MO / gen-40 -/

/-- F-000001: Codul muncii art. 118^1 (introdus prin Legea 241/2023 la 24.07.2023) citează Legea 277/2010 (abrogată efectiv la 16.03.2023). -/
def refCodMunciiArt118_1 : AknRefEdge := {
  id := "F-000001",
  srcWork := "/akn/ro/act/lege/2003/53",
  srcEid := "art_118-1",
  srcInsertedOn := { year := 2023, month := 7, day := 24 },
  dstWork := "/akn/ro/act/lege/2010/277",
  dstEid := some "art_3"
}

/-- F-000065: Codul amenajării (Legea 169/2026, adoptată la 05.08.2026) art. 197 citează Legea 95/2016 (abrogată la 29.08.2024 prin OUG 103/2024). -/
def refCodAmenajariiArt197 : AknRefEdge := {
  id := "F-000065",
  srcWork := "/akn/ro/act/lege/2026/169",
  srcEid := "art_197",
  srcInsertedOn := { year := 2026, month := 8, day := 5 },
  dstWork := "/akn/ro/act/lege/2016/95",
  dstEid := none
}

/-- Auto-referință verificată în MO nr. 750/2022: Legea nr. 265/2022 art. 90 se citează pe sine („prevăzute la art. 90”). -/
def refLegea265Art90Self : AknRefEdge := {
  id := "CYC-0001",
  srcWork := "/akn/ro/act/lege/2022/265",
  srcEid := "art_90",
  srcInsertedOn := { year := 2022, month := 7, day := 26 },
  dstWork := "/akn/ro/act/lege/2022/265",
  dstEid := some "art_90"
}

/-- Auto-referință verificată în MO nr. 1178/2021: OUG nr. 124/2021 art. 31 alin. (12) se citează pe sine („Prevederile alin. (12) nu aduc atingere...”). -/
def refOug124Art31Para12Self : AknRefEdge := {
  id := "CYC-0002",
  srcWork := "/akn/ro/act/oug/2021/124",
  srcEid := "art_31__para_12",
  srcInsertedOn := { year := 2021, month := 12, day := 14 },
  dstWork := "/akn/ro/act/oug/2021/124",
  dstEid := some "art_31__para_12"
}

/-! ### 4. Patch-uri legislative (`<textualMod>`) extrase direct din XML-urile AKN ale proiectelor active -/

def patchPlx637CpcArt782 : BillPatch := {
  billSlug := "plx-637-2026",
  billId := "Pl-x 637/2026",
  sourceEid := "art_i__item_9",
  op := ModOp.insertion,
  dstWork := "/akn/ro/act/lege/2010/134",
  dstEid := "art_782__para_1-1"
}

def patchPlx638CpcArt782 : BillPatch := {
  billSlug := "plx-638-2026",
  billId := "Pl-x 638/2026",
  sourceEid := "art_i__item_5",
  op := ModOp.insertion,
  dstWork := "/akn/ro/act/lege/2010/134",
  dstEid := "art_782__para_1-1"
}

def patchPlx111CodMunciiArt260 : BillPatch := {
  billSlug := "plx-111-2026",
  billId := "Pl-x 111/2026",
  sourceEid := "art_unic__item_2",
  op := ModOp.insertion,
  dstWork := "/akn/ro/act/lege/2003/53",
  dstEid := "art_260__para_1__point_v"
}

def patchPlx82CodMunciiArt260 : BillPatch := {
  billSlug := "plx-82-2026",
  billId := "PL-x 82/2026",
  sourceEid := "art_i__item_12",
  op := ModOp.insertion,
  dstWork := "/akn/ro/act/lege/2003/53",
  dstEid := "art_260__para_1__point_v"
}

def patchB636CodFiscalArt168 : BillPatch := {
  billSlug := "b636-2026",
  billId := "B636/2026",
  sourceEid := "art_unic__item_3",
  op := ModOp.repeal,
  dstWork := "/akn/ro/act/lege/2015/227",
  dstEid := "art_168__para_6-1"
}

def patchPlx352CodFiscalArt168 : BillPatch := {
  billSlug := "plx-352-2023",
  billId := "PL-x 352/2023",
  sourceEid := "art_unic__item_3",
  op := ModOp.substitution,
  dstWork := "/akn/ro/act/lege/2015/227",
  dstEid := "art_168__para_6-1"
}

def patchB544Lege143Art20 : BillPatch := {
  billSlug := "b544-2026",
  billId := "B544/2026",
  sourceEid := "art_i__item_14",
  op := ModOp.repeal,
  dstWork := "/akn/ro/act/lege/2000/143",
  dstEid := "art_20"
}

def patchPlx353Lege143Art20 : BillPatch := {
  billSlug := "plx-353-2026",
  billId := "Pl-x 353/2026",
  sourceEid := "art_unic__item_18",
  op := ModOp.substitution,
  dstWork := "/akn/ro/act/lege/2000/143",
  dstEid := "art_20"
}

/-! ### 5. Sancțiuni contravenționale extrase direct din `cod-muncii-2003.akn.xml` (23 intervale de amendă) -/

def codMunciiSanctions : List SanctionRule := [
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_a", minLei := 3000, maxLei := 5000, obligationRef := none },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_a-1", minLei := 3000, maxLei := 5000, obligationRef := some "art_278__para_3" },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_b", minLei := 300, maxLei := 1000, obligationRef := some "art_34__para_5" },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_c", minLei := 1500, maxLei := 3000, obligationRef := none },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_d", minLei := 2000, maxLei := 5000, obligationRef := none },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_e-3", minLei := 10000, maxLei := 15000, obligationRef := none },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_e-5", minLei := 8000, maxLei := 10000, obligationRef := none },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_f", minLei := 500, maxLei := 1000, obligationRef := none },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_g", minLei := 5000, maxLei := 10000, obligationRef := some "art_142" },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_h", minLei := 5000, maxLei := 20000, obligationRef := some "art_140" },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_i", minLei := 1500, maxLei := 3000, obligationRef := none },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_j", minLei := 1500, maxLei := 3000, obligationRef := none },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_k", minLei := 1500, maxLei := 5000, obligationRef := some "art_53__para_1" },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_l", minLei := 1500, maxLei := 3000, obligationRef := none },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_m", minLei := 1500, maxLei := 3000, obligationRef := some "art_119" },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_n", minLei := 1500, maxLei := 3000, obligationRef := none },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_o", minLei := 5000, maxLei := 10000, obligationRef := some "art_102" },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_p", minLei := 1500, maxLei := 2000, obligationRef := some "art_16__para_3" },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_r", minLei := 4000, maxLei := 8000, obligationRef := some "art_59__point_c" },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_s", minLei := 5000, maxLei := 10000, obligationRef := some "art_166__para_1" },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_s-1", minLei := 300, maxLei := 1000, obligationRef := some "art_34__para_6-1" },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_t", minLei := 4000, maxLei := 8000, obligationRef := some "art_152-1" },
  { workUri := "/akn/ro/act/lege/2003/53", unitEid := "art_260__para_1__point_u", minLei := 4000, maxLei := 8000, obligationRef := some "art_153-2" }
]

/-! ### 6. Teoreme demonstrate în kernelul Lean 4 pe datele Akoma Ntoso 3.0 -/

theorem cod_muncii_art118_1_is_broken :
    isBrokenRef verifiedWorks verifiedUnits refCodMunciiArt118_1 = true := by
  decide

theorem cod_muncii_art118_1_enacted_after_repeal :
    isEnactedAfterRepeal verifiedWorks refCodMunciiArt118_1 = true := by
  decide

theorem cod_amenajarii_art197_is_broken :
    isBrokenRef verifiedWorks verifiedUnits refCodAmenajariiArt197 = true := by
  decide

theorem cod_amenajarii_art197_enacted_after_repeal :
    isEnactedAfterRepeal verifiedWorks refCodAmenajariiArt197 = true := by
  decide

theorem lege_265_2022_art90_self_reference :
    isSelfReference refLegea265Art90Self = true := by
  decide

theorem oug_124_2021_art31_para12_self_reference :
    isSelfReference refOug124Art31Para12Self = true := by
  decide

/-- BC-0001: PL-x 637/2026 și PL-x 638/2026 (ambele pe ordinea de zi) intră în coliziune de inserare pe CPC art. 782 alin. (1^1). -/
theorem plx_637_vs_638_cpc_art782_insert_collision :
    isConcurrentInsertCollision patchPlx637CpcArt782 patchPlx638CpcArt782 = true := by
  decide

/-- BC-0002: PL-x 111/2026 și PL-x 82/2026 (forma Senat) intră în coliziune de inserare pe Codul muncii art. 260 alin. (1) lit. v). -/
theorem plx_111_vs_82_cod_muncii_art260_insert_collision :
    isConcurrentInsertCollision patchPlx111CodMunciiArt260 patchPlx82CodMunciiArt260 = true := by
  decide

/-- BC-0019: B636/2026 abrogă, iar PL-x 352/2023 modifică Codul fiscal art. 168 alin. (6^1). -/
theorem b636_vs_plx352_cod_fiscal_art168_conflict :
    isConcurrentRepealVsModify patchB636CodFiscalArt168 patchPlx352CodFiscalArt168 = true := by
  decide

/-- BC-0020: B544/2026 abrogă, iar PL-x 353/2026 modifică Legea nr. 143/2000 art. 20. -/
theorem b544_vs_plx353_lege143_art20_conflict :
    isConcurrentRepealVsModify patchB544Lege143Art20 patchPlx353Lege143Art20 = true := by
  decide

/-- Toate cele 23 intervale de amendă extrase din Codul muncii (cod-muncii-2003.akn.xml) satisfac `0 < minLei ≤ maxLei`. -/
theorem cod_muncii_all_sanctions_valid :
    codMunciiSanctions.all sanctionRangeValid = true := by
  decide

end StrajaLegi.Generated
