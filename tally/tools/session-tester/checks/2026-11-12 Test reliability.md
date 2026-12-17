# Test reliability, 12 November 2026

Branch `claude/short-flaky`. Node 22.23.4 on the Linux cloud machine.

## Result

No test is flaky. Every test gave the same result in all ten runs: seven runs of the session-tester suite and three of `npm test`. Running one file at a time or in shuffled order changed nothing, so no test depends on order. No test depends on time or locale.

## Runs

| Run | How | Tests | Pass | Fail | Skipped | Time |
|---|---|---|---|---|---|---|
| Session tester 1 to 5 | `node --test test/*.test.mjs` (files in parallel) | 209 | 208 | 0 | 1 | 108 to 112 s |
| Session tester, serial | `--test-concurrency=1` | 209 | 208 | 0 | 1 | 323 s |
| Session tester, shuffled | `--test-concurrency=1`, files in shuffled order (seed 20261112) | 209 | 208 | 0 | 1 | 319 s |
| `npm test` 1 to 3 | `cd tally && npm test` | 96 | 96 | 0 | 0 | 20 s |

Shuffled order: conduct, jobm, tied, prompts, power, units, family, choice, analyse, dummy, sexgender, sexsd.

The results were compared test by test across all runs. The only difference was the skip message added by this fix.

## Time, locale and order

- Every simulation uses a fixed seed (`power.js`, `seedOf` and `baseSeed`), so its numbers are the same on every run.
- The power runs have a time limit that reads `Date.now`. Every test that runs a simulation either fixes the number of simulated studies (`sims`) or passes a fake clock (`power.test.mjs`, line 122). The plans that use the real clock never reach the simulation (illustrative numbers, or no study to run), so a slow or busy machine cannot change their result.
- The only real dates are in `test/session.mjs`, a Playwright helper that is not a test file. It fixes the page clock to 10 November 2026.
- No test calls `toLocale*`, `Intl` or `Math.random`.

## Tests over 10 seconds

All five are in the session-tester suite, and the times were steady across runs (within about 5%). None is in `npm test`.

| Test | Time |
|---|---|
| audit 20: the sexes split by their spreads (Neyman) against an independent NumPy simulation | 75 to 79 s |
| false alarms of each family stay at or below 5% (simulation, 2,000 studies each) | 59 to 61 s |
| the look: the rule on Welch's t test against an independent NumPy simulation | 18 to 20 s |
| power: the per-sex analysis against an independent NumPy simulation | 17 to 18 s |
| audit 20: "could fewer do" by simulation agrees with statsmodels at the upper limit | 13 to 14 s |

They are slow because they compare against Monte Carlo references and need thousands of studies. Fewer studies would weaken the check, so they were left as they are.

## Is every test file run?

- `tally/tests/`: all five `*.test.mjs` files are in `npm test`, and CI also runs `stats-page.test.mjs`.
- `tally/tools/session-tester/test/`: **none of the 12 test files was run by any script or by CI.** They were run only by hand, from the commands in the README. Fixed: `npm run test:tester` in `tally/package.json`. The glob is quoted so that Node, not the shell, expands it, which also works in PowerShell and cmd.
- The other `.mjs` files in `test/` are helpers (`load.mjs`, `keyboard.mjs`, `walk.mjs`, `outside.mjs`, `session.mjs`, the `make-*` fixture makers and the `*-cases.mjs` case lists), not tests.

## Skipped and todo

- No test is marked todo.
- One skip: `units.test.mjs`, "the walked files say what counts as one, and file 1 stays blind". It runs only when `outside.mjs` sets `FILESDIR` after the browser walks. The reason was only in a comment, so the skip now prints it: "needs FILESDIR (set by outside.mjs after the walks)". The check itself is unchanged.

## Fixes

1. `tally/package.json`: new script `test:tester`.
2. `tally/tools/session-tester/test/units.test.mjs`: the skip prints its reason.

3. `tally/tools/session-tester/choice.js`: the copied block brought back in line with `source/web/wizard.js`. See "After the merge".

No check was weakened.

## After the merge

`origin/claude/practical-cori-shfavo` was merged in (no rebase). The `package.json` conflict was resolved by keeping both sides: that branch's longer `test` list and `test:figures-browser`, plus `test:tester`. After the merge, every `*.test.mjs` file in `tally/tests/` is run by `npm test`, `test:page` or `test:figures-browser`.

The rerun found two real failures, not flaky ones, in `choice.test.mjs`: "the copied block is the same text as wizard.js" and "copy and original agree on every combination of answers". They fail the same way on `origin/claude/practical-cori-shfavo` on its own. Commit 3cc53d3 ("correct statistics wording", words only) changed six "why" texts in `wizard.js` (the one-sample Wilcoxon, repeated-measures ANOVA, Wilcoxon signed-rank, paired t, Welch's ANOVA on logarithms and Welch's t on logarithms) but did not change the tester's copy. Nothing in the choice logic changed. As the test's own message says to, the block was copied again.

Rerun after the merge and the fix:

| Suite | Tests | Pass | Fail | Skipped |
|---|---|---|---|---|
| `npm test` | 151 | 151 | 0 | 0 |
| `npm run test:tester` | 211 | 210 | 0 | 1 |

This shows that the copy check works as intended. Since this script did not exist, it was not run when `wizard.js` was changed. Adding it to CI would catch this kind of drift on the next push.

## Not done

- The session-tester suite is still not in CI. It would add about 2 minutes, and about 5 CPU minutes, to every Tally CI run. Adding it is one line in `.github/workflows/ci.yml`.
- Everything ran on Linux only. Windows and Mac were not tried. Nothing found depends on the platform except the glob, which is quoted for that reason.
- `tests/stats-page.test.mjs` and the Playwright walks (`walk.mjs`, `outside.mjs`) were not repeated, because they were outside this job.
