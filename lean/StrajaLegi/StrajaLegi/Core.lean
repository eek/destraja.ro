/-!
# StrajaLegi.Core

Nucleul algebric de tipuri și invarianți de integritate legislativă pentru corpusul juridic
românesc formalizat prin OASIS Akoma Ntoso 3.0 (`destraja.ro/trimiteri`).

Toate predicatele structurale sunt decidabile (`Bool` + echivalențe logice) și toate teoremele
generale sunt demonstrate fără `sorry` și fără axiome externe.
-/

namespace StrajaLegi

/-- Dată calendaristică ISO-8601 (`YYYY-MM-DD`) comparabilă lexicografic/numeric. -/
structure IsoDate where
  year : Nat
  month : Nat
  day : Nat
  deriving DecidableEq, Repr

/-- Cheie ordinală monotonă `YYYYMMDD` pentru compararea exactă a datelor ISO. -/
def IsoDate.toKey (d : IsoDate) : Nat :=
  d.year * 10000 + d.month * 100 + d.day

def IsoDate.lt (a b : IsoDate) : Bool := a.toKey < b.toKey
def IsoDate.le (a b : IsoDate) : Bool := a.toKey ≤ b.toKey

/-- Starea unui act normativ în graful legislativ. -/
inductive ActStatus where
  | inVigoare
  | abrogat
  | necunoscut
  deriving DecidableEq, Repr

/-- Starea unei unități structurale (articol, alineat, literă, punct) într-un document Akoma Ntoso 3.0. -/
inductive UnitStatus where
  | active
  | repealed
  | missing
  deriving DecidableEq, Repr

/-- Operația unui `<textualMod type="...">` dintr-un `<bill>` OASIS Akoma Ntoso 3.0. -/
inductive ModOp where
  | substitution
  | insertion
  | repeal
  deriving DecidableEq, Repr

/-- Identitate de act normativ (FRBRWork). -/
structure AknWork where
  slug : String
  workUri : String
  status : ActStatus
  enactedOn : IsoDate
  repealedOn : Option IsoDate := none
  deriving DecidableEq, Repr

/-- Nod structural dintr-un document Akoma Ntoso 3.0 (`<article>`, `<paragraph>`, `<point>`, `<item>`). -/
structure AknUnit where
  workUri : String
  eId : String
  status : UnitStatus
  repealedOn : Option IsoDate := none
  deriving DecidableEq, Repr

/-- Trimitere normativă rezolvată (`<ref href="...">`). -/
structure AknRefEdge where
  id : String
  srcWork : String
  srcEid : String
  srcInsertedOn : IsoDate
  dstWork : String
  dstEid : Option String
  deriving DecidableEq, Repr

/-- Modificare propusă de un proiect de lege activ (`<activeModifications><textualMod>`). -/
structure BillPatch where
  billSlug : String
  billId : String
  sourceEid : String
  op : ModOp
  dstWork : String
  dstEid : String
  deriving DecidableEq, Repr

/-- Regulă contravențională extrasă din `<sl:sanction>` (interval legal de amendă în lei). -/
structure SanctionRule where
  workUri : String
  unitEid : String
  minLei : Nat
  maxLei : Nat
  obligationRef : Option String := none
  deriving DecidableEq, Repr

/-- Pedeapsă penală privativă de libertate extrasă din `<sl:criminalPenalty>` (în luni canonice). -/
structure CriminalPenaltyRule where
  slug : String
  unitEid : String
  minMonths : Nat
  maxMonths : Nat
  fineAlternative : Bool := false
  deriving DecidableEq, Repr

/-- Intervalul penal este valid dacă minimul în luni este strict pozitiv și cel mult egal cu maximul. -/
def criminalRangeValid (c : CriminalPenaltyRule) : Bool :=
  decide (0 < c.minMonths ∧ c.minMonths ≤ c.maxMonths)

/-- Caută starea unui act într-o listă de lucrări Akoma Ntoso. -/
def lookupWork (works : List AknWork) (uri : String) : Option AknWork :=
  works.find? (fun w => w.workUri == uri)

/-- Caută o unitate după `(workUri, eId)` în corpusul Akoma Ntoso. -/
def lookupUnit (units : List AknUnit) (workUri eId : String) : Option AknUnit :=
  units.find? (fun u => u.workUri == workUri && u.eId == eId)

/-- O trimitere este ruptă dacă actul țintă este abrogat sau unitatea țintă este abrogată/inexistentă. -/
def isBrokenRef (works : List AknWork) (units : List AknUnit) (e : AknRefEdge) : Bool :=
  match lookupWork works e.dstWork with
  | some w =>
      if w.status == ActStatus.abrogat then true
      else
        match e.dstEid with
        | none => false
        | some eid =>
            match lookupUnit units e.dstWork eid with
            | some u => u.status != UnitStatus.active
            | none => true
  | none => false

/-- O trimitere a fost introdusă/adoptată DUPĂ abrogarea actului țintă (`srcInsertedOn > repealedOn`). -/
def isEnactedAfterRepeal (works : List AknWork) (e : AknRefEdge) : Bool :=
  match lookupWork works e.dstWork with
  | some w =>
      match w.repealedOn with
      | some repDate => w.status == ActStatus.abrogat && IsoDate.lt repDate e.srcInsertedOn
      | none => false
  | none => false

/-- Auto-referință directă (ciclu de lungime 1): aceeași lucrare și același `eId`. -/
def isSelfReference (e : AknRefEdge) : Bool :=
  e.dstEid == some e.srcEid && e.srcWork == e.dstWork

/-- Două proiecte DISTINCTE inserează simultan EXACT același `eId` în aceeași lege. -/
def isConcurrentInsertCollision (p1 p2 : BillPatch) : Bool :=
  p1.billSlug != p2.billSlug &&
  p1.op == ModOp.insertion &&
  p2.op == ModOp.insertion &&
  p1.dstWork == p2.dstWork &&
  p1.dstEid == p2.dstEid

/-- Două proiecte DISTINCTE sunt în conflict abrogare vs. modificare pe aceeași unitate. -/
def isConcurrentRepealVsModify (p1 p2 : BillPatch) : Bool :=
  p1.billSlug != p2.billSlug &&
  p1.dstWork == p2.dstWork &&
  p1.dstEid == p2.dstEid &&
  ((p1.op == ModOp.repeal && p2.op == ModOp.substitution) ||
   (p1.op == ModOp.substitution && p2.op == ModOp.repeal))

/-- Un interval contravențional este valid dacă minimul este strict pozitiv și cel mult egal cu maximul. -/
def sanctionRangeValid (s : SanctionRule) : Bool :=
  decide (0 < s.minLei ∧ s.minLei ≤ s.maxLei)

/-- Jumătate din minimul legal al amenzii (OG nr. 2/2001 art. 28 alin. (1)). -/
def halfMinFine (s : SanctionRule) : Nat :=
  s.minLei / 2

/-! ### Teoreme structurale generale (valabile universal, pentru orice date legislative) -/

/-- Relația de coliziune la inserare între proiecte este simetrică. -/
theorem concurrent_insert_collision_symm (p1 p2 : BillPatch) :
    isConcurrentInsertCollision p1 p2 = true → isConcurrentInsertCollision p2 p1 = true := by
  unfold isConcurrentInsertCollision
  intro h
  simp only [Bool.and_eq_true, bne_iff_ne, beq_iff_eq] at h ⊢
  rcases h with ⟨⟨⟨⟨hne, hop1⟩, hop2⟩, hwork⟩, heid⟩
  exact ⟨⟨⟨⟨hne.symm, hop2⟩, hop1⟩, hwork.symm⟩, heid.symm⟩

/-- Conflictul abrogare vs. modificare între două proiecte este simetric. -/
theorem concurrent_repeal_vs_modify_symm (p1 p2 : BillPatch) :
    isConcurrentRepealVsModify p1 p2 = true → isConcurrentRepealVsModify p2 p1 = true := by
  unfold isConcurrentRepealVsModify
  intro h
  simp only [Bool.and_eq_true, Bool.or_eq_true, bne_iff_ne, beq_iff_eq] at h ⊢
  rcases h with ⟨⟨⟨hne, hwork⟩, heid⟩, hor⟩
  refine ⟨⟨⟨hne.symm, hwork.symm⟩, heid.symm⟩, ?_⟩
  rcases hor with ⟨h1, h2⟩ | ⟨h1, h2⟩
  · exact Or.inr ⟨h2, h1⟩
  · exact Or.inl ⟨h2, h1⟩

/-- Un proiect nu poate intra niciodată în coliziune de inserare cu el însuși. -/
theorem no_self_insert_collision (p : BillPatch) :
    isConcurrentInsertCollision p p = false := by
  unfold isConcurrentInsertCollision
  simp

/-- Un graf fără auto-referințe exclude orice muchie cu `isSelfReference e = true`. -/
theorem self_reference_violates_irreflexivity (edges : List AknRefEdge) (e : AknRefEdge)
    (hmem : e ∈ edges) (hself : isSelfReference e = true) :
    ¬ (∀ x ∈ edges, isSelfReference x = false) := by
  intro hall
  have hfalse := hall e hmem
  rw [hself] at hfalse
  exact Bool.noConfusion hfalse

/-- Jumătatea minimului legal (OG 2/2001 art. 28) nu depășește niciodată minimul amenzii. -/
theorem half_min_fine_le_min (s : SanctionRule) :
    halfMinFine s ≤ s.minLei := by
  unfold halfMinFine
  exact Nat.div_le_self s.minLei 2

/-- Pentru orice regulă contravențională validă, jumătatea minimului nu depășește maximul legal. -/
theorem half_min_fine_le_max (s : SanctionRule) (h : sanctionRangeValid s = true) :
    halfMinFine s ≤ s.maxLei := by
  unfold sanctionRangeValid at h
  have hvalid : 0 < s.minLei ∧ s.minLei ≤ s.maxLei := of_decide_eq_true h
  exact Nat.le_trans (half_min_fine_le_min s) hvalid.2

/-- Ordonarea datelor ISO este tranzitivă. -/
theorem iso_date_lt_trans (a b c : IsoDate)
    (hab : IsoDate.lt a b = true) (hbc : IsoDate.lt b c = true) :
    IsoDate.lt a c = true := by
  unfold IsoDate.lt at hab hbc ⊢
  simp only [decide_eq_true_eq] at hab hbc ⊢
  exact Nat.lt_trans hab hbc

/-- Pentru orice pedeapsă penală validă, minimul este strict pozitiv și nu depășește maximul. -/
theorem criminal_range_valid_bounds (c : CriminalPenaltyRule) (h : criminalRangeValid c = true) :
    0 < c.minMonths ∧ c.minMonths ≤ c.maxMonths := by
  unfold criminalRangeValid at h
  exact of_decide_eq_true h

end StrajaLegi
