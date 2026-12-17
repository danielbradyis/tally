# R references for the Cox fallback ladder (sv.coxLadder, sv.scoreTest; NOTES-COX-2.md "Firth fallback"),
# read by ladder-r.test.mjs. Run from tally/engine/survival:  Rscript test/ladder-r.R
# R 4.3.3, survival 3.5.8 (Ubuntu r-cran-survival), coxphf 1.13.4 (CRAN), jsonlite. Only R's output numbers are
# stored; no R code is copied (survival is LGPL, coxphf GPL: references only). Data simulated here from fixed seeds.
suppressMessages({ library(survival); library(coxphf); library(jsonlite) })
out <- list(versions = list(R = R.version.string, survival = as.character(packageVersion("survival")),
                            coxphf = as.character(packageVersion("coxphf"))))
# rung 3: the score test at beta = 0 (init = 0, no iterations), and the robust one with a cluster term
at0 <- coxph.control(iter.max = 0)
score0 <- function(f) list(statistic = unname(f$score), p = pchisq(unname(f$score), length(coef(f)), lower.tail = FALSE))
rscore0 <- function(f) list(statistic = unname(f$rscore), p = pchisq(unname(f$rscore), length(coef(f)), lower.tail = FALSE))
firth <- function(fo, d) {
  f <- coxphf(fo, data = d, pl = TRUE, maxit = 200, maxstep = 0.5, epsilon = 1e-12)
  list(coef = unname(f$coefficients), var = unname(diag(f$var)), lower = unname(f$ci.lower), upper = unname(f$ci.upper), p = unname(f$prob))
}

# ---- data: two groups, group 1 has no deaths (monotone likelihood); integer times with ties; x continuous
set.seed(20261119)
n <- 48
d <- data.frame(g = rep(0:1, each = n / 2), x = round(rnorm(n), 2), st = rep(1:3, length.out = n), cl = rep(1:8, each = 6),
                w = round(runif(n, 0.5, 2), 3), off = round(rnorm(n, 0, 0.3), 3))
d$time <- pmax(1, round(rexp(n, 0.2) * 3))
d$event <- ifelse(d$g == 1, 0L, rbinom(n, 1, 0.8))
d$tc <- d$time + round(runif(n), 4)            # the same data with no tied times
out$data <- d

out$firthTied <- firth(Surv(time, event) ~ g, d)        # rung 2 on tied times (planned Efron: ties change)
out$firthUntied <- firth(Surv(tc, event) ~ g, d)        # rung 2 on untied times
out$firth2 <- firth(Surv(time, event) ~ g + x, d)       # rung 2, two columns
for (ties in c("efron", "breslow")) {
  r <- list()
  r$strata <- score0(coxph(Surv(time, event) ~ g + strata(st), data = d, ties = ties, control = at0))
  r$weights <- score0(coxph(Surv(time, event) ~ g, data = d, weights = w, robust = FALSE, ties = ties, control = at0))
  r$offset <- score0(coxph(Surv(time, event) ~ g + offset(off), data = d, ties = ties, control = at0))
  r$strata2 <- score0(coxph(Surv(time, event) ~ g + x + strata(st), data = d, ties = ties, control = at0))
  r$cluster <- rscore0(coxph(Surv(time, event) ~ g, data = d, cluster = cl, ties = ties, control = at0))
  r$weightsCluster <- rscore0(coxph(Surv(time, event) ~ g + x, data = d, weights = w, cluster = cl, ties = ties, control = at0))
  r$plain <- score0(coxph(Surv(time, event) ~ g + x, data = d, ties = ties, control = at0))
  out[[ties]] <- r
}
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE), "test/ladder-r.json")
