# Outside checks of Tally's test choice and results

## Progress note: sex and gender build (session_01UZiJVBXewNr5LSrXCYTkxn, kept current for a takeover)
- **Done and pushed (f69f947, d89bbc9):** job 1 (`x_s_lot` words); job 2a (screens `h_concept`, `h_age`, `h_form`, `h_seen`, wordings in `sexgender.js`, psychology and education ask sex, two more donor-sex answers); 2b as rules (`terms()`, `shared()`, stated in file 2; no gender column in the made-up data); 2d (the labelled weaker comparison, `weaker()`, walk `test/psychology-weaker.json`); records in `choice-map.md`, `README.md`, `tally/docs/log.md`, `tally/docs/STATE.md`. `test/sexgender.test.mjs` 7 of 7. Security review round 1: PASS.
- **Finishing session (session_01UZiJVBXewNr5LSrXCYTkxn follow-up, 12 November; stopped at the 150,000-token cap, verification only, no code changed):**
  - Science re-review of 213883c: **FAIL.** Fixed and passing: the "not shown" label, the weaker comparison's words (checked by NumPy simulation), the Lancet, YRBS and special-category lines. Still wrong (blocking): `shared()` hidden cells can still be worked out, because "fewer than 10" means 1 to 9 and "not shown" means 10 or more; a brute force over 3-cell tables with cells 0 to 25 found 321 recoverable cells, for example {woman 20, man 10, other 1} total 31, {a 9, b 9, c 40}, {a 1, b 10}. Fix asked: keep hiding the next smallest cell while the hidden sum equals the lowest or highest total the ranges allow; add those cases as tests. Polish: `engine.js` 883 "cancels only in part" should be "usually only in part".
  - Full run `node test/outside.mjs` (17 minutes): all walks pass except the two known old "page held" failures (mice-done 466 ms, mice-mixed 432 ms, limit 400 ms); 130 tests inside it pass. `node --test test/*.test.mjs`: 129 of 129.
  - Examples: NOT regenerated. `out/files/` keeps only the last walk, so each pack needs its own walk; still the pre-build pairs.
  - The four choices, round 1 of two independent subagents: (1) no gender term: both agree; (2) slope pooled within the sides: both agree, code correct; (4) only the report's row: both agree, code correct; (3) the start difference: **disagree** (one plain SD, one Hedges' g with the WWC correction; both say the "within 0.25 SD" flag must not read as meeting WWC, which does not apply with one site a side). Round 2 not run. Both also flagged: `terms()` still builds a term list from 6 while gender is never a term (label it "sensitivity only" or drop it); `weaker()` gives NaN without a word when the start values do not vary.
- **Third session of work (12 November, after Daniel's "just keep working"):** `shared()` rewritten: every hidden cell carries one mark, "not shown", with no range; further cells are hidden while the hidden ones could be worked out (one hidden cell, or hidden cells adding up to their own number); the total is withheld when nothing is left to hide. New test: every three-cell table from 0 to 25 at thresholds 5 and 10, no hidden cell recoverable by a reader of the table. Stated limit: not guarded against a reader who also reasons from the order in which the rule hides cells. Also: `weaker()` says in words when the start values do not vary (no NaN); `within025` removed (it could read as meeting the WWC rule); `terms()` marked as the rule for a sensitivity analysis only. `test/sexgender.test.mjs` 8 of 8. Still open: science re-review of this commit; choice 3 round 2; examples; job 2c.
  - Science re-review of 7c44205: **FAIL on one point, `shared()` PASS.** Its own brute force over 3-cell and 4-cell tables (cells 0 to 20, thresholds 5 and 10): 0 recoverable cells, 0 small cells shown, 0 totals given that reveal a cell. The stated limit is honest: a reader who knows the rule recovers cells in under 0.7% of tables with hidden cells (for example {5, 4, 4} at 5); not blocking, and now said in file 2 as well. Blocking: `weaker()` took start values that are all the same (0.1 on one side, 0.3 on the other) as varying, through a rounding crumb. Fixed in the next commit: flatness is tested on the values themselves, with the reviewer's case as a test. `test/sexgender.test.mjs` 8 of 8.
  - Examples regenerated after a rebuild, each with the numbers it was first made with: education, sports-mixed, psychology-tied; new pair psychology-weaker. Mice unchanged.
  - Science look at fb120b7: **PASS** (its own least squares: one side flat 1.7192982 and 1.2105263, near-flat values not flagged; all agree). One polish point taken: sums of squares that underflow also count as flat. **Verdicts now: security PASS (round 1, f69f947; the later commits changed `shared()`, `weaker()` and fixed text only and were not seen by the security reviewer), science PASS.**
  - Choice 3 settled in round 2 by two independent subagents: the plain start difference, labelled "no small-sample correction" (`pipeline/tally-v1/QUESTIONS.md`). All four choices agreed.
  - Full `test/outside.mjs` run on the build of fb120b7: all 12 walks without problems, 131 of 131 unit tests. After the last two small changes (a label, the underflow guard): rebuilt, all unit test files 130 of 130, the psychology-weaker walk without problems and its example pair regenerated. **The step is verified: tests pass, security PASS, science PASS.** Still open: job 2c (power with one sex more variable), not built; the Appendix B points listed in `choice-map.md`.
- **Job C (session_01UZiJVBiihZEsSVKS4DbAPh, 11 November 2026, branch `claude/tally-tester-c`): participant-form wordings checked word for word.** Every wording in `h_form` was compared with its primary source (links and dates now in `sexgender.js`). Mismatches fixed: NASEM (brackets on the two non-answers, the AIAN Two-Spirit option); GSS (the interim gender guidance of 11 December 2024 lists the two census questions and recommends waiting; it offers none); Sullivan (the sex line is "guidance", the trans question keeps its bracketed alternatives and its quotation marks); US federal (Executive Order 14168, 3(e), sets only "male or female" and no gender identity; the question is YRBS question 2); Lancet (its two-step sentence quoted); YRBS (questions 2 and 63; guide dated September 2026; the "no longer process" line is a STAT news report); HBSC ("required" replaced by the source's "mandatory questionnaire" and "since 1983"). `h_concept` no longer says every authority asks separately. Not read directly: cdc.gov refused this machine (read from copies another tool fetched); TransActual and FGEN claims. Independent subagent re-check: all MATCH apart from Sullivan's quotation marks and one overstated line, both then fixed. Appendix B 5 (rule agreed by two reviewers in round 2, not built: `choice.js` C17 and C18, `analyse.js`), 7 (unequal-split table checked against the exact OLS variance), 9 (WWC 5.0 and 2/6 two-sided) closed in the report. `node --test test/*.test.mjs` 130 of 130; `tools/questions-walk.mjs` whole; the page builds.
- **Job A (session_01UZiJVB9bPTvFyaW4xdFe9x, 12 November, branch claude/tally-tester-a):** job 2c built (one sex more variable), the two page-held failures fixed, the interaction rule (Appendix B point 5) built in the tester; security PASS (round 2, covering f69f947 onwards), science PASS (round 2); details in the section "Job A" at the end.
- **Next:** Daniel's reading of the new screens' words, and of the numbers-screen question on one sex varying more.
- **Not built (token cap):** job 2c, power with one sex more variable (Drobniak 2024): needs a per-sex spread in `dummy.js`, an unequal-variance analysis in `analyse.js`, a statsmodels reference, and the choice of that analysis by two independent subagents. Appendix B points 5, 7, 9, 10: listed in `choice-map.md`.

One row per session checked by an outside AI, added by `checks/record.mjs` (never typed by hand). Prompt 1 is
`tally-<code>.txt`, prompt 2 is `tally-<code>-prompt2.txt`, both from the session tester's numbers screen.

Tolerance, written down before the first check (11 November 2026): a result agrees when it matches to 4 significant
figures; a p value when it matches to 2 significant figures or within 0.001. The reference tools (SciPy, statsmodels,
`test/analyse.test.mjs`) remain the proof; the outside AI is a second check.

How to add a row, from `tally/`:

    node tools/session-tester/checks/record.mjs <tally-CODE-prompt2.txt> <reply-to-prompt-1.txt> <reply-to-prompt-2.txt> --ai "<name and version>" [--action "<what to do>"]

| date | code | pack | Tally's row and test | AI and version | AI's choice | agree | numbers checked, largest difference | verdict | action |
|---|---|---|---|---|---|---|---|---|---|

## Reviews of the build (11 November 2026)

Two independent reviewers in separate sessions, given the diff `b3e56464^..89568dfb` and the check output, not the
builder's conclusions. Their reports are on the branches `claude/practical-cori-shfavo-review-science` and
`claude/practical-cori-shfavo-review-code` (file `tally/tools/session-tester/checks/review-*.md`).

| Reviewer | Verdict | Findings | Fixed |
|---|---|---|---|
| science-reviewer | FAIL (one blocking) | 1. C38 before two-way ANOVA crashed (holder units had no factor level). 8. A yes or no or a category with sex asked: sex silently not tested. 9. Labels: "only the last reading" shown for a time until an event; whether the earlier ± was read as SD or SE not said; counts with a small spread are Poisson but the file gave the asked SD. Passed: ANCOVA for 2 and 3 sides against statsmodels (recomputed from the example file), the other 11 tests, the choice per design, the count and other generators (30 seeds), the references regenerated independently | All fixed: holder units carry the level, a holder with both levels is refused (split plot, coverage row 34), the second thing is set per holder; new fixtures `c38-twoway` and `c38-twoway-second` against statsmodels; a caution for yes or no and categories; the three labels |
| code-security-reviewer | FAIL (one finding) | 1. Typed side names (from `o_given`, `o_usual`) reached the files outside any fence: a 43-character answer planted a fake "ignore" line above the dataset. Passed: page escaping, the script policy and no network, safe file names, session file checks, input reading, failure handling, no edits outside the tester, licences | Fixed as a class: the dataset and every result use neutral codes (side A, B, C); the typed names, the measure, its unit and the kind of study appear only inside the fenced STUDY block; every other line from data passes through the scrubber; `prompts.test.mjs` asserts no typed text outside a fence |

The fixes were checked by the builder's tests (40 unit tests, the session file checks, nine walks); they were not
sent back to the reviewers for a second round.

## Independent review, round 2 (11 November 2026)
- Security (code-security-reviewer): PASS. One polish point (line and paragraph separators in typed text) fixed in 90a1d98c and 38be3e09.
- Science (science-reviewer): PASS on all seven checks: decide() copy identical to wizard.js 628 to 706; ANCOVA on cage means matches statsmodels to 6 significant figures (example T01); holder summaries, two-way type III and exact Mann-Whitney match to 1e-12; refs.json reproduced to 1e-9; the round 1 two-way fix holds; made-up data match the stated mean, SD and ICC over 400 seeds; labels present.

## Part B built: power by simulation (11 November 2026)

Built by one agent on Daniel's approval of part B; **not yet reviewed** (the managing session runs the two
independent reviews). What was built: `power.js` (power as the share of made-up studies in which the chosen analysis,
`dummy.js` then `analyse.js`, gives p below 0.05; the null run; low and high spread, share between holders and link
between readings; a seven-point curve; the 80% sensitivity; seed, generator, runs, Monte Carlo error), the POWER BY
SIMULATION block in file 2 (`prompts.js`), the sliced save in `engine.js`, the ranges in `numbers.js`, and the Power
field in `record.mjs`. Details and the cap: README, section "Power by simulation".

Agreement with the references (4,000 made-up studies per case, standard error 0.4 to 0.6 points; all within three):

| Case | Tally | Reference |
|---|---|---|
| Two sides, d 0.8, 26 a side | 81.5% | 80.7% (statsmodels `TTestIndPower`); 80.7% (NumPy simulation) |
| Two sides, d 0.5, 64 a side; d 0.8, 34; d 0.5, 86 | 80.4%; 91.0%; 90.1% | 80.1%; 90.2%; 90.3% |
| Paired, dz 0.8, 15 pairs; 0.5, 34; 0.8, 19; 0.5, 44 | 82.4%; 80.8%; 91.0%; 89.0% | 82.1%; 80.8%; 90.9%; 90.0% (statsmodels `TTestPower`) |
| Three sides, f 0.40, 22 a side; 0.25, 53; 0.40, 28 | 82.0%; 79.1%; 90.8% | 81.8%; 80.5%; 90.7% (statsmodels `FTestAnovaPower`, classical F; Tally runs Welch's ANOVA); 80.7% at 22 a side by a NumPy simulation of Welch's ANOVA with effects 0, 0.49, 0.98 |
| Cage means, d 0.8, 11 cages of 4 a side, share 0.20 | 79.7% | 80.6% (SciPy noncentral t); 80.4% (NumPy simulation) |
| Cage means: 27 x 4 at d 0.5; 9 x 4 at share 0.05; 7 x 25; 15 x 4 | 81.3%; 85.2%; 81.2%; 91.3% | 81.3%; 84.4%; 81.4%; 91.7% |
| ANCOVA, d 0.8, 20 a side, link 0.5 | 80.5% | 79.9% (NumPy simulation) |
| 80% sensitivity, 14 a side (1,000 studies per point) | 1.119 SDs | 1.100 SDs (SciPy noncentral t) |
| False-alarm rate: two sides; three; cage means; ANCOVA | 4.9%; 4.7%; 5.0%; 5.5% | 4.8%; 5.1%; 5.0%; 5.2% (NumPy null runs, 20,000 each) |

Every size of the checked group-size table that was tried reaches the power the table names, within the error.
Not verified: power for scores, counts, yes or no and time until an event against an outside tool; the page on
WebKit and Firefox (the walks use Chromium); the files have not been put to an outside AI.

The nine walks (seven packs with numbers typed, mice-done and mice-mixed with blank boxes), the session file checks
and 69 unit tests pass (`node tools/session-tester/test/outside.mjs`). In the walks the longest hold-up of the page
while the power was worked out was 129 to 215 thousandths of a second (Chromium), and the file saved by the button
was the same as the one made in one go.

## Part B review fixes (11 November 2026)

Three findings from the reviews of part B, fixed in the session tester only.

1. **Wrong (science review): file 2 contradicted itself.** The study read-back said "a change of about 1.8 times the
   usual spread" (mice T01), but 1.8 is in SDs of the cage means (noncentral t, 6 cages a side, df 10), while P7 gives
   +1.59 g with SD 2 g, so the read-back read as 3.6 g; education said 2.4 against P6's 25.9 / 15 = 1.7. Fix: in file 2,
   when the power block has a figure, the read-back line is now taken from the same simulation as the last figure
   ("It can show a change of about +1.59 g in body weight, 8 times in 10 (P7 above, from the same simulation)"), so the
   two are one number, with the holders and the allowing for the start included. Where there is no power figure (file 1,
   which stays blind, and file 2 with no power statement) the sentence names its unit: "times the usual spread between
   the averages of the cages" (or "between mice", or "of the differences within one mouse" when each has both). **The
   same sentence is on a trialist screen** (the plan read-back, `r_number`), with its siblings on the sex question and
   the "can show" screen's more text: their wording now names the same unit; no number and nothing else changed.
2. **Polish: time.** The power job aims at 20 seconds from a timing of the first studies, but large cases took 27 to
   40 s. The README, `power.js` and the "Runs" line of file 2 now say it aims at about 20 seconds and can take up to
   about 40.
3. **Polish: every made-up study fails.** `power.js` now sets the fault to `norun` when the test could not be run in
   any study, and P1 says the test could not be run, not that the difference was found in none of them.

Tests added: the read-back carries the 80% figure in file 2 and file 1 is unchanged (`prompts.test.mjs`); the `norun`
fault in `power.js` and its P1 wording (`power.test.mjs`, `prompts.test.mjs`). The example pairs for mice and education
were regenerated by the same automated walks (participant T01, numbers typed).

## Blind rehearsal with Claude agents (11 November 2026; not an outside AI)
Fresh agents read only prompt 1 (no repository access asked or used) and answered in its reply format; compared by the main session with prompt 2.
| Example | Blind agent's choice | Tally's choice | Agree? |
|---|---|---|---|
| mice T01 (Sonnet) | mixed-model ANCOVA, cage as unit, start weight and sex as covariates; check: cage means | one value per cage, then ANCOVA on start (C38, C35) | Yes on unit, start value and test. Differs on sex: the blind answer adjusts for it; Tally ignores it (coverage row 32 not built; the file says so). Confirms that gap. |
| education T01 (Haiku) | mixed model with class as random intercept; check: t test on the 8 class means, p = 0.41 | one value per class, then Welch's t test, p = 0.41072 | Yes. Same unit and the same p on class means. |
Not yet done: the prompt 2 recomputation by an outside AI, and any outside AI (ChatGPT, Gemini) run by Daniel.

## Part B reviews (11 November 2026)
- Security (code-security-reviewer): PASS; two polish points fixed in 31a8621d.
- Science (science-reviewer): round 1 FAIL (the read-back beside P7 used cage-mean SDs and contradicted P7); fixed in 31a8621d; round 2 PASS (1.80 and 2.38 confirmed by SciPy noncentral t; file 2 agrees with P6 and P7; norun fault and time wording correct).

## C32 reviews (11 November 2026, commits 5fe6e206 and 0f090a91)
- Security (code-security-reviewer): PASS. Polish: add a test for missing sex values.
- Science (science-reviewer): PASS. Mice cage-mean OLS (side + sex + start) matches its own statsmodels run to 4 significant figures, df 8; sports team-mean Welch matches SciPy; power and false alarms within 3 Monte Carlo SE of its own numpy simulation. Polish (not blocking): keep coverage labels out of walk comments; reword the mice sex-effect note for start/end designs (the start absorbs a sex shift); fix the walk's o_given answer ("get I want to know...") in sports and education.
- Examples remade: the mice dataset now carries a sex effect, so the earlier mice prompt 1 is replaced.

## Outside AI check, mice T01 with C32 (11 November 2026, run by Daniel)
| AI | Prompt 1 (blind) | Choice | Results 1-12 | Power | Verdict |
|---|---|---|---|---|---|
| ChatGPT 6.1 Sol High | cage-level ANCOVA, diet + start + sex | agree | all agree (lstsq, SciPy) | P1, P3-P8 agree; P2 3.7% vs 5.9% flagged; its 100,000-run null gave 4.96% | fail on P2 only |
| Perplexity (GPT 6.1 Sol) | cage-level ANCOVA, diet + start + sex | agree | all agree (statsmodels OLS) | all agree; largest gap P3 SD 3, 70.2% vs 73.1%; own simulation, CSV in `outside-2026-11-11/perplexity-power.csv` | pass |
| Gemini Argon, then 3.8 Flash | mixed model with cage random intercept, or cage-level ANCOVA; would ask about a diet x sex interaction | agree | all agree (statsmodels smf.ols) | "agree", but it quotes Tally's figures exactly, so not an independent check | pass (power not credible) |

Reading:
- The test choice and all 12 results agree in all three, each computed independently.
- The P2 "fail" is a fault in the prompt's rule, not in Tally: the rule compared two simulations as if one were exact. The difference of two 1,000-run estimates near 5% has SE about 1.0 point, so 3 SE is 2.9; 3.7 vs 5.9 differs by 2.2 and agrees. Tally's 5.9% is also within 3 SE (2.1 points) of 5%, and ChatGPT's 100,000-run null (4.96%) confirms the test holds its level. Fixed: prompt 2 now uses 3 x sqrt(SE1^2 + SE2^2) and asks for P2 against 5%.
- No outside AI reproduced Tally's simulations exactly: the sfc32-v2 generator is named but its code is not given. Each simulated the stated model with its own generator, which is the stronger check of the power itself.
- Gemini's question (does the diet effect differ by sex?) is the interaction, which Tally does not test and says so; it has its own coverage row.

## 2026-11-12: tied to one side, no test (audit item 1, option a): reviews

Step: `choice-map.md`, "Tied to one side: no test". Commits 3d06aa5 to 03b3a2f. Tests: `test/tied.test.mjs` 24 of 24; `test/outside.mjs` (all packs walked, 122 unit tests) all passed before the review fixes, and the choice, prompts and tied tests (37) pass after them.

| Reviewer | Round | Verdict | Findings and what was done |
|---|---|---|---|
| code-security-reviewer | 1 | PASS | Three small points, all fixed: a very large side overflowed the description (now by reduce, with a test); an empty side printed "infinity" (now "not defined"); no fallback for a pack without a place word |
| science-reviewer | 1 | FAIL | Every recomputed number agreed (12 descriptions to 4e-15; the room as the unit; the shared room; the power of the better set-ups by its own simulation). Two blocking: (1) a partly shared level with a test that ignores it (ranks, tables) is biased, 13% to 52% false alarms in its simulation: now no test unless the level is a term of the additive model; (2) the screen's figure for 4 places a side was in the spread of place averages: now in the spread between subjects, from the trialist's number. Also citations overstated or unlabelled: reworded |
| code-security-reviewer | 2 | PASS | The new list on the screen is built from escaped parts; the new branches do not throw. One word fallback added |
| science-reviewer | 2 | FAIL | One blocking: the crossover remedy ("draw the order by lot") does not undo a room, person or lot that stays with one condition. Fixed on the screen and in file 2: each is used for both conditions, with the order by lot |
| science-reviewer | 3 | PASS | Not blocking, left: the stub line for the labelled weaker comparison has no source (it is marked as not built); CONSORT 2012 and Hurlbert 1984 were not read in full by anyone (labelled in `choice-map.md`) |

The security reviewer did not see the last commit (03b3a2f): two sentences of fixed text and one comment, with the same escaped parts as before.

## Reviews: sex and gender, the lot screen, the weaker comparison (12 November 2026)

Step: `choice-map.md`, "Sex and gender in studies with people" and the weaker comparison under "Tied to one side". Commit f69f947, fixes in the commit after 2b8e37c. Tests: `test/sexgender.test.mjs` 7 of 7 before and after the fixes; `tools/questions-walk.mjs` and the session file checks pass; the walks psychology, education, cells, sports, psychology-tied and psychology-weaker ran without problems before the fixes. The full `test/outside.mjs` finished afterwards: all 12 walks without problems and 130 of 130 unit tests. Its walks used the page built before the review fixes (text and `shared()` only), so one more run after a rebuild is still due, and the examples are copied from that run.

| Reviewer | Round | Verdict | Findings and what was done |
|---|---|---|---|
| code-security-reviewer | 1 | PASS | Nothing blocking. Noted: `terms()` and `shared()` throw on bad input (intended; no caller passes session data); `weaker()` gives "not defined" when the start values have no spread; answer ids are only looked up in fixed tables, and no typed text reaches file 2 |
| science-reviewer | 1 | FAIL | Its own NumPy code agrees with the stored references to 6e-15 and with the JS to 3e-14 on all three cases; the ten wordings, the age bands, `terms()`, the gate for the weaker comparison and "no test" all pass. Blocking: (1) the second cell hidden in a shared table was labelled "fewer than 10" though it holds more: now "not shown"; (2) "a fixed difference cancels" was said of both figures, and is true only of the difference in mean change: reworded. Not blocking, all fixed: hidden cells that can only be 1 each are given away by their sum (the next cell is now hidden too); the Lancet line; the place of the Van Breukelen citation; the YRBS line; the special-category line now also for wordings that ask trans status directly; an unverified clause on the WWC's correction removed |

No second round: the fixes are not re-reviewed (token cap). The step is therefore NOT verified.
| 2026-11-11 | T01 | Sports science | C38 with C32, then row 1: One value per team (the sexes averaged), then Welch's t test | Claude Opus subagent, blind | Linear mixed model, jump height ~ group + sex, with a random intercept for team (two-sided test of group; Kenward-Roger or between-within df, about 5 df), equivalent in spirit to comparing the 8 team  | yes | 9 of 9 agree; power at +8, 65.5% against Tally's 68.6% (3.1 points, within the 4.5-point Monte Carlo tolerance); all numbered results 1 to 9 match to at least 6 significant figures.; power: own simula | pass | none; walk's typed answer for what was given reads as a placeholder (known walk fault) |
| 2026-11-11 | T01 | Psychology experiment | no test (tied to one side): NONE, ON PURPOSE. No test and no p value are given for this study. | Claude Opus subagent, blind | Linear model (two-way ANOVA / ANCOVA without interaction) of the rating on side + sex, i.e. a sex-adjusted comparison of the two sides (two-sided); Welch t-test as the unadjusted check. | yes | 6 of 6 agree; P4, 15.8 percentage points (mine 51.8%, Tally 36.0%); P2 14.3, P3 13.8, P5 11.5 also exceed the 4.9-point tolerance.; power: P1 agree (0%: with 2 site means a side the exact two-sided Ma | fail on P2, P3, P4 and P5 (results 1 to 6, P1 and P6 pass) | power P2-P5 disputed; second checker running |
| 2026-11-11 | T01 | Psychology experiment | no test (tied to one side): NONE, ON PURPOSE. No test and no p value are given for this study. | Claude Opus subagent, blind | ANCOVA (linear model): end score ~ side + start score + sex, two-sided test of the side coefficient. | yes | 11 of 11 agree; P1, 1.4 percentage points (20.9% against 19.5%), within its tolerance of about 3.8 points (P3: 1.2 points against a tolerance of about 1.7) (P6 site-only variant: 1.02 points against a | pass | prompt: state how sex is spread over sites and handled in site means, and how P6 is balanced; line 10 label (start only, not sex) |
| 2026-11-11 | T01 | School classes | C38 with C32, then row 1: One value per class (the sexes averaged), then Welch's t test | Claude Opus subagent, blind | Linear mixed model of test score with teaching (side) and sex as fixed effects and class (holder) as a random intercept, with small-sample degrees of freedom (Kenward-Roger or Satterthwaite, about 6 d | yes | 9 of 9 agree; power at +24 (P6): 78.1% v 80.4%, 2.3 points, within Monte Carlo allowance (3.9); for results 1 to 9 the largest difference is below 1e-5 relative (all match to 6 significant figures).;  | pass | wording: 'share one portion' for teaching; say a holder is a class; walk placeholder |

## Job G: blind outside checks of the other four examples (11 November 2026)
Each pair checked by a fresh Claude Opus subagent with no repository access: prompt 1 (above the IGNORE line) answered first, then prompt 2 recomputed with its own Python (SciPy, statsmodels, NumPy; own power simulations, 20,000 runs). Replies and scripts: `outside-2026-11-11/blind-subagents/`. Rows above, added by `record.mjs`.

| Pack | Choice agree | Numbers agree | Power agree | Verdict |
|---|---|---|---|---|
| education | yes | 9 of 9 (6 s.f.) | P1-P7 yes | pass |
| sports-mixed | yes | 9 of 9 (6 s.f.) | P1-P7 yes | pass |
| psychology-weaker | yes (no test) | 11 of 11 | P1-P6 yes | pass |
| psychology-tied | yes (no test) | 6 of 6 | P1, P6 yes; P2, P4, P5 no; P3 borderline | fail on power |

**Real fault (confirmed by a second fresh checker):** psychology-tied, the better set-up "4 sites a side, 3 in each, Mann-Whitney on site means" (P2, P4, P5). Tally 35.0%, 36.0%, 30.1%; checker 1: 49.3%, 51.8%, 41.6%; checker 2: 53.7%, 57.1%, 45.1% (tolerance about 4.7 points). Both find Tally's P3 (6 sites of 2, 79.2%) above the noncentral t ceiling (73.4%) and no single reading of the design reproduces P2 and P3 together; only "each site all one sex" or "site median" brings P2, P4, P5 near Tally's, and then P3 falls to about 55%. Suspect: how `dummy.js` places participants and sexes into sites of 3, or how the site value is formed, for the rank test on site means. Needs a look in `power.js`/`dummy.js` against a NumPy reference (not done here: no code changes in job G).

**Prompt faults, not Tally's:** (1) file 2 does not say how sex is spread over sites, how sex is handled in a site-mean analysis, or how the draw in a "within each site" set-up is balanced; a checker choosing otherwise can report a false fail (psychology-weaker P2, P4, P5 miss by 4.5 to 5.4 points without the sex term). (2) psychology-weaker line 10 adjusts for start only; label it so. (3) The walks' typed answer "I want to know if it changes the first measure" stands where the treatment's name should be (known walk fault). (4) Education: "share one portion" for teaching; "holder" not said to be a class.

The choice differences are of form only: each checker chose a mixed model (cluster random intercept, sex fixed) or ANCOVA with sex, and accepted Tally's cluster-means analysis or "no test" (site tied to side) as correct.

## Job D: several places a side, C32 polish, the job G power fault (12 November 2026)

Step: `choice-map.md`, "Several places on each side, the place the unit (job D)". Commits 8bcc47a, 698a51b, 3e1dd7d, 9bbc355, d6e50dd on `claude/tally-tester-d`.

**Job G fault (psychology-tied, better set-up 4 sites of 3).** Cause: the tester took each holder's median for scores and counts; the blind checkers took the mean. The tester's own simulation (4,000 studies): median 33.3%, mean 49.7% (checkers 49.3% and 53.7%). P3 (6 sites of 2) above the checkers' noncentral t ceiling is not a fault: the sexes alternate, so each site of 2 holds one of each and the made-up sex difference cancels inside every site value; file 2 now says how the sexes are spread. Two independent subagents agreed: the mean per holder for scores and counts (`pipeline/tally-v1/QUESTIONS.md`). Fixtures and references remade with SciPy 1.18.1 and statsmodels 0.15.0. Prompt faults also fixed: how sex is spread and how a holder's value is formed; what a holder is ("Here a holder is a class"); the weaker comparison's line 10 labelled start only; the walk name for what is given; education's read-back "taught it together".

**C32 polish.** Coverage labels moved out of walk comments (they reached the trialist's comment column, and so prompt 1); o_given named in the default walk; the start/sex note gives the share the start takes out (holder-level formula with holders); rows with no value for sex, a block or the holder or place are refused (tests in `analyse.test.mjs` and `tied.test.mjs`).

| Reviewer | Round | Verdict | Findings and what was done |
|---|---|---|---|
| code-security-reviewer | 1 | PASS | Polish: a place word equal to a column name (side, value, sex ...) made a duplicate column: now gets " (place)" (698a51b) |
| science-reviewer | 1 | FAIL | Analyses agree with statsmodels and SciPy to 1e-9 in every layout; power within 3 SE of its own simulation. Blocking: uneven place numbers used the smaller count on the screen (now the two-sample noncentral t, 4 v 12 gives 1.74); a blank place was a place of its own (now refused). Polish: start share, "holder" wording |
| ui-critic | 1 | FAIL | Blank or unreadable boxes led to a false screen; no "Not decided yet"; no consequence for a finished study with one place: all fixed (3e1dd7d). Older screens' wording: for Daniel |
| ui-critic | 2 | FAIL | "Not decided yet" hid that no test follows; message too early and wrong for 0; order: fixed (9bbc355). Keyboard access to answer tiles: across every screen, for Daniel |
| science-reviewer | 2 | FAIL | Start share with holders needed the holder-mean slope; the "within each level" sentence was untrue for 2 or 3 holders a side with sexes apart: both rewritten exactly (d6e50dd) |
| science-reviewer | 3 | PASS | Both statements checked by algebra against dummy.js and analyse.js; polish (third block, first side) applied |
| ui-critic | 3 | FAIL | A stale "Not decided yet" could raise x_s_place after changing to three sides: gated; keyboard access added to this tile; the repeated sentence cut; comment fixed |
| ui-critic | 4 | PASS | All round 3 points fixed; polish applied: aria-pressed on the tile, "Tally then takes" |
| code-security-reviewer | 2 | PASS | Whole diff from 698a51b: every new text escaped; bad place input safe; blank refusal inside try/catch |

**Final run after merging `claude/practical-cori-shfavo`, job A included (12 November 2026):** `test/outside.mjs` all 15 walks without problems, 146 of 146 tests; `tools/questions-walk.mjs` passes. Examples remade from that run (mice, education, sports-mixed, psychology-tied, psychology-weaker; new pair education-places). The job G figures now: psychology-tied P2, P4, P5 52.8%, 56.0%, 45.5% (checkers 49.3/51.8/41.6% and 53.7/57.1/45.1%: within the tolerance of about 4.7 points); P3 79.2%, above the checkers' noncentral t ceiling because each site of 2 holds one of each sex, which file 2 now says.

## Job A: one sex more variable, the page held, the interaction rule (12 November 2026)
Built by session_01UZiJVB9bPTvFyaW4xdFe9x on branch claude/tally-tester-a.
- **Page held (mice-done 466 ms, mice-mixed 432 ms, limit 400 ms):** the power runs were not the cause (both walks have illustrative numbers and no power runs). Saving file 2 built the outside context three times in one task, each about 140 ms, almost all of it in the noncentral t bisection `detectableDS` (engine.js re-runs it in a loop). Fixed properly: `detectableDS` is kept by its three inputs (a pure function, so the same numbers; bounded at 2,000), and the check and the writing run as their own tasks. The 400 ms check is unchanged. Longest gaps now 13 to 84 ms in every walk.
- **Job 2c, one sex more variable:** choices by two independent subagents in three rounds (`pipeline/tally-v1/QUESTIONS.md`); what was built is in `choice-map.md`, "One sex more variable". References: statsmodels OLS within each sex and WLS on the cell means, SciPy t, an independent NumPy simulation (`test/make_sexsd_refs.py`); `test/sexsd.test.mjs`; walk `mice-sexsd`.
- **The interaction rule (Appendix B point 5, added by the managing session):** rows 17 and 18 in the tester say what is reported, fixed before the data; the two-way analysis gives the averaged effect, the effect in each level and their difference with 95% intervals, the fixed reading and the warning. `wizard.js` (and the copy of it in `choice.js`) still says the interaction is tested "first": for the session that owns `wizard.js`.

| Reviewer | Round | Verdict | Findings | Done |
|---|---|---|---|---|
| code-security-reviewer | 1 (f69f947..fb401d5, including `shared()`, `weaker()` and the text commits not seen before) | PASS | Polish: `job.result()` outside a try in the new finish step; a second press between the check and the writing could save twice; `sexAsk` failing silently | All three fixed |
| science-reviewer | 1 (32f1071..fb401d5) | FAIL (one blocking) | "8.7% at 5 a side" for the pooled two-way false alarms: 5.7% in the generator's own layout; 8.6% only with the more variable sex the smaller group on both sides. Polish: "same share" (opposite ratios with odd sizes), "call extreme cases" (they say "may be the more extreme"), score SDs on the hidden scale, the additive claim with holders not simulated. Passed: `twowayBySex` to 1e-14 against its own formulas and statsmodels; per-sex false alarms 2.6% to 5.3%; additive 3.2% to 5.1%; the generator's spreads; `detectableDS` unchanged | All fixed |
| code-security-reviewer | 2 (fb401d5..6a9b603, with the interaction rule) | PASS | None blocking | |
| science-reviewer | 2 (fb401d5..6a9b603) | PASS | Polish: 7.8% is 7.9% (500,000 runs) | Fixed. Passed: the interaction estimates against statsmodels, "about four times the numbers" (variance 4 times that of the averaged effect), ICH E9 5.7 and Gelman and Stern 2006 |

Full run (`node test/outside.mjs`, build of e01b2139 after merging claude/practical-cori-shfavo): all 13 walks without problems, including the new `mice-sexsd` (longest gap 81 ms) and mice-done and mice-mixed (15 and 23 ms); 144 of 144 unit tests. Example pair `examples/tally-T01-mice-sexsd*.txt` added from that run.

## Job L: strains, the second thing, age, the amount, unequal sexes, gap 7 (12 November 2026)
Built by session_01UZiJV9puxyp1PGCKPKKecq on branch claude/tally-tester-l (885ce46 to 4d43c76). Choices: `pipeline/tally-v1/QUESTIONS.md`, "job L"; what was built: `choice-map.md`, "Strains, the named second thing ...".

| Reviewer | Round | Verdict | Findings | Done |
|---|---|---|---|---|
| code-security-reviewer | 1 (885ce46~1..a96d7ff and later) | PASS | Typed text with markup, 80 characters, a formula, tabs and newlines: escaped on the page, cleaned and cut to 60 in the files; nothing threw for 1e9, NaN, Infinity or negative levels, huge names, empty covariates or tiny datasets; file 1 stays blind. Polish: strain levels uncapped (not reachable); a blank covariate cell read as 0 | Both fixed (56bda65) |
| science-reviewer | 1 | FAIL (two blocking) | Every calculation agreed with its own NumPy references to 1e-10 (additive with strain and age, holders, the df floor, two-way 2x3 with start, Holm, the within-sex ANCOVA); false alarms 4.9% to 5.6% in its simulations of Tally's own code (pooled ANCOVA with one sex more variable 8.35%, supporting the per-sex method). Blocking: (1) the power integral left out an end that is infinite at df 1 (17.19 against 14.91), now reachable; (2) "what your study can show" spent no degrees of freedom on two-way models and used 1/n1 + 1/n2 in place of the equal-weight variance (1.06 against 1.13 for sex asked about with 10 females and 20 males) | Fixed (4d43c76): the integral over the square root of the chi-square value; extraTerms 2L - 2 (+1 with start); the scale from the cell sizes. Polish fixed: per-sex assumption text, covariate holder mean by sex, wording. Not done: the column code "second" in result lines (typed names stay inside the STUDY block on purpose) |
| science-reviewer | 2 (56bda65..4d43c76) | PASS | df 1 to 1000 agree with SciPy quad and brentq to 1e-7; extraTerms on eight choices; the cell sizes match the generator. Polish left: a missing covariate value is dropped without a printed line (the generator never writes blanks); one sentence that the figure assumes one spread for both sexes | |

New checks: `test/l.test.mjs` (12 tests, statsmodels references from `test/make_l_refs.py`); six SciPy figures in `test/walk.mjs`; three walks (`mice-lines`, `mice-second`, `psychology-second`) in `test/outside.mjs`.

## Job J: logs, repeats at one go, how fast it changes, the crossover period (11 November 2026)

Choices: two independent subagents, agreed in round 2 (`checks/2026-11-11-job-j-reviewer-A.md`, `-B.md`;
`pipeline/tally-v1/QUESTIONS.md`). References: `test/make-jobj-fixtures.mjs`, `test/make_jobj_refs.py`,
`test/jobj.test.mjs` (statsmodels 0.15.0, SciPy 1.18.1, pandas, NumPy).

| Reviewer | Round (commits) | Verdict | Findings | Done |
|---|---|---|---|---|
| science-reviewer | 1 (49b4031) | FAIL (four blocking) | Two-way on logs gave no ratio and no raw-scale check; Mainland-Gart refused tables with an empty row or column (188 of 1000 datasets); the technical-noise share was misdescribed with rates (about 0.05 of a reading, not 0.2); the carry-over caution misstated Freeman 1989. Polish: zero on the log-rate path, blank as 0 in a crossover, growth-ratio wording, sex effect on logs, one in an order, CV formula approximate. Passed: the crossover estimate, sign, halving and period against statsmodels OLS (also unbalanced, 1e-9); Mainland-Gart orientation (period only: 1.5% rejected); Koch; geometric means of repeats; log rates; the generators' moments | All fixed (93d2e70) |
| code-security-reviewer | 1 (49b4031) | FAIL | Eight earlier tests red (the crossover now `xover`; `times: null` in every dataset; the slow-test count); a blank on the log scale read as 0. Polish: rows whose order is neither side | All fixed (93d2e70) |
| science-reviewer | 2 (93d2e70) | PASS | Polish: the interaction on logs unlabelled; a blank yes or no counted as no; no repeats noise at the high rate share | All fixed (58023ef) |
| code-security-reviewer | 2 (93d2e70) | FAIL | A blank dropped silently on the log scale (not counted); a blank yes or no counted as no in Mainland-Gart and McNemar | Fixed (58023ef), with a test |
| code-security-reviewer | 3 (58023ef) | PASS | None | |
| code-security-reviewer | 4 (merge with jobs D and E, 58023ef..eb705fb) | PASS | Polish: follow-ups on the log scale unlabelled | Fixed (fb7eece). Found by the builder before the review: a missing closing brace in `engine.js` from the merge (the unit tests do not load it; the walks did) |
| science-reviewer | 3 (58023ef..eb705fb) | FAIL | Follow-ups and the three-sided additive model on logs printed log differences with no label or ratio; several results with rates were not linked (correlation 0, the note said 0.5). Passed: Holm-Welch, Games-Howell and the model contrasts on logs against SciPy and statsmodels; effects [0, s, s]; secondary results; the family references | Fixed (fb7eece) |
| science-reviewer | 4 (eb705fb..fb7eece) | PASS | None (ratios equal exp of the SciPy and statsmodels intervals; correlation 0.49 to 0.52 with and without holders) | |
| code-security-reviewer | 5 (eb705fb..fb7eece) | PASS | Polish: `mix()` with a missing shared part gave NaN on hand-built specs only | Fixed (a missing part is an unshared draw) |
| science-reviewer | 5 (merge with job M, ef8c9e8) | FAIL | Job M's planned SD was applied as a raw SD; fixed as a factor, but the "fewer" figure at the spread itself still used the raw SD on the log scale. Polish: say the factor is approximate | Fixed (98e2584) |
| code-security-reviewer | 6 (ef8c9e8) | PASS | Polish: an unreadable direction counted as the wrong way | Fixed (98e2584) |
| code-security-reviewer | 7 (merge with job F, 020bb23) | FAIL | A lost subject's readings were not all blanked with repeats (and with a plain value and repeats, none) | Fixed (69053f4), with a test |
| code-security-reviewer | 8 (69053f4) | PASS | None | |
| science-reviewer | 6 (020bb23) | FAIL | Job F's conduct analysis got the smallest difference and SD in raw units for rates and logs (wrong result class and tipping point). Passed: the crossover tipping weight, checked by explicit imputation with statsmodels; the rank worst case against SciPy's exact relabelling; the look | Fixed (27655a6), with the log tests added to the look and tipping point, the w labels and Mainland-Gart's direction |
| science-reviewer | 7 (27655a6) | PASS | Polish, not done (job F's wording): "their side's mean shifted by delta" for paired and crossover designs; "one lost on each side" should read "one pair lost" for a crossover; the look and tipping results on logs given in log units only | Left for job F's owner; listed under "Not done" |

| code-security-reviewer | 9 (merge with job B, 2ef8ddd) | PASS | None | |
| science-reviewer | 8 (2ef8ddd) | PASS | Every combination of job B's units with logs, repeats, rates and the crossover tried matched SciPy and statsmodels to 1e-9 (litter with log rates, litter with repeats, a pool read in duplicate on logs, a whole holder with rates, a whole holder on logs with a start and sex). Polish: the test name said "one rate per mouse, then one reading per team" | Fixed (one rate per team). Not done: the repeat notes still say "subject" when the unit is a pool or a whole holder |

| code-security-reviewer | 10 (merge with job N, f0f3e52) | FAIL | A lost subject in a crossover of three conditions kept its third reading | Fixed (b7024d2), with a test |
| code-security-reviewer | 11 (b7024d2) | FAIL | Job N's crossover branches (three in turn, holders) put repeats as arrays in one cell and ignored the period | Fixed (bc47c26), with tests |
| science-reviewer | 9 (f0f3e52) | FAIL | Logs not taken in three in turn; logpairedt chosen for a holder crossover but not run; repeats and the period ignored in job N's crossover branches; job N's caution "as in Tally's crossover for individuals" false since job J. Answered: the holder caution's balance statement is right; job N's stratified tests never see job J's options | Fixed (bc47c26) |
| code-security-reviewer | 12 (bc47c26) | PASS | Polish: the crossover model with no individual left gave a raw error | Fixed |
| science-reviewer | 10 (bc47c26) | PASS | Polish: the raw-scale check for the holder crossover showed p only | Fixed (the mean difference added) |

Final full run (`node test/outside.mjs`) on 0ff0fac, the commit pushed to claude/practical-cori-shfavo after merging it (jobs B, D, E, F, K, M, N, O, P kept): all 38 walks without problems, the session-file checks and the keyboard walk pass, 334 of 334 unit tests. The branch was merged with the shared branch seven times while the job ran; after each merge the joins were reviewed (rounds above) and the full run repeated.

Lesson: a reviewer that runs `git checkout` leaves the main worktree on a detached HEAD; commits made after that do not reach the branch and `git push origin <branch>` pushes nothing new. Found and repaired (the branch moved to the detached commit, nothing lost); reviewers were then told to use `git show` and `git diff` only.

Full run (`node test/outside.mjs`, build after merging claude/practical-cori-shfavo at the job J merge commit): all 18 walks without problems, including the new `cells-log`, `silkworms-speed` and `psychology-cross`; 175 of 175 unit tests. Example pairs `examples/tally-T01-cells-log*.txt`, `-silkworms-speed*`, `-psychology-cross*` added from that run.

## Job N: stratified tests, holders in a crossover, three in turn, exposure (12 November 2026)

Branch `claude/tally-tester-n`. Technical choices: two independent subagents, ten questions, agreed in round 1 except
Q5 (holders in a crossover) and Q6 (ranks given in turn), agreed in round 3 (`pipeline/tally-v1/QUESTIONS.md`).
References: `test/make_strata_refs.py` (SciPy 1.18.1, statsmodels 0.15.0; lifelines 0.30.3 is MIT but did not build
here, and was not needed). `test/strata.test.mjs`: 25 tests, 21 cases to 1e-6.

| Reviewer | Round | Verdict | Findings | Done |
|---|---|---|---|---|
| science-reviewer | 1 (c5f6dcb..cd16c90) | FAIL (two blocking) | (1) both sexes in a holder with a count or score: the words said "mean" and "whole-plot" where the value is the median; (2) the NB2 likelihood-ratio test gives 9.1% false alarms at 6 a side, 8.6% at 10, 6.8% at 20 (1,000 null studies each), with no warning. Polish: a duplicate "not sure" line, a misleading message, an unused continuity-correction option, out-of-date walked files. Passed: CMH, odds ratio and interval (39 sets against statsmodels, to 1e-14), generalised CMH, van Elteren and its extension (40 sets against its own rank-sum form), stratified log-rank (40 sets against statsmodels), NB2 (30 sets), the period model (5 sets), routing, the made-up data (the Williams orders, holder crossovers, effects on times and categories, exposure); null rates 3.5% to 6.1% for the stratified tests | All fixed (5d75989): the words follow the summary; a caution with the reviewer's rates; the bootstrap listed as not built |
| code-security-reviewer | 1 (c5f6dcb..cd16c90) | FAIL (four) | (1) one huge count froze the count model; (2) string values in results lines were not escaped in file 2; (3) a stale expectation in `tied.test.mjs`; (4) all-zero counts gave a meaningless rate ratio. Polish: the stratified log-rank's speed; an outcome seen in no stratum | All fixed (45208c3), with tests |
| science-reviewer | 2 (cd16c90..45208c3) | PASS | The fixes hold; the sorted log-rank equals statsmodels to 3.5e-15 | |
| code-security-reviewer | 2 (5d75989..45208c3) | FAIL (one) | A cap of 1e6 per count does not bound the work (20 counts near a million still froze) | Fixed (e53f3bb): above 50, lnGamma, digamma and trigamma differences; test of 20 counts near a million under 2 s, matching statsmodels |
| code-security-reviewer | 3 (e53f3bb) | PASS | The round-2 probe returns in 14 ms; 168 of 168 tests. Polish, not done: with alpha near zero the lnGamma difference loses about 1e-7 per count, so alpha can come out tiny instead of 0 (a valid result either way) | |

Verdicts: science-reviewer PASS (round 2), code-security-reviewer PASS (round 3).

## Reviews: several main results and three or more sides (audit items 4 and 5; build job E, 11 November 2026)

Step: `choice-map.md`, "Three or more sides" and "Several main results". Branch `claude/tally-tester-e`, commits from
aaccd28 to the last before the merge. Choices agreed by two independent statisticians in three rounds
(`pipeline/tally-v1/QUESTIONS.md`, 11 November 2026). Tests: `test/family.test.mjs` 29 of 29 (every follow-up and
family p value against SciPy 1.16.3 and statsmodels 0.15.0; Games-Howell from `scipy.stats.studentized_range`;
Dunnett as a cross-check; the false-alarm rate of each family; the new power figures against an independent NumPy
simulation of 20,000 runs; crossover and correlation checks); all unit tests and the full run as recorded below.

| Reviewer | Round | Verdict | Findings and what was done |
|---|---|---|---|
| code-security-reviewer | 1 | FAIL | (1) One main result with a secondary on three or more sides was decided by the overall test, a gate the design forbids, and the power and the analysis disagreed: fixed, a result with follow-ups is decided by its follow-up family, and its keys are counted. (2) One comparison that could not be computed stopped the whole analysis: fixed, shown and left out (later p = 1, see below). (3) The least favourable case for a time used 6 time units: now 20 times the typical time. Injection, mutation, network and licences: clean. |
| code-security-reviewer | 2 | PASS | The fixes, from the diff. One polish point (the family's any and all overwrote the follow-up keys): fixed. |
| science-reviewer | 1 | FAIL | Everything checked against SciPy, statsmodels and its own NumPy simulations passed (p values, Holm, contrasts from the full covariance, the silkworms and mice-several power figures, 960 old datasets unchanged). Blocking: (1) several results in a crossover all got the first result's readings: fixed, the side columns are mapped per result; (2) the stated correlation did not reach the analysed values with a start value or holders; (3) the effect of a yes or no result went the wrong way when the main result goes down, and a time was given "SDs" it does not have: fixed; (9) wording; (10) p = 1 when nothing differs, as SciPy: done. |
| science-reviewer | 2 | FAIL | 1, 3, 9 and 10 pass. (2) still wrong for results of different kinds in a study with start values (the shared draws fell out of step): fixed, shared draws fixed per part of each subject. |
| science-reviewer | 3 | PASS | Mixed kinds now in step (score 0.69 against the start-adjusted end, as the formula 0.75r/sqrt(0.75) gives; plain, end, residual and crossover differences 0.80 to 0.81; holder means 0.80); old datasets unchanged. Polish: name the correlation as between readings at the same time: done in file 2. |

Full run after merging the shared branch (11 November 2026): `node tools/session-tester/test/outside.mjs`, 17 walks with
no problems and 175 of 175 unit tests; examples remade from it, new pairs `examples/tally-T01-mice-several*` and
`examples/tally-T01-silkworms-amounts*`. One walk (mice-done, illustrative numbers) is close to the 400 ms limit for
holding the page while file 2 is saved: 349 to 418 ms in separate runs, and 377 to 410 ms with the code before this
job, so the margin was already thin; not changed by this job.

Open (both statisticians): Holm on Welch gives about 6.9% false alarms with about 4 a side and the larger spread in
the smaller groups; the null run shows the rate as it is.

Full run after merging the latest `claude/practical-cori-shfavo` (jobs D and E) into job L (`node test/outside.mjs`, build of 4581ba9): all 20 walks without problems (longest page gap 85 ms), 188 of 188 unit tests. Merge fixes: "what your study can show" keeps job D's figure for places as the unit and job L's exact sizes otherwise; the covariate draws from its own stream so every result of a subject (job E) shares one value; the combinations of the second thing take every pair (job E's route for other things), as both subagents had said.

Job N full run (`node test/outside.mjs`, after merging claude/practical-cori-shfavo with jobs D and E): all 21 walks without problems, including the four new ones (`psychology-in-turn` C16, `sports-teams-turn` C38 then row 5, `psychology-rating-sex` C63, `mice-surv-sex` C64); 200 of 200 unit tests. Example pairs for the four new walks in `examples/`.

## Job M: direction, earlier numbers, measuring, who it applies to, could fewer do (12 November 2026)
Built by session_01UZiJVCBXFcvTCrr8LNX1Y2 on branch claude/tally-tester-m. Audit items 13, 17, 18, 19 and 20.
- **Choices:** two independent general-purpose subagents, the same neutral brief (six questions, options without a
  preferred answer), three rounds. Agreed: direction (two-sided always; power in the stated direction), the upper
  80% limit leading with the spread itself beside it, a paper's SD floored at 1.5 times, the unmarked ±, all of the
  measuring rules, "fewer" by simulation at the high end. Not agreed (crossed over in round 3): no figure below the
  spread and reuse in the sentence, settled by the safer option; the more variable sex, no majority and no safety
  side, so both figures are shown (as in job 2c). Record: `pipeline/tally-v1/QUESTIONS.md`.
- **References:** `test/make_jobm_refs.py` (SciPy 1.18.1, statsmodels 0.15.0, NumPy 2.5.3): the limit factors; the
  one-sided 0.025 power; Student's t power at n 20 to 35 a side; the Neyman split by an independent simulation of the
  per-sex analysis (20,000 runs per number); the screen figure. `test/jobm.test.mjs`: 10 tests. "Fewer": simulation
  28 a side (81.2%, 27: 79.5%), statsmodels 28 (81.1%, 27: 79.6%).

| Reviewer | Round | Verdict | Findings | Done |
|---|---|---|---|---|
| code-security-reviewer | 1 (c5f6dcbf..6cda573) | FAIL (one minor) | A typed n of about 1e8 or more made `chi2Inv` slow on every render, and wrong above about 1e15. Polish: the search could overshoot its time; the age unit not checked against the pack; the `{subjects}` slot in a note | k capped at 100,000; the search stopped once the power work passes three times the time allowed, and file 2 says so; the unit from the pack's list; the slot is filled in `engine.js`. Found by the builder before the review returned: the typed name of what is given reached the cautions, outside the fenced block of file 2; now fixed words |
| science-reviewer | 1 (c5f6dcbf..6cda573) | FAIL (three) | (1) The screen figure for holders with a start value took the link 0.5 at the holder level, where the generator gives 0.75: 64% on screen against 83% in file 2. (2) "Below about 0.5 point at every curve size" holds only near 80% power (1.2 points at 20%). (3) Krippendorff's nominal alpha recommended for counts. Polish: the rater ICC is about 0.75, not 0.8; Browne's guarantee is over earlier samples, not studies; "smallest" when n - 1 was not tried | (1) The end given the start on holder means, df 2k - 3, and the random-covariate factor 1 + 1/(N - 4): SciPy 80.8% against the simulation 81.7% (4,000 runs), now a test; (2) "at most 2.5 points, below 0.1 point wherever the power is 50% or more"; (3) ICC for numbers and counts, ordinal for scores, ratio for times, nominal for yes or no and categories; all polish done |
| code-security-reviewer | 2 (6cda573..0e3b6ed) | PASS | Polish: "three times the time allowed" counts all the power work | Reworded |
| science-reviewer | 2 (6cda573..0e3b6ed) | PASS | Own NumPy and statsmodels ANCOVA on cage means, 20,000 runs: 80.98% against the screen's 80.77% at 6 a side, 99.36% against 99.33% at 12; cautious by 3.6 points at 3 a side. Polish: the 1 + 1/(N - 4) term is the standard random-covariate correction, not Borm's figure | Cited as such |

Merged origin/claude/practical-cori-shfavo (job E: families of comparisons and several results) on 12 November:
conflicts in `power.js`, `engine.js`, `prompts.js`, `test/outside.mjs`, the README and `QUESTIONS.md`, both sides kept.
The direction rule applies to one result with two sides only (a family of results or comparisons keeps job E's
rule); "fewer" is not offered with follow-up comparisons or several main results; the spread plan scales every
result through job E's `withSd`.

Full run after the merge (`node test/outside.mjs`, build of the merge commit): all 18 walks without problems, including
the new `mice-m` (the screen gives "about 8 times in 10", as SciPy; longest gap 82 ms); 185 of 185 unit tests. Example
pairs remade; new pair `examples/tally-T01-mice-m*.txt`. **The step is verified: tests pass, security PASS, science PASS.**

## Job P: answer tiles by keyboard (11 November 2026)

Fault (from job D's ui-critic): answer tiles, pills and summary sentences were plain elements with a click handler, so they could not be reached or chosen by keyboard (WCAG 2.2 AA 2.1.1, 2.4.7). Fixed in `engine.js` (`keyable`, `onKey`, `focusAfter`) and `style.css`: single choices, units, form pills and the usability scale are ARIA radio groups (Tab reaches the chosen one or the first; arrows, Home and End move and choose); "tap all that apply" answers are checkboxes; every other tile, pill or link is a button with `aria-pressed` where it has a state. Space or Enter chooses. Focus ring: 2 px accent outline (5.2:1 light, about 8:1 dark). A new screen focuses its first empty box, else its heading (a dashboard: its sign-off line); a redraw after a key press keeps the focus where it was. `scroll-padding-bottom` keeps the focused element above the lower band (2.4.11). Inputs named by the question (`aria-labelledby`).

New test `test/keyboard.mjs` (from tally/: `node tools/session-tester/test/keyboard.mjs [pack]`): a whole session by keyboard only at 1366 and 390 px, checking reach, ring, not hidden by the band, role, name and state at every Tab stop. Passes on mice, cells, education, psychology, sports and silkworms; fails on the old code (Tab never reaches the study chooser).

Full run on c188a9f (`node --test test/*.test.mjs`, `node test/outside.mjs`): 145 of 145 unit tests; all outside-check walks passed.

Trial player (`tools/trial-player/`, read only, not changed): has the same fault (its `.ans` and `.pill` tiles have no role, tabindex or key handling).

| Reviewer | Round | Verdict | Findings | Outcome |
|---|---|---|---|---|
| ui-ux-reviewer | 1 | PASS | Polish: "+ another" left the focus on the pill; dark theme not in the test; accessibility tree not read (DOM only) | "+ another" now focuses the new name box; the rest noted |
| code-security-reviewer | 1 | PASS | Escaping (`CSS.escape`, `esc`), CSP and binding sound. Polish: a mouse redraw moved focus to the heading; `data-typed` missing from the focus keys; ring check weak for boxes; keyboard selection lost before Unclear and Confusing | All four fixed (the buttons now keep a selection made by keyboard when focused) |

## Reviews: build job F, an early look, losses, how the sides were formed and who knew (12 November 2026)

Step: `choice-map.md`, "How the study is run" (audit items 7, 8 and 9). Commits 775970d to the merge into
`claude/practical-cori-shfavo`. Technical choices: two independent reviewers, agreed (`pipeline/tally-v1/QUESTIONS.md`,
12 November 2026, job F). Tests: `test/conduct.test.mjs` 18 of 18 (every number against SciPy 1.18.1 and statsmodels
0.15.0; the look rule against a NumPy simulation of 200,000 studies; power with losses against statsmodels
TTestIndPower); all unit tests 148 of 148 after the merge; `test/outside.mjs` (all walks, with the two new walks
`mice-conduct` and `psychology-conduct`) passes; session file checks pass.

| Reviewer | Round | Verdict | Findings and what was done |
|---|---|---|---|
| code-security-reviewer | 1 | PASS | Typed text yields only a number; file 2 fenced; CSP unchanged. Three polish points, fixed: commas in a typed number, a share rounding to none lost, an end p of exactly 1 |
| science-reviewer | 1 | FAIL | Every number agreed with its own references (boundaries to 1e-6, 4 million null runs; the adjusted estimate by its own simulation and to 7e-10; the tipping point, Fisher, Mann-Whitney, Wilcoxon, log-rank, power). Blocking: "a test on ranks cannot stop at the look" used a fixed formula and was wrong for unequal sides and for pairs. Fixed: the smallest exact p from the numbers at the look (2 / C(n1 + n2, n1); 2 / 2^n), with tests for its cases. Polish, all fixed: "approximate" for the tipping point in models with further terms, the holder's mean, the Fisher count not given, "up to" for times, the information fraction sentence, the sources' own wording (Bello "exaggerated by 59%", Holman "evolutionary biology", Schulz for concealment only) |
| code-security-reviewer | 2 | PASS | One polish point, fixed: a share rounding to none lost is now said in file 2 |
| science-reviewer | 2 | PASS | The blocker checked against exact values in every case; one wording polish (Wilcoxon), fixed |

Not done: futility stopping (no screen); more than one look; the worst-rank analysis for deaths (the worse direction is
not asked); the policy 5.2 count of lost ones that would change a Fisher result; the tipping point is approximate for
ANCOVA and the additive model (labelled). Lan and DeMets 1983 was cited from memory by both reviewers.

Full run after the merge (12 November 2026): all walks pass except the known old "page held" failure of mice-done
(458 ms, limit 400 ms; 466 ms recorded before this job; 372 ms in this job's first run, 376 ms on a rerun); 149 unit
tests pass. Example pairs added: `examples/tally-T01-mice-conduct*.txt` and `examples/tally-T01-psychology-conduct*.txt`.
The older example pairs were left as they are: they were made with other numbers and have been checked blind by job G,
so they do not show the new block HOW THE STUDY IS RUN (most say only how the result may be worded).


## Job G2: blind outside checks of the examples remade since job G (12 November 2026)
Every example pair in `examples/` (all ten were made or remade since job G), each by a fresh Claude Opus subagent that saw only the prompt text: prompt 1 (above the IGNORE line) answered first, then prompt 2 recomputed with its own Python (SciPy 1.18.1, statsmodels 0.15.0, NumPy 2.5.3; own power simulations). Replies and scripts: `outside-2026-11-12-g2/<pack>/`. Rows added by `record.mjs`; summary below the table.

| date | code | pack | Tally's row and test | AI and version | AI's choice | agree | numbers checked, largest difference | verdict | action |
|---|---|---|---|---|---|---|---|---|---|
| 2026-11-12 | T01 | School classes | C38 with C32, then row 1: One value per school (the sexes averaged), then Welch's t test | Claude Opus subagent, blind | Linear mixed model of test score on programme plus sex, with a random intercept for school, two-sided, using small-sample (Kenward-Roger or Satterthwaite) degrees of freedom; equivalently, with balanc | yes | 21 of 21 agree; 3.7 percentage points (P3 at SD 3.75: mine 76.4%, Tally 80.1%), within the stated Monte Carlo tolerance (3.8); numbered results 1 to 21 agree to every digit given.; power: own simulati | pass | job G2 |
| 2026-11-12 | T01 | Mice | C32: the additive model: the sides compared, allowing for sex (no interaction) | Claude Opus subagent, blind | Two-way linear model (ANOVA) of body weight on group (new food vs usual) plus sex as a blocking factor, two-sided test of the group effect; with Holm (or Bonferroni) correction across the two co-prima | yes | 23 of 23 agree; 1.54 percentage points (P5 at share 0.4: mine 90.64%, Tally 89.1%); numbered results 1 to 23 agree to all quoted figures; P7 differs by 0.11 g.; power: own simulation, 50,000 runs per  | pass | job G2 |
| 2026-11-12 | T01 | Mice | C38, then C32 with C35: One value per cage, then the additive model: the sides compared, allowing for sex and the start value (no interaction) | Claude Opus subagent, blind | Linear mixed model (ANCOVA form): end body weight ~ diet + sex + start body weight + random intercept for cage, diet effect tested with Kenward-Roger (or Satterthwaite) degrees of freedom; equivalentl | yes | 27 of 27 agree; numbered results: none beyond rounding (all match to 6 or more significant figures); power: 1.0 percentage point (P7 at +3: 62.7% against 63.7%), within Monte Carlo error.; power: own  | pass | job G2 |
| 2026-11-12 | T01 | Silkworms | C38, then C32: One value per rearing box, then the additive model: the sides compared, allowing for the egg batch (no interaction) | Claude Opus subagent, blind | One-way analysis of variance on the rearing-box means of larval weight (3 sides x 2 boxes), equivalent to a linear mixed model with rearing box as a random effect; if the question is strictly programm | yes | 27 of 27 agree; numbered results none beyond rounding (all match to 6 significant figures); power 2.1 percentage points (P4 at SD 3.75: 19.2% vs 17.1%; P7 at +7.5: 17.3% vs 15.2%), within the 3 x comb | pass | job G2 |
| 2026-11-12 | T01 | Sports science | C38 with C32, then row 1: One value per team (the sexes averaged), then Welch's t test | Claude Opus subagent, blind | Linear mixed model for jump height with programme and sex as fixed effects and a random intercept for team (REML, small-sample df such as Kenward-Roger or Satterthwaite, about 6 df); equivalent fallba | yes | 21 of 21 agree; power P1, 60.3% (Tally) against 56.1% (mine), 4.2 percentage points (tolerance 4.8); among the numbered results, none beyond rounding (largest 0.000005 on result 6).; power: agree for  | pass | job G2 |
| 2026-11-12 | T01 | Psychology experiment | no test (tied to one side): NONE, ON PURPOSE. No test and no p value are given for this study. | Claude Opus subagent, blind | ANCOVA (linear regression of end total on group, adjusted for start total and sex), two-sided; but only if site is not one-to-one with group. As the dataset stands (all side A at site 1, all side B at | yes | 11 of 11 agree; numbered results none beyond rounding (largest 0.000002 in item 3, side B); power: largest absolute gap P1 and P5 at 1.7 percentage points (limits 3.8 and 3.3); closest to its limit is | pass (with the prompt ambiguities noted: individual randomisation in the read-back against a site tied to the side in the data, and the unstated structure of the site effect in the power model) | job G2 |
| 2026-11-12 | T01 | School classes | C38 with C32, then row 1: One value per class (the sexes averaged), then Welch's t test | Claude Opus subagent, blind | Linear mixed model of test score on programme (side) and sex as fixed effects, with a random intercept for class (8 classes of 3 pupils), two-sided test of the programme effect with small-sample (Satt | yes | 21 of 21 agree; 0 on results 1 to 21 (all match to 6 significant figures); power: 3.5 percentage points (P4 at 0.6: 40.6% v 44.1%), and 0.26 points of effect on P7 (8.18 v 7.92).; power: my own simula | pass. Note: Tally's power figures are all 0 to 3.5 points above mine, in the same direction. With common random numbers in Tally's 1000-study set, one lucky set would shift every figure together, so t | job G2 |
| 2026-11-12 | T01 | Mice | C38, then C35: One value per cage, then Analysis of covariance (ANCOVA): the end value allowing for the start value | Claude Opus subagent, blind | Linear mixed model (ANCOVA) on the week-8 body weight with diet as the fixed effect, the mouse's starting weight as a covariate and cage as a random intercept, with small-sample (Kenward-Roger or Satt | yes | 23 of 23 agree; results 1 to 23 none beyond rounding (all match to 6 significant figures); power: P1 and P8 at +2, 81.0% v 82.7% (1.7 points, within allowance); P4 99.5% v 100.0% is the only one outsi | pass (with a note on P4, which fails only the letter of the tolerance rule because a share of 100% has a zero Wald SE; and notes on the prompt below) | job G2 |
| 2026-11-12 | T01 | Mice | row 17: Two-way ANOVA | Claude Opus subagent, blind | Two-way ANOVA (linear model) of body weight on food (new vs usual) and sex, with the food x sex interaction; the main question is the food term, two-sided, and the interaction answers the second quest | yes | 27 of 27 agree; numbered results: none beyond rounding (all match to at least 6 significant figures). Power: 0.9 points (P2, 5.0% vs 4.1%; P4 share 0, 78.8% vs 77.9%), within Monte Carlo tolerance. If | pass on every number (1 to 27, P1 to P9), with one consistency fault flagged: results 5 to 12 and 18 to 25 are the classical pooled-spread two-way ANOVA (df 20), whereas THE DATASET says "the two-way  | job G2 |
| 2026-11-12 | T01 | Psychology experiment | no test (tied to one side): NONE, ON PURPOSE. No test and no p value are given for this study. | Claude Opus subagent, blind | Linear regression (ANCOVA-style) of the rating on group (new programme vs not) plus sex, two-sided test of the group coefficient; equivalently a two-sample t-test stratified/adjusted for sex. | yes | 6 of 6 agree; no difference in results 1 to 6 (all exact). Power: P3, 5.2 percentage points (74.0% against 79.2%) under SciPy's default rank test, outside tolerance; under an exact permutation test wi | pass for the choice and results 1 to 6; power passes P1, P2, P4, P5, P6, and P3 passes only if the rank test handles ties by exact permutation or without continuity correction (it fails at 74.0% with  | job G2 |

**Summary (job G2).** Ten packs, ten fresh blind checkers, then three second checkers on the points in doubt. Choice agreed in all ten (as a cluster-level, ANCOVA or two-way model, or "no test" where the site is tied to the side). Every numbered result agreed to 6 significant figures: 244 of 244.

| Pack | Choice | Numbers | Power | Verdict |
|---|---|---|---|---|
| education | yes | 21 of 21 | P1-P7 yes (Tally 0 to 3.5 points high throughout) | pass |
| education-places | yes | 21 of 21 | P1-P7 yes (P3 3.7 of 3.8 points) | pass |
| mice | yes | 27 of 27 | P1-P8 yes | pass |
| mice-m | yes | 23 of 23 | P1-P9 yes (P4 100.0% v 99.5%: the tolerance rule has no floor at 100%) | pass |
| mice-several | yes | 23 of 23 | P1-P7 yes | pass |
| mice-sexsd | yes | 27 of 27 as pooled ANOVA | P1-P9 yes as per-sex analysis | **fail on consistency** (second checker agrees) |
| psychology-tied | yes (no test) | 6 of 6 | P1-P6 yes only with an exact rank test for tied site values | pass (second checker agrees) |
| psychology-weaker | yes (no test) | 11 of 11 | P1-P6 yes | pass |
| silkworms-amounts | yes | 27 of 27 | P1-P8 yes | pass |
| sports-mixed | yes | 21 of 21 | P1-P7 yes (P1 4.2 of 4.8 points) | pass |

**Real fault (Tally's tester, confirmed by a second fresh checker): mice-sexsd analyses with one pooled spread, but says and simulates a spread for each sex.** Results 5 to 12 and 18 to 25 match the classical two-way ANOVA (residual df 20) to every digit, while the test line's surroundings, THE DATASET, P5, P6 ("the pooled ANOVA is not used here") and P7 say each sex has its own spread, and the power figures fit only the per-sex analysis (P7 with unequal cells: per-sex 82.5, 76.6, 89.2 against Tally 82.3, 76.4, 89.3; pooled 76.1, 64.2, 80.4). With the per-sex analysis, item 10's interval would be 6.455 to 13.552 (reported 5.654 to 14.352), item 11 -3.274 to 7.784, sex p 0.0303 (0.0284), interaction p 0.0176 (0.0161); no reading at the 5% level changes. Likely cause (read, not changed): `engine.js` line 1062 sets `ch.sexSpread` on the main choice, but with several results the analysis runs `runSeveral` over `ch.family.items[].choice` (copied in `choice.js` line 310 before the flag is set), so `analyse.js` line 350 takes the pooled branch; `power.js` reads the flag from the main choice. A single-result study would not show it. Fix for the session that owns the tester: carry `sexSpread` into each family item (or set it before the family is built) and add a several-results case to `test/sexsd.test.mjs`.

**Watch, not a proven fault: Tally's simulated power leans high.** In education, education-places, sports-mixed and mice-m every checker found Tally's P1 and the middle of its curve above their own (P1 by 1.2 to 2.5 of Tally's SEs; second checker with 200,000 runs: 56.7 v 53.9, 55.3 v 52.8, 60.3 v 56.4, 82.7 v 81.2). All are within the prompt's 3-SE rule. No other reading of the prompts reproduces Tally's figures better. The four files share one power seed and every figure in a file uses the same 1,000 studies, so one high-running seed set would explain it; Tally's own 10,000-run mice-m figure (81.2) matches the checker (81.05). Psychology-tied P2 to P5 also sit 2 to 4 points above the exact rank test. Settle by re-running these P1 figures in the tester with 10,000 or more studies or another seed (education above about 55.4, or education-places above about 54.3, would make it systematic).

**Prompt faults, not Tally's:**
1. Tied values in the rank test (psychology-tied): the prompt does not name the method. Only an exact permutation of mid-ranks fits all of P2 to P6; SciPy's default (continuity correction) fails P3 (73.9 v 79.2), and a normal approximation without correction fails P2, P4, P5. Name the method, and say that participants fill sites in consecutive blocks.
2. A holder's effect at the start and at the end (mice-m, mice, psychology-weaker): not said to be one shared effect; only that reading reproduces Tally (independent effects give P1 about 50% in mice-m, 58% at P5 in psychology-weaker).
3. mice-sexsd P5 and P7: the SDs quoted (males "at the stated SD"; 6.12191 and 3.53868) still contain the sex share; read literally they give figures 9 to 10 points off. Give the within-sex SDs used (5.476 and 3.165).
4. The suggested noncentral t check (education-places, sports-mixed, psychology-tied) is for Student's t; it overstates power for Welch with 3 or 4 holders a side and for a rank test, and it ignores the sex share taken out first. A checker who used it would report a false fail.
5. The tolerance rule needs a floor at 0% and 100% (mice-m P4); P7-type "smallest difference" figures have no tolerance (education).
6. Read-back against dataset: silkworms-amounts reads back two arms of 4 boxes, the dataset has three sides of 2 boxes; its item 27 "Holm-adjusted p among themselves" does not say it is the smallest follow-up p, not the overall F. psychology-weaker and psychology-tied read back individual randomisation one at a time, and nothing says what a site is or that it is tied to a side, except the conclusion line.
7. Wording: "once, at the end for 8 days" (mice-several, mice-sexsd, sports-mixed, education-places); education-places calls the unit both classes and schools; mice-m cautions mention several measurers, lots and times of day that the read-back does not; prompts 1 and 2 give different detectable-change lines.

Tokens: ten checkers about 876,000, three second checkers about 322,000, managing session about 90,000; about 1.29 million in all.

Final run of job L after merging jobs M, P, Q, F and the figures work (`node test/outside.mjs`): all 23 walks without problems (longest page gap 83 ms), 216 of 216 unit tests. One merge fix: job M's figure in the trialist's own unit (canDoOwn) now takes job L's exact side sizes, degrees of freedom and two-way scale; science-reviewer PASS (power against SciPy's noncentral t to 1e-11 on 8 cases, df 1 to 78, with and without a start value; the start value counted once). Polish left: the line "to find it 8 times in 10 takes about N on each side" still assumes equal sides.

## Reviews: litters, pools and readings for a whole holder (audit items 2 and 3, 12 November 2026)

Step: `choice-map.md`, "Litters, pools and readings for a whole holder". Commits c978ec9 to 8ecc9c0 on `claude/tally-tester-b`. Tests: `test/units.test.mjs` 7 of 7; full `test/outside.mjs` run after the last fix: 138 of 138 unit tests, 15 of 16 walks. The one failing walk is mice-done's timing check (the page held up 465 ms, limit 400) while file 2 is made with no power; the unchanged base commit 32f1071 fails the same check on this machine (446 and 433 ms in two runs), so it predates this step. Example pairs from the run: `examples/tally-T01-mice-litter*.txt`, `-mice-pool*`, `-mice-whole*`.

| Reviewer | Round | Verdict | Findings and what was done |
|---|---|---|---|
| science-reviewer | 1 | FAIL | Every case recomputed to about 1e-14; every power reference matched by its own simulation; literature checked. Blocking: (1) the read-back gave a detectable effect from the guessed pool size; (2) the figure "if taken for each mouse" counted mice while cages were drawn. Polish: one sex per pool not said; a start reading after a parent was treated; litter range low end. All fixed (66477ce) |
| code-security-reviewer | 1 | FAIL | Blocking: (1) a count of 0 units did not reach the read-back (screens said 24 pools, files said no test); (2) a huge litter count froze the picture. Also more litters than offspring. Fixed (2b5b341): k from the unit count even when 0, litters clamped to the offspring, loops capped. Escaping: no fault |
| code-security-reviewer | 2 | PASS | All fixed; one cosmetic edge (n = 1) |
| science-reviewer | 2 | FAIL | Fixes 1 and 7 to 10 right. Blocking: (R1) the "for each" figure lost its power (made-up cages mixed the sexes); (R2) the tied screen still gave a figure while the litter count was unknown. Polish: a repeated assumption line. Fixed (8ecc9c0) |
| code-security-reviewer | 2 | (covered 2b5b341) | The round 3 science fixes (8ecc9c0) touch two guards and a spec field; not re-read by this reviewer |
| science-reviewer | 3 | PASS | R1: the "for each" figure 99.4% against its own simulation 99.0% (3,000 runs, within 3 SE); R2: no figure on the tied screen or in the files, checked by a walk; R9: one line |

After merging `claude/practical-cori-shfavo` (jobs A, D and H) into `claude/tally-tester-b` (a821868): conflicts in engine.js, choice.js, dummy.js, power.js, outside.mjs and the logs, both sides kept (several places a side take priority as the unit; otherwise litters, pools and whole holders). Job D's C38 rule (the mean for counts and scores) now applies to litters too; the father case and its references were remade. Full `test/outside.mjs` on the merged code: every walk passed (19, timing checks included this time); then all unit tests against that run's files: 153 of 153, none skipped.

Second merge of `claude/practical-cori-shfavo` (jobs E, O, Q; fb2ae7f): conflicts in engine.js, dummy.js, power.js, the packs and the docs, both sides kept. One fault found by the run and fixed: with several results (job E) each result has its own test choice, and the litter column reached only the top-level one, so the litter walk had no test and no power; now every result's choice gets it. Full run on the merged code: every walk passed; all unit tests against that run's files (the four unit walks remade after the fix, with the same figures as before the merge): 182 of 182, none skipped. The three example pairs remade (two results per row since job E).

Third merge (jobs M and the figures research; 57080dc): conflicts in engine.js, dummy.js, power.js, prompts.js and outside.mjs, both sides kept. One fault found by the run and fixed: job M renamed the spec in `power.js` `plan()`, and the no-main-figure branch for an undecided pool size read it before it was set. Full run: every other walk passed; the undecided walk after the fix: no problems; all unit tests against that run's files: 192 of 192, none skipped. Example pairs remade.

Fourth merge (job P, keyboard access; only the logs conflicted): build, the four unit walks, the mice walk and job P's `test/keyboard.mjs` all pass; all unit tests 192 of 192. Pushed to `claude/practical-cori-shfavo`.

Fifth merge (job "conduct", losses and an early look; engine.js, power.js and outside.mjs resolved, both kept): build, the four unit walks, the mice walk, both conduct walks and the keyboard test pass; all unit tests 210 of 210, none skipped.

Confirmation on the pushed commit 8f2aa56 (`claude/practical-cori-shfavo`): full `test/outside.mjs`, 24 walks with no problems, 210 of 210 unit tests, "outside check files: all passed".

After the last merge (32021b4, which brought another session's tester and wizard.js changes): my four walks pass; unit tests 210 pass, 2 fail: `choice.test.mjs` "the copied block is the same text as wizard.js" and "copy and original agree on every combination". Both fail the same way on the shared branch before this push (361b7d8): commit 3cc53d3 ("statistics wording from the 12 November text check") changed `tally/source/web/wizard.js` without refreshing the copy in `choice.js`. Not changed here; for the owner of the tester to re-copy.

Job N confirmation run on the merged shared branch (c6a67c2, after five merges of claude/practical-cori-shfavo with jobs D, E, F, M, O, P, Q, V and the conduct and units work): all 28 walks without problems; 238 of 238 unit tests.

## Prompt 1 blind check (12 November 2026, branch `claude/short-blind`)

Rule (Daniel): file 1, above the IGNORE line, names no test, row label (row N, C32, C35, C38, C43), model, method, result, p value or power.

New check: `test/blind.mjs` (`leaks(one, two)`) and `test/blind.test.mjs`. It looks for every test name, the row label of file 2, row and C labels, and the words power, simulat, p value, model, method, interval, significan, false-alarm, "gives no test", "can show a change", "times in 10"; and for every figure on file 2's numbered lines (1., L1., P1.: each percentage and each decimal with 3 or more significant digits) in file 1's text outside the dataset, unless file 2 also gives it under THE DATASET (the trialist's own number). Runs on every pair in `examples/`, on every fixed case in `load.mjs` with its power, and on every pair a walk writes (FILESDIR; added to `test/outside.mjs`).

Leaks found, all from one read-back line (`planIds` `r_number`):
1. psychology-tied and psychology-weaker: "Tally gives no test: the site belongs to one side only" (Tally's choice).
2. The other 13 example walks: "It can show a change of about N times the usual spread between the averages of the cages" (a power figure, and it names the unit analysed).

Fix (`prompts.js`): prompt 1 calls `studyBlock(c, { r_number: false })`, which leaves that line out; prompt 2 is unchanged (it already replaces the line with the P figure). `test/prompts.test.mjs` had asserted that prompt 1 keeps the line; now it asserts the opposite. This also settles item 7 of the second outside check ("prompts 1 and 2 give different detectable-change lines").

Full `test/outside.mjs` run: every walk passed; 213 of 214 tests passed, the one failure being the old example pairs, which were then remade from that run (same typed numbers). No figure leaks found.

Merge of `claude/practical-cori-shfavo` into `claude/short-blind`: conflicts in `test/outside.mjs` (blind added after strata) and this log (both kept). Four example pairs from the merged branch (psychology-in-turn, sports-teams-turn, psychology-rating-sex, mice-surv-sex) still had the line and were remade with their own typed numbers (smallest 2 for the two in-turn walks, 6 for the others); psychology-in-turn ran 450 studies per figure against 700 before (time-capped, machine-dependent), figures within Monte Carlo error. `node --test test/*.test.mjs`: 239 passed, 0 failed, 2 skipped (they need FILESDIR).

## Job Y: does the simulated power lean high? (12 November 2026)
Follow-up to job G2's "Watch, not a proven fault". Four independent subagents (an independent NumPy/SciPy simulation written from the prompt text only; Tally's own code rerun on other seeds; an audit of `dummy.js`, `power.js` seeding and the sfc32 normal generator; an audit of the analysis inside the power path) all reached the same answer: **no bias; the published figures share one lucky block of 1,000 made-up studies.**

| Pack | Published (1,000 studies, base seed 4239404935) | Tally's code, other seeds | Independent NumPy, 400,000 runs | Job G2 second checker |
|---|---|---|---|---|
| education | 56.7 | 53.3 (60,000); 53.8 (100,000) | 53.7 | 53.9 |
| education-places | 55.3 | 52.4 (60,000); 52.6 to 52.9 (5 x 100,000) | 52.7 | 52.8 |
| sports-mixed | 60.3 | 55.9 (60,000); 56.4 (100,000) | 56.2 | 56.4 |
| mice-m | 82.7 | 81.1 (60,000) | 81.1 | 81.2 |

- Every example file has participant code T01, hence one dataset seed (3544959528), one power base seed and the same 1,000 studies for every figure in every pack, so the luck is shared. On that base, studies 1,000 to 99,999 give the outside figures; forty blocks of 1,000 (education) from forty other dataset seeds have mean 54.0, SD 1.72 points, 3 of 40 at 56.7 or more; forty consecutive blocks on the examples' base (science review) have mean 53.70, SD 1.59, 2 of 40 at 56.7 or more, the published one included.
- Ten independent seed sets, 300,000 studies a figure, six packs (engine.js's own plan rebuilt): P1 education 53.54, education-places 52.69, sports-mixed 56.06, mice-m 81.16, mice 99.20, silkworms-amounts 12.26 (SE 0.02 to 0.09); the published block sits +2.00, +1.65, +2.70, +1.24, +0.72 and -1.02 of its own SEs from these. P2 at 300,000: 4.15, 3.47, 4.12, 5.01, 4.99, 3.88 (the published 5.9 and 6.0 for mice-m and mice were the same block). Spread across the ten sets as Monte Carlo error predicts (chi-square 2.0 to 16.6 on 9 df).
- Corroborated independently by job X before this job started (`outside-2026-11-12-g2/job-x/`, on its branch): 20,000 studies on three bases, all four within about 1 SE of a 200,000-run NumPy check.
- Generator: variance structure as stated (side difference of holder means 3.819 against 3.833 in theory, 100,000 null studies). RNG: 8 million normals, moments and tails normal (largest z 2.2); 4 x 200,000 seeds, no duplicates or correlation.
- Analysis: Welch and ANCOVA as in the results; 3,000 studies a case recomputed with SciPy 1.18.1 and statsmodels: p to 5e-14, no "found" decision differs.
- Added `test/power-lean.test.mjs` (with `test/make_lean_refs.py` and `test/fixtures/power-lean-refs.json`): 10,000 studies a figure on another base against the independent simulation; Tally 53.2, 52.4, 55.6, 80.2 against 53.7, 52.7, 56.2, 81.1, null within 3 SEs. The published block would fail it. It catches a lean of 2.4 points about 96% of the time and mice-m's 1.5 points about 83%; its four rows share one base (all four sit a little low for that reason).
- Side finding (both audits): several main results skip the direction rule in `power.js` `study()`; small, left to the owner of the family code.
- Better, not done: each example file could vary its participant code, or P1 could use ten times the runs (SE about 0.5 points), so one block cannot shift every file together. That changes every example; for Daniel's or the owner's decision.

Final check of job L before pushing to `claude/practical-cori-shfavo` (after merging jobs B, F, M, N, P, Q, U, Y and the rest): `node test/outside.mjs` on 073370c, all 31 walks without problems (longest page gap 84 ms), 255 of 255 unit tests; then the last merge (job Y's lean power test and logs only, no tester code changed) and every unit test again (256 of 256). Merge decisions: job N's strata take sex, blocks and strains, but a covariate recorded as a number is not a stratum (a caution says so); job B's units and job D's places keep their own "can show" routes; job M's figure in the trialist's unit takes job L's exact sizes (science check PASS); job M's per-side sex numbers win for its Neyman figure.

## Audit U fixes, findings 3, 4, 5, 8 and 9 (12 November 2026, branch `claude/short-tester-audit-fix`)

- **3** `session.js` checks every pack field by type and size (`measures`, `given_forms`, `*_options`, `*_units`, `overrides`, `features`, `words`, the numbers and texts); an unknown field is refused. A screen may name a pack list only by a list field's name, and the engine reads such a name only as an own list (`plist`). A refused file is never stored. `test/session-pack.test.mjs`: 35 hostile packs, the screen-named lists, and that a refused file leaves the store as it was; the new tests failed 39 of 41 on the old code.
- **4** `THIRD_PARTY_LICENSES.md`: SciPy BSD-3-Clause notice; sexgender.js sources (OGL v3.0, CC BY 4.0, US federal works, short cited quotations from NASEM, The Lancet and HBSC). HBSC: no terms of use or licence for its items are published and no page asks for permission; a short cited quotation needs none; shipping the items as a questionnaire would (info@hbsc.org). SUS listed as pending Daniel, unchanged.
- **5** Cause: the tester's own accessibility attributes (job P), not a change in the trial player. Two independent reviewers, round 1, agreed: compare with the live trial player after removing the exact list `role`, `aria-*`, `tabindex`, `id="qh"` (a pinned copy would only compare the tester with itself). `session.mjs` passes; `outside.mjs` now runs `session.mjs` and `keyboard.mjs`.
- **8** `TrialSession.cleanState`: top-level types, answers and notes by shape, and the pack must be an own key of the packs in use (also `?pack=`).
- **9** The cap counts UTF-8 bytes in `session.js`; `engine.js` uses the same constant.

| Reviewer | Round | Verdict | Notes |
|---|---|---|---|
| code-security-reviewer | 1 | FAIL | Screen-named pack fields of the wrong type (`options: "words"`) threw; inherited pack names and answer shapes in saved state; a stray fence. Fixed (a8e229c) |
| code-security-reviewer | 2 | FAIL | A pack form without `usual` threw at `usual_for_form`. Fixed (408bbf5) |
| code-security-reviewer | 3 | PASS | Sweep of every pack field: guarded or required. Polish (own-key lookup in overrides) applied |

After merging `claude/practical-cori-shfavo` (24c9307; only this log conflicted, both kept): `node --test test/*.test.mjs` 254 of 255 pass, 1 skipped (needs the walked files), 0 fail; full `test/outside.mjs`: 24 walks with no problems, 256 of 256 unit tests with the walked files, `session.mjs` no problems, `keyboard.mjs` no problems, "outside check files: all passed".

Second merge of `claude/practical-cori-shfavo` (a0eb0ec; outside.mjs and this log conflicted, both kept, `strata` and `blind` added beside `session-pack`): `node --test test/*.test.mjs` 283 of 285 pass, 2 skipped (need the walked files), 0 fail; full `test/outside.mjs`: every walk no problems, 286 of 286 unit tests with the walked files, `session.mjs` and `keyboard.mjs` no problems, "outside check files: all passed".

Third merge of `claude/practical-cori-shfavo` (only this log conflicted; it brought `power-lean.test.mjs`, its fixture and reference script, and no tester code): `node --test test/*.test.mjs` 287 of 289 pass, 2 skipped, 0 fail; rebuilt page: `session.mjs` and `keyboard.mjs` no problems. The full `outside.mjs` run on the second merge stands, as no walked code changed.

## 12 November 2026: job K, studies where nothing is given on purpose
- **What:** the route after "No, all are treated the same" (`observed.js`; `choice-map.md`, "Nothing given on purpose"): groups that already differ, a fixed value, an expected share, two measures, agreement, several measures (refused), describing. Choices by two independent subagents in three rounds (`pipeline/tally-v1/QUESTIONS.md`, job K; two ties resolved by the Statistics policy and by meeting both reasons).
- **References:** every figure of 18 cases against SciPy 1.18.1 and statsmodels 0.15.0 (`test/make_observed_refs.py`); power and precision against statsmodels `TTestPower`, exact binomial sums, NumPy simulations, Fisher's z and the `stats.js` interval formula, and the Wilcoxon power against SciPy with a symmetric null (`test/make_observed_power_refs.py`); `test/observed.test.mjs` (9 tests).
- **Never cause:** the list `CAUSAL` in `observed.js`; tested over every route, kind, holders and sex, on the seven walked file pairs, with a planted control.

| Reviewer | Round | Verdict | Findings | Done |
|---|---|---|---|---|
| code-security-reviewer | 1 (c5f6dcb..b766a83) | FAIL | Typed measure and group names reached the unfenced "Reason:" line of file 2; a fourth group dropped silently. Polish: typed line names not cleaned | All fixed; test "typed names never reach Tally's own lines" |
| science-reviewer | 1 (c5f6dcb..b766a83) | FAIL | The Wilcoxon-against-a-value null was not null near the ends of a scale (8% to 99% false alarms); the causal check failed on the strains walk ("sex changes"); both groups in one holder with one subject per holder crashed. Polish: yes or no paired shares unlabelled; "10% to 36%"; binomial edges; method line; agreement wording. Passed: every analysis against SciPy and statsmodels; kappa and its interval from the 1969 formula; Bland-Altman coverage; one-sample, paired, binomial, Pearson, goodness-of-fit, Spearman, kappa and description precision against its own code; citations | All fixed: a symmetric generator for the power runs, a null above 5% + 3 SE is a fault, a SciPy reference |
| ui-critic | 1 | FAIL | "kinds" for organisms (locked rule); no "Not sure"; n_set contradicted "nothing given"; life stages offered as groups; ungrammatical labels; yes or no answers; examples in the stem | All fixed (n_set removed: F75 not asked on this route); the keyboard path (done by job P, merged in after) and contrast are tester-wide |
| code-security-reviewer | 2 (b766a83..5f102e0) | PASS | None blocking | |
| science-reviewer | 2 (621440c..5f102e0) | PASS | Polish: "has a difference" wording, the null fault still printing the curve, the meaning of the shift for scores, the reference re-codes the generator | All fixed. Its own SciPy simulations agreed on 5 power figures and 5 null runs, including the scale ends, counts, small n and cages |
| ui-critic | 2 | FAIL | Unreadable typed values accepted silently; "Not sure" read back as "No"; q_aim with up to 8 answers (P66), exits under the band | All fixed: five answers, n_groups and n_pair, typed checks, a line for each "Not sure" |
| code-security-reviewer | 3 (5f102e0..49b972c) | FAIL | The type-in message on every choice screen broke `session.mjs` check 12 | Fixed |
| ui-critic | 3 | FAIL | The summary did not name the groups or pair picked; a one-name list accepted; exits under the band with own words open; a dead end for a time measure | All fixed |
| code-security-reviewer | 4 (49b972c..7bb18ca) | PASS | Polish: a dead line; duplicate names | Fixed |
| ui-critic | 4 | PASS | Medium: a fourth typed group dropped, "female and male", "until survival"; Low: the agree line twice, the Not sure headline, the scroll | All fixed |

The full run on the final build is recorded below.

Full run (`node test/outside.mjs` and `node test/session.mjs`, build of the final job K commit): all 20 walks without problems (the 13 before and the seven new: mice-strains, psychology-relate, psychology-agree, psychology-share, cells-fixed, silkworms-share, sports-sex; longest gap 82 ms); 153 of 153 unit tests, including the causal-word test on the walked files; session file checks: no problems. Example pairs `examples/tally-T01-<walk>.txt` and `-prompt2.txt` added for the seven new walks from that run.

After merging claude/practical-cori-shfavo (jobs D, E, F, M, P and the rest; both sides kept): full run, 31 walks without problems; 217 of 219 unit tests, the two failures fixed and re-run (the analysis fixture compared to 12 significant figures, as `stats.js` was tuned meanwhile; the job F heading "what each changes" worded without a causal word on the routes where nothing is given on purpose), then `observed`, `prompts` and `conduct` tests 35 of 35. `test/session.mjs` reports 3 problems ("question area differs from the trial player" on screens 1 to 3): the same 3 on claude/practical-cori-shfavo alone, from job P's keyboard change to the tester's answer tiles, which the trial player does not have; not from job K, passed to the managing session. Example pairs of the seven job K walks remade from the merged build.

After the second merge (job N and the blind checks): full run, 35 walks without problems, 251 of 251 unit tests (`node test/outside.mjs`); `test/session.mjs` reports the same 3 problems as claude/practical-cori-shfavo alone (job P's keyboard change to the answer tiles; not job K).
## Job X: job G2's faults fixed (12 November 2026)
Session tester only (`tally/tools/session-tester/`); Tally itself untouched. Branch `claude/tally-tester-x`, merged into `claude/practical-cori-shfavo`.

1. **Real fault, fixed: mice-sexsd analysed with one pooled spread.** Cause as job G2 read it: `engine.js` set `ch.sexSpread` after `choice.js` had copied the choice into `ch.family.items`, so `runSeveral` took the pooled two-way ANOVA. Now each two-way result of the family that is a number or a score gets the flag (`engine.js`, family block), and the pooled-null power point clears it on every result (`power.js`, `pooled`). mice-sexsd result 1 now: item interval 6.45514 to 13.5515, sex p 0.0303205, interaction p 0.017605, side p 0.00065626, matching the G2 second checker's predictions to every digit. Tests: `test/sexsd.test.mjs`, a two-result family against statsmodels (per-sex OLS and Satterthwaite, multipletests Holm; `fixtures/sexsd-several.json`), the pooled null on a family, and the walked mice-sexsd file (with FILESDIR, as outside.mjs runs it).
2. **Power leaning high: no fault (re-run here before the managing session handed it to job Y; no code changed).** P1 at 20,000 studies on three seed sets against the G2 second checker's NumPy simulation (200,000 runs, new seed 2027): education 53.84, 53.76, 53.53 v 53.57; education-places 52.64, 52.43, 52.92 v 52.79; sports-mixed 56.41, 56.16, 56.10 v 56.10; mice-m 80.90, 81.22, 81.03 v 81.12; all within about 1 SE. The four files share one seed set, whose first 1,000 studies ran 1.4 to 2.5 SE high in all four at once. The generator's normals have mean 0 and variance 1.00 at every one of the first 40 positions over 200,000 streams. Scripts and outputs: `outside-2026-11-12-g2/job-x/`. Job Y (`claude/tally-power-y`) owns any further work.
3. **Prompt faults, fixed:** the rank test's method named (Tally's Mann-Whitney auto rule, branch by branch); a holder's or place's share stated as one value shared by start and end; mice-sexsd P5 and P7 give the within-sex SDs used (5.4756 and 3.16509 at ratio 1.73); the suggested noncentral t check replaced by "simulate the same test", with when a formula fits (Student's t or the classical F, with the SD left within the levels when a share is taken out); the agreement rule floors p at 3 / runs, so 0% and 100% have an SE; curve points and the 80% difference have a rule; each side's row count in the dataset is read back (silkworms-amounts: three sides of 2 boxes); the secondary Holm line says a result with three or more sides uses its smallest follow-up p; the psychology read-backs say what a site is and that each side has its own; "once, at the end of 8 weeks"; education-places says schools where the schools are the unit; the read-back lists the measuring answers the cautions rest on (several measurers, days, times, places, order, preparers, lots).

Not done: the comment in `tally/source/web/stats.js` (Mann-Whitney auto rule, about line 420) still reads as if Monte Carlo also ran without ties at 9 on the smaller side; the code is right; for the owner of `stats.js`. Prompts 1 and 2 still give different detectable-change lines (on purpose: prompt 2 takes it from the simulation).

| reviewer | verdict |
|---|---|
| science-reviewer | FAIL (noncentral t wording for models with a share taken out; rank text for 9 a side without ties; a test for the pooled null), fixed, then PASS |
| code-security-reviewer | PASS (polish: escape the place word in a pattern; done) |

Job L pushed to `claude/practical-cori-shfavo` after the merges of jobs B, F, J, K, M, N, P, Q, U, X, Y and the rest: `node test/outside.mjs` all 43 walks without problems (longest page gap 89 ms), 352 of 352 unit tests; the last merge before the push brought example pairs and documents only (no tester code), and the example checks (`blind.test.mjs`, `prompts.test.mjs`) pass on it. Job K had also made a walk called `mice-strains` (nothing given, strains compared); it keeps the name, and job L's walk and example pair are `mice-lines`.



## 2026-11-12: job W, findings 1 to 8 of the choice logic review fixed

Branch `claude/tally-tester-w`, merged into `claude/practical-cori-shfavo`. Decisions: `pipeline/tally-v1/QUESTIONS.md`
(job W); rules: `choice-map.md`, section "Job W".

- **Browser walk first** (`checks/choice-logic-2026-11-12/walk-w.mjs`): finding 2 confirmed (education, asked about sex:
  two-way ANOVA named, the analysis refused "split-plot"); finding 7 confirmed (finished "not sure" on the room and plan
  "not decided": the additive model, nothing said); finding 6 not reachable with the built-in session (section 1 is
  locked, Back stops at section 2), confirmed by changing the stored answer, and fixed for session files without the lock.
- **Found while fixing:** in `choose()` a main result with no test was filtered out before the refusal check, so the
  family shrank silently to the other results (finding 5 was worse than read: the refusal could not run). Fixed.
- **After:** the walk passes 4 of 4; `enumerate.cjs` 1,088,640 combinations, every safety rule holds, X1, X3 and X4 at 0,
  and a new check X12 (no "undefined" in any text: a cleanup had removed the share reason; caught by the unit tests,
  fixed). `test/jobw.test.mjs`: 10 tests, the enumeration plus one case per finding, the split-plot and the fallback
  against SciPy and NumPy (`test/make_jobw_refs.py`).

| Reviewer | Round | Verdict | Notes |
|---|---|---|---|
| science-reviewer | 1 | PASS | Split-plot and fallback checked against its own SciPy and NumPy scripts (3 extra cases, gaps below 1e-12); wording points fixed: the female level named first, "a form of the split-plot test", the screen notes say "every side". The fallback also covers holder means (numbers), a sensible extension recorded here |
| code-security-reviewer | 1 | PASS | No new HTML sink, eval or network call; refusals in plain words; 212 unit tests pass |

Job W, added by the managing session: one rule for a lot on one side (two statisticians agreed, round 1; QUESTIONS.md),
built with one new question in plan and finished form; the stale `x_s_lot` quotation in the lot caution fixed. Walk:
the new screen is asked; lots shared by some get no test; every one getting each lot keeps the test. 11 job W unit tests.

| Reviewer (lot rule) | Round | Verdict | Notes |
|---|---|---|---|
| code-security-reviewer | 1 | PASS | Screens valid, absent screens safe, no new HTML sink |
| science-reviewer | 1 | FAIL | Mice together in a cage, each with its own portion, counted as "alone": a lot per cage got a test |
| science-reviewer | 2 | PASS | Fixed (81fa31a): `holders.alone` from the answers; nothing known is taken the safer way; its walk added |

Not done: `s_lot` "Not decided yet", `s_batch` "Not sure" and `s_lot_done` "Not sure" do not reach the new question (outside the agreed rule; as before). The copy of `wizard.js` in `choice.js` no longer matches the source (2 failures in `test/choice.test.mjs`): already so on the shared branch, from another session's wording change (3cc53d3); left for the session that owns `wizard.js` or a re-copy job.
