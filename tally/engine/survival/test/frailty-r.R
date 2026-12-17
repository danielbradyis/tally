# R references for the shared gamma frailty engine (frailty.mjs), read by frailty-r.test.mjs.
# Run from tally/engine/survival:  Rscript test/frailty-r.R
# R 4.3.3, survival 3.5.8 (Ubuntu archive: apt-get install r-base-core r-cran-survival).
# Writes test/frailty-r.json: two simulated data sets made here from fixed seeds (our own data, stored
# with R's output numbers). The first mimics the shape of R survival's kidney table (38 patients with
# two recurrence times each), which is not used: it has no licence on the allowed list (AGENTS.md rule 3).
library(survival)
num <- function(x) if (length(x) == 1) sprintf("%.17g", x) else paste0("[", paste(sprintf("%.17g", x), collapse = ","), "]")
obj <- function(l) paste0("{", paste(sprintf("\"%s\":%s", names(l), unlist(l)), collapse = ","), "}")

fits <- function(d, form) {
  out <- list()
  for (t in c("efron", "breslow")) {
    cox <- coxph(form, data = d, ties = t)
    fr <- function(sparse, eps) {
      f <- update(cox, as.formula(sprintf(". ~ . + frailty(cl, distribution = 'gamma', sparse = %s, eps = %g)", sparse, eps)),
                  control = coxph.control(eps = 1e-12, toler.chol = 1e-15, iter.max = 100, outer.max = 100))
      h <- f$history[[1]]; p <- length(coef(cox))   # the frailty terms follow the coefficients in var
      lr <- 2 * diff(f$loglik)
      list(theta = num(h$theta), coefficients = num(unname(coef(f))),
           se = num(sqrt(diag(f$var))[1:p]), se2 = num(sqrt(diag(f$var2))[1:p]),
           frailty = num(f$frail), logLikIntegrated = num(h$c.loglik),
           logLikPartial = num(f$loglik[2]), penalty = num(f$penalty[2]), logLikNull = num(f$loglik[1]),
           lrStatistic = num(lr), lrDf = num(sum(f$df)), lrP = num(pchisq(lr, sum(f$df), lower.tail = FALSE)),
           iter = num(f$iter))
    }
    tight <- fr("TRUE", 1e-10)       # sparse se (R's default for more than 5 clusters), tight theta
    full <- fr("FALSE", 1e-10)       # full-information se
    dflt <- fr("TRUE", 1e-5)         # R's default theta tolerance, as a user would see it
    out[[t]] <- obj(c(tight, list(seFull = full$se, se2Full = full$se2, thetaDefault = dflt$theta,
                    logLikIntegratedDefault = dflt$logLikIntegrated, logLikCox = num(cox$loglik[2]),
                    coefficientsCox = num(unname(coef(cox))))))
  }
  obj(out)
}

# kidney-shaped: 38 clusters of 2 (patients, two recurrence times each), gamma frailty variance 1,
# patient-level age (whole years) and sexmale (about 30 % male), exponential times, uniform censoring
# (49 events of 76), times rounded up to even days (ties: 9 tied event times)
set.seed(20261120)
G <- 38; m <- 2; n <- G * m
cl <- rep(1:G, each = m); u <- rgamma(G, shape = 1, scale = 1)[cl]
age <- rep(sample(10:69, G, replace = TRUE), each = m); sexmale <- rep(rbinom(G, 1, 0.3), each = m)
tt <- -log(runif(n)) / (0.004 * u * exp(0.01 * age + 1.5 * sexmale))
cens <- runif(n, 0, 450)
time <- pmax(1, ceiling(pmin(tt, cens) / 2) * 2); status <- as.integer(tt <= cens)
k <- data.frame(time, status, age, sexmale, cl)
kj <- fits(k, Surv(time, status) ~ age + sexmale)
kdat <- obj(list(time = num(time), event = num(status), cluster = num(cl), age = num(age), sexmale = num(sexmale)))

# simulated: 40 clusters of 5, gamma frailty variance 0.5, one binary and one continuous covariate,
# times rounded to whole days (ties), uniform censoring
set.seed(20261119)
G <- 40; m <- 5; n <- G * m
cl <- rep(1:G, each = m); u <- rgamma(G, shape = 2, scale = 0.5)[cl]
trt <- rbinom(n, 1, 0.5); z <- round(rnorm(n), 3)
tt <- -log(runif(n)) / (0.05 * u * exp(0.7 * trt - 0.4 * z))
cens <- runif(n, 0, 40)
time <- pmax(1, ceiling(pmin(tt, cens))); status <- as.integer(tt <= cens)
s <- data.frame(time, status, trt, z, cl)
sj <- fits(s, Surv(time, status) ~ trt + z)
sdat <- obj(list(time = num(time), event = num(status), cluster = num(cl), trt = num(trt), z = num(z)))

writeLines(paste0("{\"source\":", sprintf("\"%s, survival %s, test/frailty-r.R\"", R.version.string, packageVersion("survival")),
                  ",\"kidlike\":{\"data\":", kdat, ",\"fits\":", kj, "}", ",\"sim\":{\"data\":", sdat, ",\"fits\":", sj, "}}"), "test/frailty-r.json")
