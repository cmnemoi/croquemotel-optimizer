/-!
# Why the independent proof returns the best plan

`src/core/domain/independent-proof.ts`, once the placements and the equipment
are fixed, chooses one offer per occupied bedroom (no gift, a present, a big
present) by a depth-first branch and bound (`#tryGiftOffers`):

* each offer `o` carries a local estimate `est o` (`GiftOffer.value`);
* `bound rooms` adds up the best offer of each remaining bedroom, ignoring the
  stock (`remainingBest`);
* a branch whose estimate so far plus `bound` is below the best plan found is
  cut;
* each complete plan is then valued exactly, `V p` (`#consider`, which calls
  `Outcome.of`), and kept if better;
* an offer is skipped when the stock no longer has its gift (`allowed`).

This file proves, about that algorithm, that the value it returns is the best
value among all the plans it could choose, as soon as **every plan is worth
at most the sum of its local estimates** (`Admissible`). It holds in
particular when the value is exactly that sum, which is what
`hasIndependentReceptions` is meant to guarantee.

What this file does not prove, and what the tests check instead:

* that the TypeScript does what `bnb` does: no tool translates one into the
  other, so `bnb` is written to follow `#tryGiftOffers` line by line;
* that the game's value decomposes per bedroom under `hasIndependentReceptions`:
  that is a fact about CroqueMotel's rules, which live in the TypeScript;
* that every plan worth trying is among the offers: the equipment offers are
  filtered by `canImproveGuestWith` before this search starts.

The two conditions of `hasIndependentReceptions` that no test used to need
each break one hypothesis (see `test/properties/proof.test.ts`):

* with a Bomb, the best plan installs an equipment the Bomb hates; it is not
  among the offers at all, so the theorem below says nothing about it;
* at level 1, an offer cached while a neighbour used two items (a beginner
  hotel, whose Wardrobe gains nothing) undervalues the same bedroom once that
  neighbour uses one: `Admissible` fails, and the example at the end shows
  the cut then losing the best plan.

Values are integers here; the game's values are rationals with a common
denominator, which multiplies every value and changes nothing below.

Check with `lean proofs/IndependentProof.lean` (Lean 4, no Mathlib).
-/

namespace CroqueMotel

/-! ## Arithmetic -/

/-- `max`, written out so that every proof below only needs `omega`. -/
def imax (a b : Int) : Int := if a ≤ b then b else a

theorem le_imax_left (a b : Int) : a ≤ imax a b := by
  unfold imax; split <;> omega

theorem le_imax_right (a b : Int) : b ≤ imax a b := by
  unfold imax; split <;> omega

theorem imax_cases (a b : Int) : imax a b = a ∨ imax a b = b := by
  unfold imax; split
  · exact Or.inr rfl
  · exact Or.inl rfl

/-! ## The search -/

variable {α : Type}

/-- The best estimate among a bedroom's offers (`offers[index][0]` once sorted). -/
def bestOf (est : α → Int) : List α → Int
  | [] => 0
  | [o] => est o
  | o :: o' :: os => imax (est o) (bestOf est (o' :: os))

/-- The best estimates of the remaining bedrooms, stock ignored (`remainingBest[index]`). -/
def bound (est : α → Int) : List (List α) → Int
  | [] => 0
  | r :: rs => bestOf est r + bound est rs

/--
`#tryGiftOffers`: `rooms` are the bedrooms still to receive an offer, `chosen`
the offers already chosen (latest first), `acc` their estimates, `best` the
value of the best plan found so far. Returns the value of the best plan
found in the end.
-/
def bnb (allowed : List α → α → Bool) (est : α → Int) (V : List α → Int) :
    List (List α) → List α → Int → Int → Int
  | [], chosen, _, best => imax best (V chosen)
  | r :: rs, chosen, acc, best =>
    if acc + bound est (r :: rs) < best then best
    else r.foldl
      (fun b o => if allowed chosen o then bnb allowed est V rs (o :: chosen) (acc + est o) b else b)
      best

/--
`Completes allowed est rooms chosen p t`: from `chosen`, giving each bedroom
of `rooms` one of its allowed offers leads to the plan `p`, and the offers so
given are estimated at `t` in all.
-/
inductive Completes (allowed : List α → α → Bool) (est : α → Int) :
    List (List α) → List α → List α → Int → Prop
  | done (chosen : List α) : Completes allowed est [] chosen chosen 0
  | step {r : List α} {rs : List (List α)} {chosen p : List α} {t : Int} (o : α) :
      o ∈ r → allowed chosen o = true →
      Completes allowed est rs (o :: chosen) p t →
      Completes allowed est (r :: rs) chosen p (est o + t)

/-- Every plan the search can reach is worth at most the sum of its local estimates. -/
def Admissible (allowed : List α → α → Bool) (est : α → Int) (V : List α → Int)
    (rooms : List (List α)) : Prop :=
  ∀ p t, Completes allowed est rooms [] p t → V p ≤ t

variable {allowed : List α → α → Bool} {est : α → Int} {V : List α → Int}

/-! ## Lemmas -/

theorem le_bestOf : ∀ {l : List α} {o : α}, o ∈ l → est o ≤ bestOf est l
  | [], _, h => nomatch h
  | [_], _, h => by
    cases h with
    | head => simp [bestOf]
    | tail _ h' => exact nomatch h'
  | _ :: _ :: _, _, h => by
    rw [bestOf]
    cases h with
    | head => exact le_imax_left _ _
    | tail _ h' => exact Int.le_trans (le_bestOf (est := est) h') (le_imax_right _ _)

/-- The stock-free bound never underestimates what the remaining bedrooms can add. -/
theorem le_bound {rooms : List (List α)} {chosen p : List α} {t : Int}
    (hc : Completes allowed est rooms chosen p t) : t ≤ bound est rooms := by
  induction hc with
  | done => simp [bound]
  | step o ho _ _ ih =>
    have := le_bestOf (est := est) ho
    rw [bound]; omega

theorem foldl_ge {f : Int → α → Int} (hf : ∀ b o, b ≤ f b o) :
    ∀ (l : List α) (b : Int), b ≤ l.foldl f b
  | [], b => Int.le_refl b
  | o :: os, b => by
    rw [List.foldl_cons]; exact Int.le_trans (hf b o) (foldl_ge hf os (f b o))

theorem foldl_ge_of_mem {f : Int → α → Int} (hf : ∀ b o, b ≤ f b o) {x : Int} {o : α}
    (hx : ∀ b, x ≤ f b o) : ∀ (l : List α) (b : Int), o ∈ l → x ≤ l.foldl f b
  | [], _, h => nomatch h
  | _ :: ys, b, h => by
    rw [List.foldl_cons]
    cases h with
    | head => exact Int.le_trans (hx b) (foldl_ge hf ys _)
    | tail _ h' => exact foldl_ge_of_mem hf hx ys _ h'

theorem foldl_inv {f : Int → α → Int} {P : Int → Prop} :
    ∀ (l : List α) (b : Int), (∀ b o, o ∈ l → P b → P (f b o)) → P b → P (l.foldl f b)
  | [], _, _, hb => hb
  | o :: os, b, hstep, hb => by
    rw [List.foldl_cons]
    exact foldl_inv os (f b o) (fun b' o' h' => hstep b' o' (List.Mem.tail _ h'))
      (hstep b o (List.Mem.head _) hb)

/-- The search never forgets a plan it has found. -/
theorem le_bnb : ∀ (rooms : List (List α)) (chosen : List α) (acc best : Int),
    best ≤ bnb allowed est V rooms chosen acc best
  | [], _, _, _ => by rw [bnb]; exact le_imax_left _ _
  | r :: rs, chosen, acc, best => by
    rw [bnb]
    -- `split`, not `rw [if_pos _]`: a rewrite would try to close `best ≤ best` itself.
    split
    · exact Int.le_refl _
    · apply foldl_ge
      intro b o
      dsimp only
      split
      · exact le_bnb rs _ _ _
      · exact Int.le_refl _

/-! ## The search finds the best plan -/

/--
Soundness of the cut: a plan reachable from here, worth at most the
estimates so far plus its own, is worth at most what the search returns.
-/
theorem bnb_sound {rooms : List (List α)} {chosen p : List α} {t : Int}
    (hc : Completes allowed est rooms chosen p t) :
    ∀ acc best, V p ≤ acc + t → V p ≤ bnb allowed est V rooms chosen acc best := by
  induction hc with
  | done => intro _ best _; rw [bnb]; exact le_imax_right _ _
  | @step r rs chosen p t o ho ha hc ih =>
    intro acc best hv
    have hb := le_bound (Completes.step o ho ha hc)
    rw [bnb]
    by_cases h : acc + bound est (r :: rs) < best
    · rw [if_pos h]; omega
    · rw [if_neg h]
      refine foldl_ge_of_mem ?_ ?_ r best ho
      · intro b o'
        dsimp only
        split
        · exact le_bnb rs _ _ _
        · exact Int.le_refl _
      · intro b
        dsimp only
        rw [if_pos ha]
        exact ih (acc + est o) b (by omega)

/-- What the search returns is the seed or the value of a plan it could reach: it invents nothing. -/
theorem bnb_attained : ∀ (rooms : List (List α)) (chosen : List α) (acc best : Int),
    bnb allowed est V rooms chosen acc best = best ∨
    ∃ p t, Completes allowed est rooms chosen p t ∧ bnb allowed est V rooms chosen acc best = V p
  | [], chosen, _, best => by
    rw [bnb]
    rcases imax_cases best (V chosen) with h | h
    · exact Or.inl h
    · exact Or.inr ⟨chosen, 0, Completes.done chosen, h⟩
  | r :: rs, chosen, acc, best => by
    rw [bnb]
    by_cases h : acc + bound est (r :: rs) < best
    · rw [if_pos h]; exact Or.inl rfl
    · rw [if_neg h]
      apply foldl_inv (P := fun b => b = best ∨
        ∃ p t, Completes allowed est (r :: rs) chosen p t ∧ b = V p)
      · intro b o ho hb
        dsimp only
        by_cases ha : allowed chosen o = true
        · rw [if_pos ha]
          rcases bnb_attained rs (o :: chosen) (acc + est o) b with h' | ⟨p, t, hc, h'⟩
          · rw [h']; exact hb
          · exact Or.inr ⟨p, est o + t, Completes.step o ho ha hc, h'⟩
        · rw [if_neg ha]; exact hb
      · exact Or.inl rfl

/--
**The independent proof is exact.** If every plan is worth at most the sum
of its local estimates, the search started from a seed `best` returns a
value that no reachable plan beats, and that is the seed or the value of
one of these plans.
-/
theorem bnb_optimal {rooms : List (List α)} (hadm : Admissible allowed est V rooms) (best : Int) :
    (∀ p t, Completes allowed est rooms [] p t → V p ≤ bnb allowed est V rooms [] 0 best) ∧
    (bnb allowed est V rooms [] 0 best = best ∨
      ∃ p t, Completes allowed est rooms [] p t ∧ bnb allowed est V rooms [] 0 best = V p) :=
  ⟨fun p t hc => bnb_sound hc 0 best (by have := hadm p t hc; omega),
   bnb_attained rooms [] 0 best⟩

/--
When the value is exactly the sum of the local estimates, as
`hasIndependentReceptions` intends, the hypothesis holds.
-/
theorem admissible_of_decomposes {rooms : List (List α)}
    (hdec : ∀ p t, Completes allowed est rooms [] p t → V p = t) : Admissible allowed est V rooms :=
  fun p t hc => by have := hdec p t hc; omega

/-! ## Without the hypothesis

The level 1 counterexample in miniature. Offers are numbered: bedroom A
offers 0 (nothing) or 1, estimated at 0 and 3; bedroom B offers 2 (nothing)
or 3, estimated at 0 and 5, but offer 3 is really worth 10: its estimate
comes from a cache filled when the hotel was a beginner one. A plan worth 9
is already known. The bound, 3 + 5 = 8, is below 9: the search stops at
once, and never values the plan worth 13.
-/

/-- The plans, latest offer first: `[3, 1]` gives A offer 1 and B offer 3. -/
def miniValue : List Nat → Int
  | [3, 1] => 13
  | [2, 1] => 3
  | [3, 0] => 10
  | _ => 0

def miniRooms : List (List Nat) := [[0, 1], [2, 3]]

/-- Offer 3 cached at 5 instead of its true 10. -/
def cachedEstimate : Nat → Int
  | 1 => 3
  | 3 => 5
  | _ => 0

/-- The same offers, estimated at what they are worth. -/
def trueEstimate : Nat → Int
  | 1 => 3
  | 3 => 10
  | _ => 0

-- 9: the plan worth 13 is cut. `Admissible` fails: that plan is worth more than 3 + 5.
#eval bnb (fun _ _ => true) cachedEstimate miniValue miniRooms [] 0 9
-- 13: with estimates that never undervalue a plan, the search finds it.
#eval bnb (fun _ _ => true) trueEstimate miniValue miniRooms [] 0 9

end CroqueMotel
