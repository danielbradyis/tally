# Stage 6 proposal: `icluster` (line x treatment, daily checks, shared vials)

Proposal, statistics manager 5 worker, 19 November 2026. Branch `claude/tally-engine-results-icluster`. Status: built and
tested against R; not routed (the Tally manager decides the route).

## Problem
The fly pack routes "shared vials + checks once a day or less + the line question" to `coxinteraction` with the vial as
cluster. That treats each death as exact at the check it was found, ignoring interval censoring. The interval engine
(`survival/interval.mjs`) has no clustering; the frailty engine has no intervals.

## Model (behaviour tier: one independent subagent checked it, PASS with two changes, both adopted or recorded)
- Proportional hazards with a baseline hazard constant in K bins; fitted to Bernoulli rows: per fly, y = 0 for its time
  seen alive in each bin and y = 1 for its death interval (lastAlive, foundDead], cloglog link, offset log(length).
  The Bernoulli likelihood equals the exact interval-censored likelihood (Holford 1980; Laird and Olivier 1981;
  Kalbfleisch and Prentice 2002, 4.6). Censoring at any check is exact.
- Bins: K <= 10 and K <= G - 8 (so G - p >= 5), at least 1; edges at check times at quantiles of the found-dead times,
  never strictly inside a death interval; a bin with no time seen alive is merged with a neighbour.
- GEE (`../gee`), independence working correlation (risk-set rows depend on earlier outcomes; Pepe and Anderson 1994),
  dispersion fixed at 1, vial as cluster, Mancl-DeRouen, t on G - p (decided few-cluster rule). exp(b3) is a
  population-averaged ratio of hazard ratios.
- Reported: interaction (main test), treatment HR within each line (Holm), line HR at each treatment (information).
- Sensitivity fixed in advance: Weibull AFT on the intervals, vial-robust sandwich V M V from exact scores, SE x
  sqrt(G/(G-1)), t on G - 1; ratio exp(-b3/sigma).
- Refused: fewer than 5 vials, a cell in fewer than 2 vials (leverage 1), a cell with no deaths. A vial spanning cells
  is allowed and noted (`checks: clusters_span_cells`).

## Checks against R (`results/test/make_refs_icluster.R`, refs-icluster.json, 1e-6 relative)
Three seeded fly-style cases (daily checks 20 vials, K = 10; checks every 1 or 2 days 12 vials, K = 4; 8 vials, K = 1):
edges and rows rebuilt in R; every found-dead fly has its death row; coefficients against a direct maximisation of the
flies' interval-censored likelihood in R (optim + numDeriv Newton, no rows: the independent check of the rows), and against glm (Fisher-scoring polish) and geepack::geese; MD covariance by base R
from Mancl and DeRouen 2001 (its plain sandwich equals geese san.se); interaction, simple effects and line ratios;
Weibull coefficients, scale and log-likelihood against survreg, robust covariance against V M V from numDeriv scores.

## Notes
- Science review round 1 FAILED: a death whose last-alive time sat on a bin edge lost its row (20% of deaths in the
  daily case), and the R rows copied the code. Fixed; the direct likelihood check above now guards it.
- survreg's `cluster` covariance is not used as the reference: its dfbeta residuals are not the exact score for
  interval-censored rows (differences up to 0.013 in a covariance entry here; the exact score from numerical derivatives
  matches the engine to 1e-6). Stored as `survregRobustCov` for information.
- The checker preferred t on G - 4 (bin intercepts are within-vial). Kept G - p, the decided rule and the safer one;
  the cost is wider intervals when G is small (G = 16, K = 8: df 5, t 2.57, against df 12, t 2.18). K is capped so
  df >= 5 where G allows.
- Call: `A.icluster({ lastAlive, foundDead, treatment, within, cluster }, { treatmentLevels, withinLevels })`.
