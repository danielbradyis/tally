# Fly studies 2 to 4 walked through the session tester (18 November 2026)

Branch `claude/tally-flies-walks`, from `claude/tally-consolidated` (tip 12760a95). Pack `packs/flies.json` as on that tip. Each study was answered as the worked example's scientist would (`tally/docs/design/chat-trials/2026-11-17 Drosophila trial runs/`, sections 1 to 3). Run from `tally/`:
`EXPECT_END=1 node tools/session-tester/test/walk.mjs flies tools/session-tester/test/flies-<n>.json`.
"Test chosen" is `context.choice` from the outside-check files (`FILES=dir`). Nothing in the engine, questions or pack was changed.

| Walk file | Reaches the end | Test Tally chose | Test in the worked example | Same? |
|---|---|---|---|---|
| `flies-2a-mutant.json` (mutant against w1118-iso, both sexes) | Yes, 51 screens, no problems | C38 then C32 "additive": one value per vial, log values, genotype + sex, no interaction | log(TAG/protein) ~ genotype × sex + batch; result in each sex (Holm); interaction as a second question | No: no interaction, no result per sex, no batch |
| `flies-2b-rnai.json` (knockdown against both parental controls) | Yes, 51 screens | **None** ("no test (described)") | Knockdown against each parental control, an effect only when both agree (intersection-union), × sex, + batch | No |
| `flies-3-infection.json` (Rel[E20] and w1118, infected and sham) | Yes, 88 screens | **None**, because `q_course` was answered "Not sure" (neither option fits survival). With "The difference at the last reading": row 34, Kaplan-Meier and log-rank; with that answer the plan also says "The last reading counts, allowing for where each started" | KM and log-rank, Cox hazard ratio, experiment as stratum, vial as cluster; genotype in infected flies is the main question; genotype × infection | No: no Cox, no stratum, no cluster, interaction not built ("coverage row 33 ... not built"), main question inverted |
| `flies-4-sleep.json` (slpX and w1118, one fly to a tube, 4 monitors) | Yes, 49 screens | **None** with `q_course` "Not sure". With "The difference at the last reading": C32 with C35, ANCOVA on a start value (there is none) | genotype × sex + monitor as block, one value per fly (mean of days 2 and 3), result in each sex; six secondary sleep measures, Holm | No |

## Study 2: mutant and RNAi against controls, fat stores, both sexes

| Screen | What is wrong | Kind |
|---|---|---|
| `o_line` | One "A mutant or transgenic line" only: no screen to name it (lipX[1]), say how it was made, or name its control. RNAi needs three named genotypes (Cg>RNAi, Cg>+, +>RNAi); none can be named | Missing question |
| `n_groups` | "W1118 and mutant or transgenic line": w1118 capitalised (fly genotype names are case-sensitive); with three lines "W1118, canton-S and ..." | Wording |
| `n_groups` "Other groups (type them)" | Typed names are lower-cased: "cg>lipX-RNAi, cg>+" in `q_summary` and `r_check`; three typed groups give no test | Bug |
| `o_differs`, `q_summary`, choice "why" | A mutant is treated as "nothing given": "Nothing is given on purpose, so a difference would show that the groups differ, not what makes them differ" and the STROBE observational caution. A mutant on a matched background is a deliberate genetic change | Wording and logic |
| `o_units` | Typing "µg TAG per µg protein" after tapping "Fat stores: µg per fly" is ignored: `s_e_mean` and `s_e_pm` still say "µg per fly" | Bug |
| pack `measures.fat` | Unit "µg per fly" only; labs normalise to protein or body weight | Pack |
| `o_about`, `o_limit`, `r_check` | Counts flies ("160 flies is the most available"); the unit is the pooled sample of 5 (32 samples) | Wording |
| `s_groupmeas` | "Is fat stores taken for each fly, or for the whole vial?" asked after the pool screens already said 5 flies per reading, 1 reading per vial | Overlap |
| `q_zero`, `q_zero_what`, `o_when`, `s_e_mean` | "Can fat stores ever be zero", "Is fat stores one of these?", "How often is fat stores measured?": plural noun with "is" | Wording |
| `o_elig` "Only flies of a set age" | The age is never asked, yet `r_check` says "The result will apply to flies of the set age" | Missing question |
| Missing | Genetic background and control (outcrossed generations, isogenic, rescue or second allele); both parental controls for GAL4/UAS; mated or virgin; age in days; batches (`s_runs` is asked only when something is given, so the two crosses a week apart are lost); "in each sex?" (no `q_sex`); smallest change that matters (`r_smallest` and `r_number` not shown); blinding (no `r_codes` or `r_analyst`: measuring TAG blind to genotype is possible) | Missing questions |

## Study 3: infection survival

| Screen | What is wrong | Kind |
|---|---|---|
| `q_course` | "From the readings of survival after infection or stress over time, which answer do you want?" Neither "The difference at the last reading ... allowing for where each fly started" nor "How fast it changes ... rise or fall faster" fits survival; "Not sure" gives no test | Wrong question for a time-to-event measure |
| `q_aim`, `q_summary` | "Does P. rettgeri change survival after infection or stress?": the measure name repeats the cause | Pack label |
| `o_units` | "Survival after infection or stress: not named yet": no time unit (hours) for a `time` measure | Pack |
| `s_e_mean`, `s_e_pm`, `s_e_pmkind` | "what was the average survival ...? And the ± ...? SD or SE?": survival is given as % dead by a time or a median; typed "50 % dead by 120 h" is taken as a mean | Wrong question for survival |
| `r_smallest`, `r_number` | Asks a "change" in units; "2.5 times as fast" (a hazard ratio) is shown as "how the 2.5 times as fast that matters to you compares" | Wording |
| `s_repeat_any` | "Do you measure each fly once, or several times in a row?": survival is checked repeatedly but is one event per fly | Wording |
| `s_mday`, `s_mtime` | "will all the flies be done on the same day? ... same time of day?": checks run over 5 days at set hours; the plan then says "measured over several days ... at different times of day" as a fault | Wrong for survival |
| `s_drop` | Escaped or lost flies are censored, not lost; no screen asks how lost flies are handled | Missing |
| `q_line` | "Do you want to know whether P. rettgeri acts differently in each genotype or stock?": the example's main question is the genotype in infected flies; the tester makes infection the main comparison | Logic |
| `s_place` | "P. rettgeri needs a incubator of its own" ("a incubator") | Wording |
| `s_live_same` | "If the other flies get a different strain": "strain" reads as a fly strain here | Wording |
| Choice | Interaction "coverage row 33, which is not built"; repeat of the experiment "ignored" | Gap |
| Missing | The event (death); check times typed only as free text; follow-up end (120 h); censoring words (escaped, lost on transfer, alive at end); vial as cluster; sham named as the control of the prick (offered, good); dose checked by plating (`s_live_check`, good) | Missing questions |

## Study 4: sleep from activity monitors

| Screen | What is wrong | Kind |
|---|---|---|
| `q_course` | Asked because `o_when` is "All the time, logged by a machine"; neither option fits (day 1 dropped, days 2 and 3 averaged). "The difference at the last reading" gives an ANCOVA on a start value that does not exist; "Not sure" gives no test | Wrong question |
| `q_course` | "Does sleep rise or fall faster with it?": "it" is unfilled when nothing is given | Wording |
| `r_excl_link`, `r_missing` | "Could that happen more often with it than without it?", "If some flies are lost, could it be the reason?": "it" again | Wording |
| `s_repeat_any` "Several times in a row" | Leads to `s_repeat_n` "How many readings do you take at one go? Two (in duplicate)" and `r_minread`: wrong for days of logging | Wording |
| `o_alone_why` | "The equipment holds one fly at a time" fits; good | |
| `o_units` | "Activity: not named yet"; the typed "beam crossings per waking minute" is not used | Pack, bug |
| `q_zero` | "Can sleep ever be zero": correct to answer yes, then `q_zero_what` is skipped; fine | |
| Missing | Monitor type (single or multibeam); the sleep rule (5 min without a beam crossing), sealed; monitors as blocks and the layout (no `s_place` when nothing is given); light cycle and days; acclimation day dropped; dead-fly rule (typed only into `r_other_excl`); mated or virgin; which part of sleep is the main result (total, night, bout length); secondary sleep measures as one family | Missing questions |

## All three studies

| Item | Detail |
|---|---|
| Nothing given on purpose | With `o_differs` "No", Tally skips repeats (`s_runs`), places (`s_place`), smallest change (`r_smallest`), what the study can show (`r_number`) and blinding (`r_codes`, `r_carers`, `r_analyst`). Genotype studies need all of them |
| Sex | No screen asks for the result in each sex; both sexes always go to the additive model (no interaction) |
| Pack words | `place` "incubator" makes "a incubator"; `holder` "vial" fits 2 and 3, not 4 (tubes in monitors) |
| Study 1 (not in this brief) | `s_picture` says "about 3 flies in each" when 10 per vial was entered |
