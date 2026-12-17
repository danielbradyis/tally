# Science review: session tester Part A, 11 November 2026

Diff `b3e56464^..89568dfb -- tally/tools/session-tester`. Independent reviewer; nothing reviewed was edited.

Method: regenerated `refs.json` with my own SciPy 1.18.1 and statsmodels 0.15.0 (fresh venv): all 20 cases and 4 samples match the stored file within 1e-9. Recomputed the example ANCOVA from its file with `smf.ols`. Ran the count generator over 30 seeds. Probed `choose()`/`run()` beyond the fixtures. `outside.mjs` needs `build.mjs` first (otherwise all 9 walks fail); after building, all 9 walks reach both files and 39 tests pass, as claimed. No walked file contains "analysis stopped": no walk takes the path in finding 1.

| # | Claim | PASS or FAIL | Evidence | Severity | Smallest fix |
|---|---|---|---|---|---|
| 1 | C38, then row 17 (holder means, then two-way ANOVA) | FAIL | `choose({kind:'number', sexQ:'yes', holders:{shared:true,perSide:4,per:3}})` gives twoway with summary. `run()` stops with "Cannot read properties of undefined": holder units (analyse.js:33) have no `.row`, and line 117 reads `o.row[fi]`. The mice pack reaches this path (q_sex yes, shared cages; engine.js:795 to 804), so file 2 has no results. There is no fixture for it. | Wrong | Summarise per holder × factor level and carry the level on each unit. Refuse with a reason if a holder mixes levels (the `factor2` path always does, j%2). Add a `c38-twoway` case to `CASES` and `make_refs.py`. |
| 2 | ANCOVA, 2 sides | PASS | Example T01, Tally against statsmodels: diff 2.43098 against 2.430982; CI 1.26489 to 3.59707 (same); t 4.71598 (same); df 9; p 0.00109526 against 0.0010953. Fixtures within 1e-6; t² = F at 1e-9. | n/a | n/a |
| 3 | ANCOVA, 3 sides | PASS | `anova_lm(typ=2)`: F 2.15277, df (2, 24), p 0.13806, within 1e-6. Full against reduced model is the right F. | n/a | n/a |
| 4 | The other 11 tests | PASS | 18 fixtures within 1e-6 (odds ratio 1e-5, its CI 1e-4). The references share no code with stats.js. They check numbers, not choices. | n/a | n/a |
| 5 | Choice for each design | PASS | Matches standard practice: Welch, MW, Welch ANOVA, paired t/Wilcoxon/McNemar for crossovers, Fisher, chi-square, KM with log-rank, ANCOVA (Vickers and Altman 2001, BMJ 323:1123), and cluster-level analysis for holders. Fidelity to `decide()` is tested over every combination. | n/a | n/a |
| 6 | Count generator | PASS | 30 seeds × 4 settings (n 3000): the goodness-of-fit p values against SciPy `nbinom`/`poisson` are uniform (KS p 0.07 to 0.40). Means and SDs are on target. | n/a | n/a |
| 7 | Other generators | PASS | The variance parts sum to 1. The latent cut at Φ⁻¹(p) keeps the share. Times are exponential with median "typical". Seeds reproduce. | n/a | n/a |
| 8 | yes/no or category with sex tested | FAIL | `kind:'yesno', sexQ:'yes'` gives Fisher with no caution, though the data have a sex column. The crossover sibling (choice.js:129) warns. | Polish | Add the same caution for binary and categories when `factors==='two'`. |
| 9 | Labels | FAIL | (a) A time-to-event result with readings over time gets "Only the last reading is compared" (choice.js:143). (b) numbers.js:65 does not say whether SD or SE was used. (c) For counts with SD² < mean, the data are Poisson, but the file states the requested SD. | Polish | Skip (a) for time; name the branch used in (b); state the SD actually used in (c). |

The ANCOVA equal-slopes assumption is stated but not tested; it is labelled, so that is acceptable.

VERDICT: FAIL
