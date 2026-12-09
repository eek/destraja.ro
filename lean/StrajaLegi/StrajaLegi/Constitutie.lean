/-!
# StrajaLegi.Constitutie

Formalizare executabilă în Lean 4 a procedurii legislative bicamerale din
**Constituția României (republicată, 2003)** — **art. 75, art. 76 și art. 77**:

1. **`art. 75 alin. (2)` — Adoptarea tacită**:
   - termenul primei Camere sesizate este `45 de zile` (regim general) sau `60 de zile`
     pentru coduri și legi de complexitate deosebită;
   - adoptarea tacită operează **exclusiv** în prima Cameră sesizată, niciodată în Camera decizională.
2. **`art. 76 alin. (1)–(2)` — Majorități și cvorum**:
   - legile organice necesită votul majorității **membrilor** fiecărei Camere (`2 * yes > totalMembers`);
   - legile ordinare necesită votul majorității **membrilor prezenți** (`2 * yes > present`) în condiții de cvorum (`2 * present > totalMembers`).
3. **`art. 77 alin. (1)–(3)` — Promulgarea și cererea unică de reexaminare**:
   - Președintele României are `20 de zile` pentru promulgare;
   - poate cere Parlamentului reexaminarea legii **o singură dată** (`reexaminationCount < 1`);
   - după reexaminare, termenul obligatoriu de promulgare scade la `10 zile`.
-/

namespace StrajaLegi.Constitutie

/-- Categoria constituțională a legii (`art. 73` și `art. 76`). -/
inductive LawCategory where
  | organic
  | ordinary
  deriving DecidableEq, Repr

/-- Rolul Camerei în procedura bicamerală (`art. 75`). -/
inductive ChamberRole where
  | firstSeized    -- prima Cameră sesizată (supusă adoptării tacite)
  | decisional     -- Camera decizională (vot obligatoriu, fără adoptare tacită)
  deriving DecidableEq, Repr

/-- Înregistrarea unui vot plenar într-o Cameră a Parlamentului. -/
structure ChamberVote where
  totalMembers : Nat
  present : Nat
  yesVotes : Nat
  hValid : yesVotes ≤ present ∧ present ≤ totalMembers

/-- Cvorumul legal de ședință (`art. 67`): cel puțin jumătate plus unu din totalul membrilor (`2 * present > totalMembers`). -/
def hasQuorum (v : ChamberVote) : Prop :=
  2 * v.present > v.totalMembers

/-- Condiția constituțională de adoptare prin vot (`art. 76 alin. (1)` și `(2)`). -/
def passesVote (cat : LawCategory) (v : ChamberVote) : Prop :=
  match cat with
  | .organic => 2 * v.yesVotes > v.totalMembers
  | .ordinary => hasQuorum v ∧ 2 * v.yesVotes > v.present

/-- Termenul constituțional de adoptare tacită în prima Cameră sesizată (`art. 75 alin. (2)`). -/
def tacitWindowDays (isCodeOrComplex : Bool) : Nat :=
  if isCodeOrComplex then 60 else 45

/-- Adoptarea tacită operează doar în prima Cameră sesizată după împlinirea termenului constituțional. -/
def canTacitlyAdopt (role : ChamberRole) (isCodeOrComplex : Bool) (daysElapsed : Nat) : Bool :=
  match role with
  | .firstSeized => decide (daysElapsed ≥ tacitWindowDays isCodeOrComplex)
  | .decisional => false

/-- Starea fazei de promulgare la Președintele României (`art. 77`). -/
structure PromulgationState where
  reexaminationCount : Nat
  promulgated : Bool
  deriving DecidableEq, Repr

/-- Termenul constituțional de promulgare (`art. 77 alin. (1)` = 20 zile inițial, `alin. (3)` = 10 zile după reexaminare). -/
def promulgationWindowDays (st : PromulgationState) : Nat :=
  if st.reexaminationCount == 0 then 20 else 10

/-- Cererea de reexaminare (`art. 77 alin. (2)`): admisibilă o singură dată înainte de promulgare. -/
def requestReexamination (st : PromulgationState) : Option PromulgationState :=
  if !st.promulgated && st.reexaminationCount == 0 then
    some { reexaminationCount := st.reexaminationCount + 1, promulgated := false }
  else
    none

/-! ### Teoreme constituționale universale (0 `sorry`, valabile pentru orice Cameră și orice vot) -/

/-- **Art. 76 alin. (1) ⇒ cvorum**: orice vot care atinge majoritatea absolută a membrilor (lege organică)
    îndeplinește automat și cvorumul legal de ședință (`art. 67`). -/
theorem organic_vote_implies_quorum (v : ChamberVote)
    (horg : passesVote .organic v) :
    hasQuorum v := by
  unfold passesVote at horg
  unfold hasQuorum
  have hle := v.hValid.1
  omega

/-- **Art. 76 alin. (1) ⇒ art. 76 alin. (2)**: majoritatea absolută cerută pentru o lege organică
    implică întotdeauna majoritatea simplă (cu cvorum) cerută pentru o lege ordinară. -/
theorem organic_implies_ordinary_majority (v : ChamberVote)
    (horg : passesVote .organic v) :
    passesVote .ordinary v := by
  refine ⟨organic_vote_implies_quorum v horg, ?_⟩
  unfold passesVote at horg
  have hle := v.hValid.2
  omega

/-- **Art. 75 alin. (2)**: Camera decizională nu poate adopta NICIODATĂ tacit o lege, indiferent de numărul de zile scurs. -/
theorem decisional_chamber_never_tacitly_adopts (isCode : Bool) (days : Nat) :
    canTacitlyAdopt .decisional isCode days = false := rfl

/-- **Art. 75 alin. (2)**: termenul de adoptare tacită pentru coduri (`60 zile`) este strict mai mare decât termenul obișnuit (`45 zile`). -/
theorem tacit_window_strictly_longer_for_codes :
    tacitWindowDays true > tacitWindowDays false := by
  decide

/-- Între ziua 45 și ziua 59 (inclusiv), un proiect obișnuit este deja adoptat tacit în prima Cameră,
    în timp ce un cod / lege de complexitate deosebită NU este încă adoptat tacit. -/
theorem regular_tacit_while_code_still_pending (days : Nat)
    (hlo : 45 ≤ days) (hhi : days < 60) :
    canTacitlyAdopt .firstSeized false days = true ∧
    canTacitlyAdopt .firstSeized true days = false := by
  unfold canTacitlyAdopt tacitWindowDays
  constructor
  · simp only [Bool.false_eq_true, ↓reduceIte, decide_eq_true_eq]
    exact hlo
  · simp only [↓reduceIte, decide_eq_false_iff_not]
    omega

/-- **Art. 77 alin. (2) — Interdicția dublului veto prezidențial**:
    dacă Președintele a exercitat deja cererea de reexaminare (`requestReexamination st = some st'`),
    orice a doua cerere de reexaminare asupra aceleiași legi este constituțional inadmisibilă (`none`). -/
theorem president_cannot_request_reexamination_twice (st st' : PromulgationState)
    (h1 : requestReexamination st = some st') :
    requestReexamination st' = none := by
  unfold requestReexamination at h1 ⊢
  cases hp : st.promulgated with
  | true =>
      simp [hp] at h1
  | false =>
      cases hrc : (st.reexaminationCount == 0) with
      | false =>
          simp [hp, hrc] at h1
      | true =>
          simp [hp, hrc] at h1
          subst h1
          simp

/-- **Art. 77 alin. (1) vs. alin. (3)**: după reexaminare, termenul de promulgare (`10 zile`) este
    strict mai scurt decât termenul inițial (`20 zile`). -/
theorem promulgation_window_halves_after_reexamination (st st' : PromulgationState)
    (h1 : requestReexamination st = some st') :
    2 * promulgationWindowDays st' = promulgationWindowDays st := by
  unfold requestReexamination at h1
  cases hp : st.promulgated with
  | true => simp [hp] at h1
  | false =>
      cases hrc : (st.reexaminationCount == 0) with
      | false => simp [hp, hrc] at h1
      | true =>
          simp [hp, hrc] at h1
          subst h1
          unfold promulgationWindowDays
          simp [hrc]

end StrajaLegi.Constitutie
