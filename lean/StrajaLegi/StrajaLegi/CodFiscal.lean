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

end StrajaLegi.CodFiscal
