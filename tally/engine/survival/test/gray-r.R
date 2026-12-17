# Reference values for Gray's test (tally/engine/survival/cif.mjs `gray`, results/survival2.mjs `competing`).
# Run: Rscript gray-r.R  (from this folder; writes gray-r.json). R cmprsk is GPL: it is run here as a
# reference only, its numbers are stored, none of its code is copied. cuminc(..., rho = 0) throughout
# (cuminc reports the statistic, P and df only; the scores are checked for summing to zero).
suppressMessages({ library(cmprsk); library(jsonlite) })
set.seed(20261119)
fmt <- function(x) signif(x, 15)

# Simulated data: K groups, two or three causes, censoring, times rounded to make ties.
sim <- function(n, K, ncause = 2, round_to = 1, cens = 0.25, shift = 0.3) {
  g <- sample(letters[1:K], n, TRUE)
  rate <- 1 + shift * (match(g, letters) - 1)
  t <- ceiling(rexp(n, rate) * 10 / round_to) * round_to
  s <- sample(1:ncause, n, TRUE, prob = c(0.5, rep(0.5 / (ncause - 1), ncause - 1)))
  s[runif(n) < cens] <- 0
  list(time = t, status = s, group = g)
}

one <- function(name, d, strata = NULL, note = "") {
  d$strata <- strata
  st <- if (is.null(strata)) rep(1, length(d$time)) else strata
  ci <- cuminc(d$time, d$status, d$group, st, cencode = 0)
  causes <- sort(unique(d$status[d$status != 0]))
  tests <- lapply(causes, function(cs) {
    row <- ci$Tests[as.character(cs), ]
    out <- list(cause = cs, stat = fmt(row[["stat"]]), p = fmt(row[["pv"]]), df = row[["df"]])
    out
  })
  c(list(name = name, note = note, data = d), list(tests = tests))
}

cases <- list()
# 1. heavy ties: times on a coarse grid, 3 groups
cases[[length(cases) + 1]] <- one("ties-3-groups", sim(60, 3, round_to = 5), note = "times on a grid of 5: many ties within and across groups")
# 2. three causes, 4 groups
cases[[length(cases) + 1]] <- one("four-groups-three-causes", sim(80, 4, ncause = 3))
# 3. five groups
cases[[length(cases) + 1]] <- one("five-groups", sim(100, 5))
# 4. a group with no events of cause 1 (other causes and censoring only)
d <- sim(45, 3); d$status[d$group == "c" & d$status == 1] <- 2
cases[[length(cases) + 1]] <- one("no-cause1-in-group-c", d, note = "group c has cause 2 and censoring only")
# 5. two groups, one without cause 1
d <- sim(30, 2); d$status[d$group == "b" & d$status == 1] <- 0
cases[[length(cases) + 1]] <- one("no-cause1-in-group-b-two-groups", d)
# 6. strata, 3 groups, 2 strata
d <- sim(70, 3)
cases[[length(cases) + 1]] <- one("strata-3-groups", d, strata = sample(c("u", "v"), 70, TRUE))
# 7. strata where one stratum holds only one group
d <- sim(50, 2); s <- ifelse(d$group == "a" & runif(50) < 0.4, "w", sample(c("u", "v"), 50, TRUE))
cases[[length(cases) + 1]] <- one("strata-one-group-only", d, strata = s, note = "stratum w holds group a only")
# 8. three strata, ties
cases[[length(cases) + 1]] <- one("strata-three-ties", sim(90, 3, round_to = 4), strata = sample(c("x", "y", "z"), 90, TRUE))
# 9. no censoring, a group's all-cause curve reaches 0 before the end
d <- list(time = c(1, 2, 2, 3, 5, 1, 3, 4, 4, 6, 7, 8), status = c(1, 2, 1, 1, 2, 2, 1, 1, 2, 1, 2, 1), group = rep(c("a", "b"), c(5, 7)))
cases[[length(cases) + 1]] <- one("km-reaches-zero", d, note = "no censoring; group a is exhausted at time 5")
# 10. singular: a group without cause-1 information (R prints stat -1)
d <- list(time = c(3, 4, 5, 1, 1), status = c(1, 2, 1, 0, 0), group = c("a", "a", "a", "b", "b"))
cases[[length(cases) + 1]] <- one("singular", d, note = "group b is censored before any event")
# 11. ties across groups at every time, two groups
d <- list(time = rep(c(2, 4, 6, 8), each = 6), status = rep(c(1, 2, 0, 1, 1, 2), 4), group = rep(c("a", "b"), 12))
cases[[length(cases) + 1]] <- one("ties-every-time", d)

out <- list(made_by = paste(R.version.string, "cmprsk", as.character(packageVersion("cmprsk")), "(numbers only)"),
            rho = 0, cases = cases)
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null"), "gray-r.json")
