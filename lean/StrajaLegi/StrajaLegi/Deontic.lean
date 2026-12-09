import StrajaLegi.Core

/-!
# StrajaLegi.Deontic

Motor formal de **Logică Deontică** în Lean 4 (`obligatory`, `prohibited`, `permitted`),
cu operatori de rezoluție a conflictelor normative (*lex posterior derogat legi priori* și
*lex specialis derogat legi generali*) și demonstrații de nesatisfiabilitate / antinomie
pe **trei conflicte reale, verificate pe PDF-urile oficiale ale Parlamentului din 2026**:

1. **Filtrarea traficului de motociclete (`OUG nr. 195/2002`)**:
   - `B539/2026` (`art. 45^1`) **PERMITE** filtrarea traficului (≤ 20 km/h, ≥ 0,50 m).
   - `PL-x 658/2026` (`art. 54^2`) **INTERZICE** exact aceeași deplasare printre vehicule/benzi.
2. **Înscrierea în registrul agricol/fiscal pentru titluri de proprietate (`Legea nr. 18/1991 art. 27 alin. (2^4)`)**:
   - `PL-x 452/2026` **IMPUNE** (`obligatory`) existența înscrierii în registrul agricol și fiscal.
   - `B667/2026` **SCUTEȘTE** (`permitted` fără înscriere) exact pe aceeași poziție `art. 27 alin. (2^4)`.
3. **Spațiile medicale supravegheate de consum & deținerea pentru consum propriu (`Legea nr. 143/2000 art. 4–5`)**:
   - `B544/2026` (`art. 5 alin. (2)`) **PERMITE / EXONEREAZĂ** spațiile medicale de reducere a riscurilor,
     iar `PL-x 353/2026` (`art. 5`) **INTERZICE PENAL** (3–10 ani închisoare) fără excepție medicală.
-/

namespace StrajaLegi.Deontic

open StrajaLegi

/-- Modalitate deontică fundamentală (pătratul deontic standard: Obligatoriu, Interzis, Permis). -/
inductive Modality where
  | obligatory
  | prohibited
  | permitted
  deriving DecidableEq, Repr

/-- Regulă deontică extrasă dintr-o normă sau dintr-un proiect de lege. -/
structure DeonticRule where
  ruleId : String
  sourceSlug : String
  targetWork : String
  conduct : String
  modality : Modality
  enactedOn : Option IsoDate := none  -- `none` pentru proiecte nepromulgate încă
  specificity : Nat := 0              -- 0 = normă generală, >0 = normă specială / derogatorie
  deriving DecidableEq, Repr

/-- Semantică executabilă de conformare: un cetățean care alege `actionDone : Bool` (efectuează / nu efectuează fapta)
    respectă modalitatea `m` dacă:
    - `.obligatory`: trebuie să efectueze fapta (`actionDone = true`);
    - `.prohibited`: trebuie să se abțină (`actionDone = false`);
    - `.permitted`: are dreptul să efectueze fapta (`actionDone = true` este licit). -/
def complies (actionDone : Bool) : Modality → Bool
  | .obligatory => actionDone
  | .prohibited => !actionDone
  | .permitted => true

/-- O conduită este permisă pozitiv de o regulă dacă efectuarea ei (`actionDone = true`) este licită. -/
def allowsAction (m : Modality) : Bool :=
  match m with
  | .obligatory => true
  | .permitted => true
  | .prohibited => false

/-- Două reguli formează o **contradicție strictă** (nesatisfiabilă: `O(c) ∧ F(c)`) pe aceeași conduită. -/
def isStrictContradiction (r1 r2 : DeonticRule) : Bool :=
  r1.conduct == r2.conduct &&
  ((r1.modality == .obligatory && r2.modality == .prohibited) ||
   (r1.modality == .prohibited && r2.modality == .obligatory))

/-- Două reguli formează o **antinomie permisiune vs. interdicție** (`P(c) ∧ F(c)`) pe aceeași conduită:
    exercitarea dreptului acordat de una constituie contravenție/infracțiune sub cealaltă. -/
def isPermissionProhibitionClash (r1 r2 : DeonticRule) : Bool :=
  r1.conduct == r2.conduct &&
  ((r1.modality == .permitted && r2.modality == .prohibited) ||
   (r1.modality == .prohibited && r2.modality == .permitted))

/-- Rezoluția conflictului prin principiul *lex posterior derogat legi priori* (doar când ambele norme au date de adoptare strict ordonate). -/
def resolveLexPosterior (r1 r2 : DeonticRule) : Option DeonticRule :=
  match r1.enactedOn, r2.enactedOn with
  | some d1, some d2 =>
      if IsoDate.lt d1 d2 then some r2
      else if IsoDate.lt d2 d1 then some r1
      else none
  | _, _ => none

/-- Rezoluția conflictului prin principiul *lex specialis derogat legi generali*. -/
def resolveLexSpecialis (r1 r2 : DeonticRule) : Option DeonticRule :=
  if r1.specificity < r2.specificity then some r2
  else if r2.specificity < r1.specificity then some r1
  else none

/-! ### 1. Metateoreme universale ale logicii deontice -/

/-- **Nesatisfiabilitatea `O(c) ∧ F(c)`**: nu există nicio alegere (`true` sau `false`) prin care
    un cetățean să poată respecta simultan o normă obligatorie și o normă prohibitivă pe aceeași faptă. -/
theorem obligatory_and_prohibited_unsatisfiable :
    ¬ ∃ a : Bool, complies a .obligatory = true ∧ complies a .prohibited = true := by
  rintro ⟨a, h1, h2⟩
  cases a <;> simp [complies] at h1 h2

/-- Orice pereche de reguli în contradicție strictă (`isStrictContradiction r1 r2 = true`) este
    universal nesatisfiabilă. -/
theorem strict_contradiction_has_no_compliant_action (r1 r2 : DeonticRule)
    (hc : isStrictContradiction r1 r2 = true) :
    ¬ ∃ a : Bool, complies a r1.modality = true ∧ complies a r2.modality = true := by
  unfold isStrictContradiction at hc
  simp only [Bool.and_eq_true, Bool.or_eq_true, beq_iff_eq] at hc
  rcases hc with ⟨_, ⟨hm1, hm2⟩ | ⟨hm1, hm2⟩⟩
  · rw [hm1, hm2]
    exact obligatory_and_prohibited_unsatisfiable
  · rw [hm1, hm2]
    rintro ⟨a, h1, h2⟩
    exact obligatory_and_prohibited_unsatisfiable ⟨a, h2, h1⟩

/-- **Antinomia permisiune–interdicție**: dacă `r1` și `r2` sunt în conflict `P(c) ∧ F(c)`,
    exercitarea faptei permise (`actionDone = true`) încalcă inevitabil una dintre cele două norme. -/
theorem permission_prohibition_violated_when_exercised (r1 r2 : DeonticRule)
    (hc : isPermissionProhibitionClash r1 r2 = true) :
    ¬ (complies true r1.modality = true ∧ complies true r2.modality = true) := by
  unfold isPermissionProhibitionClash at hc
  simp only [Bool.and_eq_true, Bool.or_eq_true, beq_iff_eq] at hc
  rintro ⟨h1, h2⟩
  rcases hc with ⟨_, ⟨hm1, hm2⟩ | ⟨hm1, hm2⟩⟩
  · rw [hm2] at h2; simp [complies] at h2
  · rw [hm1] at h1; simp [complies] at h1

/-- **Teorema *lex posterior***: pentru orice două norme cu date de adoptare strict ordonate (`d1 < d2`),
    *lex posterior* selectează unic norma ulterioară `r2`, iar norma selectată admite întotdeauna o conduită conformă. -/
theorem lex_posterior_resolves_and_restores_satisfiability
    (r1 r2 : DeonticRule) (d1 d2 : IsoDate)
    (hd1 : r1.enactedOn = some d1) (hd2 : r2.enactedOn = some d2)
    (hlt : IsoDate.lt d1 d2 = true) :
    ∃ winner : DeonticRule, resolveLexPosterior r1 r2 = some winner ∧
      ∃ a : Bool, complies a winner.modality = true := by
  refine ⟨r2, ?_, ?_⟩
  · unfold resolveLexPosterior
    simp [hd1, hd2, hlt]
  · cases r2.modality with
    | obligatory => exact ⟨true, rfl⟩
    | prohibited => exact ⟨false, rfl⟩
    | permitted => exact ⟨true, rfl⟩

/-- **Teorema *lex specialis***: o normă strict mai specifică prevalează unic și restabilește satisfiabilitatea. -/
theorem lex_specialis_resolves_conflict (r1 r2 : DeonticRule)
    (hspec : r1.specificity < r2.specificity) :
    resolveLexSpecialis r1 r2 = some r2 := by
  unfold resolveLexSpecialis
  simp only [hspec, ↓reduceIte]

/-- **Nedeterminarea proiectelor concurente în Parlament**: pentru două proiecte încă nepromulgate
    (`enactedOn = none`) cu același grad de generalitate, nici *lex posterior*, nici *lex specialis*
    nu poate tranșa conflictul înainte de vot. -/
theorem pending_bills_indeterminate (r1 r2 : DeonticRule)
    (hn1 : r1.enactedOn = none) (hn2 : r2.enactedOn = none)
    (hsp : r1.specificity = r2.specificity) :
    resolveLexPosterior r1 r2 = none ∧ resolveLexSpecialis r1 r2 = none := by
  constructor
  · unfold resolveLexPosterior
    rw [hn1, hn2]
  · unfold resolveLexSpecialis
    rw [hsp]
    simp

/-! ### 2. Trei contradicții deontice reale din Parlamentul României (2026, verificate pe PDF) -/

/-- B539/2026 (`forma_initiatorului_26L636FG.PDF`, p. 1, art. 45^1 alin. 3):
    „Filtrarea traficului este permisă” (motociclete/mopede ≤ 20 km/h, ≥ 0,50 m). -/
def ruleB539LaneFiltering : DeonticRule := {
  ruleId := "B539-ART45_1",
  sourceSlug := "b539-2026",
  targetWork := "/akn/ro/act/oug/2002/195",
  conduct := "motorcycle_lane_filtering_in_stopped_traffic",
  modality := .permitted,
  enactedOn := none,
  specificity := 1
}

/-- PL-x 658/2026 (`forma_initiatorului_pl749.pdf`, p. 1, art. 54^2 alin. 2-3):
    „le este interzisă deplasarea ... printre vehicule, între benzi”. -/
def rulePlx658LaneFiltering : DeonticRule := {
  ruleId := "PLX658-ART54_2",
  sourceSlug := "plx-658-2026",
  targetWork := "/akn/ro/act/oug/2002/195",
  conduct := "motorcycle_lane_filtering_in_stopped_traffic",
  modality := .prohibited,
  enactedOn := none,
  specificity := 1
}

/-- B544/2026 (`forma_initiatorului_26L643FG.PDF`, p. 1-2, art. 5 alin. 2):
    exonerează (permite) punerea la dispoziție de spații medicale supravegheate de reducere a riscurilor. -/
def ruleB544SafeConsumptionRoom : DeonticRule := {
  ruleId := "B544-ART5_2",
  sourceSlug := "b544-2026",
  targetWork := "/akn/ro/act/lege/2000/143",
  conduct := "operate_supervised_medical_harm_reduction_room",
  modality := .permitted,
  enactedOn := none,
  specificity := 1
}

/-- PL-x 353/2026 (`forma_initiatorului_pl393.pdf`, p. 1, art. 5, pe ordinea de zi):
    pedepsește cu 3–10 ani închisoare punerea la dispoziție a oricărui spațiu pentru consum, fără excepție medicală. -/
def rulePlx353SafeConsumptionRoom : DeonticRule := {
  ruleId := "PLX353-ART5",
  sourceSlug := "plx-353-2026",
  targetWork := "/akn/ro/act/lege/2000/143",
  conduct := "operate_supervised_medical_harm_reduction_room",
  modality := .prohibited,
  enactedOn := none,
  specificity := 1
}

/-- PL-x 452/2026 (`forma_initiatorului_pl496.pdf`, p. 1, art. 27 alin. 2^4):
    impune ca deținătorul terenului să figureze obligatoriu în registrul agricol și evidențele fiscale. -/
def rulePlx452RegistryRequired : DeonticRule := {
  ruleId := "PLX452-ART27_2_4",
  sourceSlug := "plx-452-2026",
  targetWork := "/akn/ro/act/lege/1991/18",
  conduct := "issue_land_title_without_agricultural_fiscal_registry",
  modality := .prohibited,
  enactedOn := none,
  specificity := 1
}

/-- B667/2026 (`forma_initiatorului_26b667FG.PDF`, p. 1, art. 27 alin. 2^4):
    permite emiterea titlului de proprietate pe terenuri necooperativizate fără cerința înscrierii în registrul agricol/fiscal. -/
def ruleB667RegistryWaived : DeonticRule := {
  ruleId := "B667-ART27_2_4",
  sourceSlug := "b667-2026",
  targetWork := "/akn/ro/act/lege/1991/18",
  conduct := "issue_land_title_without_agricultural_fiscal_registry",
  modality := .permitted,
  enactedOn := none,
  specificity := 1
}

/-- **Demonstrație formală — Codul rutier (`B539/2026` vs. `PL-x 658/2026`)**:
    antinomie deontică directă (`permitted` vs. `prohibited`) nerezolvabilă prin *lex posterior* sau *lex specialis*. -/
theorem lane_filtering_bills_deontic_clash :
    isPermissionProhibitionClash ruleB539LaneFiltering rulePlx658LaneFiltering = true ∧
    resolveLexPosterior ruleB539LaneFiltering rulePlx658LaneFiltering = none ∧
    resolveLexSpecialis ruleB539LaneFiltering rulePlx658LaneFiltering = none := by
  decide

/-- Exercitarea filtrării permise de B539/2026 încalcă obligatoriu interdicția din PL-x 658/2026. -/
theorem lane_filtering_exercised_violates_plx658 :
    ¬ (complies true ruleB539LaneFiltering.modality = true ∧
       complies true rulePlx658LaneFiltering.modality = true) :=
  permission_prohibition_violated_when_exercised ruleB539LaneFiltering rulePlx658LaneFiltering (by decide)

/-- **Demonstrație formală — Legea nr. 143/2000 (`B544/2026` vs. `PL-x 353/2026`)**:
    antinomie deontică directă pe spațiile medicale supravegheate (`art. 5`). -/
theorem drug_harm_reduction_deontic_clash :
    isPermissionProhibitionClash ruleB544SafeConsumptionRoom rulePlx353SafeConsumptionRoom = true ∧
    resolveLexPosterior ruleB544SafeConsumptionRoom rulePlx353SafeConsumptionRoom = none := by
  decide

/-- **Demonstrație formală — Legea fondului funciar nr. 18/1991 (`B667/2026` vs. `PL-x 452/2026`)**:
    exact pe aceeași poziție `art. 27 alin. (2^4)`, un proiect permite iar celălalt interzice emiterea fără registru agricol/fiscal. -/
theorem land_registry_waiver_deontic_clash :
    isPermissionProhibitionClash ruleB667RegistryWaived rulePlx452RegistryRequired = true ∧
    resolveLexPosterior ruleB667RegistryWaived rulePlx452RegistryRequired = none := by
  decide

end StrajaLegi.Deontic
