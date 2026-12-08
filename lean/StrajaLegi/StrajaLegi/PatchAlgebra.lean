import StrajaLegi.Core

/-!
# StrajaLegi.PatchAlgebra

Semantică operațională executabilă a modificărilor legislative (OASIS Akoma Ntoso 3.0 `<textualMod>`)
și metateoreme universale de **necomutativitate** (dependență de ordinea promulgării), **comutativitate
pe ținte disjuncte**, **propagare tranzitivă a abrogărilor** și **executabilitate a sancțiunilor**.

Demonstrează matematic de ce coliziunile concurente din Parlament nu sunt simple „erori estetice”:
dacă două proiecte modifică/inserează texte diferite pe aceeași unitate sau unul abrogă ceea ce
celălalt modifică, legea finală rezultată depinde strict de ordinea în care Președintele promulgă
cele două legi (`applyPatch p1 (applyPatch p2 s) ≠ applyPatch p2 (applyPatch p1 s)`).
-/

namespace StrajaLegi.PatchAlgebra

open StrajaLegi

/-- Versiunea executabilă a unei unități structurale într-o stare de cod/lege. -/
inductive UnitVersion where
  | active (textHash : Nat)
  | repealed
  deriving DecidableEq, Repr

/-- Starea integrală a corpusului legislativ: asociază fiecărei adrese `(workUri, eId)` versiunea curentă (sau `none`). -/
abbrev StatuteState := String → String → Option UnitVersion

/-- Aplică o modificare legislativă (`BillPatch` cu hash-ul de text `textHash`) asupra stării corpusului.
    - `insertion` / `substitution`: scrie `.active textHash` la adresa țintă `(dstWork, dstEid)`.
    - `repeal`: marchează adresa țintă drept `.repealed`. -/
def applyPatch (p : BillPatch) (textHash : Nat) (s : StatuteState) : StatuteState :=
  fun w e =>
    if w == p.dstWork && e == p.dstEid then
      match p.op with
      | ModOp.repeal => some UnitVersion.repealed
      | ModOp.insertion => some (UnitVersion.active textHash)
      | ModOp.substitution => some (UnitVersion.active textHash)
    else
      s w e

/-- Aplicarea unui patch pe adresa sa țintă produce exact efectul operației sale. -/
theorem applyPatch_at_target (p : BillPatch) (h : Nat) (s : StatuteState) :
    applyPatch p h s p.dstWork p.dstEid =
      match p.op with
      | ModOp.repeal => some UnitVersion.repealed
      | ModOp.insertion => some (UnitVersion.active h)
      | ModOp.substitution => some (UnitVersion.active h) := by
  unfold applyPatch
  simp

/-- Aplicarea unui patch nu modifică nicio altă adresă `(w, e) ≠ (p.dstWork, p.dstEid)`. -/
theorem applyPatch_other (p : BillPatch) (h : Nat) (s : StatuteState) (w e : String)
    (hne : w ≠ p.dstWork ∨ e ≠ p.dstEid) :
    applyPatch p h s w e = s w e := by
  unfold applyPatch
  have hcond : (w == p.dstWork && e == p.dstEid) = false := by
    rcases hne with hw | he
    · simp [hw]
    · simp [he]
  simp [hcond]

/-! ### 1. Metateoreme de necomutativitate (dependență de ordinea promulgării) -/

/-- **Teorema necomutativității la coliziune de inserare**:
    Dacă două proiecte distincte inserează texte diferite (`h1 ≠ h2`) pe exact aceeași adresă AKN
    (`isConcurrentInsertCollision p1 p2 = true`), atunci ordinea promulgării schimbă inevitabil
    legea rezultată: `applyPatch p1 h1 (applyPatch p2 h2 s) ≠ applyPatch p2 h2 (applyPatch p1 h1 s)`. -/
theorem insert_collision_non_commutative
    (p1 p2 : BillPatch) (h1 h2 : Nat) (s : StatuteState)
    (hcol : isConcurrentInsertCollision p1 p2 = true)
    (hdiff : h1 ≠ h2) :
    applyPatch p1 h1 (applyPatch p2 h2 s) ≠ applyPatch p2 h2 (applyPatch p1 h1 s) := by
  unfold isConcurrentInsertCollision at hcol
  simp only [Bool.and_eq_true, bne_iff_ne, beq_iff_eq] at hcol
  rcases hcol with ⟨⟨⟨⟨_, hop1⟩, hop2⟩, hwork⟩, heid⟩
  intro heq
  have hval := congrArg (fun st => st p1.dstWork p1.dstEid) heq
  have hlhs : applyPatch p1 h1 (applyPatch p2 h2 s) p1.dstWork p1.dstEid = some (UnitVersion.active h1) := by
    rw [applyPatch_at_target, hop1]
  have hrhs : applyPatch p2 h2 (applyPatch p1 h1 s) p1.dstWork p1.dstEid = some (UnitVersion.active h2) := by
    rw [hwork, heid, applyPatch_at_target, hop2]
  rw [hlhs, hrhs] at hval
  injection hval with hinner
  injection hinner with hnum
  exact hdiff hnum

/-- **Teorema necomutativității la conflict abrogare vs. modificare**:
    Dacă un proiect abrogă și alt proiect modifică exact aceeași unitate (`isConcurrentRepealVsModify p1 p2 = true`),
    starea finală a unității este fie `.repealed` fie `.active` în funcție de ordinea promulgării —
    cele două ordini nu pot coincide niciodată (indiferent de textul modificării!). -/
theorem repeal_vs_modify_non_commutative
    (p1 p2 : BillPatch) (h1 h2 : Nat) (s : StatuteState)
    (hconf : isConcurrentRepealVsModify p1 p2 = true) :
    applyPatch p1 h1 (applyPatch p2 h2 s) ≠ applyPatch p2 h2 (applyPatch p1 h1 s) := by
  unfold isConcurrentRepealVsModify at hconf
  simp only [Bool.and_eq_true, Bool.or_eq_true, bne_iff_ne, beq_iff_eq] at hconf
  rcases hconf with ⟨⟨⟨_, hwork⟩, heid⟩, hor⟩
  intro heq
  have hval := congrArg (fun st => st p1.dstWork p1.dstEid) heq
  rcases hor with ⟨hop1, hop2⟩ | ⟨hop1, hop2⟩
  · have hlhs : applyPatch p1 h1 (applyPatch p2 h2 s) p1.dstWork p1.dstEid = some UnitVersion.repealed := by
      rw [applyPatch_at_target, hop1]
    have hrhs : applyPatch p2 h2 (applyPatch p1 h1 s) p1.dstWork p1.dstEid = some (UnitVersion.active h2) := by
      rw [hwork, heid, applyPatch_at_target, hop2]
    rw [hlhs, hrhs] at hval
    cases hval
  · have hlhs : applyPatch p1 h1 (applyPatch p2 h2 s) p1.dstWork p1.dstEid = some (UnitVersion.active h1) := by
      rw [applyPatch_at_target, hop1]
    have hrhs : applyPatch p2 h2 (applyPatch p1 h1 s) p1.dstWork p1.dstEid = some UnitVersion.repealed := by
      rw [hwork, heid, applyPatch_at_target, hop2]
    rw [hlhs, hrhs] at hval
    cases hval

/-- Două proiecte distincte care rescriu aceeași unitate cu texte divergente (`h1 ≠ h2`) nu comută niciodată. -/
theorem divergent_substitution_non_commutative
    (p1 p2 : BillPatch) (h1 h2 : Nat) (s : StatuteState)
    (hop1 : p1.op = ModOp.substitution)
    (hop2 : p2.op = ModOp.substitution)
    (hwork : p1.dstWork = p2.dstWork)
    (heid : p1.dstEid = p2.dstEid)
    (hdiff : h1 ≠ h2) :
    applyPatch p1 h1 (applyPatch p2 h2 s) ≠ applyPatch p2 h2 (applyPatch p1 h1 s) := by
  intro heq
  have hval := congrArg (fun st => st p1.dstWork p1.dstEid) heq
  have hlhs : applyPatch p1 h1 (applyPatch p2 h2 s) p1.dstWork p1.dstEid = some (UnitVersion.active h1) := by
    rw [applyPatch_at_target, hop1]
  have hrhs : applyPatch p2 h2 (applyPatch p1 h1 s) p1.dstWork p1.dstEid = some (UnitVersion.active h2) := by
    rw [hwork, heid, applyPatch_at_target, hop2]
  rw [hlhs, hrhs] at hval
  injection hval with hinner
  injection hinner with hnum
  exact hdiff hnum

/-- **Teorema inversă de siguranță (comutativitatea patch-urilor disjuncte)**:
    Dacă două proiecte vizează unități AKN distincte (`dstWork ≠ dstWork ∨ dstEid ≠ dstEid`),
    atunci aplicarea lor comută exact — ordinea promulgării nu alterează codul rezultat. -/
theorem disjoint_patches_commute
    (p1 p2 : BillPatch) (h1 h2 : Nat) (s : StatuteState)
    (hdisj : p1.dstWork ≠ p2.dstWork ∨ p1.dstEid ≠ p2.dstEid) :
    applyPatch p1 h1 (applyPatch p2 h2 s) = applyPatch p2 h2 (applyPatch p1 h1 s) := by
  funext w e
  by_cases h1hit : w = p1.dstWork ∧ e = p1.dstEid
  · rcases h1hit with ⟨rfl, rfl⟩
    have h2miss : p1.dstWork ≠ p2.dstWork ∨ p1.dstEid ≠ p2.dstEid := hdisj
    rw [applyPatch_at_target, applyPatch_other p2 h2 _ _ _ h2miss, applyPatch_at_target]
  · have h1miss : w ≠ p1.dstWork ∨ e ≠ p1.dstEid := by
      by_cases hw : w = p1.dstWork
      · right; intro he; exact h1hit ⟨hw, he⟩
      · left; exact hw
    rw [applyPatch_other p1 h1 _ _ _ h1miss]
    by_cases h2hit : w = p2.dstWork ∧ e = p2.dstEid
    · rcases h2hit with ⟨rfl, rfl⟩
      rw [applyPatch_at_target, applyPatch_at_target]
    · have h2miss : w ≠ p2.dstWork ∨ e ≠ p2.dstEid := by
        by_cases hw : w = p2.dstWork
        · right; intro he; exact h2hit ⟨hw, he⟩
        · left; exact hw
      rw [applyPatch_other p2 h2 _ _ _ h2miss, applyPatch_other p2 h2 _ _ _ h2miss,
          applyPatch_other p1 h1 _ _ _ h1miss]

/-! ### 2. Cascadă tranzitivă de dependență și abrogare (`A → B → C`) -/

/-- Relația inductivă de dependență normativă tranzitivă între acte (`workUri`) în graful de trimiteri. -/
inductive DependsOn (edges : List AknRefEdge) : String → String → Prop where
  | direct {e : AknRefEdge} : e ∈ edges → DependsOn edges e.srcWork e.dstWork
  | trans {a b c : String} : DependsOn edges a b → DependsOn edges b c → DependsOn edges a c

/-- Un act este contaminat de o abrogare în aval dacă depinde (direct sau tranzitiv) de un act abrogat. -/
def TaintedByRepeal (works : List AknWork) (edges : List AknRefEdge) (workUri : String) : Prop :=
  ∃ dead : AknWork, dead ∈ works ∧ dead.status = ActStatus.abrogat ∧ DependsOn edges workUri dead.workUri

/-- **Propagarea tranzitivă a abrogărilor**: dacă `A` citează `B` iar `B` este contaminat de o abrogare
    în aval (`C`), atunci `A` devine automat contaminat de aceeași abrogare. -/
theorem repeal_taint_propagates_backwards
    (works : List AknWork) (edges : List AknRefEdge) (e : AknRefEdge)
    (he : e ∈ edges)
    (htaint : TaintedByRepeal works edges e.dstWork) :
    TaintedByRepeal works edges e.srcWork := by
  rcases htaint with ⟨dead, hmem, hrep, hdep⟩
  exact ⟨dead, hmem, hrep, DependsOn.trans (DependsOn.direct he) hdep⟩

/-! ### 3. Executabilitatea juridică a sancțiunilor contravenționale (`nulla poena sine lege`) -/

/-- Unitatea de obligație citată de o sancțiune este activă (sau sancțiunea e autonomă fără trimitere). -/
def obligationUnitActive (units : List AknUnit) (s : SanctionRule) : Bool :=
  match s.obligationRef with
  | none => true
  | some eid =>
      match lookupUnit units s.workUri eid with
      | some u => u.status == UnitStatus.active
      | none => false

/-- O sancțiune contravențională este formal executabilă dacă are limite valide (`0 < min ≤ max`)
    ȘI obligația pe care o sancționează există în formă activă (neabrogată). -/
def sanctionEnforceable (units : List AknUnit) (s : SanctionRule) : Bool :=
  sanctionRangeValid s && obligationUnitActive units s

/-- **Soundness pentru executabilitatea sancțiunilor**: dacă o sancțiune este declarată executabilă
    și trimite la o obligație `eid`, atunci `eid` există în corpus și are obligatoriu `status = .active`. -/
theorem enforceable_sanction_has_active_obligation
    (units : List AknUnit) (s : SanctionRule) (eid : String)
    (henf : sanctionEnforceable units s = true)
    (href : s.obligationRef = some eid) :
    ∃ u : AknUnit, lookupUnit units s.workUri eid = some u ∧ u.status = UnitStatus.active := by
  unfold sanctionEnforceable obligationUnitActive at henf
  rw [href] at henf
  simp only [Bool.and_eq_true] at henf
  cases hlu : lookupUnit units s.workUri eid with
  | none =>
      rw [hlu] at henf
      exact Bool.noConfusion henf.2
  | some u =>
      rw [hlu] at henf
      exact ⟨u, rfl, beq_iff_eq.mp henf.2⟩

/-- **Inversul (contraexemplu de neexecutabilitate)**: dacă obligația citată de o sancțiune este
    abrogată (`UnitStatus.repealed`), sancțiunea este neexecutabilă indiferent cât de valide sunt limitele amenzii. -/
theorem repealed_obligation_renders_sanction_unenforceable
    (units : List AknUnit) (s : SanctionRule) (eid : String) (u : AknUnit)
    (href : s.obligationRef = some eid)
    (hlu : lookupUnit units s.workUri eid = some u)
    (hrep : u.status = UnitStatus.repealed) :
    sanctionEnforceable units s = false := by
  unfold sanctionEnforceable obligationUnitActive
  simp [href, hlu, hrep]

end StrajaLegi.PatchAlgebra
