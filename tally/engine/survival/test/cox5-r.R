# R references for part Cox-5 of survival.mjs (NOTES-COX-2.md "Part Cox-5"), read by cox5-r.test.mjs.
# Run from tally/engine/survival:  Rscript test/cox5-r.R
# R 4.3.3, survival 3.5.8, jsonlite (Ubuntu archive r-base-core, r-cran-survival, r-cran-jsonlite).
# Only R's output numbers are stored; no R code is copied. Data simulated here from fixed seeds.
suppressMessages({ library(survival); library(jsonlite) })
out <- list(versions = list(R = R.version.string, survival = as.character(packageVersion("survival"))))
ctrl <- coxph.control(eps = 1e-12, toler.chol = 1e-15, iter.max = 100)

# ---- a: right-censored, tied integer times, three strata, continuous and 0/1 columns
set.seed(20261205)
n <- 90
a <- data.frame(x1 = round(rnorm(n), 3), x2 = rbinom(n, 1, 0.4), st = rep(1:3, length.out = n))
a$time <- pmax(1, round(rexp(n, exp(0.5 * a$x1 - 0.7 * a$x2)) * 6))
a$event <- rbinom(n, 1, 0.7)
# ---- b: (start, stop] rows, recurrent events (some subjects die twice), robust by subject
set.seed(31)
m <- 40
s <- data.frame(id = 1:m, x = round(rnorm(m), 2), z = rbinom(m, 1, 0.5))
s$t1 <- pmax(1, round(rexp(m, exp(0.4 * s$x)) * 5)); s$e1 <- rbinom(m, 1, 0.6)
s$t2 <- s$t1 + pmax(1, round(rexp(m, exp(0.4 * s$x)) * 5)); s$e2 <- rbinom(m, 1, 0.6)
two <- (1:m) %% 3 != 0
b <- rbind(data.frame(id = s$id, start = 0, stop = s$t1, event = ifelse(two, s$e1, s$e1), x = s$x, z = s$z),
           data.frame(id = s$id[two], start = s$t1[two], stop = s$t2[two], event = s$e2[two], x = s$x[two], z = s$z[two]))
b <- b[order(b$id, b$start), ]

curve <- function(sf) list(time = sf$time, cumhaz = c(sf$cumhaz), surv = c(sf$surv), se = c(sf$std.err),
  lower = c(sf$lower), upper = c(sf$upper), strata = if (is.null(sf$strata)) NULL else rep(seq_along(sf$strata), sf$strata))
bh <- function(h) list(time = h$time, hazard = h$hazard, strata = if (is.null(h$strata)) NULL else as.integer(h$strata))

fitA <- function(ties) coxph(Surv(time, event) ~ x1 + x2 + strata(st), data = a, ties = ties, control = ctrl)
prof <- data.frame(x1 = 0.4, x2 = 1)
outA <- function(f) {
  r <- list(coef = unname(coef(f)), means = unname(f$means),
            basehaz0 = bh(basehaz(f, centered = FALSE)), basehaz1 = bh(basehaz(f, centered = TRUE)),
            mart = unname(residuals(f, "martingale")), dev = unname(residuals(f, "deviance")),
            scoreres = unname(residuals(f, "score")), dfbeta = unname(residuals(f, "dfbeta")),
            concordance = unname(concordance(f)$concordance), concordance_se = sqrt(unname(concordance(f)$var)))
  for (ct in c("log", "log-log", "plain")) for (lv in c(0.95, 0.9)) {
    key <- paste0(gsub("-", "", ct), "_", lv * 100)
    r$curve[[key]] <- lapply(1:3, function(st) { nd <- prof; nd$st <- st; curve(survfit(f, newdata = nd, conf.type = ct, conf.int = lv)) })
  }
  r
}
out$a <- list(data = a, profile = prof, efron = outA(fitA("efron")), breslow = outA(fitA("breslow")))

fitB <- function(ties) coxph(Surv(start, stop, event) ~ x + z, data = b, ties = ties, cluster = id, control = ctrl)
profB <- data.frame(x = -0.3, z = 1)
outB <- function(f) {
  r <- list(coef = unname(coef(f)), robust_var = unname(f$var), naive_var = unname(f$naive.var),
            basehaz0 = bh(basehaz(f, centered = FALSE)),
            mart_c = unname(residuals(f, "martingale", collapse = b$id)), dev_c = unname(residuals(f, "deviance", collapse = b$id)),
            score_c = unname(residuals(f, "score", collapse = b$id)), dfbeta_c = unname(residuals(f, "dfbeta", collapse = b$id)),
            dfbetas_c = unname(residuals(f, "dfbetas", collapse = b$id)),
            concordance = unname(concordance(f)$concordance), concordance_se = sqrt(unname(concordance(f)$var)))
  for (ct in c("log", "log-log")) r$curve[[gsub("-", "", ct)]] <- curve(survfit(f, newdata = profB, conf.type = ct))
  r
}
out$b <- list(data = b, profile = profB, efron = outB(fitB("efron")), breslow = outB(fitB("breslow")))
# ---- c: case weights, an offset, string strata whose first-appearance order is not sorted, and in
# each stratum a censored time before the first death (S = 1 there: log(-log) limits are NA)
set.seed(4417)
k <- 60
cc <- data.frame(x = round(rnorm(k), 2), b = rbinom(k, 1, 0.5), st = rep(c("zz", "b", "a"), length.out = k),
                 w = sample(c(0.5, 1, 2.5), k, replace = TRUE), o = round(runif(k, -0.4, 0.8), 2))
cc$time <- pmax(2, round(rexp(k, exp(0.5 * cc$x + cc$o)) * 8)); cc$event <- rbinom(k, 1, 0.75)
cc$time[1:3] <- 1; cc$event[1:3] <- 0
fitC <- function(ties) coxph(Surv(time, event) ~ x + b + offset(o) + strata(st), data = cc, weights = w, ties = ties, robust = FALSE, control = ctrl)
profC <- data.frame(x = 0.3, b = 1, o = 0.1)
outC <- function(f) list(coef = unname(coef(f)), means = unname(f$means),
  basehaz0 = bh(basehaz(f, centered = FALSE)), basehaz1 = bh(basehaz(f, centered = TRUE)),
  curve = lapply(sort(unique(cc$st)), function(s) { nd <- profC; nd$st <- s; curve(survfit(f, newdata = nd, conf.type = "log-log")) }))
out$c <- list(data = cc, profile = profC, efron = outC(fitC("efron")), breslow = outC(fitC("breslow")))
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, na = "null"), "test/cox5-r.json")
