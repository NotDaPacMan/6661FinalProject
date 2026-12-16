# Source notes: Dual Simplex Method

Two books in this folder:

| Short name | Full reference | File | Page numbering used below |
|---|---|---|---|
| **[N]** | A. Nemirovski, *Introduction to Linear Optimization*, World Scientific (ms. dated May 7, 2023). Lecture-notes-based text for ISyE 6661. | `WSbook.pdf` | **Printed** page numbers (printed = PDF page − 14 in the main matter). |
| **[T]** | C. A. Tovey, *Linear Optimization and Duality: A Modern Exposition*, CRC Press. | `Linear optimalization and duality _ a modern exposition -- Craig A Tovey` (a PDF without the extension) | The PDF (an e-book rendering) has **no printed page numbers**, so cite **PDF page** ("p. 239 of 700"). |

Extraction: `pdftotext -layout` worked for both. [N] came out cleanly. [T] lost every Greek letter (π, ρ, θ, …) and its tableaux in §6.2.1 are images, so I rendered PDF pp. 240–249 of [T] to PNG and read those pages directly.

---

## 1. Where each topic lives

| Topic | [N] Nemirovski | [T] Tovey |
|---|---|---|
| LP duality theorem | §3.2.2 Thm 3.3, p. 182 | §2.1 Thm 2.1.1 (weak), Thm 2.1.3 (strong), PDF pp. 76–78 |
| Complementary slackness / optimality conditions | §3.3.1 Prop 3.4, p. 185; standard-form version Prop 4.1, §4.2.1, p. 242 | §2.1 Cor 2.1.2 and Def 2.2, PDF p. 76; Cor 2.1.4, p. 78; slack-variable form Def 2.4, p. 82 |
| Geometry of a primal–dual pair | §3.3.2, p. 186; recalled at the start of §4.3.5, p. 263 | §5.1 (the "cone of binding constraints" picture, Fig 5.4), PDF pp. 191–200; §6.2.1, Figs 6.4 and 6.8 |
| Basic solutions, primal/dual feasibility of a basis | §4.2.2, pp. 243–248 (items A–E; item C on certifying optimality via the dual basic solution, p. 246) | §5.1, PDF pp. 191–193; Table 5.1, p. 199 |
| Primal simplex (for comparison) | §4.3.1–4.3.2, pp. 248–258 | §5.1 Table 5.1, PDF p. 199; §5.3 full tableau, p. 208 |
| **Dual simplex: step and ratio test** | **§4.3.5, §4.3.5.1, pp. 263–268** | **§6.2, PDF pp. 239–242** |
| Dual simplex: convergence/termination | §4.3.5.2 Cor 4.2, p. 268 | §6.2, last paragraphs, PDF p. 242 |
| Worked dual simplex examples | §4.3.5.1 "Numerical illustration", pp. 266–268 (terminates with **infeasibility**) | §6.2 example (6.1)–(6.3), PDF pp. 240–241 (min 40x₁+50x₂, 2-D); §6.2.1 Fig 6.7, PDF p. 248 (dual simplex run on the dual of max 3x₁+5x₂, side by side with primal simplex) |
| Dual simplex = primal simplex on the dual | §4.3.5, p. 264 (geometrically the same, algebraically not, since primal plane is given by equations and the dual plane parametrically) | §6.2, PDF p. 239 ("conceptually the same… computationally… not precisely the same"); §6.2.1 runs both, PDF pp. 242–252; Problem 23, PDF p. 271 |
| Warm start / sensitivity | §4.3.6, pp. 269–271 (new variable; change c; change b → DSM; nonbasic column; **new equality constraint → DSM**, §4.3.6.5); §3.3.5 Opt(c,b) as a function, p. 201 | §7.2, PDF pp. 285–286 (changed c → primal; changed b → dual; **added constraint → dual**; added variable → primal) |
| Cutting planes / branch-and-bound motivation | §4.3.6 opening, p. 269 (branch and bound) | §6.2, PDF p. 239, incl. footnotes 2–3 |
| Degeneracy | §4.2.2 item B, pp. 245–246 (primal and dual degeneracy); §4.3.5.2 p. 268 | §4.4.1 PDF p. 177; §5.2 p. 201; §6.2 (optimal tableau (6.3) is primal degenerate, which means multiple dual optima), p. 241; §8.1.2 p. 307 |
| Cycling and anti-cycling | §4.3.3, pp. 258–262 (lexicographic rule, proof; Bland's rule p. 261); DSM version only mentioned, p. 268 | §5.2.1 perturbation/lexicographic, PDF p. 202; §5.2.2 Bland, p. 206; Beale's cycling example was built on the dual simplex, p. 202; Problem 21 (perturbation for dual simplex), p. 271 |
| Practical use (primal vs dual vs barrier) | Preface; §4 intro | §3.5 PDF p. 141 (when dual simplex is faster or slower); §6.2 p. 239; §6.6 p. 265 |
| Exercises usable as practice | Ex 4.3 (which of 4 DSM tableaux is right, then finish), pp. 273–274 | §6.8 Problems 4, 5, 8, 23, 24, PDF pp. 269–271 |

---

## 2. Notation comparison

| Item | [N] Nemirovski | [T] Tovey |
|---|---|---|
| Standard form | **max** cᵀx s.t. Ax = b, x ≥ 0 (4.1) | **min** c·x s.t. Ax = b, x ≥ 0 (Ch 5); in duality chapters the "canonical" primal is min c·x, Ax ≥ b, x ≥ 0 (2.1) |
| Dual | min bᵀy s.t. c − Aᵀy ≤ 0 (4.3) | max b·π s.t. πᵀA ≤ cᵀ (Ch 5) / Aᵀπ ≤ c, π ≥ 0 (Ch 2) |
| Dual variable letter | y (also λ in §4.3.5) | π (dual slacks also π, e.g. π₃, π₄ in §6.2.1) |
| Basis | index set **I** = {i₁,…,i_m}; matrix A_I; nonbasic = "j ∉ I" | index set **𝔹** (blackboard B), nonbasic **ℕ**; matrix B = A_{:,𝔹} |
| Basic solution | x^I = (x_I = A_I⁻¹b, x_{-I}=0); y^I = A_I⁻ᵀ c_I | x_𝔹 = B⁻¹b; π = c_𝔹ᵀB⁻¹ |
| Reduced costs | c^I = c − Aᵀy^I; optimal when **c^I ≤ 0** (max) | ρ_j (in Table 5.1) = c_j − c_𝔹ᵀB⁻¹A_{:,j}; optimal when **≥ 0** (min) |
| Tableau layout | Row 0: [ −c_Iᵀx_I \| c^I₁ … c^I_n ]; rows: [ x_{i_ℓ} \| (A_I⁻¹A)_ℓ ]. **RHS column on the left.** Row 0 holds the reduced costs themselves. | Full tableau includes an objective variable x₀: Row 0: [ 1 \| −c (updated) \| obj ]; **RHS on the right.** Row 0 holds the **negatives** of the reduced costs for a min (e.g. −40, −50 in (6.1)); the corner is the objective value itself. |
| DSM leaving row | any ℓ with x_{i_ℓ} < 0 ("pick one") | most negative basic variable (default), but any negative one is "perfectly legal" |
| DSM ratio test | t* = min over p_j < 0 of c^I_j / p_j (both negative, so the ratio is ≥ 0) | min over pivot-row entries < 0 of \|row 0 entry\| / \|pivot-row entry\| ("40/4 vs 50/3") |
| Pivot element sign | p_j < 0 | "pivot term must be strictly negative" |
| Infeasibility test | all pivot-row entries ≥ 0, giving a dual improving ray λ(t)=λ+tA_I⁻ᵀe_ℓ | no negative entry in the pivot row, so the row is a contradictory equation; in the dual it is a ray of unboundedness |

### Notation chosen for the site

**Minimization standard form (Tovey's form) with Nemirovski's row 0 sign convention:**

- Primal (P): min cᵀx s.t. Ax = b, x ≥ 0. Dual (D): max bᵀy s.t. Aᵀy ≤ c (y free); dual slacks s = c − Aᵀy ≥ 0.
- Basis index set **B**, nonbasic set **N**, basis matrix **A_B**; x_B = A_B⁻¹b; yᵀ = c_Bᵀ A_B⁻¹.
- Reduced costs **c̄_j = c_j − yᵀA_j** (= dual slack s_j). Dual feasibility ⇔ c̄ ≥ 0.
- Tableau: row 0 = [ c̄₁ … c̄_n | −z ], rows i = [ ᾱ_{i1} … ᾱ_{in} | x_{B(i)} ], with ᾱ = A_B⁻¹A. RHS on the right.
- Dual simplex: leaving row r = argmin x_{B(i)} (most negative; ties broken by smallest variable index). Entering column k = argmin { c̄_j / |ᾱ_{rj}| : ᾱ_{rj} < 0 } (ties broken by smallest index).

**Why:**
1. The assignment wants "the reduced costs stay nonnegative (optimal sign)" and "most negative x_B". That is the min-form convention, and it is what most graduate courses and solvers (and Tovey's Ch 5–6) use.
2. Row 0 holds **c̄ itself**, not −c̄ (Tovey's x₀ device): "dual feasible ⇔ row 0 ≥ 0" can then be read off directly, and both ratios in the test are nonnegative numbers. The −z corner falls out of ordinary row operations, which is why Nemirovski (and Bertsimas–Tsitsiklis) use it.
3. "B/N" is the notation the assignment itself uses, and it is easier to type and read than I or 𝔹/ℕ.
4. "y" rather than π, because the site also uses π-free geometry text and y is the more common letter in graduate texts. Notation boxes on the site will map back to each book (I ↔ B, π ↔ y, Nemirovski's max form ↔ our min form by c ↦ −c).

When a book example is reproduced, it is converted to this notation (e.g. Nemirovski's max-form illustration becomes min with c̄ multiplied by −1; Tovey's row 0 is negated).

---

## 3. Main points from each book

### [N] Nemirovski
- **Geometric framing (§4.3.5, p. 263):** a primal–dual pair is two affine planes, M_P = {x : Ax = b} and M_D = {Aᵀy − c}, whose directions are orthogonal complements. Solving the LP means finding nonnegative, mutually orthogonal points in them. PSM keeps x ≥ 0 and drives s ≥ 0; DSM keeps s ≥ 0 and drives x ≥ 0.
- **Why DSM deserves its own algorithm (p. 264):** geometrically it is just PSM with the roles swapped, but algorithms work with algebraic representations, and the primal plane is given by *equations* while the dual plane is given *parametrically*. This is the cleanest statement of "same pivots, different arithmetic."
- **Proof of the ratio test (§4.3.5.1, pp. 264–266):** move the dual along y(t) = y + t·A_B⁻ᵀe_r. The dual objective changes by t·x_{B(r)}, so with x_{B(r)} < 0 it improves (for max-form primal, "reduces"). Each nonbasic reduced cost changes linearly: c̄_j(t) = c̄_j − t·p_j, where p_j is the pivot-row entry. Reduced costs with p_j ≥ 0 never lose their sign, which gives the unboundedness/infeasibility certificate. Otherwise t* = min ratio is the largest step that keeps dual feasibility. He also proves the new index set is a basis, because p_j ≠ 0. **This is the proof the site will use for Section 3**, translated to min form.
- **Convergence (§4.3.5.2, Cor 4.2):** finite under dual nondegeneracy; otherwise needs anti-cycling rules, which he only cites (Bertsimas–Tsitsiklis).
- **Warm start (§4.3.6):** systematic list of which perturbations preserve which half of optimality. A b-change keeps dual feasibility, so run DSM. A c-change keeps primal feasibility, so run PSM. A new equality row gets a dual-ray construction to make the old basis plus one index dual feasible (§4.3.6.5).
- **Exercise 4.3** is an excellent "spot the invalid DSM tableau" problem.

### [T] Tovey
- **Motivation (§6.2, p. 239):** "In practice, the dual simplex method is used far more often than the primal." Two reasons: it is usually faster from scratch (no satisfying theory why), and integer programming repeatedly adds a constraint that cuts off the current optimum. **Footnotes 2–3** add nuance: theoretically the old basis is one variable short after adding a row, and in practice the cut is usually a *bound change* handled by the bounded-variable simplex, so no new row appears.
- **Ratio-test derivation by example (p. 241):** shows that the *wrong* entering choice makes a reduced cost negative (−20), then says "with hindsight… the smaller of the two ratios." This is intuition-first; the site pairs it with Nemirovski's proof.
- **Leaving-row choice is free (p. 241):** he deliberately does not take the most negative row in the second iteration and finishes in 2 pivots instead of 3 (verified below).
- **Degenerate optimum ⇒ multiple dual optima (p. 241).**
- **Infeasibility (p. 242):** a row with nonnegative coefficients and negative RHS is a contradiction, and in the dual it is a ray of unboundedness.
- **§6.2.1 side-by-side example (pp. 242–252):** max 3x₁+5x₂ s.t. x₁+2x₂ ≤ 32, x₁+x₂ ≤ 20. Primal simplex on the primal and dual simplex on the dual visit corresponding bases. He also gives the **cone picture**: at each basis, c is written as a combination of vectors orthogonal to the binding constraints, and the basis is dual feasible iff the weights are ≥ 0 (Figs 6.4, 6.8). Warning: never pair x₁ with π₁; complementary pairs are (original variable, other side's slack).
- **Sensitivity (§7.2):** a one-paragraph-per-case recipe (changed b → dual; added constraint → dual; changed c / added variable → primal), and "warm start… typically reduces computational effort by an order of magnitude."
- **Practice (§3.5, §6.6):** dual simplex is often faster; it is slow with many more columns than rows or heavy dual degeneracy. The tableau method is numerically unstable beyond ~25–30 rows, which is why real codes use revised simplex/LU.

---

## 4. Where the books differ, or one explains better

| Issue | [N] | [T] | Resolution on the site |
|---|---|---|---|
| Max vs min standard form | max, optimal c̄ ≤ 0 | min, optimal c̄ ≥ 0 | Use **min** (matches the assignment's "nonnegative reduced costs"). Convert [N]'s examples. |
| Row 0 sign | row 0 = c̄ | row 0 = −c̄ (because of x₀) | Use row 0 = c̄ (§2 above). |
| Which negative row leaves | any negative row ("pick one") | most negative by default, but any is legal | Default to **most negative** (assignment spec). The stepper also offers **"choose any negative row"**, and the Tovey example shows that his choice is shorter. |
| Why the ratio test works | full proof via the dual ray y(t) | worked by example | Intuition from [T], then the full proof from [N] (rewritten for min form, no "clearly"). |
| Adding a constraint | adds an **equality** row; needs a dual-ray step to build a dual feasible basis (§4.3.6.5) | adds an **inequality**; its slack simply becomes basic (§7.2), and footnote 3 notes solvers treat cuts as bound changes | The demo adds an inequality with a new basic slack ([T]'s approach, which is what branch-and-bound/cutting planes do). A note explains [N]'s equality-row variant. |
| Anti-cycling for DSM | lexicographic/Bland proved for PSM only; DSM "admits" such rules | Beale's cycling example was dual simplex; perturbation for DSM left as Problem 21 | Brief section: state Bland's rule adapted to DSM (smallest-index leaving row among negatives; smallest-index entering among ties) and the dual-lexicographic idea. Neither book proves the DSM version, and the site says so. |
| "DSM = PSM on the dual" | "nothing but" geometrically, not algebraically | "conceptually the same… computationally not precisely the same" | They agree. The site shows the pivot correspondence numerically on [T]'s §6.2.1 example. |

### Errors found in the sources (checked with exact rational arithmetic and scipy)
1. **[T] tableau (6.2), PDF p. 241:** the x₁ row's RHS is printed **−22.5**, but it must be **+22.5** (= −90/−4). The other rows and tableau (6.3) are correct. The site shows the corrected value with a footnote.
2. **[T] §6.2.1, PDF p. 248:** "(3,5) is not in the cone … of (−1,0) and (0,1)" should read (0,−1), as the next equation makes clear. This is a minor typo.
3. Verified that [T]'s §6.2 example under the **most-negative** rule takes **3** pivots: (0,0) → (22.5, 0) → (405/29, 330/29) → (0, 30), z* = 1500. Tovey's look-ahead path takes 2. Both end at the same degenerate optimum (x₁ = 0 basic). scipy: x* = (0, 30), z* = 1500.
4. Verified [N]'s §4.3.5.1 illustration: one pivot (x₅ leaves, x₁ enters, ratios 1/2 vs 1), then the x₆ row = −21 with all coefficients ≥ 0, so the LP is infeasible. scipy/HiGHS agrees (status 2, infeasible).
5. Verified [T]'s Fig 6.7 dual tableaux: 0 → 80 → 84, final π = (2, 1). This matches the primal optimum (8, 12), z* = 84.

---

## 5. Examples planned for the site

| ID | Source | Used in |
|---|---|---|
| **E1** | [T] §6.2: min 40x₁+50x₂ s.t. x₁+2x₂ ≥ 60, −3x₁+5x₂ ≥ 15, 4x₁+3x₂ ≥ 90, x ≥ 0 | Main 2-D plot + tableau stepper (Sections 2, 3, 6, 7) |
| **E2** | [T] §6.2.1: max 3x₁+5x₂ s.t. x₁+2x₂ ≤ 32, x₁+x₂ ≤ 20, x ≥ 0 | Section 5 side-by-side (dual simplex on the dual vs primal simplex on the primal); base LP for the add-a-cut demo |
| **E3** | [N] §4.3.5.1 illustration (converted to min form) | Section 4 (infeasibility ⇒ unbounded dual ray) |
| **E4** | Adapted: E2 plus cuts / branching bounds (x₂ ≤ 10, etc.) and RHS changes | Section 1 + add-a-cut demo |
| Practice | [N] Ex 4.3; [T] §6.8 Problems 4, 5; variants of E1/E2 | Section 10 |
