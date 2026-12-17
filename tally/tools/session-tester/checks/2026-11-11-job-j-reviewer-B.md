# Reviewer B: four questions for the session tester (job J, 11 November 2026)

Sources marked **[read today]** were opened or their abstract or record read today; **[memory]** means cited from memory, not checked today. Policy 9.2 and 5.2 and fact rows F52, F55, F57, F82 were read today. The tester's dummy.js was checked: it has no log scale, no technical repeats and no time course today; numbers.js turns lowest and highest into an SD as (highest - lowest) / 4.

## Q1. Logs

**Recommendation.**
(a) "Always above zero" alone is not enough. The log scale needs a measure on a ratio scale: it cannot be zero or below by its nature, **and** it is not a share of a whole, not already a log reading (pH, Ct, log titre, dB), not an interval scale (°C) and not a difference or score. Given those, the log is the right default without asking about proportions or spread; those follow from a positive ratio-scale measure, and the user cannot judge them reliably before data. Keene (1995) recommends exactly this: prefer the log analysis for positive data and decide it at protocol design. Asking "does it grow by percentages?" (the wizard) asks for a judgement most users cannot make, and invites "not sure".
(b) Ask in this order (replacing the wizard's percentages question, as F52 and the gap 1 proposal already do):
1. Library first: if the measure is known (body weight, organ mass, concentration, volume, time), skip to the nod.
2. "Can {measure} ever be zero or below zero?" Answers: No, always above zero · Yes, it can be zero or below · Not sure.
3. After "No": "Is {measure} one of these?" A share of a whole, such as a percentage · A reading that is already on a log scale, such as pH or Ct · A temperature in °C, or a score on a scale · None of these.
4. After "None of these", the nod: "So Tally gives the change as a percentage (for example 10% heavier). Right?" Right · No, I want it in {unit}.
"No, I want it in {unit}" is a design choice, made before data, so it is allowed by 9.2 and recorded.
(c) "Not sure" at step 2 or 3 gives the raw scale, stated in the plan. Reason: the raw-scale Welch test never fails on a zero, keeps its false-alarm rate, and only costs some power for a proportional measure; a log scale that meets a true zero forces a deviation (9.2). The tester should say "You were not sure, so Tally compares {measure} in {unit}."
(d) Made-up data and power on the log scale:
- Centre: mu = ln(typical), taking the typical value as the median (geometric mean).
- Spread from lowest and highest: sigma_log = (ln highest - ln lowest) / 4, the same 95% convention numbers.js already uses. If an SD is given instead: CV = SD / typical, sigma_log = sqrt(ln(1 + CV^2)) (the standard log-normal identity; Julious 2004 uses CVs for log data [record read today, formula from memory]).
- If the typical value is far from sqrt(lowest x highest), use the geometric midpoint for mu and say so.
- Smallest difference to ratio: R = (typical + smallest) / typical; effect ln R. Use the increase, not the decrease: |ln((typical - smallest) / typical)| is larger, so the increase is the conservative (smaller) effect. Power then uses ln R and sigma_log in the same simulation; holder share (icc) and pairing (rho) apply on the log scale.
- Generate exp(normal) values, rounded as now. No zeros can occur.
(e) Report the ratio of geometric means ({B} / {A}) with its 95% interval, also written as a percentage ("9% heavier, 95% interval 2% to 17%"), plus each group's geometric mean. Show the raw-scale analysis beside it, labelled as the sealed check, exactly as policy 9.2 says (agree or differ by result class). The tester should mirror the policy, because the tester exists to rehearse the real report.

| Option for deciding logs | Evidence | Verdict |
|---|---|---|
| Kind of measure (zero possible? share? log reading? interval?) | Keene 1995; Bland and Altman 1996; policy 9.2 | **Use** |
| "Grows by percentages?" (wizard) | None that users can answer it before data | Drop |
| Look at data (skew, normality test) | Rochon and others 2012; policy 9.2 forbids | Never |
| log(x + constant) for zeros | O'Hara and Kotze 2010 (policy) | Never |

**Evidence.** Keene ON (1995) The log transformation is special. Stat Med 14:811-819, https://doi.org/10.1002/sim.4780140810 [abstract read today]. Bland JM, Altman DG (1996) The use of transformation when comparing two means. BMJ 312:1153 [memory]. Julious SA (2004) Sample sizes for clinical trials with Normal data. Stat Med 23:1921-1986, https://eprints.whiterose.ac.uk/145474/ [record read today; its CV section not read].

**Not verified.** Julious's exact CV formula; that users will interpret the typical value as a median.

## Q2. Repeats at one go (technical replicates)

**Recommendation.**
(a) Average on the analysis scale: the arithmetic mean on the raw scale; the mean of the logs (the geometric mean) when Q1 gives logs, as F57 says. Ct and pH are already logs: plain mean.
(b) Simulate failures in the made-up data, so the "enough readings" rule visibly works: each reading fails independently with a stated default of 5%, and a subject below r_minread is marked missing with that reason. Apply the same rate in power. This shows the rule's cost honestly: with 3 readings and 5% failure, "at least two" loses about 0.7% of subjects (3p^2(1-p) + p^3), but "all" loses about 14% (1 - 0.95^3), which matters for power. The 5% is a default, not from literature; say so on screen.
(c) Default technical share: 20% of the variance of a single reading (so readings at one go correlate 0.8), stated as a default. Treat the user's SD as the spread of single readings. Then the SD of a subject's average of k readings is SD x sqrt(0.8 + 0.2 / k) (k = 3: 0.93 x SD), and power uses that, with k reduced by simulated failures. Show the share as an assumption in the power sentence ("assuming repeat readings of one {subject} vary a fifth as much as {subjects} do"). I found no general published share; it varies by assay.
(d) Equal numbers of repeats: averaging then the usual test gives the same test as the mixed model with a random subject term (identical F and degrees of freedom in a balanced nested design). Murtaugh (2007) shows the nested ANOVA and the analysis of means rest on identical assumptions; Bolker (2015) states the exact equivalence for balanced data. Unequal (after failures): averaging stays valid (subject means are independent; Welch tolerates their slightly unequal variances), and is slightly less efficient than the mixed model, which weights by precision but needs approximate degrees of freedom. The loss is small when the technical share is small and every kept subject has at least 2 readings. Keep averaging as primary (consistent with policy 5.2), the mixed model as the sealed check.

| Option | Equal repeats | Unequal repeats | Verdict |
|---|---|---|---|
| Average, then usual test | Identical to mixed model | Valid, small loss | **Primary** |
| Mixed model, random subject | Identical | Slightly more efficient; approximate df | Sensitivity (5.2) |
| Treat readings as subjects | Pseudo-replication, false alarms | Same | Never |

**Evidence.** Murtaugh PA (2007) Simplicity and complexity in ecological data analysis. Ecology 88:56-62, https://www.zoology.ubc.ca/~bio501/R/readings/murtaugh%202007%20ecology%20-%20simplicity%20and%20complexity%20in%20data%20analysis.pdf [read today: "the assumptions behind the two analyses are identical"; notes complications with unequal sizes]. Bolker BM (2015) excerpt, https://ms.mcmaster.ca/~bolker/misc/random_effects.htm [search snippet read today]. Lazic SE (2010) The problem of pseudoreplication in neuroscientific studies. BMC Neurosci 11:5 [memory].

**Not verified.** A literature value for the technical share or failure rate.

## Q3. How fast it changes

**Recommendation.**
(a) Yes: one OLS slope per subject, then Welch on the slopes, is the summary-measures method (Matthews and others 1990; Senn, Stevens and Chaturvedi 2000) and is already policy 5.2. With complete data at common times it gives the same estimate of the mean slope difference as a random-slopes mixed model (every subject's slope has equal precision, so the weights are equal) [memory: standard result, for example Fitzmaurice, Laird and Ware 2011]. With missed readings the mixed model weights better and is valid under missing at random: keep it as the sealed check, as 5.2 says. Area under the curve answers "average level", not "how fast"; use it only for "up and back down" (F55). For "the difference at the last reading" use ANCOVA on the last reading with the first as covariate (Frison and Pocock 1992 [memory]).
(b) Yes. On the log scale the slope of ln(value) on time is the growth rate; report the ratio of growth per {time unit} as a percentage ("grew 4% a day slower"). Hather and others (2014) fitted exponential growth per animal and found the rate-based comparison reached the same power with fewer animals than the end-of-study ratio.
(c) Yes: slope per subject, mean slope per holder, holders weighted equally, holder as the unit (5.2).
(d) Assume the groups start equal (randomised) and diverge steadily: smallest rate difference = smallest difference / T, where T is the time from the first to the last reading (not always o_length). On logs: ln R / T. State this assumption in the power sentence.
(e) Generator: y_ij = b0 + u0_i + (b1 + group effect + u1_i) t_j + e_ij, on the analysis scale, u0 and u1 uncorrelated. Defaults, as shares of the stated variance at the last reading: intercept 50%, slope (u1 x T) 25%, residual 25%. Note for the record: the intercept share does not affect the slope test at all; power depends on var(u1) + var(e) / sum (t_j - t mean)^2, so only the slope-to-residual split matters, and it should be shown as the assumption.
(f) Times: evenly spaced from 0 to o_length: every day gives a reading each day, every week each week. "Start and end" gives two readings: a slope is then the change, so route to ANCOVA instead. "Once at the end": do not ask q_course. "Logged by a machine": summarise to one value per day first, then slopes on the daily values. "At set times" and "not decided": a default of 5 evenly spaced readings including start and end, stated.

| Option for a rate | Evidence | Verdict |
|---|---|---|
| OLS slope per subject, Welch | Matthews 1990; Senn 2000 | **Primary** |
| Random-slopes mixed model | Better with missing readings | Sealed check (5.2) |
| Area under the curve | Answers level, not rate | Only for up and back down |

**Evidence.** Matthews JNS, Altman DG, Campbell MJ, Royston P (1990) Analysis of serial measurements in medical research. BMJ 300:230-235, https://pmc.ncbi.nlm.nih.gov/articles/PMC1662068 [record and abstract read today]. Senn S, Stevens L, Chaturvedi N (2000) Stat Med 19:861-877, https://doi.org/10.1002/(SICI)1097-0258(20000330)19:6%3C861::AID-SIM407%3E3.0.CO;2-F [abstract read today]. Hather G and others (2014) Cancer Inform 13(Suppl 4):65-72, https://pmc.ncbi.nlm.nih.gov/articles/PMC4264612 [abstract summary read today].

**Not verified.** The equal-weights equivalence in a text today; all variance-share defaults (no published general values found).

## Q4. Crossover

**Recommendation.**
(a) Yes. Hills and Armitage (1979): within each order group take each subject's difference between periods; the treatment effect is half the difference between the two groups' mean differences, tested by a two-sample t test (df n - 2). With complete pairs this is identical to OLS y ~ subject + period + treatment. Counts or scores: the Wilcoxon-Mann-Whitney test on the same period differences between order groups (Koch 1972). Yes or no: the Mainland-Gart test, Fisher's exact test on the subjects who differ, by order group. Prescott (1981) uses all subjects and was more powerful in simulation, but is asymptotic; for small lab studies I prefer Mainland-Gart with the exact test, Prescott as an option later. On logs, take differences of logs.
(b) Do not test carry-over. Grizzle's two-stage procedure inflates the false-alarm rate even with no carry-over (Freeman 1989), and Senn (2022) restates that it should not be used; the carry-over test also has low power. The defence is design: ask before sealing "After the first condition, is there a gap long enough for its effect to wear off before the second?" (Yes · No · Not sure). On No or Not sure, warn that a crossover cannot give a fair answer and suggest separate groups. Show in the report: "This assumes the first condition had worn off before the second; the data cannot check this."
(c) Unequal order groups: Hills-Armitage handles them (1/n1 + 1/n2), and the estimate stays free of the period effect. The paired test ignoring order is then biased by the period effect times the imbalance, which is the main reason to fit period. "We would rather choose ourselves": the analysis is the same, but order is no longer randomised, so order may follow subject traits; the report says so. If all subjects have the same order, treatment and period cannot be separated: the tester should refuse that design.
(d) Almost nothing. With equal order groups the point estimate equals the paired mean difference exactly; the cost is one degree of freedom, and the variance is estimated within order groups, which removes any period effect from the error. Senn recommends always fitting period [memory, Senn 2002 chapter 3].

| Option | Verdict |
|---|---|
| Paired t ignoring order (today) | Replace |
| Hills-Armitage (period differences, two-sample t) | **Primary, numbers** |
| WMW on period differences (Koch 1972) | **Counts and scores** |
| Mainland-Gart, Fisher exact | **Yes or no** |
| Grizzle two-stage carry-over test | Never |

**Evidence.** Hills M, Armitage P (1979) Br J Clin Pharmacol 8:7-20, https://doi.org/10.1111/j.1365-2125.1979.tb05903.x [record read today; method from memory and from a Lancaster course handout read today, https://www.lancaster.ac.uk/~prendivs/accessible/math463/Math463563%20-%20handout.tex/S5.html, which says "do not test for carry-over!"]. Koch GG (1972) Biometrics 28:577-584, https://doi.org/10.2307/2556170 [record read today]. Prescott RJ (1981) Appl Stat 30:9-15, https://doi.org/10.2307/2346652 [abstract read today]. Freeman P (1989) Stat Med 8:1421-1432, https://doi.org/10.1002/sim.4780081202 [abstract read today]. Senn S (2022) Viewpoint: do not resurrect the two-stage procedure. Pharm Stat 21:808-814, https://researchportal.lih.lu/en/publications/viewpoint-do-not-resurrect-the-two-stage-procedure/ [abstract read today]. Senn S (2002) Cross-over Trials in Clinical Research, 2nd edn, Wiley [memory].

**Not verified.** Full texts of Hills-Armitage, Koch and Senn 2002 (not opened); the exact-test form of Prescott.

## What would make this better
Check Julious 2004 section 6 and Senn 2002 chapter 3 in full; a pilot of the generator defaults (technical share, slope share) against a few real lab datasets would replace stated defaults with evidence.

## Round 2 (answers to the three differences)

**(1) Carry-over.** NOW, with no question: print the caution only, never refuse. The tester cannot know whether the effect wears off, so refusing would block every crossover, the right ones included. For the proposed question, I move partly towards reviewer A: on "No", refuse the crossover and offer separate groups, because a lasting effect biases the answer and the data cannot detect it (Freeman 1989; Senn 2022: design is the only defence). On "Not sure", keep the crossover, print the caution and offer separate groups as the alternative: "not sure" is most users' honest state, and refusing would turn ignorance into a block.

**(2) Default from the unit?** No: always ask G19, plus the follow-up only after "No". The unit does not decide the scale. A mass can be a weight gain (zero or negative), a length can be a change, and a time can be a difference. Policy 9.2, fault 5, says the scale comes "from the measure kind ... not from the unit". Skipping the question is right only once a library entry has a validated scale field, and the packs have none today.

**(3) The confirming "Right?"** Drop it. The two questions already settle the scale, so a third screen adds a routine click that P13 says stops being read. Instead, print "Tally gives the change as a percentage (for example 10% heavier)" in the plan summary, where the user can still change the scale before the seal.
