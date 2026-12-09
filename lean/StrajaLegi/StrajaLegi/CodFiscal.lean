import StrajaLegi.Core
import StrajaLegi.Generated.AknFacts

/-!
# StrajaLegi.CodFiscal

Formalizare semantică executabilă în Lean 4 a trei regimuri reale din
**Codul fiscal (Legea nr. 227/2015)**, extrase verbatim din forma consolidată
`gen-40` (`valid_from = 2026-10-25`, post-`Legea nr. 141/2025`):

1. **Titlul VII — Cotele de TVA (`art. 291 alin. (1)-(2)`)**: cota standard `21%`,
   cota redusă `11%`, excepția pentru alimentele cu `≥ 10 g/100 g` zahăr adăugat și
   contra-excepția explicită pentru laptele praf destinat sugarilor (`art. 291 alin. (2) lit. b) pct. 3`).
2. **Titlul III vs. Titlul II — Microîntreprinderi vs. Impozit pe profit (`art. 17`, `art. 47`, `art. 51`, `art. 52`)**:
   plafonul de `100.000 euro`, cota unică `1%` micro vs. `16%` profit, și pragul exact de
   rentabilitate (`6,25%` marjă netă) la care regimurile își inversează ordinea.
3. **Titlul IV — Deducerea dobânzilor la împrumuturi PFA în valută (`art. 68 alin. (5) lit. n)`)**:
   demonstrație formală că, în timp ce plafonul pentru împrumuturile în lei (dobânda de referință BNR)
   este bine definit, plafonul pentru împrumuturile în valută face trimitere la `art. 27 alin. (7) lit. b)`,
   abrogat la `01.01.2018` prin `OUG nr. 79/2017`, evaluând deci la `none` (vid legislativ dovedit formal).
-/

namespace StrajaLegi.CodFiscal

open StrajaLegi
open StrajaLegi.Generated

/-! ### 1. Titlul VII — TVA (`art. 291`, consolidat la 25.10.2026) -/

/-- Clasificarea bunurilor/serviciilor pentru determinarea cotei de TVA conform art. 291. -/
inductive VatCategory where
  | exempt
  | humanMedicine               -- art. 291 alin. (2) lit. a)
  | foodStandard                -- art. 291 alin. (2) lit. b)
  | alcoholicBeverage           -- art. 291 alin. (2) lit. b) pct. 1 (excepție -> 21%)
  | nonAlcoholicNC2202          -- art. 291 alin. (2) lit. b) pct. 2 (excepție -> 21%)
  | foodHighAddedSugar (isInfantFormula : Bool)  -- art. 291 alin. (2) lit. b) pct. 3 (≥10g/100g, excepție lapte praf)
  | foodSupplement              -- art. 291 alin. (2) lit. b) pct. 4 (Legea 56/2021 -> 21%)
  | waterAndSewerage            -- art. 291 alin. (2) lit. c)
  | irrigationWater             -- art. 291 alin. (2) lit. d)
  | booksAndPeriodicals         -- art. 291 alin. (2) lit. g)
  | generalTaxable              -- art. 291 alin. (1) (cota standard 21%)
  deriving DecidableEq, Repr

/-- Cota legală de TVA (%) conform art. 291 alin. (1) și (2) din Codul fiscal (forma 2026). -/
def vatRatePercent : VatCategory → Nat
  | .exempt => 0
  | .humanMedicine => 11
  | .foodStandard => 11
  | .alcoholicBeverage => 21
  | .nonAlcoholicNC2202 => 21
  | .foodHighAddedSugar true => 11   -- „altele decât laptele praf pentru nou-născuți, sugari și copii de vârstă mică”
  | .foodHighAddedSugar false => 21
  | .foodSupplement => 21
  | .waterAndSewerage => 11
  | .irrigationWater => 11
  | .booksAndPeriodicals => 11
  | .generalTaxable => 21

/-- TVA datorat (în bani, trunchiat la întreg) pentru o bază impozabilă `baseBani`. -/
def vatAmountBani (cat : VatCategory) (baseBani : Nat) : Nat :=
  (baseBani * vatRatePercent cat) / 100

/-- Partitie completă: după abrogarea alin. (3) prin Legea 141/2025, orice operațiune are cota 0%, 11% sau 21%. -/
theorem vat_rate_partition (cat : VatCategory) :
    vatRatePercent cat = 0 ∨ vatRatePercent cat = 11 ∨ vatRatePercent cat = 21 := by
  cases cat with
  | foodHighAddedSugar b =>
      cases b <;> simp [vatRatePercent]
  | _ => simp [vatRatePercent]

/-- Laptele praf pentru sugari beneficiază de cota redusă de 11% chiar cu ≥ 10g/100g zahăr adăugat. -/
theorem vat_infant_formula_carveout :
    vatRatePercent (.foodHighAddedSugar true) = 11 := rfl

/-- Celelalte alimente cu ≥ 10g/100g zahăr adăugat trec la cota standard de 21%. -/
theorem vat_high_sugar_reverts_to_standard :
    vatRatePercent (.foodHighAddedSugar false) = 21 := rfl

/-- Monotonicitatea TVA: o bază impozabilă mai mare nu produce niciodată o taxă mai mică. -/
theorem vat_amount_monotone (cat : VatCategory) (b1 b2 : Nat) (h : b1 ≤ b2) :
    vatAmountBani cat b1 ≤ vatAmountBani cat b2 := by
  unfold vatAmountBani
  exact Nat.div_le_div_right (Nat.mul_le_mul_right (vatRatePercent cat) h)

/-! ### 2. Titlul III vs. Titlul II — Microîntreprinderi vs. Impozit pe profit (`art. 17, 47, 51, 52`) -/

def microThresholdEur : Nat := 100000
def microRatePercent : Nat := 1
def profitRatePercent : Nat := 16

inductive CorporateTaxRegime where
  | micro
  | profit
  deriving DecidableEq, Repr

/-- Regimul fiscal aplicabil în funcție de plafonul anual de 100.000 euro (`art. 47 alin. (1) lit. c)` și `art. 52 alin. (1)`). -/
def regimeForRevenue (revenueEur : Nat) : CorporateTaxRegime :=
  if revenueEur ≤ microThresholdEur then .micro else .profit

/-- Impozitul micro (1% din venituri) și impozitul pe profit (16% din profit), scalate x100 pentru aritmetică exactă în `Nat`. -/
def microTaxScaled (revenue : Nat) : Nat := revenue * microRatePercent
def profitTaxScaled (profit : Nat) : Nat := profit * profitRatePercent

/-- Granița exactă de 100.000 EUR: regimul micro se aplică dacă și numai dacă veniturile ≤ 100.000 EUR. -/
theorem micro_regime_iff_le_threshold (rev : Nat) :
    regimeForRevenue rev = .micro ↔ rev ≤ microThresholdEur := by
  unfold regimeForRevenue
  split <;> simp_all

/-- Depășirea strictă a plafonului de 100.000 EUR trece obligatoriu societatea la impozit pe profit. -/
theorem profit_regime_iff_gt_threshold (rev : Nat) :
    regimeForRevenue rev = .profit ↔ rev > microThresholdEur := by
  unfold regimeForRevenue
  split <;> simp_all

/-- Pragul exact de echivalență fiscală: impozitul pe profit (16%) este strict mai mic decât impozitul micro (1%)
    exact atunci când `16 * profit < revenue` (marjă netă sub 6,25%). -/
theorem profit_tax_strictly_cheaper_below_breakeven (revenue profit : Nat)
    (h : 16 * profit < revenue) :
    profitTaxScaled profit < microTaxScaled revenue := by
  unfold profitTaxScaled microTaxScaled profitRatePercent microRatePercent
  omega

/-- La marjă 100% (`profit = revenue > 0`), impozitul micro (1%) este strict mai mic decât impozitul pe profit (16%). -/
theorem micro_cheaper_at_full_margin (revenue : Nat) (hpos : 0 < revenue) :
    microTaxScaled revenue < profitTaxScaled revenue := by
  unfold microTaxScaled profitTaxScaled microRatePercent profitRatePercent
  omega

/-! ### 3. Titlul IV — Vidul normativ al plafonului de dobândă PFA în valută (`art. 68 alin. (5) lit. n)` → `art. 27`) -/

inductive LoanCurrency where
  | ron
  | fx
  deriving DecidableEq, Repr

/--
Evaluează plafonul legal deductibil al ratei dobânzii (în puncte de bază) conform `art. 68 alin. (5) lit. n)`:
- pentru împrumuturile în lei: rata dobânzii de referință a BNR (`some bnrRateBps`);
- pentru împrumuturile în valută: consultă `art. 27` din corpusul Akoma Ntoso; dacă `art. 27` nu este activ
  (fiind abrogat la 01.01.2018 prin OUG nr. 79/2017), plafonul legal este nedefinit (`none`).
-/
def pfaLoanInterestCapBps (cur : LoanCurrency) (bnrRateBps : Nat) (units : List AknUnit) : Option Nat :=
  match cur with
  | .ron => some bnrRateBps
  | .fx =>
      match lookupUnit units "/akn/ro/act/lege/2015/227" "art_27" with
      | some u => if u.status == UnitStatus.active then some 400 else none
      | none => none

/-- Pentru împrumuturile în lei, plafonul legal este întotdeauna bine definit (rata BNR). -/
theorem pfa_ron_loan_cap_defined (bnrRateBps : Nat) (units : List AknUnit) :
    pfaLoanInterestCapBps .ron bnrRateBps units = some bnrRateBps := rfl

/-- Pentru împrumuturile în valută, evaluat pe corpusul Akoma Ntoso real (\`gen-40\`),
    plafonul legal prevăzut la \`art. 68 alin. (5) lit. n)\` este nedefinit (\`none\`) deoarece \`art. 27\` este abrogat. -/
theorem pfa_fx_loan_cap_undefined_in_gen40 (bnrRateBps : Nat) :
    pfaLoanInterestCapBps .fx bnrRateBps verifiedUnits = none := rfl

/-! ### 4. Titlul V — Suprataxarea contractelor part-time (`art. 146 alin. (5^6)-(5^9)` vs. `PL-x 119/2026 alin. (8^1)`) -/

/-- Cota cumulată CAS (25%) + CASS (10%) = 35%. -/
def combinedSocialRatePercent : Nat := 35

/-- Contribuția socială cumulată (scalată ×100) în regimul actual de suprataxare part-time:
    baza de calcul este `max(salariuBrut, salariuMinim)`. -/
def partTimeContributionScaled (gross minWage : Nat) : Nat :=
  combinedSocialRatePercent * Nat.max gross minWage

/-- Contribuția socială cumulată (scalată ×100) în regimul proporțional propus de `PL-x 119/2026` (`alin. (8^1)`):
    baza de calcul este exact venitul brut realizat. -/
def proportionalContributionScaled (gross : Nat) : Nat :=
  combinedSocialRatePercent * gross

/-- **Suprataxarea efectivă part-time**: pentru ORICE salariat cu salariu brut strict sub salariul minim
    (`gross < minWage`), contribuția datorată sub regimul actual depășește strict cota legală de 35% din brut. -/
theorem part_time_effective_rate_exceeds_statutory (gross minWage : Nat)
    (hlt : gross < minWage) :
    proportionalContributionScaled gross < partTimeContributionScaled gross minWage := by
  unfold proportionalContributionScaled partTimeContributionScaled combinedSocialRatePercent
  have hmax : Nat.max gross minWage = minWage := Nat.max_eq_right (Nat.le_of_lt hlt)
  rw [hmax]
  omega

/-- **Efect confiscatoriu (>100% din salariul brut)**: pentru orice contract part-time al cărui salariu brut
    este sub 35% din salariul minim (ex. 2 ore/zi = 25% normă), CAS + CASS obligatorii depășesc 100%
    din întregul salariu brut al angajatului. -/
theorem part_time_exceeds_100_percent_gross (gross minWage : Nat)
    (hlow : 100 * gross < 35 * minWage) :
    100 * gross < partTimeContributionScaled gross minWage := by
  unfold partTimeContributionScaled combinedSocialRatePercent
  have hle : minWage ≤ Nat.max gross minWage := Nat.le_max_right gross minWage
  omega

/-- **Regimul proporțional (`PL-x 119/2026 alin. (8^1)`)**: contribuția nu depășește niciodată 35% din brut
    și reduce sarcina fiscală cu exact `35% × (minWage - gross)` atunci când `gross < minWage`. -/
theorem proportional_rule_exact_savings (gross minWage : Nat)
    (hle : gross ≤ minWage) :
    partTimeContributionScaled gross minWage - proportionalContributionScaled gross =
      35 * (minWage - gross) := by
  unfold partTimeContributionScaled proportionalContributionScaled combinedSocialRatePercent
  have hmax : Nat.max gross minWage = minWage := Nat.max_eq_right hle
  rw [hmax]
  omega

/-! ### 5. Coliziune de plafoane microîntreprinderi în Parlament (`BC-0026`: `PL-x 119/2026` vs. `PL-x 714/2026`) -/

def regimePlx119 (revenueEur : Nat) : CorporateTaxRegime :=
  if revenueEur ≤ 250000 then .micro else .profit

def regimePlx714 (revenueEur : Nat) : CorporateTaxRegime :=
  if revenueEur ≤ 500000 then .micro else .profit

/-- Pentru ORICE firmă cu venituri între `250.001` și `500.000 euro`, cele două proiecte aflate simultan la comisii
    pe `art. 52 alin. (1)` atribuie regimuri fiscale opuse (16% profit vs. 1% micro). -/
theorem micro_cap_bills_diverge_on_middle_band (rev : Nat)
    (hlo : 250000 < rev) (hhi : rev ≤ 500000) :
    regimePlx119 rev = .profit ∧ regimePlx714 rev = .micro := by
  unfold regimePlx119 regimePlx714
  constructor
  · have hnot : ¬ (rev ≤ 250000) := by omega
    simp [hnot]
  · simp [hhi]

/-! ### 6. Gol numeric & coliziune de plafoane IFN (`Legea nr. 243/2024 art. 6`, `BC-0041`: `B644/2026` vs. `PL-x 571/2026`) -/

/-- Plafonul zilnic (în puncte de bază ×10, ex. 100 = 1,0%/zi, 80 = 0,8%/zi, 60 = 0,6%/zi)
    pentru un credit exprimat în **bani** (1 leu = 100 bani) conform redactării literale a `PL-x 571/2026`
    (`forma_initiatorului_pl651.pdf`, p. 3, art. I pct. 9):
    - `≤ 15.000 lei` (`1.500.000 bani`) → `1%/zi` (`100`)
    - `între 15.001 și 20.000 lei` (`1.500.100 .. 2.000.000 bani`) → `0,8%/zi` (`80`)
    - `între 20.001 și 25.000 lei` (`2.000.100 .. 2.500.000 bani`) → `0,6%/zi` (`60`) -/
def plx571DailyCapTenthBps (principalBani : Nat) : Option Nat :=
  if principalBani ≤ 1500000 then some 100
  else if 1500100 ≤ principalBani ∧ principalBani ≤ 2000000 then some 80
  else if 2000100 ≤ principalBani ∧ principalBani ≤ 2500000 then some 60
  else none

/-- Plafonul zilnic conform `B644/2026` (`forma_initiatorului_26b644FG.PDF`, p. 1, art. I):
    - `≤ 5.000 lei` → `1%/zi` (`100`)
    - `> 5.000 și ≤ 10.000 lei` → `0,8%/zi` (`80`)
    - `> 10.000 și ≤ 25.000 lei` → `0,6%/zi` (`60`)
    Observație: `B644/2026` folosește intervale continue (`mai mare de X și cel mult Y`) — FĂRĂ gol numeric! -/
def b644DailyCapTenthBps (principalBani : Nat) : Option Nat :=
  if principalBani ≤ 500000 then some 100
  else if principalBani ≤ 1000000 then some 80
  else if principalBani ≤ 2500000 then some 60
  else none

/-- **Gol numeric dovedit formal în `PL-x 571/2026`**: un credit de `15.000,50 lei` (`1.500.050 bani`)
    cade strict între tranșa 1 (`≤ 15.000 lei`) și tranșa 2 (`15.001–20.000 lei`), evaluând la `none`,
    în timp ce `B644/2026` acoperă continuu același credit cu `0,6%/zi`. -/
theorem plx571_has_boundary_gap_at_15000_50_lei :
    plx571DailyCapTenthBps 1500050 = none ∧ b644DailyCapTenthBps 1500050 = some 60 := by
  decide

/-- Pentru orice credit între `10.000,01 lei` și `15.000,00 lei`, `B644/2026` impune `0,6%/zi` (și total max. 150%),
    în timp ce `PL-x 571/2026` permite `1,0%/zi` (+66,7% mai scump, și total max. 200%). -/
theorem consumer_credit_bills_diverge_on_10k_to_15k_lei (principalBani : Nat)
    (hlo : 1000000 < principalBani) (hhi : principalBani ≤ 1500000) :
    b644DailyCapTenthBps principalBani = some 60 ∧ plx571DailyCapTenthBps principalBani = some 100 := by
  unfold b644DailyCapTenthBps plx571DailyCapTenthBps
  have h1 : ¬ (principalBani ≤ 500000) := by omega
  have h2 : ¬ (principalBani ≤ 1000000) := by omega
  have h3 : principalBani ≤ 2500000 := by omega
  simp [h1, h2, h3, hhi]

end StrajaLegi.CodFiscal
