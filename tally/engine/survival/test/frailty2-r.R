# R references for frailty.mjs part 2 (profile limits for theta, counting-process data, case weights,
# R's df and AIC, more than 200 clusters), read by frailty2-r.test.mjs.
# Run from tally/engine/survival:  Rscript test/frailty2-r.R
# R 4.3.3, survival 3.5.8 (Ubuntu archive: apt-get install r-base-core r-cran-survival). R is run as a
# reference only (LGPL): no code is copied. All data are simulated here from fixed seeds (our own data).
# Writes test/frailty2-r.json.
library(survival)
num <- function(x) if (length(x) == 1) sprintf("%.17g", x) else paste0("[", paste(sprintf("%.17g", x), collapse = ","), "]")
js <- function(v) if (is.list(v)) paste0("{", paste(sprintf("\"%s\":%s", names(v), sapply(v, js)), collapse = ","), "}") else if (is.character(v)) sprintf("\"%s\"", v) else num(v)
ctl <- coxph.control(eps = 1e-12, toler.chol = 1e-15, iter.max = 100, outer.max = 100)
ctlp <- coxph.control(eps = 1e-10, iter.max = 100)   # fixed-theta fits (the tighter toler.chol fails there at large theta)

# ---- data sets 1 and 2: the same simulated sets as test/frailty-r.R (same seeds and code) ----
set.seed(20261120)
G <- 38; m <- 2; n <- G * m
cl <- rep(1:G, each = m); u <- rgamma(G, shape = 1, scale = 1)[cl]
age <- rep(sample(10:69, G, replace = TRUE), each = m); sexmale <- rep(rbinom(G, 1, 0.3), each = m)
tt <- -log(runif(n)) / (0.004 * u * exp(0.01 * age + 1.5 * sexmale))
cens <- runif(n, 0, 450)
time <- pmax(1, ceiling(pmin(tt, cens) / 2) * 2); status <- as.integer(tt <= cens)
kid <- data.frame(time, status, age, sexmale, cl)
set.seed(20261119)
G <- 40; m <- 5; n <- G * m
cl <- rep(1:G, each = m); u <- rgamma(G, shape = 2, scale = 0.5)[cl]
trt <- rbinom(n, 1, 0.5); z <- round(rnorm(n), 3)
tt <- -log(runif(n)) / (0.05 * u * exp(0.7 * trt - 0.4 * z))
cens <- runif(n, 0, 40)
time <- pmax(1, ceiling(pmin(tt, cens))); status <- as.integer(tt <= cens)
sim <- data.frame(time, status, trt, z, cl)

# ---- profile-likelihood limits for theta, by brute force on R's fixed-theta fits ----
# IL(theta) = R's c.loglik of coxph(... + frailty(cl, theta = theta)); maximised with optimize on log
# theta; limits where IL = max - qchisq(level, 1) / 2 (uniroot); the lower limit is 0 when the Cox
# log partial likelihood (IL at theta = 0) is above that cut.
profile <- function(d, form, ties, level = 0.95) {
  il <- function(th) coxph(update(form, as.formula(sprintf(". ~ . + frailty(cl, theta = %.17g)", th))), data = d, ties = ties, control = ctlp)$history[[1]]$c.loglik
  cox <- coxph(form, data = d, ties = ties, control = ctl)$loglik[2]
  o <- optimize(function(s) -il(exp(s)), c(log(1e-3), log(10)), tol = 1e-10)
  top <- max(-o$objective, cox); cut <- top - qchisq(level, 1) / 2   # at the boundary the top is the Cox fit (theta = 0)
  g <- function(s) il(exp(s)) - cut
  up <- exp(uniroot(g, c(o$minimum, log(20)), tol = 1e-12)$root)
  lo <- if (cox >= cut) 0 else exp(uniroot(g, c(log(1e-6), o$minimum), tol = 1e-12)$root)
  list(ties = ties, level = level, theta = exp(o$minimum), logLikMax = top, logLikCox = cox, lower = lo, upper = up,
       ilAtLower = if (lo > 0) il(lo) else cox, ilAtUpper = il(up))
}

# ---- R's df, logLik and AIC for a frailty fit at the fitted theta ----
dfaic <- function(d, form, ties) {
  fr <- "frailty(cl, distribution = 'gamma', eps = 1e-10)"
  f <- coxph(update(form, as.formula(paste(". ~ . +", fr))), data = d, ties = ties, control = ctl)
  ll <- logLik(f)
  list(ties = ties, theta = f$history[[1]]$theta, df = unname(f$df), dfTotal = sum(f$df), logLik = as.numeric(ll),
       logLikDf = attr(ll, "df"), aic = AIC(f), lrStatistic = 2 * diff(f$loglik),
       lrP = pchisq(2 * diff(f$loglik), sum(f$df), lower.tail = FALSE))
}

fit1 <- function(d, form, ties, w = NULL) {
  d$w <- if (is.null(w)) 1 else w
  cox <- coxph(form, data = d, ties = ties, weights = w, robust = FALSE, control = ctl)
  f <- coxph(update(form, ~ . + frailty(cl, distribution = 'gamma', eps = 1e-10)), data = d, ties = ties,
             weights = w, robust = FALSE, control = ctl)
  p <- length(coef(cox)); h <- f$history[[1]]
  list(ties = ties, theta = h$theta, coefficients = unname(coef(f)), se = sqrt(diag(f$var))[1:p],
       se2 = sqrt(diag(f$var2))[1:p], frailty = f$frail, logLikIntegrated = h$c.loglik, logLikCox = cox$loglik[2],
       coefficientsCox = unname(coef(cox)), seCox = unname(sqrt(diag(cox$var))), df = unname(f$df), aic = AIC(f))
}

out <- list(source = sprintf("%s, survival %s, test/frailty2-r.R", R.version.string, packageVersion("survival")))
fk <- Surv(time, status) ~ age + sexmale; fs <- Surv(time, status) ~ trt + z
out$profile <- list(kidEfron = profile(kid, fk, "efron"), kidBreslow = profile(kid, fk, "breslow"),
                    simEfron = profile(sim, fs, "efron"), simBreslow = profile(sim, fs, "breslow"),
                    sim90 = profile(sim, fs, "efron", 0.90),
                    # boundary: the set's rows regrouped across clusters (row i in cluster i mod 40), no frailty left
                    simBoundary = profile(transform(sim, cl = (seq_len(nrow(sim)) - 1) %% 40), fs, "efron"))
out$dfaic <- list(kidEfron = dfaic(kid, fk, "efron"), kidBreslow = dfaic(kid, fk, "breslow"),
                  simEfron = dfaic(sim, fs, "efron"), simBreslow = dfaic(sim, fs, "breslow"))

# ---- counting-process data: left truncation and a time-varying covariate (start, stop] ----
# 30 clusters of 4 subjects, gamma frailty variance 0.8; entry time uniform(0, 5) (left truncation:
# a subject is kept only if alive at entry); covariate x0 fixed, xt switching from 0 to 1 at a
# subject's own time s ~ uniform(0, 20), which splits that subject into two rows.
set.seed(20261121)
G <- 30; m <- 4; rows <- list(); k <- 0
for (g in 1:G) {
  u <- rgamma(1, shape = 1 / 0.8, scale = 0.8)
  for (j in 1:m) {
    repeat {
      x0 <- round(rnorm(1), 2); s <- runif(1, 0, 20); entry <- runif(1, 0, 5); c <- runif(1, 10, 40)
      # piecewise hazard: 0.04 u exp(0.5 x0) before s, times exp(0.8) after
      h1 <- 0.04 * u * exp(0.5 * x0); h2 <- h1 * exp(0.8)
      e <- -log(runif(1)); t <- if (e <= h1 * s) e / h1 else s + (e - h1 * s) / h2
      if (t > entry) break
    }
    stop <- ceiling(min(t, c) * 2) / 2; ev <- as.integer(t <= c); st0 <- floor(entry * 2) / 2
    sw <- round(s, 1)
    if (sw > st0 && sw < stop) {
      rows[[k <- k + 1]] <- c(st0, sw, 0, x0, 0, g); rows[[k <- k + 1]] <- c(sw, stop, ev, x0, 1, g)
    } else rows[[k <- k + 1]] <- c(st0, stop, ev, x0, as.integer(sw <= st0), g)
  }
}
cp <- as.data.frame(do.call(rbind, rows)); names(cp) <- c("start", "stop", "status", "x0", "xt", "cl")
fc <- Surv(start, stop, status) ~ x0 + xt
out$counting <- list(data = as.list(cp), efron = fit1(cp, fc, "efron"), breslow = fit1(cp, fc, "breslow"))

# ---- case weights: the simulated set 2 with integer weights (1 to 3) and non-integer weights ----
set.seed(20261122)
wi <- sample(1:3, nrow(sim), replace = TRUE); wr <- round(runif(nrow(sim), 0.3, 2.5), 3)
# R's weighted frailty fits are stored for the record: they differ from R's own fit on the replicated
# rows (see NOTES-FRAILTY-2.md), so the engine is checked against the replicated-row fit (Breslow, where
# integer case weights and replicated rows give the same likelihood)
rep_sim <- sim[rep(seq_len(nrow(sim)), wi), ]
out$weights <- list(wInt = wi, wReal = wr, intEfron = fit1(sim, fs, "efron", wi), intBreslow = fit1(sim, fs, "breslow", wi),
                    realEfron = fit1(sim, fs, "efron", wr), realBreslow = fit1(sim, fs, "breslow", wr),
                    intBreslowReplicated = fit1(rep_sim, fs, "breslow"))

# ---- many clusters: 1,000 clusters of 3, gamma frailty variance 0.5, whole-day times ----
set.seed(20261123)
G <- 1000; m <- 3; n <- G * m
cl <- rep(1:G, each = m); u <- rgamma(G, shape = 2, scale = 0.5)[cl]
trt <- rbinom(n, 1, 0.5); z <- round(rnorm(n), 2)
tt <- -log(runif(n)) / (0.02 * u * exp(0.5 * trt - 0.3 * z)); cens <- runif(n, 0, 100)
time <- pmax(1, ceiling(pmin(tt, cens))); status <- as.integer(tt <= cens)
big <- data.frame(time, status, trt, z, cl)
t0 <- proc.time()[["elapsed"]]; bf <- fit1(big, fs, "efron"); rsec <- proc.time()[["elapsed"]] - t0
bf$frailty <- NULL
out$big <- c(list(data = list(time = time, status = status, trt = trt, z = z, cl = cl), rSeconds = rsec), list(efron = bf))

writeLines(js(out), "test/frailty2-r.json")
