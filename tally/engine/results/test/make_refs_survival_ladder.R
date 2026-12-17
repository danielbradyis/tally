# R references for the Cox fallback ladder as used by results/survival.mjs (test/survival-ladder.test.mjs).
# MIT, Copyright (c) 2026 Daniel Brady. R survival (LGPL) and coxphf (GPL): output numbers only, no code taken.
# Run from this folder:  Rscript make_refs_survival_ladder.R      -> refs-survival-ladder-r.json
suppressMessages({ library(survival); library(coxphf); library(jsonlite) })
at0 <- coxph.control(iter.max = 0)
score0 <- function(f) list(statistic = unname(f$score), p = pchisq(unname(f$score), length(coef(f)), lower.tail = FALSE))
rscore0 <- function(f) list(statistic = unname(f$rscore), p = pchisq(unname(f$rscore), length(coef(f)), lower.tail = FALSE))
firth <- function(fo, d, alpha = 0.05) {
  f <- coxphf(fo, data = d, pl = TRUE, alpha = alpha, maxit = 200, maxstep = 0.5, epsilon = 1e-12)
  list(coef = unname(f$coefficients), lower = unname(f$ci.lower), upper = unname(f$ci.upper), p = unname(f$prob))
}
out <- list(versions = list(R = R.version.string, survival = as.character(packageVersion("survival")),
                            coxphf = as.character(packageVersion("coxphf"))))
# three groups a, b, c; group c has no deaths (monotone likelihood); integer times with ties; 10 vials, 3 strata
set.seed(20261120)
n <- 60
d <- data.frame(group = rep(c("a", "b", "c"), each = n / 3), vial = rep(paste0("v", 1:10), each = 6), st = rep(1:3, length.out = n))
d$time <- pmax(1, round(rexp(n, ifelse(d$group == "a", 0.25, 0.15)) * 2))
d$event <- ifelse(d$group == "c", 0L, rbinom(n, 1, 0.85))
d$tc <- d$time + round(runif(n), 4)               # the same data with no tied times
d$gb <- as.integer(d$group == "b"); d$gc <- as.integer(d$group == "c")
out$data <- d[, c("group", "vial", "st", "time", "event", "tc")]
two <- d[d$group != "b", ]                        # a against c: one indicator
out$firthTied <- firth(Surv(time, event) ~ gc, two)
out$firthUntied <- firth(Surv(tc, event) ~ gc, two)
out$firth3 <- firth(Surv(time, event) ~ gb + gc, d, alpha = 0.025)     # 3 groups: Bonferroni level 0.975
out$logrankTwo <- unname(survdiff(Surv(time, event) ~ group, data = two)$chisq)
out$cluster <- rscore0(coxph(Surv(time, event) ~ gc, data = two, cluster = vial, ties = "efron", control = at0))
out$cluster3 <- rscore0(coxph(Surv(time, event) ~ gb + gc, data = d, cluster = vial, ties = "efron", control = at0))
out$strata <- score0(coxph(Surv(time, event) ~ gc + strata(st), data = two, ties = "efron", control = at0))
out$stratLogrank <- unname(survdiff(Surv(time, event) ~ group + strata(st), data = two)$chisq)
# interaction: treatment (s, t) by background (u, w); cell (w, t) has no deaths
set.seed(20261121)
m <- 64
e <- data.frame(tr = rep(c("s", "t"), times = m / 2), bg = rep(c("u", "w"), each = m / 2))
e$time <- pmax(1, round(rexp(m, 0.2) * 2))
e$event <- ifelse(e$tr == "t" & e$bg == "w", 0L, rbinom(m, 1, 0.8))
e$t <- as.integer(e$tr == "t"); e$w <- as.integer(e$bg == "w"); e$ix <- e$t * e$w
e$t1 <- e$t * (1 - e$w); e$t2 <- e$t * e$w
out$ixData <- e[, c("tr", "bg", "time", "event")]
out$ixFirth <- firth(Surv(time, event) ~ w + t + ix, e)
out$ixFirth2 <- firth(Surv(time, event) ~ w + t1 + t2, e)
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, pretty = FALSE), "refs-survival-ladder-r.json")
