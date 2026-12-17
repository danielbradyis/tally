# Reference values for nls Fieller ratio limits, shared-parameter fits, the residual bootstrap and the
# fit diagnostics (row 10.23). Run: Rscript make-more-refs.R (needs jsonlite, numDeriv; base R nls).
# Every value is computed here in R with base nls and code written for this script from the
# published formulas (Fieller 1954; Hougaard 1985 as in Ratkowsky 1990 eq. 2.4; extra-sum-of-squares F test).
# Data are simulated (seeds below) or taken from refs-edratio.json (itself simulated).
suppressMessages({ library(jsonlite); library(numDeriv) })
here <- dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)))
ctl <- nls.control(tol = 1e-7, minFactor = 1e-12, maxiter = 1000, scaleOffset = 1)
er <- fromJSON(file.path(here, "refs-edratio.json"))$cases[["G3.edratio.ll4.1"]]
dose <- er$data$x; yA <- er$data$yA; yB <- er$data$yB
ll4 <- function(x, b, c, d, e) c + (d - c) / (1 + (x / e)^b)
out <- list()

## ---- Fieller limits for the ED ratio: joint nls parametrised by (ED1, ED2) directly (not by R),
## Gauss-Newton vcov, and the limits as roots of (ED1 - R ED2)^2 / var(ED1 - R ED2) = t^2 (uniroot).
dd <- data.frame(x = c(dose, dose), y = c(yA, yB), A = rep(c(1, 0), each = length(dose)))
fie <- list()
for (p in c(50, 10)) {
  K <- log(p / (100 - p))
  fj <- function(x, A, b1, c1, d1, E1, b2, c2, d2, E2) ifelse(A == 1, ll4(x, b1, c1, d1, E1 * exp(-K / b1)), ll4(x, b2, c2, d2, E2 * exp(-K / b2)))
  st <- list(b1 = 1.5, c1 = 5, d1 = 100, E1 = 2 * exp(K / 1.5), b2 = 1.5, c2 = 5, d2 = 100, E2 = 5 * exp(K / 1.5))
  nf <- nls(y ~ fj(x, A, b1, c1, d1, E1, b2, c2, d2, E2), data = dd, start = st, control = ctl)
  V <- vcov(nf); a <- coef(nf)[["E1"]]; b <- coef(nf)[["E2"]]
  va <- V["E1", "E1"]; vb <- V["E2", "E2"]; cab <- V["E1", "E2"]
  tq <- qt(0.975, df.residual(nf)); R <- a / b
  T <- function(r) (a - r * b)^2 / (va - 2 * r * cab + r^2 * vb) - tq^2
  lo <- uniroot(T, c(R * 0.3, R), tol = 1e-14)$root; hi <- uniroot(T, c(R, R * 3), tol = 1e-14)$root
  fie[[paste0("ratio", p)]] <- list(estimate = R, lo = lo, hi = hi, g = tq^2 * vb / b^2, va = va, vb = vb, cab = cab, df = df.residual(nf))
}
out[["fieller.ll4"]] <- fie

## ---- Shared parameters: indexed nls, extra-sum-of-squares F test (anova) of sharing against separate curves.
set.seed(20261120)
yC <- ll4(dose, 3, 5, 100, 3) + rnorm(length(dose), 0, 4)   # a steeper curve: sharing b should be rejected
shared <- list()
pairs <- list(AB = list(y1 = yA, y2 = yB), AC = list(y1 = yA, y2 = yC))
for (nm in names(pairs)) {
  d2 <- data.frame(x = c(dose, dose), y = c(pairs[[nm]]$y1, pairs[[nm]]$y2), A = rep(c(1, 0), each = length(dose)))
  full <- nls(y ~ ifelse(A == 1, ll4(x, b1, c1, d1, e1), ll4(x, b2, c2, d2, e2)), data = d2, control = ctl,
    start = list(b1 = 1.5, c1 = 5, d1 = 100, e1 = 2, b2 = 1.5, c2 = 5, d2 = 100, e2 = 4))
  res <- list(y1 = pairs[[nm]]$y1, y2 = pairs[[nm]]$y2, separate = list(rss = deviance(full), df = df.residual(full)))
  # common slope (parallel curves); common slope and both asymptotes
  par <- nls(y ~ ifelse(A == 1, ll4(x, b, c1, d1, e1), ll4(x, b, c2, d2, e2)), data = d2, control = ctl,
    start = list(b = 1.5, c1 = 5, d1 = 100, e1 = 2, c2 = 5, d2 = 100, e2 = 4))
  bcd <- nls(y ~ ifelse(A == 1, ll4(x, b, c, d, e1), ll4(x, b, c, d, e2)), data = d2, control = ctl,
    start = list(b = 1.5, c = 5, d = 100, e1 = 2, e2 = 4))
  for (m in list(list(k = "b", f = par), list(k = "bcd", f = bcd))) {
    a <- anova(m$f, full)
    res[[m$k]] <- list(estimates = as.list(coef(m$f)), se = as.list(summary(m$f)$coefficients[, 2]), rss = deviance(m$f), df = df.residual(m$f),
      F = a[2, "F value"], p = a[2, "Pr(>F)"], df1 = a[2, "Df"])
  }
  shared[[nm]] <- res
}
out[["shared.ll4"]] <- shared

## ---- Residual bootstrap of a Michaelis-Menten fit: the base-R loop on the stored index matrix.
## Residuals centred and scaled by sqrt(n / (n - p)); y* = fitted + resampled residual; each refit
## starts at the original estimates. SE = sd of the replicates, percentile limits by quantile type 7.
set.seed(20261121)
xm <- rep(c(0.02, 0.06, 0.11, 0.22, 0.56, 1.10), each = 2); xm <- c(xm, 2, 3, 4, 5)
ym <- 200 * xm / (0.1 + xm) + rnorm(length(xm), 0, 8)
mm <- nls(y ~ Vm * x / (K + x), data = data.frame(x = xm, y = ym), start = list(Vm = 200, K = 0.1), control = ctl)
fit0 <- fitted(mm); e <- residuals(mm); n <- length(xm)
e2 <- (e - mean(e)) * sqrt(n / (n - 2))
B <- 200
idx <- matrix(sample.int(n, B * n, replace = TRUE), nrow = B)
est <- t(sapply(1:B, function(i) {
  ys <- fit0 + e2[idx[i, ]]
  coef(nls(y ~ Vm * x / (K + x), data = data.frame(x = xm, y = ys), start = as.list(coef(mm)), control = ctl))
}))
out[["boot.mm"]] <- list(x = xm, y = ym, estimates = as.list(coef(mm)), se = as.list(summary(mm)$coefficients[, 2]),
  indices = idx - 1, B = B, boot.se = as.list(apply(est, 2, sd)), boot.mean = as.list(colMeans(est)),
  pct.lo = as.list(apply(est, 2, quantile, 0.025)), pct.hi = as.list(apply(est, 2, quantile, 0.975)))

## ---- Diagnostics (row 10.23): correlation, dependency, Hougaard skewness, test of the weighting.
## Dependency_i = 1 - 1/(C_ii (C^-1)_ii); also as the uncentred R^2 of column i of the gradient
## matrix on the others (lm without intercept). Hougaard skewness (Ratkowsky 1990, eq. 2.4):
##   g1_i = -s^4 sum_jkl L_ij L_ik L_il (W_jkl + W_kjl + W_ljk), W_jkl = sum_u F_uj H_u,kl,
##   L = (F'F)^-1, standardised by (s^2 L_ii)^(3/2); F and H by numDeriv (Richardson).
## Weighting test: OLS of log|weighted residual| on log|fitted|; slope, SE, t, F(1, df) p.
diag_of <- function(fun, theta, x, y, w = rep(1, length(x))) {
  p <- length(theta); n <- length(x); sw <- sqrt(w)
  F <- jacobian(function(th) sw * fun(x, th), theta)
  H <- array(0, c(n, p, p))
  for (u in 1:n) H[u, , ] <- sw[u] * hessian(function(th) fun(x[u], th), theta)
  r <- sw * (y - fun(x, theta)); s2 <- sum(r^2) / (n - p)
  L <- solve(crossprod(F)); C <- s2 * L
  dep <- 1 - 1 / (diag(C) * diag(solve(C)))
  dep2 <- sapply(1:p, function(i) { m <- lm(F[, i] ~ F[, -i] - 1); 1 - sum(residuals(m)^2) / sum(F[, i]^2) })
  W <- array(0, c(p, p, p))
  for (j in 1:p) for (k in 1:p) for (l in 1:p) W[j, k, l] <- sum(F[, j] * H[, k, l])
  sk <- sapply(1:p, function(i) {
    g <- 0
    for (j in 1:p) for (k in 1:p) for (l in 1:p) g <- g + L[i, j] * L[i, k] * L[i, l] * (W[j, k, l] + W[k, j, l] + W[l, j, k])
    -s2^2 * g / (s2 * L[i, i])^1.5
  })
  fv <- fun(x, theta); keep <- fv != 0 & r != 0
  lw <- lm(log(abs(r[keep])) ~ log(abs(fv[keep])))
  cf <- summary(lw)$coefficients
  list(cov = C, cor = cov2cor(C), dependency = dep, dependency.lm = dep2, hougaard = sk,
    weighting = list(slope = cf[2, 1], se = cf[2, 2], t = cf[2, 3], p = cf[2, 4], df = df.residual(lw), n = sum(keep)))
}
fmm <- function(x, th) th[1] * x / (th[2] + x)
dmm <- diag_of(fmm, coef(mm), xm, ym)
fll4 <- function(x, th) ll4(x, th[1], th[2], th[3], th[4])
mA <- nls(y ~ ll4(x, b, c, d, e), data = data.frame(x = dose, y = yA), start = list(b = 1.5, c = 5, d = 100, e = 2), control = ctl)
dA <- diag_of(fll4, coef(mA), dose, yA)
# proportional error (sd 10% of the mean): unweighted the residuals grow with the fit, weighted by 1/y^2 they should not
set.seed(20261122)
yP <- 200 * xm / (0.1 + xm) * (1 + rnorm(length(xm), 0, 0.1))
mP <- nls(y ~ Vm * x / (K + x), data = data.frame(x = xm, y = yP), start = list(Vm = 200, K = 0.1), control = ctl)
wP <- 1 / yP^2
mPw <- nls(y ~ Vm * x / (K + x), data = data.frame(x = xm, y = yP), weights = wP, start = list(Vm = 200, K = 0.1), control = ctl)
dP <- diag_of(fmm, coef(mP), xm, yP); dPw <- diag_of(fmm, coef(mPw), xm, yP, wP)
# Monte Carlo check of the Hougaard formula: sample skewness of 20,000 refits simulated from the MM fit (sigma = s)
set.seed(20261123)
s <- summary(mm)$sigma; mu <- fitted(mm)
mc <- t(replicate(20000, coef(nls(y ~ Vm * x / (K + x), data = data.frame(x = xm, y = mu + rnorm(n, 0, s)), start = as.list(coef(mm)), control = ctl))))
skew <- function(v) mean((v - mean(v))^3) / mean((v - mean(v))^2)^1.5
out[["diag"]] <- list(
  mm = c(list(estimates = as.list(coef(mm))), dmm, list(mc.skew = apply(mc, 2, skew), mc.n = nrow(mc))),
  ll4A = c(list(estimates = as.list(coef(mA))), dA),
  prop = list(y = yP, w = wP, unweighted = c(list(estimates = as.list(coef(mP))), dP["weighting"]), weighted = c(list(estimates = as.list(coef(mPw))), dPw["weighting"])))

## ---- Weighted residual bootstrap (proportional-error data above, w = 1/y^2): e = sqrt(w)(y - fitted),
## centred, scaled by sqrt(n / (n - p)); y* = fitted + e* / sqrt(w); refits weighted.
fitw <- fitted(mPw); ew <- sqrt(wP) * (yP - fitw); ew2 <- (ew - mean(ew)) * sqrt(n / (n - 2))
idxw <- matrix(sample.int(n, B * n, replace = TRUE), nrow = B)
estw <- t(sapply(1:B, function(i) {
  ys <- fitw + ew2[idxw[i, ]] / sqrt(wP)
  coef(nls(y ~ Vm * x / (K + x), data = data.frame(x = xm, y = ys), weights = wP, start = as.list(coef(mPw)), control = ctl))
}))
out[["boot.mm.weighted"]] <- list(y = yP, w = wP, indices = idxw - 1, B = B, boot.se = as.list(apply(estw, 2, sd)),
  pct.lo = as.list(apply(estw, 2, quantile, 0.025)), pct.hi = as.list(apply(estw, 2, quantile, 0.975)))

## ---- A bound that binds on the other branch: LL5 on G3.fit5pl.1 (refs-nls.json) with f <= 2; R nls port.
c5 <- Filter(function(z) z$id == "G3.fit5pl.1", fromJSON(file.path(here, "../../../docs/research/2026-11-16 R reference values/refs-nls.json"), simplifyVector = FALSE)$cases)[[1]]
d5 <- data.frame(x = unlist(c5$inputs$x), y = unlist(c5$inputs$y))
ll5 <- function(x, b, c, d, e, f) c + (d - c) / (1 + (x / e)^b)^f
p5 <- nls(y ~ ll5(x, b, c, d, e, f), data = d5, algorithm = "port", start = list(b = -0.55, c = 97, d = 4, e = 0.8, f = 1.8),
  upper = c(Inf, Inf, Inf, Inf, 2), control = nls.control(tol = 1e-10, maxiter = 1000, scaleOffset = 1))
out[["bound.ll5.f2"]] <- list(estimates = as.list(coef(p5)), rss = deviance(p5))

vers <- list(r = R.version.string, numDeriv = as.character(packageVersion("numDeriv")), jsonlite = as.character(packageVersion("jsonlite")))
write(toJSON(list(about = "nls Fieller, shared parameters, bootstrap, diagnostics references; see make-more-refs.R", versions = vers, cases = out),
  auto_unbox = TRUE, digits = NA, pretty = TRUE, matrix = "rowmajor"), file.path(here, "refs-more.json"))
cat("done\n")
