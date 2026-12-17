# Published checks for the QC engine (18 November 2026, branch `claude/tally-engine-qc-3`)
Tests: `test/published.test.mjs` (4 tests, all pass; the two Athens slide tests were replaced by one synthetic-profile test on 19 November 2026, see below). Numbers only are copied; no text. Run: `node --test test/*.test.mjs`.

## Now checked against a published example
| Item | Source and place | Printed value | Engine |
|---|---|---|---|
| Howe k, two-sided | NIST/SEMATECH e-Handbook of Statistical Methods, 7.2.6.3 "Tolerance intervals for a normal distribution", "Example of calculation" (N 43, p 0.90, confidence 0.99; https://itl.nist.gov/div898/handbook/prc/section2/prc263.htm) | k2 = 2.217 (z 1.645, chi-square 23.650) | 2.2173159, matches |
| f1 and f2, n = 3 | Schmidt (bebac.at), "Bioequivalence, Dissolution & Biowaivers", Athens, 4-6 Nov 2019, Session 8, slide "Simple example": R 83, 85, 90; T 78, 83, 87 (https://bebac.at/lectures/Athens2019-1.pdf) | f1 3.9, f2 71.6 | matches |
| f1 and f2, 10 points | Same deck, slide "Different release characteristics": R 21 36 48 58 67 74 80 86 91 96; T 13 23 36 57 73 80 85 89 91 93 | f1 8.7, f2 55.3 | f1 8.7 on all 10 points; f2 55.3 on the first 8 points (`truncateAt85`), matches (the slide does not say it truncates; 8 points is inferred from its blank rows 9 and 10) |
| USP <905> AV | USP FAQ "<905> Uniformity of Dosage Units" (https://www.usp.org/frequently-asked-questions/uniformity-dosage-units, also usp.org/node/9616): 10 units, mean 105.9, SD 5.0 | AV 16.4, stage 2 needed | matches. **Unverified:** the FAQ page was reached only through a search snippet (direct fetch blocked, 403) and the reviewer could not read it; arithmetic 105.9 - 101.5 + 2.4 x 5.0 = 16.4 holds. Raw units not printed; test builds 10 values with that mean and SD |
| USP <905> rules and constants | USP-NF <905> Table 2, text as mirrored at https://drugfuture.com/Pharmacopoeia/USP35/data/v35300/usp35nf30s0_c905.html: k 2.4 and 2.0, L1 15.0, L2 25.0, M cases 1 and 2 with their printed AV formulas | formulas | matches |

## Still no independent published check
- **Proficiency z, z', zeta, En.**  (19 Nov: En and z boundaries now match ISO/IEC FDIS 17043:2023 B.4.1.3 wording; still no published numeric example.) The Eurachem leaflet "Understanding PT performance assessment" (1st ed., May 2024, https://eurachem.org/images/stories/leaflets/pt/pt_perf_assmnt/PT_Understand_Evaluation_V1_EN.pdf) gives definitions, the u(xpt) > 0.3 spt rule and the 2 and 3 bands, but no numbers. ISO 13528 worked examples are not open. Only vendor calculator pages with unverifiable inputs were found; not used.
- **Short-run chart limits.** No open Montgomery worked example found (SPC for Excel's z-MR page was blocked by the site). Limits 0 +/- 3 and the MR limits follow from d2(2), d3(2) only.
- **FDA 1997 dissolution guidance and EMA bioequivalence guideline (Appendix I):** state the f2 formula and conditions; neither prints a worked numeric example. Shah et al., Pharm Res 1998 (the usual numeric source) and Moore and Flanner 1996 are not open and were not read.
- **Howe k for other n:** one handbook point only; exact k (Natrella, Odeh and Owen tables) not found open.
- **USP <905> stage 2 (30 units):** no published raw data; only the stage-2 rules and k are checked.

## Disagreements and notes
1. No numeric disagreement with the engine.
2. The Athens slide computes f1 on all 10 points but f2 on 8. The FDA 1997 text limits both to one point after 85 %, so the engine's truncated f1 is 11.5, not 8.7. The slide is the less consistent of the two; recorded, not changed.
3. Eurachem 2024 writes |En| < 1 as satisfactory; the engine uses |En| <= 1 (ISO 13528 usage as cited in the engine header). The two differ only at exactly 1.
4. NIST's example is labelled with confidence 0.99 (chi-square lower 0.01 point); the engine's `confidence` option is that same 0.99. At 0.95 the engine gives 2.033.

## Part 4 additions (19 November 2026)
| Item | Source and place | Printed value | Engine |
|---|---|---|---|
| Gauge R&R, ANOVA without interaction | "Three Ways to Analyze a Gage R&R Study", SPC for Excel (BPI Consulting, 2015), data from AIAG MSA 4th ed.; Table 1 (data, 10 parts x 3 operators x 3 trials), Table 4 (ANOVA), Table 5 (% contribution). https://www.spcforexcel.com/Downloads/pdf/Three-Ways-to-Analyze-a-Gage-RR.pdf | SS 88.362, 3.167, 3.118, 94.647; MS 9.818, 1.584, 0.0400; F 245.614, 39.617; variances 0.0914, 0.0400, 0.0515, 1.086, 1.178; %Contr. 7.76, 3.39, 4.37, 92.24 | all matched in a development run (interaction p 0.974; the printed table is the pooled analysis, now `poolInformation`); input table not stored (data rule), no standing test |
| Western Electric rules, in-control ARL | Champ and Woodall 1987, Technometrics 29:393-399, as cited by the Wikipedia article "Western Electric rules" (secondary; the paper was not read) | 91.75 | 91.7508 (zero-state convention) |
| Gauge R&R, Average and Range | same paper, Table 2 and text (AIAG MSA 4th ed. data, Table 1) | Rbar 0.342; K1 0.5908, K2 0.5231, K3 0.3146; EV 0.202, AV 0.230, R&R 0.306, PV 1.105 (text) and 1.104 (Table 2), TV 1.146; %EV 17.61, %AV 20.04, %R&R 26.68, %PV 96.37 | all matched to the printed places in a development run (PV matches Table 2's 1.104; the text's 1.105 is the paper's rounding of Rp and K3) on 19 November 2026 (Rbar 0.34167, EV 0.20186, AV 0.22973, R&R 0.30582, PV 1.10446, TV 1.14601; ndc 5); input table not stored (data rule), no standing test. The AIAG K table is a standing test (`qc8.test.mjs`) |

## Data audit, 19 November 2026 (manager 3)
- The Athens 2019 slide profiles (bebac.at) are no longer stored: licence unclear. The f1/f2 rows above record a development-time match only; the standing test now uses seeded synthetic profiles against the FDA 1997 formulas (second implementation in the test, not a published check).
- The USP FAQ example is kept: only its two printed summary numbers (mean 105.9, SD 5.0) and printed AV 16.4 are used; the ten units are built synthetically in the test, so no published raw table is stored.
