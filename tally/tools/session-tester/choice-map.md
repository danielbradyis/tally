# From the tester's answers to Tally's test choice (step 1, 11 November 2026)

The specification for `choice.js`, `choose()`. Each tester answer feeds one input of the copy of `decide()`
(`wizard.js`, copied 11 November 2026). "Row" is a row of `decide()`; "C32", "C35", "C38" and "C43" are rows of
`tally/docs/design/2026-11-05 Test coverage.md`, never bare numbers. Plan: `tally/docs/design/2026-11-11 Test choice,
dummy data and power in the session tester (plan for Daniel).md`, step 1.

## The inputs

| decide() input | Tester answer | Value |
|---|---|---|
| `question` | `o_differs` yes; main measure's kind (`o_measures`, or `o_kind` when the pack says "ask") | `surv` for a time until something happens, else `compare` |
| `kind` | main measure's kind | number: continuous; count: counts; score: ordinal; yes or no: binary; category: categories |
| `design` | `o_cross` | both: paired; one: independent; not decided: independent (stated as assumed) |
| `factors` | `q_sex` yes, or `q_second` yes | two; otherwise one (`q_sex` "take sex into account" or "not sure" is C32 below, never a second factor) |
| `x.k` | `o_amounts` | one: 2; different amounts or other things: 3 (assumed, stated); not decided: 2 (stated); crossover: 2 |
| `growth` | `q_zero`, `q_zero_what` (job J, below) | yes only for a number always above zero and none of the listed kinds |
| `focus` | not asked | averages (stated) |
| `exposure` | not asked | each count covers the same time or area (stated) |
| `contrast` | `o_amounts` (11 November 2026) | different amounts: each against the side without it (`control`); other things: every pair; the overall test is given as well and is not a gate (section "Three or more sides") |
| `covariates` | not asked | none |
| `x.outcomes` | kind category | 3 categories (stated); otherwise 2 |
| `x.positive` | the dummy data | every value above zero or not (matters only for logs, which are not reached) |

## The three added rows

| Added row | When | Then |
|---|---|---|
| C35, the end value allowing for the start value (ANCOVA) | `o_when` at the start and end, or repeated with `q_course` "the last reading"; a number; one thing varied; not a crossover | ANCOVA: end on side and start |
| C38, one value per holder | `o_reach` shared, or the pack always shares (`design().unitsShared`), with at least 2 holders on each side | Mean (number), mean also for a count or score (a median until 12 November 2026; see `pipeline/tally-v1/QUESTIONS.md`) or share with a yes (yes or no) per holder, then the usual row; with C35, the holder means of start and end go into the ANCOVA |

## Routes that switch to the linear mixed model (when l2-mixed is built) (16 November 2026)

Tally's engine has no linear mixed model yet, so the routes below average, summarise, leave out or refuse. Each is
valid today, or says why it is not. None is the permanent answer. The mixed model is planned for version 1 as spec
step `l2-mixed` (MASTER_SPEC TA-E-6, TA-G1-6, TA-G1-7, TA-G2-3): REML, random intercepts on one or more grouping
terms, nested or crossed, with Kenward-Roger or Satterthwaite df (Kenward-Roger as the default is a Proposal of 16
November 2026 in TA-E-6). TA-E-6 puts random slopes and covariance structures over time after version 1, so they are
marked "later, not v1" here. Nothing in this section changes what the tester does today.

Each row carries one label, by one rule (round 1 review, 16 November 2026). The model **REPLACES** a route only where
today's route stops, refuses, leaves out holders or subjects, or is biased; the route goes once the model passes
validation. Leaving out a subject because a reading was lost is complete case, the primary analysis by Statistics
policy 5.1 point 4, and does not count as leaving out. Everywhere else the model is a **SENSITIVITY** analysis, shown
beside the summary, never instead of it (Statistics policy 5.2 and 5.5; TA-G1-6). **Neither** (in v1): the route needs
more than a linear mixed model with random intercepts; it stays as it is, with its sentence (refused, or the summary
as the result with no model beside it), and the model it needs is named in the last column. Policy 5.1 point 5 allows one
sensitivity analysis per primary result: where the declared reason for losses is possibly related, the tipping point
(policy 5.3) stays the sensitivity and the model is not added as a second one. A two-period crossover with an
incomplete subject keeps complete pairs as the result, with the model as the sensitivity (Senn 2002, from memory).
Where a holder has more than one subject of a kind (sex, group), the model adds a holder-by-kind term such as
`(1 | holder:sex)`; these are still random intercepts, so they are in v1. `y` is the subject's reading, `side` what
is given.

| Route today | The facts that reach it | With the mixed model | What stays | Beyond random intercepts |
|---|---|---|---|---|
| "The three added rows", C38 "one value per holder" (with C35; and C32 "Shared holders, every holder one sex": C38, then C32) | `o_reach` shared or `design().unitsShared`, 2 or more holders a side; with `o_when` start and end, C35; with sex or blocks, C32 | SENSITIVITY. Every subject's value, the holder as a random intercept: `y ~ side [+ start] [+ sex + block] + (1 \| holder)`, shown beside the summary (policy 5.2, unit summaries; TA-G1-6) | The holder mean stays the result. With equal numbers in every holder it gives the same test as the model with a holder term, with no subject-level terms (such as start or sex measured per subject) and a between-holder variance above zero (Murtaugh 2007, from memory) | A count or a yes or no per subject (today the mean or share per holder): a generalised mixed model (GLMM), later, not v1. A score: an ordinal mixed model, later, not v1 |
| C32, "Shared holders, both sexes in a holder": the mean of the two sex means (also litters, "Both sexes in a litter"; job N, "Both sexes in each holder, a count or a score") | Shared holders or litters, `o_sex` both, sexes not kept apart, `q_sex` "take sex into account" or "Not sure" | SENSITIVITY. `y ~ side + sex + (1 \| holder) + (1 \| holder:sex)` (the last term only where some holder has more than one subject of a sex) on every subject, shown beside the summary | The mean of the two sex means stays the result. Equal sexes in every holder: it equals the plain mean and the whole-plot test of the split plot (the file's choice (b), "Choices made while building") | Counts and scores: GLMM or ordinal mixed model, later, not v1 |
| Job W, `splitsex` (C34): "Welch on one value per holder ... the interaction by Welch on the female-minus-male difference ... holders with one sex only left out" | `q_sex` yes, `sexApart` false, more than 1 to a holder, a number, two sides, nothing else allowed for, no readings over time | REPLACES where any holder holds one sex only (today it is left out); SENSITIVITY where every holder holds both. The split plot as one model: `y ~ side * sex + (1 \| holder) + (1 \| holder:sex)`; side is tested in the holder stratum, side by sex inside holders; holders with one sex are kept | Every holder holding both sexes: the two Welch tests stay the result. They equal the whole-plot and sub-plot tests of the same model approximately (exactly only in the pooled form), and Welch also allows a different spread on each side. A holder with one sex only: nothing stays | A different holder spread for each side: later, not v1 |
| C32 evidence, "Both sexes inside one holder": "A holder with one sex only, among holders with both ... the analysis stops and says a model with the holder as a random term is needed" | Shared holders, sexes mixed, at least one holder with one sex only | REPLACES the stop. `y ~ side + sex + (1 \| holder) + (1 \| holder:sex)` (the last term only where some holder has more than one subject of a sex) on every subject, all holders kept | Nothing: the stop goes | None |
| Job W, "The same with a score, a count, a yes or no, three sides, a block, or readings over time" (sex averaged, its interaction not tested); "Not done: the split-plot for ..." | As the row above, with one of those | Numbers with three sides or a block: REPLACES "not tested" for the interaction, with `y ~ side * sex [+ block] + (1 \| holder) + (1 \| holder:sex)`. Readings over time: SENSITIVITY, `y ~ side * sex * time + (1 \| holder) + (1 \| holder:sex) + (1 \| subject)` (the holder-by-sex term only where some holder has more than one subject of a sex) | The averaged value per holder stays the result for the side | Scores, counts, yes or no: GLMM or ordinal mixed model, later, not v1. A covariance over time: later, not v1 |
| "Litters, pools ...", "Pools inside shared holders": "its value is the mean of its pooled readings" | `s_pool_any` yes, the pool smaller than a holder, `s_pool_per` | SENSITIVITY. `y ~ side + (1 \| holder)` on every pooled reading, shown beside the summary | The holder mean stays the result. Equal pools in every holder: it gives the same test, with no pool-level terms and a between-holder variance above zero (Murtaugh 2007, from memory) | None |
| "Litters, pools ...", the litter or father as the unit: "One value per litter (C38)"; "with several, his value should be the mean of his litters' means" (Not done 3: one litter each assumed) | `s_parent` mother, both or father; `s_parent_n` | Litter: SENSITIVITY, `y ~ side + (1 \| litter)`, shown beside the litter means (TA-G1-6). A father with several litters: REPLACES the assumption of one litter each, with `y ~ side + (1 \| father/litter)` (nested) | Litter means then a t test have nearly the power of a mixed model (Lazic and Essioux 2013, as the file cites), so the litter mean stays the result for mothers, and for fathers with one litter each | Counts or a yes or no per offspring: GLMM, later, not v1 |
| "Litters, pools ...", Choices, "Litters sharing cages": "mixing sides, unfair; cross-fostering needs a model Tally lacks" | Litters (`s_parent`) with shared holders (`o_reach` shared) | Litters of different sides sharing a cage, or cross-fostered: REPLACES the caution, with `y ~ side + (1 \| litter) + (1 \| cage)` (crossed intercepts). Each cage holding litters of one side only, and each litter wholly in one cage: SENSITIVITY, `y ~ side + (1 \| cage/litter)` (nested), the cage the higher cluster within the side. A litter split over cages: as litters of different sides sharing a cage (crossed, `y ~ side + (1 \| litter) + (1 \| cage)`, REPLACES) | Each cage holding litters of one side only, and each litter wholly in one cage: the cage is the higher cluster within the side, so one value per cage (C38) stays the result; with fewer than 2 cages on a side there is no valid test, and Tally says so | None for numbers |
| Job N, "Holders with a time until or a category": refused, "a frailty model or robust variance ... is needed"; litters: "No test (no frailty or random-effect model in Tally)" | Shared holders or litters, the main result a time until or a category | Neither in v1: not covered by a linear mixed model, so it stays refused in v1, with its sentence | The refusal, with the reason | Frailty (or robust variance) for a time; GLMM for a category: later, not v1 |
| "Tied to one side", "The level is the unit: one value for each" (C38); job D, several places on each side ("one value per place from all its subjects"; with holders inside places "named in words, no figure") | Fact `tied` with `levels` 2 or more on every side; `s_place_n`, `s_place_n_done` | SENSITIVITY for places alone: `y ~ side + (1 \| place)`, shown beside the place means. REPLACES "named in words, no figure" for holders inside places, with `y ~ side + (1 \| place/holder)` (nested) | The place mean stays the result. Equal numbers in every place: it gives the same test, with no subject-level terms (such as start or sex measured per subject) and a between-place variance above zero (Murtaugh 2007, from memory) | None |
| "Tied to one side", "Some level holds every side, others one side only": the additive model with the level as a term (C32); job D Not done, "places partly shared by both sides" | Fact `tied` with `shared`; a number | SENSITIVITY only, labelled with its assumption, and run only with 5 or more levels in all: `y ~ side + (1 \| level) + (1 \| level:side)`, which also uses the one-sided levels, on the assumption that levels are like a random draw | The C32 result from the shared level, which the reviewers chose because it does not rest on that assumption | None |
| "Tied to one side", "The lot, with each subject as the unit, or fewer than 2 holders a side": "Tally has no model for it" | `s_lot` own with the way round it not taken, no shared holders or fewer than 2 a side | REPLACES the refusal with 2 or more lots on each side: `y ~ side + (1 \| lot)` (the number of lots on each side: universal fact U41a). With one lot a side the lot and the side cannot be told apart: still no test | No test with one lot a side | None |
| Job D, the better set-up 3, stepped wedge: "in words only"; Choices: "Tally has no model for it" | Packs with consent, every place must have it in the end | REPLACES "in words only": `y ~ side + period + (1 \| place)` (Hussey and Hughes 2007, from memory), a test and a power figure | The limits already said (places and time together; the effect can be mixed up with a change over time) | A place-by-period term, or an effect that changes with time: later, not v1 |
| Job J, "Repeats at one go (a number)": "The mean of the valid repeats within each subject ... fewer valid than the minimum and the subject is left out"; Not done, "The mixed model as the sensitivity check for repeats ... is not built" | `s_repeat_any` yes, `s_repeat_which` includes the main result, `s_repeat_n`, `r_minread` | SENSITIVITY (policy 5.2, technical repeats). `y ~ side + (1 \| subject)` on every valid repeat (on the logs on the log scale); a subject below the minimum is kept in this check only | The average stays the result: the minimum of valid repeats is a rule in the plan (policy 5.2 and 5.4), not a gap in the route. Equal repeats: the average gives the same test as the subject-term model, with no repeat-level terms and a between-subject variance above zero (Murtaugh 2007, from memory) | Repeats of another kind (today "Tally would average them first"): GLMM, later, not v1 |
| Job M, `o_who` several, each measuring every one: "The mean per subject is analysed" | `o_who` several, each measuring every one | REPLACES where the subjects a person misses are not spread evenly over the sides (person and side partly mixed up, known from the layout before the results); SENSITIVITY otherwise. `y ~ side + (1 \| subject) + (1 \| person)` (crossed) | Misses spread evenly over the sides: the mean per subject stays the result. Every person measures every one: it gives the same test for the side | None (the agreement figures are separate) |
| "The three added rows", C35 from readings over time: `q_course` "the last reading" (coverage row 40: one summary per individual over time) | `o_when` repeated, `q_course` "the last reading" | SENSITIVITY (policy 5.2, over time; labelled with its stronger correlation assumption). All readings, time as categories: `y ~ side * time + start + (1 \| subject)`, the side difference at the last time; a subject missing its last reading is kept here, not counted as missing | The ANCOVA on the last reading stays the result | A covariance over time without structure (MMRM): later, not v1 |
| Job J, "How fast it changes" (C40): "One least-squares slope per subject ... with holders, the mean slope per holder"; "How fast it changes, other kinds: No test"; Not done, "the mixed model as the sensitivity check for ... rates" | `q_course` "How fast it changes", three or more readings | Neither in v1: none until random slopes (later, not v1). No random-intercept model beside it: with random intercepts alone every subject shares its side's slope, so its test of the slopes is too easily significant | One slope per subject (Matthews and others 1990), the result | Random slopes, `(1 + time \| subject)`, with holders `(1 + time \| holder/subject)`: later, not v1. Other kinds: GLMM, later, not v1 |
| Job J, "A crossover, two conditions": "The period as a term ... (Hills and Armitage 1979; equal to OLS y ~ subject + period + treatment)" (rows 5, 6, 7, 26); job F, a loss takes "both readings in a crossover" | `o_cross` both, two conditions | SENSITIVITY. Numbers (and logs): `y ~ period + condition + (1 \| subject)`, which keeps a subject with one period only, shown beside the result | Complete pairs (Hills-Armitage) stay the result, also when a subject has one period only: that subject gives only between-subject information (Senn 2002, from memory). Scores, counts and yes or no keep their tests | A yes or no: GLMM, later, not v1 |
| Job N, "A crossover with shared holders": "One value per holder under each condition ... Period not allowed for" | `o_cross` both with shared holders (teams, groups) | REPLACES: today's route leaves the period out, which biases the condition estimate when the two orders hold unequal numbers of holders. `y ~ period + condition + (1 \| holder/subject)` adds the period term | Nothing: the paired test without the period goes | A yes or no: GLMM, later, not v1 |
| Job N, "Three or more conditions in turn, a number" (C16), and job J, "A crossover with three or more conditions stays 'later'" (now C16) | `o_cross` both, `o_amounts` different amounts or other things | SENSITIVITY. `y ~ period + condition + (1 \| subject)`, which keeps a subject who misses a period, shown beside C16 | C16 on complete subjects (OLS with the individual, period and condition) stays the result, as for two periods (policy 5.2, within one session: complete units) | Carry-over terms are not assumed, as now. Rows 16 and 27 (Friedman, Cochran's Q): GLMM or ordinal mixed model, later, not v1 |
| Job N, "Three or more in turn: a time or a category; or with shared holders": "Refused, stated" | `o_cross` both, three or more conditions, shared holders | Numbers: REPLACES the refusal, with `y ~ period + condition + (1 \| holder/subject)` | A time or a category stays refused | A time: frailty; a category: GLMM; both later, not v1 |
| Job K, "one group per holder", and "A fixed value" with holders: "one value per holder" | `o_differs` no, `q_aim` groups or a fixed value, shared holders | SENSITIVITY. `y ~ group + (1 \| holder)`; against a fixed value `y - value ~ 1 + (1 \| holder)`. Shown beside the holder means | The holder mean stays the result. Equal numbers per holder: it gives the same test, with no subject-level terms (such as start or sex measured per subject) and a between-holder variance above zero (Murtaugh 2007, from memory) | Counts, a yes or no: GLMM, later, not v1 |
| Job K, "both groups in every holder": "one value per group per holder, then the paired t"; "three groups inside the same holders" refused | `o_differs` no, `n_groups`, both groups in every holder | `y ~ group + (1 \| holder) + (1 \| holder:group)` on every subject. Two groups: SENSITIVITY beside the paired t. Three groups (numbers): REPLACES the refusal ("described") | The paired t on holder values for two groups | Counts and scores: GLMM or ordinal mixed model; a category or time: later, not v1 |
| Job K, with holders: agreement "described, no interval"; Not done, "the limits of agreement for holders (Bland and Altman 2007)"; shares and correlation "described" | `o_differs` no, `n_pair` or `n_share` or `n_fixed`, shared holders | Agreement on numbers: REPLACES "described", with the differences and the holder as a random intercept, `d ~ 1 + (1 \| holder)`, whose two variances give limits that allow for holders (Bland and Altman 2007, from memory) | Shares and correlation stay described | A share across holders: GLMM; a correlation within and between holders: a two-outcome mixed model; both later, not v1 |

**The rule for Tally.** When Tally's `decide()` takes these rules in, every workaround above carries a marker in the
code and in the rule table, with the row of this table and its label: "switches to the mixed model once l2-mixed passes
validation" (REPLACES), "the mixed model is shown beside it once l2-mixed passes validation" (SENSITIVITY) or "waits
for <model in the last column>, not built yet" (Neither).
Tally never says "not possible" for a design the mixed model covers. Until `l2-mixed` passes validation, such a design
gets "needs the mixed model, not built yet", with the reason (which grouping the summary or refusal stands in for),
and never a silent nearest design. A design that needs more than random intercepts (marked "later, not v1" above)
gets the same words with the model it needs named.

## C32: allowing for sex or a block without testing it (added 11 November 2026)

Daniel found that "Sex is taken into account" changed nothing in the test. `decide()` has no such row; coverage row 32
("additive block model", v1 to build) does. It is built here, in the tester only.

**When.** Different ones on each side (not a crossover), one thing varied on purpose, and at least one of:

| What is allowed for | Tester answer | Column in the dataset |
|---|---|---|
| Sex | `o_sex` both, and `q_sex` "No, but take sex into account" or "Not sure" (stated as assumed) | `sex` |
| The delivery | `s_delivery` more than one; done: `s_delivery_done` both in every delivery | `delivery` |
| The repeat of the experiment | `s_runs` repeat it; done: `s_runs_done` both in every repeat | `repeat` |
| The start day | `s_start` several days; done: `s_start_done` both on every day | `start day` |
| The place (room, school, site) | `s_place` more than one; done: `s_place_done` both in every place | the pack's word |
| The person measuring | `o_who` several, each measuring some; done: `s_meas_split` yes | `measured by` |
| The measuring day | `s_mday` several days; done: `s_mday_done` yes | `measuring day` |
| The measuring place | `s_mplace` more than one; done: `s_mplace_done` yes | `measuring place` |
| Where they come from (litter, egg batch) | `q_allow` includes it | the pack's word |

A done study whose answer says each level had one side only (`..._done` "no", `s_runs_done` "split") cannot be
allowed for, and nor can a plan in which what is given "needs one of its own" (place, repeat, delivery, start day,
person, measuring day, time or place, lot) unless the trialist took the way round it ("We can do that", which makes
it a block). Since 12 November 2026 such a study gets no test at all: see "Tied to one side" below. The number of levels is never asked: 2 are used, stated.
Not blocks, and not used: the time of day (`s_mtime`), the lot or batch of what is given (`s_lot`, `s_batch`:
it exists on one side only) and age (`q_allow`: no age is recorded for each one).

**Then.**

| Design | Tally's choice | Label |
|---|---|---|
| A number, no holders | The additive model: value on side and each block, no interaction (ordinary least squares; t and 95% interval for two sides, F for three) | C32 |
| The same with a start value | The same model with the start value as one more term | C32 with C35 |
| Shared holders, every holder one sex (the pack keeps the sexes apart, as mice) | One value per holder (mean, or share with a yes), then the additive model on the holders: sex and every block are terms for the holders | C38, then C32 (with C35) |
| Shared holders, both sexes in a holder (sports, mixed groups) | One value per holder that counts both sexes equally: the mean (or share) of its females and of its males, averaged; then the usual test on those values (row 1, row 8 or C35). Other blocks, if any, are terms for the holders | C38 with C32, then row 1 (or C35, or C32) |
| A count or a score (ranks), a yes or no without holders, a category, a time until | Stratified (job N, 12 November 2026; was: ignored, with a caution): see "Job N" below | C62, C63, C64 |
| Two things varied on purpose (`q_sex` yes or `q_second` yes) | Two-way ANOVA as before; blocks are not added (coverage row 33) and the file says so | row 17, with a caution |
| A crossover | Each one is its own comparison, so its sex and origin cancel; nothing is added, and the file says so | row 5, 7 or 26 |

**Why this model (the evidence).**

- When both sexes are used, the default is to account for sex as a source of variation in the analysis, not to pool
  and ignore it and not to analyse each sex apart: Karp and Reavey 2019, Br J Pharmacol 176:4107-4118 (the default
  wording is quoted in the journal's editorial, Gogos and others 2019, Br J Pharmacol 176:4087, read 11 November
  2026). Splitting the animals over two sexes costs almost no power when sex is a term in the model, and pooling
  with a t test is the error: Phillips, Haschler and Karp 2023, PLoS Biol 21:e3002129 (abstract read 11 November
  2026). The NC3Rs Experimental Design Assistant gives the same advice (sex as a blocking or second factor; from memory,
  not re-read today).
- A factor that was balanced on purpose and then left out of the analysis makes the test too cautious and loses
  power: Kahan and Morris 2012, Stat Med 31:328-340 (abstract read 11 November 2026). The tester's own check shows
  it: at 22 a side, an effect of 0.8 SD and a fifth of the variation between the sexes, the additive model finds the
  effect in 83% of studies and Welch's t test in 76%, with a false-alarm rate of 2.9% in place of 5%
  (`test/power.test.mjs`, "sex-ignored", against an independent NumPy simulation: 82.7%, 75.6%, 2.7%).
- Randomised blocks, analysed with the block as a term and no interaction: Festing and Altman 2002, ILAR J
  43:244-258, the section on formal designs (title and scope checked 11 November 2026; the text itself from memory).
- With shared holders the holder is the unit, so a thing that is the same for a whole holder (its sex, when the
  sexes are housed apart; its room) is a term for the holders, never for the animals in them: Lazic 2016,
  Experimental Design for Laboratory Biologists (Cambridge), and Lazic, Clarke-Williams and Munafo 2018, PLoS Biol
  16:e2005282 (both from memory, not re-read today).
- Both sexes inside one holder: the treatment is given to whole holders and sex varies inside them (a split-plot
  layout). The test of the treatment is the whole-plot test, which is the test on one value per holder; with equal
  numbers of each sex in every holder that value is the plain holder mean. With unequal numbers the plain mean
  would let the mix of sexes pass for a holder difference, so the value is the mean of the two sex means, which
  removes the sex difference whatever the mix. It is a summary of the holder alone, so the holder stays the unit
  (cluster-level summaries: Hayes and Moulton 2017, Cluster Randomised Trials, 2nd edition, chapter on analysis
  by cluster-level summaries; from memory). A holder with one sex only, among holders with both, cannot be put on
  the same footing: the analysis stops and says a model with the holder as a random term is needed.
- No interaction is fitted or tested: the trialist said the question is not whether the effect differs between
  the sexes. The file states the assumption (the same effect in both sexes) under the test.

**The made-up data.** Sex and each block get a real effect, so that ignoring them and allowing for them differ:
0.2 of the variation lies between the sexes (males higher by 0.89 SD) and 0.1 between the two levels of each block
(0.63 SD). These are defaults of the tester with no measured source for their size, flagged in file 2 in capitals;
that sex has an effect at all is the realistic case (Karp and others 2017, Nat Commun 8:15475: sex changed 56.6% of
the numeric traits of wild-type mice; figures from memory). The shares come out of the stated spread, so the SD of
the whole dataset stays the trialist's. File 1 does not say which other things were given an effect (it stays
blind); it no longer says "nothing else has an effect" when something has. The power by simulation uses the same
generator and model, and adds one figure: power if what is allowed for matters not at all, or twice as much.

**Choices made while building (11 November 2026), for the two reviewers to confirm or overturn.**

| Choice | Options weighed | Taken | Why |
|---|---|---|---|
| Both sexes inside one shared holder | (a) plain holder mean; (b) the mean of the holder's two sex means; (c) two values per holder (one for each sex) in a split-plot model; (d) holder means with "share of females" as a term | (b) | (a) lets the mix of sexes pass for a holder difference when numbers are unequal; (c) needs a model with two error terms, which Tally does not have (coverage row 34); (d) spends a degree of freedom on few holders and assumes a straight line. (b) equals (a) and the whole-plot test of (c) when the sexes are balanced, and needs no new machinery |
| "Not sure" on the sex question, both sexes present | ask again; ignore sex; allow for it | allow for it, stated as assumed | The published default (Karp and Reavey 2019); ignoring is the error this work removes |
| A count, a score, a yes or no, a time | a linear model on the raw values; leave the test and say so | leave and say so (replaced on 12 November 2026 by the stratified tests of job N) | Tally compares ranks or tables for these kinds on purpose; the right methods (coverage rows 62, 63) were not built then |
| Size of the made-up sex effect | none; a fifth of the variation; a field-specific figure | a fifth (0.89 SD), a block a tenth | No sourced figure covers every field; it must be large enough to show whether sex is handled, and it is flagged as a default in capitals. Power is also given at none and at twice the share |
| Where the shares come from | on top of the stated spread; out of it | out of it | The trialist's lowest and highest describe everything they see, both sexes included |
| The sex term itself | report its F and p; report only its size | size only, marked "not tested" | The trialist said sex is not a question; a p value would invite one |
| A level tied to one side ("needs a room of its own", cannot be moved) | refuse the test; give it with a caution | refuse (since 12 November 2026; was: give it with a caution) | Daniel's decision on audit item 1, option a; see "Tied to one side" below |

**Checked.** `test/make_refs.py`: statsmodels OLS `y ~ C(side) + C(sex) [+ C(block)] [+ x]`, on holder values made
with pandas where there are holders; 12 cases in `test/analyse.test.mjs` agree to 1e-6. The walk
`test/sports-mixed.json` (women and men in the same teams) reaches "C38 with C32, then row 1"; the mice walk
reaches "C38, then C32 with C35". Power: SciPy's noncentral t
on the residual degrees of freedom and an independent NumPy simulation, `test/power.test.mjs`.

## Tied to one side: no test (12 November 2026)

Audit item 1 (`tally/docs/design/2026-11-11 What Tally collects but does not use (audit).md`). Daniel's decision,
option a: when what is given belongs to one level only of something that cannot be split, Tally gives no test and no
p value. `choice.js` `choose()` applies the rule before anything else; `chooseInner()` is the choice as it was.

**What counts as tied** (`engine.js` `outsideBlocks()`, fact `tied`): `s_place`, `s_runs`, `s_delivery`, `s_start`,
`o_who`, `s_mday`, `s_mtime`, `s_mplace`, `s_lot` = "needs one of its own" with the way round it not taken
(`x_...` = "We cannot do that" or "Not sure"); done studies: `s_place_done`, `s_delivery_done`, `s_start_done`,
`s_mday_done`, `s_mplace_done`, `s_mtime_done`, `s_meas_split` = no, `s_runs_done` = split; and (job M) measured holder
by holder with each holder on one side (`s_morder_done` set, with shared holders). "Not sure" (done) and "Not decided yet"
(plan) are neither tied nor a block: the usual test, with the assumption and a caution (job W, section "Job W" below).

**The rule.**

| Case | Tally's choice | Label |
|---|---|---|
| One level on a side, and no level that holds every side (a room each, a day each, a person each); also a crossover in which one condition always has its own room, day or person | No test, no p value, no interval, no standard error of the difference. The readings are described by side and marked "not separable from" what they are tied to | no test (tied to one side) |
| The number of levels is not known (the tester asks it only for the place, since job D; see below) | One on each side is taken, stated under "Not asked"; so every tied answer the tester's questions can give lands in the row above | no test (tied to one side) |
| Several levels, each with one side only, 2 or more on every side (3 schools get it, 3 do not) | The level is the unit: one value for each, then the usual test (C38). Caution: weak below 4 a side, a rank test cannot reach p below 0.05 below 4 a side, seldom enough below about 8 | C38, then the usual row |
| One side split over several levels, the other in one, none shared (untreated in rooms 1 and 2, treated in room 3) | No test: the side with one level still cannot be told from that level, and how much levels differ would rest on the other side alone | no test (tied to one side) |
| Some level holds every side, others one side only (treated in room 1 only, untreated in rooms 1 and 2), a number, different ones on each side | The additive model with the level as a term (C32): the estimate comes from the shared level alone, the others add only to the measure of spread. Caution: the result rests on that level | C32 |
| The same where the level cannot be a term of the model: a count, a score, a yes or no without holders, a time, a category, two things varied, a crossover, or a tied thing with no column (time of day) | No test. A test that ignores the level takes in the one-sided levels and is biased by them (science review: with no effect and the one-sided room 1 SD higher, Mann-Whitney on all rows rejects in 13% of studies at 8 a cell and 52% at 30, against 5.2% inside the shared room). The file says a comparison inside the shared levels alone would be fair | no test (tied to one side) |
| Two things, each with 2 or more one-sided levels a side; or a crossover with one-sided levels | The first is the unit and the second gets no test; a crossover gets no test | no test (tied to one side) |
| The lot: each holder on what is given has a lot of its own, and the holder is already the unit (2 or more a side, not a crossover) | The test stands, with a caution: lot-to-lot differences are part of the differences between holders, which the test on one value per holder already uses. The screen `x_s_lot` now says so (12 November 2026, Daniel's yes): fair when several holders on each side are compared, holder with holder; only with fewer than two a side does it say Tally cannot give a fair comparison | as without the lot |
| The lot, with each subject as the unit, or fewer than 2 holders a side | No test: several subjects share each lot on one side only, which makes the lot a hidden group on that side; Tally has no model for it | no test (tied to one side) |

The last four rows hold facts the tester's questions do not collect today (how many levels on each side, whether one
is shared); they are reached by `choose()` given `tied: [{ label, col, levels, shared }]` and are tested there.
Since 12 November 2026 (job D) one of them is collected: how many places are on each side, for the place they are
kept in (next section).

### Several places on each side, the place the unit (job D, 12 November 2026)

**The gap.** The questions asked whether what is given needs a place of its own (`s_place` = "own"; done studies
`s_place_done` = "each had only one") but never how many places there are on each side, so "3 schools get it, 3 do
not" could not be told from "one school each" and always ended in "no test".

**The question.** `s_place_n` (plan) and `s_place_n_done` (done): "How many {places} will there be?" ("were there"),
two typed numbers, "With {given}" and "Without {given}". Asked only when what is given needs a place of its own,
with two sides and no crossover (`two_sides`); left blank, nothing changes (one on each side is taken, as before).
With 2 or more on each side the screen says the consequence (P7): "Each {place} then counts as one: 3 with
{given}, 3 without", and `x_s_place` ("the {place} and {given} cannot be told apart") is no longer shown
(`place_one_side`). With 1 on a side `x_s_place` follows as before. Checked against PRINCIPLES P1 to P5: about the
experiment (P1), one fact, a count, in two boxes (P2, P3), stated numbers, not a yes (P4), nothing filled in (P5).
It fails test 5 of section 4 of the opening review (the answer changes the analysis), so it stays in block 3 with
the other place questions. **The words are proposals for Daniel.**

**What it feeds.** `engine.js` `placeLevels()` gives `[without, with]`; `outsideBlocks()` passes them as the `levels`
of the tied place, and `choose()` (unchanged) gives "the level is the unit" with 2 or more a side (C38, then the
usual row; with sex in the places, C38 with C32; with blocks or a start value, C32 or C35 on the place values).
The made-up data have the places as their groups (column named after the place, `dummy.js` `holderCol`), the
trialist's number spread evenly over them; share of the variation between places 0.05, with 0.01 and 0.2 for the
power range (the defaults already used for the better set-up, no measured source; file 2 says so). Subjects or
holders inside a place are not made up: the analysis takes one value per place from all its subjects, which is the
whole-plot test (Hayes and Moulton 2017; Murray, Varnell and Blitstein 2004, as above). The sexes are not kept
apart between places (every place holds both). The screen `r_number`, the read-back and the plan say what the
places can show, in the spread between place averages.

**Checked.** Walks `test/education-places.json` (3 schools a side, plan: C38 with C32, then row 1) and
`test/mice-places-done.json` (4 rooms a side, a finished study with cages inside: C38, then C32 with C35);
`test/tied.test.mjs`, "job D" (the dataset with `holderCol` is the renamed one of the stored case, and its analysis
the stored one, checked against statsmodels in `make_tied_refs.py`). The power uses the holder machinery already
checked against SciPy and NumPy (`power.test.mjs`, one value per holder).

**Not done.** Three or more sides (the question is not asked; one place a side taken as before); places partly
shared by both sides (the screens do not ask it); a crossover.

**What is shown in place of a test.**

- File 2: "Test: NONE, ON PURPOSE", the reason with its sources, what the choice would have been without the tie
  (named, never run), then numbered lines an outside tool can recompute: how many, mean, SD (n - 1), median, lowest
  and highest by side, and the plain difference "(described, not tested)"; with a start value also the mean start,
  the mean change and the difference in mean change; with shared holders the same on one value per holder; a yes
  or no: the table, the shares and their difference; a category: the table and shares; a time until: n, events,
  the share with the event, the median recorded time; a crossover: pairs, mean and SD under each, the mean and SD
  of the differences. The dataset gains a column for what is tied, which follows the side exactly (no draw is
  used, so the values are those of the untied dataset). File 1 stays blind.
- The trialist's screens (`r_number`, and the same line in the read-back of `r_check`): Tally cannot give a fair
  comparison, why, that the readings will be described for each side and marked as not separable; then the
  set-ups that can answer the question, numbered, and what each could show. Only what can be done in practice,
  in Daniel's order (11 November 2026): several places on each side by lot; the rooms, times or people swapped
  between the sides by lot, one after the other (never two groups in one room at one time); for individuals,
  who gets it drawn by lot within each; then starting one after another. The figure for 4 places a side is in
  the spread between subjects (the trialist's number over 8 places, share between places 0.05), as the others are.
- **A labelled weaker comparison** (built 12 November 2026 from the table in section 8.3 of
  `tally/docs/research/2026-11-11 sex and gender/Report.md`, row "Before and after with one comparison site";
  `sexgender.js` `weaker()`). Given only for a study with people (packs with consent), two sides with different
  people on each, a start value on both, and the place they are kept in as the only thing tied. File 2 then adds
  two numbered figures to the description, both "described, not tested": the difference in mean change, and the
  end-value difference allowing for the start value (slope pooled within the sides); and the difference at the
  start in pooled SDs. Label: "Comparison with an assumption that cannot be tested". No test, no p value, no
  interval and no standard error: the report says none is valid with one place a side (WWC Handbook 5.0: does
  not meet standards; Cochrane EPOC excludes it). The text says the two figures can disagree (Van Breukelen
  2006), names the WWC's 0.25 SD rule as one that applies only from two places a side, and flags drift back to
  the average when the place was chosen for poor earlier results. Every other tied layout with a start value
  (a session, day or person; a crossover; three sides; animals) gets the description only, and file 2 says so:
  the report's table gives "Description only" for those. Checked against statsmodels 0.15.0 OLS and NumPy to
  1e-9 (`test/make_weaker_refs.py`, three cases, one with holders); walk `test/psychology-weaker.json`.
- **The better set-up, with its power** (file 2, P1, P2, ...; `power.js` `plan()` with `better`, the same generator
  and analysis as every other power figure, at the smallest difference that would matter):
  1. Every side inside each level (the rooms, times or people swapped between the sides by lot when holders share
     it; who gets it drawn by lot within each level for individuals): the choice Tally would then make, usually
     C32. Listed after the places for where the subjects are kept, first otherwise.
  2. For the place the subjects are kept in, two sides, no shared holders: several places on each side with the
     place as the unit (C38), the total number of subjects unchanged, at 2, 4, 6, 8 and 10 places a side while
     each place holds 2 or more; share of the variation between places 0.05, and 0.01 and 0.2 at 4 a side. With
     shared holders inside the places: named in words, no figure (the generator has one level of holder).
  3. For studies with people (packs with consent), when every place must have it in the end: a stepped wedge, in
     words only, with what must be said about it (needs an analysis for places and time together; the effect can
     be mixed up with a change over time; a parallel design finds more when places differ little).
  A figure of 0% or 100% is a fault, as elsewhere. No figure when the numbers are illustrative.

**Why (the evidence; what was read on 12 November 2026 and what is from memory).**

- One group per condition: such designs are "unable to support a valid analysis for an intervention effect, absent
  strong and untestable assumptions", to be avoided "except in the case of pilot studies": Murray, Varnell and
  Blitstein 2004, Am J Public Health 94:423, section "One Group per Condition" (full text read by both
  reviewers); Varnell, Murray and Baker 2001, Stat Med 20:3729 (abstract read). "Trials with one cluster per arm
  should be avoided as they cannot give a valid analysis, as the intervention effect is completely confounded with
  the cluster effect": CONSORT extension for cluster trials, Campbell and others 2012, BMJ 345:e5661 (seen in a
  search extract only; the BMJ page refused the fetch, so its place in the paper is not checked).
- Treatments not replicated though samples are (simple pseudoreplication): Hurlbert 1984, Ecol Monogr 54:187
  (abstract read). With one member in a group "the p-value is meaningless": Lazic, Clarke-Williams and Munafo 2018,
  PLoS Biol 16:e2005282 (full text read).
- Blocking factors used in the allocation "should also be included in the analysis": ARRIVE 2.0 Explanation and
  Elaboration, Percie du Sert and others 2020, PLoS Biol 18:e3000411, Box 4; order, day and time of measuring are
  confounders to be spread over the sides: item 4b; which measure of centre and spread is shown: item 7a (read).
- Few units: it is "unusual for a GRT to have adequate power with fewer than 8 to 10 groups per condition": Murray
  and others 2004 (read; its "as few as 3 groups per condition" is about one two-stage test of incidence rates, not
  unit summaries in general, and is not relied on). At
  least 4 a side: Hayes and Moulton 2017, Cluster Randomised Trials (from memory). An exact rank test has smallest
  two-sided p 0.33 at 2 a side, 0.10 at 3 and 0.029 at 4 (arithmetic, both reviewers).
- Share of the variation between places: 0.05, with 0.01 and 0.2, is a default of the tester with no measured
  source for these studies; Murray and others 2004 (read) say only that most such trials have small values (their
  0.041 and 0.231 come from family data in another setting and are not used as benchmarks). Values by field (schools about 0.2, Hedges and Hedberg 2007; primary care about 0.01, Adams and
  others 2004; litters 0.3 or more, Lazic and Essioux 2013) are from memory and not used.
- Stepped wedge: Hemming and others 2015, BMJ 350:h391 (abstract read); Hussey and Hughes 2007, Contemp Clin
  Trials 28:182 (from memory; not cited in the files).
- Not verified today: Murray 1998 (book), Donner and Klar 2000, Lazic 2016, Varnell and others 2004 and Festing
  and Altman 2002 beyond their abstracts.

**Choices made (two independent reviewers, agreed in the first round; `pipeline/tally-v1/QUESTIONS.md`).**

| Choice | Options weighed | Taken | Why |
|---|---|---|---|
| One side split, the other not, none shared | a test with the spread between places taken from one side; no test | no test | The single place has no second one to compare with; 1 degree of freedom from the other side is no measure |
| One level shared, others one-sided | no test; the additive model; the usual test with a caution | the additive model where the level is a term, no test otherwise | The estimate uses the shared level only (checked: equal to the difference inside room 1 alone, statsmodels); a test that ignores the level is biased (science review, first round) |
| Fewest levels a side for "the level is the unit" | 2; 3; 4 | 2, with the warning | The t test on unit values is valid from 2 under its assumptions; the existing C38 rule; the warning carries the limits |
| A lot for each holder | no test; the test stands | stands when the holder is the unit | The lot is nested in the holder; it is part of what is given, not a nuisance that differs under no effect |
| A crossover with a tied room, day or person | paired test; no test | no test | The difference between the rooms sits inside every paired difference |
| A confidence interval or standard error of the difference | show; do not show | not shown | Each is a test in another form, on the spread within a side, the wrong measure |
| Which better set-up first | blocks; places as units | blocks first, places as units only for where they are kept | Blocks keep the subject as the unit and cost one degree of freedom |
| A stepped wedge without a figure | leave out; name in words | named in words, with its limits | Tally has no model for it; naming it is honest if the limits are said |

**Checked.** `test/tied.test.mjs` (24 tests): every row of the rule; 12 descriptions against pandas, NumPy and
SciPy (`test/make_tied_refs.py`, to 1e-9); the room as the unit against SciPy's Welch test on room means and the
shared-room case against statsmodels OLS `value ~ C(side) + C(room)` (to 1e-6); the power of the better set-ups
against SciPy's noncentral t (blocks: Tally 82.6%, reference 83.2%) and a NumPy simulation of Welch's test on
place means (2, 4 and 10 a side at 0.05, 4 a side at 0.2: Tally 16.0, 62.4, 82.4 and 45.9%; NumPy 16.2, 63.1, 82.9
and 46.7%), within three Monte Carlo standard errors. The walk `test/psychology-tied.json` reaches "no test (tied
to one side)" on the screens and in both files.

**Not done.** The trialist's screens show no made-up readings (they never have): the description by side is in
file 2 only, and the screen says what will be described. A plot of every reading (both reviewers asked for one
beside the description) is not built. The number of levels on each side is not asked, so "the level is the unit"
cannot be reached from the questions. None of this is in Tally itself (`decide()` is unchanged).

## Sex and gender in studies with people (12 November 2026)

From the recommendations of `tally/docs/research/2026-11-11 sex and gender/Report.md` (section 7, with 3, 5.4,
6 and Appendix B). Everything is in `sexgender.js`; the trialist's words are proposals for Daniel.

| What | Where | Rule and source |
|---|---|---|
| Who is asked | packs with consent: psychology, education, sports | Psychology and education now have `sexes` (the question `o_sex`, then C32 as before); cells keep `o_donor_sex`, with two more answers ("Male, with the Y chromosome not checked", "Not yet: it will be determined"; report 7(a)9) |
| The concept | `h_concept`: sex, gender, both as two questions, neither (with why) | Report 7(a)1; never one combined question (7(d)2) |
| Age | `h_age`: 16 or 17 and over; about 11 to 15; under about 11 | Report section 3 (practice read from large studies, not a rule) |
| The wording for the form | `h_form`: one answer for each sourced wording, with the words, the source and who objects under it | Adults: NASEM 2022 two-step, UK GSS standard of 9 October 2026, Sullivan 2025, Irish Census 2027 pilot, US federal style, journal style. About 11 to 15: HBSC 2022 optional part, YRBS 2025, or the boy or girl question alone. Under about 11: sex only (the record or the parent, or boy or girl). Tally takes no side. OMB's single combined item is not offered (Appendix B, 1); the paper-form limit of the GSS standard is said (B, 2); every wording has a "who objects" line (B, 3) |
| Outing | `h_seen`, for under 16s when gender is asked | The warning (a parent seeing the form, staff, small numbers in a class; say at consent who sees the answers); a caution in file 2 unless the form is anonymous |
| Small categories | `terms()` | A category gets a model term only from 6 people (Harrell's figure for pooling sparse categories; the only number found, not a gender source; B, 6). In this tester gender is never a term of the model, so everyone is in the main comparison (the report's option A, ranked first); each category, "prefer not to say" and blank are separate lines; nobody is dropped, moved or renamed |
| Shared tables | `shared()` | A cell under 10 is "not shown" (the output-checking convention; the CSO's example is 5). Every hidden cell carries that one mark and no range. While the hidden cells could be worked out from the total (one hidden cell, or hidden cells that add up to their own number), the next smallest is hidden too; when nothing is left to hide, the total is withheld. Checked over every three-cell table from 0 to 25 at thresholds 5 and 10. Limit: it guards against a reader of the table, not one who also reasons from the order in which the rule hides cells |
| File 2 | block SEX AND GENDER | The concept, the age band, the wording with source and objection, the rules above, the cautions. Not a test |

**Choices made while building** (put to two independent subagents on 12 November: rows 1, 2 and 4 agreed in round 1; row 3 not agreed yet; `checks/log.md`; `pipeline/tally-v1/QUESTIONS.md`).

| Choice | Options weighed | Taken | Why |
|---|---|---|---|
| Gender in the model | a term for every category; a term for categories of 6 or more with the rest coded to a stated category; no gender term, all described | no gender term | The report ranks it first (option A): it keeps everyone, relabels no one and is honest about precision. A term for a category of 2 removes them from the comparison unless they are on different sides (report 5.4) |
| The slope of the adjusted figure | pooled within the sides; fitted over everyone | pooled within the sides | It is the coefficient of ordinary ANCOVA (C35), so it agrees with statsmodels `y ~ side + x` |
| The start difference | plain pooled SD; Hedges' g with the WWC correction | plain, labelled "no small-sample correction" (two independent subagents, agreed in round 2) | The correction always shrinks the figure, so with 3 or 4 a side it could slip under the 0.25 the text names and falsely reassure about a rule that does not apply with one place a side. Where the WWC rule does apply (two or more places a side), it must be Hedges' g |
| When the weaker comparison is given | any tie with a start value; only the report's row | only the report's row | For a session, day or person the report's table gives "Description only" |

**One sex more variable (job 2c, 12 November 2026; Drobniak and others 2024; report 5.3 and Appendix B, 4).** Built;
the choices by two independent subagents (`pipeline/tally-v1/QUESTIONS.md`). The default is unchanged (one common
spread, no uplift).

| What | Where | Rule |
|---|---|---|
| The question | numbers screen, `sexsd` (`numbers.js`) | Asked only when the made-up data have a sex column and a number or a score, no crossover; off by default; only the four listed answers count |
| The made-up data | `dummy.js`, `sexSd`; `power.js`, `sexSdOf` | The more variable sex 1.73 times the other's spread, the average variance held at the stated spread; the subject's own part only, never the holder's; no extra draws |
| Two-way (row 17, sex as a second thing) | `analyse.js`, `twowayBySex` | Type III contrasts of the cell means, one variance per sex pooled across the sides, Satterthwaite df (two sides only; three sides keep the usual analysis) |
| Additive (C32) and holders (C38) | unchanged | Same share of each sex on each side: the pooled variance is right; holder values all have the same variance |
| File 2 | `prompts.js`, P lines after the ranges | Alike, held 1.44, raised 1.44 and 1.73 (the main figure is held 1.73), and for two-way the pooled analysis's false-alarm rate |
| References | `test/make_sexsd_refs.py`, `test/sexsd.test.mjs`, walk `mice-sexsd` | statsmodels OLS per sex and WLS on the cells, SciPy t, an independent NumPy simulation |
| Several results (job X, 12 November 2026) | `engine.js` (family block), `power.js` (`pooled`) | Each two-way result of a family that is a number or a score gets the per-sex spread too (before job X the family's copies kept the pooled ANOVA: job G2's real fault); the pooled null clears it on every result. Checked against statsmodels (`fixtures/sexsd-several.json`, multipletests Holm) |

**Not done (12 November 2026).** (1) The power option for one sex more variable: built (above); the "extra animals
in the more variable sex" option of the report is not built. (2) No gender column in the
made-up data: the rules are stated in file 2 and tested as functions, not shown on a dataset. (3) Appendix B, 5:
the rule agreed on 11 November 2026 (`pipeline/tally-v1/QUESTIONS.md`) is built here (12 November, job A): rows 17
and 18 say what is reported, fixed before the data (`choice.js`, `interactionWhy`, outside the copy of `wizard.js`,
which still says "first" and is for the session that owns it), and `analyse.js` (`interactionLines`) gives the
effect averaged over the levels, the effect in each and their difference, each with a 95% interval, "differs by"
only when planned and the interval excludes zero, labelled exploratory, and a warning when the effects point
opposite ways. 7 and 9: closed in the report (no screen here uses them). 8 ("never fewer than 4" is
Tally's own rule: the tester's texts say "4 or more is the usual advice", unchanged).
(4) Appendix B, 10: every wording in `h_form` was compared word for word with its primary source on 11 November
2026 and corrected; each carries its link and that date (`CHECKED` in `sexgender.js`). (5) Report 7(a) questions 2, 3, 7, 12
and 13 (what the variable stands for, how it is determined, stratified randomisation, trans status and the
Irish health-research question) are not asked. (6) The intersex question (report 7(b)) is not offered.

## Strains, the named second thing, things to allow for, the amount, unequal sexes (job L, 12 November 2026)

Audit items 10, 14 and 16 and gap 7 (`tally/docs/design/2026-11-11 What Tally collects but does not use (audit).md`;
`2026-11-11 Reaching the missing designs (proposal).md`). Every technical choice by two independent subagents in three
rounds; one point settled by the Statistics policy (`pipeline/tally-v1/QUESTIONS.md`, "job L"). The words of the new
screens are proposals for Daniel.

| What | Screen (new: proposed words) | Then |
|---|---|---|
| More than one strain, line, kind of cell or stage | `o_line`, two or more ticked; new `q_line`, in the form of `q_sex` (words `line_each`, `line_all`, `line_one` in the mice, cells and silkworm packs) | "Take them into account" or "not sure": the strain a term of the additive model (C32) with as many levels as ticked, equal shares on every side. "Yes": the two-way model with the strain as the second thing (row 17), with every level |
| A second thing varied on purpose | `q_second` "yes" with its name typed; new `q_second_n` (how many versions, none counted as one) and `q_second_mix` (every combination or only some) | Every combination: the two-way model with its levels (up to 6 made up). Only some: one comparison across 3 combinations (none, what is given, both), the usual row 10. Not decided: 2 levels, crossed, stated |
| Age, or a typed thing, to allow for | `q_allow`; new `q_allow_age` (written down for each, all the same age, no) and `q_allow_other` (a number, a few kinds, not recorded) | A number: a centred straight-line term of the additive model; with holders, each holder's mean. A few kinds: a block of 2 levels. Not recorded or the same for all: no term, and the file says why. The term is left out, and the file says so, when fewer than 5 residual degrees of freedom would be left |
| Two things varied with a start value (gap 7) | `o_when` start and end, with `q_sex` "yes", `q_second` crossed, or `q_line` "yes" | The two-way model with the start value as a term (two-way analysis of covariance, one common slope), every effect at the average start value: "row 17 with C35". With sex and one sex more variable (job 2c): the analysis of covariance within each sex, combined with equal weight and Satterthwaite df |
| The amount differs between subjects | `s_amount` "differs"; new `s_amount_who`: they take what they take, a rule such as body weight, different amounts on purpose, we decide for each one, not decided | The randomised comparison unchanged (the effect of being given it; ICH E9(R1) 2019, treatment policy). A rule: one amount, stated. On purpose: the "different amounts" route (3 sides). Taken as they take, decided for each, or not decided: a caution, each its own (self-selection; confounding by indication). No amount is made up and no dose is tested |
| Unequal females and males | `o_about` `nf` and `nm` | The made-up data hold the stated proportion of each sex on every side (largest remainder; sexes-apart holders likewise, at least one of each a side; the smaller sex spread over shared holders); the power uses the same. "What your study can show": the exact noncentral t with the two side sizes, one df less per further term (`choice.js` `extraTerms`) |

**What is reported with three or more levels** (strain asked about, or the second thing). Fixed before the data:
the effect averaged over the levels with equal weight (the result), the effect within each level, one F test of the
interaction, and each pairwise difference of effects with a 95% interval and no p value (exploratory). "Differs by"
only when the thing was asked about before the data and that F gives p below 0.05; a warning when effects point
opposite ways. For the second thing itself, varied on purpose: its F, its level means averaged over the sides, and
each pair with a 95% interval and a Holm-adjusted p, the family size printed (Statistics policy, section 8 point 10).

**The made-up data.** A strain: 0.2 of the variation between equally spaced levels; a covariate: standardised, 0.1
of the variation; both A DEFAULT OF THIS TESTER in file 2, with the power at none and at twice. The second thing has
no made-up effect of its own. With a sex column and no holders, the second thing's levels run in equal blocks, so the
alternating sexes are spread over them (before job L, two levels and alternating sexes would have coincided; no
earlier walk reached that case).

**Checked.** `test/make_l_refs.py` (statsmodels OLS, `anova_lm` type III with sum coding, `t_test` on a cell-means
model, `multipletests` Holm, SciPy t for Satterthwaite) on the ten cases of `test/make-l-fixtures.mjs`;
`test/l.test.mjs` agrees to 1e-6. Walks: `test/mice-lines.json` (three strains, age, 16 females and 32 males, the
mice take what they take: "C38, then C32 with C35"), `test/mice-second.json` (room temperature in 3 versions with a
start value: "C38, then row 17 with C35"), `test/psychology-second.json` (two things with a start value, no holders,
50 and 30 a side: "row 17 with C35").

**Not done.** The strain asked about together with sex asked about (three things varied) is refused with a sentence.
With three sides the two-way model gives its F tests only. A covariate with a count, score, yes or no, category or
time is not allowed for (as C32). The `q_sex` "more" text still says "about twice"; it is not recomputed for unequal
sexes. The amount each one took is not asked and not used.

## What the tester's questions reach

Reached: rows 1, 3, 5, 7, 8, 10, 17 (and, since job L, 17 with C35, and 17 with a second thing of up to 6 levels), 24, 25, 26, 34 and the refusal 19 (a score with two things varied); the refusal

## Job J: logs, repeats at one go, how fast it changes, the crossover period (11 November 2026)

Gaps 1, 3 and 4 of `tally/docs/design/2026-11-11 Reaching the missing designs (proposal).md` and audit items 11, 12
and 15. Every technical choice by two independent subagents, agreed in round 2 (reports:
`checks/2026-11-11-job-j-reviewer-A.md` and `-B.md`; record: `pipeline/tally-v1/QUESTIONS.md`).

**The new inputs.**

| decide() input or fact | Tester answer | Value |
|---|---|---|
| `growth` (the log scale) | `q_zero` and `q_zero_what` (new; words are proposals for Daniel) | yes only after "No, it is always above zero" and "None of these"; "Yes", a share, a log reading, a temperature or a score: no; "Not sure" (or no follow-up answer): no, stated as assumed |
| repeats | `s_repeat_any` yes (and `s_repeat_which` includes the main result), `s_repeat_n`, `r_minread` | n: 2, 3, "more" 4 (stated), not decided 2 (stated); the minimum: 1, 2 or all; not decided min(2, n) (policy 5.2) |
| rate | `q_course` "How fast it changes" | one rate per subject (C40); with a start and an end only, C35 instead |
| order | `r_order` | Tally draws (or not answered: stated as drawn); "we would rather choose ourselves": a caution. A finished study (25 Nov 2026) is asked "Which treatment did each {subject} have first, and how was that decided?" with the same ids: "At random, by drawing or by a computer" (`tally`), "We chose the order" (`me`, the caution), "Not sure" (`ns`, stated as drawn) |

**The rule for logs (both reviewers).** "Always above zero" is not enough on its own: a share of a whole, a reading
already on a log scale (pH, Ct), a temperature in degrees C and a score are all above zero and are never logged.
The unit never decides (policy 9.2, fault 5); "Not sure" stays on the raw scale, the safer choice when a zero may
turn up. Tally's old question "Does it grow or shrink by percentages?" is not used: the user cannot judge that
before the data (Keene 1995). No confirming "Right?" screen (P13); the plan's read-back says "the change is given
as a percentage", where it can be changed. Evidence: policy 9.2; register F52; Keene 1995 (Stat Med 14:811);
Limpert, Stahel and Abbt 2001 (BioScience 51:341); Bland and Altman 1996.

**What each does.**

| Case | Tally's choice | Label |
|---|---|---|
| A number on the log scale | The usual test on the natural logs: Welch (row 2), Welch's ANOVA (row 9), two-way (row 18), C35, C32, C38 (geometric mean per holder); the ratio with its 95% interval, the geometric means, and beside them the same analysis on the raw values as a check (policy 9.2), never the result | row 2, 9, 18; C35, C32, C38 as before |
| Repeats at one go (a number) | The mean of the valid repeats within each subject (the geometric mean on the log scale); fewer valid than the minimum and the subject is left out and counted; then the usual row. Never counted as subjects (Vaux, Fidler and Cumming 2012; with equal repeats the same test as a mixed model with a subject term, Murtaugh 2007) | as before |
| Repeats with another kind of value | Not made up; a caution says Tally would average them first | as before |
| How fast it changes (a number, three or more readings) | One least-squares slope per subject (of the log values on the log scale: a growth rate, shown as a percentage per unit of time), then the usual row on the slopes; with holders, the mean slope per holder (Matthews and others 1990, BMJ 300:230) | C40, then the usual row |
| How fast it changes, other kinds | No test, and why | none |
| A crossover, two conditions | The period as a term: each one's first minus second reading compared between the two orders by a two-sample t test, half the difference is the effect (Hills and Armitage 1979; equal to OLS y ~ subject + period + treatment); on logs the same on the logs; scores and counts: Mann-Whitney on the same differences (Koch 1972); yes or no: Mainland-Gart (Fisher's exact test on the changed answers by order). Carry-over is never tested (Freeman 1989; Senn 2002): a caution says what it assumes and that the gap must be stated | row 5, 6, 7 or 26 with the period as a term |

**The made-up data (`dummy.js`).** Logs: lognormal, the typical value as the geometric mean, the SD of the logs
(ln highest - ln lowest) / 4, or sqrt(ln(1 + (SD / typical)^2)) from an SD; the smallest difference as
ln((typical + smallest) / typical), the cautious direction. Repeats: a fifth of the subject's own part of a
reading is technical noise, new each repeat, and each repeat fails with chance 0.05. Rates: readings evenly over the
study (every day or week; a machine log as one value a day; at most 20; set times, not decided or no length: 5
readings), at the last reading the spread splits 0.5 level, 0.25 own rate, 0.25 the rest; the smallest difference
in rate is the smallest difference over the time from first to last reading. Crossover: no period effect in the
dataset. All these numbers are DEFAULTS OF THE TESTER with no measured source, said in capitals in file 2.

**Power (`power.js`).** The same generator and analysis; added figures: technical share 0.05 and 0.5; the own-rate
share 0.1 and 0.5; a period effect of half an SD.

**Checked.** `test/jobj.test.mjs` (28 tests): 18 cases against statsmodels OLS (crossover as y ~ C(id) + C(period) +
treat; ANCOVA and the additive model on logs), SciPy (Welch, Welch's ANOVA by statsmodels `anova_oneway`, the
relabelling test of Mann-Whitney, Fisher), pandas and NumPy (repeats, `polyfit` slopes, holder means), all to 1e-6;
four power figures against an independent NumPy simulation within three Monte Carlo standard errors; the refusals
(a zero on the log scale), the counting of subjects with repeats, the choices. Walks `cells-log` (logs, triplicates),
`silkworms-speed` (one rate per larva), `psychology-cross` (the crossover).

**Not done.** The proposed carry-over question ("Is the effect of the first gone before the second starts?"; both
reviewers: "No" refuses the crossover and offers separate groups, "Not sure" keeps it with the caution) is not
built: a new question line needs Daniel's yes. The mixed model as the sensitivity check for repeats and rates
(both reviewers) is not built. A crossover with three or more conditions stays "later". Where job J meets job F (losses and a planned look): job F's wording "their side's mean shifted by delta" and "one lost on each side" are not adapted to the paired and crossover designs, and its look and tipping results on the log scale are in log units only (science review, polish).

## Job N: stratified tests, holders in a crossover, three in turn, exposure (12 November 2026)

Audit item 6 (`tally/docs/design/2026-11-11 What Tally collects but does not use (audit).md`) and gaps 6, 8 and 9 of
`tally/docs/design/2026-11-11 Reaching the missing designs (proposal).md`. Every technical choice was put to two
independent subagents (ten questions; agreed in round 1 except two, agreed in round 3; `pipeline/tally-v1/QUESTIONS.md`).
The methods are in `strata.js`; `choice.js` picks them, `analyse.js` runs them, `dummy.js` makes data for them.

| Design | Tally's choice | Label | Checked against |
|---|---|---|---|
| Sex or a block allowed for, a yes or no, two sides, no holders | Cochran-Mantel-Haenszel test, no continuity correction (said in the output; R's `mantelhaen.test` uses one by default), Mantel-Haenszel common odds ratio, Robins-Breslow-Greenland 95% interval; strata are the combinations of what is allowed for; a stratum with one side or one outcome adds nothing; none left: refused | C62 | statsmodels `StratifiedTable` (chi-square, p, odds ratio, interval) |
| The same with three sides, or a category | Generalised CMH for general association (Landis, Heyman and Koch 1978), df (sides - 1)(outcomes - 1) | C62 (generalised) | NumPy from the Kronecker formulas; one stratum equals SciPy's Pearson chi-square times (N - 1)/N; 2 x 2 x K equals statsmodels |
| A score or a count, with sex or a block, two sides (also on one value per holder: the mean since job D) | van Elteren's stratified rank test, as the CMH mean-score statistic with modified ridit scores | C63 (C38, then C63 with holders) | NumPy; one stratum equals SciPy's tie-corrected Kruskal-Wallis H |
| The same, three sides | CMH mean-score statistic with modified ridit scores, df sides - 1 | C63 | as above |
| Both sexes in each holder, a count or a score | Sex is averaged inside each holder's value (the mean of each sex since job D, then their mean), as for numbers; other blocks are strata of holders | C38 with C32, then row 3 or C63 | pandas and NumPy |
| A time until, with sex or a block | The log-rank test stratified by the combinations | C64 (stratified) | statsmodels `survdiff(strata=)` |
| Counts over unequal time or area (fact `exposure: 'varies'`, not asked by the questions) | Negative binomial (NB2) regression with log(exposure) as an offset, maximum likelihood; likelihood-ratio test for the sides (each model its own alpha); rate ratio with a Wald 95% interval; sex and blocks as terms; alpha at zero reported as Poisson. Ranks stay the rule when every count has the same exposure | C55 (with C32) | statsmodels `NegativeBinomial(exposure=)` |
| A crossover with shared holders (gap 6) | One value per holder under each condition (mean, or share with a yes), then the paired test Tally uses for individuals: paired t (at least 3 holders, caution below 6) or Wilcoxon signed-rank (at least 6: with 5 the smallest two-sided p is 0.0625). Period not allowed for, as for individuals; Hills-Armitage for both crossovers together is logged as a later change | C38, then row 5 or 7 | SciPy `ttest_rel`, `wilcoxon(method='exact')` on pandas holder values |
| Holders with a time until or a category (gap 6) | Refused, with the Statistics policy's sentence (8a): a frailty model or robust variance (Lin and Wei 1989) is needed | no test | |
| Three or more conditions in turn, a number (gap 8) | The model with the individual, the period and the condition (Jones and Kenward 2014; Senn 2002), F for the condition adjusted for both; orders from a Williams square; no carry-over assumed and said | C16 (individual, period and condition) | statsmodels OLS (drop-one F, and Type II F); the register's A1 named R `lm`, which fits the same least squares (both subagents) |
| Three or more in turn, a score or count; a yes or no | Friedman; Cochran's Q; with the caution that the period is not allowed for, valid because the order was drawn by lot and balanced | row 16; row 27 | SciPy `friedmanchisquare`; statsmodels `cochrans_q` |
| Three or more in turn: a time or a category; or with shared holders | Refused, stated | no test | |
| A time until allowing for a measured value (fact `covariate`, gap 9) | A stated sentence: when a question asks for it, Cox with Efron ties, likelihood-ratio test and hazard ratio (both subagents); not built | no test | |
| Two things varied with a block | Unchanged: the block is ignored, with a caution (coverage row 33) | as before | |

**The made-up data.** Sex and blocks now also act on a time until (the typical time multiplied by exp(-x/2), x the
position in SDs, so males and level 2 reach it sooner) and on a category (a hidden bell-shaped value sets the type),
with the same default shares as before (0.2 and 0.1, flagged in file 2). Three conditions in turn: the six orders of
a Williams square, in turn, in a column `order`; no period effect or carry-over made up. A crossover with holders:
each holder has both, the order alternating between holders. Exposure: uniform from 0.5 to 1.5, the counts negative
binomial with mean typical times exposure and the extra spread of the stated SD.

**Reached by the questions now.** C62, C63 and C64 (sex or any block with these kinds), C38 then row 5 or 7 (sports
and psychology teams or groups given both in turn), C16 and rows 16 and 27 (psychology and sports, `o_amounts`
different amounts or other things with `o_cross` both). Walks: `test/psychology-in-turn.json`,
`test/sports-teams-turn.json`, `test/psychology-rating-sex.json`, `test/mice-surv-sex.json`.
**Not reached by the questions** (reached by `choose()` given the fact, and tested there): counts over unequal
exposure (C55) and a time until with a measured value (no question asks either; the proposal advised leaving them).

**Checked.** `test/strata.test.mjs` (25 tests): 21 cases against SciPy 1.18.1 and statsmodels 0.15.0 (`test/make_strata_refs.py`,
to 1e-6; the count model's alpha to 1e-4), the identities above, every refusal, and the core rules (a one-sided
stratum adds nothing; underdispersed counts give Poisson; a non-whole count is refused). Power by simulation runs
through the same code; no outside power reference was made for these tests.

**Not done.** Hills-Armitage (period) for both crossovers; an exact conditional test for small strata (no SciPy or
statsmodels reference); a hazard ratio for the stratified log-rank; Cox regression; a frailty model for holders with
a time or a category; three in turn with holders; none of this is in Tally's own `decide()`.

## Three or more sides (audit item 5, 11 November 2026)

What the trialist said decides the follow-up comparisons; the overall test (Welch's ANOVA, Kruskal-Wallis, chi-square,
log-rank, or the F test of the model) is still given, never as a gate. Two independent statisticians agreed this in
three rounds (`pipeline/tally-v1/QUESTIONS.md`, 11 November 2026), following the Statistics policy (4.4, rule 10) and
Tally's own follow-ups (`tally/source/web/wizard.js` 875 to 900).

| `o_amounts` | Follow-up | Numbers | Scores, counts | Yes or no | Category | Time | Additive model, ANCOVA |
|---|---|---|---|---|---|---|---|
| Different amounts | Each against the side without it | Welch t, Holm | Mann-Whitney, Holm | Fisher, Holm | chi-square, Holm | log-rank, Holm | difference inside the model (t on the residual df), Holm |
| Other things as well | Every pair | Games-Howell | Mann-Whitney, Holm | Fisher, Holm | chi-square, Holm | log-rank, Holm | difference inside the model, Holm |

- **Why not Dunnett.** It pools the variance, against the Welch default; with small unequal groups and unequal
  spread it gave 13.7% false alarms in one reviewer's simulation, Holm on Welch 6.9%. `scipy.stats.dunnett` is a
  cross-check in `test/family.test.mjs` only. The 95% intervals beside Holm are not adjusted, and say so (policy 4.4).
- **Not built: a trend over the amounts.** The amounts are not asked as numbers; with three equally spaced sides the
  straight-line contrast ignores the middle side. Waits for the questions in `tally/docs/design/2026-11-11 Several
  results and three or more sides (proposal for Daniel).md`. Not built either: a follow-up for two things varied on
  purpose (the two-way table stays as it is).
- **Five or more amounts typed as numbers: the dose-response curve (job dose-route, 3 December 2026).** No new
  question: the text typed on `o_amounts` ("Which amounts?") is read by `amountLevels()` in `choice.js` (never for the
  levels of a gas, a setting or a procedure, nor a temperature: no true zero; where the screen says "version", only
  with a unit; a plain list
  of numbers at or above zero in one unit, else null) and passed as the fact `amountLevels`. With 5 or more different
  amounts, a number measured once on different ones at each amount, and nothing else varied, asked about or allowed
  for (no shared holders, pool, start value, log scale, repeats, second result, block or tied thing), the choice is
  `fourpl` (row 36 of `decide()`), run by the statistics engine only: the tester's dataset stays three sides and has
  no result or power for the curve. Why: an amount that is a number at 5 or more levels is modelled as a number, not
  cut into groups (Ruberg 1995, J Biopharm Stat 5:1; Bretz, Pinheiro and Branson 2005, Biometrics 61:738; Lazic 2008,
  BMC Physiol 8:16), and four numbers to estimate need at least 5 amounts (Sebaugh 2011, Pharm Stat 10:128; the
  engine refuses fewer). Everything else stays as in the table above, with the caution of B2. Tests:
  `test/dose-route.test.mjs`.
- **Power.** Every side with what is given at the smallest difference that matters (0, s, s; it was 0, s/2, s, which
  put one comparison below the smallest difference that matters). P1 is the lowest power among the planned
  comparisons after the correction; the file also gives each comparison, at least one, and all; the null run counts
  a false alarm anywhere in the family.
- **The number of sides** is still 3 (not asked), and stated.

## Several main results (audit item 4, 11 November 2026)

`q_main` "I need more than one of them" makes every ticked measure a main result; otherwise the main result comes first
and the others are shown as well (secondary). Each result gets the test `choice.js` picks for its kind from the same
answers (`chooseOne`), and `analyse.js runSeveral` runs each on its own columns of the dataset.

| `q_both` | Rule for the main results | The main question is answered when |
|---|---|---|
| One change is enough | Holm across the main results (Holm 1979; policy rule 10) | the smallest Holm-adjusted p is below 0.05 |
| Only if they all change | Each at 5%, not adjusted (the intersection-union test, Berger 1982) | every p is below 0.05 (its p is the largest) |
| Not sure | Holm, stated as assumed (the safer rule for false alarms) | as for one change is enough |

- **Shown as well (secondary):** tested, Holm among themselves, the unadjusted p labelled "not corrected", the
  label "supporting only, never a finding on their own", no power.
- **The made-up data:** one column per result (`result 1`, `result 2`, `also 1`; names only inside the fence of file
  2). Only the main result's numbers are the trialist's; the others use the tester's illustrative numbers for their
  kind and the same standardised effect (for a yes or no on the probit scale), linked with correlation 0.5 through a
  shared hidden value (a Gaussian copula; times are made independently). All labelled illustration only.
- **Power:** one change is enough: P1 the typed result at 5% divided by the number of main results (a true lower
  bound for Holm, no guessed effect), and an illustrative "at least one" at correlations 0 and 0.8 (the lower
  shown). All must change: P1 all found, illustrative, the lower of correlations 0 and 0.8; the typed result at 5%
  as a true upper bound; the false-alarm rate in the least favourable case (the typed result null, the others
  certain to be found).
- **Not built:** several main results with three or more sides (which comparison must change for each result is not
  asked; the file says so and gives no test).

## How the study is run: an early look, losses, how the sides were formed and who knew (12 November 2026)

Build job F: audit items 7, 8 and 9 (`tally/docs/design/2026-11-11 What Tally collects but does not use (audit).md`).
Code: `conduct.js`; facts from the answers in `engine.js` `conductFacts()`; power in `power.js` (`trial()`); words and
numbered lines L1, L2, ... in file 2 (`prompts.js`). Every technical choice below was made by two independent
reviewers, who agreed (record: `pipeline/tally-v1/QUESTIONS.md`, 12 November 2026, job F). The policy already
decided sections 2, 4.1 and 5; the concept (6.3) decided the kind of look.

**The early look (`s_interim` = yes; new screen `s_interim_what`, a proposal for Daniel).**

| Answer to "What could that look change?" | What Tally does |
|---|---|
| Nothing: only to check that all is going well, or that the method works | No adjustment; the 5% level stands. File 2 says what must hold: the comparison of the sides stays coded, and the number, the end and the analysis cannot change because of the look. Welfare checks are not looks (concept 6.3) |
| We might stop early; not decided (treated as able to stop: the cautious choice) | One look, at half the planned units on each side (rounded up; units are subjects, holders or pairs), the threshold recomputed at the share actually measured. Lan-DeMets O'Brien-Fleming-type spending, one-sided 0.025 on each side, symmetric (gsDesign `sfLDOF`, test.type 2; rpact `asOF`, two-sided 0.05): at t = 0.5, p below 0.00305 at the look (z 2.9626) and below 0.0490 at the end (z 1.9686). Efficacy only. The look and the end are both computed on the dataset; if the look crosses, "the study would have stopped here" and the end is shown for checking only. After the look, the median-unbiased estimate with its 95% interval (stagewise ordering, normal approximation; Jennison and Turnbull 2000, chapter 8) for Welch, paired t, ANCOVA and the additive model; for ranks, the label that a stop overstates |
| We might add more | Not offered: adding after seeing the results raises false alarms unless a planned adaptive method is used (Bauer and Koehne 1994; Cui, Hung and Wang 1999), which gains little over a planned look in small studies. Advice: plan the largest number with a look that may stop early; the rule above is applied to the planned number |
| A look that can stop, with a yes or no, a category, a time until something happens, or three or more sides | No stopping rule (the concept's version 1: two sides, a number): the plan becomes a look that changes nothing, and file 2 says why, with the false-alarm figure of looking at 0.05 each time |

Power with a look: every made-up study goes through the rule; also given: the power with no look, the false-alarm
rate if each look used 0.05, the chance of stopping at the look with and without the effect, and the expected number
used; with fewer than 10% stopping at the effect, the file says a look will seldom stop a study of this size. When a
test on ranks cannot reach the look's threshold at all (smallest two-sided p 2 / C(n1 + n2, n1) for Mann-Whitney,
2 / 2^n for Wilcoxon, from the numbers at the look), the file says the look cannot stop the study.

**Losses and exclusions (`s_drop`, `r_missing`, `r_other_excl` with `r_excl_link`, `r_removed_data`, `r_stop`).**

- The number typed with "A number I expect to lose" (a whole number or a share with %) is spread evenly over the
  sides, the remainder on the later sides, never leaving a side with fewer than 2. In the made-up dataset the lost
  ones are drawn at random within each side (their own random stream, so the other values do not change) and
  marked `status` = lost with the reading blank (end only when there is a start; both readings in a crossover; a
  time until something happens is censored at a drawn time instead, unless its event came first).
- Primary: complete case, each in the side it was allocated to (policy 5.1); counts planned, lost, analysed by side,
  and holders with at least one measured.
- Power: the main figure with the losses (taken out at random in every made-up study), then the power if none is
  lost, with "start with that many more". Number not known: the power with none lost, and a figure if one is lost
  on each side; no default share is invented.
- Possibly linked (`r_missing` yes or not sure, an exclusion that could happen more often with what is given,
  readings at a welfare endpoint left out, answers of people who stop removed): flagged in the result, never
  dropped silently, and a sensitivity analysis fixed now (policy 5.2, 5.3):
  - Welch, paired t, ANCOVA, the additive model and one mean per holder: the tipping point in closed form,
    est(delta) = est - s delta w, with w the sum over sides of the lost share of each planned unit divided by the
    planned units on that side, and the complete-case standard error (the limit of delta-adjusted multiple
    imputation with no other information; Carpenter and Kenward 2013); the delta at which the policy 4.2 class
    changes, in the unit and in SDs; against the difference, and also with it when the primary result is
    inconclusive. For the models with further terms this is exact only when what is missing is balanced across
    them, and the file says so.
  - Mann-Whitney and Wilcoxon: the worst-case placement (the lost beyond every measured value, against the
    difference). Fisher: every lost one a no on one side and a yes on the other, both ways. Log-rank: every early
    censoring counted as the event. Others (three sides, categories, the median per holder): counts only, stated.
  - Not computed: the worst-rank analysis for deaths before the measurement (Lachin 1999), which needs to know
    whether higher or lower is worse; stated.

**How the sides were formed and who knew (`r_pick`, `r_pick_done`, `r_order`, `r_conceal`, `r_codes`, `r_analyst`,
`r_carers`, `r_aware`, `o_chosen`).** The test is still run; power is unchanged.

| Answers | What file 2 says |
|---|---|
| Chosen, set by something else, or not recorded as drawn | The p value assumes chance alone decided; it is a guide only; any difference may come from how the sides were formed (Hirst and others 2014; Schulz and others 1995). Wording: "higher" or "lower", never "increased", "reduced", "caused" |
| Drawn at random, but the list seen in advance (or not recorded) | Possible selection bias (Schulz and others 1995) |
| Someone knew which had what, or it is not recorded | Who, and what it can do; effects without blinding come out larger (Bello and others 2014; Holman and others 2015); "No confident wording"; "not sure" reads "not recorded", never "not done" (policy 2.1) |
| Drawn at random and everyone coded | "Increased" or "reduced" may be used (policy 4.1) |
| Picked by hand, or whoever was free | The result applies to subjects like these |

## Litters, pools and readings for a whole holder (audit items 2 and 3, 12 November 2026)

Audit items 2 and 3 (`tally/docs/design/2026-11-11 What Tally collects but does not use (audit).md`), both rated
critical: the answers said who or what counts as one, and the tester counted each subject all the same. Now
`engine.js` `unitOf()` decides what counts as one; `outsideUnit()` passes it to `choose()`, `dummy.js` makes the
dataset at that level, and the read-back (`r_number`, `r_check`, the picture) and both files say it.

**The rule.**

| Answers | What counts as one | The dataset | Tally's choice | Label |
|---|---|---|---|---|
| `s_parent` mother, or both parents | The litter (silkworms: the egg batch) | One row per offspring, with a litter column | One value per litter (C38): mean (counts and scores too, the C38 rule since job D), share with a yes; both sexes in a litter: the mean of the two sex means (C32 inside C38), whatever the pack does with cages | C38 (with C32), then the usual row, C35 or C32 |
| `s_parent` father | The father; each father sires one litter (stated: with several, his value should be the mean of his litters' means) | One row per offspring, with a father column | As above, per father | as above |
| How many litters | The new screen `s_parent_n` ("How many {parents} will get {given}?"), the other side the same number (stated). Not decided: `default_per_origin` offspring per litter (mice 4, silkworms 25; defaults with no measured source, stated) | | | |
| `s_groupmeas` whole, or not sure (taken as whole, the safer way; stated) | The holder | One row per holder | The usual test on the readings; sex a term only when the holder holds one sex (mice); otherwise sex is left out, with the reason | C43 (coverage row 43, cage-level measures), then the usual row |
| `s_pool_any` yes, the main result pooled (`s_pool_which` includes it, or there is one measure, or it is unanswered) | The pool, unless the pools sit inside shared holders | One row per pooled reading; leftover subjects stated and not used | The usual test on the pooled readings; each pool is taken to hold one sex | "one value per pool", then the usual row |
| Pools inside shared holders (pool smaller than a holder) | The holder: its value is the mean of its pooled readings (`s_pool_per`, not given: 1) | One row per pooled reading, with a holder column; one per holder when there is one | C38 | C38, then the usual row |
| A pool larger than what one litter gives | The pool (it takes whole litters) | One row per pool | as for pools | "one value per pool" |
| A pooled yes or no | | | No test: it says whether any in the pool had it (group testing), a different measure | none |
| Fewer than 2 units a side | | | No test; fewer than 4 a side: a caution (a rank test cannot reach p below 0.05) | none |
| A time until something happens, or a category, with litters | | | No test (no frailty or random-effect model in Tally), as for holders | none |
| A crossover | Nothing changes: each one is its own comparison | | | as before |

**The spread typed** is taken as that of the reading as taken (a pooled reading, a reading for a whole holder):
no shrinking, which is the cautious way when the trialist meant single subjects. For litters the typed spread is
that of single offspring, and a default share lies between litters: **0.45, range 0.2 to 0.6** (litters explained 30
to 60% of the variation in Jimenez and Zylka 2021, J Neurodev Disord 13:2, and 23 to 61% of the variation left by other terms in Lazic and Essioux 2013;
mouse studies; used for silkworm egg batches with no source of their own).

**Further power figures** (`power.js` `alts`, the same generator and analysis): "if a parent gets it" when
`s_parent` is not decided (and no other unit applies); "if it is taken for each subject" when `s_groupmeas` is not
sure; "if the SD stated is that of single subjects" for pools, marked OPTIMISTIC (SD over the square root of the pool
size; the error of measuring does not shrink by pooling: Kendziorski and others 2005); and when the pool size is not
decided, no figure for the study as planned (it sets the number of units) but figures for pools of 2, 3 and 5.

**Evidence** (opened by the two reviewers on 12 November 2026 unless marked).

- When the pregnant female is treated, "the sample size is the number of litters"; litter means then a t test gave
  power nearly the same as a mixed model; power rose with more litters, hardly with more pups after 2 or 3: Lazic
  and Essioux 2013, BMC Neurosci 14:37 (full text, PMC3661356).
- Treating as few as 2 pups per litter as independent can almost triple the 5% false-alarm rate: Holson and Pearce
  1992, Neurotoxicol Teratol 14:221 (abstract). The tester's own check agrees: with 6 litters of 4 a side and a
  litter share of 0.45, Welch's t on the pups gives false alarms in 21% of studies, 35% with 8 a litter (Tally and a
  NumPy simulation agree; `test/units.test.mjs`).
- Litter 30 to 60% of the variation; litter averages acceptable, a mixed model also an option; more litters rather than
  more pups: Jimenez and Zylka 2021, J Neurodev Disord 13:2 (full text, PMC7780384).
- The unit is what is independently given the treatment; 22% of parent-intervention studies used the right unit:
  Lazic, Clarke-Williams and Munafo 2018, PLoS Biol 16:e2005282 (abstract).
- Pooling averages the variation between subjects, not the error of measuring; each subject in one pool only:
  Kendziorski and others 2005, PNAS 102:4252 (full text, PMC552978).

**Choices** (two independent subagents, 12 November 2026; `pipeline/tally-v1/QUESTIONS.md`).

| Choice | Options weighed | Taken | Agreement |
|---|---|---|---|
| Analysis with a parent treated | litter values then the usual test; weighted by litter size; refuse | litter values, unweighted | both, round 1 |
| How many litters | ask; always a default | ask (`s_parent_n`), default when not decided | both |
| Father treated | the father; the litter | the father, his value the mean of his litters' means (one litter each assumed) | both, with that refinement |
| Both sexes in a litter | mean of the two sex means; plain mean; sex as a term | mean of the two sex means | both |
| Litters sharing cages | litter the unit, cages taken to be inside litters, caution; cage the unit; no test | litter the unit with the caution (mixing litters of one side makes the test find too much; mixing sides, unfair; cross-fostering needs a model Tally lacks) | both |
| `s_parent` not decided | as themselves with a caution; as a parent | themselves, stated, with a power figure "if a parent gets it" | both |
| Pools without shared holders | pool the unit | pool the unit, one row each, each pool one side and one sex, leftovers stated, test minimums apply | both |
| The spread for pooled and whole-holder readings | as taken; shrunk | as taken, with the optimistic figure | both |
| `s_groupmeas` not sure | each; whole | whole (the safer way), with a figure "if for each" | both |
| `s_pool_n` not decided | 2; no figure; a larger default | no figure for the study, figures at 2, 3 and 5 | both |
| `s_pool_any` not sure | none, with a caution | none, with the caution | both |
| A pooled yes or no | caution; refuse | refuse | both (raised by both) |
| Summary for counts per litter | median; mean | mean | one reviewer preferred the mean, the other the median (the C38 rule of 11 November); job D changed the C38 rule to the mean for counts and scores on 12 November, so litters follow it |

**Checked.** `test/units.test.mjs`: 11 cases against pandas, SciPy 1.18.1 and statsmodels 0.15.0 (litter means with
the sexes averaged, ANCOVA on litter means, litter shares, Welch's ANOVA, the father mean of counts with an exact
Mann-Whitney, pools, whole cages with the additive model, Fisher), to 1e-6 (`test/make_units_refs.py`); every
branch of the rule; power with litters against a NumPy simulation, and the inflated false alarms when pups are
counted; the optimistic pooled figure against SciPy's noncentral t; the extra figures. Walks `test/mice-litter.json`,
`mice-pool.json`, `mice-whole.json` (not sure, taken as whole) and `mice-undecided.json` (parent and pool size not
decided).

**Science review fixes (12 November).** No figure of what the study can show while the number of litters or the pool size is not known; the figure "if taken for each" keeps the holders as the unit when they are what is drawn; a caution for a start reading taken after the parent was treated.

**Not done.** (1) Offspring treated themselves but whole litters on one side, or littermates split between the
sides (both reviewers: the litter is then the unit, or a block): not asked; the existing "which litter they come
from" in `q_allow` still makes it a block (C32). (2) Litter size as a term, culling, and outcomes measured on the
mother (litter size, sex ratio): not handled. (3) A father with several litters is assumed to have one. (4) Pools
that cut across holders or litters are assumed not to; cautioned only. (5) Secondary measures: since job E they are tested
(labelled secondary) in the same dataset, so they count at the same level as the main result. (6) None of this is in Tally itself.

## Nothing given on purpose (job K, 12 November 2026)

The route after `o_differs` "No, all are treated the same". Built in `observed.js`; every technical choice by two
independent subagents in three rounds (`pipeline/tally-v1/QUESTIONS.md`, 12 November 2026, job K). Gap 5 of
`tally/docs/design/2026-11-11 Reaching the missing designs (proposal).md`.

**How the questions reach it.** `q_aim` ("Which of these is your question?") offers five answers at most (P66),
about the main result in the pack's words without a leading article: "Do some of your {subjects} differ from others in
{m}?", "Does {m} go with something else measured on the same {subjects}?", one describing question ("How much does {m}
vary between {subjects}?"; for a yes or no "How often is {m} a yes?"), "Not sure yet" and "In my own words". Then:
`n_groups` ("Which {subjects} differ?": the strains or lines of `o_line`, not when they are life stages; "Females and
males" with both sexes; "Other {subjects}" typed; "Not sure"); `n_pair` ("What does {m} go with?": up to three other
measures, "A second person's reading of {m} on the same {subject}", "Several of these together", "Not sure"), then
`n_same` ("Do {a} and {b} measure the same thing?", F74); after the describing question, the register's description
branch: `n_fixed` ("Is there a fixed value you will hold {m} against?", F72, the value typed) for a number, count or
score, `n_share` ("Do you expect a set share of {subjects} for {m}?", F73, the share typed) for a yes or no or a
category, and for a yes or no `n_share_nod` ("That is 3 {subjects} with {m} for every 1 without. Right?"). Every
follow-up has "Not sure" last; each "Not sure" is said back on the summary with what Tally does then (describes, or
takes the two as different things). A typed value, share or list that cannot be read keeps Next disabled and says why
under the box. F75 ("Is one of them set?") is not asked: on this route nothing is set by the trialist (UI review), so
both are taken as measured and no slope is given. **All new words are proposals for Daniel.** They pass the word
lists of `tally/tools/questions-walk.mjs` (no hit); each is one fact about the study (P1 to P5).

| Answer | Kind | Tally's choice | Row |
|---|---|---|---|
| Groups that already differ (strains, lines, sexes, typed), no holders | as an experiment | Welch, Mann-Whitney, Welch ANOVA, Kruskal-Wallis, Fisher, chi-square, Kaplan-Meier; lines with both sexes: the additive model with sex (C32) | 1, 3, 8, 10, 24, 25, 34, C32 |
| The same, one group per holder (mice of one strain per cage) | number, count, score, yes or no | one value per holder, then the usual row; fewer than 2 holders a group: described | C38 |
| The same, both groups in every holder (girls and boys in one class or team) | number, yes or no; count, score | one value per group per holder, then the paired t; Wilcoxon for counts and scores; category, time, three groups: described | C38, then 5 or 7 |
| A fixed value (`n_fixed`) | number; count or score | one-sample t; Wilcoxon against the value (with holders: one value per holder, 2 or more) | 21; 23 |
| An expected share (`n_share`) | yes or no; category | exact binomial; chi-square goodness of fit (as many categories as parts typed); with holders: described | 28; 29 |
| Two measures, "two different things" (`n_same`) | both numbers; either a score or a count | Pearson; Spearman; with holders: described | 30; 31 |
| The same, one a yes or no or a category | | the other measure compared between its groups | as groups |
| Two ways of measuring the same thing, or two people | number or count; yes or no or category; score | Bland-Altman; Cohen's kappa; weighted kappa (linear); with holders: described, no interval | 32; 33; 39 |
| Several measures predicting one | | refused (multiple regression), described | 37 |
| How much it varies, or own words | | described, with the precision of the mean | none |

**What each is checked against.** Every figure of every route against SciPy 1.18.1 and statsmodels 0.15.0
(`test/make_observed_refs.py`, 18 cases); the power and precision against statsmodels `TTestPower` (one-sample, on
holder means, paired on holder means), exact binomial sums, NumPy simulations (Pearson at r 0.3 and 0.5, the
goodness of fit with one category moved), Fisher's z (the r found 8 times in 10) and the `stats.js` formula for the
interval of a limit of agreement (`test/make_observed_power_refs.py`); `test/observed.test.mjs`.

**Power and precision.** Planned from the numbers and the design, never from the dataset. A fixed value and groups in
the same holders: power at the smallest difference that matters, the null run, 0.75 and 1.5 times the spread, the
share between holders, a curve and the difference found 8 times in 10. A yes or no share: power up and down by the
smallest difference, the null run, a curve. Categories: no smallest difference is asked, so each category is moved in
turn and the move found 8 times in 10 is given as a range (Statistics policy 3.3). Two measures: no smallest
correlation can be asked (P1), so a curve over r with the r found 8 times in 10 (checked against Fisher's z).
Agreement: precision, not power (the half-width of the interval of each limit; of kappa at true agreement 0.4, 0.6,
0.8), with a warning below 20. Described: the half-width of the interval of the mean by formula.

**The made-up data.** A fixed value: centred on the trialist's typical value when they gave it, else on the fixed
value plus the smallest difference (a tie after three rounds, both reasons met). A share: the trialist's share with
a yes when given, else the expected share plus the smallest difference; categories exactly at the expected shares.
Two measures: the second is illustrative on a standard scale; the correlation is the one found 8 times in 10.
Agreement: the second reading is the first plus a difference with SD 0.5 times the spread, or copies the first 6
times in 10 (defaults with no source, labelled).

**Never cause.** Nothing was given at random, so Tally's words on these routes say how things go together, never what
makes them so (STROBE explanation paper, item 20; JAMA instructions for authors: causal language only for randomised
trials; the Statistics policy 4.1 keeps "increased" and "reduced" for randomised comparisons). `observed.js` holds the
list (`CAUSAL`: effect, affect, cause, due to, leads to, results in, increase, reduce, raise, lower, impact,
influence, drive, determine, protect, improve, worsen, because of, explain, response to, change). The test fails on
any of them in Tally's text of these routes (what the trialist typed, quoted form wordings, the dataset and the
recording excepted), over every route, kind, holders and sex, and on the walked files; a planted "increased" makes
it fail. File 2 carries the cautions: other differences between the groups, measuring order and blinding still
matter, the two readings taken independently, correlation is not agreement.

**Not done.** The within-holder correlation (Bland and Altman 1995), the limits of agreement for holders (Bland and
Altman 2007), a quasi-binomial share across holders, the exact interval of a limit (Carkeet 2015), quadratic
weights, three groups inside the same holders, more than two people measuring, multiple regression: each is
refused with its name. The number of people measuring and which groups share a holder are not asked (two people;
for typed groups, half of each in every holder; stated). Several pairs of measures are not corrected as a family.

## What the tester's questions reach

Reached: rows 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 16, 17, 18, 21, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 39, the refusals 19 (a score with two things varied) and 37 (several measures predicting one, job K); rows 5, 6, 7 and 26 with the period as a term, and C40 (job J); the refusal
"no test (tied to one side)"; C32; C35; since job N C16 (three or more in turn, numbers), C62, C63, C64 and C38 before rows 5 and 7 (holders in a crossover); C43 (one reading for each whole holder); one value per pool; the litter or
father as the holder of C38;
C38 before rows 1, 3, 8, 10, 11, 17, C32 and C35, and before the refusal 19 (a yes or no becomes a share per holder, then row 1
or, with a second thing per holder, row 17); "C38 with C32, then row 1, with C34" (job W: asked about sex with both sexes in
every holder). In a crossover the
sex question is not used as a second thing (row 20 is not reached; the crossover takes row 5, 7 or 26).

Not reached (the files say "Tally would ask one more question here" or name the missing row, and give no test):
rows 2, 6, 9, 12, 15, 18, 22 (logs: growth is not asked); 21 to 23
and 28 to 33, 36 to 39 (nothing differs on purpose, or other aims); 14 to 16 and 27 (three or more conditions in a
crossover); 35 and 38 of `decide()` (adjusting survival; counts with exposure); coverage row 40 (how fast it
changes); time until an event or a category with holders; a crossover with holders; sex or a block allowed for with a count, a score, a yes or no without holders, a category or a time (coverage
rows 62 and 63: the test ignores it, and the file says so); a block together with two things varied (coverage row 33).
and 28 to 33, 36 to 39 (nothing differs on purpose, or other aims); 14 and 15 (replaced by C16 for three or more in turn);
rows 15, 22 (logs with three or more in turn, or a known value); 36 (a dose-response
curve; job K reaches the rows where nothing differs on purpose); 14 and 15 (replaced by C16 for three or more in turn);
35 and 38 of `decide()` (adjusting survival, a stated sentence; counts with exposure, built as C55 but not asked); coverage row 40 (how fast it
changes); time until an event or a category with holders (refused, policy 8a); two things varied with a start
value; a block together with two things varied (coverage row 33). Since job N (12 November 2026), the crossover with
holders, three or more in turn and sex or a block with every kind of result are reached (section "Job N").
Technical repeats at one go (`s_repeat_any`) are not generated: the dataset has one reading per subject.

## Job M: direction, earlier numbers, measuring, who it applies to, fewer (12 November 2026)

Audit items 13, 17, 18, 19 and 20 of `tally/docs/design/2026-11-11 What Tally collects but does not use (audit).md`.
Every choice by two independent subagents in three rounds (`pipeline/tally-v1/QUESTIONS.md`, "job M"). New words on
screen and in file 2 are proposals for Daniel. Tally's own `decide()` is unchanged.

| Answer | What the tester now does | Where | Source |
|---|---|---|---|
| `q_dir` only up or only down | The read-back says the expectation and that the test is two-sided ("You expect a rise. The test is two-sided, so a fall would also be reported."). Power counts only results in the stated direction (so it is also the one-sided 0.025 power); the null run counts both | `engine.js` `questionParts`; `power.js` `once`, `signOf` | Policy 4.5; Ruxton and Neuhäuser 2010; Bland and Altman 1994 |
| `s_e_pm` with `s_e_n` | Every power figure at the one-sided upper 80% limit of the SD, s x sqrt(k / chi2_0.20(k)), k = n - 1; a paper's SD: the larger of that and 1.5 times; the power at s beside it; nothing below s. The dataset keeps s | `numbers.js` `spreadPlan`, `chi2Inv`; `power.js` `plan` | Browne 1995; Vickers 2003; policy 3.1 and 3.2 |
| `s_e_pmkind` not marked or not sure | Read as SE (the safer reading), the draft's sentence in both files, one power figure at the SD reading; a soft hint when the SE reading exceeds the typical value. A ± with no n is said not to be used | `numbers.js` `earlier`, `resolve` (`notes`) | Earlier numbers draft, lines 141 and 148; Nagele 2003 |
| `o_who` = several, each measuring every one | The mean per subject is analysed; two person columns in the made-up data (mean exactly the value; their own generator, so nothing else changes); file 2 names ICC(A,k) and ICC(A,1), or Krippendorff's alpha | `dummy.js` (`raters`), `scope.js` `measuring` | McGraw and Wong 1996; Koo and Li 2016; Hayes and Krippendorff 2007 |
| `s_morder_done` = a set order, with each holder on one side | Tied to the side: no test (as any tie without a column) | `scope.js`, `engine.js` `outsideBlocks` | ARRIVE 2.0 item 4b |
| `s_morder` = our own order; `s_morder_done` = set (no shared holders) or not sure; `s_mtime` = different times; `s_prep_who` both or in turns, `s_giver` both; `s_lot` every week or day, `s_batch` more than one, `s_lot_done` changed | A caution each in file 2. Lots: never a block term | `scope.js` `measuring` | ARRIVE 2.0 items 4b and 5; Lazic, Clarke-Williams and Munafò 2018 |
| `o_sex` one sex, `o_donor_sex`, `o_elig` age, `o_reuse`, `o_chosen` all | One sentence in the read-back: "The result will apply to the 48 female C57BL/6J mice aged ... ; males are not studied, so it says nothing about them." Healthy only, the source, reuse and how they were chosen also go to FOR THE REPORT in file 2 | `scope.js` `appliesTo`; `engine.js` `scopeOf`, `planParts` | ARRIVE 2.0 items 8 and 18; SAGER 2016; CONSORT 2010 items 4a and 21 |
| `r_smallest` with a spread from the earlier answers | "What your study can show" speaks in the trialist's unit: how often that change is found, and how many a side find it 8 times in 10 (noncentral t, two-sided 5%, at the upper limit; holders, two readings and the start value with the draft's defaults, said in "more") | `engine.js` `canDoOwn` | Policy 3.1 and 3.2; Lakens 2022 |
| `r3_reduce` = show me | File 2: the smallest number a side reaching 80% at the high end of the spreads, by the same simulation, 10,000 runs each, the same seeds for every number; the power at one fewer and at the spread itself. Search: from the normal-approximation formula, doubling, then halves | `power.js` (`fewer`, `nextProbe`, `startOf`); `prompts.js` | Policy 3.1 |
| One sex more variable (the option of job 2c), two-way with a spread for each sex | File 2: the present number split by the sexes' spreads (Neyman), and the smallest number with that split that reaches 80%, at least 3 a cell; the stated SD taken as the average of the two | `power.js` (`neyman`), `dummy.js` (`sexN`) | Drobniak and others 2024; Neyman allocation |

Checked (`test/jobm.test.mjs`, references `test/make_jobm_refs.py`, SciPy 1.18.1, statsmodels 0.15.0, NumPy): the
limit factors against `scipy.stats.chi2`; the direction-counted power against statsmodels `TTestIndPower`
(one-sided, 0.025), both directions; "fewer" against statsmodels at every n from 20 to 35 (simulation 28 a side,
statsmodels 28: 81.2% against 81.1%, 79.5% against 79.6% at 27); the Neyman split against an independent NumPy
simulation of the per-sex analysis (20,000 runs per number); the screen figure of walk `mice-m` against SciPy's
noncentral t with the ANCOVA variance factor 1 + 1 / (N - 4) (80.8%, "about 8 times in 10"), and against the simulation of the same design (81.7%, 4,000 runs).

**Not done.** The G20 screen (not built: the test is always two-sided, as in the first row above). The agreement statistic is named, not computed.
"Fewer" and the Neyman search are left out, and the file says so, when the test is slow at the study's size. The
screen figure uses Welch's t with default links; file 2's simulation is the check.

## Job W: findings 1 to 8 of the choice logic review (12 November 2026)

Source: `checks/2026-11-12 Choice logic review.md`. Findings 1, 2, 3 and 7 went to two independent statisticians, who
agreed (Q3 in round 3); `pipeline/tally-v1/QUESTIONS.md`, 12 November 2026, job W. Findings 2, 6 and 7 were first
confirmed in the page (`checks/choice-logic-2026-11-12/walk-w.mjs`).

| Answers | Before | Now | Label |
|---|---|---|---|
| A yes or no, shared holders, `q_sex` yes (sexes apart) or `q_second` yes | Two-way ANOVA on holder shares, with a caution that said the second thing is not tested | The same test; the caution now says each holder counts once as a coarse share. At run time a combination of side and the second thing with fewer than 2 holders falls back to the additive model (the second thing a term, its effect on the result not tested); no spread at all is refused (Hayes and Moulton 2017, ch. 9) | C38, then row 17 |
| `q_sex` yes, both sexes in every shared holder (`sexApart` false, more than 1 to a holder), a number, two sides, nothing else allowed for, no readings over time | Row 17, then the analysis refused (split plot) | Welch on one value per holder (the mean of the female mean and the male mean) as the result; the interaction by Welch on the female-minus-male difference in each holder, compared between the sides; holders with one sex only left out of both and counted (Matthews and others 1990; Mead, Gilmour and Mead 2012). id `splitsex`, coverage C34 | C38 with C32, then row 1, with C34 |
| The same with a score, a count, a yes or no, three sides, a block, or readings over time | As above | Sex taken into account (the sexes averaged in each holder where the kind allows it); a caution says whether it acts differently in females and males is not tested | the usual C38 label |
| `q_sex` yes and `q_second` yes, not a crossover | Two-way by sex, the second thing silently dropped | No test: three things varied | none |
| A tie question answered "Not sure" (done) | The usual test, nothing said | The usual test; assumed "taken as yes"; a caution that the comparison is not fair if each level held one side; the option's note on the screen says the same | unchanged |
| A tie question answered "Not decided yet" (plan) | The usual test, nothing said | The usual test; assumed "plans as if every side will be in each level"; advice to put every side in each level; the option's note says the same | unchanged |
| `o_when` "Not decided yet" | Taken as at the end, nothing said | The same, stated under assumed | unchanged |
| A crossover with other amounts or other things | `o_amounts` ignored, nothing said | Since job N: three conditions in turn, stated under assumed | job N's |
| Several main results, one with no test for its kind | The result was dropped from the family, which shrank silently (found in job W; the refusal line could not run) | The family is refused, naming the result and its own reason | its own label |

Also: answers are read only while their screen is still asked (`outsideFacts()`, the read-back, the made-up data), so a
`q_sex` answer left from another path no longer counts (finding 6; section 1 is locked in the built-in session, so only
a session file without the lock could reach it). A shared level is judged after a tied place becomes the unit (finding
4). `summaryWhy.median` and the median branch in `analyse.js` were removed (dead since job D).

Not done: the split-plot for scores, counts, yes or no, three sides, blocks or readings over time (the sex question is
said to be unanswered); a balance check for three things varied (the tester's data are always made up, so it would only
check its own numbers).


### Job W: a lot on one side (12 November 2026)

| Answers | Now |
|---|---|
| `s_lot` week or day, or `s_batch` more (plan), or `s_lot_done` no (finished), then `s_lot_all` / `s_lot_all_done` = all or own | The usual test; `scope.js` caution: the result applies to these lots only |
| The same, then split or "Not sure" | Tied to one side (`engine.js` `outsideBlocks()`, no column): no test |
| `s_lot` own with the way round it not taken, each subject in a holder of its own | The test stands (the lot is nested in the unit), with a caution |
| `s_lot` own, shared holders, 2 or more a side | The test stands (unchanged) |
| `s_lot` own, shared holders, fewer than 2 a side | No test (unchanged) |

A session file without the new screens keeps the older caution. Decision: `pipeline/tally-v1/QUESTIONS.md`, "one rule for
a lot on one side". The lot caution of `choice.js` no longer quotes the old `x_s_lot` wording (the screen was reworded with
Daniel's yes).
