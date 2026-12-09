import StrajaLegi.Core
import StrajaLegi.Generated.AknFacts

/-!
# StrajaLegi.TermeneSanctiuni

Formalizare semantică executabilă în Lean 4 a regimului general al contravențiilor
(**OG nr. 2/2001**, forma consolidată `gen-40`, `valid_from = 2026-03-27`) și a
invarianților de validitate ai sancțiunilor extrase din Akoma Ntoso 3.0 XML:

1. **`art. 13 alin. (1)`**: prescripția aplicării sancțiunii amenzii contravenționale = `6 luni`.
2. **`art. 14 alin. (1)`**: prescripția executării dacă procesul-verbal nu e comunicat în `2 luni`.
3. **`art. 28 alin. (1)`**: plata a jumătate din minimul legal al amenzii în termen de cel mult `15 zile`.
4. **`art. 31 alin. (1)`**: termenul de plângere contravențională = `15 zile`.
5. **`art. 34 alin. (1)`**: trimiterea defectuoasă la `art. 236^1` din Codul de procedură civilă
   (inexistent în Legea nr. 134/2010 — provenit din vechiul CPC 1865).
-/

namespace StrajaLegi.TermeneSanctiuni

open StrajaLegi
open StrajaLegi.Generated

def prescriptionSanctionMonths : Nat := 6   -- OG nr. 2/2001 art. 13 alin. (1)
def communicationLimitMonths : Nat := 2     -- OG nr. 2/2001 art. 14 alin. (1)
def halfMinPaymentDays : Nat := 15          -- OG nr. 2/2001 art. 28 alin. (1)
def complaintDeadlineDays : Nat := 15       -- OG nr. 2/2001 art. 31 alin. (1)

/-- Aplicarea sancțiunii este prescrisă dacă au trecut strict mai mult de 6 luni de la faptă (`art. 13 alin. (1)`). -/
def isSanctionPrescribed (monthsSinceOffence : Nat) : Bool :=
  decide (monthsSinceOffence > prescriptionSanctionMonths)

/-- Executarea este prescrisă dacă PV nu a fost comunicat în cel mult 2 luni (`art. 14 alin. (1)`). -/
def isExecutionPrescribed (monthsUntilCommunication : Nat) : Bool :=
  decide (monthsUntilCommunication > communicationLimitMonths)

/-- Contravenientul beneficiază de plata a jumătate din minim în cel mult 15 zile (`art. 28 alin. (1)`). -/
def isEarlyPaymentEligible (daysSinceCommunication : Nat) : Bool :=
  decide (daysSinceCommunication ≤ halfMinPaymentDays)

/-- Plângerea contravențională este introdusă în termen dacă e depusă în cel mult 15 zile (`art. 31 alin. (1)`). -/
def isComplaintTimely (daysSinceCommunication : Nat) : Bool :=
  decide (daysSinceCommunication ≤ complaintDeadlineDays)

/-- Suma de plată rezultată din aplicarea art. 28 alin. (1) pentru o amendă individualizată `appliedLei`. -/
def payableFineLei (s : SanctionRule) (appliedLei : Nat) (daysSinceCommunication : Nat) : Nat :=
  if isEarlyPaymentEligible daysSinceCommunication then halfMinFine s else appliedLei

/-- O amendă aplicată respectă limitele legale dacă `minLei ≤ appliedLei ≤ maxLei`. -/
def fineWithinStatutoryBounds (s : SanctionRule) (appliedLei : Nat) : Prop :=
  s.minLei ≤ appliedLei ∧ appliedLei ≤ s.maxLei

/-! ### Teoreme asupra termenelor și sancțiunilor din OG nr. 2/2001 -/

/-- Plata în termen de 15 zile (`art. 28`) nu depășește niciodată amenda aplicată în limite legale. -/
theorem art28_early_payment_le_applied (s : SanctionRule) (appliedLei days : Nat)
    (hbounds : fineWithinStatutoryBounds s appliedLei)
    (hdays : days ≤ halfMinPaymentDays) :
    payableFineLei s appliedLei days ≤ appliedLei := by
  unfold payableFineLei isEarlyPaymentEligible
  simp only [hdays, decide_true, ↓reduceIte]
  exact Nat.le_trans (half_min_fine_le_min s) hbounds.1

/-- Dublul sumei achitate în termenul de 15 zile nu depășește niciodată minimul legal al amenzii. -/
theorem art28_double_early_payment_le_min (s : SanctionRule) (appliedLei days : Nat)
    (hdays : days ≤ halfMinPaymentDays) :
    2 * payableFineLei s appliedLei days ≤ s.minLei := by
  unfold payableFineLei isEarlyPaymentEligible halfMinFine
  simp only [hdays, decide_true, ↓reduceIte]
  omega

/-- Termenul de plată redusă (`art. 28 alin. (1)`) și termenul de plângere (`art. 31 alin. (1)`) coincid exact. -/
theorem art28_and_art31_deadlines_coincide (days : Nat) :
    isEarlyPaymentEligible days = isComplaintTimely days := by
  rfl

/-- Trimiterea din `OG nr. 2/2001 art. 34 alin. (1)` către `art. 236^1` din Codul de procedură civilă
    este ruptă în corpusul Akoma Ntoso (`Legea nr. 134/2010` nu are `art_236-1`). -/
def refOg2Art34Cpc236_1 : AknRefEdge := {
  id := "OG2-ART34-CPC236-1",
  srcWork := "/akn/ro/act/og/2001/2",
  srcEid := "art_34__para_1",
  srcInsertedOn := { year := 2001, month := 7, day := 12 },
  dstWork := "/akn/ro/act/lege/2010/134",
  dstEid := some "art_236-1"
}

theorem og2_art34_cpc_art236_1_is_broken :
    isBrokenRef verifiedWorks verifiedUnits refOg2Art34Cpc236_1 = true := by
  decide

end StrajaLegi.TermeneSanctiuni
