# Answer patterns that still end with a blocking answer (19 November 2026)

For the statistics manager. Counts are combinations of the chooser grid (`test/grid.mjs`, 27,216 in all; each combination weighed equally, so a count shows where the gap is, not how often users meet it). Each ends with a worded blocking answer (`blockers-words.json`), never empty (`test/grid.test.mjs`).

| Code | Combinations | Pattern | What is needed (statistics manager, 19 November) |
|---|---|---|---|
| three_things | 4,536 | What is given plus two of: sex, a second thing, a strain, all asked about | Linear model with the given thing, both other factors and given x each (Type III); `tally/engine/lm` has it, not wired to the tester |
| in_turn_three | 4,032 | Three or more conditions in turn: with shared holders (any kind), or a category or time result | Shared holders: average within holder per condition, then the repeated analysis (Friedman, Cochran's Q); time: stratified Cox; unordered categories: block |
| shared_kind | 1,944 | Shared holders with a result sorted into kinds (category) | Ordered: mean score per holder, then Welch; unordered 3+: block |
| two_questions_scores | 1,728 | A score or count with sex or a strain asked about | Counts: negative binomial GLM with the interaction; scores: ordinal regression; neither built |
| speed_kind | 1,044 | "How fast it changes" for a count, score, yes or no, category or time | Counts and scores: one slope per subject, then Welch or Mann-Whitney (honest, but the made-up data give no readings over time for these kinds yet); others need longitudinal models |

Unblocked today: survival with readings over time (no course question), "not sure" which reading (the last, allowing for the start), several main results with three or more sides (each result's follow-up family, Holm across), a time until an event with shared holders (share with the event by the end per holder, then Welch; checked against SciPy, `checks/2026-11-19-flies-5-daniel/time-shared-output.txt`).

## Recount after engine wiring 2 (19 November 2026, branch `claude/tally-tester-engine-wiring-2`)

27,216 combinations: 14,400 named test (was 13,932), 12,816 worded blocking answer (was 13,284), 0 empty. New named tests in the grid: `ordinal2` 216, `nbtwoway` 216, `clusteredcat` 36. Blocking answers now: three_things 4,536, in_turn_three 4,032, two_questions_scores 1,296 (the rest: a second question with something else allowed for, holders or a start value), shared_kind 1,152 (a time or a category in shared holders with a second question or something allowed for, or a time checked once a day or less), speed_kind 1,044, cross_time 756. Outside the grid's facts (named lines, the checks, every subject reaching the event): `icluster` (Daniel's fly study: shared vials, checks once a day or less, the line question), `coxinteraction`, `vialfrailty`; a line with two or more controls, or three or more sides, gets the worded answer `line_each_control_time`.

## Recount after engine wiring 3 (19 November 2026, branch `claude/tally-tester-engine-wiring-3`)

27,216 combinations: 14,400 named test, 12,816 worded blocking answer, 0 empty (unchanged: the new routes lie outside the grid's facts or below the choice). Daniel's fly study with 2 to 5 control lines now runs `icluster` or `coxinteraction` against each control in turn, by the intersection-union rule (each P at 5% unadjusted, the same direction, the largest P; catalogue row 9), the combined call labelled unvalidated; `line_each_control_time` now covers three or more sides only. The control line is the engine's reference by name. Two-way with sex and each sex its own spread runs `twowayvar`; two-way with a start value and nothing else allowed for runs `ancova2`. Not done: three_things (`threeway`), in_turn_three (`crossover3`/`friedman` for holders, `gcmh`, `crossovertime`), speed_kind (`geeslope`, slopes for scores), `icc` and `regression` (agree and relate are routed in observed.js, which does not call the engine).
