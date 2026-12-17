# Reference values for Gray's test with weight power rho other than 0 (cif.mjs `gray`, `cuminc`; worker
# claude/tally-engine-cif-4). Run: R_LIBS=/tmp/Rlib Rscript gray2-r.R (from this folder; writes gray2-r.json).
# R cmprsk 2.2.12 (GPL) is run as a reference only: its numbers are stored, none of its code is copied.
# Data are synthetic, from the fixed seed below.
suppressMessages({ library(cmprsk); library(jsonlite) })
set.seed(20261124)
fmt <- function(x) signif(x, 15)
sim <- function(n, K, ncause = 2, round_to = 0, cens = 0.25, shift = 0.4) {
  g <- sample(letters[1:K], n, TRUE)
  rate <- 1 + shift * (match(g, letters) - 1)
  t <- rexp(n, rate) * 10
  if (round_to > 0) t <- ceiling(t / round_to) * round_to else t <- round(t, 6)
  s <- sample(1:ncause, n, TRUE, prob = c(0.5, rep(0.5 / (ncause - 1), ncause - 1)))
  s[runif(n) < cens] <- 0
  list(time = t, status = s, group = g)
}
RHOS <- c(-1, -0.5, 0.5, 1, 2, 3)
one <- function(name, d, strata = NULL, note = "") {
  st <- if (is.null(strata)) rep(1, length(d$time)) else strata
  causes <- sort(unique(d$status[d$status != 0]))
  tests <- list()
  for (rho in RHOS) {
    ci <- cuminc(d$time, d$status, d$group, st, rho = rho, cencode = 0)
    for (cs in causes) {
      row <- ci$Tests[as.character(cs), ]
      tests[[length(tests) + 1]] <- list(rho = rho, cause = cs, stat = fmt(row[["stat"]]), p = fmt(row[["pv"]]), df = row[["df"]])
    }
  }
  d$strata <- strata
  list(name = name, note = note, data = d, tests = tests)
}
cases <- list()
cases[[length(cases) + 1]] <- one("two-groups-continuous", sim(80, 2), note = "no ties")
cases[[length(cases) + 1]] <- one("three-groups-ties", sim(90, 3, round_to = 2), note = "times on a grid of 2")
cases[[length(cases) + 1]] <- one("four-groups-three-causes", sim(120, 4, ncause = 3, round_to = 1))
cases[[length(cases) + 1]] <- one("strata-3-groups", sim(100, 3, round_to = 1), strata = sample(c("u", "v"), 100, TRUE))
d <- sim(60, 2, cens = 0, round_to = 1)
cases[[length(cases) + 1]] <- one("no-censoring", d, note = "pooled cumulative incidence of cause 1 grows large")
d <- list(time = c(1, 2, 2, 3, 5, 1, 3, 4, 4, 6, 7, 8), status = c(1, 2, 1, 1, 2, 2, 1, 1, 2, 1, 2, 1), group = rep(c("a", "b"), c(5, 7)))
cases[[length(cases) + 1]] <- one("km-reaches-zero", d, note = "no censoring; group a exhausted at time 5")
d <- list(time = rep(c(2, 4, 6, 8), each = 6), status = rep(c(1, 2, 0, 1, 1, 2), 4), group = rep(c("a", "b"), 12))
cases[[length(cases) + 1]] <- one("ties-every-time", d)
out <- list(made_by = paste(R.version.string, "cmprsk", as.character(packageVersion("cmprsk")), "(numbers only)"),
            seed = 20261124, rhos = RHOS, cases = cases)
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null"), "gray2-r.json")
