# Reference values for Fine-Gray extras (tally/engine/survival/cif.mjs `crr`): censoring groups (crr cengroup),
# time-varying covariates (crr cov2/tf), predicted cumulative incidence (predict.crr) and its se, step halving.
# Run: Rscript cif2-r.R  (from this folder; writes cif2-r.json). R cmprsk is GPL: run here as a reference only,
# its numbers are stored, none of its code is copied. survival (LGPL) likewise. crr with gtol 1e-12.
suppressMessages({ library(cmprsk); library(survival); library(jsonlite) })
set.seed(20261120)
fmt <- function(x) signif(x, 15)
G <- function(...) crr(..., gtol = 1e-12, maxiter = 100)
out <- function(f) list(coef = fmt(unname(f$coef)), var = fmt(c(f$var)), loglik = fmt(f$loglik), loglik_null = fmt(f$loglik.null), names = names(f$coef), converged = f$converged)

sim <- function(n, round_to = 1, cens_rate = c(0.15, 0.5)) {
  x1 <- round(rnorm(n), 3); x2 <- rbinom(n, 1, 0.5); cg <- sample(c("site A", "site B"), n, TRUE)
  t1 <- rexp(n, 0.10 * exp(0.5 * x1 + 0.4 * x2)); t2 <- rexp(n, 0.08 * exp(-0.3 * x1))
  cr <- rexp(n, ifelse(cg == "site A", cens_rate[1], cens_rate[2]) * 0.2)
  t <- pmin(t1, t2, cr); s <- ifelse(cr <= pmin(t1, t2), 0, ifelse(t1 < t2, 1, 2))
  t <- ceiling(t / round_to) * round_to
  list(time = t, status = s, x1 = x1, x2 = x2, cg = cg)
}
cases <- list()

# 1, 2: censoring groups, two and three levels, ties between censoring and event times
d <- sim(150, round_to = 1)
cases$cengroup2 <- list(data = d,
  cause1 = out(G(d$time, d$status, cbind(x1 = d$x1, x2 = d$x2), cengroup = d$cg, failcode = 1)),
  cause2 = out(G(d$time, d$status, cbind(x1 = d$x1), cengroup = d$cg, failcode = 2)),
  plain = out(G(d$time, d$status, cbind(x1 = d$x1, x2 = d$x2), failcode = 1)))
d3 <- sim(120, round_to = 2); d3$cg <- sample(1:3, 120, TRUE)
cases$cengroup3 <- list(data = d3, cause1 = out(G(d3$time, d3$status, cbind(x1 = d3$x1, x2 = d3$x2), cengroup = d3$cg, failcode = 1)))

# 3, 4: time-varying covariates. tf1: log(t); tf2: two columns, t and t > 5; tf1 with censoring groups for cause 2
d4 <- sim(130, round_to = 0.5)
tf1 <- function(u) cbind(log(u))
tf2 <- function(u) cbind(u, as.numeric(u > 5))
f_tv1 <- G(d4$time, d4$status, cov1 = cbind(x1 = d4$x1), cov2 = cbind(x2 = d4$x2), tf = tf1, failcode = 1)
f_tv2 <- G(d4$time, d4$status, cov1 = cbind(x2 = d4$x2), cov2 = cbind(x1 = d4$x1, x2 = d4$x2), tf = tf2, failcode = 1)
# gtol 1e-9 here: at 1e-12 crr stops at maxiter with the gradient at rounding level (converged FALSE)
f_tv3 <- crr(d4$time, d4$status, cov2 = cbind(x1 = d4$x1), tf = tf1, cengroup = d4$cg, failcode = 2, gtol = 1e-9, maxiter = 100)
cases$tv <- list(data = d4, tv1 = out(f_tv1), tv2 = out(f_tv2), tv3 = out(f_tv3))

# 5: predict.crr (cumulative incidence at each event time of the cause)
f_p <- G(d$time, d$status, cbind(x1 = d$x1, x2 = d$x2), failcode = 1)
nd <- rbind(c(0, 0), c(1.2, 1), c(-0.7, 1))
pr <- predict(f_p, nd)
f_pc <- G(d$time, d$status, cbind(x1 = d$x1, x2 = d$x2), cengroup = d$cg, failcode = 1)
prc <- predict(f_pc, nd)
prt <- predict(f_tv1, cov1 = cbind(c(0.5, -1)), cov2 = cbind(c(1, 0)))
cases$predict <- list(newdata = nd, time = fmt(pr[, 1]), cif = lapply(2:4, function(j) fmt(pr[, j])),
  cengroup_cif = lapply(2:4, function(j) fmt(prc[, j])),
  tv_newdata = list(x1 = c(0.5, -1), x2 = c(1, 0)), tv_time = fmt(prt[, 1]), tv_cif = lapply(2:3, function(j) fmt(prt[, j])))

# 6, 7: se of the predicted cumulative hazard by the infinitesimal jackknife computed numerically: the derivative
# of the Breslow cumulative hazard at z0 with respect to each row's case weight (central differences, 1e-6),
# se = sqrt(sum of squares). The fit is rebuilt here with survival::coxph on counting-process rows: a competing
# row stays at risk after its time with weight w G(t-)/G(T-), G the censoring Kaplan-Meier with the case weights
# (written for this check; it reproduces crr's coefficient). 6: no censoring, exact. 7: with censoring the
# weights move G too; the Kaplan-Meier's exact derivative has n(n - c) where the influence formula has n^2,
# so agreement is close, not exact.
fgW <- function(t, s, x, w, z0, g = rep(1, length(t))) {
  ut <- sort(unique(t)); m <- length(ut); k <- match(t, ut); lv <- unique(g); Gm <- matrix(0, length(lv), m)
  for (j in seq_along(lv)) { wg <- w * (g == lv[j]) # per censoring group; 0 after the group's last time, as crr
    nr <- rev(cumsum(rev(tapply(wg, factor(k, 1:m), sum, default = 0)))); nc <- tapply(wg * (s == 0), factor(k, 1:m), sum, default = 0)
    Gm[j, ] <- ifelse(nr > 0, c(1, cumprod(1 - ifelse(nr > 0, nc / nr, 0)))[1:m], 0) }
  gi <- match(g, lv)
  et <- which(tapply(s == 1, factor(k, 1:m), any, default = FALSE))
  rows <- list()
  for (i in seq_along(t)) {
    if (s[i] != 2) { rows[[length(rows) + 1]] <- c(0, t[i], s[i] == 1, w[i], x[i]); next }
    rows[[length(rows) + 1]] <- c(0, t[i], 0, w[i], x[i]); prev <- t[i]
    for (e in et[et > k[i]]) { ww <- w[i] * Gm[gi[i], e] / Gm[gi[i], k[i]]
      if (ww > 0) rows[[length(rows) + 1]] <- c(prev, ut[e], 0, ww, x[i]); prev <- ut[e] }
  }
  D <- as.data.frame(do.call(rbind, rows)); names(D) <- c("a", "b", "d", "w", "x")
  f <- coxph(Surv(a, b, d) ~ x, weights = w, data = D, ties = "breslow")
  sf <- survfit(f, newdata = data.frame(x = z0), se.fit = FALSE)
  list(coef = unname(coef(f)), time = sf$time[sf$n.event > 0], cumhaz = sf$cumhaz[sf$n.event > 0]) }
ijcase <- function(t, s, x, z0, g = rep(1, length(t))) {
  n <- length(t); h0 <- fgW(t, s, x, rep(1, n), z0, g); eps <- 1e-6
  W <- sapply(1:n, function(i) { w1 <- rep(1, n); w1[i] <- 1 + eps; w2 <- rep(1, n); w2[i] <- 1 - eps
    a <- fgW(t, s, x, w1, z0, g); b <- fgW(t, s, x, w2, z0, g); c(a$coef - b$coef, a$cumhaz - b$cumhaz) / (2 * eps) })
  f <- G(t, s, cbind(x = x), cengroup = g, failcode = 1)
  list(data = list(time = t, status = s, x = x, cg = g), z0 = z0, coef_fg = fmt(h0$coef), crr = out(f), var_ij = fmt(sum(W[1, ]^2)),
    time = fmt(h0$time), cumhaz = fmt(h0$cumhaz), se_cumhaz = fmt(sqrt(rowSums(W[-1, ]^2)))) }
n6 <- 90; x <- round(rnorm(n6), 4); t1 <- rexp(n6, 0.2 * exp(0.6 * x)); t2 <- rexp(n6, 0.15)
cases$ij <- ijcase(round(pmin(t1, t2), 6), ifelse(t1 < t2, 1, 2), x, 0.8)
n7 <- 100; x <- round(rnorm(n7), 4); t1 <- rexp(n7, 0.2 * exp(0.6 * x)); t2 <- rexp(n7, 0.15); cc <- rexp(n7, 0.12)
t7 <- round(pmin(t1, t2, cc), 6); s7 <- ifelse(cc < pmin(t1, t2), 0, ifelse(t1 < t2, 1, 2))
cases$ij_cens <- ijcase(t7, s7, x, -0.5)
# 7b: censoring groups with very different censoring and events mostly in one group. crr's variance differs
# from this jackknife by about 0.1% (see NOTES-GRAY.md); the engine's follows the jackknife.
n7 <- 120; x <- round(rnorm(n7), 4); g7 <- rep(1:2, each = n7 / 2); t1 <- rexp(n7, ifelse(g7 == 1, 0.3, 0.05) * exp(0.5 * x))
t2 <- rexp(n7, 0.15); cc <- rexp(n7, ifelse(g7 == 1, 0.05, 0.4))
t7 <- round(pmin(t1, t2, cc), 6); s7 <- ifelse(cc < pmin(t1, t2), 0, ifelse(t1 < t2, 1, 2))
cases$ij_cengroup <- ijcase(t7, s7, x, 0.3, g7)

# 8: se with censoring (G term included): nonparametric bootstrap of predict.crr, B = 2000, at three times
B <- 2000; tt <- quantile(pr[, 1], c(0.25, 0.5, 0.75), type = 1); z0 <- rbind(c(1.2, 1))
bs <- t(replicate(B, { i <- sample(150, replace = TRUE); f <- crr(d$time[i], d$status[i], cbind(d$x1[i], d$x2[i]), failcode = 1)
  p <- predict(f, z0); sapply(tt, function(u) { k <- max(which(p[, 1] <= u)); p[k, 2] }) }))
cases$bootstrap <- list(B = B, times = fmt(unname(tt)), z0 = c(1.2, 1), se = fmt(apply(bs, 2, sd)))

# 9: step halving: large-scale covariate, few rows; the first Newton step from 0 overshoots
h <- list(time = 1:12, status = c(1, 1, 1, 2, 2, 1, 2, 1, 1, 0, 0, 0), z = c(36, 40, -9, -9, -10, -4, -4, -2, 1, -1, -4, 0))
fh <- crr(h$time, h$status, cbind(z = h$z), failcode = 1, gtol = 1e-9, maxiter = 100) # at 1e-12 the gradient stalls at rounding level
cases$halving <- list(data = h, crr = out(fh))

writeLines(toJSON(list(made_by = paste("R", getRversion(), "cmprsk", packageVersion("cmprsk"), "survival", packageVersion("survival")),
  cases = cases), digits = NA, auto_unbox = TRUE), "cif2-r.json")
