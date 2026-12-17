# Choice logic review (job V, 12 November 2026)

Read-only review of `choice-map.md` against `choice.js`, with `engine.js` (`outsideFacts`, `outsideBlocks`) as the
source of the facts. Nothing but this report and its script was written. Branch `claude/tally-logic-v`.

**Status: finished.** Section 1 was run (1,088,640 combinations through `choice.js`). Sections 2 (`engine.js`) and 3
(`analyse.js`) were read, not run: the engine needs a browser walk, which did not fit this job's budget. Each finding
says "run" or "read".

## Summary, worst first

| # | Finding | Reached from the questions | Evidence |
|---|---|---|---|
| 1 | A yes or no with holders and a second thing: the file says the second thing is not tested, the test is two-way ANOVA on holder shares | yes | run |
| 2 | "Ask about sex" with both sexes in a holder (education always; sports and psychology with shared holders): `choice.js` names row 17, `analyse.js` then stops with "needs a split-plot model" | yes | choice run, analyse read |
| 6 | A stale `q_sex` answer survives a change of `o_sex`: a one-sex study gets a sex column and a sex analysis | yes, by going back | read |
| 3 | Sex and a second thing both asked: three things varied, analysed as two, the second dropped without a caution | yes | run, engine read |
| 7 | "Not sure" or "not decided" on a tie question: the usual test, no tie and no block | yes | read |
| 8 | Small gaps between the map and the code (list below) | | read |
| 4, 5 | Two faults on the safe side that the questions cannot reach today | no | run |

No safety rule is broken anywhere: no combination gives a test where the map says none.

## Method

`checks/choice-logic-2026-11-12/enumerate.cjs` (run: `node tools/session-tester/checks/choice-logic-2026-11-12/enumerate.cjs`
from `tally/`) calls `choose()` on every combination of: anything given (3), kind (7), crossover (3), amounts (4),
the sex question (4), a second thing (2), when measured and which answer (5), holders (none, 1 a side, 4 a side),
sexes apart or not, a block or none, and 9 tied layouts (none; one level a side with and without a column; 3 and 3;
1 and 3; a shared level; a lot; two tied things; unit with a lot). 1,088,640 combinations. `choose()` is one function
with early returns, so one outcome per combination holds by construction; the script checks the outcome against the
map's rules.

Not enumerated from `questions.json` screen by screen: the engine needs a browser, and the walk costs more than this
job's budget. The link from answers to facts was read in `engine.js` (section 2).

## Safety rules: all hold (0 violations in 1,088,640)

| Rule (from the map) | Result |
|---|---|
| One level on a side, nothing shared: never a test | holds |
| A crossover with anything tied: never a test | holds |
| Shared holders: a test only on one value per holder | holds |
| Fewer than 2 holders a side: never a test (unless a tied place with 2 or more a side is the unit) | holds |
| A level shared by every side: a test only as a term of the additive model | holds |
| Nothing given, or kind not known: never a test | holds |
| "How fast it changes": never a test | holds |
| Every refusal carries a reason; no test carries a refusal text | holds |

No later rule overrides a safety rule: `chooseOne()` settles the ties before `chooseInner()`, and `choose()` (several
results) returns at once when the first result has no test.

## Findings from section 1, worst first

### 1. A yes or no with holders and a second thing: the caution contradicts the test (2,880 combinations)

Answers: yes or no result; shared holders (or a tied place, 3 a side); `q_sex` yes or `q_second` yes; not a crossover.
`choice.js` line 139 writes "The second thing is not tested: for a yes or no ... Tally compares the sides only".
Line 191 then turns the share per holder into a number, so `decide()` returns row 17 and the label is "C38, then row
17": two-way ANOVA, which does test the second thing. The map has no row for this (its C38 row says "share with a
yes, then the usual row", and "C38 before row 17" is listed as reached, with no word on a yes or no).
Either the caution or the test is wrong. Needs two statisticians: a two-way ANOVA on shares of 2 to 5 subjects per
holder is doubtful.

### 2. Sex as a second thing with both sexes inside a holder: row 17 on holder values (768 combinations)

Answers: `q_sex` yes; shared holders with both sexes in each (sports teams, or places as the unit: `sexApart` false);
a number. Result: "C38, then row 17". One value per holder cannot carry a sex: the map's own C32 section calls this
layout a split plot and says Tally has no model with two error terms (coverage row 34). The map covers this layout
only for "take sex into account" (C38 with C32), not for "ask about sex". Section 3 checks what `analyse.js` does
with it.

### 3. Sex and a second thing both asked: three things varied, treated as two (1,024 combinations)

Answers: `q_sex` yes and `q_second` yes; not a crossover. Result: row 17, two-way ANOVA, named for sex; the second
thing appears only under "assumed" ("not named; 2 levels used, crossed with the first") and no caution says a third
thing is dropped. The map's input table says "`q_sex` yes, or `q_second` yes: two" and has no row for both.

### 4. A shared level judged before the unit is applied (not reachable from the questions today)

`chooseOne()` tests whether a shared level can be a model term (`t0`, line 266) on the facts before the tied place
becomes the unit. Facts: yes or no; no holders; place tied 3 and 3; measuring day with one shared level. `t0` is
Fisher, so the measuring day is refused ("no test"), although with the place as the unit the shares would take the
additive model. The error is on the safe side (a refusal), and the engine never sends `shared`. Low.

### 5. Several main results, one of another kind, with a shared level: the refusal names the wrong reason

Facts: first main result a number, second a score; a tie with one shared level. The first gets C32; the second gets
"no test (tied to one side)"; `choose()` line 308 then refuses all with "One of the main results has no test in Tally
for its kind", label "not built". The refusal is right; the reason and label hide the tie. Not reachable today
(`shared` is never sent). Low.

## Rows of the map against the labels `choice.js` can return

Reached in the enumeration: rows 1, 3, 5, 7, 8, 10, 11, 17, 24, 25, 26, 34, refusal 19, "no test (tied to one side)",
C32, C32 with C35, C35, C38 before rows 1, 3, 8, 10, 11, 17, 19, C32 and C35, and "C38 with C32" before rows 1, 8, 11,
C32 and C35. This matches "What the tester's questions reach", with two small gaps in that list: "C38, then row 11"
and "C38, then row 19" (a refusal) are returned but not listed.

## Section 2: from the answers to the facts (`engine.js`, read)

`outsideBlocks()` matches the map's list "What counts as tied" answer for answer. A plan answer and a done-study
answer for the same thing cannot both count: each is read only while its screen's conditions hold (`g_data`), so a
block ("both in every room") cannot override a tie ("each had only one") from the other branch.

### 6. A stale answer to the sex question is still used

`outsideFacts()` reads `q_sex`, `q_second`, `o_cross`, `o_amounts`, `o_when` and `q_course` straight from the stored
answers, without checking that the screen is still asked (`outsideBlocks()` does check, through `id()`). Going back
does not clear later answers (`back()`, line 676).
Answers: `o_sex` both; `q_sex` "yes" (or "take sex into account"); back; `o_sex` female. `q_sex` is no longer asked,
but its answer stays: `factors` is two (row 17 by sex), and line 1035 (`hasSex = ... || sexQ || usesSex`) gives the
made-up data a sex column. The read-back says "males are not studied" while file 2 tests sex.
Only `q_sex` can go stale this way: the other five depend on `o_differs` or the pack alone, and a stale `q_course` is
ignored once the readings are no longer repeated.

### 3, continued. Sex and a second thing in the engine

Line 1038: `factor2: second && !sexQ`. With both answered yes the made-up data have no second thing at all; file 2
still lists it under "assumed".

### 7. "Not sure" and "not decided" on a tie question

Answers: a finished study; `s_place_done`, `s_delivery_done`, `s_start_done`, `s_mday_done`, `s_mplace_done`,
`s_mtime_done` or `s_meas_split` "not sure" (`s_runs_done` "ns"); or a plan with `s_place` ... "not decided". The fact
is neither a block nor tied, so the usual test is given as if the thing did not vary. The map says only "no" and
"split" tie; it does not say what "not sure" does. The place screen tells the trialist "Tally then takes one room on
each side, so the room and what is given cannot be told apart" (line 209), which `choose()` does not do. One of the
two is wrong. Whether file 2 carries a caution for these was not checked (only the measuring order has one,
`scope.js` line 46).

### 8. Small gaps between the map and the code

- `o_when` "not decided" is taken as "at the end" with nothing under "assumed". Not in the map.
- The tie from job M (`s_morder_done` set, with shared holders) is in the job M table but not in the list "What
  counts as tied".
- The map's inputs table gives `x.k` 3 for amounts or other things; the map never says a crossover ignores
  `o_amounts` without stating it under "assumed" (the code states nothing).
- "C38, then row 11" and "C38, then row 19" are returned but missing from "What the tester's questions reach".
- The map's "Not done" under "Tied to one side" still says the number of levels is not asked; job D's section, lower
  down, says it now is (for the place). The two paragraphs contradict each other.
- `summaryWhy.median` in `choice.js` (line 202) is dead since job D (the summary is never a median); `analyse.js`
  line 38 still has the branch.

## Section 3: `analyse.js` (read)

Every id `choose()` can return has a branch: additive, ancova, welch, mannwhitney, welchanova, kruskal, twoway,
pairedt, wilcoxon, mcnemar, fisher, chisq, kaplanmeier. No branch exists for an id `choose()` cannot return, apart
from the median above.

Finding 2, confirmed by reading: line 317 stops when more than one level of the second thing is found within one
holder ("needs a split-plot model, coverage row 34"). So for "ask about sex" with mixed holders the choice, the
screens and the read-back name two-way ANOVA, and the analysis then refuses. The refusal belongs in `choice.js` and
the map, where the trialist is told. Education always has shared classes with both sexes, so every education study
that asks about sex with a number takes this path.

Finding 1: line 35 turns a yes into 1 for the share per holder, and line 315 passes the second thing to `units()`
for two-way, so the two-way ANOVA on shares does run (when the second thing is the same for a whole holder). The
caution that says it is not tested is then false.

## What this rests on, what is not done, what would make it better

- Rests on: a full enumeration of the facts through `choice.js` (script in `checks/choice-logic-2026-11-12/`), and a
  reading of `engine.js` lines 116 to 230 and 960 to 1040, `analyse.js` lines 20 to 60 and 240 to 360, and the whole map.
- Not done: no browser walk, so findings 2, 6 and 7 are from reading and need one walk each to confirm (education
  with `q_sex` yes; mice with `o_sex` changed after `q_sex`; mice finished study with `s_place_done` "not sure").
  `power.js`, `dummy.js` and `prompts.js` were not checked against the choice. No statistics were recomputed.
- Better: an enumeration from `questions.json` itself (every path of every pack through the built page), kept as a
  test, would catch stale answers and screen-to-fact gaps on every run. Findings 1 to 3 and 7 each need a decision
  by two statisticians before any code changes.
