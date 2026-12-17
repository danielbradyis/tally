# R references for frailty.mjs part 3 (exact sparse Newton solver up to 5,000 clusters; profile limits
# for theta at many clusters; theta = 0 by the boundary mixture), read by frailty3-r.test.mjs.
# Run from tally/engine/survival:  Rscript test/frailty3-r.R
# R 4.3.3, survival 3.5.8 (Ubuntu archive: apt-get install r-base-core). R is a reference only (LGPL):
# no code is copied. All data are simulated here from fixed seeds (our own data). Writes test/frailty3-r.json.
library(survival)
num <- function(x) if (length(x) == 1) sprintf("%.17g", x) else paste0("[", paste(sprintf("%.17g", x), collapse = ","), "]")
js <- function(v) if (is.list(v)) paste0("{", paste(sprintf("\"%s\":%s", names(v), sapply(v, js)), collapse = ","), "}") else if (is.character(v)) sprintf("\"%s\"", v) else num(v)
ctl <- coxph.control(eps = 1e-12, toler.chol = 1e-15, iter.max = 100, outer.max = 100)
ctlp <- coxph.control(eps = 1e-12, iter.max = 200)   # fixed-theta fits

sim <- function(seed, G, m, shape) {
  set.seed(seed)
  n <- G * m; cl <- rep(1:G, each = m); u <- rgamma(G, shape = shape, scale = 1 / shape)[cl]
  trt <- rbinom(n, 1, 0.5); z <- round(rnorm(n), 2)
  tt <- -log(runif(n)) / (0.02 * u * exp(0.5 * trt - 0.3 * z)); cens <- runif(n, 0, 100)
  data.frame(time = pmax(1, ceiling(pmin(tt, cens))), status = as.integer(tt <= cens), trt, z, cl)
}
fs <- Surv(time, status) ~ trt + z

# IL(theta) = R's c.loglik of a fixed-theta fit; maximised with optimize on log theta; limits where
# IL = max - qchisq(level, 1) / 2 (uniroot); lower 0 when the Cox loglik is above that cut. `atTheta`: R's
# fixed-theta fit at the maximum (coefficients, R's default sparse se and se2), since R's own outer
# search (`efron` below) stops short of the maximum at many clusters.
profile <- function(d, ties, level = 0.95, range = c(log(1e-3), log(10))) {
  il <- function(th) coxph(update(fs, as.formula(sprintf(". ~ . + frailty(cl, theta = %.17g)", th))), data = d, ties = ties, control = ctlp)$history[[1]]$c.loglik
  cox <- coxph(fs, data = d, ties = ties, control = ctl)$loglik[2]
  o <- optimize(function(s) -il(exp(s)), range, tol = 1e-10)
  top <- -o$objective; cut <- top - qchisq(level, 1) / 2
  g <- function(s) il(exp(s)) - cut
  up <- exp(uniroot(g, c(o$minimum, log(50)), tol = 1e-13)$root)
  lo <- if (cox >= cut) 0 else exp(uniroot(g, c(log(1e-7), o$minimum), tol = 1e-13)$root)
  fx <- coxph(update(fs, as.formula(sprintf(". ~ . + frailty(cl, theta = %.17g)", exp(o$minimum)))), data = d, ties = ties, control = ctlp)
  list(theta = exp(o$minimum), ilMax = top, logLikCox = cox, lower = lo, upper = up, level = level, stat0 = 2 * (top - cox),
       atTheta = list(coefficients = unname(coef(fx)), se = sqrt(diag(fx$var))[1:2], se2 = sqrt(diag(fx$var2))[1:2]))
}
fitR <- function(d, ties) {
  t0 <- proc.time()[["elapsed"]]
  f <- coxph(update(fs, . ~ . + frailty(cl, distribution = "gamma")), data = d, ties = ties, control = ctl)
  sec <- proc.time()[["elapsed"]] - t0
  p <- 2; h <- f$history[[1]]
  list(theta = h$theta, coefficients = unname(coef(f)), logLikIntegrated = h$c.loglik, se = sqrt(diag(f$var))[1:p], se2 = sqrt(diag(f$var2))[1:p], rSeconds = sec)
}
data <- function(d) list(time = d$time, status = d$status, trt = d$trt, z = d$z, cl = d$cl)

out <- list(source = "R 4.3.3, survival 3.5.8; Rscript test/frailty3-r.R")
d2 <- sim(20261201, 2000, 3, 2)          # 2,000 clusters of 3, frailty variance 0.5
out$g2000 <- list(data = data(d2), efron = fitR(d2, "efron"), profileEfron = profile(d2, "efron"),
                  profileBreslow90 = profile(d2, "breslow", 0.90))
d5 <- sim(20261202, 5000, 2, 4)          # 5,000 clusters of 2, frailty variance 0.25
out$g5000 <- list(data = data(d5), efron = fitR(d5, "efron"), profileEfron = profile(d5, "efron"))

# a small set whose statistic for theta = 0 lies between the mixture cut (2.706) and chi2_1(0.95)
# (3.841): first seed from 20261300 with that property (30 clusters of 4, frailty variance 0.15)
for (seed in 20261300:20261700) {
  ds <- sim(seed, 30, 4, 1 / 0.15)
  pr <- tryCatch(profile(ds, "efron", range = c(log(1e-6), log(5))), error = function(e) NULL)
  if (!is.null(pr) && pr$stat0 > 2.75 && pr$stat0 < 3.8) break
}
out$mixture <- list(seed = seed, data = data(ds), profileEfron = pr)
writeLines(js(out), "test/frailty3-r.json")
