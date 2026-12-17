# Reviewer A: four questions for the session tester (job J, 11 November 2026)

Sources: "read today" means I fetched a search record, abstract or summary today (11 November 2026). It does not mean I read the full text; no full text was opened today. "Memory" means I cite it without checking it today. The project policy (sections 5.2 and 9.2) and fact register rows F52, F55, F57 and F82 were read today. Where they already decide something, they win.

## Q1. Logs

**Recommendation.** (a) "Always above zero" is necessary but not enough. Use the log scale when all four hold: the measure has a true zero meaning "none" (an amount, mass, length, volume, concentration, time or rate); it cannot be zero or below in the recorded data; it is not a share of a whole; and it is not already a log reading (pH, Ct, dB, log titre). Do not ask the user whether "the spread grows with the mean" or whether "it changes by percentages". These follow from the kind of measure, as policy 9.2 and F52 already say, and a scientist cannot judge them before having data. When the spread is small compared with the mean, the log and raw analyses agree almost exactly, so a measure that is "not really proportional" costs very little (policy 9.2, point 2).

(b) Order:
1. Where the library knows the measure, use the F52 nod with its consequence: "[Liver weight] is always above zero, so Tally gives the change as a ratio (for example 10% heavier). Right?"
2. For an unknown measure, ask G19's "Can {measure} ever be zero or below zero?" with the answers "No, always above zero" and "Yes, it can be zero or below zero".
3. After "No", ask the F52 follow-up: "A share of a whole, such as a percentage · A reading on a log scale, such as pH or Ct · Neither". Only "Neither" leads to logs.

I recommend replacing the wizard's "grow or shrink by percentages" question with steps 2 and 3. Both use plain facts the user knows, and both are already worded in F52 and G19. A user who answers "a measure that can be zero" (a difference, a change score, wheel running) is kept out of logs automatically.

(c) "Not sure": analyse on the raw scale and state it ("Tally compares the averages in {unit}; this can be changed before the plan is sealed"). The fact stays open in the plan. The reason is the asymmetry of the two errors. Logs on a measure that can be zero cannot be computed, which is the "impossible" case in policy 9.2. Raw-scale Welch on positive, skewed data stays valid and only loses some efficiency. One exception: if the unit typed is a mass, volume, length, concentration or time unit, the tester may default to logs, because the unit tells it the kind of measure. It should say so in the same sentence.

(d) The made-up data and power:
- Read the typical value as the median, which for a log-normal is the geometric mean: log location μ = ln(typical).
- Spread on the log scale. From the lowest and highest: σ = (ln highest − ln lowest)/4. This is the log twin of the existing sdRough, (highest − lowest)/4. From an SD in the unit: σ = √ln(1 + (SD/typical)²), the standard log-normal identity. Strictly, that identity takes the arithmetic mean rather than the median, but the difference is small at typical spreads.
- Generate ln y = μ + effect + noise on the log scale, with every variance share (holder, subject, technical) applied there. Then take exp.
- Smallest difference d in the unit gives the ratio R = (typical + d)/typical, and the effect is ln R. Use the increase direction, because ln(1 + d/m) is smaller than |ln(1 − d/m)|, which makes it the cautious choice for power. Show it back as a percentage ("a 16% difference"). If d ≥ typical, a decrease of d is impossible; say so.
- Power comes from the same simulation with the planned log analysis (power.js already uses the same generator and analysis). Also report the power of the raw-scale sensitivity analysis, so a large gap shows before the seal.

(e) Report the ratio of geometric means with its 95% interval, as a percentage ("{B} 9% heavier, 95% interval 2% to 17%"), and each group's geometric mean. Show the raw-scale analysis beside it, labelled as the planned sensitivity check, with the agree or disagree sentence from 9.2. The raw-scale analysis is a mean difference in the unit, by Welch.

| Option | For | Against |
|---|---|---|
| Logs whenever above zero | Simple | Wrongly logs shares, pH and Ct |
| **Above zero, and not a share, and not a log reading (F52)** | Uses facts the user knows; matches the policy | Needs a library or two questions |
| Ask "grows by percentages?" | Names the real property | Users cannot judge it before data; it asks about distribution shape |
| Choose from the data (normality test) | None | Forbidden by 9.2 (Rochon and others 2012) |

Evidence:
- Keene 1995, Stat Med 14:811, "The log transformation is special". Read today (abstract): prefer log analyses for positive data and decide at protocol design. https://doi.org/10.1002/sim.4780140810
- Bland and Altman 1996, BMJ 312:1079 and 312:1153. Read today (summaries): back-transform the log mean and its limits; only logs give an interpretable back-transformed difference, a ratio. https://www.bmj.com/content/312/7038/1079.full ; https://pmc.ncbi.nlm.nih.gov/articles/PMC2350653
- Log-normal CV identity, EnvStats LognormalAlt documentation. Read today: https://search.r-project.org/CRAN/refmans/EnvStats/html/LognormalAlt.html

Could not verify: the range/4 rule on the log scale has no source of its own beyond the raw rule it mirrors. The ICH E9 wording was not opened, as policy 9.2 already notes.

## Q2. Repeats at one go

**Recommendation.**

(a) Average on the planned scale: the arithmetic mean on the raw scale, and the mean of the logs (the log of the geometric mean) on the log scale. F57 already says this. Averaging logs, then a log analysis, is the same model throughout.

(b) Simulate failures so the r_minread rule can be seen working: each reading fails independently, at a stated default of 5% (an assumption, not evidence). Apply the rule: a subject below the minimum becomes a missing unit, and the policy 5.2 counts follow. Power uses the same rate. At 5% with 3 readings and a "2 of 3" rule, about 0.7% of subjects are lost, so power barely moves. The point is that the code path is tested and the user sees the rule.

(c) Default technical share: 20% of the variance of a single reading, stated as illustrative. Read the user's spread as that of single readings across subjects, which is what "lowest and highest" usually means. Then the variance of a subject's average is σ²(1 − t + t/k), with t the technical share and k the number of readings, and that smaller variance carries the power. Show power at t = 0.05 and t = 0.5 beside it, as power.js already does for ICC and ρ. This makes the point Blainey and others make: extra readings help little when biological variation dominates.

(d) Equal number of readings: the t test (or Welch) on subject averages gives exactly the same treatment estimate, standard error and degrees of freedom as the mixed model with a random subject term (balanced nested design). Unequal numbers after failures: averaging stays unbiased (failures at random) and valid, because each average is one value per unit. It is slightly less efficient, because the mixed model weights by precision. The loss is negligible when the technical share is small and the imbalance mild, which the minimum rule ensures. Keep averaging as primary (policy 5.2), with the mixed model as the stated sensitivity analysis.

| Option | For | Against |
|---|---|---|
| **Average, then usual test** | Exact equal to mixed model when balanced; transparent; policy 5.2 | Small efficiency loss if unbalanced |
| Mixed model primary | Uses precision weights | Small n gives unstable variance components; degrees of freedom are ambiguous |
| Pool all readings as units | None | Pseudoreplication |

Evidence:
- Murtaugh 2007, Ecology 88:56. Read today (record and summary): a t test on pond means and a nested ANOVA rest on identical assumptions. https://www.zoology.ubc.ca/~bio501/R/readings/murtaugh%202007%20ecology%20-%20simplicity%20and%20complexity%20in%20data%20analysis.pdf
- Smyth and others, Bioconductor thread 2004. Read today: averaging is equivalent when balanced and complete, and conservative otherwise. https://support.bioconductor.org/p/4292/
- Blainey, Krzywinski and Altman 2014, Nat Methods 11:879. Read today (record only): https://doi.org/10.1038/nmeth.3091

Could not verify: no source gives a typical technical share across assays, so 20% is a stated assumption. The size of the efficiency loss when unbalanced comes from memory (general REML theory), not a source checked today.

## Q3. How fast it changes

**Recommendation.**

(a) Yes. Fit one OLS slope per subject, then compare the slopes between groups with Welch's t. This is the summary-measure method of Matthews and others 1990. When every subject has the same reading times and no missing readings, the mean of the OLS slopes equals the generalised least squares fixed slope of the random-intercept, random-slope model (identical design matrices; memory). The two-stage test then uses an empirical variance that needs no covariance assumption. With missing readings the mixed model weights subjects. The slope summary stays unbiased under missing completely at random, and policy 5.2 already names the mixed model as the over-time sensitivity analysis. The area under the curve answers a different question (overall level, or up and back down per F55), not a rate, so it is not the choice for "how fast". Frison and Pocock 1992 favour ANCOVA for "the difference at the end" (q_course's first answer), not for rates.

(b) Yes: the slope of ln y against time is the growth rate. Report the group difference as exp(difference) − 1, as a percentage per unit of time ("grows 4% per day faster"). This is standard in tumour growth work (Hather and others 2014; memory).

(c) Yes, consistent with F42: subject slopes, then the unweighted mean slope per holder, then Welch on the holder means.

(d) Smallest rate difference = d / L, where L is o_length in its own unit (a gap of d reached by the last reading, growing steadily from equal starts, which randomisation makes the expectation). On logs: ln((typical + d)/typical) / L. Show it back to the user: "that is {d/L} {unit} per {week} faster".

(e) Generator: y_ij = a_i + b_i·t_j + e_ij, with a, b and e independent. Treatment changes the mean of b. The common mean slope does not affect the test, so set it to 0 unless the library knows one. Hold the user's spread σ as the spread at the last reading and split it as stated defaults: intercept 50%, slope 25% (that is, σ_b²L² = 0.25σ²), residual 25%. These are illustrative, not evidence. Power depends mostly on the slope share, because the variance of a subject's slope is σ_b² + σ_e²/Σ(t − t̄)². So run power at slope shares of 10% and 50% beside the default.

(f) Times:
- Every day or every week: readings at 0, 1, …, L in that unit (if more than 20, take 20 evenly spaced, stated).
- Start and end: two readings. The slope is then (end − start)/L, which is a change-score analysis; say so.
- Once at the end: no rate is possible, so route to the last-reading answer and say why.
- Logged by a machine: summarise to one reading per day (or per unit of o_length), capped at 20.
- At set times, or not decided: 5 evenly spaced readings including start and end, stated as an assumption.

Even spacing is the robust default. Putting readings at the two ends is most efficient for a straight line but cannot show curvature (memory, regression design theory).

| Option | For | Against |
|---|---|---|
| **Per-subject OLS slope, Welch** | Matthews 1990; no covariance assumption; equal to the mixed model when balanced | Ignores precision differences when readings are missing |
| Random-slope mixed model | Uses all readings; valid under missing at random | Fragile at small n; covariance assumptions |
| Area under the curve | Overall level | Does not answer "how fast" |

Evidence:
- Matthews, Altman, Campbell and Royston 1990, BMJ 300:230. Read today (abstract): https://pmc.ncbi.nlm.nih.gov/articles/PMC1662068
- Frison and Pocock 1992, Stat Med 11:1685. Read today (record): https://doi.org/10.1002/sim.4780111304

Could not verify: the GLS and OLS equality and Hather 2014 (both memory); the default variance shares (no source).

## Q4. Crossover

**Recommendation.**

(a) Yes. Hills and Armitage 1979: take each subject's period difference (first − second), and compare it between the two orders with a two-sample t test. The treatment effect is half the difference in means. With complete pairs this is exactly OLS y ~ subject + period + treatment: the same estimate, standard error and n − 2 degrees of freedom. Use the pooled (Student) version, so that it matches the R lm reference that coverage row 24 requires. With equal orders, Welch gives the same t and differs only in degrees of freedom.
- Scores and counts: Koch 1972, Wilcoxon-Mann-Whitney on the period differences between orders. Counts may instead take the number path if F52 or Q1 put them on logs.
- Yes or no: Mainland-Gart. Among subjects whose answers differ between periods, make a 2×2 table of order by "which period had the yes", tested by Fisher's exact test (Gart 1969). Report the discordant counts, not a p value alone. Prescott 1981 also uses the concordant subjects and was more powerful in his simulations, so it is a reasonable later option. Mainland-Gart with Fisher's test is exact and the simpler to check against a reference.

(b) Do not test carry-over: the two-stage procedure inflates the false-alarm rate even with no carry-over (Freeman 1989), and pre-testing is "at worst harmful and at best pointless" (Senn, D'Angelo and Potvin 2004). Instead ask a design question before the seal: "Will the effect of the first {condition} be fully gone before the second starts?" If the answer is "No" or "Not sure", Tally refuses the crossover with its reason and offers separate groups. The plan must state the washout length.

(c) Unequal orders: Hills-Armitage remains valid and exact. Its estimate averages the two orders equally, whereas a paired t ignoring order is biased by the period effect × (n₁ − n₂)/(n₁ + n₂). "We would rather choose ourselves": the analysis is the same, but order is no longer randomised, so period and any reason for the choice are confounded. The report states that order was chosen, not drawn, and the tester should recommend the draw. The made-up data should alternate orders (as dummy.js does) and add a period effect: default 0, plus one non-zero run so the period term is exercised.

(d) With no period effect and equal orders, the period term costs one degree of freedom (n − 2 against n − 1), which is negligible beyond about 10 subjects. With a period effect, the paired t adds it to the error variance and loses power, so the period term gains. Always include it. Today's paired t / Wilcoxon / McNemar that ignore order should be replaced.

| Option | For | Against |
|---|---|---|
| Paired t ignoring order (today) | Simple | Biased with unequal orders; wastes power with a period effect |
| **Hills-Armitage (period term)** | Standard; exact OLS twin; robust | One df |
| Grizzle two-stage | None | Inflated error (Freeman 1989) |

Evidence:
- Hills and Armitage 1979, Br J Clin Pharmacol 8:7. Read today (record only; method from memory): https://doi.org/10.1111/j.1365-2125.1979.tb05903.x
- Freeman 1989, Stat Med 8:1421. Read today (summaries): https://doi.org/10.1002/sim.4780081202
- Senn, D'Angelo and Potvin 2004, Pharm Stat. Read today (abstract): https://researchportal.lih.lu/en/publications/carry-over-in-cross-over-trials-in-bioequivalence-theoretical-con-2/
- Koch 1972, Biometrics 28:577. Read today (record and summaries): https://doi.org/10.2307/2556170
- Prescott 1981, JRSS C 30:9. Read today (abstract): https://doi.org/10.2307/2346652
- Senn 2002, Cross-over Trials in Clinical Research (book): memory.

Could not verify: the Mainland-Gart construction and Gart 1969 come from memory. The search confirmed Gart 1969 only as Prescott's comparator.

## Round 2 (answers to the three differences)

**(1) Carry-over.** Now, with no question: print a caution only, never refuse. Refusing would assume the answer "no", which the locked rule forbids. Suggested wording: "This assumes the effect of the first {condition} is gone before the second starts; state the gap in the plan." Proposed question: "No" refuses with the reason and offers separate groups, because no analysis can remove carry-over once it is there (Freeman 1989). "Not sure" keeps the crossover with the assumption printed and the gap required in the plan. I concede that point to the other reviewer.

**(2) Logs from the unit.** Drop my unit default. A unit does not give the kind of measure: a change in mg or a difference in seconds can be below zero. Policy 9.2 fault 5 and "Tally never assumes an answer" both rule it out. So: always ask G19 and then the follow-up; on "Not sure", use the raw scale and say so.

**(3) °C or a score.** Add it. Body temperature in °C is always above zero in practice, so a user truthfully answers "No, always above zero", and without this answer it would wrongly go onto logs. A score is the same trap: a 1 to 5 rating is never zero but is not a ratio. List: share of a whole · log reading such as pH or Ct · temperature in °C or a score · neither. Only "neither" gives logs.
