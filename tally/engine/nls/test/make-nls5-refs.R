# Reference values for nls-5: ED ratios at two percents, ED ratios from a shared-parameter fit, linear
# inequality constraints between parameters, the residual bootstrap of shared and ratio fits, and the
# observed-information covariance. Run: Rscript make-nls5-refs.R (R 4.3.3, base nls, numDeriv,
# jsonlite, drc as a second reference only). Data: refs-edratio.json and refs-more.json (simulated)
# plus simulated curves (seeds below). Every own value comes from base nls on an explicit
# parametrisation written here from the formulas; profile limits by refit and uniroot.
suppressMessages({ library(jsonlite); library(numDeriv); library(drc) })
here <- dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)))
ctl <- nls.control(tol = 1e-7, minFactor = 1e-12, maxiter = 1000, scaleOffset = 1)
er <- fromJSON(file.path(here, "refs-edratio.json"))$cases[["G3.edratio.ll4.1"]]
mo <- fromJSON(file.path(here, "refs-more.json"))$cases[["boot.mm"]]
dose <- er$data$x; yA <- er$data$yA; yB <- er$data$yB; n1 <- length(dose)
ll4 <- function(x, b, c, d, e) c + (d - c) / (1 + (x / e)^b)
Kp <- function(p, b) sign(b) * log(p / (100 - p))     # LL4: e = EDp exp(-K/b)
out <- list()
dd <- data.frame(x = c(dose, dose), y = c(yA, yB), A = rep(c(1, 0), each = n1))
tq <- function(df) qt(0.975, df)
sA <- coef(nls(y ~ ll4(x, b, c, d, e), data = data.frame(x = dose, y = yA), start = list(b = 1.5, c = 5, d = 100, e = 2), control = ctl))
sB <- coef(nls(y ~ ll4(x, b, c, d, e), data = data.frame(x = dose, y = yB), start = list(b = 1.5, c = 5, d = 100, e = 5), control = ctl))
edp <- function(s, p) s[["e"]] * exp(Kp(p, s[["b"]]) / s[["b"]])
# profile limit of parameter `nm` in fit `f` refitted by `refit(value)` -> RSS; cutoff RSS(1 + F/df)
# refits for the profile: Gauss-Newton, falling back to port when it does not meet nls's own test
dev2 <- function(...) tryCatch(deviance(nls(..., control = ctl)), error = function(e) deviance(nls(..., algorithm = "port", control = list(maxiter = 1000, rel.tol = 1e-15))))
plim <- function(f, nm, refit, lo, hi) {
  S <- deviance(f); df <- df.residual(f); cut <- S * (1 + qf(0.95, 1, df) / df); est <- coef(f)[[nm]]
  se <- summary(f)$coefficients[nm, 2]; g <- function(v) refit(v) - cut
  walk <- function(dir) { a <- est; k <- 1.5; repeat { v <- est + dir * k * se; if (g(v) > 0) return(c(a, v)); a <- v; k <- k + 0.5 } }
  L <- walk(-1); H <- walk(1)
  c(lo = uniroot(g, sort(L), tol = 1e-12)$root, hi = uniroot(g, sort(H), tol = 1e-12)$root)
}

## ---- 1. Ratio of EDs at two percents, separate curves, pooled variance: R = ED_p1(A) / ED_p2(B)
sep <- list()
for (pp in list(c(10, 50), c(50, 10), c(20, 80))) {
  p1 <- pp[1]; p2 <- pp[2]
  fj <- function(x, A, b1, c1, d1, E1, b2, c2, d2, R)
    ifelse(A == 1, ll4(x, b1, c1, d1, E1 * exp(-Kp(p1, b1) / b1)), ll4(x, b2, c2, d2, (E1 / R) * exp(-Kp(p2, b2) / b2)))
  st <- list(b1 = sA[["b"]], c1 = sA[["c"]], d1 = sA[["d"]], E1 = edp(sA, p1), b2 = sB[["b"]], c2 = sB[["c"]], d2 = sB[["d"]], R = edp(sA, p1) / edp(sB, p2))
  nf <- nls(y ~ fj(x, A, b1, c1, d1, E1, b2, c2, d2, R), data = dd, start = st, control = ctl)
  refit <- function(v) dev2(y ~ fj(x, A, b1, c1, d1, E1, b2, c2, d2, v), data = dd, start = as.list(coef(nf)[-8]))
  R <- coef(nf)[["R"]]
  sep[[paste0("p", p1, "_", p2)]] <- list(p = pp, R = R, se = summary(nf)$coefficients["R", 2], ed1 = coef(nf)[["E1"]], rss = deviance(nf), df = df.residual(nf),
    profile = as.list(plim(nf, "R", refit, max(R / 3, R - 5 * summary(nf)$coefficients["R", 2]), R + 5 * summary(nf)$coefficients["R", 2])))
}
# drc: joint drm with every parameter per curve; EDcomp with percVec c(10, 50) (delta method, drc's vcov)
md <- drm(y ~ x, curveid = A, data = transform(dd, A = factor(2 - A)), fct = LL.4())
ec <- EDcomp(md, c(10, 50), display = FALSE)
sep$drc <- list(rows = rownames(ec), estimate = unname(ec[, 1]), se = unname(ec[, 2]))
out[["ratio.twoP"]] <- sep

## ---- 2. ED ratio from a shared-parameter fit (common slope; common b, c, d), p = 50 and c(10, 50)
shr <- list()
for (sh in c("b", "bcd")) for (pp in list(c(50, 50), c(10, 50))) {
  p1 <- pp[1]; p2 <- pp[2]
  if (sh == "b") {
    fj <- function(x, A, b, c1, d1, E1, c2, d2, R) ifelse(A == 1, ll4(x, b, c1, d1, E1 * exp(-Kp(p1, b) / b)), ll4(x, b, c2, d2, (E1 / R) * exp(-Kp(p2, b) / b)))
    st <- list(b = sA[["b"]], c1 = sA[["c"]], d1 = sA[["d"]], E1 = edp(sA, p1), c2 = sB[["c"]], d2 = sB[["d"]], R = edp(sA, p1) / edp(sB, p2))
    nf <- nls(y ~ fj(x, A, b, c1, d1, E1, c2, d2, R), data = dd, start = st, control = ctl)
    refit <- function(v) dev2(y ~ fj(x, A, b, c1, d1, E1, c2, d2, v), data = dd, start = as.list(coef(nf)[-7]))
  } else {
    fj <- function(x, A, b, c, d, E1, R) ifelse(A == 1, ll4(x, b, c, d, E1 * exp(-Kp(p1, b) / b)), ll4(x, b, c, d, (E1 / R) * exp(-Kp(p2, b) / b)))
    st <- list(b = sA[["b"]], c = sA[["c"]], d = sA[["d"]], E1 = edp(sA, p1), R = edp(sA, p1) / edp(sB, p2))
    nf <- nls(y ~ fj(x, A, b, c, d, E1, R), data = dd, start = st, control = ctl)
    refit <- function(v) dev2(y ~ fj(x, A, b, c, d, E1, v), data = dd, start = as.list(coef(nf)[-5]))
  }
  R <- coef(nf)[["R"]]
  shr[[paste0(sh, ".p", p1, "_", p2)]] <- list(shared = if (sh == "b") "b" else c("b", "c", "d"), p = pp, R = R, se = summary(nf)$coefficients["R", 2], ed1 = coef(nf)[["E1"]],
    rss = deviance(nf), df = df.residual(nf), profile = as.list(plim(nf, "R", refit, max(R / 3, R - 5 * summary(nf)$coefficients["R", 2]), R + 5 * summary(nf)$coefficients["R", 2])))
}
mb <- drm(y ~ x, curveid = A, data = transform(dd, A = factor(2 - A)), fct = LL.4(), pmodels = list(~1, ~A - 1, ~A - 1, ~A - 1))
eb <- EDcomp(mb, c(50, 50), display = FALSE)
shr$drc.b.p50 <- list(estimate = unname(eb[1, 1]), se = unname(eb[1, 2]))
out[["ratio.shared"]] <- shr

## ---- 3. Linear inequality constraints
# 3a. ordered upper asymptotes in a common-slope fit: curve 1 simulated with d = 104, curve 2 with
# d = 100, constraint d.1 <= d.2 (active). Answer = the fit with d common (nls); constrOptim (barrier,
# an independent route) on the inequality problem; multiplier from the RSS gradient (numDeriv).
set.seed(20261124)
yU1 <- ll4(dose, 1.5, 5, 104, 2) + rnorm(n1, 0, 3); yU2 <- ll4(dose, 1.5, 5, 100, 5) + rnorm(n1, 0, 3)
du <- data.frame(x = c(dose, dose), y = c(yU1, yU2), A = rep(c(1, 0), each = n1))
fs <- function(x, A, b, c1, d1, e1, c2, d2, e2) ifelse(A == 1, ll4(x, b, c1, d1, e1), ll4(x, b, c2, d2, e2))
unc <- nls(y ~ fs(x, A, b, c1, d1, e1, c2, d2, e2), data = du, start = list(b = 1.5, c1 = 5, d1 = 100, e1 = 2, c2 = 5, d2 = 100, e2 = 5), control = ctl)
act <- nls(y ~ fs(x, A, b, c1, d, e1, c2, d, e2), data = du, start = list(b = 1.5, c1 = 5, d = 100, e1 = 2, c2 = 5, e2 = 5), control = ctl)
rssf <- function(th) sum((du$y - fs(du$x, du$A, th[1], th[2], th[3], th[4], th[5], th[6], th[7]))^2)
ca <- coef(act); thA <- c(ca[["b"]], ca[["c1"]], ca[["d"]], ca[["e1"]], ca[["c2"]], ca[["d"]], ca[["e2"]])
gr <- grad(rssf, thA)
co <- constrOptim(thA + c(0, 0, -0.5, 0, 0, 0.5, 0), rssf, grad = function(th) grad(rssf, th), ui = matrix(c(0, 0, -1, 0, 0, 1, 0), 1), ci = 0,
  control = list(reltol = 1e-14, maxit = 5000), outer.iterations = 200, outer.eps = 1e-12)
out[["constraint.dOrder"]] <- list(y1 = yU1, y2 = yU2, unconstrained = as.list(coef(unc)), unconstrainedRss = deviance(unc),
  estimates = as.list(ca), se = as.list(summary(act)$coefficients[, 2]), rss = deviance(act), df = df.residual(act),
  multiplier = -sqrt(2) * gr[3], gradient = gr, constrOptim = list(par = co$par, value = co$value))
# 3b. one LL4 curve with c >= 0 and d <= 100 as general constraints, data pushing both: against
# nls(algorithm = "port") with the same box (the constraints are bounds here) and the fit with c = 0, d = 100.
set.seed(20261125)
yK <- ll4(dose, 1.2, 0, 100, 3) + rnorm(n1, 0, 4); yK <- yK + ifelse(dose == 0, 4, 0) - ifelse(dose >= 16, 5, 0)
unK <- nls(y ~ ll4(x, b, c, d, e), data = data.frame(x = dose, y = yK), start = list(b = 1.2, c = 0, d = 100, e = 3), control = ctl)
pK <- nls(y ~ ll4(x, b, c, d, e), data = data.frame(x = dose, y = yK), start = list(b = 1.2, c = 5, d = 95, e = 3), algorithm = "port",
  lower = c(-Inf, 0, -Inf, 0), upper = c(Inf, Inf, 100, Inf), control = ctl)
hK <- nls(y ~ ll4(x, b, 0, 100, e), data = data.frame(x = dose, y = yK), start = list(b = 1.2, e = 3), control = ctl)
out[["constraint.box"]] <- list(y = yK, unconstrained = as.list(coef(unK)), port = as.list(coef(pK)), portRss = deviance(pK),
  held = as.list(coef(hK)), heldSe = as.list(summary(hK)$coefficients[, 2]), heldRss = deviance(hK))

## ---- 4. Residual bootstrap of the common-slope shared fit and of the ED50 ratio fit (separate curves):
## the base-R loop on a stored index matrix (as boot.mm in make-more-refs.R)
boot_loop <- function(f, data, form, nm) {
  fit0 <- fitted(f); e <- residuals(f); n <- length(e); e2 <- (e - mean(e)) * sqrt(n / df.residual(f))
  idx <- matrix(sample.int(n, 200 * n, replace = TRUE), nrow = 200)
  est <- t(sapply(1:200, function(i) { d2 <- data; d2$y <- fit0 + e2[idx[i, ]]; coef(nls(form, data = d2, start = as.list(coef(f)), control = ctl))[nm] }))
  if (length(nm) == 1) est <- matrix(est, ncol = 1, dimnames = list(NULL, nm))
  list(indices = idx - 1, se = as.list(apply(est, 2, sd)), mean = as.list(colMeans(est)),
    lo = as.list(apply(est, 2, quantile, 0.025, type = 7)), hi = as.list(apply(est, 2, quantile, 0.975, type = 7)))
}
set.seed(20261126)
fsb <- function(x, A, b, c1, d1, e1, c2, d2, e2) ifelse(A == 1, ll4(x, b, c1, d1, e1), ll4(x, b, c2, d2, e2))
fB <- nls(y ~ fsb(x, A, b, c1, d1, e1, c2, d2, e2), data = dd, start = list(b = 1.5, c1 = 5, d1 = 100, e1 = 2, c2 = 5, d2 = 100, e2 = 5), control = ctl)
bs <- boot_loop(fB, dd, y ~ fsb(x, A, b, c1, d1, e1, c2, d2, e2), names(coef(fB)))
out[["boot.shared"]] <- c(list(estimates = as.list(coef(fB))), bs)
K50 <- 0
fr <- function(x, A, b1, c1, d1, E1, b2, c2, d2, R) ifelse(A == 1, ll4(x, b1, c1, d1, E1), ll4(x, b2, c2, d2, E1 / R))
fR <- nls(y ~ fr(x, A, b1, c1, d1, E1, b2, c2, d2, R), data = dd, start = list(b1 = 1.5, c1 = 5, d1 = 100, E1 = 2, b2 = 1.5, c2 = 5, d2 = 100, R = 0.4), control = ctl)
br <- boot_loop(fR, dd, y ~ fr(x, A, b1, c1, d1, E1, b2, c2, d2, R), c("E1", "R"))
out[["boot.ratio"]] <- c(list(R = coef(fR)[["R"]]), br)

## ---- 5. Observed-information covariance: 2 s^2 H^-1, H the numDeriv Hessian of the RSS; drc vcov beside it
obs <- function(rss, th, df) { H <- hessian(rss, th); s2 <- rss(th) / df; 2 * s2 * solve(H) }
mA <- nls(y ~ ll4(x, b, c, d, e), data = data.frame(x = dose, y = yA), start = list(b = 1.5, c = 5, d = 100, e = 2), control = ctl)
CA <- obs(function(th) sum((yA - ll4(dose, th[1], th[2], th[3], th[4]))^2), coef(mA), df.residual(mA))
dA <- drm(y ~ x, data = data.frame(x = dose, y = yA), fct = LL.4())
mm <- nls(y ~ Vm * x / (K + x), data = data.frame(x = mo$x, y = mo$y), start = list(Vm = 200, K = 0.1), control = ctl)
CM <- obs(function(th) sum((mo$y - th[1] * mo$x / (th[2] + mo$x))^2), coef(mm), df.residual(mm))
mw <- fromJSON(file.path(here, "refs-more.json"))$cases[["boot.mm.weighted"]]
mmw <- nls(y ~ Vm * x / (K + x), data = data.frame(x = mo$x, y = mw$y), weights = mw$w, start = list(Vm = 200, K = 0.1), control = ctl)
CW <- obs(function(th) sum(mw$w * (mw$y - th[1] * mo$x / (th[2] + mo$x))^2), coef(mmw), df.residual(mmw))
out[["observed"]] <- list(mmWeighted = list(estimates = as.list(coef(mmw)), cov = CW, se = sqrt(diag(CW))),
  ll4 = list(estimates = as.list(coef(mA)), cov = CA, se = sqrt(diag(CA)), drcSe = unname(sqrt(diag(vcov(dA))))),
  mm = list(estimates = as.list(coef(mm)), cov = CM, se = sqrt(diag(CM))))

vers <- list(R = R.version.string, drc = as.character(packageVersion("drc")), numDeriv = as.character(packageVersion("numDeriv")))
write(toJSON(list(about = "nls-5 references (ratios at two percents, shared-fit ratios, constraints, bootstrap, observed information); see make-nls5-refs.R", versions = vers, cases = out),
  digits = I(15), auto_unbox = TRUE, pretty = FALSE), file.path(here, "refs-nls5.json"))
